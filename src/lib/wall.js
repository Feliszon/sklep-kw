import "server-only";
import crypto from "crypto";
import { getDb } from "./firebase-db.js";
import { prepareAccess } from "./lock.js";
import { sendWaitlistEmails } from "./wall-mailer.js";
import {
  WALL,
  getSlot,
  isValidDate,
  bookableDates,
  slotTimes,
  holdUntil,
  shortName,
} from "./wall-config.js";

// Rezerwacje ścianki w Realtime Database (węzeł wall/):
//   bookings/{id}                      - pełne dane rezerwacji (tylko serwer i panel)
//   slots/{date}/{slotId}/entries/{id} - miejsca w slocie ze statusem; limit pilnuje transakcja na węźle slotu.
//                                        Wpisy zostają po anulowaniu, więc to też lista rezerwacji danego dnia.
//   slots/{date}/{slotId}/waitlist     - lista rezerwowa
//   pending/{id}                       - nieopłacone rezerwacje (holdUntil) do wygaszania
//   byEmail/{emailKey}/{id}            - rezerwacje adresu e-mail (endAt) do limitu na osobę
//   blocked/{date}/{slotId}            - sloty zamknięte z panelu
//   passes/{emailKey}                  - karnety klubowe, jeden na adres e-mail
// Własne węzły indeksowe zamiast orderByChild - dzięki temu nic nie zależy od indeksów w regułach bazy.
const WALL_PATH = "wall";

const EMAIL_RE = /^[^\s@;,<>()"\\[\]:]{1,64}@[a-z0-9.-]+\.[a-z]{2,}$/i; // bez znaków, które parser adresów nodemailera traktuje specjalnie (W2)
const PHONE_RE = /^\+?[\d\s-]{9,15}$/;
const UUID_RE = /^[0-9a-f-]{36}$/;
const KEY_RE = /^[0-9a-f]{24}$/;
const PASS_MAIL_COOLDOWN_MS = 60 * 1000;

export class BookingError extends Error {}

const clean = (v, max = 200) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const ref = (path = "") => getDb().ref(path ? `${WALL_PATH}/${path}` : WALL_PATH);
const bookingRef = (id) => ref(`bookings/${id}`);
const slotRef = (date, slotId) => ref(`slots/${date}/${slotId}`);
const emailKey = (email) => crypto.createHash("sha256").update(email.toLowerCase()).digest("hex").slice(0, 24);

async function read(path) {
  return (await ref(path).get()).val();
}

// Nieopłacona rezerwacja trzyma miejsce tylko do holdUntil - po tym czasie nie liczy się do limitu,
// nawet zanim expireStaleBookings() formalnie zmieni jej status.
function isEntryActive(entry, now) {
  return entry?.status === "confirmed" || (entry?.status === "awaiting_payment" && entry.holdUntil > now);
}

function activeEntries(node, now) {
  return Object.entries(node?.entries || {}).filter(([, e]) => isEntryActive(e, now));
}

// ---------- Kalendarz ----------

export async function getDaySchedule(date, now = Date.now()) {
  const [nodes, blocked] = await Promise.all([read(`slots/${date}`), read(`blocked/${date}`)]);

  return WALL.slots.map((slot) => {
    const node = nodes?.[slot.id];
    const active = activeEntries(node, now).map(([, e]) => e);
    return {
      ...slot,
      date,
      taken: active.length,
      free: Math.max(0, WALL.capacity - active.length),
      // Tylko skrócone imiona osób, które się na to zgodziły; reszta jako null.
      names: active.map((e) => e.name || null),
      blocked: blocked?.[slot.id] ? { reason: blocked[slot.id].reason || "" } : null,
      closed: now >= slotTimes(date, slot).bookingClosesAt,
      waitlistCount: Object.keys(node?.waitlist || {}).length,
    };
  });
}

function assertBookableSlot(input, now) {
  const date = input?.date;
  const slot = getSlot(input?.slotId);
  if (!isValidDate(date) || !slot || !bookableDates(now).includes(date)) {
    throw new BookingError("Ten termin nie jest dostępny.");
  }
  if (now >= slotTimes(date, slot).bookingClosesAt) {
    throw new BookingError("Zapisy na ten termin są już zamknięte.");
  }
  return { date, slot };
}

async function assertNotBlocked(date, slotId) {
  const blocked = await read(`blocked/${date}/${slotId}`);
  if (blocked) {
    throw new BookingError(`Ten termin jest zamknięty${blocked.reason ? `: ${blocked.reason}` : "."}`);
  }
}

function validatePerson(input) {
  const name = clean(input?.name, 80);
  const email = clean(input?.email, 200).toLowerCase();
  const phone = clean(input?.phone, 20);
  if (name.length < 2) throw new BookingError("Podaj imię i nazwisko.");
  if (!EMAIL_RE.test(email)) throw new BookingError("Podaj poprawny adres e-mail.");
  if (phone && !PHONE_RE.test(phone)) throw new BookingError("Podaj poprawny numer telefonu albo zostaw pole puste.");
  return { name, email, phone };
}

// ---------- Rezerwacje ----------

export async function getBooking(id) {
  if (typeof id !== "string" || !UUID_RE.test(id)) return null;
  const snapshot = await bookingRef(id).get();
  return snapshot.exists() ? snapshot.val() : null;
}

async function getBookings(ids) {
  return (await Promise.all(ids.map(getBooking))).filter(Boolean);
}

async function patchBooking(id, patch) {
  await bookingRef(id).update({ ...patch, updatedAt: Date.now() });
}

async function listUpcomingBookingsByEmail(email, now) {
  const index = (await read(`byEmail/${emailKey(email)}`)) || {};
  const ids = Object.entries(index)
    .filter(([, endAt]) => endAt > now)
    .map(([id]) => id);
  return (await getBookings(ids)).filter(
    (b) => b.status === "confirmed" || (b.status === "awaiting_payment" && b.holdUntil > now)
  );
}

export async function createBooking(input) {
  const now = Date.now();
  const { date, slot } = assertBookableSlot(input, now);
  const person = validatePerson(input);
  if (input?.acceptRules !== true) {
    throw new BookingError("Musisz zaakceptować zasady korzystania ze ściany i regulamin.");
  }
  await assertNotBlocked(date, slot.id);
  await expireStaleBookings(now).catch((err) => console.error("Wygaszanie rezerwacji nie powiodło się:", err));

  const mine = await listUpcomingBookingsByEmail(person.email, now);
  if (mine.some((b) => b.date === date && b.slotId === slot.id)) {
    throw new BookingError("Masz już rezerwację na ten termin - link do niej znajdziesz w mailu.");
  }
  if (mine.length >= WALL.maxActivePerEmail) {
    throw new BookingError(
      `Jeden adres e-mail może mieć najwyżej ${WALL.maxActivePerEmail} nadchodzące rezerwacje. Odbądź, opłać lub odwołaj którąś z obecnych.`
    );
  }

  const id = crypto.randomUUID();
  const showName = input?.showName === true;
  const displayName = shortName(person.name);
  const hold = holdUntil(date, slot, now);

  let full = false;
  const { committed } = await slotRef(date, slot.id).transaction((current) => {
    full = false;
    const node = current || {};
    if (activeEntries(node, now).length >= WALL.capacity) {
      full = true;
      return; // undefined = przerwij transakcję
    }
    return {
      ...node,
      entries: { ...(node.entries || {}), [id]: { name: showName ? displayName : null, status: "awaiting_payment", holdUntil: hold } },
    };
  });
  if (full) {
    throw new BookingError("Ktoś był szybszy - na ten termin nie ma już wolnych miejsc. Możesz zapisać się na listę rezerwową.");
  }
  if (!committed) throw new Error("Nie udało się zapisać rezerwacji - spróbuj ponownie.");

  const t = slotTimes(date, slot);
  const booking = {
    id,
    createdAt: now,
    updatedAt: now,
    status: "awaiting_payment",
    date,
    slotId: slot.id,
    start: slot.start,
    end: slot.end,
    startAt: t.start,
    endAt: t.end,
    codeFrom: t.codeFrom,
    codeTo: t.codeTo,
    holdUntil: hold,
    ...person,
    displayName,
    showName,
    price: WALL.price,
    rulesAcceptedAt: now,
  };

  try {
    await ref().update({
      [`bookings/${id}`]: booking,
      [`pending/${id}`]: hold,
      [`byEmail/${emailKey(person.email)}/${id}`]: t.end,
    });
  } catch (err) {
    await slotRef(date, slot.id).child(`entries/${id}`).remove().catch(() => {});
    throw err;
  }
  return booking;
}

/**
 * Atomowo zmienia status rezerwacji, jeśli obecny status jest na liście `from`.
 * Zwraca { booking, previous } albo null, gdy przejście jest niedozwolone.
 */
async function transitionBooking(id, from, to, extra = {}) {
  let previous = null;
  const { committed, snapshot } = await bookingRef(id).transaction((current) => {
    previous = null;
    if (current === null) return null;
    if (!from.includes(current.status)) return;
    previous = current.status;
    return { ...current, ...extra, status: to, updatedAt: Date.now() };
  });
  if (!committed || !previous) return null;
  if (to !== "awaiting_payment") await ref(`pending/${id}`).remove();
  return { booking: snapshot.val(), previous };
}

/** Wpisuje potwierdzoną rezerwację do slotu. Zwraca true, jeśli slot jest przez to przepełniony. */
async function claimSpot(booking) {
  let overbooked = false;
  await slotRef(booking.date, booking.slotId).transaction((current) => {
    const node = current || {};
    const now = Date.now();
    const others = activeEntries(node, now).filter(([id]) => id !== booking.id).length;
    overbooked = others >= WALL.capacity;
    return {
      ...node,
      entries: {
        ...(node.entries || {}),
        [booking.id]: { name: booking.showName ? booking.displayName : null, status: "confirmed", holdUntil: null },
      },
    };
  });
  return overbooked;
}

/** Zwalnia miejsce (wpis zostaje z nowym statusem) i powiadamia listę rezerwową. */
async function releaseSpot(booking) {
  await slotRef(booking.date, booking.slotId).child(`entries/${booking.id}`).update({ status: booking.status, holdUntil: null });
  await notifyWaitlist(booking.date, booking.slotId).catch((err) => console.error("Powiadomienie listy rezerwowej nie powiodło się:", err));
}

async function confirm(id, from, extra) {
  const result = await transitionBooking(id, from, "confirmed", { ...extra, confirmedAt: Date.now() });
  if (!result) return null;
  const overbooked = await claimSpot(result.booking);
  const patch = { access: await prepareAccess(result.booking) };
  if (result.previous !== "awaiting_payment") {
    patch.adminNote = overbooked
      ? "Płatność dotarła po wygaśnięciu lub anulowaniu rezerwacji, a slot jest już pełny. Skontaktuj się z tą osobą i w razie potrzeby zwróć płatność w panelu P24."
      : "Płatność dotarła po wygaśnięciu lub anulowaniu rezerwacji - miejsce zostało przywrócone.";
  }
  await patchBooking(id, patch);
  return { booking: { ...result.booking, ...patch }, previous: result.previous };
}

/** Wywoływane z webhooka P24 po poprawnej weryfikacji. */
export async function markBookingPaid(id, p24) {
  const result = await confirm(id, ["awaiting_payment", "expired", "cancelled"], {
    method: "p24",
    p24OrderId: p24.orderId,
    p24MethodId: p24.methodId ?? null,
    paidAt: Date.now(),
  });
  return result?.booking || null;
}

/** Zapamiętuje próbę płatności, żeby można było później zapytać P24 o jej stan. */
export async function recordP24Session(id, sessionId) {
  await bookingRef(id).child(`p24Sessions/${sessionId}`).set(Date.now());
}

export async function markBookingPaymentError(id, reason) {
  await patchBooking(id, { paymentError: reason, adminNote: `Błąd płatności: ${reason}` });
}

/** Sprawdza, czy rezerwację wciąż można opłacić (P24 albo karnetem). */
export function assertPayable(booking, now = Date.now()) {
  if (booking.status === "confirmed") throw new BookingError("Ta rezerwacja jest już potwierdzona.");
  if (booking.status !== "awaiting_payment" || booking.holdUntil <= now) {
    throw new BookingError("Ta rezerwacja wygasła lub została anulowana - zarezerwuj termin ponownie.");
  }
}

// ---------- Karnety ----------

async function findActivePass(email, date) {
  const pass = await read(`passes/${emailKey(email)}`);
  return pass && (!pass.validUntil || pass.validUntil >= date) ? pass : null;
}

/** Krok 1: sprawdza karnet i zwraca rezerwację, do której trzeba wysłać link potwierdzający. */
export async function preparePassVerification(booking) {
  const now = Date.now();
  assertPayable(booking, now);
  if (!(await findActivePass(booking.email, booking.date))) {
    throw new BookingError(
      `Nie znaleźliśmy ważnego karnetu dla adresu ${booking.email}. Jeśli masz karnet na inny adres, zarezerwuj termin z tego adresu albo napisz do klubu.`
    );
  }
  if (booking.passMailSentAt && now - booking.passMailSentAt < PASS_MAIL_COOLDOWN_MS) {
    throw new BookingError("Link już wysłaliśmy - sprawdź skrzynkę (także spam). Kolejny możesz wysłać za minutę.");
  }
  await patchBooking(booking.id, { passMailSentAt: now });
}

/** Krok 2: kliknięcie w link z maila potwierdza rezerwację bez płatności. */
export async function confirmWithPass(booking) {
  if (booking.status === "confirmed") return booking;
  assertPayable(booking);
  const pass = await findActivePass(booking.email, booking.date);
  if (!pass) throw new BookingError("Karnet przypisany do tego adresu wygasł lub został usunięty.");
  const result = await confirm(booking.id, ["awaiting_payment"], { method: "pass", passId: pass.id });
  if (!result) throw new BookingError("Nie udało się potwierdzić rezerwacji - odśwież stronę i spróbuj ponownie.");
  return result.booking;
}

export async function listPasses() {
  return Object.values((await read("passes")) || {}).sort((a, b) => a.name.localeCompare(b.name, "pl"));
}

export async function createPass(input) {
  const { name, email } = validatePerson(input);
  const validUntil = clean(input?.validUntil, 10);
  if (validUntil && !isValidDate(validUntil)) throw new BookingError("Podaj poprawną datę ważności karnetu.");

  const id = emailKey(email);
  const existing = await read(`passes/${id}`);
  if (existing) throw new BookingError(`Adres ${email} ma już karnet (${existing.name}). Usuń go, a potem dodaj nowy.`);

  const pass = { id, name, email, validUntil: validUntil || null, note: clean(input?.note, 200), createdAt: Date.now() };
  await ref(`passes/${id}`).set(pass);
  return pass;
}

export async function deletePass(id) {
  if (typeof id !== "string" || !KEY_RE.test(id)) throw new BookingError("Nie znaleziono karnetu.");
  await ref(`passes/${id}`).remove();
}

// ---------- Anulowanie i wygasanie ----------

export async function cancelBooking(id, { byAdmin = false } = {}) {
  const booking = await getBooking(id);
  if (!booking) throw new BookingError("Nie znaleziono rezerwacji.");
  const now = Date.now();
  const paidOnline = booking.status === "confirmed" && booking.method === "p24";

  if (!byAdmin) {
    if (now >= booking.startAt && booking.status === "confirmed") {
      throw new BookingError("Wejście już się zaczęło - nie można go odwołać.");
    }
    if (paidOnline && now > booking.startAt - WALL.paidCancelHoursBefore * 3600 * 1000) {
      throw new BookingError(
        `Opłacone wejście można odwołać najpóźniej ${WALL.paidCancelHoursBefore} h przed startem. W wyjątkowej sytuacji napisz do klubu.`
      );
    }
  }

  const result = await transitionBooking(id, ["awaiting_payment", "confirmed"], "cancelled", {
    cancelledAt: now,
    cancelledBy: byAdmin ? "admin" : "user",
    refundNeeded: paidOnline,
  });
  if (!result) throw new BookingError("Tej rezerwacji nie można już anulować.");
  await releaseSpot(result.booking);
  return result.booking;
}

/** Nieopłacone po czasie - oznaczamy jako wygasłe i zwalniamy miejsce. */
export async function expireStaleBookings(now = Date.now()) {
  const pending = (await read("pending")) || {};
  const stale = Object.entries(pending)
    .filter(([, hold]) => hold <= now)
    .map(([id]) => id);
  for (const id of stale) {
    const result = await transitionBooking(id, ["awaiting_payment"], "expired", { expiredAt: now });
    if (result) await releaseSpot(result.booking);
    else await ref(`pending/${id}`).remove(); // wpis nieaktualny (np. rezerwacja już opłacona)
  }
}

// ---------- Lista rezerwowa ----------

export async function joinWaitlist(input) {
  const now = Date.now();
  const { date, slot } = assertBookableSlot(input, now);
  const { name, email } = validatePerson(input);
  await assertNotBlocked(date, slot.id);

  const node = (await slotRef(date, slot.id).get()).val();
  if (activeEntries(node, now).length < WALL.capacity) {
    throw new BookingError("Na ten termin są wolne miejsca - możesz go od razu zarezerwować.");
  }
  await slotRef(date, slot.id).child(`waitlist/${emailKey(email)}`).set({ name, email, createdAt: now });
}

// Gdy zwolni się miejsce, piszemy do wszystkich z listy - kto pierwszy zarezerwuje, ten wchodzi.
async function notifyWaitlist(date, slotId) {
  const slot = getSlot(slotId);
  if (!slot || Date.now() >= slotTimes(date, slot).bookingClosesAt) return;
  const waitlistRef = slotRef(date, slotId).child("waitlist");
  const list = (await waitlistRef.get()).val();
  if (!list) return;
  await waitlistRef.remove();
  await sendWaitlistEmails(Object.values(list), { date, slot });
}

// ---------- Panel ----------

export async function listBookingsForDate(date) {
  if (!isValidDate(date)) return [];
  const nodes = (await read(`slots/${date}`)) || {};
  const ids = Object.values(nodes).flatMap((node) => Object.keys(node?.entries || {}));
  return (await getBookings(ids)).sort((a, b) => a.startAt - b.startAt || a.createdAt - b.createdAt);
}

export async function getBlockedSlots(date) {
  return (await read(`blocked/${date}`)) || {};
}

export async function setSlotBlocked(date, slotId, reason) {
  if (!isValidDate(date) || !getSlot(slotId)) throw new BookingError("Nieprawidłowy termin.");
  const blockedRef = ref(`blocked/${date}/${slotId}`);
  if (reason === null) await blockedRef.remove();
  else await blockedRef.set({ reason: clean(reason, 120), at: Date.now() });
}

export async function saveBookingNote(id, note) {
  if (!(await getBooking(id))) throw new BookingError("Nie znaleziono rezerwacji.");
  await patchBooking(id, { adminNote: clean(note, 2000) });
}

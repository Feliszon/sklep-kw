// Ścianka (SprayWall Składowa) - ustawienia i pomocnicze funkcje wspólne dla przeglądarki i serwera.
// Zmiana grafiku, ceny albo limitu = zmiana tutaj + ponowne wdrożenie.
export const WALL = {
  name: "SprayWall Składowa",
  address: "ul. Składowa 11/10, Poznań",
  capacity: 4, // maks. osób na slot
  price: 15, // zł za jedno wejście
  daysAhead: 14, // ile dni do przodu widać w kalendarzu
  codeBufferMin: 15, // kod ważny 15 min przed startem i 15 min po końcu slotu
  paymentGraceMin: 10, // nieopłacona rezerwacja przepada 10 min po starcie slotu
  minHoldMin: 20, // rezerwacja zrobiona w trakcie slotu - tyle minut na opłacenie
  closeBeforeEndMin: 30, // zapisy na slot zamykamy 30 min przed jego końcem
  paidCancelHoursBefore: 2, // opłacone wejście można odwołać najpóźniej 2 h przed startem
  maxActivePerEmail: 3, // ile nadchodzących rezerwacji może mieć jeden adres e-mail
  slots: [
    { id: "1600", start: "16:00", end: "18:00" },
    { id: "1800", start: "18:00", end: "20:00" },
    { id: "2000", start: "20:00", end: "22:00" },
    { id: "2200", start: "22:00", end: "24:00" },
  ],
};

export const BOOKING_STATUS = {
  awaiting_payment: { label: "Oczekuje na opłacenie", tone: "neutral" },
  confirmed: { label: "Potwierdzona", tone: "action" },
  cancelled: { label: "Anulowana", tone: "muted" },
  expired: { label: "Wygasła - brak płatności", tone: "muted" },
};

export function bookingStatusLabel(status) {
  return BOOKING_STATUS[status]?.label || status;
}

export const WALL_TZ = "Europe/Warsaw";
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MINUTE = 60 * 1000;

const partsFormat = new Intl.DateTimeFormat("en-CA", {
  timeZone: WALL_TZ,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

function zonedParts(ts) {
  return Object.fromEntries(partsFormat.formatToParts(new Date(ts)).map((p) => [p.type, p.value]));
}

/** Data "YYYY-MM-DD" w Poznaniu dla znacznika czasu. */
export function warsawDate(ts = Date.now()) {
  const p = zonedParts(ts);
  return `${p.year}-${p.month}-${p.day}`;
}

/** Znacznik czasu dla daty i godziny w Poznaniu ("24:00" = północ następnego dnia). Uwzględnia czas letni. */
export function warsawTime(date, hhmm) {
  const [y, m, d] = date.split("-").map(Number);
  const [h, min] = hhmm.split(":").map(Number);
  const wanted = Date.UTC(y, m - 1, d, h, min);
  let ts = wanted;
  for (let i = 0; i < 2; i++) {
    const p = zonedParts(ts);
    ts += wanted - Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day), Number(p.hour), Number(p.minute));
  }
  return ts;
}

function noonUtc(date) {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d, 12));
}

export function addDays(date, n) {
  const day = noonUtc(date);
  day.setUTCDate(day.getUTCDate() + n);
  return day.toISOString().slice(0, 10);
}

export function isValidDate(date) {
  return typeof date === "string" && DATE_RE.test(date) && addDays(date, 0) === date;
}

/** Dni widoczne w publicznym kalendarzu, od dziś. */
export function bookableDates(now = Date.now()) {
  const today = warsawDate(now);
  return Array.from({ length: WALL.daysAhead }, (_, i) => addDays(today, i));
}

export function getSlot(id) {
  return WALL.slots.find((s) => s.id === id) || null;
}

/** Wszystkie granice czasowe slotu w jednym miejscu. */
export function slotTimes(date, slot) {
  const start = warsawTime(date, slot.start);
  const end = warsawTime(date, slot.end);
  return {
    start,
    end,
    codeFrom: start - WALL.codeBufferMin * MINUTE,
    codeTo: end + WALL.codeBufferMin * MINUTE,
    bookingClosesAt: end - WALL.closeBeforeEndMin * MINUTE,
    paymentDeadline: start + WALL.paymentGraceMin * MINUTE,
    paidCancelDeadline: start - WALL.paidCancelHoursBefore * 60 * MINUTE,
  };
}

/** Do kiedy nieopłacona rezerwacja trzyma miejsce. */
export function holdUntil(date, slot, now = Date.now()) {
  const t = slotTimes(date, slot);
  return Math.min(t.end, Math.max(t.paymentDeadline, now + WALL.minHoldMin * MINUTE));
}

const WEEKDAYS_SHORT = ["Nd", "Pn", "Wt", "Śr", "Cz", "Pt", "Sb"];
const longDayFormat = new Intl.DateTimeFormat("pl-PL", { timeZone: "UTC", weekday: "long", day: "numeric", month: "long" });
const timeFormat = new Intl.DateTimeFormat("pl-PL", { timeZone: WALL_TZ, hour: "2-digit", minute: "2-digit" });
const dateTimeFormat = new Intl.DateTimeFormat("pl-PL", { timeZone: WALL_TZ, dateStyle: "short", timeStyle: "short" });

/** { weekday: "Wt", day: 27 } */
export function dayChip(date) {
  const d = noonUtc(date);
  return { weekday: WEEKDAYS_SHORT[d.getUTCDay()], day: d.getUTCDate() };
}

/** "Wtorek, 27 października" */
export function formatDayLong(date) {
  const text = longDayFormat.format(noonUtc(date));
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export function formatTime(ts) {
  return timeFormat.format(new Date(ts));
}

export function formatDateTime(ts) {
  return dateTimeFormat.format(new Date(ts));
}

export function slotLabel(slot) {
  return `${slot.start} – ${slot.end}`;
}

/** "jan kowalski" -> "Jan K." - tak pokazujemy zapisanych w publicznym kalendarzu. */
export function shortName(fullName) {
  const parts = String(fullName || "").trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "";
  const first = parts[0].charAt(0).toUpperCase() + parts[0].slice(1);
  const last = parts.length > 1 ? ` ${parts[parts.length - 1].charAt(0).toUpperCase()}.` : "";
  return first + last;
}

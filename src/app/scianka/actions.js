"use server";

import crypto from "crypto";
import { redirect } from "next/navigation";
import {
  BookingError,
  createBooking,
  joinWaitlist,
  getBooking,
  assertPayable,
  cancelBooking,
  preparePassVerification,
  confirmWithPass,
  recordP24Session,
} from "@/lib/wall";
import { bookingPath, isValidBookingToken, isValidPassToken } from "@/lib/wall-links";
import { registerTransaction, isP24Configured } from "@/lib/p24";
import {
  sendBookingCreatedEmail,
  sendBookingConfirmedEmail,
  sendPassVerificationEmail,
  sendBookingCancelledEmails,
} from "@/lib/wall-mailer";
import { WALL } from "@/lib/wall-config";
import { SITE_URL } from "@/lib/site";

// Server actions to publiczne endpointy - każda akcja na rezerwacji sprawdza podpisany link (id + t).

function failure(err, message) {
  if (err instanceof BookingError) return { error: err.message };
  console.error(message, err);
  return { error: message };
}

async function loadAuthorized(formData) {
  const id = String(formData.get("id") || "");
  const booking = await getBooking(id);
  if (!booking || !isValidBookingToken(id, formData.get("t"))) {
    throw new BookingError("Link do rezerwacji jest nieprawidłowy. Otwórz go ponownie z maila.");
  }
  return booking;
}

export async function createBookingAction(prevState, formData) {
  let booking;
  try {
    booking = await createBooking({
      date: formData.get("date"),
      slotId: formData.get("slotId"),
      name: formData.get("name"),
      email: formData.get("email"),
      phone: formData.get("phone"),
      showName: formData.get("showName") === "on",
      acceptRules: formData.get("acceptRules") === "on",
    });
  } catch (err) {
    return failure(err, "Nie udało się zarezerwować miejsca. Spróbuj ponownie.");
  }
  await sendBookingCreatedEmail(booking);
  redirect(bookingPath(booking));
}

export async function joinWaitlistAction(prevState, formData) {
  try {
    await joinWaitlist({
      date: formData.get("date"),
      slotId: formData.get("slotId"),
      name: formData.get("name"),
      email: formData.get("email"),
    });
  } catch (err) {
    return failure(err, "Nie udało się zapisać na listę rezerwową. Spróbuj ponownie.");
  }
  return { info: "Zapisane! Napiszemy do Ciebie, gdy zwolni się miejsce." };
}

export async function payBookingAction(prevState, formData) {
  let url;
  try {
    const booking = await loadAuthorized(formData);
    assertPayable(booking);
    if (!isP24Configured()) {
      throw new BookingError("Płatności online są chwilowo niedostępne. Spróbuj później albo napisz do klubu.");
    }
    const sessionId = `${booking.id}_${crypto.randomBytes(4).toString("hex")}`;
    await recordP24Session(booking.id, sessionId);
    url = await registerTransaction({
      sessionId,
      amount: Math.round(booking.price * 100),
      currency: "PLN",
      description: `Wejście ${WALL.name} ${booking.date} ${booking.start}`,
      email: booking.email,
      client: booking.name,
      country: "PL",
      language: "pl",
      urlReturn: `${SITE_URL}${bookingPath(booking)}&platnosc=1`,
      urlStatus: `${SITE_URL}/api/scianka/p24/webhook`,
      timeLimit: 15,
      regulationAccept: false,
      encoding: "UTF-8",
    });
  } catch (err) {
    return failure(err, "Nie udało się połączyć z systemem płatności. Spróbuj ponownie za chwilę.");
  }
  redirect(url);
}

export async function requestPassAction(prevState, formData) {
  try {
    const booking = await loadAuthorized(formData);
    await preparePassVerification(booking);
    await sendPassVerificationEmail(booking);
    return {
      info: `Wysłaliśmy link potwierdzający na ${booking.email}. Kliknij go, a wejście zostanie potwierdzone bez opłaty.`,
    };
  } catch (err) {
    return failure(err, "Nie udało się sprawdzić karnetu. Spróbuj ponownie.");
  }
}

export async function confirmPassAction(prevState, formData) {
  let confirmed;
  try {
    const booking = await getBooking(String(formData.get("r") || ""));
    if (!booking || !isValidPassToken(booking, formData.get("k"))) {
      throw new BookingError("Link jest nieprawidłowy. Otwórz go ponownie z maila.");
    }
    const wasConfirmed = booking.status === "confirmed";
    confirmed = await confirmWithPass(booking);
    if (!wasConfirmed) await sendBookingConfirmedEmail(confirmed);
  } catch (err) {
    return failure(err, "Nie udało się potwierdzić wejścia. Spróbuj ponownie.");
  }
  redirect(bookingPath(confirmed));
}

export async function cancelBookingAction(prevState, formData) {
  let cancelled;
  try {
    const booking = await loadAuthorized(formData);
    cancelled = await cancelBooking(booking.id);
    await sendBookingCancelledEmails(cancelled);
  } catch (err) {
    return failure(err, "Nie udało się anulować rezerwacji. Spróbuj ponownie.");
  }
  redirect(bookingPath(cancelled));
}

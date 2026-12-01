import "server-only";
import { verifyTransaction, getTransactionBySessionId, isP24Configured } from "./p24.js";
import { markBookingPaid, markBookingPaymentError } from "./wall.js";
import { sendBookingConfirmedEmail } from "./wall-mailer.js";

// Potwierdzanie płatności P24 za ściankę. Dwie drogi prowadzą do tej samej funkcji:
//  - webhook P24 (urlStatus) - główna ścieżka,
//  - zapytanie do P24 przy wejściu na stronę rezerwacji - zapas, gdy webhook się spóźnia albo nie
//    może dotrzeć (np. lokalnie na localhost).

const MAX_SESSIONS_CHECKED = 5;

/**
 * Sprawdza kwotę, robi verify w P24 (jeśli trzeba) i potwierdza rezerwację.
 * Zwraca { booking } po potwierdzeniu, { verified: false } gdy verify się nie udał (P24 ponowi webhook),
 * albo { rejected: true } przy niezgodnej kwocie.
 */
export async function settleP24Payment(booking, { sessionId, orderId, amount, currency, methodId, needsVerify = true }) {
  if (booking.status === "confirmed") return { booking };

  const expectedAmount = Math.round(booking.price * 100);
  if (Number(amount) !== expectedAmount || currency !== "PLN") {
    console.error("P24 (ścianka): kwota/waluta nie zgadza się z rezerwacją", { id: booking.id, expectedAmount, amount });
    await markBookingPaymentError(booking.id, `Niezgodna kwota: ${amount} gr zamiast ${expectedAmount} gr`);
    return { rejected: true };
  }

  if (needsVerify) {
    const verified = await verifyTransaction({ sessionId, orderId, amount, currency }).catch((err) => {
      console.error("P24 (ścianka): błąd verify", err.message);
      return false;
    });
    if (!verified) return { verified: false };
  }

  const paid = await markBookingPaid(booking.id, { orderId, methodId });
  if (paid) await sendBookingConfirmedEmail(paid);
  return { booking: paid || booking };
}

/** Pyta P24 o ostatnie próby płatności tej rezerwacji. Zwraca potwierdzoną rezerwację albo null. */
export async function syncP24Payment(booking) {
  if (!["awaiting_payment", "expired"].includes(booking.status) || !booking.p24Sessions || !isP24Configured()) {
    return null;
  }
  const sessions = Object.entries(booking.p24Sessions)
    .sort(([, a], [, b]) => b - a)
    .slice(0, MAX_SESSIONS_CHECKED)
    .map(([sessionId]) => sessionId);

  for (const sessionId of sessions) {
    try {
      const tx = await getTransactionBySessionId(sessionId);
      if (!tx || ![1, 2].includes(tx.status)) continue;
      const result = await settleP24Payment(booking, {
        sessionId,
        orderId: tx.orderId,
        amount: tx.amount,
        currency: tx.currency,
        methodId: tx.paymentMethod,
        needsVerify: tx.status === 1,
      });
      if (result.booking) return result.booking;
    } catch (err) {
      console.error("P24 (ścianka): sprawdzanie stanu płatności nie powiodło się", { sessionId, error: err.message });
    }
  }
  return null;
}

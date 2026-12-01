import {
  isNotificationSignatureValid,
  verifyTransaction,
  getP24Config,
  readNotification,
  NOTIFICATION_REQUIRED_FIELDS,
} from "@/lib/p24";
import { getBooking, markBookingPaid, markBookingPaymentError } from "@/lib/wall";
import { sendBookingConfirmedEmail } from "@/lib/wall-mailer";

/**
 * Powiadomienie P24 o płatności za wejście na ściankę (urlStatus z rejestracji w /scianka).
 * sessionId ma postać "<id rezerwacji>_<losowy sufiks>" - każda próba płatności to nowa transakcja P24.
 */
export async function POST(request) {
  const n = await readNotification(request).catch(() => null);
  if (!n || NOTIFICATION_REQUIRED_FIELDS.some((f) => n[f] === undefined)) {
    return new Response("Bad request", { status: 400 });
  }

  if (!isNotificationSignatureValid(n)) {
    console.warn("P24 webhook (ścianka): nieprawidłowy podpis", { sessionId: n.sessionId });
    return new Response("Invalid signature", { status: 400 });
  }

  const booking = await getBooking(String(n.sessionId).split("_")[0]);
  if (!booking) {
    console.error("P24 webhook (ścianka): nieznana rezerwacja", { sessionId: n.sessionId, orderId: n.orderId });
    return new Response("OK");
  }
  if (booking.status === "confirmed") {
    return new Response("OK"); // powtórzone powiadomienie albo już potwierdzone karnetem
  }

  const config = getP24Config();
  const expectedAmount = Math.round(booking.price * 100);
  if (Number(n.amount) !== expectedAmount || n.currency !== "PLN" || Number(n.merchantId) !== config.merchantId) {
    console.error("P24 webhook (ścianka): kwota/waluta nie zgadza się z rezerwacją", { id: booking.id, expectedAmount, amount: n.amount });
    await markBookingPaymentError(booking.id, `Niezgodna kwota: ${n.amount} gr zamiast ${expectedAmount} gr`);
    return new Response("OK");
  }

  const verified = await verifyTransaction({
    sessionId: n.sessionId,
    orderId: n.orderId,
    amount: n.amount,
    currency: n.currency,
  }).catch((err) => {
    console.error("P24 webhook (ścianka): błąd verify", err.message);
    return false;
  });
  if (!verified) {
    return new Response("Verification failed", { status: 500 }); // P24 ponowi powiadomienie
  }

  const paid = await markBookingPaid(booking.id, { orderId: n.orderId, methodId: n.methodId });
  if (paid) await sendBookingConfirmedEmail(paid);

  return new Response("OK");
}

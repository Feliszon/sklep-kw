import { isNotificationSignatureValid, getP24Config, readNotification, NOTIFICATION_REQUIRED_FIELDS } from "@/lib/p24";
import { getBooking } from "@/lib/wall";
import { settleP24Payment } from "@/lib/wall-payments";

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
  if (Number(n.merchantId) !== getP24Config().merchantId) {
    console.error("P24 webhook (ścianka): obcy merchantId", { id: booking.id, merchantId: n.merchantId });
    return new Response("OK");
  }

  const result = await settleP24Payment(booking, {
    sessionId: n.sessionId,
    orderId: n.orderId,
    amount: n.amount,
    currency: n.currency,
    methodId: n.methodId,
  });
  if (result.verified === false) {
    return new Response("Verification failed", { status: 500 }); // P24 ponowi powiadomienie
  }
  return new Response("OK");
}

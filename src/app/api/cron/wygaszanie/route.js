import { safeEqual } from "@/lib/auth";
import { expireStaleOrders } from "@/lib/orders";
import { expireStaleBookings } from "@/lib/wall";

export const dynamic = "force-dynamic";

/**
 * W3: wygaszanie nieopłaconych zamówień i rezerwacji ścianki niezależnie od ruchu na stronie.
 * Wywołuje go Cloud Scheduler co 10 minut (konfiguracja w README):
 *   POST /api/cron/wygaszanie   nagłówek  Authorization: Bearer <CRON_SECRET>
 */
async function handle(request) {
  const secret = process.env.CRON_SECRET;
  const auth = request.headers.get("authorization") || "";
  if (!secret || secret.length < 32 || !safeEqual(auth, `Bearer ${secret}`)) {
    return new Response("Unauthorized", { status: 401 });
  }

  const results = await Promise.allSettled([expireStaleOrders(), expireStaleBookings()]);
  const failed = results.filter((r) => r.status === "rejected");
  for (const r of failed) console.error("Cron wygaszania:", r.reason);
  return Response.json({ ok: failed.length === 0 }, { status: failed.length ? 500 : 200 });
}

export const POST = handle;
export const GET = handle;

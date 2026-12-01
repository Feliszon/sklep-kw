import Link from "next/link";
import { getBooking } from "@/lib/wall";
import { isValidPassToken, bookingPath } from "@/lib/wall-links";
import { WALL, formatDayLong, slotLabel } from "@/lib/wall-config";
import ConfirmPassForm from "./ConfirmPassForm";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Potwierdzenie karnetem",
  robots: { index: false, follow: false },
};

// Link z maila prowadzi tutaj, a potwierdzenie wymaga kliknięcia przycisku (POST) - skanery linków
// w skrzynkach pocztowych otwierają adresy GET i nie mogą niczego potwierdzić za użytkownika.
export default async function ConfirmPassPage({ searchParams }) {
  const { r, k } = await searchParams;
  const booking = await getBooking(r);
  const valid = booking && isValidPassToken(booking, k);

  return (
    <main className="fade-in mx-auto max-w-xl px-4 py-20">
      <h1 className="font-[family-name:var(--font-display)] mb-6 text-2xl font-semibold uppercase tracking-wide text-black">
        Wejście na karnet
      </h1>

      {!valid && (
        <p className="rounded-xl border border-neutral-200 bg-white p-5 text-sm text-neutral-700">
          Link jest nieprawidłowy. Otwórz go ponownie z maila albo wróć do{" "}
          <Link href="/scianka" className="font-medium text-[#5f8f22] underline">
            kalendarza
          </Link>
          .
        </p>
      )}

      {valid && (
        <section className="rounded-xl border border-neutral-200 bg-white p-5">
          <p className="mb-1 text-sm text-neutral-500">{WALL.name}</p>
          <p className="mb-4 text-black">
            {formatDayLong(booking.date)}, <span className="font-[family-name:var(--font-mono)]">{slotLabel(booking)}</span>
          </p>
          {booking.status === "confirmed" ? (
            <Link href={bookingPath(booking)} className="text-sm font-semibold uppercase tracking-wide text-[#5f8f22] hover:underline">
              Wejście już potwierdzone - pokaż rezerwację →
            </Link>
          ) : (
            <ConfirmPassForm r={booking.id} k={k} />
          )}
        </section>
      )}
    </main>
  );
}

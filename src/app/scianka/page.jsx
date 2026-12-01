import Link from "next/link";
import { getDaySchedule, expireStaleBookings } from "@/lib/wall";
import { WALL, bookableDates, dayChip, formatDayLong } from "@/lib/wall-config";
import { formatPrice } from "@/lib/shipping";
import SlotCard from "./SlotCard";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Ścianka - rezerwacja wejść",
  description: `Kalendarz i rezerwacja wejść na ${WALL.name} Klubu Wysokogórskiego w Poznaniu.`,
  alternates: { canonical: "/scianka" },
};

async function loadSchedule(requestedDate) {
  const now = Date.now();
  const dates = bookableDates(now);
  const date = dates.includes(requestedDate) ? requestedDate : dates[0];
  await expireStaleBookings(now).catch((err) => console.error("Wygaszanie rezerwacji nie powiodło się:", err));
  return { dates, date, slots: await getDaySchedule(date, now) };
}

export default async function SciankaPage({ searchParams }) {
  const { dzien } = await searchParams;
  const { dates, date, slots } = await loadSchedule(dzien);

  return (
    <main>
      <div className="relative overflow-hidden border-b border-neutral-800 bg-[#14140F]">
        <svg
          className="pointer-events-none absolute inset-0 h-full w-full opacity-[0.18]"
          viewBox="0 0 1000 240"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <path d="M0 200 Q 150 120 300 200 T 600 200 T 1000 200" stroke="#8DC63F" strokeWidth="1.5" fill="none" />
          <path d="M0 225 Q 150 165 300 225 T 600 225 T 1000 225" stroke="white" strokeWidth="1" fill="none" />
          <path d="M0 170 Q 150 70 300 170 T 600 170 T 1000 170" stroke="white" strokeWidth="0.75" fill="none" />
        </svg>
        <div className="fade-in relative mx-auto max-w-6xl px-4 py-14 sm:py-20">
          <p className="mb-4 font-[family-name:var(--font-mono)] text-xs uppercase tracking-[0.35em] text-[#8DC63F]">
            KW Poznań · {WALL.address}
          </p>
          <h1 className="font-[family-name:var(--font-display)] text-4xl font-semibold uppercase leading-[0.95] tracking-wide text-white sm:text-5xl">
            {WALL.name}
          </h1>
          <ul className="mt-6 flex flex-wrap gap-x-6 gap-y-2 text-sm text-neutral-400">
            <li>Maks. {WALL.capacity} osoby na slot</li>
            <li>{formatPrice(WALL.price)} za wejście lub karnet klubowy</li>
            <li>Kod do skrytki {WALL.codeBufferMin} min przed startem</li>
          </ul>
        </div>
      </div>

      <div className="mx-auto max-w-3xl px-4 py-10">
        <h2 className="mb-3 text-xs font-semibold uppercase tracking-wide text-neutral-500">Wybierz dzień</h2>
        <nav className="-mx-4 mb-8 flex gap-2 overflow-x-auto px-4 pb-2" aria-label="Dni">
          {dates.map((d) => {
            const chip = dayChip(d);
            const active = d === date;
            return (
              <Link
                key={d}
                href={`/scianka?dzien=${d}`}
                scroll={false}
                aria-current={active ? "date" : undefined}
                className={`flex min-w-14 shrink-0 flex-col items-center rounded-lg border px-3 py-2 transition ${
                  active ? "border-black bg-black text-white" : "border-neutral-300 bg-white text-black hover:border-black"
                }`}
              >
                <span className={`text-[11px] font-semibold uppercase ${active ? "text-[#8DC63F]" : "text-neutral-500"}`}>
                  {chip.weekday}
                </span>
                <span className="font-[family-name:var(--font-display)] text-lg font-semibold">{chip.day}</span>
              </Link>
            );
          })}
        </nav>

        <div className="mb-4 flex items-baseline justify-between gap-4">
          <h2 className="font-[family-name:var(--font-display)] text-xl font-semibold uppercase tracking-wide text-black">
            {formatDayLong(date)}
          </h2>
          <span className="text-xs text-neutral-500">Sloty treningowe</span>
        </div>

        <div className="flex flex-col gap-3">
          {slots.map((slot) => (
            <SlotCard key={`${date}-${slot.id}`} slot={slot} capacity={WALL.capacity} />
          ))}
        </div>

        <p className="mt-8 text-sm text-neutral-600">
          Rezerwacja blokuje miejsce - opłać je przed wejściem albo potwierdź karnetem. Nieopłacona rezerwacja przepada{" "}
          {WALL.paymentGraceMin} min po rozpoczęciu slotu. Przed rezerwacją przeczytaj{" "}
          <Link href="/scianka/zasady" className="font-medium text-[#5f8f22] underline">
            zasady korzystania ze ściany
          </Link>
          .
        </p>
      </div>
    </main>
  );
}

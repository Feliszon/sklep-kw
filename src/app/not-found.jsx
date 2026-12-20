import Link from "next/link";
import { SELLER } from "@/lib/seller";

export const metadata = { title: "Nie znaleziono strony" };

// W8: polska strona 404 zamiast domyślnej angielskiej z Next.js.
export default function NotFound() {
  return (
    <main className="fade-in mx-auto max-w-xl px-4 py-24 text-center">
      <p className="font-[family-name:var(--font-mono)] text-xs uppercase tracking-wide text-neutral-500">Błąd 404</p>
      <h1 className="font-[family-name:var(--font-display)] mt-2 text-3xl font-semibold uppercase tracking-wide text-black">
        Nie ma takiej strony
      </h1>
      <p className="mt-4 text-neutral-700">
        Link mógł się zdezaktualizować albo produkt został usunięty z oferty.
      </p>
      <div className="mt-8 flex flex-wrap justify-center gap-3">
        <Link
          href="/sklep"
          className="rounded-md bg-[#14140F] px-5 py-2.5 text-sm font-semibold uppercase tracking-wide text-white transition hover:bg-black"
        >
          Wróć do sklepu
        </Link>
        <Link
          href="/scianka"
          className="rounded-md border border-neutral-300 px-5 py-2.5 text-sm font-semibold uppercase tracking-wide text-[#14140F] transition hover:border-[#8DC63F]"
        >
          Rezerwacja ścianki
        </Link>
      </div>
      <p className="mt-10 text-sm text-neutral-500">
        Pytania? Napisz na <a className="text-[#5f8f22] underline" href={`mailto:${SELLER.email}`}>{SELLER.email}</a>.
      </p>
    </main>
  );
}

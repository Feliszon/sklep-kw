"use client";

import { useEffect } from "react";
import Link from "next/link";
import { SELLER } from "@/lib/seller";

// W8: błąd w renderze strony (np. chwilowa niedostępność bazy) - zamiast domyślnego "Application error".
export default function Error({ error, reset }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <main className="fade-in mx-auto max-w-xl px-4 py-24 text-center">
      <p className="font-[family-name:var(--font-mono)] text-xs uppercase tracking-wide text-neutral-500">Błąd</p>
      <h1 className="font-[family-name:var(--font-display)] mt-2 text-3xl font-semibold uppercase tracking-wide text-black">
        Coś poszło nie tak
      </h1>
      <p className="mt-4 text-neutral-700">
        Nie udało się wczytać tej strony. Spróbuj ponownie za chwilę. Jeśli płaciłeś, nie płać drugi raz - status
        zamówienia przyjdzie mailem.
      </p>
      <div className="mt-8 flex flex-wrap justify-center gap-3">
        <button
          type="button"
          onClick={() => reset()}
          className="rounded-md bg-[#14140F] px-5 py-2.5 text-sm font-semibold uppercase tracking-wide text-white transition hover:bg-black"
        >
          Spróbuj ponownie
        </button>
        <Link
          href="/sklep"
          className="rounded-md border border-neutral-300 px-5 py-2.5 text-sm font-semibold uppercase tracking-wide text-[#14140F] transition hover:border-[#8DC63F]"
        >
          Wróć do sklepu
        </Link>
      </div>
      <p className="mt-10 text-sm text-neutral-500">
        Problem się powtarza? Napisz na{" "}
        <a className="text-[#5f8f22] underline" href={`mailto:${SELLER.email}`}>{SELLER.email}</a>
        {error?.digest ? ` (kod błędu: ${error.digest})` : ""}.
      </p>
    </main>
  );
}

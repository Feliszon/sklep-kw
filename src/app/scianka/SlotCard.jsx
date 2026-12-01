"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import { createBookingAction, joinWaitlistAction } from "./actions";

const INPUT = "w-full rounded-md border border-neutral-300 px-3 py-2 text-sm";
const PRIMARY =
  "rounded-md bg-[#8DC63F] px-4 py-2 text-xs font-semibold uppercase tracking-wide text-white transition hover:bg-[#7ab332] disabled:opacity-50";
const SECONDARY =
  "rounded-md border border-neutral-300 px-4 py-2 text-xs font-semibold uppercase tracking-wide text-black transition hover:border-black disabled:opacity-50";

function slotState(slot, capacity) {
  if (slot.blocked) return { dot: "bg-neutral-300", text: `Zamknięte${slot.blocked.reason ? ` - ${slot.blocked.reason}` : ""}` };
  if (slot.closed) return { dot: "bg-neutral-300", text: "Zapisy zamknięte" };
  if (slot.free === 0) return { dot: "bg-red-500", text: `Pełne obłożenie (0/${capacity})`, full: true };
  return { dot: slot.free === 1 ? "bg-orange-400" : "bg-[#8DC63F]", text: `Wolne miejsca: ${slot.free}/${capacity}`, open: true };
}

function namesText(names) {
  if (names.length === 0) return "brak";
  const visible = names.filter(Boolean);
  const hidden = names.length - visible.length;
  const parts = [...visible];
  if (hidden > 0) parts.push(visible.length ? `+${hidden} os.` : `${hidden} os.`);
  return parts.join(", ");
}

export default function SlotCard({ slot, capacity }) {
  const [mode, setMode] = useState(null); // null | "book" | "waitlist"
  const state = slotState(slot, capacity);

  return (
    <section className="rounded-xl border border-neutral-200 bg-white p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <span className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${state.dot}`} aria-hidden="true" />
          <div>
            <p className="font-[family-name:var(--font-mono)] text-base font-semibold text-black">
              {slot.start} – {slot.end}
            </p>
            <p className="text-sm text-neutral-600">{state.text}</p>
            {!slot.blocked && <p className="mt-1 text-xs text-neutral-500">Zapisani: {namesText(slot.names)}</p>}
          </div>
        </div>

        {mode === null && state.open && (
          <button type="button" className={PRIMARY} onClick={() => setMode("book")}>
            Zarezerwuj slot
          </button>
        )}
        {mode === null && state.full && !slot.closed && (
          <button type="button" className={SECONDARY} onClick={() => setMode("waitlist")}>
            Lista rezerwowa{slot.waitlistCount ? ` (${slot.waitlistCount})` : ""}
          </button>
        )}
      </div>

      {mode === "book" && <BookingForm slot={slot} onClose={() => setMode(null)} />}
      {mode === "waitlist" && <WaitlistForm slot={slot} onClose={() => setMode(null)} />}
    </section>
  );
}

function BookingForm({ slot, onClose }) {
  const [state, action, pending] = useActionState(createBookingAction, null);
  // Pola kontrolowane - React czyści niekontrolowany formularz po akcji, a przy błędzie dane mają zostać.
  const [form, setForm] = useState({ name: "", email: "", phone: "", showName: false, acceptRules: false });
  const field = (key) => ({
    value: form[key],
    onChange: (e) => setForm((f) => ({ ...f, [key]: e.target.value })),
  });
  const checkbox = (key) => ({
    checked: form[key],
    onChange: (e) => setForm((f) => ({ ...f, [key]: e.target.checked })),
  });

  return (
    <form action={action} className="mt-4 flex flex-col gap-3 border-t border-neutral-100 pt-4">
      <input type="hidden" name="date" value={slot.date} />
      <input type="hidden" name="slotId" value={slot.id} />
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <label className="flex flex-col gap-1 text-xs font-semibold uppercase tracking-wide text-neutral-500">
          Imię i nazwisko
          <input name="name" required autoComplete="name" className={INPUT} {...field("name")} />
        </label>
        <label className="flex flex-col gap-1 text-xs font-semibold uppercase tracking-wide text-neutral-500">
          E-mail
          <input name="email" type="email" required autoComplete="email" className={INPUT} {...field("email")} />
        </label>
        <label className="flex flex-col gap-1 text-xs font-semibold uppercase tracking-wide text-neutral-500 sm:col-span-2">
          Telefon (opcjonalnie)
          <input name="phone" type="tel" autoComplete="tel" className={INPUT} {...field("phone")} />
        </label>
      </div>

      <label className="flex items-start gap-2 text-sm text-neutral-700">
        <input type="checkbox" name="showName" className="mt-1" {...checkbox("showName")} />
        <span>
          Pokaż moje imię i inicjał nazwiska (np. „Jan K.”) na liście zapisanych w kalendarzu - żeby inni wiedzieli, z kim
          trenują. Bez zgody widać tylko liczbę osób.
        </span>
      </label>
      <label className="flex items-start gap-2 text-sm text-neutral-700">
        <input type="checkbox" name="acceptRules" required className="mt-1" {...checkbox("acceptRules")} />
        <span>
          Akceptuję{" "}
          <Link href="/scianka/zasady" target="_blank" className="font-medium text-[#5f8f22] underline">
            zasady korzystania ze ściany
          </Link>{" "}
          i{" "}
          <Link href="/regulamin" target="_blank" className="font-medium text-[#5f8f22] underline">
            regulamin
          </Link>
          .
        </span>
      </label>

      {state?.error && <p className="text-sm text-red-600">{state.error}</p>}

      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={pending} className={PRIMARY}>
          {pending ? "Rezerwuję…" : "Rezerwuję miejsce"}
        </button>
        <button type="button" onClick={onClose} className={SECONDARY}>
          Anuluj
        </button>
      </div>
      <p className="text-xs text-neutral-500">Na następnym kroku opłacisz wejście lub potwierdzisz je karnetem.</p>
    </form>
  );
}

function WaitlistForm({ slot, onClose }) {
  const [state, action, pending] = useActionState(joinWaitlistAction, null);
  const [form, setForm] = useState({ name: "", email: "" });
  const field = (key) => ({
    value: form[key],
    onChange: (e) => setForm((f) => ({ ...f, [key]: e.target.value })),
  });

  if (state?.info) {
    return <p className="mt-4 border-t border-neutral-100 pt-4 text-sm text-[#3f6314]">{state.info}</p>;
  }

  return (
    <form action={action} className="mt-4 flex flex-col gap-3 border-t border-neutral-100 pt-4">
      <input type="hidden" name="date" value={slot.date} />
      <input type="hidden" name="slotId" value={slot.id} />
      <p className="text-sm text-neutral-600">
        Gdy ktoś zwolni miejsce, wyślemy maila do wszystkich osób z listy - kto pierwszy zarezerwuje, ten wchodzi.
      </p>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <input name="name" required placeholder="Imię i nazwisko" autoComplete="name" className={INPUT} {...field("name")} />
        <input name="email" type="email" required placeholder="E-mail" autoComplete="email" className={INPUT} {...field("email")} />
      </div>
      {state?.error && <p className="text-sm text-red-600">{state.error}</p>}
      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={pending} className={PRIMARY}>
          {pending ? "Zapisuję…" : "Zapisz mnie"}
        </button>
        <button type="button" onClick={onClose} className={SECONDARY}>
          Anuluj
        </button>
      </div>
    </form>
  );
}

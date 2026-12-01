"use client";

import { useActionState, useState } from "react";
import {
  adminCancelBookingAction,
  saveBookingNoteAction,
  setSlotBlockedAction,
  saveLockSettingsAction,
  createPassAction,
  deletePassAction,
} from "./actions";

const INPUT = "rounded-md border border-neutral-300 px-3 py-2 text-sm";
const PRIMARY =
  "rounded-md bg-[#8DC63F] px-4 py-2 text-xs font-semibold uppercase tracking-wide text-white transition hover:bg-[#7ab332] disabled:opacity-50";
const SECONDARY =
  "rounded-md border border-neutral-300 px-3 py-1.5 text-xs font-semibold uppercase tracking-wide hover:border-black disabled:opacity-50";
const DANGER =
  "rounded-md border border-red-300 px-3 py-1.5 text-xs font-semibold uppercase tracking-wide text-red-700 hover:bg-red-50 disabled:opacity-50";

function Feedback({ state, savedLabel = "Zapisano" }) {
  if (state?.error) return <span className="text-xs text-red-600">{state.error}</span>;
  if (state?.saved) return <span className="text-xs text-neutral-500">{savedLabel}</span>;
  return null;
}

export function CancelBookingButton({ id, paid }) {
  const [state, action, pending] = useActionState(adminCancelBookingAction, null);
  const question = paid
    ? "Anulować opłaconą rezerwację? Osoba dostanie maila, a zwrot zrób w panelu Przelewy24."
    : "Anulować rezerwację? Osoba dostanie maila, a miejsce się zwolni.";
  return (
    <form
      action={action}
      onSubmit={(e) => {
        if (!window.confirm(question)) e.preventDefault();
      }}
      className="flex items-center gap-2"
    >
      <input type="hidden" name="id" value={id} />
      <button type="submit" disabled={pending} className={DANGER}>
        Anuluj
      </button>
      {state?.error && <span className="text-xs text-red-600">{state.error}</span>}
    </form>
  );
}

export function BookingNoteForm({ id, note }) {
  const [state, action, pending] = useActionState(saveBookingNoteAction, null);
  return (
    <form action={action} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="id" value={id} />
      <input name="adminNote" defaultValue={note || ""} placeholder="Notatka wewnętrzna" className={`${INPUT} min-w-0 flex-1 py-1 text-xs`} />
      <button type="submit" disabled={pending} className={SECONDARY}>
        Zapisz
      </button>
      <Feedback state={state} />
    </form>
  );
}

export function BlockSlotForm({ date, slotId, blocked }) {
  const [state, action, pending] = useActionState(setSlotBlockedAction, null);
  return (
    <form action={action} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="date" value={date} />
      <input type="hidden" name="slotId" value={slotId} />
      <input type="hidden" name="block" value={blocked ? "0" : "1"} />
      {!blocked && <input name="reason" placeholder="Powód (widoczny publicznie)" className={`${INPUT} py-1 text-xs`} />}
      <button type="submit" disabled={pending} className={blocked ? SECONDARY : DANGER}>
        {blocked ? "Otwórz slot" : "Zamknij slot"}
      </button>
      {state?.error && <span className="text-xs text-red-600">{state.error}</span>}
    </form>
  );
}

export function LockSettingsForm({ settings }) {
  const [state, action, pending] = useActionState(saveLockSettingsAction, null);
  return (
    <form action={action} className="flex flex-col gap-3">
      <label className="flex flex-col gap-1 text-xs font-semibold uppercase tracking-wide text-neutral-500">
        Kod do skrytki
        <input name="lockCode" defaultValue={settings.lockCode} placeholder="np. 8392#" className={`${INPUT} font-[family-name:var(--font-mono)]`} />
      </label>
      <label className="flex flex-col gap-1 text-xs font-semibold uppercase tracking-wide text-neutral-500">
        Dodatkowe informacje dla wchodzących
        <textarea name="lockInstructions" rows={3} defaultValue={settings.lockInstructions} className={INPUT} />
      </label>
      <div className="flex items-center gap-3">
        <button type="submit" disabled={pending} className={PRIMARY}>
          Zapisz
        </button>
        <Feedback state={state} />
      </div>
    </form>
  );
}

export function PassForm() {
  const [state, action, pending] = useActionState(createPassAction, null);
  const empty = { name: "", email: "", validUntil: "", note: "" };
  const [form, setForm] = useState(empty);
  const [lastCreated, setLastCreated] = useState(null);
  // Po dodaniu karnetu czyścimy formularz (pola są kontrolowane, żeby przy błędzie dane zostały).
  if (state?.created && state.created !== lastCreated) {
    setLastCreated(state.created);
    setForm(empty);
  }
  const field = (key) => ({ value: form[key], onChange: (e) => setForm((f) => ({ ...f, [key]: e.target.value })) });

  return (
    <form action={action} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      <input name="name" required placeholder="Imię i nazwisko" className={INPUT} {...field("name")} />
      <input name="email" type="email" required placeholder="E-mail (ten sam, którym rezerwuje)" className={INPUT} {...field("email")} />
      <label className="flex flex-col gap-1 text-xs font-semibold uppercase tracking-wide text-neutral-500">
        Ważny do (puste = bezterminowo)
        <input name="validUntil" type="date" className={INPUT} {...field("validUntil")} />
      </label>
      <label className="flex flex-col gap-1 text-xs font-semibold uppercase tracking-wide text-neutral-500">
        Notatka
        <input name="note" placeholder="np. karnet roczny 2027" className={INPUT} {...field("note")} />
      </label>
      <div className="flex items-center gap-3 sm:col-span-2">
        <button type="submit" disabled={pending} className={PRIMARY}>
          Dodaj karnet
        </button>
        <Feedback state={state} savedLabel="Dodano" />
      </div>
    </form>
  );
}

export function DeletePassButton({ id, name }) {
  const [state, action, pending] = useActionState(deletePassAction, null);
  return (
    <form
      action={action}
      onSubmit={(e) => {
        if (!window.confirm(`Usunąć karnet: ${name}?`)) e.preventDefault();
      }}
    >
      <input type="hidden" name="id" value={id} />
      <button type="submit" disabled={pending} className={DANGER}>
        Usuń
      </button>
      {state?.error && <span className="ml-2 text-xs text-red-600">{state.error}</span>}
    </form>
  );
}

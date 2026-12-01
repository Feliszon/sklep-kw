"use client";

import { useActionState } from "react";
import { payBookingAction, requestPassAction, cancelBookingAction } from "../../actions";

const PRIMARY =
  "rounded-md bg-[#8DC63F] px-4 py-2 text-xs font-semibold uppercase tracking-wide text-white transition hover:bg-[#7ab332] disabled:opacity-50";
const SECONDARY =
  "rounded-md border border-neutral-300 px-4 py-2 text-xs font-semibold uppercase tracking-wide text-black transition hover:border-black disabled:opacity-50";
const DANGER =
  "rounded-md border border-red-300 px-4 py-2 text-xs font-semibold uppercase tracking-wide text-red-700 transition hover:bg-red-50 disabled:opacity-50";

function Ids({ ids }) {
  return (
    <>
      <input type="hidden" name="id" value={ids.id} />
      <input type="hidden" name="t" value={ids.t} />
    </>
  );
}

function Result({ state }) {
  if (state?.error) return <p className="mt-2 text-sm text-red-600">{state.error}</p>;
  if (state?.info) return <p className="mt-2 text-sm text-[#3f6314]">{state.info}</p>;
  return null;
}

export function PayButton({ ids, label }) {
  const [state, action, pending] = useActionState(payBookingAction, null);
  return (
    <form action={action}>
      <Ids ids={ids} />
      <button type="submit" disabled={pending} className={PRIMARY}>
        {pending ? "Łączę z Przelewy24…" : label}
      </button>
      <Result state={state} />
    </form>
  );
}

export function PassButton({ ids }) {
  const [state, action, pending] = useActionState(requestPassAction, null);
  return (
    <form action={action}>
      <Ids ids={ids} />
      <button type="submit" disabled={pending} className={SECONDARY}>
        {pending ? "Sprawdzam…" : "Weryfikuj karnet i odbierz kod"}
      </button>
      <Result state={state} />
    </form>
  );
}

export function CancelButton({ ids, paid }) {
  const [state, action, pending] = useActionState(cancelBookingAction, null);
  const question = paid
    ? "Odwołać opłacone wejście? Zwrot pieniędzy zrobimy w ciągu 14 dni."
    : "Zwolnić miejsce? Rezerwacja zostanie anulowana.";
  return (
    <form
      action={action}
      onSubmit={(e) => {
        if (!window.confirm(question)) e.preventDefault();
      }}
    >
      <Ids ids={ids} />
      <button type="submit" disabled={pending} className={DANGER}>
        {pending ? "Anuluję…" : "Anuluj rezerwację"}
      </button>
      <Result state={state} />
    </form>
  );
}

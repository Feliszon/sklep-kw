"use client";

import { useActionState } from "react";
import { confirmPassAction } from "../actions";

export default function ConfirmPassForm({ r, k }) {
  const [state, action, pending] = useActionState(confirmPassAction, null);
  return (
    <form action={action}>
      <input type="hidden" name="r" value={r} />
      <input type="hidden" name="k" value={k} />
      <button
        type="submit"
        disabled={pending}
        className="rounded-md bg-[#8DC63F] px-4 py-2 text-xs font-semibold uppercase tracking-wide text-white transition hover:bg-[#7ab332] disabled:opacity-50"
      >
        {pending ? "Potwierdzam…" : "Potwierdzam - wchodzę na karnet"}
      </button>
      {state?.error && <p className="mt-2 text-sm text-red-600">{state.error}</p>}
    </form>
  );
}

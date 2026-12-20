import Link from "next/link";
import { listPasses } from "@/lib/wall";
import { warsawDate } from "@/lib/wall-config";
import { PassForm, DeletePassButton } from "../WallForms";
import { requireAdmin } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function AdminPassesPage() {
  await requireAdmin(); // K2: layout nie chroni strony przy częściowym renderowaniu
  const passes = await listPasses();
  const today = warsawDate();

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center justify-between gap-4">
        <h1 className="font-[family-name:var(--font-display)] text-xl font-semibold uppercase tracking-wide text-black">
          Karnety klubowe
        </h1>
        <Link href="/admin/scianka" className="text-sm font-semibold uppercase tracking-wide text-neutral-500 hover:text-black">
          ← Ścianka
        </Link>
      </div>

      <section className="rounded-xl border border-neutral-200 bg-white p-5">
        <p className="mb-4 text-sm text-neutral-600">
          Osoba z ważnym karnetem potwierdza wejście bez opłaty - dostaje link na adres e-mail podany tutaj, więc musi
          rezerwować z tego samego adresu.
        </p>
        <PassForm />
      </section>

      <div className="overflow-x-auto rounded-xl border border-neutral-200 bg-white">
        {passes.length === 0 ? (
          <p className="p-6 text-sm text-neutral-500">Brak karnetów.</p>
        ) : (
          <table className="w-full text-left text-sm">
            <thead className="border-b border-neutral-200 bg-neutral-50 text-xs uppercase tracking-wide text-neutral-500">
              <tr>
                <th className="px-4 py-3">Osoba</th>
                <th className="px-4 py-3">E-mail</th>
                <th className="px-4 py-3">Ważny do</th>
                <th className="px-4 py-3">Notatka</th>
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100">
              {passes.map((p) => {
                const expired = p.validUntil && p.validUntil < today;
                return (
                  <tr key={p.id} className={expired ? "text-neutral-400" : ""}>
                    <td className="px-4 py-3 font-semibold">{p.name}</td>
                    <td className="px-4 py-3">{p.email}</td>
                    <td className="px-4 py-3 font-[family-name:var(--font-mono)] text-xs">
                      {p.validUntil || "bezterminowo"}
                      {expired && " (wygasł)"}
                    </td>
                    <td className="px-4 py-3 text-neutral-600">{p.note}</td>
                    <td className="px-4 py-3 text-right">
                      <DeletePassButton id={p.id} name={p.name} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}

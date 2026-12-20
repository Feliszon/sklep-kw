import Link from "next/link";
import { listBookingsForDate, getBlockedSlots, getDaySchedule, expireStaleBookings } from "@/lib/wall";
import { getLockSettings } from "@/lib/lock";
import {
  WALL,
  BOOKING_STATUS,
  addDays,
  isValidDate,
  warsawDate,
  formatDayLong,
  formatDateTime,
  bookingStatusLabel,
} from "@/lib/wall-config";
import { CancelBookingButton, BookingNoteForm, BlockSlotForm, LockSettingsForm } from "./WallForms";
import { requireAdmin } from "@/lib/auth";

export const dynamic = "force-dynamic";

const TONES = {
  neutral: "bg-amber-100 text-amber-800",
  action: "bg-[#8DC63F]/20 text-[#3f6314]",
  muted: "bg-neutral-100 text-neutral-400",
};

function StatusPill({ status }) {
  return (
    <span className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold ${TONES[BOOKING_STATUS[status]?.tone] || TONES.muted}`}>
      {bookingStatusLabel(status)}
    </span>
  );
}

function methodLabel(b) {
  if (b.status !== "confirmed") return "";
  return b.method === "pass" ? "karnet" : "P24";
}

export default async function AdminWallPage({ searchParams }) {
  await requireAdmin(); // K2: layout nie chroni strony przy częściowym renderowaniu
  const { dzien } = await searchParams;
  const date = isValidDate(dzien) ? dzien : warsawDate();

  await expireStaleBookings().catch((err) => console.error(err));
  const [bookings, blocked, schedule, settings] = await Promise.all([
    listBookingsForDate(date),
    getBlockedSlots(date),
    getDaySchedule(date),
    getLockSettings(),
  ]);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="font-[family-name:var(--font-display)] text-xl font-semibold uppercase tracking-wide text-black">
          Ścianka · {formatDayLong(date)}
        </h1>
        <div className="flex flex-wrap items-center gap-2">
          <Link href={`/admin/scianka?dzien=${addDays(date, -1)}`} className="rounded-md border border-neutral-300 bg-white px-3 py-1.5 text-xs font-semibold uppercase hover:border-black">
            ← Dzień
          </Link>
          <Link href="/admin/scianka" className="rounded-md border border-neutral-300 bg-white px-3 py-1.5 text-xs font-semibold uppercase hover:border-black">
            Dziś
          </Link>
          <Link href={`/admin/scianka?dzien=${addDays(date, 1)}`} className="rounded-md border border-neutral-300 bg-white px-3 py-1.5 text-xs font-semibold uppercase hover:border-black">
            Dzień →
          </Link>
          <form action="/admin/scianka" className="flex items-center gap-2">
            <input type="date" name="dzien" defaultValue={date} className="rounded-md border border-neutral-300 bg-white px-2 py-1 text-sm" />
            <button type="submit" className="rounded-md border border-neutral-300 bg-white px-3 py-1.5 text-xs font-semibold uppercase hover:border-black">
              Pokaż
            </button>
          </form>
          <Link href="/admin/scianka/karnety" className="rounded-md bg-black px-3 py-1.5 text-xs font-semibold uppercase text-white">
            Karnety
          </Link>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_320px]">
        <div className="flex flex-col gap-4">
          {schedule.map((slot) => {
            const list = bookings.filter((b) => b.slotId === slot.id);
            return (
              <section key={slot.id} className="rounded-xl border border-neutral-200 bg-white p-5">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="font-[family-name:var(--font-mono)] text-base font-semibold text-black">
                      {slot.start} – {slot.end}
                    </p>
                    <p className="text-xs text-neutral-500">
                      Zajęte {slot.taken}/{WALL.capacity}
                      {slot.waitlistCount > 0 && ` · lista rezerwowa: ${slot.waitlistCount}`}
                      {blocked[slot.id] && ` · ZAMKNIĘTY${blocked[slot.id].reason ? `: ${blocked[slot.id].reason}` : ""}`}
                    </p>
                  </div>
                  <BlockSlotForm date={date} slotId={slot.id} blocked={Boolean(blocked[slot.id])} />
                </div>

                {list.length === 0 ? (
                  <p className="text-sm text-neutral-500">Brak rezerwacji.</p>
                ) : (
                  <ul className="flex flex-col divide-y divide-neutral-100">
                    {list.map((b) => (
                      <li key={b.id} className="flex flex-col gap-2 py-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="text-sm">
                            <span className="font-semibold text-black">{b.name}</span>{" "}
                            <a href={`mailto:${b.email}`} className="text-neutral-600 hover:underline">
                              {b.email}
                            </a>
                            {b.phone && <span className="text-neutral-600"> · {b.phone}</span>}
                            <p className="text-xs text-neutral-400">
                              Zarezerwowano {formatDateTime(b.createdAt)}
                              {b.p24OrderId && ` · P24: ${b.p24OrderId}`}
                              {b.refundNeeded && " · DO ZWROTU w panelu P24"}
                            </p>
                          </div>
                          <div className="flex items-center gap-2">
                            <StatusPill status={b.status} />
                            {methodLabel(b) && <span className="text-xs text-neutral-500">{methodLabel(b)}</span>}
                            {["awaiting_payment", "confirmed"].includes(b.status) && (
                              <CancelBookingButton id={b.id} paid={b.status === "confirmed" && b.method === "p24"} />
                            )}
                          </div>
                        </div>
                        <BookingNoteForm id={b.id} note={b.adminNote} />
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            );
          })}
        </div>

        <aside className="flex flex-col gap-4">
          <section className="rounded-xl border border-neutral-200 bg-white p-5">
            <h2 className="mb-1 font-[family-name:var(--font-display)] text-sm font-semibold uppercase tracking-wide text-black">
              Skrytka z kluczem
            </h2>
            <p className="mb-4 text-xs text-neutral-500">
              Rezerwujący widzą kod tylko w oknie ważności swojego wejścia ({WALL.codeBufferMin} min przed i po slocie). Zmieniaj
              go co jakiś czas - nowy obowiązuje od razu.
            </p>
            <LockSettingsForm settings={settings} />
          </section>
          <section className="rounded-xl border border-neutral-200 bg-white p-5 text-xs text-neutral-500">
            Grafik, cenę ({WALL.price} zł) i limit miejsc zmienia się w pliku <code>src/lib/wall-config.js</code>.
          </section>
        </aside>
      </div>
    </div>
  );
}

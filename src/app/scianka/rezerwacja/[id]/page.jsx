import Link from "next/link";
import { notFound } from "next/navigation";
import { getBooking, expireStaleBookings } from "@/lib/wall";
import { isValidBookingToken } from "@/lib/wall-links";
import { getAccessView } from "@/lib/lock";
import { syncP24Payment } from "@/lib/wall-payments";
import { WALL, formatDayLong, formatTime, formatDateTime, slotLabel, bookingStatusLabel } from "@/lib/wall-config";
import { formatPrice } from "@/lib/shipping";
import { SELLER } from "@/lib/seller";
import { PayButton, PassButton, CancelButton } from "./BookingActions";
import AutoRefresh from "./AutoRefresh";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Twoja rezerwacja",
  robots: { index: false, follow: false },
};

const STATUS_DOT = {
  awaiting_payment: "bg-amber-400",
  confirmed: "bg-[#8DC63F]",
  cancelled: "bg-neutral-300",
  expired: "bg-neutral-300",
};

const ENTRY_STEPS = [
  "Wpisz kod na skrytce przy drzwiach.",
  "Wyjmij klucz i otwórz ładownię.",
  "Odłóż klucz z powrotem do skrytki i zamknij ją.",
  "Po treningu zgaś światło i zamknij drzwi.",
];

async function loadBooking(id, t) {
  let booking = await getBooking(id);
  if (!booking || !isValidBookingToken(id, t)) return null;

  // Zanim uznamy rezerwację za nieopłaconą, pytamy P24 - webhook mógł się spóźnić albo nie dotrzeć.
  booking = (await syncP24Payment(booking)) || booking;

  const now = Date.now();
  if (booking.status === "awaiting_payment" && booking.holdUntil <= now) {
    await expireStaleBookings(now).catch((err) => console.error(err));
    booking = (await getBooking(id)) || booking;
  }

  const access = booking.status === "confirmed" ? await getAccessView(booking, now) : null;
  if (access) access.msUntilActive = access.validFrom - now;
  const canCancel =
    booking.status === "awaiting_payment" ||
    (booking.status === "confirmed" &&
      (booking.method === "pass"
        ? now < booking.startAt
        : now <= booking.startAt - WALL.paidCancelHoursBefore * 3600 * 1000));
  return { booking, access, canCancel };
}

export default async function BookingPage({ params, searchParams }) {
  const { id } = await params;
  const { t, platnosc } = await searchParams;

  const loaded = await loadBooking(id, t);
  if (!loaded) notFound();
  const { booking, access, canCancel } = loaded;
  const ids = { id: booking.id, t };

  return (
    <main className="fade-in mx-auto max-w-xl px-4 py-14">
      <Link href={`/scianka?dzien=${booking.date}`} className="text-xs font-semibold uppercase tracking-wide text-neutral-500 hover:text-black">
        ← Kalendarz
      </Link>

      <h1 className="font-[family-name:var(--font-display)] mb-6 mt-3 text-2xl font-semibold uppercase tracking-wide text-black">
        {booking.status === "confirmed" ? "Dostęp przyznany" : "Twoja rezerwacja"}
      </h1>

      <section className="rounded-xl border border-neutral-200 bg-white p-5">
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
          <dt className="text-neutral-500">Obiekt</dt>
          <dd className="text-black">{WALL.name}</dd>
          <dt className="text-neutral-500">Data</dt>
          <dd className="text-black">{formatDayLong(booking.date)}</dd>
          <dt className="text-neutral-500">Godzina</dt>
          <dd className="font-[family-name:var(--font-mono)] text-black">{slotLabel(booking)}</dd>
          <dt className="text-neutral-500">Osoba</dt>
          <dd className="text-black">{booking.name}</dd>
          <dt className="text-neutral-500">Status</dt>
          <dd className="flex items-center gap-2 text-black">
            <span className={`h-2 w-2 rounded-full ${STATUS_DOT[booking.status]}`} aria-hidden="true" />
            {bookingStatusLabel(booking.status)}
            {booking.status === "confirmed" && (booking.method === "pass" ? " · karnet" : ` · ${formatPrice(booking.price)}`)}
          </dd>
        </dl>
      </section>

      {booking.status === "awaiting_payment" && (
        <AwaitingPayment booking={booking} ids={ids} returnedFromPayment={platnosc === "1"} />
      )}
      {booking.status === "confirmed" && <AccessCode booking={booking} access={access} />}
      {booking.status === "cancelled" && (
        <Notice>
          Rezerwacja została anulowana{booking.cancelledBy === "admin" ? " przez klub" : ""}.
          {booking.refundNeeded && ` Wpłacone ${formatPrice(booking.price)} zwrócimy w ciągu 14 dni.`}
        </Notice>
      )}
      {booking.status === "expired" && (
        <Notice>Rezerwacja wygasła, bo nie została opłacona na czas. Jeśli są wolne miejsca, zarezerwuj termin ponownie.</Notice>
      )}

      {canCancel && (
        <section className="mt-6 rounded-xl border border-neutral-200 bg-white p-5">
          <h2 className="mb-1 text-sm font-semibold text-black">Zmiana planów?</h2>
          <p className="mb-3 text-sm text-neutral-600">
            {booking.status === "awaiting_payment"
              ? "Zarezerwowane miejsce możesz bezpłatnie zwolnić."
              : booking.method === "pass"
                ? "Możesz zwolnić miejsce do rozpoczęcia slotu."
                : `Możesz odwołać wejście do ${formatDateTime(booking.startAt - WALL.paidCancelHoursBefore * 3600 * 1000)} - zwrócimy ${formatPrice(booking.price)}.`}
          </p>
          <CancelButton ids={ids} paid={booking.status === "confirmed" && booking.method === "p24"} />
        </section>
      )}

      <div className="mt-8 flex flex-wrap gap-x-6 gap-y-2 text-sm">
        <a href={`mailto:${SELLER.email}?subject=${encodeURIComponent(`Ścianka - problem z wejściem ${booking.date} ${booking.start}`)}`} className="font-medium text-[#5f8f22] underline">
          Zgłoś problem z wejściem / awarię
        </a>
        <a href={SELLER.phoneHref} className="font-medium text-[#5f8f22] underline">
          Zadzwoń: {SELLER.phone}
        </a>
      </div>
    </main>
  );
}

function Notice({ children }) {
  return <p className="mt-6 rounded-xl border border-neutral-200 bg-white p-5 text-sm text-neutral-700">{children}</p>;
}

function AwaitingPayment({ booking, ids, returnedFromPayment }) {
  return (
    <>
      <p className="mt-4 rounded-md border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
        Miejsce zablokowane do {formatTime(booking.holdUntil)} w dniu wejścia. Opłać je wcześniej, inaczej rezerwacja przepadnie.
      </p>

      {returnedFromPayment && (
        <div className="mt-4 rounded-md border border-neutral-200 bg-white px-4 py-3 text-sm text-neutral-700">
          Czekamy na potwierdzenie płatności od Przelewy24 - strona odświeży się sama. Jeśli pieniądze zostały pobrane, nie płać
          ponownie: potwierdzenie przyjdzie też mailem.
          <AutoRefresh everyMs={3000} times={20} />
        </div>
      )}

      <section className="mt-6 rounded-xl border border-neutral-200 bg-white p-5">
        <h2 className="mb-4 text-xs font-semibold uppercase tracking-wide text-neutral-500">Wybierz metodę dostępu</h2>
        <div className="flex flex-col gap-5">
          <div>
            <p className="mb-2 text-sm font-semibold text-black">Płatność jednorazowa ({formatPrice(booking.price)})</p>
            <PayButton ids={ids} label="Opłać przez BLIK / Przelewy24" />
          </div>
          <div className="border-t border-neutral-100 pt-5">
            <p className="mb-1 text-sm font-semibold text-black">Posiadam karnet klubowy (0 zł)</p>
            <p className="mb-2 text-xs text-neutral-500">Wyślemy link potwierdzający na adres {booking.email} - musi to być adres przypisany do karnetu.</p>
            <PassButton ids={ids} />
          </div>
        </div>
      </section>
    </>
  );
}

function AccessCode({ booking, access }) {
  const validWindow = `${formatTime(access.validFrom)} – ${formatTime(access.validTo)}`;

  if (access.state === "pending") {
    return (
      <Notice>
        Kod do skrytki pojawi się tutaj {formatDayLong(booking.date).toLowerCase()} o {formatTime(access.validFrom)} i będzie ważny w
        godz. {validWindow}. Link do tej strony masz w mailu.
        {access.msUntilActive < 6 * 3600 * 1000 && <AutoRefresh everyMs={access.msUntilActive + 2000} times={1} />}
      </Notice>
    );
  }
  if (access.state === "expired") return <Notice>Wejście zakończone - dzięki za trening!</Notice>;
  if (access.state === "unavailable") {
    return <Notice>Kod do skrytki nie jest jeszcze ustawiony. Zadzwoń do klubu - podamy go telefonicznie.</Notice>;
  }

  return (
    <section className="mt-6 rounded-xl border border-neutral-200 bg-white p-5">
      <h2 className="mb-3 text-xs font-semibold uppercase tracking-wide text-neutral-500">Kod do skrytki</h2>
      <p className="rounded-lg bg-[#14140F] py-5 text-center font-[family-name:var(--font-mono)] text-4xl font-semibold tracking-[0.4em] text-white">
        {access.pin}
      </p>
      <p className="mt-3 text-sm text-neutral-700">Kod ważny dziś w godz. {validWindow}.</p>

      <h3 className="mb-2 mt-5 text-xs font-semibold uppercase tracking-wide text-neutral-500">Instrukcja wejścia</h3>
      <ol className="list-decimal space-y-1 pl-5 text-sm text-neutral-700">
        {ENTRY_STEPS.map((step) => (
          <li key={step}>{step}</li>
        ))}
      </ol>
      {access.instructions && <p className="mt-3 whitespace-pre-line text-sm text-neutral-700">{access.instructions}</p>}
    </section>
  );
}

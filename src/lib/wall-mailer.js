import "server-only";
import { send, escapeHtml } from "./mailer.js";
import { bookingUrl, passConfirmUrl, calendarUrl } from "./wall-links.js";
import { WALL, formatDayLong, formatTime, slotLabel } from "./wall-config.js";
import { formatPrice } from "./shipping.js";
import { SELLER } from "./seller.js";

// Maile ścianki. Tak jak w sklepie: bez SMTP są tylko logowane, a błąd wysyłki nie psuje rezerwacji.

const notifyEmail = () => process.env.WALL_NOTIFY_EMAIL || process.env.SHOP_NOTIFY_EMAIL;

function layout(title, body) {
  return `
    <div style="font-family:Arial,sans-serif;color:#14140F;max-width:560px">
      <h2 style="margin-bottom:4px">${escapeHtml(title)}</h2>
      ${body}
      <p style="font-size:13px;color:#555;margin-top:24px">Pytania lub problem z wejściem? Odpowiedz na tego maila albo zadzwoń: ${escapeHtml(SELLER.phone)}.<br>Klub Wysokogórski w Poznaniu</p>
    </div>`;
}

function when(booking) {
  return `<p style="font-size:15px"><strong>${escapeHtml(WALL.name)}</strong><br>
    ${escapeHtml(formatDayLong(booking.date))}, ${escapeHtml(slotLabel(booking))}<br>
    <span style="color:#555">${escapeHtml(WALL.address)}</span></p>`;
}

function button(href, label) {
  return `<p><a href="${href}" style="display:inline-block;background:#8DC63F;color:#fff;padding:10px 18px;border-radius:6px;text-decoration:none;font-weight:bold">${escapeHtml(label)}</a></p>`;
}

export async function sendBookingCreatedEmail(booking) {
  await send({
    to: booking.email,
    replyTo: notifyEmail(),
    subject: `Rezerwacja ścianki ${booking.date} ${booking.start} - opłać wejście`,
    html: layout(
      "Miejsce zarezerwowane",
      `${when(booking)}
      <p>Miejsce czeka na Ciebie do <strong>${escapeHtml(formatTime(booking.holdUntil))}</strong> w dniu wejścia.
      Opłać wejście (${escapeHtml(formatPrice(booking.price))}) albo potwierdź je karnetem klubowym - inaczej rezerwacja przepadnie.</p>
      ${button(bookingUrl(booking), "Opłać lub zarządzaj rezerwacją")}
      <p style="font-size:13px;color:#555">Pod tym linkiem możesz też bezpłatnie zwolnić miejsce. Nie przekazuj go innym osobom.</p>`
    ),
  });
}

export async function sendBookingConfirmedEmail(booking) {
  const how = booking.method === "pass" ? "Wejście potwierdzone karnetem klubowym." : `Płatność ${escapeHtml(formatPrice(booking.price))} przyjęta.`;
  await send({
    to: booking.email,
    replyTo: notifyEmail(),
    subject: `Wejście na ściankę potwierdzone - ${booking.date} ${booking.start}`,
    html: layout(
      "Wejście potwierdzone",
      `${when(booking)}
      <p>${how}</p>
      <p>Kod do skrytki z kluczem pojawi się pod poniższym linkiem i będzie ważny od
      <strong>${escapeHtml(formatTime(booking.codeFrom))}</strong> do <strong>${escapeHtml(formatTime(booking.codeTo))}</strong>.</p>
      ${button(bookingUrl(booking), "Moja rezerwacja i kod wejścia")}
      <p style="font-size:13px;color:#555">Po treningu odłóż klucz do skrytki, zamknij ją i zgaś światło. Dziękujemy!</p>`
    ),
  });
}

export async function sendPassVerificationEmail(booking) {
  await send({
    to: booking.email,
    replyTo: notifyEmail(),
    subject: `Potwierdź wejście karnetem - ${booking.date} ${booking.start}`,
    html: layout(
      "Potwierdź wejście karnetem",
      `${when(booking)}
      <p>Ktoś (zapewne Ty) chce potwierdzić to wejście karnetem klubowym przypisanym do tego adresu e-mail.</p>
      ${button(passConfirmUrl(booking), "Potwierdzam - wchodzę na karnet")}
      <p style="font-size:13px;color:#555">Jeśli to nie Ty, zignoruj tę wiadomość.</p>`
    ),
  });
}

export async function sendBookingCancelledEmails(booking) {
  const refund = booking.refundNeeded
    ? `<p>Wpłacone ${escapeHtml(formatPrice(booking.price))} zwrócimy na rachunek, z którego przyszła płatność, w ciągu 14 dni.</p>`
    : "";
  const tasks = [
    send({
      to: booking.email,
      replyTo: notifyEmail(),
      subject: `Rezerwacja ścianki anulowana - ${booking.date} ${booking.start}`,
      html: layout(
        "Rezerwacja anulowana",
        `${when(booking)}
        <p>${booking.cancelledBy === "admin" ? "Klub odwołał tę rezerwację." : "Twoja rezerwacja została anulowana, a miejsce zwolnione."}</p>
        ${refund}
        ${button(calendarUrl(booking.date), "Zobacz inne terminy")}`
      ),
    }),
  ];
  if (booking.refundNeeded && notifyEmail()) {
    tasks.push(
      send({
        to: notifyEmail(),
        replyTo: booking.email,
        subject: `Ścianka: zwrot ${formatPrice(booking.price)} do zrobienia (${booking.date} ${booking.start})`,
        html: `<div style="font-family:Arial,sans-serif">
          <p>Opłacona rezerwacja została anulowana - zrób zwrot w panelu Przelewy24.</p>
          <p><strong>${escapeHtml(booking.name)}</strong> - ${escapeHtml(booking.email)}<br>
          ${escapeHtml(booking.date)}, ${escapeHtml(slotLabel(booking))}<br>
          Numer transakcji P24: ${escapeHtml(booking.p24OrderId ?? "brak")}</p>
        </div>`,
      })
    );
  }
  await Promise.all(tasks);
}

export async function sendWaitlistEmails(entries, { date, slot }) {
  await Promise.all(
    entries.map((entry) =>
      send({
        to: entry.email,
        replyTo: notifyEmail(),
        subject: `Zwolniło się miejsce na ściance - ${date} ${slot.start}`,
        html: layout(
          "Zwolniło się miejsce",
          `<p>Cześć ${escapeHtml(entry.name)}! Na termin, na który czekasz, zwolniło się miejsce:</p>
          <p style="font-size:15px"><strong>${escapeHtml(formatDayLong(date))}, ${escapeHtml(slotLabel(slot))}</strong></p>
          <p>Wiadomość dostały wszystkie osoby z listy rezerwowej - kto pierwszy zarezerwuje, ten wchodzi.</p>
          ${button(calendarUrl(date), "Zarezerwuj teraz")}`
        ),
      })
    )
  );
}

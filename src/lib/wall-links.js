import "server-only";
import crypto from "crypto";
import { safeEqual } from "./auth.js";
import { SITE_URL } from "./site.js";

// Linki do rezerwacji podpisujemy HMAC-iem zamiast trzymać tokeny w bazie - dzięki temu ten sam link
// można odtworzyć w każdym mailu (np. po webhooku płatności). Kto ma link, może zarządzać rezerwacją.
// Uwaga: zmiana ADMIN_SESSION_SECRET unieważnia wszystkie wysłane linki.
function sign(purpose, value) {
  const secret = process.env.ADMIN_SESSION_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error("ADMIN_SESSION_SECRET musi mieć co najmniej 32 znaki.");
  }
  return crypto.createHmac("sha256", secret).update(`wall:${purpose}:${value}`).digest("base64url").slice(0, 32);
}

export function isValidBookingToken(id, token) {
  return typeof token === "string" && safeEqual(token, sign("booking", id));
}

export function bookingPath(booking) {
  return `/scianka/rezerwacja/${booking.id}?t=${sign("booking", booking.id)}`;
}

export function bookingUrl(booking) {
  return SITE_URL + bookingPath(booking);
}

// Potwierdzenie karnetu idzie wyłącznie mailem na adres z karnetu - sam link do rezerwacji nie wystarczy.
export function isValidPassToken(booking, token) {
  return typeof token === "string" && safeEqual(token, sign("pass", `${booking.id}:${booking.email}`));
}

export function passConfirmUrl(booking) {
  return `${SITE_URL}/scianka/karnet?r=${booking.id}&k=${sign("pass", `${booking.id}:${booking.email}`)}`;
}

export function calendarUrl(date) {
  return `${SITE_URL}/scianka?dzien=${date}`;
}

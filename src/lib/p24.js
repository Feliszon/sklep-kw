import "server-only";
import crypto from "crypto";
import { safeEqual } from "./auth.js";

/**
 * Klient REST API Przelewy24 (https://docs.przelewy24.pl/).
 */

const SANDBOX_BASE_URL = "https://sandbox.przelewy24.pl";
const PRODUCTION_BASE_URL = "https://secure.przelewy24.pl";

export function getP24Config() {
  const isProduction = (process.env.P24_ENV || "sandbox").toLowerCase() === "production";
  return {
    isProduction,
    baseUrl: isProduction ? PRODUCTION_BASE_URL : SANDBOX_BASE_URL,
    merchantId: Number(process.env.P24_MERCHANT_ID),
    posId: Number(process.env.P24_POS_ID || process.env.P24_MERCHANT_ID),
    apiKey: process.env.P24_API_KEY || "",
    crcKey: process.env.P24_CRC_KEY || "",
  };
}

export function isP24Configured() {
  const c = getP24Config();
  return Boolean(c.merchantId && c.apiKey && c.crcKey);
}

function assertConfigured(config) {
  if (!config.merchantId || !config.apiKey || !config.crcKey) {
    throw new Error("Brak konfiguracji P24 - ustaw P24_MERCHANT_ID, P24_API_KEY i P24_CRC_KEY.");
  }
}

function sha384(input) {
  return crypto.createHash("sha384").update(input, "utf8").digest("hex");
}

function authHeader(posId, apiKey) {
  return `Basic ${Buffer.from(`${posId}:${apiKey}`).toString("base64")}`;
}

// W5: na produkcji brak SITE_URL dawał urlStatus na localhost - P24 nie doręczyłby powiadomienia
// i opłacone zamówienie nigdy nie zostałoby potwierdzone. Lepiej odmówić rejestracji płatności.
function assertPublicUrls(payload) {
  if (process.env.NODE_ENV !== "production") return;
  for (const key of ["urlStatus", "urlReturn"]) {
    const url = String(payload[key] || "");
    if (!url.startsWith("https://") || /localhost|127\.0\.0\.1|ZMIEN/i.test(url)) {
      throw new Error(`P24: ${key} musi być publicznym adresem https - ustaw SITE_URL. Obecnie: ${url || "(pusty)"}`);
    }
  }
}

/** Rejestruje transakcję i zwraca URL, na który przekierowujemy klienta. */
export async function registerTransaction(payload) {
  const config = getP24Config();
  assertConfigured(config);
  assertPublicUrls(payload);

  const sign = sha384(
    JSON.stringify({
      sessionId: payload.sessionId,
      merchantId: config.merchantId,
      amount: payload.amount,
      currency: payload.currency,
      crc: config.crcKey,
    })
  );

  const res = await fetch(`${config.baseUrl}/api/v1/transaction/register`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: authHeader(config.posId, config.apiKey),
    },
    body: JSON.stringify({ merchantId: config.merchantId, posId: config.posId, ...payload, sign }),
  });

  const json = await res.json().catch(() => null);
  if (!res.ok || !json?.data?.token) {
    throw new Error(`Rejestracja transakcji P24 nie powiodła się (HTTP ${res.status}): ${JSON.stringify(json)}`);
  }
  return `${config.baseUrl}/trnRequest/${json.data.token}`;
}

/** PUT /transaction/verify - wymagane potwierdzenie odebranej płatności. */
export async function verifyTransaction({ sessionId, orderId, amount, currency }) {
  const config = getP24Config();
  assertConfigured(config);

  const sign = sha384(JSON.stringify({ sessionId, orderId, amount, currency, crc: config.crcKey }));

  const res = await fetch(`${config.baseUrl}/api/v1/transaction/verify`, {
    method: "PUT",
    headers: {
      "Content-Type": "application/json",
      Authorization: authHeader(config.posId, config.apiKey),
    },
    body: JSON.stringify({
      merchantId: config.merchantId,
      posId: config.posId,
      sessionId,
      amount,
      currency,
      orderId,
      sign,
    }),
  });

  const json = await res.json().catch(() => null);
  return res.ok && json?.data?.status === "success";
}

/**
 * GET /transaction/by/sessionId - stan transakcji wprost z P24 (gdy webhook nie dotarł albo się spóźnia).
 * Zwraca dane transakcji albo null, jeśli płatnik nie wszedł jeszcze na bramkę (404).
 * status: 0 - brak płatności, 1 - wpłata czeka na verify, 2 - płatność zrealizowana, 3 - zwrócona.
 */
export async function getTransactionBySessionId(sessionId) {
  const config = getP24Config();
  assertConfigured(config);

  const res = await fetch(`${config.baseUrl}/api/v1/transaction/by/sessionId/${encodeURIComponent(sessionId)}`, {
    headers: { Authorization: authHeader(config.posId, config.apiKey) },
    cache: "no-store",
  });
  if (res.status === 404) return null;
  const json = await res.json().catch(() => null);
  if (!res.ok || !json?.data) {
    throw new Error(`Pobranie stanu transakcji P24 nie powiodło się (HTTP ${res.status}).`);
  }
  return json.data;
}

/** Odczytuje powiadomienie P24 (JSON albo formularz) z żądania webhooka. */
export async function readNotification(request) {
  const type = request.headers.get("content-type") || "";
  if (type.includes("application/json")) return request.json();
  const form = await request.formData();
  const data = Object.fromEntries(form.entries());
  for (const key of ["merchantId", "posId", "amount", "originAmount", "orderId", "methodId"]) {
    if (data[key] !== undefined) data[key] = Number(data[key]);
  }
  return data;
}

export const NOTIFICATION_REQUIRED_FIELDS = ["merchantId", "posId", "sessionId", "amount", "currency", "orderId", "sign"];

/** Weryfikuje podpis powiadomienia (webhook) od P24. */
export function isNotificationSignatureValid(n) {
  const config = getP24Config();
  assertConfigured(config);

  const expected = sha384(
    JSON.stringify({
      merchantId: n.merchantId,
      posId: n.posId,
      sessionId: n.sessionId,
      amount: n.amount,
      originAmount: n.originAmount,
      currency: n.currency,
      orderId: n.orderId,
      methodId: n.methodId,
      statement: n.statement,
      crc: config.crcKey,
    })
  );
  return typeof n.sign === "string" && safeEqual(expected, n.sign);
}

/** Lista dostępnych metod płatności. amount w groszach. */
export async function getPaymentMethods({ amount, currency = "PLN", lang = "pl" } = {}) {
  const config = getP24Config();
  assertConfigured(config);

  const params = new URLSearchParams({ currency });
  if (amount) params.set("amount", String(amount));

  const res = await fetch(`${config.baseUrl}/api/v1/payment/methods/${lang}?${params}`, {
    headers: { Authorization: authHeader(config.posId, config.apiKey) },
  });
  const json = await res.json().catch(() => null);
  if (!res.ok) {
    throw new Error(`Pobranie metod płatności P24 nie powiodło się (HTTP ${res.status}).`);
  }
  return (json?.data || [])
    .filter((m) => m.status !== false)
    .map((m) => ({ id: m.id, name: m.name, imgUrl: m.imgUrl || m.mobileImgUrl || null }));
}

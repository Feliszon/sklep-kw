"use server";

import crypto from "crypto";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { createSessionToken, safeEqual, ADMIN_SESSION_COOKIE, ADMIN_SESSION_MAX_AGE } from "@/lib/auth";
import { getDb } from "@/lib/firebase-db";

const MAX_ATTEMPTS = 5; // na adres IP
const GLOBAL_MAX_ATTEMPTS = 30; // łącznie, ze wszystkich adresów
const WINDOW_MS = 15 * 60 * 1000;

// Skróty o stałej długości - porównanie nie zdradza długości hasła.
const sha256 = (s) => crypto.createHash("sha256").update(s).digest("hex");

// W10: na Firebase App Hosting (Cloud Run za Google Front End) pierwszy wpis X-Forwarded-For może
// pochodzić od klienta, więc limit na IP da się obejść, podając co chwilę inny adres. Dlatego jest
// też limit globalny, niezależny od IP - przy haśle z min. 16 znaków 30 prób na 15 min wyklucza brute-force.
// Skutek uboczny: atak może na 15 min zablokować logowanie także adminowi.
async function attemptRefs() {
  const h = await headers();
  const ip = (h.get("x-forwarded-for") || "").split(",")[0].trim() || "unknown";
  const key = crypto.createHash("sha256").update(ip).digest("hex").slice(0, 32);
  const db = getDb();
  return [
    { ref: db.ref(`security/loginAttempts/${key}`), max: MAX_ATTEMPTS },
    { ref: db.ref("security/loginAttemptsGlobal"), max: GLOBAL_MAX_ATTEMPTS },
  ];
}

export async function login(prevState, formData) {
  const password = formData.get("password");
  const limits = await attemptRefs();
  const now = Date.now();

  for (const { ref, max } of limits) {
    const record = (await ref.get()).val();
    if (record && now - record.firstAt < WINDOW_MS && record.count >= max) {
      const minutes = Math.ceil((record.firstAt + WINDOW_MS - now) / 60000);
      return { error: `Za dużo nieudanych prób. Spróbuj ponownie za ${minutes} min.` };
    }
  }

  const expected = process.env.ADMIN_PASSWORD;
  if (!expected || typeof password !== "string" || !safeEqual(sha256(password), sha256(expected))) {
    await Promise.all(
      limits.map(({ ref }) =>
        ref.transaction((cur) =>
          !cur || now - cur.firstAt >= WINDOW_MS ? { count: 1, firstAt: now } : { ...cur, count: cur.count + 1 }
        )
      )
    );
    return { error: "Nieprawidłowe hasło." };
  }

  await limits[0].ref.remove(); // licznik globalny wygasa sam po oknie czasowym
  const cookieStore = await cookies();
  cookieStore.set(ADMIN_SESSION_COOKIE, createSessionToken(), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: ADMIN_SESSION_MAX_AGE,
  });

  redirect("/admin");
}

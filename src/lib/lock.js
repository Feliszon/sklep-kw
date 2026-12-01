import "server-only";
import { getDb } from "./firebase-db.js";

/**
 * Kody dostępu do skrytki z kluczem przy ładowni.
 *
 * Obecnie: tryb "static" - jeden kod ustawiany w panelu (/admin/scianka), który rezerwujący widzi
 * dopiero w oknie ważności swojego wejścia (od 15 min przed startem do 15 min po końcu slotu).
 * Kod warto zmieniać co jakiś czas - po zmianie w panelu nowi rezerwujący od razu widzą nowy.
 *
 * Skrytka z API (np. Igloohome - kody czasowe generowane offline): wystarczy dopisać tu provider,
 * który w prepareAccess() wygeneruje kod ważny od codeFrom do codeTo i zwróci go jako { provider, pin }.
 * Reszta aplikacji (strona rezerwacji, maile) korzysta tylko z prepareAccess() i getAccessView().
 */

const SETTINGS_PATH = "wall/settings";

export async function getLockSettings() {
  const snapshot = await getDb().ref(SETTINGS_PATH).get();
  return { lockCode: "", lockInstructions: "", ...(snapshot.val() || {}) };
}

export async function saveLockSettings({ lockCode, lockInstructions }) {
  const code = String(lockCode || "").trim();
  if (code && !/^[0-9A-Za-z#*]{3,12}$/.test(code)) {
    throw new Error("Kod może mieć 3-12 znaków: cyfry, litery, # lub *.");
  }
  await getDb()
    .ref(SETTINGS_PATH)
    .update({ lockCode: code, lockInstructions: String(lockInstructions || "").trim().slice(0, 1000), updatedAt: Date.now() });
}

/** Wywoływane raz, gdy rezerwacja zostaje potwierdzona. Wynik zapisujemy w rezerwacji jako `access`. */
export async function prepareAccess() {
  return { provider: "static" };
}

/**
 * Co pokazać rezerwującemu. state:
 *  - "pending"     - kod pojawi się o validFrom
 *  - "active"      - pin do wpisania
 *  - "expired"     - po oknie ważności
 *  - "unavailable" - klub nie ustawił kodu (trzeba się skontaktować)
 */
export async function getAccessView(booking, now = Date.now()) {
  const base = { validFrom: booking.codeFrom, validTo: booking.codeTo };
  if (now > booking.codeTo) return { ...base, state: "expired" };
  if (now < booking.codeFrom) return { ...base, state: "pending" };

  const settings = await getLockSettings();
  const pin = booking.access?.pin || settings.lockCode;
  if (!pin) return { ...base, state: "unavailable" };
  return { ...base, state: "active", pin, instructions: settings.lockInstructions };
}

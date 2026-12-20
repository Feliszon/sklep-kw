import "server-only";
import { initializeApp, getApps, cert } from "firebase-admin/app";
import { getDatabase } from "firebase-admin/database";
import { getStorage } from "firebase-admin/storage";

// Na Firebase App Hosting Admin SDK loguje się sam (Application Default Credentials konta usługi
// backendu), a App Hosting ustawia FIREBASE_CONFIG z databaseURL i storageBucket projektu.
// Klucz konta serwisowego (FIREBASE_SERVICE_ACCOUNT) jest potrzebny tylko lokalnie albo poza Google Cloud.
// Lokalnie zamiast klucza można też użyć: gcloud auth application-default login

function readFirebaseConfig() {
  const raw = process.env.FIREBASE_CONFIG;
  if (!raw || !raw.trim().startsWith("{")) return {};
  try {
    return JSON.parse(raw);
  } catch {
    return {};
  }
}

// FIREBASE_SERVICE_ACCOUNT: cała zawartość pliku JSON (Ustawienia projektu → Konta usługi
// → "Wygeneruj nowy klucz prywatny"), surowy JSON albo base64. Nie commituj tego pliku.
function readServiceAccount() {
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT;
  if (!raw) return null;
  const json = raw.trim().startsWith("{") ? raw : Buffer.from(raw, "base64").toString("utf8");
  return JSON.parse(json);
}

function getAdminApp() {
  const existing = getApps()[0];
  if (existing) return existing;

  const fb = readFirebaseConfig();
  const databaseURL = process.env.FIREBASE_DATABASE_URL || fb.databaseURL;
  if (!databaseURL) {
    throw new Error("Brak adresu Realtime Database - ustaw FIREBASE_DATABASE_URL (na App Hosting bierzemy go z FIREBASE_CONFIG).");
  }
  const storageBucket = process.env.FIREBASE_STORAGE_BUCKET || fb.storageBucket || undefined;

  const options = { databaseURL, storageBucket };
  const serviceAccount = readServiceAccount();
  if (serviceAccount) options.credential = cert(serviceAccount);
  // Bez credential Admin SDK używa Application Default Credentials.
  return initializeApp(options);
}

export function getDb() {
  return getDatabase(getAdminApp());
}

/** Bucket Cloud Storage na zdjęcia produktów albo null, gdy nie jest skonfigurowany (lokalny development). */
export function getBucket() {
  const app = getAdminApp();
  if (!app.options.storageBucket) return null;
  return getStorage(app).bucket();
}

#!/usr/bin/env node
/**
 * Jednorazowa migracja zdjęć produktów z Vercel Blob (i lokalnego public/uploads) do Cloud Storage for Firebase.
 *
 *   node --env-file=.env.local scripts/migrate-images.mjs            # podgląd (nic nie zmienia)
 *   node --env-file=.env.local scripts/migrate-images.mjs --apply    # wgrywa pliki i podmienia URL-e w bazie
 *
 * Wymaga w .env.local: FIREBASE_DATABASE_URL, FIREBASE_STORAGE_BUCKET oraz FIREBASE_SERVICE_ACCOUNT
 * (albo wcześniejszego `gcloud auth application-default login` na koncie z dostępem do projektu).
 *
 * Bezpieczne do ponownego uruchomienia: plik w buckecie ma nazwę wyliczoną z dawnego URL-a, więc drugi raz
 * nie zostanie zduplikowany, a już zmigrowane adresy (firebasestorage.googleapis.com) są pomijane.
 * Vercel Blob Store usuwaj dopiero, gdy sklep na Firebase pokazuje wszystkie zdjęcia.
 */
import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { initializeApp, cert } from "firebase-admin/app";
import { getDatabase } from "firebase-admin/database";
import { getStorage } from "firebase-admin/storage";

const APPLY = process.argv.includes("--apply");

const CONTENT_TYPES = { ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".webp": "image/webp", ".gif": "image/gif", ".avif": "image/avif" };

function fail(msg) {
  console.error(`BŁĄD: ${msg}`);
  process.exit(1);
}

const databaseURL = process.env.FIREBASE_DATABASE_URL;
const storageBucket = process.env.FIREBASE_STORAGE_BUCKET;
if (!databaseURL) fail("ustaw FIREBASE_DATABASE_URL");
if (!storageBucket) fail("ustaw FIREBASE_STORAGE_BUCKET (np. kw-poznan-b4ddc.firebasestorage.app)");

const options = { databaseURL, storageBucket };
const rawSa = process.env.FIREBASE_SERVICE_ACCOUNT;
if (rawSa) options.credential = cert(JSON.parse(rawSa.trim().startsWith("{") ? rawSa : Buffer.from(rawSa, "base64").toString("utf8")));
const app = initializeApp(options);
const db = getDatabase(app);
const bucket = getStorage(app).bucket();

const toArray = (v) => (!v ? [] : Array.isArray(v) ? v.filter(Boolean) : Object.values(v).filter(Boolean));

function needsMigration(url) {
  return typeof url === "string" && (url.includes(".blob.vercel-storage.com/") || url.startsWith("/uploads/"));
}

function downloadUrl(objectPath, token) {
  return `https://firebasestorage.googleapis.com/v0/b/${bucket.name}/o/${encodeURIComponent(objectPath)}?alt=media&token=${token}`;
}

async function readSource(url) {
  if (url.startsWith("/uploads/")) {
    const file = path.join(process.cwd(), "public", decodeURIComponent(url));
    return fs.readFile(file);
  }
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return Buffer.from(await res.arrayBuffer());
}

async function migrateOne(url) {
  const name = path.basename(new URL(url, "https://local").pathname);
  const ext = path.extname(name).toLowerCase();
  const hash = crypto.createHash("sha256").update(url).digest("hex").slice(0, 12);
  const objectPath = `products/migrated-${hash}-${name}`;
  const file = bucket.file(objectPath);

  const [exists] = await file.exists();
  if (exists) {
    const [meta] = await file.getMetadata();
    const token = String(meta.metadata?.firebaseStorageDownloadTokens || "").split(",")[0];
    if (token) return downloadUrl(objectPath, token);
  }

  const buffer = await readSource(url);
  const token = crypto.randomUUID();
  await file.save(buffer, {
    resumable: false,
    contentType: CONTENT_TYPES[ext] || "application/octet-stream",
    metadata: { cacheControl: "public, max-age=31536000, immutable", metadata: { firebaseStorageDownloadTokens: token } },
  });
  return downloadUrl(objectPath, token);
}

const products = toArray((await db.ref("data/products").get()).val());
const urls = [...new Set(products.flatMap((p) => toArray(p.images)).filter(needsMigration))];

console.log(`Produkty: ${products.length}, zdjęcia do migracji: ${urls.length}`);
for (const url of urls) console.log(`  - ${url}`);

if (!APPLY) {
  console.log("\nTryb podglądu - nic nie zmieniono. Uruchom z --apply, żeby zmigrować.");
  process.exit(0);
}

const mapping = {};
let errors = 0;
for (const url of urls) {
  try {
    mapping[url] = await migrateOne(url);
    console.log(`OK   ${url}`);
  } catch (err) {
    errors++;
    console.error(`BŁĄD ${url}: ${err.message}`);
  }
}

// Podmiana w transakcji na data/products - równoległe zmiany w panelu nie zostaną nadpisane.
let replaced = 0;
await db.ref("data/products").transaction((current) => {
  if (current === null) return null;
  replaced = 0;
  for (const product of Object.values(current)) {
    if (!product || !product.images) continue;
    for (const key of Object.keys(product.images)) {
      const next = mapping[product.images[key]];
      if (next) {
        product.images[key] = next;
        replaced++;
      }
    }
  }
  return current;
});

console.log(`\nPodmienione adresy: ${replaced}, błędy pobierania: ${errors}.`);
if (errors) console.log("Uruchom ponownie z --apply po usunięciu przyczyny błędów - udane pliki zostaną pominięte.");
process.exit(errors ? 1 : 0);

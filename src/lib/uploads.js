import "server-only";
import fs from "fs/promises";
import path from "path";
import crypto from "crypto";
import { getBucket } from "./firebase-admin.js";

const ALLOWED_TYPES = {
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp",
  "image/gif": ".gif",
  "image/avif": ".avif",
};
const MAX_FILE_BYTES = 4 * 1024 * 1024;

/**
 * Publiczny adres pliku w Cloud Storage for Firebase. Token pobierania (firebaseStorageDownloadTokens)
 * działa niezależnie od reguł Storage i uprawnień IAM bucketu - nie trzeba robić bucketu publicznym.
 */
export function storageDownloadUrl(bucketName, objectPath, token) {
  return `https://firebasestorage.googleapis.com/v0/b/${bucketName}/o/${encodeURIComponent(objectPath)}?alt=media&token=${token}`;
}

/** Wgrywa plik do bucketu i zwraca jego publiczny URL. */
export async function uploadToBucket(bucket, objectPath, buffer, contentType) {
  const token = crypto.randomUUID();
  await bucket.file(objectPath).save(buffer, {
    resumable: false,
    contentType,
    metadata: {
      cacheControl: "public, max-age=31536000, immutable", // nazwy plików są unikalne
      metadata: { firebaseStorageDownloadTokens: token },
    },
  });
  return storageDownloadUrl(bucket.name, objectPath, token);
}

/**
 * Zapisuje zdjęcia produktu w Cloud Storage for Firebase (folder products/).
 * Lokalnie, bez skonfigurowanego bucketu, zapisuje do public/uploads (tylko development -
 * na App Hosting system plików jest tylko do odczytu).
 * Zwraca listę publicznych URL-i.
 */
export async function saveProductImages(files, slugBase) {
  const realFiles = files.filter((f) => f && typeof f.arrayBuffer === "function" && f.size > 0);
  if (realFiles.length === 0) return [];

  const bucket = getBucket();
  if (!bucket && process.env.NODE_ENV === "production") {
    throw new Error("Brak bucketu Cloud Storage - ustaw FIREBASE_STORAGE_BUCKET albo utwórz Storage w konsoli Firebase.");
  }

  const urls = [];
  for (const file of realFiles) {
    const ext = ALLOWED_TYPES[file.type];
    if (!ext) throw new Error(`Nieobsługiwany format pliku „${file.name}” - użyj JPG, PNG lub WebP.`);
    if (file.size > MAX_FILE_BYTES) throw new Error(`Zdjęcie „${file.name}” jest za duże (max 4 MB).`);

    const filename = `${slugBase || "produkt"}-${Date.now()}-${crypto.randomBytes(3).toString("hex")}${ext}`;
    const buffer = Buffer.from(await file.arrayBuffer());

    if (bucket) {
      urls.push(await uploadToBucket(bucket, `products/${filename}`, buffer, file.type));
    } else {
      const dir = path.join(process.cwd(), "public", "uploads");
      await fs.mkdir(dir, { recursive: true });
      await fs.writeFile(path.join(dir, filename), buffer);
      urls.push(`/uploads/${filename}`);
    }
  }
  return urls;
}

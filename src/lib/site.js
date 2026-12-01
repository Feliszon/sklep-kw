// Publiczny adres sklepu - używany w metadanych, sitemapie, robots.txt, linkach P24 i mailach.
// Na produkcji ustaw SITE_URL (np. https://sklep.kw.poznan.pl).
// Na wdrożeniach Preview Vercela bierzemy adres podglądu gałęzi, żeby powrót z P24 i linki z maili
// prowadziły do testowanej wersji, a nie na produkcję.
const vercelPreviewUrl =
  process.env.VERCEL_ENV === "preview" && (process.env.VERCEL_BRANCH_URL || process.env.VERCEL_URL)
    ? `https://${process.env.VERCEL_BRANCH_URL || process.env.VERCEL_URL}`
    : null;

export const SITE_URL = (vercelPreviewUrl || process.env.SITE_URL || process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000").replace(
  /\/+$/,
  ""
);

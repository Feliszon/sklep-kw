// Publiczny adres sklepu - używany w metadanych, sitemapie, robots.txt, linkach P24 i mailach.
// Ustaw SITE_URL w apphosting.yaml (np. https://sklep.kw.poznan.pl, a przed podpięciem domeny
// adres backendu https://<backend>--<projekt>.<region>.hosted.app). Bez ukośnika na końcu.
// Na produkcji płatności P24 odmówią rejestracji, jeśli adres nie jest publicznym https (p24.js).
export const SITE_URL = (process.env.SITE_URL || process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000").replace(
  /\/+$/,
  ""
);

"use client";

import { SELLER } from "@/lib/seller";

// W8: błąd w samym layoucie - musi mieć własne <html> i <body>, bez komponentów strony.
export default function GlobalError({ error, reset }) {
  return (
    <html lang="pl">
      <body style={{ margin: 0, fontFamily: "Arial, sans-serif", background: "#FAFAF7", color: "#14140F" }}>
        <main style={{ maxWidth: 520, margin: "0 auto", padding: "96px 16px", textAlign: "center" }}>
          <h1 style={{ fontSize: 28, textTransform: "uppercase", letterSpacing: 1 }}>Coś poszło nie tak</h1>
          <p>Sklep jest chwilowo niedostępny. Spróbuj ponownie za kilka minut.</p>
          <p style={{ marginTop: 32 }}>
            <button
              type="button"
              onClick={() => reset()}
              style={{ background: "#14140F", color: "#fff", border: 0, borderRadius: 6, padding: "10px 20px", cursor: "pointer" }}
            >
              Spróbuj ponownie
            </button>
          </p>
          <p style={{ marginTop: 40, fontSize: 14, color: "#666" }}>
            Kontakt: <a href={`mailto:${SELLER.email}`} style={{ color: "#5f8f22" }}>{SELLER.email}</a>
            {error?.digest ? ` (kod błędu: ${error.digest})` : ""}
          </p>
        </main>
      </body>
    </html>
  );
}

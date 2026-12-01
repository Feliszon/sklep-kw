# Sklep KW Poznań

Sklep internetowy Klubu Wysokogórskiego w Poznaniu: Next.js 16 na Vercelu, Firebase Realtime Database, płatności Przelewy24.

```bash
cp .env.local.example .env.local   # uzupełnij wartości
npm install
npm run dev                         # http://localhost:3000, panel: /admin
```

## Jak to działa

| Element | Gdzie |
|---|---|
| Produkty, kategorie, stany | Realtime Database `data/` (Admin SDK, `src/lib/shop-store.js`) |
| Zamówienia | Realtime Database `orders/` (`src/lib/orders.js`), panel `/admin/zamowienia` |
| Płatności P24 | `src/lib/p24.js`, API: `/api/zamowienia`, webhook `/api/p24/webhook` |
| Opcje i ceny dostawy | `src/lib/shipping.js` |
| Maile | SMTP, `src/lib/mailer.js` |
| Zdjęcia | Vercel Blob (lokalnie `public/uploads`) |
| Regulamin, polityka prywatności | `src/app/regulamin`, `src/app/polityka-prywatnosci` |

Cykl zamówienia: złożenie zamówienia od razu rezerwuje towar (stan maleje). Płatność online potwierdza wyłącznie
webhook P24. Zamówienie nieopłacone w ciągu 30 minut jest anulowane, a towar wraca na stan. Anulowanie
w panelu też zwraca towar.

## Ścianka (SprayWall Składowa)

Kalendarz i rezerwacja wejść: `/scianka`, panel: `/admin/scianka` (rezerwacje dnia, zamykanie slotów, kod do skrytki)
i `/admin/scianka/karnety`.

| Element | Gdzie |
|---|---|
| Grafik slotów, cena, limit osób, bufory czasowe | `src/lib/wall-config.js` |
| Rezerwacje, limit miejsc, karnety, lista rezerwowa | `src/lib/wall.js`, baza `wall/` |
| Kod do skrytki | `src/lib/lock.js` (teraz: jeden kod ustawiany w panelu) |
| Płatności P24 | webhook `/api/scianka/p24/webhook` (osobny od sklepu) |
| Maile | `src/lib/wall-mailer.js` |
| Zasady korzystania | `src/app/scianka/zasady` (projekt do zatwierdzenia przez klub) |

Cykl rezerwacji: rezerwacja od razu blokuje miejsce (limit pilnuje transakcja w bazie). Trzeba ją opłacić przez P24
albo potwierdzić karnetem (link na e-mail z karnetu). Nieopłacona przepada 10 min po starcie slotu, a miejsce wraca
do puli i dostaje je lista rezerwowa. Kod do skrytki widać na stronie rezerwacji od 15 min przed startem do 15 min
po końcu slotu. Link do rezerwacji jest podpisany `ADMIN_SESSION_SECRET` - zmiana sekretu unieważnia wysłane linki.

Opłacone wejście można odwołać do 2 h przed startem. Zwrot robi się ręcznie w panelu P24 (przychodzi mail na
`WALL_NOTIFY_EMAIL` / `SHOP_NOTIFY_EMAIL`).

Test połączenia z kontem sandbox P24: `node --env-file=.env.local scripts/p24-sandbox-test.mjs`.

## Wdrożenie (checklista)

### 1. Firebase
1. Console → Realtime Database → **Rules**: wklej zawartość `database.rules.json` i opublikuj.
   Blokuje to cały dostęp publiczny, a serwer korzysta z Admin SDK.
2. Ustawienia projektu → **Konta usługi** → „Wygeneruj nowy klucz prywatny”. Zawartość pliku JSON to wartość
   `FIREBASE_SERVICE_ACCOUNT`. Nie commituj tego pliku.

### 2. Vercel
1. Zaimportuj repozytorium w Vercel.
2. Storage → **Create Blob Store** (dostęp **Public**, region Frankfurt) → podłącz do projektu
   (ustawi `BLOB_STORE_ID`, a w starszych projektach `BLOB_READ_WRITE_TOKEN`).
3. Settings → Environment Variables: wszystkie zmienne z `.env.local.example`.
   - `SITE_URL` = docelowy adres https, np. `https://sklep.kw.poznan.pl`
   - `ADMIN_PASSWORD`: **nowe** hasło (stare było w historii repozytorium)
   - `ADMIN_SESSION_SECRET`: losowe 64 znaki hex
4. Domena: Settings → Domains.
5. Uwaga: plan Hobby na Vercelu jest tylko do użytku niekomercyjnego. Dla sklepu potrzebny jest plan Pro.

### 3. Przelewy24
1. Najpierw zostaw `P24_ENV=sandbox` i dane z konta sandbox. Zrób testowe zamówienie i sprawdź,
   czy w panelu zmienia status na „Opłacone” i czy przychodzi mail.
2. Potem ustaw `P24_ENV=production` i dane z konta produkcyjnego (panel P24 → Moje dane / Klucze).
3. W panelu P24 nie trzeba ustawiać adresu powiadomień, bo sklep przekazuje go przy każdej transakcji
   (`SITE_URL/api/p24/webhook`).

### 4. E-mail
Ustaw dane SMTP skrzynki, z której ma wychodzić poczta (np. `sklep@kw.poznan.pl`). Bez SMTP zamówienia działają,
ale maile nie są wysyłane, tylko logowane.

### 5. Test końcowy na produkcji
- [ ] zamówienie z odbiorem osobistym i gotówką → mail do klienta i do sklepu, widoczne w panelu
- [ ] zamówienie online za niską kwotę → status „Opłacone”, stan magazynu zmniejszony
- [ ] anulowanie w panelu → towar wraca na stan
- [ ] dodanie produktu ze zdjęciem z telefonu
- [ ] ścianka: ustaw kod w `/admin/scianka`, zarezerwuj slot, opłać niską kwotą → status „Potwierdzona”, mail z linkiem
- [ ] ścianka: dodaj karnet na swój e-mail, zarezerwuj, „Weryfikuj karnet” → link w mailu potwierdza wejście
- [ ] ścianka: odwołanie opłaconego wejścia → mail o zwrocie na adres klubu

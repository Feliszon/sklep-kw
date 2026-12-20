# Sklep KW Poznań

Sklep internetowy Klubu Wysokogórskiego w Poznaniu: Next.js 16 na Firebase App Hosting, Firebase Realtime Database i Cloud Storage, płatności Przelewy24.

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
| Zdjęcia | Cloud Storage for Firebase, `products/` (lokalnie bez bucketu: `public/uploads`) |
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

## Wdrożenie na Firebase App Hosting (checklista)

Projekt Firebase: `kw-poznan-b4ddc` (konto klubu). App Hosting i Cloud Storage wymagają planu **Blaze**.

### 0. Narzędzia (raz, lokalnie)
```bash
npm install -g firebase-tools
firebase login                 # konto @kw.poznan.pl z rolą Owner w projekcie
firebase use default           # .firebaserc wskazuje kw-poznan-b4ddc
```

### 1. Baza i pliki
1. Konsola → Realtime Database → Utwórz (region `europe-west1`, tryb zablokowany).
2. Dane ze starego projektu: tam Realtime Database → ⋮ → **Eksportuj JSON**, tu ⋮ → **Importuj JSON**.
   Zrób to ponownie tuż przed przełączeniem domeny, jeśli w starym sklepie zmieniły się dane.
3. Konsola → Storage → Rozpocznij (bucket `kw-poznan-b4ddc.firebasestorage.app`).
4. Reguły z repo (blokują dostęp publiczny; serwer używa Admin SDK):
   ```bash
   firebase deploy --only database,storage
   ```

### 2. Backend App Hosting
1. Konsola → Build → **App Hosting** → Rozpocznij: region europejski (np. `europe-west4`), repozytorium
   `Feliszon/sklep-kw` (właściciel repo musi zatwierdzić aplikację GitHub Firebase), gałąź `main`,
   automatyczne wdrożenia włączone. Środowisko uruchomieniowe: Node.js 22 lub nowszy.
2. Sekrety (CLI pyta o wartość i o nadanie dostępu backendowi - odpowiedz „tak”):
   ```bash
   firebase apphosting:secrets:set p24-merchant-id
   firebase apphosting:secrets:set p24-pos-id
   firebase apphosting:secrets:set p24-api-key
   firebase apphosting:secrets:set p24-crc-key
   firebase apphosting:secrets:set admin-password         # NOWE hasło, min. 16 znaków
   firebase apphosting:secrets:set admin-session-secret   # node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
   firebase apphosting:secrets:set cron-secret            # jw., inna wartość
   firebase apphosting:secrets:set smtp-user              # login konta Workspace z aliasem sklep@
   firebase apphosting:secrets:set smtp-password          # hasło aplikacji tego konta
   ```
   Sekret ustawiony przed utworzeniem backendu: `firebase apphosting:secrets:grantaccess NAZWA`.
   Na start klucze **sandbox** P24 (`P24_ENV=sandbox` w `apphosting.yaml`).
3. W `apphosting.yaml` wpisz `SITE_URL` = adres backendu z konsoli (`https://…hosted.app`), zacommituj - wdroży się sam.
4. Jeśli logi pokazują `PERMISSION_DENIED` przy bazie albo Storage: Google Cloud → IAM → konto
   `firebase-app-hosting-compute@kw-poznan-b4ddc.iam.gserviceaccount.com` → dodaj role
   „Firebase Realtime Database Admin” i „Storage Object Admin”.

### 3. Zdjęcia ze starego sklepu (Vercel Blob → Cloud Storage)
W `.env.local`: `FIREBASE_DATABASE_URL` i `FIREBASE_STORAGE_BUCKET` nowego projektu
(+ `gcloud auth application-default login` albo `FIREBASE_SERVICE_ACCOUNT`).
```bash
node --env-file=.env.local scripts/migrate-images.mjs          # podgląd
node --env-file=.env.local scripts/migrate-images.mjs --apply  # migracja
```
Stary Blob Store usuń dopiero, gdy nowy sklep pokazuje wszystkie zdjęcia.

### 4. Cron wygaszania nieopłaconych zamówień i rezerwacji
Google Cloud → Cloud Scheduler → Utwórz zadanie:
- częstotliwość `*/10 * * * *`, strefa `Europe/Warsaw`
- cel HTTP, metoda `POST`, URL `SITE_URL/api/cron/wygaszanie`
- nagłówek `Authorization: Bearer <wartość cron-secret>`

Bez crona zamówienia też wygasają, ale tylko przy okazji (nowe zamówienie, otwarcie panelu).

### 5. Przelewy24
1. Test na sandboxie (punkt 7). Panel admina pokazuje żółty baner, dopóki `P24_ENV` ≠ `production`.
2. Zapytaj opiekuna P24, czy pole „Adres IP” (Moje dane → Dane API) jest wymagane na produkcji.
   App Hosting nie ma stałego IP wychodzącego - jeśli jest wymagane, potrzebny Cloud NAT (płatny).
3. Produkcja: `P24_ENV: production` w `apphosting.yaml` + nowe wersje sekretów `p24-*` z kluczami produkcyjnymi.
4. Adres powiadomień przekazujemy przy każdej transakcji (`SITE_URL/api/p24/webhook`,
   `SITE_URL/api/scianka/p24/webhook`), w panelu P24 nie trzeba go ustawiać.

### 6. Domena
App Hosting → backend → Ustawienia → Domeny → dodaj subdomenę, wklej podane rekordy DNS.
Po aktywacji zmień `SITE_URL` na docelową domenę. Ustaw też alert budżetowy w rozliczeniach Google Cloud.

### 7. Test końcowy
- [ ] zamówienie z odbiorem osobistym i gotówką → mail do klienta i do sklepu, widoczne w panelu
- [ ] zamówienie online za niską kwotę → status „Opłacone”, stan magazynu zmniejszony
- [ ] anulowanie w panelu → towar wraca na stan
- [ ] dodanie produktu ze zdjęciem z telefonu (adres zdjęcia: firebasestorage.googleapis.com)
- [ ] cron: w Cloud Scheduler „Wymuś uruchomienie” → odpowiedź 200
- [ ] ścianka: ustaw kod w `/admin/scianka`, zarezerwuj slot, opłać niską kwotą → status „Potwierdzona”, mail z linkiem
- [ ] ścianka: dodaj karnet na swój e-mail, zarezerwuj, „Weryfikuj karnet” → link w mailu potwierdza wejście
- [ ] ścianka: odwołanie opłaconego wejścia → mail o zwrocie na adres klubu

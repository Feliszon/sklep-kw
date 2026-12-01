import Link from "next/link";
import LegalPage from "@/components/LegalPage";
import { SELLER } from "@/lib/seller";
import { WALL } from "@/lib/wall-config";
import { formatPrice } from "@/lib/shipping";

export const metadata = {
  title: "Zasady korzystania ze ściany",
  description: `Zasady rezerwacji i korzystania z ${WALL.name} Klubu Wysokogórskiego w Poznaniu.`,
};

// Projekt - do zatwierdzenia przez zarząd klubu. Po zatwierdzeniu usuń `draft`.
export default function ZasadyPage() {
  return (
    <LegalPage title="Zasady korzystania ze ściany" updated="1 grudnia 2026 r." draft>
      <h2>1. Informacje ogólne</h2>
      <p>
        {WALL.name} ({WALL.address}) prowadzi {SELLER.name}. Wejścia rezerwuje się przez stronę{" "}
        <Link href="/scianka">/scianka</Link>. Na ścianie mogą przebywać wyłącznie osoby z potwierdzoną rezerwacją na dany
        termin.
      </p>

      <h2>2. Rezerwacja</h2>
      <ul>
        <li>Trening odbywa się w slotach widocznych w kalendarzu. W jednym slocie może trenować najwyżej {WALL.capacity} osoby.</li>
        <li>Rezerwacja blokuje miejsce. Trzeba ją opłacić albo potwierdzić karnetem klubowym - nieopłacona rezerwacja przepada {WALL.paymentGraceMin} minut po rozpoczęciu slotu.</li>
        <li>Jeden adres e-mail może mieć jednocześnie najwyżej {WALL.maxActivePerEmail} nadchodzące rezerwacje.</li>
        <li>Link do zarządzania rezerwacją i kod dostępu są osobiste - nie przekazuj ich innym osobom.</li>
        <li>
          Jeśli zgodzisz się na to przy rezerwacji, Twoje imię i inicjał nazwiska będą widoczne w kalendarzu dla innych
          odwiedzających stronę.
        </li>
      </ul>

      <h2>3. Płatność i karnety</h2>
      <ul>
        <li>Jednorazowe wejście kosztuje {formatPrice(WALL.price)}. Płatność obsługuje Przelewy24 (BLIK, przelew, karta).</li>
        <li>
          Posiadacze karnetu klubowego potwierdzają wejście linkiem wysłanym na adres e-mail przypisany do karnetu. Karnety
          wydaje i ewidencjonuje klub.
        </li>
      </ul>

      <h2>4. Odwołanie wejścia</h2>
      <ul>
        <li>Nieopłaconą rezerwację możesz bezpłatnie zwolnić w każdej chwili.</li>
        <li>
          Opłacone wejście możesz odwołać najpóźniej {WALL.paidCancelHoursBefore} godziny przed rozpoczęciem slotu - zwrócimy
          wtedy pełną kwotę w ciągu 14 dni. Wejście potwierdzone karnetem możesz zwolnić do rozpoczęcia slotu.
        </li>
        <li>
          Ponieważ usługa dotyczy oznaczonego terminu, ustawowe prawo odstąpienia od umowy zawartej na odległość nie przysługuje
          (art. 38 ust. 1 pkt 12 ustawy o prawach konsumenta) - powyższa możliwość odwołania jest dobrowolnym uprawnieniem
          przyznanym przez klub.
        </li>
        <li>Klub może odwołać slot (np. z powodu awarii). Wtedy zwracamy pełną kwotę.</li>
      </ul>

      <h2>5. Wejście i zasady na miejscu</h2>
      <ul>
        <li>
          Kod do skrytki z kluczem jest ważny od {WALL.codeBufferMin} minut przed rozpoczęciem do {WALL.codeBufferMin} minut po
          zakończeniu slotu.
        </li>
        <li>Wspinasz się na własną odpowiedzialność, zgodnie ze swoimi umiejętnościami. Osoby niepełnoletnie trenują wyłącznie pod opieką dorosłego.</li>
        <li>Przed wspinaniem sprawdź ułożenie materaców. Nie wspinaj się nad inną osobą.</li>
        <li>Po treningu odłóż klucz do skrytki, zamknij ją, zgaś światło i zamknij drzwi.</li>
        <li>Uszkodzenia chwytów, materaców lub wyposażenia zgłoś niezwłocznie klubowi.</li>
      </ul>

      <h2>6. Kontakt i reklamacje</h2>
      <p>
        Problemy z rezerwacją, płatnością lub wejściem zgłaszaj na <a href={`mailto:${SELLER.email}`}>{SELLER.email}</a> lub
        telefonicznie: <a href={SELLER.phoneHref}>{SELLER.phone}</a>. Reklamacje rozpatrujemy w ciągu 14 dni. W sprawach
        nieuregulowanych stosuje się <Link href="/regulamin">regulamin</Link>, a zasady przetwarzania danych opisuje{" "}
        <Link href="/polityka-prywatnosci">polityka prywatności</Link>.
      </p>
    </LegalPage>
  );
}

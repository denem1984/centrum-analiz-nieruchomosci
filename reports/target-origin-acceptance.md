# Odbiór Centrum z publicznego adresu

[FAKT] Odbiór lokalny zamknięto w [#57](https://github.com/denem1984/centrum-analiz-nieruchomosci/pull/57). Komercyjne Oferty przetestowano następnie pod publicznymi adresami. Ta instrukcja z [#58](https://github.com/denem1984/centrum-analiz-nieruchomosci/pull/58) służy do powtórzenia odczytu po zmianach frontu albo usług. [Próba pierwotnej poprawki Adresowo](m10-commercial-adresowo.md).

## Sprawdzenie komercyjnych Ofert

1. Otwórz [Centrum na Renderze](https://centrum-analiz-nieruchomosci.onrender.com/#/start) w prywatnym oknie. Zapisz datę i wersję aplikacji, jeśli jest dostępna.
2. W Starcie wybierz Olsztyn w województwie warmińsko-mazurskim. Ustal lokalizację na poziomie miejscowości.
3. W **Analizie cen ofertowych** wybierz **Nieruchomość komercyjna**, powierzchnię **100 m²**, tolerancję **±50%** i promień **0 km**. Uruchom jedno wyszukiwanie.
4. Rozwiń „Wyniki według źródła”. Sprawdź karty Adresowo, Domiporty, Gratki, Morizon i Nieruchomości-online. Zapisz stan każdego portalu, znaczenie braku ofert i ewentualne komunikaty o niedostępności.
5. Porównaj liczbę w tabeli z sumą pozycji przyjętych przez wszystkie źródła. Liczba po filtrze pomniejszona o duplikaty powinna odpowiadać liczbie przyjętych ofert. Adresowo może mieć pozycje przed deduplikacją i zero przyjętych.
6. Jeżeli tabela ma wyniki, zaznacz jedną pozycję i pobierz XLSX. Sprawdź cenę i powierzchnię w arkuszu. Gdy portal zgłasza brak wyników, zapisz to oddzielnie od błędu odczytu.

Zapisuj wyłącznie nazwy źródeł, liczniki, status HTTP i komunikaty. Dane poszczególnych ogłoszeń zostają poza dokumentacją.

## Skrócony odbiór pozostałych modułów

| Moduł | Sprawdzenie |
|---|---|
| Start | Wybierz samą miejscowość, następnie adres. Sprawdź przekazanie lokalizacji do każdej zakładki. |
| Analiza działki | Włącz EGiB i planowanie, otwórz popup i zapisz widok do PDF. Zapisz osobno wynik odczytu warstwy i danych w popupie. |
| Analiza RCN | Wykonaj wyszukiwanie dla wybranej miejscowości. Sprawdź tabelę, statystyki, markery i zachowanie wyników po zmianie zakładki. |
| Rozkład nieruchomości podobnych | Dodaj adres porównawczy. Sprawdź położenie punktów i odległość. |
| Podobieństwo gmin | Oblicz ranking, porównaj wybraną gminę i otwórz PDF. |
| Raport | Pobierz PDF dla bieżącej lokalizacji. Sprawdź, czy sekcje odpowiadają wykonanym analizom i zawierają ich wyniki. |

[Odbiór map i ograniczenia źródeł](final-live-maps.md) · [Odbiór eksportów RCN i Ofert](m10-live-exports.md) · [Zasady prezentowania ofert](../DECISIONS.md#d12--zasady-prezentowania-ofert-2026-10-26)

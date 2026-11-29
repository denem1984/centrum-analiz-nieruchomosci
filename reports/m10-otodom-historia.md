# Porównanie sposobu pobierania ofert i historii Otodom

**29 listopada 2026** · [Podgląd lokalny](http://127.0.0.1:8092/#/start)

**Raport archiwalny.** Badania dotyczyły gałęzi [PR #46](https://github.com/denem1984/centrum-analiz-nieruchomosci/pull/46). Właściciel zatwierdził wyłączenie Otodom w wyszukiwaniu zbiorczym. [Scalony PR #3 backendu Ofert](https://github.com/denem1984/Analizator-cen-ofertowych/pull/3)

## Jak starsza aplikacja pobiera oferty

[FAKT z kodu] Backend pobiera HTML publicznych stron wyszukiwania. Następnie wyciąga dane osadzone w stronie albo czyta karty ogłoszeń. Łączy wyniki i przekazuje je w JSON do Centrum. W analizowanej ścieżce mieszkań pięć portali używa `fetch` po stronie serwera, a Otodom używa `https.get`. Obie metody wykonują odczyt HTTP.

| Portal | Odczyt w wersji źródła z 8.10.2026 |
|---|---|
| Nieruchomości-online | JSON-LD z HTML oraz sprawdzenie, czy adres ogłoszenia znajduje się w aktywnych wynikach. [Kod](https://github.com/denem1984/Analizator-cen-ofertowych/blob/596451bae3af76790c0b96b0c5927191ced7add8/live-parser.js#L11-L18) |
| Morizon | JSON-LD w HTML z kontrolą lokalizacji oraz odnośniki paginacji. [Kod](https://github.com/denem1984/Analizator-cen-ofertowych/blob/596451bae3af76790c0b96b0c5927191ced7add8/live-morizon.js#L8-L28) |
| Domiporta | JSON-LD z odczytem kart HTML jako uzupełnieniem. [Kod](https://github.com/denem1984/Analizator-cen-ofertowych/blob/596451bae3af76790c0b96b0c5927191ced7add8/parser-domiporta-v05.js#L14-L22) |
| Gratka | Odczyt osadzonego JSON i powiązanie informacji o nieruchomości z ofertą. [Kod](https://github.com/denem1984/Analizator-cen-ofertowych/blob/596451bae3af76790c0b96b0c5927191ced7add8/parser-gratka-v05.js#L25-L48) |
| Adresowo | Lista i strony szczegółowe. JSON-LD, metadane oraz odczyt powierzchni z opisu. [Kod](https://github.com/denem1984/Analizator-cen-ofertowych/blob/596451bae3af76790c0b96b0c5927191ced7add8/parser-adresowo-v05.js#L9-L17) |
| Otodom | HTML wyników, `__NEXT_DATA__` oraz karty i strony szczegółowe jako ścieżka zapasowa. [Kod](https://github.com/denem1984/Analizator-cen-ofertowych/blob/596451bae3af76790c0b96b0c5927191ced7add8/live-otodom.js#L29-L35) |

## Historia Otodom

- **26.08.2026.** Dołączono Otodom do wspólnego wyszukiwania mieszkań. [Commit](https://github.com/denem1984/Analizator-cen-ofertowych/commit/e0d38d459d824eafdafef5d1cf2d4d596529bbfd)
- **27.08.2026.** Poprawiano powiązanie ceny ze stroną konkretnego ogłoszenia. [Commit](https://github.com/denem1984/Analizator-cen-ofertowych/commit/b7bf6a3b39f9f558cd57bea9bc1e4d903ad7e91d)
- **07–08.10.2026.** Dodano budowanie ścieżki na podstawie województwa, powiatu i gminy oraz wybór wariantu ścieżki gminy. Wersja sierpniowa i październikowa wygenerowały identyczny URL dla badanego Olsztyna. Bieżący backend zgłosił dokładnie ten adres. [Zmiana z 7.10](https://github.com/denem1984/Analizator-cen-ofertowych/commit/efd077e25a40423a7dc3799cfd1c816691ec0b61) · [Zmiana z 8.10](https://github.com/denem1984/Analizator-cen-ofertowych/commit/596451bae3af76790c0b96b0c5927191ced7add8)

[FAKT] Repozytorium zawiera kod, stronę diagnostyczną i skrypt pomiaru Otodom. W przeszukanej historii brak zapisanego wyniku udanego wdrożonego wyszukiwania z sierpnia. Historia potwierdza obecność funkcji w kodzie. Nie ustala terminu, od którego serwis zaczął odmawiać żądaniom.

## Próba lokalna

Ścieżka `GET /api/live/combined` z portalu Ofert i parametry są opisane w [macierzy parytetu](../docs/parity-oferty.md). W próbie przeglądarka dopuszczała dokładny adres wyszukiwania mieszkań dla wybranej miejscowości. Tryb `--otodom-history` w archiwalnej rewizji używał Olsztyna (TERC 2862011, SIMC 0964465), Warszawy (1465011, 0918123) albo Elbląga (2861011, 0932703). Dla wszystkich prób użyto 62 m² ±20% i promienia 0 km. [Scenariusz z PR #46](https://github.com/denem1984/centrum-analiz-nieruchomosci/blob/28bb59683d19b4e62499524bb23e46ba4e160f6d/scripts/m10-owner-data.mjs)

| Miejscowość | Pozostałe portale | Otodom | Wyniki w Centrum |
|---|---|---|---:|
| Olsztyn | HTTP 200, pięć portali | Pierwsza strona HTTP 403, treść odmowy dostępu, brak elementów ofert | 283 |
| Elbląg | HTTP 200, pięć portali | Pierwsza strona HTTP 403, treść odmowy dostępu, brak elementów ofert | 138 |
| Warszawa | Klient przerwał oczekiwanie po 120 s | Brak metadanych dla tego przebiegu | — |

W Olsztynie i Elblągu wariant testowy Centrum pokazał komunikat o odmowie i odnośnik do ręcznego otwarcia portalu. Obejrzano zrzut komunikatu z Olsztyna.

Sprawdzono też funkcje tworzące URL obu wersji wewnątrz procesu Node z zablokowanym transportem. Adres dla Olsztyna był identyczny z tym w publicznej diagnostyce Ofert, łącznie z `areaMin=49&areaMax=75`. Obecny parser poprawnie odczytał fikcyjne `__NEXT_DATA__`. Wynik 403 występuje na etapie pobrania, przed odczytem danych ogłoszeń.

## Warunek przywrócenia

Przywrócenie automatycznego źródła wymaga potwierdzenia przez Otodom dopuszczalnego sposobu odczytu stron z backendu lub przekazania innego kanału odczytu. Jeśli portal dopuści aktualny odczyt HTML, pierwszym kryterium odbioru jest odpowiedź z ogłoszeniami dla dokładnego URL używanego przez backend. Następnie należy sprawdzić lokalizację, powierzchnię, cenę i deduplikację. Dla nowego kanału potrzebna jest osobna autoryzacja zmiany w repozytorium źródłowym. [Kontakt Otodom](https://www.otodom.pl/kontakt)

## RAPORT dla kierownika

1. **Status — CZĘŚCIOWO.** Porównanie historii, kodu i wyników wykonane. Przywrócenie automatycznego odczytu Otodom zablokowane przez HTTP 403.
2. `denem1984/centrum-analiz-nieruchomosci`, `fix/m10-otodom`, początek `f8ee66e`. Końcowa rewizja w [PR #46](https://github.com/denem1984/centrum-analiz-nieruchomosci/pull/46).
3. Dodano raport i rozszerzono scenariusz w `scripts/m10-owner-data.mjs`. Statystyki w PR.
4. Udokumentowano metodę odczytu wszystkich sześciu portali. Identyczny adres dla historycznej i aktualnej wersji potwierdzony. Skuteczne pobranie ofert Otodom dzisiaj — nadal niepotwierdzone.
5. `git log`, `git show` i lokalne porównanie funkcji tworzących URL. `node --check scripts/m10-owner-data.mjs` i regresja 205/205. Trzy uruchomienia Edge i trzy publiczne GET Ofert, dwa HTTP 200 i jedno przerwane po 120 s. Dwie odpowiedzi wskazały 403 Otodom.
6. [FAKT] Badano sprzedaż mieszkań we wskazanych miastach. [HIP] Możliwa zmiana zasad dostępu po stronie portalu. Powód decyzji Otodom wymaga potwierdzenia u dostawcy.
7. Zakazane obszary — NIE. Repozytorium źródłowe przeczytano, bez zmian upstream i bez wdrożenia.
8. Żadnych sekretów ani wartości zmiennych środowiskowych nie odczytano ani nie zapisano.
9. Odbiór bieżącego wariantu dotyczy listy pięciu źródeł po uruchomieniu scalonej wersji backendu.
10. Historyczne parametry i wyniki są w sekcji próby lokalnej.
11. Diagnozę zachowano do wglądu. [Bieżący odbiór](m10-live-exports.md)

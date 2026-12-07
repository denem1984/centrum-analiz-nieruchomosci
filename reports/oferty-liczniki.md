# Odbiór liczników Analizy cen ofertowych

## Zakres i kryteria

- [FAKT] Gałąź `fix/oferty-liczniki` powstała z `1ffcf70`. [Poprzedni PR RCN #77](https://github.com/denem1984/centrum-analiz-nieruchomosci/pull/77) zamknięto bez scalania. [Frontend RCN #95](https://github.com/denem1984/centrum-analiz-nieruchomosci/pull/95) pozostaje w osobnym PR.
- [FAKT] Poprzedni frontend wybierał jeden z dwóch liczników duplikatów. Liczbę „Przyjęte” mógł pokazać ze starszej migawki licznika portalu. Teraz liczba ta wynika z końcowych wierszy w tabeli, według źródła. Niekompletne przypisanie do statusów portali lub niespójny licznik zbiorczy usługi powodują czytelne ostrzeżenie.
- [FAKT] Niezależne duplikaty wewnętrzne i między portalami sumują się. „Po filtrze powierzchni” obejmuje rekordy jeszcze przed deduplikacją, jeśli usługa podała oddzielną liczbę usuniętych wewnątrz portalu. Starsza odpowiedź mieszkaniowa może zawierać ten sam licznik pod dwiema nazwami. Wówczas frontend liczy go raz.
- [FAKT] Ruch sieciowy Ofert zachowuje dotychczasowe hosty, metody i parametry. [Porównanie adresów starego i nowego frontu](../docs/parity-oferty.md).

## Próba na publicznych danych

Edge z oknem, Olsztyn, promień 0 km. Cztery zapytania GET z lokalnego Centrum do istniejącej ścieżki Ofert. Każde zwróciło HTTP 200 oraz statusy pięciu portali. Zestawienie zawiera wyłącznie wyniki zbiorcze.

| Typ | Powierzchnia i tolerancja | Po filtrze | Duplikaty | Suma przyjętych portali | Wiersze UI |
| --- | --- | ---: | ---: | ---: | ---: |
| Mieszkania | 62 m² ±20% | 466 | 204 | 262 | 262 |
| Domy | 150 m² ±30% | 141 | 83 | 58 | 58 |
| Działki | 1 000 m² ±30% | 26 | 14 | 12 | 12 |
| Komercyjne | 100 m² ±50% | 108 | 44 | 64 | 64 |

W domach i działkach poprzednie przypisanie dawało odpowiednio 141 oraz 26 jako sumę przyjętych na kartach portali. W teście po poprawce rozpisanie końcowych ofert według portalu i licznik zbiorczy uzgodniły się we wszystkich przypadkach. Osobne dodatnie liczniki obu rodzajów duplikatów sprawdzono na fiksturach. Rzeczywista odpowiedź mieszkaniowa potwierdziła przypadek powtórzonego licznika.

## Testy i dowody

- `node --test --test-concurrency=2 --test-reporter=spec scripts/*.test.mjs tests/*.test.mjs` obejmuje test startowy DOM oraz cztery typy nieruchomości, dwa niezależne liczniki, alias, brak pola „Przyjęte” i niekompletne statusy.
- `node scripts/oferty-browser-smoke.mjs --headed --browser "<ścieżka Edge>" --task oferty-liczniki` sprawdza ekran po załadowaniu, pięć wierszy i karty portali, ostrzeżenie o ofertach bez statusu, zachowanie wyników po zmianie zakładki, tryb mobilny i eksport próbnego XLSX. Zrzuty podsumowania i ostrzeżenia zostały obejrzane. Przeglądarka korzystała z atrap.
- Lokalne GET podglądu i czterech zmienionych modułów zwróciły HTTP 200. Oba skany sekretów i kontrola diffu obejmują całą gałąź.
- [FAKT] Pliki właściciela, treść ofert i adresy ogłoszeń nie wchodzą do repozytorium. Obie próby nie wymagają operacji w panelach ani zmian w backendzie.

## Sprawdzenie ręczne

1. Uruchom `node scripts/serve.mjs --port 8138` na tej gałęzi i otwórz [dane przykładowe](http://127.0.0.1:8138/?oferty=demo#/oferty).
2. Wpisz „Olsztyn”, wybierz podpowiedź, kliknij **Szukaj ofert** i rozwiń **Wyniki według źródła**.
3. Przy domyślnych filtrach podsumowanie daje 8 po filtrze, 3 duplikaty i 5 przyjętych. W karcie Morizon widać 3 duplikaty i 1 przyjętą ofertę.

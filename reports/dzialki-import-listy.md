# Import listy działek

## RAPORT dla kierownika

1. **Status:** funkcja gotowa do lokalnego odbioru. Odbiór w Edge wykorzystał odpowiedzi fikcyjne.
2. **Kod:** Centrum, baza `c2599d1`, gałąź [`fix/import-listy-dzialek`](https://github.com/denem1984/centrum-analiz-nieruchomosci/compare/main...fix/import-listy-dzialek).
3. **Zakres:** formularz importu, wspólne zaznaczenie Leaflet, lista PDF, obsługa numeru z arkuszem w EGiB i planowaniu, testy i dokumentacja.
4. **Kryteria:** Edge potwierdził dwa widoczne obrysy z różnych fikcyjnych gmin, odrzucenie odpowiedzi z innym identyfikatorem i ponowienie trzech pominiętych odczytów. PDF zawiera trzy zaakceptowane identyfikatory, każdy raz, w kolejności dodania. Po zmianie modułu zachowały się zaznaczenia i lista PDF.
5. **Kontrole:** `node --test --test-concurrency=2 scripts/*.test.mjs tests/*.test.mjs` (283 testy), `node scripts/parcel-list-smoke.mjs`, Poppler i ekstrakcja tekstu przez pypdf. Oba zrzuty i jedyna strona PDF zostały obejrzane.
6. **[FAKT]** Domyślnie działa import porcjami do trzech działek. Dopasowanie mapy obejmuje zaakceptowaną część aktualnie przesłanej listy. Zaznaczenie oraz lista PDF zostają na czas sesji. Zapis mapy uruchamia się osobno przyciskiem „Dodaj widok mapy”.
7. **Zakres operacyjny:** zmiany wyłącznie w repozytorium Centrum. Render poza zakresem. Zapytania w odbiorze Edge przejęły lokalne atrapy.
8. **Dane testowe:** fikcyjne identyfikatory, lokalne pliki dowodowe w ignorowanym katalogu `.local-results`.
9. **[NIEZWERYFIKOWANE]** Import listy na żywych odpowiedziach ewidencyjnych. Obsługa pojedynczych żądań korzysta ze sprawdzonych wcześniej tras.
10. **Odbiór ręczny:** uruchom `node scripts/serve.mjs --port 8150 --csp-report-only`, a następnie wejdź w Analizę działki. Rozwiń „Dodaj działki z listy” i wklej pełne identyfikatory dwóch znanych działek, duplikat jednej z nich i niepełny numer. Kliknij „Zaznacz i dodaj do PDF”. Sprawdź obrysy, komunikaty, a następnie plik z przycisku „Pobierz PDF”.
11. **Następny krok:** odbiór właściciela na własnej liście i decyzja o scaleniu.

## Źródła i zgodność żądań

Stary front `analizator-nieruchomosci` w rewizji `a1aa39d`, `index.html:560`, wyszukuje pojedynczą działkę przez `GetParcelById`. Centrum uruchamia tę samą ścieżkę raz na każdy unikatowy identyfikator wymagający odczytu. Przejęcie żądań w Edge potwierdza pełne adresy wraz z parametrami i liczbę wywołań. [Porównanie z dotychczasowym modułem](../docs/dzialki-module.md) · [Specyfikacja ULDK](https://uldk.gugik.gov.pl/opis.html).

| Operacja | Dotychczasowa ścieżka Centrum | Parametry i odpowiedź |
| --- | --- | --- |
| Identyfikacja działki i obrys | `buildParcelUrl()` | GET `https://uldk.gugik.gov.pl/` z `request=GetParcelById&id=<id>&result=id,teryt,parcel,county,commune,region,geom_wkt&srid=4326`, tekst z WKT EPSG:4326. |
| Szczegóły do PDF | `collectReportParcel()` | Dotychczasowe GET do ULDK (WKT EPSG:2180), KIEG (GetFeatureInfo) i źródeł MPZP. [Szczegóły ścieżek PDF](m4f-report-pdf.md). |

## Test okienkowy z atrapami

```powershell
node scripts/parcel-list-smoke.mjs "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"
```

Wynik trafia do `.local-results/parcel-list/`. `01-import-i-mapa.png` pokazuje dwa obrysy i komunikaty o pominiętych pozycjach. `02-lista-pdf.png` pokazuje trzy wpisy raportu po ponowieniu. Wygenerowany PDF ma czytelną sekcję dla każdej działki, polskie znaki i stopkę na tej samej stronie.

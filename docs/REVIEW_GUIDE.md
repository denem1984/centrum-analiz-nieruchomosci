# Przewodnik odbioru po niezależnym audycie Centrum

## Rewizja i zakres

[Aktualny raport dla Claude’a](AUDIT_DEPLOYMENT_2026-12-11.md) opisuje wdrożenie `647d0e6`, odbiór na Renderze i otwarte sprawdzenia. Historyczna macierz niżej odnosi się do próby dla `f5f7bcc`.

Wyjściową rewizją wcześniejszego audytu był `988bcdb` z PR #70. Nowy [pakiet audytu](AUDIT_PACKAGE.md) opisuje stan main i Render `f5f7bcc`, dowody z 5 grudnia 2026, wyniki wcześniejszych prób i sprawy bez rozstrzygającego dowodu. Recenzent bez sieci może uruchomić testy Node oraz otworzyć pliki i zrzuty z ZIP-a. Repozytorium i ZIP mają rozdzielne wersjonowanie. [Stan projektu](PROJECT_STATE.md).

| Zmiana | PR i przedmiot odbioru |
|---|---|
| A | [#77](https://github.com/denem1984/centrum-analiz-nieruchomosci/pull/77) — kwalifikacja stawek i wspólna lista do analizy. Zamknięto. Zakres frontendu przejął [#95](https://github.com/denem1984/centrum-analiz-nieruchomosci/pull/95). |
| B | [#78](https://github.com/denem1984/centrum-analiz-nieruchomosci/pull/78) — widoczność i przewijanie popupów. Scalono i wdrożono. |
| C | [#79](https://github.com/denem1984/centrum-analiz-nieruchomosci/pull/79) — CSP Report-Only i kontrola wstawianej treści. Scalono i wdrożono. |
| G1 | [#80](https://github.com/denem1984/centrum-analiz-nieruchomosci/pull/80) — cele dotykowe Startu i nawigacji. Scalono i wdrożono. |
| G3 | [#81](https://github.com/denem1984/centrum-analiz-nieruchomosci/pull/81) — wersja i [historia](HISTORY.md). Scalono i wdrożono. |
| E2 | [#82](https://github.com/denem1984/centrum-analiz-nieruchomosci/pull/82) — kafelki cieniowania i wysokości w RCN. Scalono i wdrożono. |

Gałęzie kierują się do main. Przed scaleniem kilku zmian uruchom wspólną regresję na lokalnym checkoutcie z tym zestawem commitów. Dane testowe właściciela, identyfikatory transakcji i przegląd backendu RCN są dostępne właścicielowi w katalogach lokalnych poza repozytorium i ZIP-em.

## Polecenia

```powershell
node scripts/serve.mjs --port 8080
node --test --test-concurrency=2 --test-reporter=spec scripts/*.test.mjs tests/*.test.mjs
node scripts/check-no-secrets.mjs
node scripts/check-no-secrets.mjs --history
```

Edytuj w poniższych poleceniach ścieżkę do Edge. Testy Edge wymagają Node z globalnym WebSocket. W gałęziach poprzedzających dany PR nowe przełączniki i pliki mogą być niedostępne.

```powershell
node scripts/rcn-browser-smoke.mjs --headed --browser "<Edge>" --task odbior-audyt-rcn
node scripts/popup-stress-smoke.mjs "<Edge>"
node scripts/browser-smoke.mjs --headed --browser "<Edge>" --planning-presentation --task odbior-audyt-dzialki
node scripts/combined-report-smoke.mjs --headed --browser "<Edge>" --task odbior-audyt-csp --csp-report-only
node scripts/start-browser-smoke.mjs --headed --browser "<Edge>" --touch-targets
node scripts/start-browser-smoke.mjs --headed --browser "<Edge>" --street-search
node scripts/start-browser-smoke.mjs --headed --browser "<Edge>" --precise-zoom
node scripts/start-browser-smoke.mjs --headed --browser "<Edge>" --rcn-terrain
node scripts/rcn-offers-report-smoke.mjs --headed --browser "<Edge>"
node scripts/tools-browser-smoke.mjs --headed --browser "<Edge>"
python scripts/refresh-gminy-data.py --year 2025 --cache-only --output .local-results/odbior-bdl-2025.json
```

Testy lokalne mają używać fikstur. Scenariusze wymagające publicznych usług używają tylko tras interfejsu i trwałego licznika. Paczka dowodowa zawiera wyniki rzeczywiście uruchomionych scenariuszy. Wznowienie odbioru z tym samym budżetem powinno użyć tego samego identyfikatora zadania.

## Macierz weryfikacji

| Element | Odpowiednik i plik | Dowód i status |
|---|---|---|
| A Stawki i eksport RCN | Stary RCN, [parytet](parity-rcn.md), records.js i frontend.js | [FAKT] Edge z atrapami i trzy odczyty publiczne RCN. W wielu aktach API nie dostarcza pełnego składu, więc rachunek całej sprzedaży jest [NIEZWERYFIKOWANE]. |
| B Popupy | Stare Działki, RCN, Podobne, [parytety](parity-dzialki.md), map-popup.js | [FAKT] 72 pozycje i rozmiary oraz zmiana rozmiaru. Fizyczny dotyk i ustawienie powiększenia interfejsu są [NIEZWERYFIKOWANE]. |
| C1 Nagłówki | Wspólna powłoka, scripts/hosting-policy.mjs | [FAKT] Lokalny Report-Only, wejścia do ośmiu modułów i wskazane eksporty. [Instrukcja i ograniczenia](hosting-headers.md) po PR #79. |
| C2 Treść HTML | RCN i szablony modułów, [wykaz](html-sink-review.md) po PR #79 | [FAKT] Fikcyjne znaczniki pozostają tekstem w sprawdzonych polach i popupie. Oddzielny hover tooltipu wykresu [NIEZWERYFIKOWANE]. |
| D1–D2 Start i kontekst | Nowa funkcja Centrum, [wspólna lokalizacja](shared-location-start.md), context.js i start-client.js | [FAKT] Odbiór lokalny przejścia Start → moduły i resetu, zachowanie RCN/Oferty. Na Renderze rozróżniono Wójtowo w gminach Barczewo i Kolno oraz przekazano drugi wynik do Podobnych. Szersze kombinacje zmiany lokalizacji są [NIEZWERYFIKOWANE]. |
| D3 Raporty | [Parytet Działek](parity-dzialki.md), [RCN](parity-rcn.md), moduł Raport Centrum | [FAKT] Otwarto wybrane pliki Word, XLSX i trzy rodzaje PDF. Porównanie całej macierzy z wynikami poprawionego frontu [NIEZWERYFIKOWANE]. |
| D4 Warstwy w PDF | Raport starego Analizatora, report-snapshot.js, report-data.js, report-pdf.js | [FAKT] Asercje co do widoczności rastrów i wygenerowany PDF. Potwierdzono ortofotomapy z separatorem w Olsztynie, własność w Pile oraz rysunki MPZP i legendy w Markach i Krakowie. |
| D5 Weryfikacja | Nowa funkcja Centrum, property-verification.js | [FAKT] Start i Raport z Olsztynem i oddzielnymi komunikatami braku dla Szczawy i Grabówki. Ręczne świadectwo w PDF sprawdzono na fiksturze. |
| E Warstwy i podkłady | Parytet Działek z rozszerzeniami, map-basemaps.js i warstwy | [FAKT] 34/36 wariantów podkład × moduł na Renderze w jednym widoku Olsztyna. Dwa brakujące warianty RCN po poprawce lokalnej dały po 6/6 kafli. Ratusz i dworzec miały niepełny popup MPZP. Archiwum 2004 i 2023 sprawdzono w trzech miastach. Na Renderze sprawdzono pięć warstw równocześnie w Pile i Olsztynie. Pełny zestaw warstw i wszystkie rodzaje przerw usług są [NIEZWERYFIKOWANE]. |
| F1 Oferty | [Parytet Ofert](parity-oferty.md), client.js i results.js | [FAKT] Cztery typy wyszukiwania na Renderze, pięć źródeł i zgodny filtr powierzchni. Zasady prezentowania odnośników wymagają stałej kontroli D12. |
| F2 Podobne | [Parytet Podobnych](parity-podobne.md), client.js i map.js | [FAKT] Dwa publiczne adresy i jedna działka, cztery punkty, odległości 364 m, 168 m i 1,3 km. |
| F3 Gminy | [Parytet Gmin](parity-gminy.md), ranking.js i refresh-gminy-data.py | [FAKT] Odbiór rankingu i eksportu, powtórzenie migawki BDL 2025 z cache do pliku tymczasowego. |
| F4 Narzędzia | Nowa zakładka Centrum, index.js i store.js | [FAKT] Testy obsługi lokalnego magazynu i walidacji. Osobne adresy publicznych narzędzi. |
| G1–G2 Dostępność i czas | Powłoka Centrum, styles.css, start.css | [FAKT] Pomiar Startu w Edge i poprawka 44 px. Po rozgrzaniu w 20 cyklach liczba nasłuchów była stała, a pamięć JS wzrosła o ok. 0,52 MB. Brak rozstrzygnięcia co do wycieku. |
| G3 Wersja | APP_STAGE i PROJECT_STATE.md | [FAKT] Test spójności wydania z aktualnym stanem. Starsze wpisy w HISTORY.md. |

## Niepewności

| Ważność | Sprawa |
|---|---|
| P1 | Pełny zakres aktu i udział mogą pozostać niedostępne w zwykłym API. Bez tej podstawy nie dopuszczać stawek wieloskładnikowych. |
| P1 | Porównanie nowej listy RCN z rzeczywistym plikiem na tej samej wersji wymaga odbioru przed publikacją. |
| P2 | Niepełne MPZP przy publicznych punktach. Odróżnić brak wpisu od niedostępności źródła lub ograniczenia allowlisty pomiaru. |
| P2 | CSP działa na Renderze w trybie Report-Only zgodnie z decyzją właściciela. Zakres prób opisuje dokumentacja nagłówków. |
| P2 | Wydajność po rozgrzaniu oraz wąskie cele dotykowe poza Star­tem, w tym mapy. |
| P3 | Przegląd logiki szacowanego zakresu wartości wyłączono decyzją właściciela. |

Oznaczenia P1-1, P2-2, P2-3, P2-4, P3-1, P3-3 i P3-4 występują w opisie zadania bez treści pozycji pierwotnego audytu. Macierz odwołuje się do przekazanego zakresu A–G. Powiązanie numeracji z pełnymi zaleceniami audytora jest [NIEZWERYFIKOWANE].

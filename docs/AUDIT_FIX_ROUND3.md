# Naprawy po audycie f5f7bcc

Stan po odbiorze F2 i powtórzeniu pełnego testu Gmin 9 grudnia 2026 r. Audyt dotyczył `f5f7bcc`, a bazą prób łączenia poprawek był `1ffcf70`. [Materiały audytu](AUDIT_PACKAGE.md).

| Ustalenie | Wynik i ograniczenie | Zmiana |
|---|---|---|
| P1-1 — statystyki gruntu zabudowanego z 3/237 | [FAKT] Trzy klasy stawek i progi liczebności. Testy obejmują granice progów oraz spójność kwalifikacji w analizie i eksportach. [NIEZWERYFIKOWANE] Nowa liczebność na rzeczywistych aktach. | [#95](https://github.com/denem1984/centrum-analiz-nieruchomosci/pull/95) |
| P1-2 — nieznany pełny skład transakcji | [FAKT] Kontrakt potwierdzenia pełnego składu aktu zweryfikowano na fiksturach. [NIEZWERYFIKOWANE] Pokrycie tego kontraktu na produkcji. | [#94](https://github.com/denem1984/centrum-analiz-nieruchomosci/pull/94), [kontrakt](api-rcn-fields.md) |
| P2-1 — lokale | [FAKT] Fikstury obejmują jeden lokal, akt wielolokalowy i przełączenie widoku niepotwierdzonych. [NIEZWERYFIKOWANE] Odbiór rzeczywistych aktów. | [#95](https://github.com/denem1984/centrum-analiz-nieruchomosci/pull/95) |
| P2-2 — przyjęte Oferty | [FAKT] Sprawdzono cztery typy ofert w Olsztynie i wyniki pięciu portali. Testy obejmują sumy oraz brak statusu portalu. | [#96](https://github.com/denem1984/centrum-analiz-nieruchomosci/pull/96) |
| P2-3 — nagłówki i CSP | [FAKT] Próby Report-Only i egzekwowania przeprowadzono lokalnie. Obejmowały m.in. WMS dodawany dynamicznie oraz otwieranie narzędzi HTML w osobnym oknie. Starsze narzędzie z kodem inline wymaga osobnego środowiska uruchomienia przy polityce egzekwowanej. | [#97](https://github.com/denem1984/centrum-analiz-nieruchomosci/pull/97) |
| P2-4 — pliki RCN | [FAKT] Fikcyjne Word i XLSX RCN, XLSX Ofert i PDF zbiorczy. Zweryfikowano strukturę, liczebności i podglądy stron raportów. [NIEZWERYFIKOWANE] Eksporty na aktach z potwierdzeniem pełnego składu w produkcji. | [#98](https://github.com/denem1984/centrum-analiz-nieruchomosci/pull/98) |
| P3 — teren, Gminy i wersja | [FAKT] Sprawdzono wysokość 0 m, próbkowanie profilu, PDF nachylenia, percentyle bez braków i źródło etykiety wydania. Pełny test Gmin w Edge z oknem przeszedł na fiksturach i lokalnej migawce BDL. | [#99](https://github.com/denem1984/centrum-analiz-nieruchomosci/pull/99) |

### Powtórzenie testu Gmin

Na `a134659` uruchomiono `node scripts/gminy-browser-smoke.mjs --headed --browser "<ścieżka do Edge>" --bdl`. Test objął trzy profile, zmiany zakresu, porównanie, ekran 390 × 844 i pobranie dwóch PDF-ów. Otworzono wszystkie trzy strony po wyrenderowaniu. Dla Olsztyna widok wskazał 2 478 kandydatów i profil działek pokazał Nowy Sącz z wynikiem 93,8%, zgodnym z PDF. Odnotowano jeden GET lokalnego pliku BDL i zero żądań zewnętrznych. Pliki, zrzuty, oceny i sumy kontrolne zebrano w lokalnej paczce dowodowej.

### Macierz zakresu ceny

| Przypadek | Oczekiwanie przy potwierdzonym wykazie | Stan |
|---|---|---|
| Jedna działka 500 m², 300 tys. zł | 600 zł/m² | Dowód fikcyjny |
| Działki 500 + 700 m², 300 tys. zł | 250 zł/m², także po wybraniu jednej działki | Dowód fikcyjny |
| Grunt z budynkiem 100 m², 600 tys. zł | 6 000 zł/m² użytkowej, cena obejmuje grunt | Dowód fikcyjny w istniejącej odpowiedzi |
| Dwa budynki 100 + 150 m², 1 mln zł | 4 000 zł/m² użytkowej | Dowód fikcyjny |
| Jeden lokal 50 m², 300 tys. zł | 6 000 zł/m² przy potwierdzonej jednej sprzedaży | Dowód fikcyjny |
| Dwa lokale 50 + 70 m², 480 tys. zł | 4 000 zł/m² w jednej obserwacji aktu, także przy filtrze wybierającym jeden lokal | Dowód fikcyjny w istniejącej odpowiedzi |
| Lokal z garażem lub komórką, akt mieszany grunt + lokal, zabudowany + niezabudowany | Sama cena aktu, poza stawkami | Dowód fikcyjny |
| Udział 1/2, 3/4 albo inny ułamek | Wykluczenie z porównania pełnych praw. Nieznany udział pozostaje niepotwierdzony. | Dowód fikcyjny |
| Brak powierzchni, niepoprawna cena albo sprzeczne powtórzenie | Oznaczenie powodu i brak potwierdzonej stawki. Identyczny duplikat jest liczony raz. | Dowód fikcyjny |

### Kolejność

1. Właściciel odbiera zmianę źródła danych RCN przed wdrożeniem frontendu Centrum. Odbiór liczebności i median na rzeczywistych danych wymaga referencyjnych przypadków dla lokali, gruntów zabudowanych i niezabudowanych.
2. Centrum: #94 → #95 → #98 → #96 → #97 → #99. PR #98 jest oparty na gałęzi #95. Po scaleniu #95 trzeba sprawdzić bazę #98 i w razie potrzeby przepiąć ją na `main`. PR #77 jest zamknięty.
3. Przy łączeniu zachować obie grupy zmian w `DECISIONS.md` i `docs/PROJECT_STATE.md`. W `scripts/rcn-browser-smoke.mjs` zachować asercje klas stawek oraz sprawdzenie CSP. Próba w osobnym katalogu pokazała 269/269 testów w 3,24 s. Test dymka potrzebuje co najmniej trzech stawek w badanym miesiącu, aby narysować punkt. Po takim dopasowaniu fikstury Edge pokazał dymek i zero zgłoszeń CSP. Cały scenariusz zatrzymał się na końcowej asercji przez `CDP Fetch.fulfillRequest: Invalid InterceptionId`. Przed scaleniem #97 trzeba dopasować fiksturę i sprawdzić obsługę anulowanego przechwycenia.
4. CSP na Renderze pozostaje w trybie Report-Only. Po decyzji o wdrożeniu powtórzyć odczyt produkcyjnych nagłówków i udokumentować wyniki RCN na rzeczywistych aktach.

[Stan projektu](PROJECT_STATE.md) · [Przewodnik odbioru](REVIEW_GUIDE.md).

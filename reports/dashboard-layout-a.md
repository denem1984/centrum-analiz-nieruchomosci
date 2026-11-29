# Wariant A — panele, typografia i ikony

Właściciel zatwierdził etap map. [PR #53](https://github.com/denem1984/centrum-analiz-nieruchomosci/pull/53) scalono jako `5142df7`. Bieżący etap objął wygląd aplikacji w lokalnym podglądzie.

Nagłówek i nawigacja są kompaktowe. Każda zakładka ma podpisaną ikonę, a na telefonie zakładki układają się w kilku rzędach. W Starcie po lewej znajdują się grupy lokalizacji administracyjnej i adresu, w Ofertach typ nieruchomości i powierzchnia, w Gminach parametry porównania, a w Raporcie kontekst i przycisk PDF. Główna kolumna zawiera mapę, ranking, tabele albo sekcje podsumowania. Moduły mapowe korzystają z tej samej hierarchii nagłówków i oznaczeń narzędzi. Pełny identyfikator działki zajmuje własny wiersz w panelu, a pozycje menu pod prawym przyciskiem mają ikony i widoczne podpisy.

Precyzyjny zoom jest kolejnym etapem. Do weryfikacji zapisano Shift + kółko nad mapą, zmianę skali wokół kursora oraz sterowanie dostępne z klawiatury. [Plan i kryteria](../docs/shared-location-start.md#precyzyjne-przybliżanie-i-oddalanie).

## RAPORT dla kierownika

1. Status — WYKONANE. Pulpit w lokalnym podglądzie gotowy do akceptacji.
2. `denem1984/centrum-analiz-nieruchomosci`, gałąź `feat/dashboard-layout-a`, baza `5142df725f06b0022b8e0c95e2d131f51d190886`, implementacja `c178736f4014a53d51bfba017208f02a291cb302`. [Gałąź, aktualny SHA i PR](https://github.com/denem1984/centrum-analiz-nieruchomosci/compare/main...feat/dashboard-layout-a).
3. Commit implementacji zmienił 30 plików, +681/−473. Obejmuje wspólne style i ikony, widoki modułów oraz testy. Drugi commit obejmuje raport i aktualizację planu. [Pełna lista plików i linii](https://github.com/denem1984/centrum-analiz-nieruchomosci/compare/5142df7...feat/dashboard-layout-a).
4. Kryteria — spójny układ i typografia TAK, grupy ustawień i podpisane ikony TAK, działające widoki Start, Działki, RCN, Oferty, Podobne, Gminy i Raport TAK, dopisany plan zoomu TAK. Edge sprawdził dwie kolumny na komputerze, brak poziomego przewijania strony na telefonie, porównanie dwóch gmin, wybór oferty, pięć sekcji raportu i menu Działek.
5. `node --test --test-concurrency=1 --test-reporter=spec scripts/*.test.mjs tests/*.test.mjs` — 209/209 w 4,21 s, w tym start z atrapą DOM. `node scripts/start-browser-smoke.mjs --headed --browser "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe" --dashboard-layout` — dwa końcowe przebiegi PASS przy 1440 × 1000 i 390 × 844. Obejrzano zrzuty. `node --check scripts/start-browser-smoke.mjs` i `git diff --cached --check` — PASS. Podgląd i nowe zasoby zwróciły HTTP 200. Skan plików przeszedł przed zapisem implementacji.
6. [FAKT] Wstępne próby ujawniły kompresję opisu lokalizacji w nagłówku RCN oraz dwa założenia skryptu o stanach danych i kolejności ładowania. Poprawki potwierdzono w końcowych próbach. [FAKT] Siatka, geometria działki i odpowiedzi usług w Edge były testowe. Wysłano 0 żądań do usług zewnętrznych. Etap nie dodał tras usług.
7. Zakazane obszary — NIE. Scalono wyłącznie zatwierdzony PR #53. Bieżący etap pozostał w otwartym PR. Wdrożenia nie wykonywano.
8. Sekretów ani wartości zmiennych środowiskowych nie odczytano ani nie zapisano.
9. Precyzyjny zoom i ręczny odbiór rzeczywistych usług warstw pozostają w kolejce.
10. [Podgląd lokalny](http://127.0.0.1:8092/#/start). Wybrać Olsztyn w Starcie, przejść kolejno do Ofert, Gmin i Raportu. Sprawdzić filtry i wyniki w dwóch kolumnach. W Działkach kliknąć mapę prawym przyciskiem. Przy szerokości 390 px sprawdzić wszystkie zakładki i kolejność paneli.
11. Po akceptacji przejść do precyzyjnego zoomu. Postęp po rozszerzeniu zakresu **88,8% (91,5/103 pkt)**.

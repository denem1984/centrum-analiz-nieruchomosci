# Stopka dodatku Ofert w raporcie Word RCN

**29 listopada 2026** · [Podgląd lokalny](http://127.0.0.1:8092/#/start)

Na polecenie właściciela scalono zmianę wyłączającą Otodom w repozytorium backendu Ofert. Scalenie zwróciło SHA `b974f05b0dd5ccbb5951830c07278af123a9cddd`. Nie wykonywano operacji wdrożeniowych. [PR #3 backendu Ofert](https://github.com/denem1984/Analizator-cen-ofertowych/pull/3)

Dodatek **Analiza cen ofertowych** zaczyna się w osobnej sekcji Worda i ma stopkę **„Źródło danych: portale ofertowe”**. Stopka RCN i styl oryginalnego dokumentu pozostają przypisane do części transakcyjnej. Numeracja biegnie dalej przez wszystkie strony. Gdy dokument wejściowy nie ma stopki RCN, dodatek używa własnej stopki z polami numeracji.

## Wyniki

- **Edge** — oba eksporty z aplikacji demonstracyjnej przeszły. Sprawdzono osobne relacje do stopek, zachowanie oryginalnej stopki i stylów oraz zachowanie pól numeru strony i liczby stron.
- **Microsoft Word** — zapisany podczas poprzedniego odbioru raport na rzeczywistych danych RCN z Olsztyna ponownie wykorzystano z fikcyjnym podsumowaniem Ofert. Word utworzył 10 stron. Porównanie rastrowe PDFium potwierdziło identyczny wygląd dziewięciu stron RCN. Strona 10 wyświetliła nową stopkę i „Strona 10 z 10”.
- **Wariant bez stopki wejściowej** — demonstracyjny dokument miał dwie strony, a dodatek użył poprawnej stopki i „Strona 2 z 2”.

Oddzielny, niewidoczny akapit podziału sekcji zachowuje justowanie ostatniego akapitu RCN. Dodatek korzysta z relacji do własnej stopki. [Dokumentacja formatu Word](https://learn.microsoft.com/en-us/dotnet/api/documentformat.openxml.wordprocessing.footerreference?view=openxml-3.0.1)

## Próba ręczna

1. W [demonstracyjnym podglądzie](http://127.0.0.1:8092/?start=demo#/start) wybierz miejski Olsztyn. W module Oferty wyszukaj mieszkania.
2. Przejdź do RCN, wyszukaj lokale i pobierz standardowy Word. Następnie zaznacz „Dołącz analizę cen ofertowych” i pobierz drugi dokument.
3. W Wordzie sprawdź, czy dodatek zaczyna się na nowej stronie i pokazuje stopkę „Źródło danych: portale ofertowe”. Porównaj wygląd części transakcyjnej oraz ciągłość numeracji.

Scenariusz przeglądarkowy `node scripts/rcn-offers-report-smoke.mjs --headed --browser "<ścieżka do Edge>" --task rcn-offers-word-footer` blokuje ruch zewnętrzny. Opcjonalny argument `--base-word <plik>` pozwala sprawdzić dodatek z wcześniej pobraną próbką Worda. W próbce kontrolnej zachowano rzeczywisty dokument RCN i użyto fikcyjnego podsumowania Ofert.

## RAPORT dla kierownika

1. **Status — WYKONANE.** PR backendu scalony. Stopka poprawiona i sprawdzona lokalnie.
2. `denem1984/centrum-analiz-nieruchomosci`, `fix/rcn-offers-word-footer`, baza `f85e030`. Końcowa rewizja w [porównaniu gałęzi](https://github.com/denem1984/centrum-analiz-nieruchomosci/compare/main...fix/rcn-offers-word-footer). Backend `Analizator-cen-ofertowych` — [scalony PR #3](https://github.com/denem1984/Analizator-cen-ofertowych/pull/3).
3. Zmieniono składanie DOCX, scenariusz odbioru i dokumentację. Dokładne statystyki w porównaniu gałęzi.
4. Osobna stopka dla Ofert, numeracja w obu wariantach i układ części RCN potwierdzone w Wordzie. Standardowy Word przeszedł sprawdzenie bez dodatku.
5. Testy backendu Ofert — 2/2 z ośmioma scenariuszami. Regresja Centrum — 204/204. Dwa lokalne przebiegi `scripts/rcn-offers-report-smoke.mjs` i render w Wordzie. PDFium porównał render stron. Pierwsza iteracja zmieniła ułożenie jednej linii na stronie 9. Po przeniesieniu podziału sekcji do osobnego akapitu porównanie wykazało zgodność wszystkich dziewięciu stron.
6. [FAKT] Próba używała wcześniej zapisanego raportu RCN i fikcyjnych cen ofertowych. Brak nowych wywołań publicznych API w próbie.
7. Zakazane obszary — NIE. Autoryzowane scalenie wyłącznie PR #3. Bez operacji wdrożeniowej.
8. Żadnych sekretów ani wartości zmiennych środowiskowych nie odczytano ani nie zapisano.
9. Do odbioru po osobnej decyzji pozostaje działanie z wdrożonym backendem i docelowym adresem.
10. Scenariusz właściciela podano wyżej.
11. Zatrzymanie po testach. Szacunek **81,75/93, około 88%**, z uwzględnieniem zakończonego wcześniej odbioru eksportów.

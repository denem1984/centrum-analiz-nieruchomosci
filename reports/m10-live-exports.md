# Odbiór lokalny eksportów Word i XLSX

**29 listopada 2026** · [Podgląd lokalny](http://127.0.0.1:8092/#/start)

Po zatwierdzeniu odbioru RCN i Ofert [PR #44](https://github.com/denem1984/centrum-analiz-nieruchomosci/pull/44) scalono jako `f85e030b7c95cf03ee8dc7d1a5b7a451fd988fa2`. Próba używała miejskiego Olsztyna (SIMC 0964465). Właściciel zezwolił na maksymalnie trzy publiczne POST na dwóch trasach eksportu RCN oraz wymagane przez przeglądarkę preflight OPTIONS.

## Wyniki na rzeczywistych danych

[FAKT] RCN zgłosił źródło `r2_parquet` i zwrócił 63 transakcje lokali z 05–18.01.2026. W interfejsie pozostawiono 8 transakcji do eksportu. Oferty zwróciły 283 mieszkania po deduplikacji dla powierzchni 62 m² ±20% i promienia 0 km. Wyszukiwanie ponownie zgłosiło błąd Otodom.

| Eksport | Wynik |
|---|---|
| Word RCN | **Przeszedł.** HTTP 200 (19,3 s). Dokument otworzył się w Microsoft Word i miał 9 stron. Sprawdzono Olsztyn, termin „kondygnacja” i brak dodatku ofertowego. |
| Word RCN z Ofertami | **Przeszedł z uwagą.** HTTP 200 (6,1 s). Dziewięć stron analizy RCN zachowało treść i wygląd poza licznikiem stron. Strona 10 zawierała filtry, 283 oferty, osobne statystyki cen oraz informację o jednym niedostępnym portalu. Mediana stawki ofertowej wyniosła 9 650 zł/m². |
| XLSX RCN | **Przeszedł.** HTTP 200 (0,35 s). Sześć arkuszy, w tym tabela z 8 wybranymi transakcjami. Bajty pliku pobranego w przeglądarce były identyczne z odpowiedzią API. |
| XLSX Ofert | **Przeszedł.** Jeden arkusz z trzema wybranymi ofertami. Cena, powierzchnia i stawka zostały zapisane jako liczby. Zweryfikowano obliczenie stawki oraz zgodność odnośników z wyborem w tabeli. |

Porównanie obu plików Word z odpowiedziami API potwierdziło zgodność wszystkich 23 części pakietu poza modyfikowaną treścią główną. Odczyt obu XLSX powtórzono niezależnie w openpyxl. Microsoft Word wyrenderował oba dokumenty do PDF. Porównanie stron w PDFium wykazało, że różnica na wspólnych stronach jest ograniczona do liczby stron w stopce.

**Problem widoczny na stronie 10.** Dodatek Ofert dziedziczy stopkę „Źródło danych: Rejestr Cen Nieruchomości – geoportal.gov.pl”. Treść dodatku podaje statystyki z portali ofertowych i wymaga odpowiedniej stopki. Odbiór zatrzymano po odnotowaniu wyniku.

## Zgodność wywołań

| Eksport | Stary front | Aplikacja i test URL |
|---|---|---|
| RCN Word | `static/app.js:2555–2559`, POST `/api/export_current.docx`, JSON `{ records, params }`. [Parytet RCN](../docs/parity-rcn.md) | Lokalny Edge przepuszcza wyłącznie tę trasę na skonfigurowanym originie RCN. Rozdział Ofert powstaje po stronie przeglądarki. |
| RCN XLSX | `static/app.js:2513–2517`, POST `/api/export_current.xlsx`, JSON `{ records }`. [Parytet RCN](../docs/parity-rcn.md) | Ten sam origin i trasa. Scenariusz porównuje liczbę wybranych transakcji z liczbą wierszy pliku. |
| Oferty XLSX | Dotychczasowy front tworzył XLSX z wybranych ofert. [Parytet Ofert](../docs/parity-oferty.md) | Oferty z GET `/api/live/combined?location=Olsztyn&teryt=2862011&simc=0964465&area=62&tolerance=20&radius=0&propertyType=mieszkanie`. Arkusz zapisany lokalnie przez przeglądarkę. |

## Próba ręczna właściciela

1. W [podglądzie lokalnym](http://127.0.0.1:8092/#/start) wybierz Olsztyn w powiecie miejskim. W Ofertach wyszukaj mieszkania 62 m² ±20%, promień 0 km.
2. Wybierz trzy pozycje do porównania. Pobierz XLSX i sprawdź kolumny ceny, powierzchni, stawki i linku.
3. W RCN wybierz Lokale i przedział 05–18.01.2026. Wyszukaj dane, pomiń część transakcji i pobierz XLSX oraz standardowy Word. Porównaj próbę z zakładką i sprawdź określenie „kondygnacja”.
4. Zaznacz „Dołącz analizę cen ofertowych” w RCN. Pobierz drugi Word i porównaj liczbę ofert, zakres oraz status portali z zakładką Oferty.

Scenariusz `node scripts/m10-owner-data.mjs --headed --browser "<ścieżka do Edge>" --exports` używa osobnego budżetu i rezerwuje każdy POST przed wysłaniem. Pliki testowe trafiają tylko do ignorowanego `.local-results/`.

## RAPORT dla kierownika

1. **Status — WYKONANE.** Cztery eksporty zweryfikowane. Dodatek Ofert ma błędnie odziedziczoną stopkę.
2. `denem1984/centrum-analiz-nieruchomosci`, `docs/m10-live-exports`, baza `f85e030`. Końcowa rewizja w [porównaniu gałęzi](https://github.com/denem1984/centrum-analiz-nieruchomosci/compare/main...docs/m10-live-exports).
3. Rozszerzono scenariusz odbioru i uaktualniono raport, stan projektu i plan. Statystyki zmian są w porównaniu gałęzi.
4. PR #44 scalony po CI. Cztery eksporty odczytano i porównano z danymi próby. Problem stopki opisano w wynikach.
5. `node --test --test-reporter=dot scripts/*.test.mjs tests/*.test.mjs` — 204/204. Tryb `--exports` — dwa udane publiczne GET, trzy udane POST i cztery pobrania. Microsoft Word, PDFium i openpyxl odczytały pliki. Podgląd i zasoby modułów zwróciły HTTP 200.
6. [FAKT] Próba eksportu RCN dotyczyła lokali w Olsztynie. Word i XLSX korzystały z ośmiu świadomie pozostawionych transakcji. Dodatek Worda obejmował pełne wyszukiwanie z Ofert.
7. Zakazane obszary — NIE. Scalono zatwierdzony PR i wykonano autoryzowane wywołania użytkowe. Bez wdrożenia i operacji administracyjnych.
8. Nie odczytano ani nie zapisano sekretów lub wartości zmiennych środowiskowych.
9. Do rozstrzygnięcia pozostają stopka dodatku Ofert, dostępność Otodom i próba z docelowego adresu.
10. Kroki dla właściciela są w sekcji próby ręcznej.
11. Zatrzymanie po testach. Szacunek **81,5/93, około 88%**.

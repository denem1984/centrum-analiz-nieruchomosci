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

W pierwotnej próbie dodatek na stronie 10 odziedziczył stopkę RCN. [PR #47](https://github.com/denem1984/centrum-analiz-nieruchomosci/pull/47) wprowadził odrębną sekcję i stopkę „Źródło danych: portale ofertowe”. Układ dziewięciu stron RCN i numerację potwierdzono w Microsoft Word. [Raport poprawki](rcn-offers-word-footer.md)

## Powtórny test po poprawce stopki

Scenariusz sprawdza osobną relację stopki i podział sekcji w DOCX. Dla standardowego Worda dopuszcza zmianę treści dokumentu. Dla Worda z Ofertami dopuszcza również potrzebne metadane pakietu i nową stopkę, a sprawdza zachowanie oryginalnych zasobów, stylów i stopek. W Edge zweryfikowano wersję demonstracyjną oraz dodatek utworzony z wcześniej pobranego raportu RCN. Plik kontrolny był identyczny bajtowo z dokumentem sprawdzonym w Microsoft Word przy #47. W tym przebiegu Oferty pochodziły z atrapy. Nie wysłano nowych żądań do publicznych API.

Wyniki diagnozy Otodom z PR #46 zachowano w dwóch raportach archiwalnych. Zatwierdzone wyłączenie źródła zapisano w osobnym PR backendu. [Diagnoza](m10-otodom.md) · [Porównanie wersji i portali](m10-otodom-historia.md) · [PR #3 backendu Ofert](https://github.com/denem1984/Analizator-cen-ofertowych/pull/3)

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
4. Zaznacz „Dołącz analizę cen ofertowych” w RCN. Pobierz drugi Word i porównaj liczbę ofert, zakres oraz status portali z zakładką Oferty. Sprawdź nową stopkę i numerację.

Scenariusz `node scripts/m10-owner-data.mjs --headed --browser "<ścieżka do Edge>" --exports` używa osobnego budżetu i rezerwuje każdy POST przed wysłaniem. Pliki testowe trafiają tylko do ignorowanego `.local-results/`.

## RAPORT dla kierownika

1. **Status — WYKONANE.** Cztery eksporty zweryfikowane. Scenariusz Worda uaktualniony po poprawce stopki. Diagnoza Otodom zachowana.
2. `denem1984/centrum-analiz-nieruchomosci`, `docs/m10-live-exports`, po aktualizacji do `95d658f`. Końcowa rewizja i statystyki w [PR #45](https://github.com/denem1984/centrum-analiz-nieruchomosci/pull/45).
3. Rozszerzono scenariusz odbioru, dodano sprawdzenie stopki, uaktualniono plan i przeniesiono dwa raporty #46.
4. Cztery eksporty odczytano i porównano z danymi próby. Odrębna stopka Ofert i zachowanie struktury RCN potwierdzone po aktualizacji scenariusza.
5. `node --test --test-reporter=dot scripts/*.test.mjs tests/*.test.mjs` — 206/206. Pierwotny tryb `--exports` — dwa udane publiczne GET, trzy udane POST i cztery pobrania. Powtórny lokalny test w Edge wykorzystał zapisany Word RCN i dane demonstracyjne. Microsoft Word, PDFium i openpyxl odczytały pliki z odpowiednich prób.
6. [FAKT] Próba eksportu RCN dotyczyła lokali w Olsztynie. Word i XLSX korzystały z ośmiu świadomie pozostawionych transakcji. Dodatek Worda obejmował pełne wyszukiwanie z Ofert.
7. Zakazane obszary — NIE. Wywołania publiczne dotyczyły wyłącznie wcześniej zatwierdzonej próby. Bez wdrożenia i operacji administracyjnych.
8. Nie odczytano ani nie zapisano sekretów lub wartości zmiennych środowiskowych.
9. Do odbioru pozostają wersja backendu z pięcioma źródłami i próba z docelowego adresu.
10. Kroki dla właściciela są w sekcji próby ręcznej.
11. Zatrzymanie po testach. Szacunek **81,75/93, około 88%**.

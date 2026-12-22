# Stan projektu — Centrum Analiz Nieruchomości

Wersja Centrum pochodzi z [`APP_STAGE`](../app/js/config.js).

## Aktualny stan

- 11 grudnia 2026 ręcznie opublikowano rewizję `647d0e6`. Auto-Deploy jest wyłączony, CSP jest w trybie Report-Only. Odbiór w Edge potwierdził 6 ofert komercyjnych dla Pisza przy 30 km, położenie numeru działki w Rucianem-Nidzie i PDF Olsztyna z 20/20 kafelkami HD. [Aktualny raport dla Claude’a](AUDIT_DEPLOYMENT_2026-12-11.md) · [Render](https://centrum-analiz-nieruchomosci.onrender.com/#/start).

- Właściciel zatwierdził etap F2. W [#99](https://github.com/denem1984/centrum-analiz-nieruchomosci/pull/99) potwierdzono warunkowe zachowanie wysokości 0 m, krok próbkowania w PDF i percentyle Gmin. [Wyniki i ograniczenia](../reports/audyt-f2.md).
- Lokalna próba wymuszenia CSP przeszła przez moduły i próby eksportów. Wykazała ograniczenie dla zapisanych Narzędzi HTML oraz potrzebę dostępu HTTPS do odkrywanych usług WMS. Render pozostaje w trybie Report-Only. [Wyniki i ograniczenia](../reports/csp-naglowki.md) · [Instrukcja ustawień](hosting-headers.md).

- [#91](https://github.com/denem1984/centrum-analiz-nieruchomosci/pull/91) został wdrożony. Testy przy dworcu w Olsztynie potwierdziły przeznaczenie terenu, a przy ratuszu poprawny stan pustej odpowiedzi RU po ponowieniu.
- [#90](https://github.com/denem1984/centrum-analiz-nieruchomosci/pull/90) został wdrożony. Edge potwierdził siedem domyślnie zwiniętych grup warstw i precyzyjny zoom w Analizie działki i Podobnych.
- [#71](https://github.com/denem1984/centrum-analiz-nieruchomosci/pull/71) i [#76](https://github.com/denem1984/centrum-analiz-nieruchomosci/pull/76) są scalone. Test w Edge nad Ukielem potwierdził nachylenie, profil i zapis mapy z legendą. Potwierdzenie pojawiło się na mapie i nie trafiło do PDF.
- [#82](https://github.com/denem1984/centrum-analiz-nieruchomosci/pull/82), [#78](https://github.com/denem1984/centrum-analiz-nieruchomosci/pull/78) i [#80](https://github.com/denem1984/centrum-analiz-nieruchomosci/pull/80) wprowadziły poprawki podkładów RCN, popupów i celów dotykowych.
- [#89](https://github.com/denem1984/centrum-analiz-nieruchomosci/pull/89) został wdrożony. Test w Pile potwierdził podpowiedź dla pustego KIUT oraz jej zniknięcie po przybliżeniu i wyświetleniu sieci.
- [#88](https://github.com/denem1984/centrum-analiz-nieruchomosci/pull/88) został wdrożony. Testy na Renderze potwierdziły przewijanie tabeli RCN i widoczność długich popupów w RCN i Podobnych.
- [#87](https://github.com/denem1984/centrum-analiz-nieruchomosci/pull/87) został wdrożony. PDF z Rendera zachował ortofotomapy Olsztyna z 2004 i 2023 oraz położenie separatora. Lokalny test w Pile potwierdził mapę własności i pełną legendę w PDF.
- [#86](https://github.com/denem1984/centrum-analiz-nieruchomosci/pull/86) poprawił zapis gotowych kafelków MPZP do PDF. [Diagnoza i wyniki](../reports/mpzp-widok-pdf.md).
- [#83](https://github.com/denem1984/centrum-analiz-nieruchomosci/pull/83) i [#84](https://github.com/denem1984/centrum-analiz-nieruchomosci/pull/84) dodały dane lokalu do PDF działki i raport zbiorczy ograniczony do wykonanych analiz.

## Kolejka akceptacji

- Plany ogólne gmin mają datę wejścia w życie, uchwałę i strefę także spoza Rejestru Urbanistycznego. Raport PDF oddziela plany uchwalone od projektów (D91). Strefy 195 gmin, których nie podaje usługa, pochodzą z GML ogłoszonych z uchwałami (D92). Unieważnione części planów 22 gmin są zaznaczone na mapie i opisane w raporcie (D93). Wykaz uchwał ma stan na 22.12.2026 i wymaga odświeżania. [Pomiar i wyniki](../reports/pog-pokrycie.md).
- Plany miejscowe są czytane także ze źródeł miast i platform gminnych, a rysunek i opis trafiają do jednego raportu PDF (D90). [Pomiar i wyniki](../reports/mpzp-pokrycie.md).
- Mapy własności Krakowa, Żor, Tychów, Piekar Śląskich, Sosnowca i powiatu wrocławskiego trafiają z legendą do jednego raportu PDF przez usługę Działki. Karta i raport działki z Białegostoku podają grupę rejestrową z GIS miasta. Formularz obrazów WroSIP usunięto. [Wyniki](../reports/mapy-wlasnosci-miast.md).
- Do lokalnego odbioru jest uzupełnianie grup rejestrowych z GIS Białegostoku. Potwierdzono poprawne kolory w aplikacji oraz mapę z legendą i źródłem w PDF. [Wyniki i podgląd](../reports/mapa-wlasnosci-bialystok.md).
- [PR #113](https://github.com/denem1984/centrum-analiz-nieruchomosci/pull/113) opublikowano jako `51463f5`. Próba w Olsztynie potwierdziła pusty wynik MPZP przy ratuszu oraz odczyt i zapis symbolu 2KDZ przy dworcu. [Wyniki](../reports/mpzp-ratusz-pdf.md).
- [PR #112](https://github.com/denem1984/centrum-analiz-nieruchomosci/pull/112) opublikowano jako `102ab57`. Edge na Renderze potwierdził mapę i wykresy RCN, tylko zaznaczone oferty i pełny załącznik Analizy działki. [Zakres](../reports/raport-zbiorczy-rynek-dzialka.md).
- [PR #111](https://github.com/denem1984/centrum-analiz-nieruchomosci/pull/111) wdrożono jako `b405bbf`. PDF docelowo zachowuje mapę WroSIP i legendę po wybraniu plików. [Zakres](../reports/mapa-wlasnosci-w-pdf.md).
- [PR #110](https://github.com/denem1984/centrum-analiz-nieruchomosci/pull/110) opublikowano jako `f3e78eb`. Komunikaty o ograniczeniach eksportu pozostają w aplikacji. [Zakres](../reports/komunikaty-poza-raportami.md).

- [PR #109](https://github.com/denem1984/centrum-analiz-nieruchomosci/pull/109) opublikowano na Renderze jako `c215e95`. Odbiór potwierdził WroSIP i symbol 12MN w Bielanach Wrocławskich oraz krajową paletę i legendę PDF w Pile. [Opis warstwy](../reports/dzialki-wlasnosc-oznaczenia.md).

- Lokalny odbiór Analizy RCN dla lokali. [Stawki z RCN i rozdzielenie etapów filtrowania](../reports/rcn-stawki-lokali.md).

- Lokalny odbiór: [rysunek MPZP z obrysem w PDF i ręczny rozmiar popupu](../reports/pdf-rysunek-i-rozmiar-popupu.md).

- Kolejność odbioru zmian planowania: [PR #104 z poprawką POG](https://github.com/denem1984/centrum-analiz-nieruchomosci/pull/104), następnie [oznaczenia MPZP i podgląd rysunku](../reports/mpzp-oznaczenia-popup.md).

- Hurtowy import działek do mapy i PDF z [PR #105](https://github.com/denem1984/centrum-analiz-nieruchomosci/pull/105) działa na Renderze w rewizji `5282c02`. [Wyniki i instrukcja odbioru](../reports/dzialki-import-listy.md).

- Do odbioru jest rozdzielenie trzech statusów POG i zapasowe strefy z opublikowanego GML. [Odbiór lokalny i źródła](../reports/pog-statusy.md).

- Oferty scalono w kolejności [#5 backendu](https://github.com/denem1984/Analizator-cen-ofertowych/pull/5) jako `7993b63`, [#100 Centrum](https://github.com/denem1984/centrum-analiz-nieruchomosci/pull/100) jako `0fd7585`.
- Poprawkę położenia działek z [PR #101](https://github.com/denem1984/centrum-analiz-nieruchomosci/pull/101) scalono jako `ca88665`.
- Właściciel odebrał produkcyjny zapis wczytanych zdjęć HD do PDF. [PR #102](https://github.com/denem1984/centrum-analiz-nieruchomosci/pull/102). [Wyniki i sposób sprawdzenia](../reports/ortofoto-hd-w-pdf.md).

- [Naprawy po audycie f5f7bcc](AUDIT_FIX_ROUND3.md) zawierają wyniki odbioru lokalnego. [Kontrakt zakresu ceny RCN](api-rcn-fields.md) opisuje pola potrzebne przy odbiorze rzeczywistych aktów. PR #77 zamknięto bez scalania.
- [#97](https://github.com/denem1984/centrum-analiz-nieruchomosci/pull/97) — pełny lokalny test RCN w Edge zaliczony na gałęzi i w zestawieniu z #95 oraz #98 w obu trybach CSP. [Wynik i odtworzenie](../reports/csp-naglowki.md).

- [#92](https://github.com/denem1984/centrum-analiz-nieruchomosci/pull/92) scalono i ręcznie opublikowano. Odbiór w Edge przy 100% potwierdził otwieranie, przewijanie, zamykanie i zwrot fokusu w trzech modułach. Właściciel zrezygnował z dalszych prób przy powiększeniu 200% i 400%.
- [#95](https://github.com/denem1984/centrum-analiz-nieruchomosci/pull/95) wprowadza klasy stawek i progi liczebności RCN. [Wyniki i podgląd](../reports/rcn-klasy-stawek.md).
- [#98](https://github.com/denem1984/centrum-analiz-nieruchomosci/pull/98) sprawdza Word i XLSX po #95. [Wyniki i ocena stron](../reports/rcn-fikstury-eksportow.md).
- Właściciel zatwierdził liczniki Ofert. [Wyniki Edge i próba ręczna](../reports/oferty-liczniki.md).

- Przygotowano [pakiet dla niezależnego audytora](AUDIT_PACKAGE.md). Dowody i ograniczenia są opisane oddzielnie. Prace dokumentacyjne nie zmieniają aplikacji.

[Historia etapów](HISTORY.md) · [Przewodnik odbioru](REVIEW_GUIDE.md) · [Decyzje](../DECISIONS.md) · [Uruchomienie lokalne](../scripts/README-run.md)

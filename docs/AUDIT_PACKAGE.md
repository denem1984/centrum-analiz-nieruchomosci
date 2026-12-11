# Pakiet do niezależnego audytu Centrum Analiz Nieruchomości

[Raport uzupełniający dla kodu 647d0e6 i odbioru na Renderze z 11 grudnia](AUDIT_DEPLOYMENT_2026-12-11.md).

Stan pomiaru 5 grudnia 2026. Punktem odniesienia jest poprzedni audyt `988bcdb` (PR #70). Kod oceniany w tym pakiecie to `f5f7bcce82f4941810054d72309e58ee5c35f725`. [Poprzedni przewodnik odbioru](REVIEW_GUIDE.md).

## 1. Stan i historia

| Pytanie | Odpowiedź i dowód |
|---|---|
| Jaki kod jest na main i na produkcji? | [FAKT] Przy pomiarze oba stany wskazywały `f5f7bcc` (merge #92). W poprzednim etapie ręczne wdrożenie tej rewizji otrzymało status live. Obecnie siedem pobranych zasobów publicznych ma SHA-256 zgodny z plikami Git, w tym dokument, konfiguracja, kod popupów, frontend RCN, CSS, Leaflet i podział słownika. `10-adres-docelowy/01-fingerprint-i-naglowki.json`. |
| Wersja w stopce | [FAKT] `APP_STAGE=2026.12.04` w `app/js/config.js`. Jest datą wydania. Konkretne wydanie definiuje SHA z powiązanego wdrożenia i kontrola zasobów. |
| Co zostaje niewdrożone? | [FAKT] W dniu pobrania zero commitów aplikacji pomiędzy sprawdzonym main a wdrożeniem. Niniejszy PR zawiera trzy dokumenty. [#77](https://github.com/denem1984/centrum-analiz-nieruchomosci/pull/77) (head `e31e72d`) jest jedynym zastanym otwartym PR. Czeka na akt wieloskładnikowy. |
| Konfiguracja wdrożenia | [FAKT] Auto-Deploy był wyłączony podczas odbioru #92. W tym zadaniu jego wartości ponownie nie odczytywano. Produkcyjny dokument zwrócił CSP Report-Only bez nagłówka egzekwującego politykę. |

Kolejność poniżej pochodzi z pierwszych rodziców Git. Wszystkie wymienione zmiany wchodzą w skład wdrożonego `f5f7bcc`. #85 dotyczy dokumentacji. Szczegółowa lista wszystkich zmienionych plików i testów znajduje się w `01-stan-i-zmiany/01-zmiany.tsv`.

| PR · merge | Zmiana | Kod lub test do przejrzenia | Dowód w repo |
|---|---|---|---|
| #72 · ce8f408 | Źródła gminne MPZP | `mpzp-municipal.js`, `mpzp-tiles.js`, test źródeł MPZP | [MPZP](../reports/mpzp-zrodla-gminne.md) |
| #73 · 745e038 | Popup zaznaczonej działki | `planning-popup.js`, scenariusz MPZP | [Popup](../reports/popup-mpzp-zaznaczonej-dzialki.md) |
| #74 · d5327f4 | RCN całe miasto, działka pod adresem, popup w PDF | `frontend.js`, `report-capture.js`, testy raportu | [Marki](../reports/uwagi-pdf-dzialki-rcn.md) |
| #75 · e074585 | Oczekiwanie na warstwy przed PDF | `report-capture.js`, testy PDF | [Oczekiwanie](../reports/pdf-czekaj-na-warstwy.md) |
| #83 · c365dd2 | Opcjonalne dane lokalu z numerem poza geokodowaniem | Start, eksport działki, scenariusz PDF | [Dane lokalu](../reports/pdf-dane-lokalu.md) |
| #84 · 2a79a4e | Tabele, wykresy i pomijanie nieużytych modułów | `raport`, `combined-report-smoke.mjs` | [Raport](../reports/raport-laczny-czytelnosc.md) |
| #82 · 20f33b9 | Cieniowanie i wysokości w RCN | Podkłady i CSS kafelków RCN | [Podkłady RCN](../reports/audit-rcn-podklady-terenu.md) |
| #78 · e7db339 | Wymiary i przewijanie popupów | `map-popup.js`, `popup-stress-smoke.mjs` | [Popupy](../reports/audit-popupy.md) |
| #80 · 4a7cc6a | Cele dotykowe | CSS nawigacji i Startu, pomiar 390 px | [Cele dotykowe](../reports/audit-cele-dotykowe.md) |
| #71 · dc3dcdb | Informacja o dodaniu do raportu | Analiza działki, tworzenie obrazu PDF | [Potwierdzenie](../reports/dzialki-potwierdzenie-raportu.md) |
| #76 · eb3c2e4 | Nachylenie i profil terenu | `terrain-*.js`, `terrain-browser-smoke.mjs` | [Ukiel](../reports/nachylenie-profil-terenu.md) |
| #85 · aa409d5 | Odbiór adresu docelowego | Procedura przeglądu | [Odbiór](../reports/target-origin-acceptance.md) |
| #79 · 5535971 | CSP Report-Only i wstawianie HTML | `audit-html-safety.test.mjs`, eksport zbiorczy | [Nagłówki](hosting-headers.md) · [HTML](html-sink-review.md) |
| #81 · 892ef9f | Stan wersji i wydzielona historia | `config.js`, test spójności etykiety | [Historia](HISTORY.md) |
| #86 · fd7b47e | Widoczne kafelki MPZP w PDF | `report-capture.js`, test pobranego rastra | [MPZP w PDF](../reports/mpzp-widok-pdf.md) |
| #87 · 625926e | PDF z separatorem i legenda własności | Eksport mapy porównawczej i legenda PDF | [Ortofotomapa i Piła](../reports/audyt-mapy-pdf.md) |
| #88 · 44a555a | Tabela RCN oraz popupy nad kontrolkami | RCN, Podobne, wspólne popupy | [Przewijanie](../reports/audit-popupy-rcn-podobne.md) |
| #89 · 86d509a | Podpowiedź przy pustym KIUT | Obserwacja kafli w Analizie działki | [KIUT](../reports/kiut-podpowiedz.md) |
| #90 · d8fa072 | Zwijanie grup, kontrola Shift + rolka | Panel warstw i precyzyjny zoom | [Grupy](../reports/zwiniete-warstwy.md) |
| #91 · e472575 | Rozróżnienie pustej odpowiedzi MPZP od awarii | `planning-popup.js`, gminny WMS i RU | [Olsztyn](../reports/mpzp-popup-olsztyn.md) |
| #92 · f5f7bcc | Popupy dostępne klawiaturą | `map-popup.js`, `keyboard-popup-smoke.mjs` | [Klawiatura](../reports/klawiatura-popupow.md) |

## 2. Macierz weryfikacji

[FAKT] oznacza odczyt kodu, wynik testu, pomiar lub obejrzany artefakt z podanym zakresem. [HIP] oznacza interpretację do sprawdzenia. [NIEZWERYFIKOWANE] wskazuje brak rozstrzygającego dowodu. Powtórzenie zachowanej odpowiedzi z żywej usługi jest oznaczone jako odtworzenie.

| Obszar | Dowód w ZIP i źródło pewności | Status i granica wniosku |
|---|---|---|
| Zestaw Node i skany | `02-testy`, logi pięciu przebiegów, mapa przypadków do plików, oba skany | [FAKT] po 250/250, 3,58–3,92 s, oba skany kod 0. Pięć przebiegów nie wykazało niestabilności. Testy z atrapami pokrywają m.in. start DOM, kontekst, planowanie, raporty i obliczenia. |
| Start i wspólny kontekst | `03-start-i-kontekst`, bieżące fikstury Edge, `tests/*context*.test.mjs`, archiwalne próby | [FAKT] wybór całej miejscowości, filtr ulicy, działka po ID, adres w fiksturze, zachowanie próby RCN w przejściu przez Oferty. Kontekst błędny, za długi i obce dane kontrolują testy. Osobna próba cofania i szybkiej zmiany z odświeżeniem na bieżącym Renderze nie jest udokumentowana. |
| Imienniki i czyszczenie stanu | `03-start-i-kontekst`, archiwalny odbiór i testy ścieżki kontekstu | [FAKT] wybór po TERYT oraz SIMC pozwala odróżnić imienniki, a zmiana kontekstu odcina stary wynik w scenariuszu testowym. Brakuje powtórzenia wielu par na obecnym buildzie produkcji. |
| Klimada i świadectwo | `04-weryfikacja`, dwa bieżące odczyty publiczne, archiwalny żywy Olsztyn, Szczawa i Grabówka, fikcyjny wpis do PDF | [FAKT] osobna powódź i podtopienia dla RCP 8.5, 2041–2050. Olsztyn w utrwalonej próbie 1/5 i 2/5, oba wyniki puste dla Szczawy i Grabówki. W PDF są same dane lub informacja o braku. MRiT pozostaje odnośnikiem, wskaźniki i numer lokalu są wprowadzane ręcznie. |
| P1-1, stawki RCN | `05-rcn`, odtworzenie 2 904 rekordów z trzech zapytań w Olsztynie, testy `records.js` | [FAKT] na #77 782 lokale bez potwierdzonej ceny i dwa konflikty duplikatów. Grunt zabudowany ma 0/237 stawek na #77, a 3/237 na main. [NIEZWERYFIKOWANE] pełny skład rzeczywistego aktu, zgodność jednego niezmiennego zbioru UI–mapa–wszystkie pliki. |
| Zakres wartości ±20% | `05-rcn/02-szacowany-zakres.json`; porównanie obu rewizji | [FAKT] bez zmian od `988bcdb`, średnia ×0,8–×1,2 wraz z opisami. Właściciel wyłączył z zakresu korekty. |
| RCN, mapa i tabela | `05-rcn`, `08-warstwy-i-popupy`, testy widoku i odbiór #88/#92 | [FAKT] w sprawdzonych widokach długa tabela przewijała się bez zmiany mapy. Limit 1 500 markerów ogranicza prezentację punktów, nie liczebność tabeli i statystyk. Dane odtworzone w tym pakiecie pozbawiono współrzędnych. |
| Oferty | `06-oferty/01-wyniki-live.json`, cztery bieżące wyszukania klienta z domeny Centrum w Olsztynie, logika i fikstury | [FAKT] 5 źródeł zwróciło status pobrania dla każdego typu, końcowe wyniki mieszczą się w podanych zakresach powierzchni. [FAKT] pole „Przyjęte” per portal dla domów i działek nie składa się na sumę po deduplikacji. Pusty wynik, awaria, wynik częściowy są reprezentowane w kodzie i fiksturach. [Ryzyko D12](../DECISIONS.md). |
| Podkłady i ortofoto | `07-mapy-podklady`, wcześniejszy pomiar, `09-raporty`, `02-testy` | [FAKT] wcześniejsza macierz potwierdziła 34 z 36 kombinacji w testowanej lokalizacji. Dwie pozostałe, cieniowanie i wysokości RCN, mają osobny odbiór #82. Ortofoto 2004/2023 sprawdzano w Olsztynie, Warszawie i Kutnie. PDF produkcyjny Olsztyna zawiera obie strony separatora. [NIEZWERYFIKOWANE] 100% po ≤20 s dla pełnej macierzy na bieżącym wdrożeniu. |
| Działki i grupy warstw | `08-warstwy-i-popupy`, #90, #89, archiwalne kombinacje | [FAKT] siedem grup domyślnie zwiniętych. W Pile 12/12 pobranych kafelków KIUT bez linii na zoom 18 i 16/16 po zbliżeniu z liniami na 19. Trzy czarne symbole w legendzie wyglądają tak samo. Pomiary całej listy warstw, wszystkich progów i awarii są częściowe. |
| Własność w Pile | `09-raporty/pliki/wlasnosc-pila.pdf`, #87 | [FAKT] widoczne wielokąty oraz pełna legenda 16 grup i pozycja nieustalona na jednej stronie. Nie dowodzi dostępności danych dla innych widoków, w których usługa zwraca 0 obiektów. |
| MPZP Olsztyn | `08-warstwy-i-popupy`, ponowna próba Render dla dwóch punktów | [FAKT] ratusz: brak informacji w odpowiedziach identyfikacji, raster widoczny wokół kliknięcia. Dworzec: strefa `3U`, uchwała `XLVI/757/13`, link i daty. Próba dopuściła określone publiczne trasy i nie spełnia warunku nieograniczonej sieci. W poprzednim pomiarze ręczne ponowienie RU przy ratuszu zwróciło HTTP 200 bez obiektu. |
| Nachylenie, profil i potwierdzenie | `09-raporty/pliki/ukiel-nachylenie.pdf`, wcześniejszy odbiór #71 i #76 | [FAKT] kolorowa legenda nachylenia, widok przy brzegu i zachowana warstwa w PDF. Profil, dowiązanie wykresu do mapy i pominięcie komunikatu potwierdzenia pochodzą z wcześniejszego odbioru i jednostkowych prób. Sam zrzut PDF nie pokazuje działania interakcji. |
| Popupy | `08-warstwy-i-popupy`, raporty #78/#88/#92, stres w Node i Edge | [FAKT] na produkcyjnym froncie #92 z fiksturą trzy moduły przy 100% obsłużyły Enter, Page Down, End, Escape i powrót fokusu. Stres lokalny przy zwykłym powiększeniu 72/72 w sześciu układach, z działającą zmianą rozmiaru. Próba objęła 320×568, 390×844 i niewielką mapę 320×140. Pomiar powłoki 390×844 jest niezależny. Właściciel zrezygnował z powtórzeń przy 200%/400%. [NIEZWERYFIKOWANE] długie popupy na fizycznym telefonie w różnych stanach danych na żywo. |
| Podobne, Gminy, Narzędzia | `06-oferty/archiwum-wyniki.md`, `03-start-i-kontekst`, `09-raporty`, testy właściwych modułów | [FAKT] adres/działka, odległości po powierzchni kuli, „Pokaż wszystkie” i OSM mają testy. Suchy BDL z zapisanych odpowiedzi odtworzył 2 479 wierszy. Drugi etap przeglądarkowej próby Gmin nie spełnił złożonej asercji UI, mimo załadowanej migawki. W kodzie filtry wymagają wyboru gminy przy kontekście wspólnym. [HIP] Złożona asercja może zakładać inny stan początkowy. Świeży lokalny test potwierdził katalog pięciu narzędzi, akceptację i odrzucanie adresów, nazwę i link bez pola pliku oraz osobne okno dla fikcyjnego starszego HTML. Przebieg całej piątki na żywo pozostaje otwarty. |
| Raporty | `09-raporty`, 43 strony PNG z ocenami, źródła plików, tekst PDF, kontrole DOCX/XLSX | [FAKT] świeży kontrakt Worda dla 0/5/2 Ofert i dodatek tabelaryczno-wykresowy w fiksturze. Raport rzeczywisty z wcześniejszej próby ma osobny dowód struktury. XLSX RCN z rzeczywistego zbioru sprawdzono lokalnie bez udostępniania wierszy. XLSX Ofert i PDF są w ZIP. Word z fikstury nie dowodzi pełnej mapy cen i układu realnej części transakcyjnej. |
| Raport zbiorczy | `09-raporty`, bieżące próby lokalne | [FAKT] PDF z samą weryfikacją zawiera tylko tę sekcję. Plik wielomodułowy ma osobno stawki RCN (12) i Ofert (5), mediany 7 325,50 i 7 900, wykres Ofert sumuje się do 5. Zapis długiej treści i 24 stron to archiwalna fikstura. Pełny przebieg z danymi produkcyjnymi ma wcześniejsze dowody, bieżącej powtórki wszystkich eksportów brak. |
| CSP, XSS, publiczne zasoby | `10-adres-docelowy`, `11-bezpieczenstwo`, aktualne odczyty i fikstura | [FAKT] Report-Only, zero zdarzeń naruszenia podczas odwiedzin ośmiu tras i osobno lokalnej ścieżki raportu. To częściowy wynik. Tooltip z rzeczywistym najechaniem, każde zewnętrzne Narzędzie i przekrojowa próba eksportów wymagają oddzielnej kontroli. |
| Wydajność i dostępność | `12-wydajnosc-dostepnosc`, bieżący Edge i pomiary poprzednich odbiorów | [FAKT] zimny Start 4,70–5,90 s w badanych warunkach, 95 żądań. Po rozgrzaniu i GC 970 węzłów i 109 nasłuchów przed i po 20 przejściach Start–Raport. Wzrost sterty wymaga profilu retencji do wskazania przyczyny. Powtórzony pomiar 16 elementów Startu i nawigacji potwierdził minimum 44 px. Próbka kolorów CSS daje 13,52:1 dla głównego tekstu, 6,57:1 dla tekstu pomocniczego na bieli i 5,39:1 dla fokusu na bieli. Ocena wszystkich stanów komponentów pozostaje otwarta. |

### Stawki RCN w odtworzonej próbie

| Próba | Odpowiedź | Main — stawki / bez stawki | PR #77 — stawki / bez stawki | Średnia i mediana main → PR #77 (zł/m²) |
|---|---:|---|---|---|
| Lokale | 2 570 | 2 570 / 0 | 1 786 / 784: `unconfirmed_unit_price` 782, `conflict` 2 | 8 923,81 / 8 885,40 → 8 887,71 / 8 882,21 |
| Grunt niezabudowany | 97 | 34 / 63: `unsafe_land_price` 63 | 34 / 63: ten sam powód | 425,58 / 355,60 → 425,58 / 355,60 |
| Grunt zabudowany | 237 | 3 / 234: `incomplete_building_area` 227, `parcel_area_incomplete` 5, `no_buildings` 2 | 0 / 237: `unconfirmed_act_scope` 232, `parcel_area_incomplete` 5 | 2 392,22 / 2 582,16 → brak stawek |

Liczebności dotyczą przygotowania stawek przed filtrami UI. Klucze w tabeli normalizują powody audytowe z pola `analysis_note`. Okres transakcji to 1 stycznia 2025 – 31 marca 2026, odczyt źródłowy pochodzi z 3 grudnia 2026. Tego zbioru nie należy uogólniać na całą Polskę ani na zgodność wszystkich eksportów.

## 3. Kod, obliczenia i reprodukcja

| Moduł | Obliczenie i weryfikacja | Parytet i ryzyko |
|---|---|---|
| RCN | Zgodność zakresów ceny i powierzchni, deduplikacja, stawka, średnia i mediana. Punkt wejścia `records.js`, agregaty `frontend.js`, testy z `rcn` w nazwie. | Zachowana forma Word i stare endpointy aplikacji. Nie rozstrzygnięto matematycznej poprawności złożonych aktów przy niepełnych polach. [Parytet](parity-rcn.md). |
| Oferty | Powierzchnia określana przedziałem lub wartością ± tolerancja. Mediana stawek dodatnich, średnia i rozkład dołączonej próby w dodatku Word. Podział słupków ma jedno przypisanie na ofertę. | Globalna deduplikacja i wyniki źródłowe to dwa poziomy liczenia. [Parytet](parity-oferty.md). |
| Podobne | Odległość od analizowanej lokalizacji po łuku kuli, w metrach, niezależna od podkładu. Sortowanie, widoczność i precyzyjny zoom są osobnymi operacjami. | Parę znanych punktów weryfikują testy przeliczenia. [Parytet](parity-podobne.md). |
| Gminy | Siedem wskaźników z BDL, dla każdego wskaźnika podobieństwo to max(0; 100 − 2 × bezwzględna różnica rang percentylowych), a wynik to średnia ważona profilem. `model.js`, testy rankingu i braków. | Porównanie BDL 2025 i sześć zmian kodu TERC. Na sucho 2 479 gmin, zero wykluczeń, wszystkie wiersze identyczne z migawką na main. [Parytet](parity-gminy.md). |
| Działki i teren | Nachylenie w % jako zmiana wysokości na jednostkę odległości poziomej ×100. Profil próbkowany wzdłuż linii, odległość narastająca. `terrain-slope.js`, `terrain-data.js` i testy terenu. | Widoczne klasy 0–<2, 2–<5, 5–<10, 10–<20, 20–<35 i ≥35%. Wynik zależy od rastra NMT i dostępności próbek. [Parytet](parity-dzialki.md). |
| Raport | Zestawienie i histogram korzystają z podsumowań modułów, sekcje zależą od bieżącego kontekstu, Klimada i świadectwo są oddzielnie. | PDF nie jest scaleniem pełnego pliku Word ani wszystkich zapisanych widoków Analizy działki. |

Słowniki lokalizacji pobierane są po regionie z podzielonych plików `app/data/location`. BDL 2025 mapuje TERC z 1 stycznia 2026. Rok ortofotomapy oznacza datę opracowania zdjęć, a dostępność zależy od indeksu i zasięgu usługi. Badano lata 2004, 2023 i przypadki w okresie 2012–2025. Pełnej aktualności słowników i indeksu ortofoto ani kompletnego parytetu wszystkich modułów nie ustalono.

W katalogu repo z Node 26.12.1 użyto poniższych poleceń. Recenzent bez sieci może sprawdzić cały zestaw Node, skany, załadowanie budowanych zasobów i artefakty w ZIP.

```powershell
git log --first-parent --reverse --oneline 988bcdb..f5f7bcc
node --test --test-concurrency=2 --test-reporter=spec scripts/*.test.mjs tests/*.test.mjs
node scripts/check-no-secrets.mjs
node scripts/check-no-secrets.mjs --history
node scripts/serve.mjs --port 8080
```

Powtórzenia z Edge po stronie osoby z przeglądarką. Przełączniki sieciowe wymagają bieżącej zgody i licznika zadania.

| Sprawdzenie | Odtworzenie |
|---|---|
| Start, weryfikacja i cele dotykowe | `node scripts/start-browser-smoke.mjs --headed --browser "<Edge>" --street-search`. Oddzielne warianty `--verification-live`, `--touch-targets`. |
| RCN, Oferty i Word | `node scripts/rcn-browser-smoke.mjs --headed --browser "<Edge>" --task <id>`. Odrębnie `oferty-browser-smoke.mjs` i `rcn-offers-report-smoke.mjs`, zgodnie z [instrukcją](REVIEW_GUIDE.md). |
| Mapy i popupy | `node scripts/popup-stress-smoke.mjs "<Edge>"`, `keyboard-popup-smoke.mjs`, `archive-comparison-smoke.mjs`, `terrain-browser-smoke.mjs` według podlinkowanych raportów. W MPZP przy ratuszu i dworcu sprawdź niezależnie rysunek i identyfikację. |
| Raport zbiorczy i CSP | `node scripts/combined-report-smoke.mjs --headed --browser "<Edge>" --task <id> --csp-report-only`. `?start=demo` jest trybem lokalnym. Zastosowanie go na Renderze nie odtwarza lokalnej fikstury. |
| BDL | `python scripts/refresh-gminy-data.py --year 2025 --m3b "<słowniki>" --cache "<cache BDL>" --cache-only --output "<lokalny plik wynikowy>"`. Porównaj wiersze z `app/data/gminy/bdl.json`, z pominięciem daty zebrania. |
| Pliki | PDF `pdftoppm -r 120 -png plik.pdf strona`, ekstrakcja pypdf. DOCX otwarto tylko do odczytu w Wordzie i wyeksportowano do PDF. XLSX zbadano przez openpyxl. |
| Produkcja i wydajność | Porównaj SHA-256 pobranych siedmiu zasobów z `git show` oraz nagłówki. W Edge z oknem (390×844, CPU 4×, 150 ms, 1,6/0,75 Mb/s) wymuś zimny i ciepły start. W odrębnym pomiarze odśmieć pamięć po rozgrzaniu i po 20 przejściach Start–Raport. |

### Przepływy do usług i higiena

| Usługa | Dane przekazywane w zwykłym użyciu | Co sprawdzić |
|---|---|---|
| OpenStreetMap, Esri, GUGiK i e-mapa | Współrzędne kafelków i zoom. WMS również zasięg, CRS i warstwy. | Atrybucję, warunki użycia i limity. [Polityka OSM](https://operations.osmfoundation.org/policies/tiles/). |
| Nominatim i geokodowanie | Punkt do geokodowania odwrotnego, w usługach adresowych nazwa miejsca i ulica. Identyfikator działki jedynie w narzędziu, które go potrzebuje. | [Polityka Nominatim](https://operations.osmfoundation.org/policies/nominatim/). |
| Google Street View | Otwarcie odnośnika z punktem po działaniu użytkownika. | Warunki dla odnośników i działania po przejściu do zewnętrznej strony. |
| GUGiK, WMS gmin, RU, GUNB i ISOK | Parametry położenia, warstwy i identyfikacji publicznej działki lub obiektu. | Pokrycie i odpowiedzialność dostawców. Usługi są niezależne pod względem kafelków, identyfikacji i dokumentów. [Warstwy](dzialki-thematic.md). |
| Klimada, MRiT, BDL | Pobranie tabel Klimady i wybór gminy w aplikacji. Odnośnik do zewnętrznego wykazu MRiT, wpis lokalny. BDL jako migawka. | Aktualność zbiorów i warunki udostępniania. [GUS BDL API](https://api.stat.gov.pl/Home/BdlApi). |
| Oferty i RCN | Do dozwolonych usług trafia zakres analizy i filtry. Eksport RCN korzysta z osobnego kontraktu istniejącej usługi. | Parytet, limity, zakres danych, warunki pięciu portali (D12). Szczegóły zapytań backendu pozostają poza pakietem publicznym. |

Mapa 32 trafień HTML w ZIP i [klasyfikacja](html-sink-review.md) rozróżniają stałe szablony, tekst DOM, escapowane fragmenty Leaflet oraz ramkę starszych narzędzi. Test `audit-html-safety.test.mjs` i scenariusz Edge sprawdzają, czy fikcyjna treść zostaje tekstem. Audyt bezpieczeństwa vendora wymaga oddzielnej analizy. Inwentarz SHA-256 obejmuje Leaflet 1.9.4 (BSD-2-Clause), jsPDF 4.2.1 (MIT), Chart.js 4.5.1 (MIT), proj4js 2.9.0 (MIT), SheetJS 0.20.3 (Apache-2.0) oraz Noto Sans (OFL). Poprawkę udokumentowano dla jsPDF 4.2.1. Dla SheetJS sprawdza się zakresy wersji w niezależnych wpisach. [jsPDF](https://github.com/parallax/jsPDF/security/advisories/GHSA-wfv2-pwc8-crg5) · [SheetJS 1](https://github.com/advisories/GHSA-4r6h-8v6p-xvw6) · [SheetJS 2](https://github.com/advisories/GHSA-5pgg-2g8v-p4x9).

Publiczny dokument ma HTTPS, HSTS, nosniff i CSP Report-Only. W próbce nie zaobserwowano nagłówka odpowiedzi Referrer-Policy, Permissions-Policy ani X-Frame-Options w próbce. Nagłówki Content-Type, Cache-Control, ETag, kodowanie i rozmiary są w `10-adres-docelowy`. Nie wyznaczono ponownie zimnego startu każdego backendu ani kompletnej macierzy CORS/ORB.

Sprawdzono próbkę parytetu RCN, Ofert, Podobnych, Gmin i Analizy działki. Ładowane na żądanie 34 pliki `app/data` sumują się do 15 168 988 B. Przeglądarkowa próba przy pierwszej wizycie pobrała ok. 345 kB, przy odświeżeniu ok. 29 kB. W aktualnym dokumencie poprawiono stan wdrożenia i kolejkę. Historia pozostaje oddzielnym dokumentem. [NIEZWERYFIKOWANE] pełny inwentarz martwego kodu, pomiar kontrastu dla każdej kombinacji, tryby awarii całej macierzy map oraz przyczyna wzrostu sterty.

## 4. Niepewności i decyzje

| Priorytet | Temat i wpływ | Rozstrzygnięcie lub dowód potrzebny do decyzji |
|---|---|---|
| P1 | #77 i cena aktu wieloskładnikowego. Sztywne wykluczenia mogą usunąć użyteczne dane, zwłaszcza dla gruntów zabudowanych. | A. Potwierdzony skład aktu z cenami i udziałami, wariant rekomendowany. B. Sama cena aktu bez stawki do czasu potwierdzenia. C. Jawna opcja pokazania niepotwierdzonych wartości poza statystykami, po oddzielnej decyzji. Jedno porównanie UI i plików na potwierdzonym akcie. |
| P2 | Suma „Przyjęte” na portalach dla domów i działek różni się od wyniku końcowego. | Sprawdzić semantykę pola przy deduplikacji i wprowadzić jednoznaczną etykietę lub pokazywać liczbę nieznaną. Uzupełnić test częściowej odpowiedzi. |
| P2 | CSP Report-Only jedynie raportuje. Żywa próba nie pokryła wszystkich okien, eksportów i tooltipów. | Zachować ustawienie właściciela. Zebrać odnotowane naruszenia z całej ścieżki i ponownie zweryfikować politykę przed ewentualną decyzją. |
| P2 | Dostępność MPZP, KIUT i ortofoto zależy od źródła, skali i punktu. Trzy czarne pozycje legendy KIUT są wizualnie nierozróżnialne. | Użyć przykładu z potwierdzoną identyfikacją, wykonać próbę kilku lokalizacji bez zawężania tras. Sprawdzić wzorce linii KIUT z oficjalnym źródłem i rozdzielić symbole. |
| P2 | Niepełne pokrycie pełnych realnych eksportów oraz stanów awarii. | Zestawić raz zachowany zbiór, eksporty w trzech wariantach i kontrolowane błędy. Porównać liczebności, mediany i histogramy. |
| P3 | Złożona asercja Edge w Gminach, zmiana rozmiarów i klawiatura na telefonie, kontrast i retencja. | Rozbić asercję na osobne warunki. Profil sterty i fizyczne urządzenie dają odrębne dowody. |
| P3 | D11, D12, licencje i zimny start. | Własne wyniki pozostają w bieżącym kontekście karty, linki Narzędzi w profilu i originie. Trwały zapis analiz wymaga decyzji D11. Przed szerszym dostępem do Ofert sprawdzić D12. Pomiary rozruchu wykonać osobno bez wybudzania po drodze. |

Nie ujawniono usterki klasy P0 w wykonanych próbach. Obowiązujące decyzje produktowe to aplikacja bez logowania, raporty bez modeli AI, brak rodziny działek identyfikowanej wyłącznie numerem, warstwy tematyczne wyłącznie w Analizie działki i Klimada bez oceny spełnienia warunku. [Decyzje projektu](../DECISIONS.md).

Do audytora trafia ZIP w neutralnej formie oraz repo z opisanym SHA. Dane właściciela, transakcje z identyfikatorami, przegląd backendu i profile przeglądarki znajdują się poza ZIP.

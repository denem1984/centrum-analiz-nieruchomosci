# Stan projektu — Centrum Analiz Nieruchomości

Aktualizacja: 2026-12-03. Bieżący stan i kolejka akceptacji. Starsze raporty dokumentują poprzednie etapy.

## Kolejka akceptacji

[PR #71](https://github.com/denem1984/centrum-analiz-nieruchomosci/pull/71) pokazuje na środku mapy postęp i wynik dodania działki lub widoku mapy do PDF. [Test i odbiór](../reports/dzialki-potwierdzenie-raportu.md).

[PR #83](https://github.com/denem1984/centrum-analiz-nieruchomosci/pull/83) dodaje w Starcie opcjonalny numer lokalu i pozwala dołączyć dane weryfikacji do PDF Analizy działki. [Podgląd i testy](../reports/pdf-dane-lokalu.md).

Gałąź `feat/raport-laczny-czytelnosc` jest oparta na #83 i dodaje tabele, wykresy i sekcje tylko dla wykonanych analiz. Najpierw należy odebrać #83. [Podgląd i testy raportu zbiorczego](../reports/raport-laczny-czytelnosc.md).

Gałąź `fix/ladowanie-porownania-ortofotomap` ogranicza żądania porównania do widocznych kafelków. Przerywa zawieszone odczyty i ponawia brakujące kafelki. [Pomiary i odbiór](../reports/ladowanie-porownania-ortofotomap.md).

[PR #69](https://github.com/denem1984/centrum-analiz-nieruchomosci/pull/69) z wyborem dwóch lat i separatorem scalono oraz opublikowano na Renderze jako `541d6ad`. [Scenariusz odbioru porównania](../reports/porownanie-ortofotomap.md).

[PR #67](https://github.com/denem1984/centrum-analiz-nieruchomosci/pull/67) z poprawką archiwum oraz [PR #68](https://github.com/denem1984/centrum-analiz-nieruchomosci/pull/68) z podkładami terenu i nazwami modułów scalono i ręcznie opublikowano na Renderze jako `e93ac25`. Auto-Deploy jest wyłączony. [Wyniki podkładów i nazw](../reports/podklady-terenu-nazwy.md).

Obsługa rysunku MPZP z KIMPZP i WMS gmin jest na Renderze po scaleniu [PR #72](https://github.com/denem1984/centrum-analiz-nieruchomosci/pull/72). [PR #73](https://github.com/denem1984/centrum-analiz-nieruchomosci/pull/73) dodał MPZP do popupu zaznaczonej działki i jest opublikowany jako `745e038`.

Działka pod adresem, poprawki widoków w PDF, ortofotomapa WMTS i zakres całej miejscowości w RCN są opublikowane po [PR #74](https://github.com/denem1984/centrum-analiz-nieruchomosci/pull/74) jako `d5327f4`. Do odbioru lokalnego jest oczekiwanie na aktywne warstwy przed zapisem widoku. [Wyniki i próba ręczna](../reports/pdf-czekaj-na-warstwy.md).

## Ortofotomapa archiwalna

Lata 2012–2025 są obsługiwane przez archiwum HD GUGiK. Edge wyświetlił rzeczywiste zdjęcia Olsztyna dla 2025 i 2023. Ponowny test archiwum standardowego potwierdził obrazy w Olsztynie dla 2004 i 2011. Część żądań pozostała bez odpowiedzi. [Wyniki pierwotnego odbioru](../reports/ortofotomapa-archiwalna.md).

## Nachylenie i profil terenu

[PR #76](https://github.com/denem1984/centrum-analiz-nieruchomosci/pull/76) dodaje mapę nachylenia w procentach i profil wysokości po narysowanej linii. [Wyniki z Ukielu i odbiór lokalny](../reports/nachylenie-profil-terenu.md).

## Weryfikacja nieruchomości w Starcie

Start sprawdza gminę w Klimada 2.0 i przyjmuje dane świadectwa potwierdzone w wykazie MRiT. Raport zbiorczy prezentuje obie weryfikacje. [Test i podgląd](../reports/start-weryfikacja-klimada-energia.md).

## Podkłady Start i legenda mapy cen RCN

[PR #65](https://github.com/denem1984/centrum-analiz-nieruchomosci/pull/65) scalono i ręcznie opublikowano na Renderze jako `85e9a64`. Start ma siedem podkładów, a raport Word RCN legendę mapy cen. [Test i podgląd](../reports/start-podklady-legenda-rcn.md).

## Przyłącza i legendy PDF w Działkach

[PR #64](https://github.com/denem1984/centrum-analiz-nieruchomosci/pull/64) scalono jako `7982365` po wyłączeniu automatycznego wdrażania przez właściciela. Zmiany poprawiają czytelność KIUT i legendy PDF. [Test i podgląd](../reports/dzialki-kiut-pdf.md).

## Wspólny katalog Narzędzi

Render na rewizji `538c3a5` zawiera [PR #60](https://github.com/denem1984/centrum-analiz-nieruchomosci/pull/60) z wyborem zakresu i wykresami Ofert w Wordzie RCN oraz [PR #61](https://github.com/denem1984/centrum-analiz-nieruchomosci/pull/61) z biblioteką Narzędzi i wspólnym kodem.

[PR #62](https://github.com/denem1984/centrum-analiz-nieruchomosci/pull/62) otwiera pliki HTML i linki w osobnych oknach. [PR #63](https://github.com/denem1984/centrum-analiz-nieruchomosci/pull/63) dodaje katalog pięciu stron Render i ogranicza dodawanie nowych pozycji do linków. Oba PR-y scalono. [Test i podgląd](../reports/local-tools-library.md).

## Zachowanie wyników przy zmianie zakładki

Właściciel zgłosił utratę wyników RCN po przejściu do Ofert i powrocie. Cztery moduły analityczne zachowują teraz wyniki i ustawienia dla tej samej lokalizacji w pamięci bieżącej karty. [Test, zakres i podgląd](../reports/retain-module-results.md).

[Render](https://centrum-analiz-nieruchomosci.onrender.com/#/start) przeszedł odbiór po scaleniu PR #59 do `9768f49`. [PR #58](https://github.com/denem1984/centrum-analiz-nieruchomosci/pull/58) obejmuje niezależną instrukcję odbioru z docelowego adresu.

## Końcowy odbiór lokalny aplikacji

Właściciel zatwierdził odbiór map. [PR #56](https://github.com/denem1984/centrum-analiz-nieruchomosci/pull/56) scalono jako `33b21e0`. Na tej wersji wykonano przekrojowy odbiór od Startu przez pięć modułów po raport zbiorczy, z kontrolą eksportów i publicznych odczytów RCN oraz Ofert. [Wyniki i instrukcja właściciela](../reports/final-local-app-acceptance.md) · [Podgląd standardowy](http://127.0.0.1:8092/#/start).

Właściciel zaakceptował odbiór lokalny. [PR #57](https://github.com/denem1984/centrum-analiz-nieruchomosci/pull/57) scalono jako `514256c`. Komercyjne Oferty sprawdzono następnie z obu publicznych adresów.

## Odbiór czterech map na rzeczywistych danych

Właściciel zaakceptował precyzyjny zoom. [PR #55](https://github.com/denem1984/centrum-analiz-nieruchomosci/pull/55) scalono jako `a1e486f`. Lokalny Edge potwierdził rzeczywiste podkłady, planowanie, warstwy tematyczne oraz markery RCN i Podobnych. Wynik uwzględnia puste kafelki części usług i nieustalone grupy własności przy dworcu w Olsztynie. [Wyniki, ograniczenia i podgląd](../reports/final-live-maps.md).

Właściciel zatwierdził wariant A. [PR #54](https://github.com/denem1984/centrum-analiz-nieruchomosci/pull/54) scalono jako `0147000`. Start, Działki, RCN i Podobne obsługują standardowy zoom rolką oraz precyzyjne przybliżanie i oddalanie za pomocą Shift + scroll wokół kursora. [Ręczny odbiór i podgląd](../reports/precise-map-zoom.md).

Właściciel zaakceptował etap map. [PR #53](https://github.com/denem1984/centrum-analiz-nieruchomosci/pull/53) scalono jako `5142df7`. W podglądzie wariantu A Start, Oferty, Gminy i Raport mają ustawienia po lewej oraz mapę lub wyniki po prawej. Powłoka i moduły mają wspólną typografię i oznaczenia narzędzi, w tym w menu Działek. [Ręczny odbiór i podgląd](../reports/dashboard-layout-a.md).

Do ręcznego odbioru pozostają własne lokalizacje i urządzenia właściciela. Osobnym etapem jest odbiór połączeń z docelowego adresu aplikacji.

Właściciel wybrał wariant A „Pulpit analityczny” i zatwierdził poprawki Startu. [PR #52](https://github.com/denem1984/centrum-analiz-nieruchomosci/pull/52) scalono jako `c01464d`. Start, Działki, RCN i Podobne korzystają ze wspólnego katalogu warstw. Mapy analityczne mają panel ustawień po lewej. RCN pokazuje wykres czasu pod mapą, a Podobne otwierają OpenStreetMap. [Raport, test i podgląd map](../reports/shared-maps-layout-a.md)

Właściciel zaakceptował poprawkę Ofert. [PR #4 backendu](https://github.com/denem1984/Analizator-cen-ofertowych/pull/4) scalono jako `a3db5e7`, a [PR #51 Centrum](https://github.com/denem1984/centrum-analiz-nieruchomosci/pull/51) jako `cd6fda2`. Tryb „Miejscowość lub adres” pozwala teraz zatwierdzić samą miejscowość i filtrować ulice po wpisanej części nazwy. Przygotowano trzy makiety do wyboru. [Wyniki i podglądy](../reports/start-place-street-search.md)

[PR #50 Centrum](https://github.com/denem1984/centrum-analiz-nieruchomosci/pull/50) scalono jako `819262a`. [PR #4 backendu Ofert](https://github.com/denem1984/Analizator-cen-ofertowych/pull/4) naprawia odczyt komercyjnego Adresowo i dodaje statusy portali. W lokalnej próbie wszystkie pięć źródeł dostarczyło oferty, w tym 15 Adresowo, z których 14 pozostało po deduplikacji. [Wyniki i podgląd](../reports/m10-commercial-adresowo.md)

W lokalnym Edge wyszukiwanie mieszkań, domów i działek w Olsztynie zwróciło statusy pięciu portali i oferty z każdego przed deduplikacją. W komercyjnych cztery portale widać łącznie w tabeli i odrzuconych duplikatach. Backend pomija statusy źródeł. Próba z atrapą potwierdziła, że komercyjny wynik Adresowo może zostać zastąpiony odpowiedzią parsera mieszkań. [Wyniki czterech typów i podgląd](../reports/m10-five-offer-sources.md)

Właściciel zaakceptował poprawkę planowania Olsztyna. [PR #49](https://github.com/denem1984/centrum-analiz-nieruchomosci/pull/49) scalono jako `f4edd9d`.

Właściciel zaakceptował próbę planowania i Podobnych. [PR #48](https://github.com/denem1984/centrum-analiz-nieruchomosci/pull/48) scalono jako `15e43c4`. Lokalna poprawka pobiera z Rejestru Urbanistycznego uchwalony POG dla Olsztyna oraz uzupełnia pusty wynik MPZP. Edge potwierdził uchwalone strefy ratusza i dworca oraz MPZP dworca. W punkcie ratusza źródła nadal nie zwracają szczegółów MPZP. [Raport i podgląd](../reports/m10-olsztyn-planning-details.md)

W Olsztynie sprawdzono rysunek MPZP, uchwalonego POG z Rejestru Urbanistycznego i projektu GUGiK. Dla klikniętego punktu źródła MPZP nie zwróciły szczegółów, gminny WMS odpowiedział HTTP 404/CORS, a w jednym przebiegu Rejestr Urbanistyczny zwrócił część kafli z HTTP 503. W Podobnych potwierdzono dwa adresy, działkę z geometrią i wszystkie trzy odległości. Kod aplikacji nie był zmieniany. [Wyniki i ręczny odbiór](../reports/m10-planning-similar-live.md)

Sprawdzono na rzeczywistych danych oba warianty Worda RCN oraz XLSX RCN i Ofert. [PR #47](https://github.com/denem1984/centrum-analiz-nieruchomosci/pull/47) poprawił stopkę dodatku i został scalony jako `95d658f`. Scenariusz eksportów w #45 sprawdza odrębną sekcję i nową stopkę. [Podgląd lokalny](http://127.0.0.1:8092/#/start) · [Wyniki eksportów](../reports/m10-live-exports.md)

Do odbioru pozostają uruchomiona wersja poprawki komercyjnej i połączenia z usługami z docelowego adresu. Udostępnienie Ofert szerszemu gronu nadal wymaga rozstrzygnięcia D12. [Plan M10](../IMPLEMENTATION_PLAN.md)

Właściciel zatwierdził lokalne wyszukiwanie na danych z R2 dla trzech trybów RCN oraz na bieżących danych Ofert. [PR #44](https://github.com/denem1984/centrum-analiz-nieruchomosci/pull/44) scalono jako `f85e030`. [Wyniki RCN i Ofert](../reports/m10-owner-data.md)

Właściciel zatwierdził odbiór danych publicznych. [PR #43](https://github.com/denem1984/centrum-analiz-nieruchomosci/pull/43) scalono jako `038a2ac`. Odbiór potwierdził PRG, UUG, ULDK, KIEG, ortofotomapę GUGiK, lokalne wskaźniki BDL i próbkę RCN z WFS. [Wyniki publiczne](../reports/m10-live-acceptance.md)

Właściciel zatwierdził lokalną regresję. [PR #42](https://github.com/denem1984/centrum-analiz-nieruchomosci/pull/42) scalono jako `08ee76b`. [Macierz regresji](../reports/m10-final-regression.md)

Właściciel zatwierdził raporty bez AI i określenie „kondygnacja” w Wordzie RCN. [PR #41](https://github.com/denem1984/centrum-analiz-nieruchomosci/pull/41) scalono jako `9d53716`. Próba dostawców AI została zamknięta w #40. [Odbiór poprawki](../reports/rcn-word-levels.md)

Właściciel zatwierdził M4b.4. Podkłady GUGiK HD i standardowy z porównaniem dat i piksela scalono w [PR #38](https://github.com/denem1984/centrum-analiz-nieruchomosci/pull/38). [Pomiary ortofotomapy](../reports/m4b4-ortofotomapa.md)

Właściciel zatwierdził raport zbiorczy PDF. [PR #37](https://github.com/denem1984/centrum-analiz-nieruchomosci/pull/37) scalono jako `ab3bbba`.

Właściciel zatwierdził Start i opcjonalną analizę Ofert w raporcie Word RCN. [PR #35](https://github.com/denem1984/centrum-analiz-nieruchomosci/pull/35) scalono jako `043d225`, a [PR #36](https://github.com/denem1984/centrum-analiz-nieruchomosci/pull/36) jako `463464b`.

Właściciel zatwierdził Gminy. [PR #34](https://github.com/denem1984/centrum-analiz-nieruchomosci/pull/34) scalono jako `a476277`. Lokalny plik GUS BDL zawiera siedem wartości za 2025 r. dla wszystkich 2479 gmin. [Raport Gmin](../reports/m8-gminy.md) · [Porównanie frontów](parity-gminy.md).

Raporty z PR #46 zachowano w ramach PR #45. Do zestawu zmian trafiły raport diagnozy i porównanie wersji. [PR #45](https://github.com/denem1984/centrum-analiz-nieruchomosci/pull/45) · [Diagnoza Otodom](../reports/m10-otodom.md) · [Historia integracji](../reports/m10-otodom-historia.md)

Właściciel zatwierdził Podobne. [PR #33](https://github.com/denem1984/centrum-analiz-nieruchomosci/pull/33) scalono jako `ee1c113`. Moduł lokalizuje nieruchomości po adresie lub działce i pokazuje odległości w linii prostej. [Raport Podobnych](../reports/m7-podobne.md)

Właściciel zatwierdził Oferty. [PR #32](https://github.com/denem1984/centrum-analiz-nieruchomosci/pull/32) scalono jako `7c267f9`. Zakładka ma wybór ofert, kalkulator i eksport XLSX. [Raport i próba ręczna](../reports/m6-oferty.md) · [Porównanie frontów](parity-oferty.md)

Właściciel zatwierdził RCN. Scalono kolejno [PR #30](https://github.com/denem1984/centrum-analiz-nieruchomosci/pull/30) jako `1347ebc` i [PR #31](https://github.com/denem1984/centrum-analiz-nieruchomosci/pull/31) jako `b7c2210`. RCN wykorzystuje dotychczasowe API obsługujące źródło R2. Centrum kwalifikuje stawkę do statystyk i pokazuje powód pominięcia zgodnie z D38. [Raport przeglądu](../reports/m5-rcn-review.md), [macierz parytetu](parity-rcn.md).

D37 zatwierdzono i scalono w [PR #28](https://github.com/denem1984/centrum-analiz-nieruchomosci/pull/28) jako `5ea366c`. [Raport poprawek Działek](../reports/dzialki-planning-presentation.md).

M3b potwierdził relacje pełnych katalogów TERC, SIMC, ULIC i pokrycie 2479 gmin w publicznym BDL. Właściciel zatwierdził [PR #29](https://github.com/denem1984/centrum-analiz-nieruchomosci/pull/29), scalony jako `bd5ead3`. [Podgląd słowników](http://localhost:8082/.local/m3b/index.html) i [raport M3b](../reports/m3b-location-dictionaries.md).

Właściciel zatwierdził M4f i samodzielne scalenie po testach dla [PR #27](https://github.com/denem1984/centrum-analiz-nieruchomosci/pull/27). Lista działek i widoków mapy, edycja listy i PDF są dostępne w podglądzie 8082. [Raport M4f](../reports/m4f-report-pdf.md).

### Historia M4e i poprawki przewijania

Dostawa poprawki: [PR #26](https://github.com/denem1984/centrum-analiz-nieruchomosci/pull/26), `fix/map-panel-scroll`, implementacja `3049421`. Podgląd 8082 przełączono do tej rewizji i potwierdzono HTTP 200 zmienionych zasobów. Końcowy stan merge i SHA w PR; kod podglądu jest taki sam jak w dostawie, późniejsze metadane nie zmieniają UI.

Aktualizacja po uwagach właściciela 2026-11-28 (D34): panel Działek przewija się niezależnie od mapy, również przy jego końcu; na telefonie mapa jest nad panelem. Linie zabudowy zostają po potwierdzeniu rzeczywistych nieprzekraczalnych linii w KIMPZP przy dużym zbliżeniu. 156 testów PASS i końcowy headed smoke 20/20 PASS; dotychczasowe adresy usług bez zmian. [Raport poprawki](../reports/map-panel-scroll.md), [scenariusz i ograniczenia](map-panel-scroll.md). Gałąź `fix/map-panel-scroll`, baza main po scalonym #25 (`4c445b9`); PR i SHA implementacji podaje raport. Agent scala po zielonym CI zgodnie z D33. Podgląd nadal na porcie 8082, aktualizowany do zapisanej poprawki; odświeżyć Ctrl+F5. Postęp bez zmiany: około 31% / 69%. M4f nadal czeka na akceptację kontynuacji.

Właściciel polecił 2026-11-28 „Kontynuuj. I rób sam to merge”. PR-y #13–#24 scalono kolejno do main po zielonych kontrolach; main `0fb6a8f` ma CI push SUCCESS. D33 zezwala na samodzielne merge, bez wdrażania. Ukończono M4e.2: odległość, pole i pełny obwód, menu miejsca i odnośnik Street View. 155 testów PASS i headed Edge offline/mobile 9/9 PASS; PNG obejrzane. Po tym etapie praca zatrzymana do akceptacji kontynuacji M4f.

D30 wymaga wyraźnej akceptacji po każdym większym etapie. Scalenie potwierdza kontrolę kodu. Ręczne porównanie z baseline pozostaje częścią odbioru właściciela.

Jeśli serwer po zamknięciu komputera przestanie działać: w terminalu katalogu projektu uruchomić `node .local/preview-m4d3/scripts/serve.mjs --port 8080`, a następnie otworzyć powyższy adres. Przy zajętym porcie nie uruchamiać drugiej kopii — najpierw sprawdzić działający podgląd.

Podgląd poprawki można wznowić z katalogu projektu poleceniem `node scripts/serve.mjs --port 8092`.

**Szacunkowo około 90,3% rozszerzonego projektu wykonane.** Szacunek obejmuje odbiór lokalny aplikacji oraz map na punktowych próbach rzeczywistych usług.

| Obszar | Waga w szacunku | Zrealizowana część w punktach całości |
|---|---:|---:|
| Powłoka, kontekst v1, zdrowie usług, narzędzia i porządek projektu | 10 | 9,25 |
| Słowniki i wspólne elementy potrzebne wyszukiwaniom modułów | 12 | 5 |
| Działki: mapa, wyszukiwanie, warstwy, narzędzia i PDF | 22 | 22 |
| RCN: adaptacja istniejącego kodu i prezentacja z obecnym R2 | 12 | 10,75 |
| Oferty | 9 | 9 |
| Podobne | 9 | 8,25 |
| Gminy i dane wskaźników | 10 | 10 |
| Raport zbiorczy, pełna regresja i odbiór wdrożenia | 4 | 3,75 |
| Wspólne wyszukiwanie Start i podłączenie modułów | 3 | 3 |
| Dołączenie analizy Ofert do raportu RCN | 2 | 2 |
| Poprawki wyboru miejscowości i filtrowania ulic w Starcie | 2 | 2 |
| Rozmiar mapy RCN, podkład Podobnych i widoki ze Startu | 2 | 2 |
| Wspólny katalog warstw mapowych | 2 | 2 |
| Wspólna kompozycja, typografia, grupy i ikony | 3 | 3 |
| Precyzyjny zoom czterech map | 1 | 1 |

Suma robocza 93/103, czyli około 90,3%. Wspólny przebieg końcowy na scalonym kodzie dodał 0,25 pkt w obszarze powłoki i integracji modułów.

Test właściciela: podgląd 8082 → Działki → wyszukać działkę lub wskazać ją przez PPM → dodać do raportu → zapisać widok mapy → zmienić zakładkę i wrócić → pobrać PDF. [Scenariusz](../reports/m4f-report-pdf.md).

## Odbiór stopki Word

[PR #3 backendu Ofert](https://github.com/denem1984/Analizator-cen-ofertowych/pull/3) scalono jako `b974f05` po wyraźnej zgodzie właściciela. W Centrum stopkę potwierdzono w Microsoft Word na zapisanym pliku RCN, a scenariusz odbioru zaktualizowano w #45. Nie uruchamiano wdrożenia. [Wyniki i podgląd](../reports/rcn-offers-word-footer.md)

## Cel i zasady odbioru

Jedna samodzielna aplikacja, poza denem.pl, łącząca Działki, RCN, Oferty, Podobne i Gminy. Każda opcja starego frontu musi mieć odpowiednik; poprawki jakości nie mogą odbierać funkcji. Kompletność i poprawność danych są ważniejsze od szybkości. Nie ogłaszamy gotowości niekompletnych wyników.

Agent wykonuje plan, implementację, testy, dokumentację i PR-y oraz sam scala sprawdzone zmiany (D33, polecenie właściciela 2026-11-28). Właściciel podejmuje decyzje produktowe, zatwierdza kontynuację po większych etapach i autoryzuje wdrożenia. Wszystkie pięć źródeł jest tylko do odczytu. Nie wykonujemy operacji zarządzania usługami ani odczytów wartości konfiguracji.

## Architektura i decyzje

- Statyczne `app/`, HTML/CSS/moduły ES; bez npm i budowania. Lokalne, przypięte biblioteki z licencjami; obecnie Leaflet 1.9.4 i testy jego SHA-256. [FAKT: `app/vendor/dzialki/README.md`, `tests/vendor-integrity.test.mjs`]
- Historyczny dostarczony HEAD nie miał `.gitattributes`; M4d.2 dodało ochronę końców linii vendor. Proj4 ma SRI; Leaflet nadal korzysta z testu integralności blobu bez SRI loadera. [FAKT: `.gitattributes`, loader Leaflet i projekcji, testy vendor]
- Router hashowy, sześć natywnych zakładek, rejestr mount/unmount i cztery równoległe sondy GET zdrowia. `DenemContext v1` zawiera osobne tekstowe kody TERC/SIMC/BDL i limit 2048 B; aktualny kształt jest w `docs/denem-context-v1.md`. Przykład w starszym MEGA_PROJECT.md nie jest kontraktem implementacji.
- Wspólną lokalizację ustawia Start. Zaznaczenie działki na mapie służy lokalnej analizie. Analizy pozostają w pamięci, a wybór Startu można ponownie otworzyć z URL.
- D39 (2026-11-28) przywraca wspólne wyszukiwanie. Stare odnośniki v1 zachowują dotychczasową obsługę. [Kontrakt i zakres M3c](shared-location-start.md).
- Backendów nie zmieniamy. Produkcyjny tryb RCN potwierdzony przez właściciela w CONFIG.md. Historyczne pomiary pierwszej odpowiedzi: 22–52 s; hipoteza zimnego startu, nie bieżący pomiar. UI ma obsługiwać do 120 s i licznik oczekiwania.
- Gminy używają pliku danych BDL z D41. D5 zamknięte: **aplikacja w ogóle nie będzie miała logowania** (właściciel, 2026-11-27). D8 nie dotyczy.
- Lista PDF: pamięć aplikacji między zakładkami, czyszczona przy odświeżeniu (D15). TERC7→TERYT6 jest czystą funkcją; R=4/5→3 nadal [HIP] do walidacji na pełnym TERC.

## Potwierdzony punkt startowy

- [FAKT: lokalna historia Git] `main`: `3ebed06717c1732fbb1cb996daccbef987b5d2e2`, scalony PR #12 (M4d.1).
- [FAKT: porównanie plików z HEAD] Dostarczony katalog był bez metadanych Git; odtworzono historię bez nadpisywania plików. Pliki odpowiadały HEAD.
- [FAKT: pierwszy przebieg testów] 119 testów, 117 PASS, 2 FAIL (sandbox blokuje połączenie z lokalnym serwerem: EACCES); czas 40,54 s.
- [FAKT: kod testu] Końcowa mapa w `tests/dzialki-module.test.mjs` pozostawała zamontowana. Monitor konturów utrzymywał licznik przez 40 s.
- Nie wykonywano pomiarów usług zewnętrznych ani operacji zarządzania usługami.

## Historia kolejki #13–#24

Wszystkie poniższe PR-y scalono do main 2026-11-28 po sprawdzeniu oczekiwanego SHA, zielonych check-runs i braku konfliktów. Tabela zachowuje dawne zależności, nie jest listą otwartych PR-ów. SHA merge w [raporcie](../reports/m4e2-map-tools.md).

| Kolejność | Gałąź | Zakres | Status |
|---|---|---|---|
| 1 | `fix/dzialki-test-cleanup` | Odmontowanie map po teście startowym, także przy błędzie asercji | [PR #13](https://github.com/denem1984/centrum-analiz-nieruchomosci/pull/13), 119/119 PASS, 0,69 s |
| 2 | `fix/edge-headed-cdp` | Osobny profil, port z DevToolsActivePort, lokalny sprawdzian Edge | [PR #14](https://github.com/denem1984/centrum-analiz-nieruchomosci/pull/14); baza #13 |
| 3 | `docs/handover` | Stan, zasady autonomii, aktualna D5, plan i procedury | [PR #15](https://github.com/denem1984/centrum-analiz-nieruchomosci/pull/15); baza #14 |
| 4 | `fix/smoke-task-budgets` | Trwały wspólny licznik 4/400/300, blokowanie przekroczeń | [PR #16](https://github.com/denem1984/centrum-analiz-nieruchomosci/pull/16); baza #15 |
| 5 | `feat/m4d2-planning-layers` | Pięć warstw planowania, gminny POG, popupy, monitory i smoke | [PR #17](https://github.com/denem1984/centrum-analiz-nieruchomosci/pull/17); baza #16 |
| 6 | `docs/imagery-freshness-plan` | Porównanie źródeł i plan nowszego podkładu M4b.4 | [PR #18](https://github.com/denem1984/centrum-analiz-nieruchomosci/pull/18); baza #17 |
| 7 | `fix/windows-budget-replace` | Krótkie blokady atomowego zapisu licznika na Windows | [PR #19](https://github.com/denem1984/centrum-analiz-nieruchomosci/pull/19); baza #18 |
| 8 | `feat/m4d3-risks-infrastructure` | RWDZ, ISOK, KIUT, własność i wspólne popupy | [PR #20](https://github.com/denem1984/centrum-analiz-nieruchomosci/pull/20); baza #19; 149 testów PASS |
| 9 | `docs/shared-location-start` | D28: wspólne wyszukiwanie Start i plan M3c | [PR #21](https://github.com/denem1984/centrum-analiz-nieruchomosci/pull/21); baza #20 |
| 10 | `docs/location-map-ai-reports` | Start z mapą, analiza AI, przegląd RCN, D30/D31 i estymacja | [PR #22](https://github.com/denem1984/centrum-analiz-nieruchomosci/pull/22); baza #21 |
| 11 | `feat/m4e1-parcel-appearance` | Kolory i czyszczenie zaznaczeń, bez rodziny numerów | [PR #23](https://github.com/denem1984/centrum-analiz-nieruchomosci/pull/23); baza #22; 149 testów i headed offline 8/8 PASS |

Po #23 scalono także [PR #24](https://github.com/denem1984/centrum-analiz-nieruchomosci/pull/24), `docs/agent-merge-authorization`, zapisujący D33. Dostawa M4e.2: [PR #25](https://github.com/denem1984/centrum-analiz-nieruchomosci/pull/25), `feat/m4e2-map-measurements`, baza main; implementacja `1cb6625`. Po zielonym CI agent scala sam; ostateczny status i SHA w PR. [Pełny raport](../reports/m4e2-map-tools.md). Nie uruchamia wdrożeń; po etapie czeka na akceptację M4f.

## Weryfikacja poprawki testu

[FAKT: przebieg 2026-11-27] `node --test scripts/*.test.mjs tests/*.test.mjs`: 119/119 PASS, 688,88 ms (po dopuszczeniu lokalnych połączeń testowych). Test startowy z atrapą DOM sprawdza usunięcie każdej mapy oraz odłączenie monitorów i retry; hook sprząta również przy błędzie asercji. Nie zmieniono kodu aplikacji. Początkowe skany plików i historii: PASS (78 plików, 58 commitów).

Sprawdzenie właściciela (opcjonalne dla tej poprawki): w PowerShell w folderze projektu wpisać `node --test scripts/*.test.mjs tests/*.test.mjs`; oczekiwane 119 PASS i zakończenie poniżej 5 s, bez 40-sekundowej pauzy.

## Weryfikacja poprawki Edge

[FAKT: pomiar 2026-11-27] `node scripts/browser-smoke.mjs --headed --check-browser`: PASS w rzeczywistym Edge z oknem; CDP połączyło się przez port zapisany w nowym profilu. Zrzut `browser-check.png` obejrzano; poprawny tekst PASS jest widoczny. Wyniki lokalne: `.local-results/browser-smoke-2026-11-27T19-18-25-329Z/`. Nie otwierano mapy ani usług zewnętrznych. To nie jest dowód kompletności KIEG.

`node --test --test-reporter=dot scripts/*.test.mjs tests/*.test.mjs`: PASS (123 testy). Nowe testy obejmują niepełny plik portu, zakończenie launchera, niezgodny/obcy WebSocket, błędy HTTP i limit czasu, bez sieci i rzeczywistego czekania. Instrukcja właściciela: `scripts/README-run.md`, sekcja „Sprawdzenie Edge i diagnostyka mapy”.

## Weryfikacja budżetów smoke

[FAKT: przebieg 2026-11-27] Pełne `node --test --test-reporter=tap scripts/*.test.mjs tests/*.test.mjs`: 127/127 PASS w 758,69 ms. Testy licznika sprawdzają wznowienie stanu, blokadę równoległego procesu, współbieżne rezerwacje na granicy 300/400, limit czterech startów, wspólne liczenie przekierowań i odrzucanie nieczytelnego stanu. `node --check scripts/browser-smoke.mjs`: PASS. Bez ruchu do usług. Pełny przebieg integracji licznika z prawdziwą mapą zostanie sprawdzony w M4d.2; nie wykonano go w poprawce narzędzia.

## Następna praca

1. Zatwierdzenie przez właściciela końcowego odbioru w podglądzie lokalnym.
2. Próba rzeczywistych usług z adresu docelowego i odbiór poprawki komercyjnej Ofert po decyzji właściciela.

W trzech punktach z testu najnowszy arkusz RGB GUGiK miał 5 cm/piksel i późniejszą datę od odczytanej z metadanych Esri. [Źródła, tabela porównawcza i ograniczenia](../reports/m4b4-ortofotomapa.md).

## Roadmapa i warunki zakończenia

| Etap | Stan i następna dostawa | Kryterium |
|---|---|---|
| M0/M1 | W `main`; D2 i D9 nadal otwarte | Nie uznawać próbek za pełne potwierdzenie |
| M2/M3a | Powłoka i fikcyjny słownik w `main` | Nadal jawne oznaczenie danych testowych |
| M4a–M4c | Analiza, mapa i wyszukiwanie w `main` | Porównanie z baseline właściciela nie jest domyślnie zaliczone |
| M4d.1 | EGiB, zaznaczanie, popupy i monitor w `main`, PR #12 | Zewnętrzna kompletność KIEG pozostaje ograniczeniem pomiarów |
| M4d.2 | Scalone do main w #17: pięć warstw, gminny POG i monitory | Testy i punktowe smoke opisane w `docs/dzialki-planning.md`; odbiór baseline właściciela pozostaje |
| M4d.3 | Scalone do main w #20: RWDZ, ISOK, KIUT, własność z uzupełnieniem grup | Dowody w `reports/m4d3-thematic.md`; baseline D6 pozostaje do odbioru |
| M4e | M4e.1 w main (#23); M4e.2 ukończone w bieżącym PR: menu, pomiary i Street View | 155 testów i headed offline/mobile 9/9 PASS; odbiór ręczny pozostaje; rodzina numerów pominięta D31 |
| M4f | Lista raportu i PDF w Działkach | Testy startu, raportu i pobierania w Edge. Oględziny PDF z mapą i polskimi znakami |
| M3b | Oficjalne TERC/SIMC i walidacja D9 | Próba pobrania przez agenta; fallback do plików od właściciela tylko przy faktycznej blokadzie; zera wiodące, nazwy powtarzalne, R=4/5 |
| M3c | Wspólne wyszukiwanie Start i mapa według D39 | Jedno wskazanie jednostki, adresu lub działki zasila pięć modułów. Testy obejmują powtarzalne nazwy, brak pola, ograniczoną dokładność i zmianę lokalizacji. |
| M5–M8 | Plan podetapów poniżej; RCN według D32 | RCN wykorzystuje istniejący kod, obliczenia i bazę R2; poprawki prezentacji według przeglądu. Pozostałe moduły zachowują pełny parytet |
| M9 | Word RCN zaakceptowany, [raport zbiorczy M9c](../reports/m9c-raport-zbiorczy.md) do odbioru | Wspólna lokalizacja, osobne ceny transakcyjne i ofertowe, widoczne filtry i braki wyników |
| M10 | Regresja, dane publiczne, eksporty i poprawka planowania zaakceptowane. Próba lokalna potwierdziła również pięć źródeł komercyjnych i ich liczniki. [Próba Ofert](../reports/m10-commercial-adresowo.md) | Odbiór PR backendu i test z docelowego adresu. |

## Inwentarz i plan M5–M10

Poniższy inwentarz pochodzi z odczytu frontów we wskazanych rewizjach i historycznych raportów. Jest podstawą planu; przed implementacją każdego modułu powstaje szczegółowa macierz każdej opcji i wszystkich wywołań. Nie wykonano ruchu do starych frontów ani pomiarów ich produkcyjnego zachowania.

| Moduł i dowód | Funkcje wymagane w porcie | Małe podetapy / potrzeby |
|---|---|---|
| RCN, `85cb2f9`, `static/index.html:168–436`; `reports/m1a-code-review.md:B2` | Lokale, grunt niezabudowany i zabudowany; listy województwo/powiat/gmina/miejscowość, cała gmina, ulica; powierzchnia i cena, promień 100–5000 m i polygon z cofaniem, odrzucanie skrajnych, daty/suwaki/12–24 miesiące; rynek, funkcja, użytek, wszystkie typy budynków i prawa; podobne z tolerancją/zakresem i wagami; audyt filtrów, mapa, wykres czasu, tabela, średnie ulic i histogram; XLSX i Word | M5a macierz i klient URL; M5b wszystkie formularze i kontekst; M5c wyniki/mapa/wykresy/statystyki/podobne; M5d eksporty i regresja. Przed M5d ustalić sposób testu eksportów POST: obecne pozwolenie pomiarowe obejmuje GET. Nie usuwać eksportu z powodu ograniczenia testów. Pełną logikę JS i ewentualne dodatkowe opcje sprawdzić przed portem. |
| Oferty, `596451b`, `index.html:73–91` i dodatki z `server.js:11` | Cztery rodzaje, podpowiedzi i potwierdzenie miejscowości, promienie 0/1/2/5/10/20/30 km, brak filtra/procent 10–50%/zakres, sześć portali, sortowanie, wybór ofert, kalkulator i XLSX | Gotowe do lokalnego odbioru. [Macierz opcji i adresów](parity-oferty.md) dokumentuje frontend faktycznie składany przez punkt wejścia usługi. |
| Podobne, `a750201`, `index.html:269–317,644–674`; raport B3 | Analizowana nieruchomość i dowolne porównawcze, adres albo działka z listami jednostek, cena, data, linie, etykiety, oba podkłady i „Pokaż wszystkie” | Gotowe do odbioru. [Macierz tras](parity-podobne.md) i [scenariusz](../reports/m7-podobne.md). D40 ustala geokoder UUG dla adresów. |
| Gminy, `c1b682c`, `index.html:27–30,110–111,195–228`; raport B4 | Gmina docelowa, kraj/województwo, trzy profile, ten sam typ, siedem wskaźników, ranking top 20, porównanie i PDF | Lokalny plik BDL i mapowanie TERC według D41. [Macierz i adresy](parity-gminy.md). |
| M9, D10 i D39 | Raport RCN z opcją dołączenia Ofert dla tej samej lokalizacji, widoki zbiorcze i raport z wynikami modułów | M9a kontrakt wyników po wspólnym wyszukiwaniu, M9b integracja RCN i Ofert, M9c widok i raport zbiorczy po potwierdzeniu pozostałego zakresu D10. |
| M10, IMPLEMENTATION_PLAN.md | Podgląd statyczny, pełna macierz regresji, działanie z prawdziwego origin | Instrukcja klik po kliku dla właściciela, bez wykonywania wdrożenia przez agenta. Właściciel wybiera nazwę/domenę i ewentualny koszt hostingu. |

## Znane problemy i rzeczy do weryfikacji

- **Nowe zadanie właściciela (2026-11-27): aktualniejsze zdjęcia w podkładzie.** Właściciel ocenia, że Esri może być nieaktualne; rzeczywista data zobrazowania pozostaje do sprawdzenia [HIP]. Bez przerywania bieżących podetapów zaplanowano porównanie alternatywnych zdjęć satelitarnych i aktualnej ortofotomapy. Kryteria: udokumentowana data zdjęcia dla danego obszaru, rozdzielczość przy analizie działki, pokrycie Polski, jakość obrazu, stabilność, dostęp bez ujawniania kluczy, licencja i ewentualny koszt. Wynik ma wskazać rekomendowany nowszy podkład i sposób pokazywania daty/źródła. Nie zastępować szczegółowego obrazu świeższym, ale zbyt mało dokładnym bez jasnego uzasadnienia. Zachować istniejące opcje parytetu; płatny wariant wymaga decyzji właściciela. Kolejność: po zamknięciu bieżącej implementacji M4d.2, równolegle z planowaniem M4d.3, przed docelowym wyborem podkładu w odbiorze.

- Ortofotomapa archiwalna: w historycznym pomiarze 67/144 GET-ów bez odpowiedzi po 35 s. Backlog M4b.3: limit czasu na kafelek i ocena 512 px. Nie uznawać awarii usługi za pusty poprawny wynik.
- KIEG: V0 headless dawał ORB dla węzła 01, a frakcje wynosiły 0/12, 11/12 i 12/12. Wpływ User-Agent pozostaje [HIP]; nie zmieniamy nagłówków. Aktualny sprawdzian Edge/CDP nie testował usług KIEG. [Źródło: D23 i docs/dzialki-module.md]
- Nowy budżet właściciela to 4 pełne smoke, 400 żądań Działek, 300 na usługę. `fix/smoke-task-budgets` dodaje wspólny licznik wymagający `--task`, utrwalany przed wysłaniem żądania; przekierowania KIEG dzielą licznik. Stary licznik M4d.1c jest używany dodatkowo tylko w historycznym eksperymencie, bez kasowania jego stanu. Nie zwiększa nowych limitów. Sprawdzian samego CDP nie zużywa budżetu usług.
- D2/D9: pełny TERC i SIMC zweryfikowano w M3b. Rok i serie BDL Gmin są opisane w D41. Powiązanie modułów ze wspólnym wyszukiwaniem należy do M3c.
- Klik działki a DenemContext: zachowujemy obecne zachowanie do osobnej decyzji. Trwałość analiz D11, zasady wyników ofert D12, zakres raportu D10 i domena/koszty nie są rozstrzygnięte.
- Publiczne warunki usług Esri/GUGiK/Nominatim wymagają sprawdzenia u źródeł przed udostępnieniem nowych integracji. Nie dopisujemy nowych ustaleń bezpieczeństwa starych aplikacji.
- Narzędzie odczytu starego frontu zwróciło także publiczną konfigurację dostępu. Nie kopiowano jej do plików, testów ani dokumentacji; nie wykonywano żadnych operacji z jej użyciem.

## Procedury

1. Przed etapem: źródła prawdy, obecny stan Git/PR-ów, inwentarz frontu i źródłowy SHA. Dla każdego żądania tabela „stary front vs nowa aplikacja”: adres, metoda, parametry, CRS, format, plik:linia. Dokładne testy URL.
2. `node --test scripts/*.test.mjs tests/*.test.mjs`: poniżej 5 s, atrapy fetch/DOM/Leaflet; serwer testowy wyłącznie loopback. Dla UI test uruchomienia całej powłoki, nie tylko funkcji pomocniczych. Cleanup także przy nieudanej asercji.
3. `node scripts/check-no-secrets.mjs` i `node scripts/check-no-secrets.mjs --history`; nowy plik musi wejść do indeksu przed skanem plików. `git diff --check`; lokalne GET 200 dla nowych plików aplikacji.
4. Przed mapowym smoke: tabelka URL, allowlista nie szersza niż funkcja starego frontu, nowe budżety w pliku stanu. Rzeczywisty Edge z oknem; bez zmiany nagłówków, cache-bustingu i POST do usług. Nie obserwuj ruchu starego frontu bez osobnej zgody.
5. Zrzuty obejrzyj, zapisz PASS/FAIL i ograniczenia. Pliki pomiarów i dane właściciela zostają w ignorowanych `.local/` / `.local-results/`; w repo wyłącznie fikcyjne przykłady. Mechanizm jednorazowego lokalnego zestawu danych właściciela jest jeszcze do dodania, nie został ogłoszony wykonanym.
6. Mały commit, osobna gałąź, PR do main lub gałęzi zależności. Uzupełnij ten plik i pełny RAPORT. Sprawdź CI i oczekiwany SHA; scal samodzielnie zgodnie z D33, bez wdrażania. Po większym etapie zatrzymaj pracę do akceptacji kontynuacji.

## RAPORT dla kierownika — przejęcie (historyczny, M4d.2)

1. Status: CZĘŚCIOWO — dwie poprawki techniczne, handover, licznik budżetów i M4d.2 są w otwartych PR-ach; dalsza roadmapa w realizacji.
2. Repozytorium: centrum-analiz-nieruchomosci; początek `3ebed06`; PR #13 (`f49444d`), #14 (`a1f8221`), #15 (`f4ca961`), #16 (`a240d95`), implementacja #17 (`6ff3262`). Końcowe SHA i statystyki aktualnych głów są w PR-ach.
3. Zmiany #13: dwa pliki +45/-0; #14: cztery +170/-44; #15: osiem +152/-23; #16: pięć +203/-4; implementacja #17: 29 +1398/-18, plus aktualizacja metadanych raportu po utworzeniu PR. Szczegóły #17 w reports/m4d2-planning.md i statystyce PR.
4. Kryteria: testy <5 s — TAK (aktualnie 139/139, 0,74 s); Edge headed/CDP — TAK; handover i plan — TAK; M4d.2 — implementacja i punktowy smoke TAK, baseline właściciela NIE; M4d.3–M10 — NIE. Nowy smoke nie zamyka historycznych ograniczeń EGiB/KIEG.
5. Uruchomiono: odczyty dokumentów/kodu, `git clone --bare` i odtworzenie metadanych bez nadpisania plików, status/log/branch/diff, testy, oba skany, `node --check scripts/browser-smoke.mjs`, lokalny `--headed --check-browser`, commity i push dwóch gałęzi; utworzono dwa otwarte PR-y. Weryfikacja dokumentacji dopisywana w jej PR.
6. [FAKT] Załącznik nie odpowiadał w pełni plikom (brak .git i .gitattributes, brak SRI loadera). [HIP] Przyczyna ORB pozostaje niepotwierdzona.
7. Zakazane obszary: NIE — bez zmian źródeł, portalu, usług i wdrożeń.
8. Sekrety: nie odczytywano ani nie zapisywano sekretów lub wartości środowiska. Publiczna konfiguracja starego frontu pojawiła się w odpowiedzi narzędzia; nie utrwalono ani nie używano jej.
9. Otwarte: pełne dane D2/D9, D10 i produktowe kwestie wyżej. D5 zamknięte: aplikacja zawsze bez logowania.
10. Test ręczny: opcjonalnie polecenia testów i `--headed --check-browser` opisane w scripts/README-run.md; mapowe scenariusze wymagają osobnego przebiegu po wdrożeniu nowych limitów.
11. Następny krok: porównanie aktualniejszych podkładów według nowego planu właściciela oraz M4d.3. Nie wykonywać dodatkowego smoke m4d2 po 4/4 startach.

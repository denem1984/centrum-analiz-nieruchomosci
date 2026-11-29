# Aktualne zdjęcia lotnicze M4b.4

[Podgląd lokalny](http://localhost:8090/#/start) · [Działki](http://localhost:8090/#/dzialki).

## Pomiar

Dla trzech publicznych punktów porównano centralny kadr 640 × 640 pikseli dla tego samego BBOX w EPSG:3857 oraz datę i piksel źródłowy. W kolumnach GUGiK podano najnowszy znaleziony barwny arkusz w danej klasie szczegółowości. Kolumna Esri pochodzi z odpowiedzi Identify dla badanej skali.

| Punkt (lat, lon) | Skorowidz GUGiK HD | Skorowidz GUGiK standard | Esri World Imagery |
|---|---|---|---|
| Warszawa, 52.2318, 21.0060 | 27.04.2025 · 5 cm | 18.07.2024 · 25 cm | 05.09.2023 · 5 cm |
| Olsztyn, 53.7780, 20.4800 | 14.08.2025 · 5 cm | 06.07.2024 · 25 cm | 25.04.2025 · 34 cm |
| Okolice Pisza, 53.6420, 21.8120 | 13.05.2025 · 5 cm | 21.07.2024 · 25 cm | 10.03.2024 · 46 cm |

GUGiK HD dostarczył obraz we wszystkich trzech próbach. Kadry pokazały odmienny cień i kolory zależnie od nalotu. W okolicach Pisza przebieg brzegu i drobne szczegóły były czytelniejsze w próbce HD. W Warszawie metadane wskazały tę samą wielkość piksela źródłowego dla GUGiK HD i Esri. Standardowy GetMap GUGiK odpowiedział w Warszawie i okolicach Pisza, a pojedyncza próbka w Olsztynie przekroczyła 12 s. Datę zarejestrowaną w skorowidzu należy odróżniać od daty publikacji i od gwarancji daty każdego kafelka widocznej mozaiki.

GUGiK HD jest pierwszą opcją fotograficzną w Start, Działkach, RCN i Podobnych. Standardowa ortofotomapa i Esri umożliwiają porównanie pokrycia i aktualności. Odświeżanie metadanych odbywa się na życzenie dla środka widoku od zoomu 12. Zmiana podkładu lub środka usuwa wynik poprzedniego odczytu.

Sentinel-2 ma pasma o pikselu 10 m. Krótszy cykl obserwacji pomaga analizować zmiany większych terenów, a taki piksel ogranicza ocenę detali pojedynczej działki. [GUGiK o ortofotomapie](https://www.geoportal.gov.pl/pl/dane/ortofotomapa-orto/) · [Esri o dacie zdjęcia](https://support.esri.com/en-us/knowledge-base/faq-can-the-date-of-an-image-be-determined-from-the-wor-000012181) · [Copernicus Sentinel-2](https://dataspace.copernicus.eu/data-collections/copernicus-sentinel-missions/sentinel-2)

## Stary front i nowa aplikacja

| Cel | Stary front lub źródło | Nowa aplikacja |
|---|---|---|
| Dotychczasowe zdjęcia | Działki `a1aa39d` `index.html:177,211` oraz RCN `85cb2f9` `static/app.js:704–711`. Esri GET `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}` w EPSG:3857. W Działkach dodatkowo `StandardResolutionTime` i wybrany rok. | Esri i archiwum pozostają dostępne zgodnie z tymi trasami. |
| Bieżąca ortofotomapa | Nowe podkłady w Centrum. WMS Raster jest opisany w dokumentacji usług GUGiK. | GET `https://mapy.geoportal.gov.pl/wss/service/PZGIK/ORTO/WMS/HighResolution` lub `StandardResolution`. `SERVICE=WMS&REQUEST=GetMap&VERSION=1.1.1&LAYERS=Raster&STYLES=&SRS=EPSG%3A3857`. Dochodzą `BBOX, WIDTH, HEIGHT, FORMAT, TRANSPARENT`. HD zwraca PNG, standard JPEG. Próbki HD w EPSG:3857 rzeczywiście zwróciły obraz. |
| Metadane GUGiK | Nowy odczyt z oficjalnego skorowidza. | GET `https://mapy.geoportal.gov.pl/wss/service/PZGIK/ORTO/WMS/SkorowidzeWgAktualnosci`. `GetCapabilities` daje listę arkuszy w XML. `GetFeatureInfo` używa WMS 1.1.1 i EPSG:3857, bieżących `LAYERS/QUERY_LAYERS`, punktu `X/Y` w centrum `BBOX`, `INFO_FORMAT=text/html`. Kod odczytuje pola daty, piksela i koloru z tekstu odpowiedzi. |
| Metadane Esri | Data i identyfikacja mozaiki są opisane przez Esri. | GET `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/identify` z `geometry,geometryType,sr,layers,tolerance,mapExtent,imageDisplay,returnGeometry,f`. JSON w EPSG:3857 z `SRC_DATE` i `SRC_RES` dla badanej skali. |

Dokładne URL-e metadanych sprawdza `tests/imagery.test.mjs`. Edge sprawdza także parametry requestów GetMap w czterech mapach, przełączanie Esri i archiwum oraz czyszczenie metadanych. Dane źródeł i pomiary zapisano lokalnie w `.local-results/m4b4-imagery/`.

## Test ręczny

1. W [podglądzie](http://localhost:8090/#/start) wyszukaj **Olsztyn** i wybierz miejski SIMC **0964465**. Kliknij **Ustal lokalizację**.
2. Otwórz **Działki**, przybliż mapę do poziomu budynków. W **Podkłady mapowe** wybierz **Ortofotomapa GUGiK – wysoka rozdzielczość**.
3. Kliknij **Porównaj daty zdjęć w środku mapy**. Sprawdź daty obu klas arkuszy GUGiK i Esri. Skorowidz otwiera dane dla tego samego punktu.
4. Przesuń mapę lub zacznij przybliżać. Poprzednie daty powinny zniknąć. Przełącz **GUGiK standard**, **Esri** i **Ortofotomapę archiwalną**, a potem sprawdź nowe opcje w Start, RCN i Podobnych.

## RAPORT dla kierownika

1. **Status — WYKONANE.** Oba podkłady GUGiK i porównanie metadanych są gotowe do odbioru.
2. `centrum-analiz-nieruchomosci`, `feat/m4b4-current-imagery`, baza `ab3bbba`, implementacja `53bf8c3`. [Scalony PR #37](https://github.com/denem1984/centrum-analiz-nieruchomosci/pull/37) · [PR #38 do odbioru](https://github.com/denem1984/centrum-analiz-nieruchomosci/pull/38)
3. Implementacja etapu objęła 24 pliki, `+735/−51` linii. Zmiany obejmują podkłady czterech map, panel metadanych, style, testy i dokumentację.
4. Potwierdzono oba warianty aktualnych ortofotomap, zachowanie Esri i archiwum, prawdziwy obraz HD i metadane w Edge oraz porównanie w trzech punktach.
5. `node --test` — 204/204. `imagery-browser-smoke.mjs` — 4 starty, ostatnie dwa zakończone PASS. Końcowy przebieg żywy — 19 GET, w tym 16 kafelków HD. Łączył wyłącznie publiczne usługi mapowe i lokalny interfejs z atrapami pozostałych usług. Budżet uwzględnia dodatkowe punktowe próby. Zrzuty desktop i mobile obejrzano, zmienione zasoby lokalne zwróciły HTTP 200.
6. [FAKT] Podczas pierwszej próby na żywo zdjęcia HD wczytały się, a odczyt skorowidza w aplikacji nie powiódł się. W końcowym przebiegu odczyt działał po wydłużeniu limitu oczekiwania i sprawdzaniu metadanych po wczytaniu kafelków. WFS skorowidza odrzucił odczyt cross-origin. Używany WMS z HTML zwrócił poprawną odpowiedź w Edge.
7. Zakazane obszary — NIE. Scalono zatwierdzony PR #37. Bieżący PR pozostaje do odbioru.
8. Wartości sekretów i zmiennych środowiskowych pozostały poza zakresem pracy.
9. Daty i pokrycie poza trzema próbkami wymagają sprawdzenia dla wybranej lokalizacji.
10. Scenariusz ręczny i polecenie pełnego testu znajdują się w tym raporcie.
11. Po akceptacji pozostają raporty Gemini i końcowa regresja. Szacowany postęp to 80/102 punkty, około 78%.

```powershell
node scripts/imagery-browser-smoke.mjs --headed --browser "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"
```

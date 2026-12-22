# Statusy planu ogólnego w Analizie działki

**[FAKT]** Podgląd lokalny rozdziela plan projektowany, plan w trakcie przyjmowania oraz plan obowiązujący. Druga kategoria obejmuje również uchwalony plan przed wejściem w życie. Popup odróżnia datę wejścia w życie od początku wersji danych. [Opis statusów w Rejestrze Urbanistycznym](https://www.gov.pl/web/zagospodarowanieprzestrzenne/rejestr-urbanistyczny-najczestsze-pytania)

## Źródła i zapytania

Stary Analizator nieruchomości, rewizja a1aa39d, korzystał z WMS Rejestru Urbanistycznego w index.html:211 i z gminnego POG w index.html:261–269. Zachowano oba źródła. Różnice względem scalonego wydania Centrum 647d0e6 są poniżej.

| Odczyt | Stary front lub Centrum 647d0e6 | Centrum po zmianie |
|---|---|---|
| Mapa RU | GET https://rejestr-urbanistyczny.gov.pl/uslugi-sieciowe/wms-pog/ows, ustalenia w index.html:211 i planning-services.js:12–13 | Ten sam GetMap WMS 1.3.0, EPSG:4326, PNG 256 × 256 i bbox w kolejności szerokość, długość. Osobne LAYERS APP.POG.PrawnieWiazacyLubRealizowany, APP.POG.WTrakciePrzyjmowania i APP.POG.WOpracowaniu. |
| Szczegóły RU | Punktowy GetFeatureInfo dostępny dla obowiązującego POG Olsztyna, planning-layers.js:396–405 | Ten sam publiczny GET WMS 1.3.0, EPSG:4326, application/json, rozmiar 101 × 101, I=50, J=50, FEATURE_COUNT=8, środek ±0,00005°. Osobno akt i 13 warstw stref danego statusu. Działa z każdym kodem gminy. |
| Gminny WMS e-mapy | Gminne GetCapabilities i GetFeatureInfo, EPSG:2180 dla zapytania punktowego, w planning-services.js:95–109 | Te same GET-y, odpowiednio XML metadanych i text/xml dla punktu. Strefa trafia do właściwego statusu na podstawie atrybutu źródła. Bez jednoznacznego statusu aplikacja nie przypisuje strefy. |
| Gminne granice stref | Brak kopii statycznej | GET do /data/pog/281803.json.gz w tej samej domenie co aplikacja, bez parametrów. Zwarty zapis stref w WGS84 skompresowany gzipem (wcześniej GeoJSON). Kopia ładuje się na żądanie przy aktywnej warstwie. Pozostałe gminy korzystają z RU i dostępnego gminnego WMS. |

Kopia Gołdapi obejmuje 2 593 strefy całej gminy, bez geometrii działek i danych właściciela. Waży 562 050 bajtów. Źródłem jest GML z BIP, SHA-256 8253a799a508b7a0b0d4d38752914239fd996e88f749743dcd1905f7c5c1b76b, w układzie EPSG:2178. Konwersja do WGS84 zachowuje sześć miejsc dziesiętnych. Oficjalne daty pochodzą z uchwały LIII/342/2026, ogłoszonej 2 grudnia 2026 r. w poz. 4728. Dla gmin, które mają działające usługi, kopia nie jest wymagana. Jeżeli uchwała zostanie zmieniona, jej statyczną kopię trzeba odświeżyć. Popup podaje źródło i odsyła do BIP. [GML udostępniony przez Gołdap](https://bip.goldap.pl/etap-8-uchwalony-plan-ogolny.html) · [Dziennik Urzędowy](https://edzienniki.olsztyn.uw.gov.pl/legalact/2026/4728)

## Odbiór

- **[FAKT]** Edge z oknem na fiksturach. 13 asercji, w tym trzy statusy RU, wejście do modułu, zachowanie przełączników i widok 390 px.
- **[FAKT]** Edge w podglądzie lokalnym i przy publicznych odczytach GET. W Gołdapi widać strefę usługową 90SU na mapie. Popup zawiera uchwałę i datę wejścia w życie 17 grudnia 2026 r. Zrzut mapy do raportu wykrył warstwę POG.
- **[FAKT]** Edge z symulacją niedostępności Rejestru. Mapa, popup oraz obraz do raportu zachowały strefę z GML gminy. Obejrzano oba zrzuty. Na żywym Renderze nie wprowadzono zmiany.
- **[FAKT]** Testy Node obejmują URL-e oraz dopasowanie daty do wersji uchwały, przejście statusu w dniu wejścia w życie, awarię usług i pusty wynik.
- **[NIEZWERYFIKOWANE]** Pełne pokrycie gmin po stronie krajowych usług. Oficjalna kopia jest obecnie dostarczana dla Gołdapi. Pełnego pliku PDF działki nie generowano w tej próbie. Porównano obraz mapy używany przez eksport i jego oznaczenie warstwy.

Ręcznie otwórz Analizę działki, rozwiń Planowanie przestrzenne i włącz status odpowiadający dacie wejścia planu w życie. Kliknij wewnątrz strefy i sprawdź jej symbol, datę oraz źródło. Automatyczny scenariusz uruchom poleceniem node scripts/browser-smoke.mjs --headed --planning-layers --offline-planning --task pog-statusy.

Przy aktualizacji kopii przelicz oficjalny GML skryptem scripts/prepare-pog-snapshot.py z zainstalowanym pyproj i porównaj źródło oraz daty w planning-pog.js.

Pokrycie pozostałych gmin, daty i dodatkowe źródła opisuje [późniejszy raport](pog-pokrycie.md).

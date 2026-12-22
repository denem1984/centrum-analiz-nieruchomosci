# Statusy planu ogólnego w Analizie działki

**[FAKT]** Podgląd lokalny rozdziela plan projektowany, plan w trakcie przyjmowania oraz plan obowiązujący. Druga kategoria obejmuje również uchwalony plan przed wejściem w życie. Popup odróżnia datę wejścia w życie od początku wersji danych. [Opis statusów w Rejestrze Urbanistycznym](https://www.gov.pl/web/zagospodarowanieprzestrzenne/rejestr-urbanistyczny-najczestsze-pytania)

## Źródła i zapytania

Stary Analizator nieruchomości, rewizja a1aa39d, korzystał z WMS Rejestru Urbanistycznego w index.html:211 i z gminnego POG w index.html:261–269. Zachowano oba źródła. Różnice względem scalonego wydania Centrum 647d0e6 są poniżej.

| Odczyt | Stary front lub Centrum 647d0e6 | Centrum po zmianie |
|---|---|---|
| Mapa RU | GET https://rejestr-urbanistyczny.gov.pl/uslugi-sieciowe/wms-pog/ows, ustalenia w index.html:211 i planning-services.js:12–13 | Ten sam GetMap WMS 1.3.0, EPSG:4326, PNG 256 × 256 i bbox w kolejności szerokość, długość. Osobne LAYERS APP.POG.PrawnieWiazacyLubRealizowany, APP.POG.WTrakciePrzyjmowania i APP.POG.WOpracowaniu. |
| Szczegóły RU | Punktowy GetFeatureInfo dostępny dla obowiązującego POG Olsztyna, planning-layers.js:396–405 | Ten sam publiczny GET WMS 1.3.0, EPSG:4326, application/json, rozmiar 101 × 101, I=50, J=50, FEATURE_COUNT=8, środek ±0,00005°. Osobno akt i 13 warstw stref danego statusu. Działa z każdym kodem gminy. |
| Gminny WMS e-mapy | Gminne GetCapabilities i GetFeatureInfo, EPSG:2180 dla zapytania punktowego, w planning-services.js:95–109 | Te same GET-y, odpowiednio XML metadanych i text/xml dla punktu. Strefa trafia do właściwego statusu na podstawie atrybutu źródła. Bez jednoznacznego statusu aplikacja nie przypisuje strefy. |

Kopię stref Gołdapi, opisaną wcześniej w tym miejscu, usunięto 22.12.2026. Aplikacja korzysta tylko ze źródeł na żywo ([opis](pog-pokrycie.md)). Próby z kopią Gołdapi poniżej są historyczne.

## Odbiór

- **[FAKT]** Edge z oknem na fiksturach. 13 asercji, w tym trzy statusy RU, wejście do modułu, zachowanie przełączników i widok 390 px.
- **[FAKT]** Edge w podglądzie lokalnym i przy publicznych odczytach GET. W Gołdapi widać strefę usługową 90SU na mapie. Popup zawiera uchwałę i datę wejścia w życie 17 grudnia 2026 r. Zrzut mapy do raportu wykrył warstwę POG.
- **[FAKT]** Edge z symulacją niedostępności Rejestru. Mapa, popup oraz obraz do raportu zachowały strefę z GML gminy. Obejrzano oba zrzuty. Na żywym Renderze nie wprowadzono zmiany.
- **[FAKT]** Testy Node obejmują URL-e oraz dopasowanie daty do wersji uchwały, przejście statusu w dniu wejścia w życie, awarię usług i pusty wynik.
- **[NIEZWERYFIKOWANE]** Pełne pokrycie gmin po stronie krajowych usług. Pełnego pliku PDF działki nie generowano w tej próbie. Porównano obraz mapy używany przez eksport i jego oznaczenie warstwy.

Ręcznie otwórz Analizę działki, rozwiń Planowanie przestrzenne i włącz status odpowiadający dacie wejścia planu w życie. Kliknij wewnątrz strefy i sprawdź jej symbol, datę oraz źródło. Automatyczny scenariusz uruchom poleceniem node scripts/browser-smoke.mjs --headed --planning-layers --offline-planning --task pog-statusy.

Pokrycie pozostałych gmin, daty i dodatkowe źródła opisuje [późniejszy raport](pog-pokrycie.md).

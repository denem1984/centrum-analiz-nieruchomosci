# Mapa własności i oznaczenia MPZP w powiecie wrocławskim

1. **Status:** poprawka lokalna do odbioru.
2. **Kod:** baza `ca2a1b1`. [Gałąź i zmienione pliki](https://github.com/denem1984/centrum-analiz-nieruchomosci/compare/main...fix/dzialki-wlasnosc-oznaczenia).
3. **Zakres:** mapa własności, popup planowania, zapis obrazu do PDF, testy i lista hostów w lokalnym CSP.
4. **[FAKT]** W Bielanach Wrocławskich usługi krajowe zwróciły obrysy działek z pustymi grupami. WroSIP zwrócił grupę rejestrową, obraz i legendę. Krajowa odpowiedź MPZP zawierała akt, a powiatowy WMS uzupełnił symbol i przeznaczenie terenu.
5. **Dowody:** pełny zestaw `node --test scripts/*.test.mjs tests/*.test.mjs`, oba skany `scripts/check-no-secrets.mjs` i test w Edge z oknem. Edge uruchomił lokalną aplikację i widok testowy z rzeczywistymi, wcześniej zapisanymi odpowiedziami krajowymi. Na żywo wczytano 20 z 20 kafelków WroSIP, legendę i odpowiedź punktową. Obejrzano zrzuty obrysu, symbolu i opisu po przewinięciu tabeli. Zapis mapy sprawdzono na poziomie obrazu raportu i listy ostrzeżeń.
6. **[FAKT]** Serwis powiatu ogranicza odczyt danych i rastra z domeny Centrum. Symbol i opis można odczytać z rozwijanej tabeli powiatu, także otworzyć ją w osobnej karcie. Powiatowy raster pomija się przy zapisie PDF i podaje powód.
7. **Zakres operacyjny:** zmiany w Centrum. Bez zmiany usług i wdrażania.
8. **Dane:** scenariusze w repo mają fikcyjne identyfikatory. Wyniki szczegółowe i zrzuty są w ignorowanym katalogu lokalnym. Oba skany sekretów są częścią odbioru.
9. **Zasięg:** zapasowe źródło WroSIP obejmuje powiat wrocławski. Szukanie polskich nazw pól MPZP w tabelach WMS działa w całej aplikacji.
10. **Odbiór ręczny w Edge:** w Start wyszukaj działkę po pełnym identyfikatorze. W Analizie działki rozwiń „Infrastruktura i własność”, włącz mapę własności i sprawdź kolor w legendzie, niebieski obrys oraz status kafelków. Wyłącz mapę własności, włącz MPZP, kliknij wewnątrz działki i rozwiń „Symbol i przeznaczenie terenu w WroSIP”. Odczytaj kolumnę Identyfikatorterenu i przewiń tabelę do NAZWA_TERENU. Oczekiwane są wartości podane przy odbiorze lokalnym. W razie zapisu mapy własności sprawdź ostrzeżenie w PDF.
11. **Następny krok:** odbiór właściciela na lokalnym podglądzie.

## Porównanie żądań

Stary front w rewizji `a1aa39d` używał krajowej usługi własności oraz rysunku MPZP. Łącza i pozycje w starym froncie są w [macierzy](../docs/parity-dzialki.md) i [dokumentacji planowania](../docs/dzialki-planning.md). WroSIP jest nowym źródłem zapasowym Centrum. [Katalog usług powiatu](https://wrosip.pl/strona-glowna/wms-i-wfs-update/).

| Operacja | Stary front | Nowe żądanie Centrum |
| --- | --- | --- |
| Własność | Krajowe geometrie i grupy. | GET `https://serwis.wrosip.pl/gpservices/wroSIP_analiza_WMS/MapServer/WMSServer`, WMS 1.1.1, `GetMap`, `layers=0`, `styles=`, `srs=EPSG:4326`, `width=256&height=256`, `format=image/png&transparent=true`, BBOX z Leaflet. |
| Legenda własności | Legenda grup odpowiadająca krajowej warstwie. | GET pod tym samym adresem, `SERVICE=WMS&VERSION=1.1.1&REQUEST=GetLegendGraphic&LAYER=0&FORMAT=image%2Fpng`. Bez CRS i BBOX. |
| Dane planu w punkcie | Rysunek KIMPZP z `index.html:211` i odczyt punktowy opisany w macierzy. | GET `https://serwis.wrosip.pl/gpservices/wroSIP_MPZP_WMS/MapServer/WMSServer`, `SERVICE=WMS&VERSION=1.1.1&REQUEST=GetFeatureInfo&LAYERS=0&QUERY_LAYERS=0&SRS=EPSG:4326`, BBOX z buforem ±0,00005° wokół punktu, obraz odniesienia 101×101 i piksel (50, 50), `INFO_FORMAT=text/html&FEATURE_COUNT=8&FORMAT=image/png&STYLES=`. |

Test jednostkowy sprawdza dokładne adresy legendy i odczytu punktowego na danych fikcyjnych. Test przeglądarkowy weryfikuje pełną listę parametrów kafelka oraz odpowiedzi usług live.

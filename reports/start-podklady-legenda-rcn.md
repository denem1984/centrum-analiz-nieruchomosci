# Podkłady Start i legenda cen w raporcie RCN

## Odbiór lokalny

1. W [Starcie](http://127.0.0.1:8124/#/start) wybierz miejscowość lub działkę. Nad mapą zmień podkład z OpenStreetMap na mapę topograficzną, jasnoszarą i ortofotomapę archiwalną. Sprawdź obrys lub znacznik wyniku, widoczność wyboru roku przy archiwum oraz atrybucję. W RCN i Podobnych sprawdź dostępność dotychczasowych warstw tematycznych.
2. W [RCN](http://127.0.0.1:8124/#/rcn) wyszukaj transakcje, pobierz Word i otwórz rozdział z mapą rozmieszczenia transakcji. Pod podpisem mapy sprawdź wartości skali od niższej do wyższej. Przy transakcjach bez stawki legenda pokazuje odpowiadający im kolor. Sprawdź też Word z dołączoną analizą Ofert.

## Adresy i zakres

| Funkcja | Dotychczas | Centrum po zmianie |
|---|---|---|
| Podkłady Start | Pięć opcji wspólnych z mapami analitycznymi | Pięć dotychczasowych opcji oraz Esri World Topographic i Light Gray Canvas. Gray Base i Gray Reference tworzą jeden podkład. |
| Esri World Topographic | Brak | GET `https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}`. Web Mercator, raster JPEG. |
| Esri Light Gray Canvas | Brak | GET `https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}` i `https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Reference/MapServer/tile/{z}/{y}/{x}`. Web Mercator, JPEG podkładu i PNG nazw. |
| Word RCN | `static/app.js:2555–2559`, POST `/api/export_current.docx` z istniejącym JSON `{ records, params }` | Trasa i dane wejściowe pozostają identyczne. Centrum dopisuje legendę do otrzymanego DOCX. Skala odpowiada kolorom i progom generatora z `main.py:3799–3935` oraz `main.py:9834–9923` dla schematu zastępczego. |

Metadane Esri potwierdzają układ Web Mercator, a po jednym kafelku z każdego serwisu zwróciło obraz dla Olsztyna. Scenariusz Start przechwytuje pełne adresy żądań. Esri zapowiada wycofanie obu użytych map rastrowych w grudniu 2029 r. [Harmonogram Esri](https://www.esri.com/arcgis-blog/products/arcgis-living-atlas/announcements/sunsetting-legacy-basemaps).

Legenda objaśnia kolor punktu jako stawkę transakcyjną. Przelicza punkty odniesienia z tego samego zakresu co generator, uwzględnia jedną wspólną stawkę oraz brak stawki. Pojawia się przy dwóch rozpoznanych typach mapy generatora. Gdy raport nie ma mapy, nie dodaje pustej legendy. Mapa, podpis i legenda są połączone w układzie Worda.

```powershell
node scripts/start-browser-smoke.mjs --headed --browser "<ścieżka Edge>" --start-basemaps
node scripts/rcn-offers-report-smoke.mjs --headed --browser "<ścieżka Edge>" --task "start-podklady-legenda-rcn" --base-word "<wcześniej zapisany Word RCN>"
```

W teście z zapisanym Wordem kontrolne stawki są fikcyjne. Lokalny test nie wywołuje eksportu na działającym backendzie RCN.

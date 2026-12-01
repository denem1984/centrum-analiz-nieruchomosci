# Odbiór ortofotomapy archiwalnej

Stan na 1 grudnia 2026 r.

## Porównanie żądań

| Parametr | Stary front i Centrum przed poprawką | Centrum z poprawką |
|---|---|---|
| Adres WMS | `https://mapy.geoportal.gov.pl/wss/service/PZGIK/ORTO/WMS/StandardResolutionTime` | `StandardResolutionTime` dla 1995–2011, [`HighResolutionTime`](https://mapy.geoportal.gov.pl/wss/service/PZGIK/ORTO/WMS/HighResolutionTime?SERVICE=WMS&REQUEST=GetCapabilities) dla 2012–2025 |
| Warstwa | `Raster` | `Raster` dla 1995–2011, `Image` dla 2012–2025 |
| Metoda i format | GET GetMap, WMS 1.3.0, EPSG:3857, PNG, przezroczystość, styl `default` | Te same parametry |
| Czas | `2025-11-01` dla 2025, `<rok>-12-01` dla pozostałych lat | Te same daty |
| Skala | Kafelki także na widoku Polski | Kafelki HD od przybliżenia 14, z podpowiedzią wyświetlaną przy mniejszej skali |

[FAKT] Oba adresy są w [katalogu usług GUGiK](https://www.geoportal.gov.pl/pl/usluga/uslugi-przegladania-wms-i-wmts/). Stary front opisuje [dokumentacja Działek](../docs/dzialki-module.md#podkłady-i-kontrolki).

## Wyniki

- [FAKT] Archiwum standardowe zwróciło HTTP 404 dla GetCapabilities i trzech żądań GetMap dla Olsztyna z datami w latach 2015, 2023 i 2025.
- [FAKT] Archiwum HD zwróciło PNG ze zdjęciami w Olsztynie przy przybliżeniu 16 dla 2012, 2015, 2023 i 2025. Próbki dla lat 1995, 2004 i 2011 oraz dla widoku Polski były przezroczyste. Zdjęcia dla 2023 i 2025 różniły się. Aplikacja opisuje filtr jako „Stan na rok”, ponieważ GUGiK może zwrócić ten sam obraz dla różnych okresów.
- [FAKT] Edge wyświetlił w Starcie rzeczywiste zdjęcia Olsztyna dla 2025 i 2023. Dodatkowe pobranie jednego kafelka z użyciem CORS otrzymało HTTP 200. Test dotyczył odczytu kafelka.
- [FAKT] `node --test` przeszedł 220 testów, w tym start aplikacji z atrapą DOM. Scenariusz `--archive-orthophoto` w Edge sprawdził wybór roku, informację o potrzebnym przybliżeniu, komunikat dla starego źródła zwracającego 404 i zapytania do HD po przybliżeniu. Żądania w tym scenariuszu otrzymywały symulowane odpowiedzi.

## Odbiór ręczny

1. Uruchom `node scripts/serve.mjs --port 8124` i otwórz [Start](http://127.0.0.1:8124/#/start).
2. Wyszukaj Olsztyn i wybierz **Ortofotomapa archiwalna – GUGiK**. Przybliż mapę kilka razy przyciskiem „+” i przełącz rok z 2025 na 2023. Sprawdź, czy po wczytaniu widać zdjęcia obu okresów.
3. Przełącz na 2004. Jeśli archiwum standardowe nadal zwraca błąd, sprawdź komunikat. Wróć do nowszego roku, aby ponownie wyświetlić HD.
4. Powtórz wybór w [Działkach](http://127.0.0.1:8124/#/dzialki) dla swojej lokalizacji. Pokrycie zależy od miejsca, skali i wybranego roku.

Scenariusz powtarzalny w Edge:

```powershell
node scripts/start-browser-smoke.mjs --headed --browser 'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe' --archive-orthophoto
```

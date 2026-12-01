# Porównanie dwóch lat ortofotomapy

Stan na 1 grudnia 2026 r.

## Podkłady i daty

| Porównanie | Centrum przed zmianą | Centrum z porównaniem |
|---|---|---|
| Adres WMS | `https://mapy.geoportal.gov.pl/wss/service/PZGIK/ORTO/WMS/StandardResolutionTime` dla 1995–2011, `https://mapy.geoportal.gov.pl/wss/service/PZGIK/ORTO/WMS/HighResolutionTime` dla 2012–2025 | Każdy z dwóch roczników wybiera tę samą usługę według tej samej reguły |
| Żądanie | GET GetMap, WMS 1.3.0, EPSG:3857, PNG 256 × 256, przezroczystość, styl `default`, warstwa `Raster` lub `Image` | Te same parametry, osobny parametr `TIME` i obszar kafelka `BBOX` |
| Datowanie | Koniec wybranego okresu, `<rok>-12-01`, dla 2025 `2025-11-01` | Każda strona wyświetla stan na swój wybrany okres |

Poprzednią trasę z oryginalnego analizatora opisuje [raport archiwum](ortofotomapa-archiwalna.md). Scenariusz odbioru porównuje pełne adresy wysłane przez przeglądarkę. Panel z jednym separatorem ma funkcję analogiczną do opisanego przez Geo-System porównania dwóch okresów. [Panel e-mapy](https://geo-system.blogspot.com/2024/10/porownaj-archiwalne-ortofotomapy.html) · [Katalog GUGiK](https://www.geoportal.gov.pl/pl/usluga/uslugi-przegladania-wms-i-wmts/)

## Odbiór ręczny

1. W [Starcie](http://127.0.0.1:8124/#/start) wybierz Olsztyn albo działkę. Otwórz [Analizę działki](http://127.0.0.1:8124/#/dzialki) i przybliż mapę.
2. W **Podkładach mapowych** wybierz **Ortofotomapa archiwalna – GUGiK**. Poniżej zaznacz **Porównaj dwa lata** i wybierz roczniki, np. 2004 i 2023. Domyślnie po lewej jest 2011, po prawej 2025.
3. Przeciągnij separator, przesuń mapę i zbliż. Po ustawieniu fokusu na separatorze przesuń go strzałkami. Włącz obrysy działek lub MPZP, żeby zobaczyć je po obu stronach.
4. Dodaj widok do raportu PDF i sprawdź położenie podziału i opis obu okresów. Wyłącz porównanie, aby wrócić do widoku z jednym rokiem.

```powershell
node scripts/archive-comparison-smoke.mjs --headed --browser 'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'
node scripts/archive-comparison-smoke.mjs --headed --browser 'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe' --live
```

Wariant `--live` dopuszcza wyłącznie żądania GetMap obu roczników do istniejących usług GUGiK. Pozostałe źródła mapy są symulowane lub wstrzymane. Zdjęcia dla wybranych okresów zależą od lokalizacji i dostępności serwera.

## RAPORT dla kierownika

1. **Status:** WYKONANE lokalnie. Podgląd gotowy do odbioru.
2. **Repozytorium i gałąź:** Centrum, baza `e93ac25` → [`feat/porownanie-ortofotomap`](https://github.com/denem1984/centrum-analiz-nieruchomosci/commits/feat/porownanie-ortofotomap/).
3. **Zmienione pliki:** widok Analizy działki, wspólne opcje WMS, stan, eksport obrazu, testy i dokumentacja. [Diff](https://github.com/denem1984/centrum-analiz-nieruchomosci/compare/main...feat/porownanie-ortofotomap)
4. **Kryteria:** niezależny wybór dwóch roczników, separator myszą i klawiaturą, wspólne przesuwanie i zoom oraz powrót do jednego podkładu. Asercje Edge. W obrazie do PDF zweryfikowano kolory obu stron i zgodność położenia podziału.
5. **Komendy:** `node --test` 220/220 z testem startowym z atrapą DOM. Scenariusz Edge z atrapami i wariant `--live` przeszły. W udanym wariancie na żywo wykonano po 12 GET dla 2004 i 2023. Przed zapisaniem wyniku zarejestrowano 7 i 3 odpowiedzi 200 odpowiednio z archiwum standardowego i HD. Zrzuty obu wariantów obejrzano.
6. **[FAKT]** W pierwszym teście na żywo prawa strona nie wczytała obrazu w limicie czasu. Powtórzenie przy mniejszym widoku wyświetliło zdjęcia po obu stronach, z widocznymi brakami części kafelków. Błędy i ponowne wczytywanie są obsługiwane osobno po obu stronach.
7. **Zakazane obszary:** NIE. Brak wdrożeń i operacji zarządzania usługami.
8. **Sekrety:** Nie odczytano ani nie zapisano poświadczeń.
9. **Otwarte kwestie:** Odbiór użytkownika oraz dostępność każdego rocznika w wybranej lokalizacji.
10. **Test właściciela:** Scenariusz powyżej.
11. **Następny krok:** Odbiór lokalny przed decyzją o scaleniu.

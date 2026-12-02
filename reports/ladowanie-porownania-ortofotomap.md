# Ładowanie kafelków w porównaniu ortofotomap

Pomiar z 2 grudnia 2026 r.

## Diagnoza

Leaflet budował obie archiwalne warstwy na całą szerokość mapy. Separator przycinał gotowy obraz i nie miał wpływu na pobieranie. Przy widoku o wymiarach przeglądarki 980 × 730 i powiększeniu 16 aplikacja wysyłała po 12 żądań do każdej usługi. Zarejestrowano 2 odpowiedzi 200 dla widoku na 2004 i 3 dla widoku na 2023 do chwili zapisania wyniku. Na obu stronach były obrazy i luki. Wcześniejsze pomiary udokumentowały także kafelki bez odpowiedzi przez 26–35 s. [Pomiar poprzedniej wersji](porownanie-ortofotomap.md)

Przed poprawką porównanie czekało na zakończenie natywnego żądania obrazu, a ręczne ponowienie używało `redraw()` dla całej warstwy. W poprawionej wersji obie strony współdzielą kolejkę maksymalnie czterech żądań. Przy przesunięciu separatora kolejka dostaje odsłonięte kafelki. Próbę kończy odpowiedź lub limit 10 s. Po błędzie kolejka raz automatycznie ponawia widoczny kafelek po 1,5 s. Ręczne ponowienie obejmuje brakujące kafelki danej strony.

| Żądanie | Porównanie przed zmianą | Porównanie po zmianie |
|---|---|---|
| Adres archiwum | `https://mapy.geoportal.gov.pl/wss/service/PZGIK/ORTO/WMS/StandardResolutionTime` dla lat 1995–2011, `https://mapy.geoportal.gov.pl/wss/service/PZGIK/ORTO/WMS/HighResolutionTime` dla lat 2012–2025 | Te same adresy |
| Parametry | GET GetMap, WMS 1.3.0, EPSG:3857, PNG 256 × 256, przezroczystość, `STYLES=default`, `LAYERS=Raster` lub `Image`, `TIME` i `BBOX` | Te same parametry. Ponowienie używa tego samego URL |

Oryginalny front i wywołania archiwum opisuje [raport z poprawki archiwum](ortofotomapa-archiwalna.md). Asercje w Edge porównują pełny URL każdej próby. Dane oraz zasięg obrazów zależą od [usług GUGiK](https://www.geoportal.gov.pl/pl/usluga/uslugi-przegladania-wms-i-wmts/).

## Odbiór lokalny

1. W [Starcie](http://127.0.0.1:8124/#/start) wybierz Olsztyn. Otwórz [Analizę działki](http://127.0.0.1:8124/#/dzialki) i przybliż centrum miasta.
2. Wybierz **Ortofotomapa archiwalna – GUGiK**, włącz **Porównaj dwa lata** i ustaw 2004 po lewej oraz 2023 po prawej. Przesuń separator. Odsłonięta część dołączy do kolejki.
3. Jeśli pojawi się przycisk ponawiania, kliknij go. Obrazy wczytane wcześniej powinny pozostać na mapie.

```powershell
node scripts/archive-comparison-smoke.mjs --headed --browser 'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'
node scripts/archive-comparison-smoke.mjs --headed --browser 'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe' --live
```

## RAPORT dla kierownika

1. **Status:** WYKONANE lokalnie. Podgląd jest gotowy do odbioru.
2. **Repozytorium i gałąź:** Centrum, baza `541d6ad` → [`fix/ladowanie-porownania-ortofotomap`](https://github.com/denem1984/centrum-analiz-nieruchomosci/commits/fix/ladowanie-porownania-ortofotomap/).
3. **Zmienione pliki:** Kolejka obrazów, sterownik porównania, status, widok, smoke i dokumentacja. [Diff](https://github.com/denem1984/centrum-analiz-nieruchomosci/compare/main...fix/ladowanie-porownania-ortofotomap)
4. **Kryteria:** Pominięcie zasłoniętych kafelków, automatyczne ponowienie po przekroczeniu czasu i ręczne ponowienie pojedynczego brakującego kafelka. Testy Edge potwierdzają też działanie separatora i zapisu obrazu do PDF.
5. **Komendy:** `node --test` 220/220 z testem startowym DOM. Test Edge z atrapami odzyskał kafelek przy drugiej próbie po zawieszeniu. Inny kafelek zwrócił dwa błędy, a kliknięcie ponowienia odtworzyło tylko ten kafelek. W scenariuszu `--live` po poprawce wysłano 11 GET do chwili zakończenia pomiaru, 4 standardowe i 7 HD. Otrzymano 7 odpowiedzi 200 i pokazano rzeczywiste zdjęcia po obu stronach. Odpowiednie lokalne zasoby zwróciły HTTP 200.
6. **[FAKT]** W pomiarze odpowiedzi GUGiK były niekompletne zarówno przed zmianą, jak i po niej. Próby zakończono po wykonaniu sprawdzenia interfejsu. Wynik potwierdza ograniczenie ruchu oraz wyświetlenie obu okresów w próbce, a kompletność każdej lokalizacji nadal zależy od źródła.
7. **Zakazane obszary:** NIE. Brak wdrożeń i operacji zarządzania usługami.
8. **Sekrety:** Nie odczytano ani nie zapisano poświadczeń.
9. **Otwarte kwestie:** Stabilność i kompletność odpowiedzi archiwów GUGiK dla wybranego obszaru.
10. **Test właściciela:** Scenariusz odbioru powyżej.
11. **Następny krok:** Odbiór w lokalnej wersji przed decyzją o scaleniu.

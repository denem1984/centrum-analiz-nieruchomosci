# Ortofotomapa wysokiej rozdzielczości w PDF

## Przyczyna i poprawka

[FAKT] Widok mapy pobierał obrazy GUGiK HD w zwykłym trybie obrazów. Przy zapisie aplikacja ponownie otwierała te same URL-e z CORS, żeby móc odczytać piksele. W kontrolowanym teście Edge wszystkie 20 kafelków było już widocznych. Blokada jednego powtórnego odczytu zostawiła dziurę w raporcie i ostrzeżenie o niepełnym obrazie.

Kafelki HD są teraz pobierane od razu z CORS. Raport używa istniejących obrazów i pomija przejściową przezroczystość animacji pojawiania się gotowego kafelka. Gotowy, całkowicie przezroczysty PNG oznaczamy jako kafelek bez obrazu. Nadal obowiązuje istniejące oczekiwanie na warstwy przed zapisem. [Dlaczego odczyt obrazu wymaga CORS](https://developer.mozilla.org/en-US/docs/Web/HTML/How_to/CORS_enabled_image).

| Operacja | Wcześniej | Po zmianie |
|---|---|---|
| Podkład HD w Centrum | WMS `HighResolution`, GET `GetMap`, WMS 1.1.1, `Raster`, EPSG:3857, PNG i przezroczystość. BBOX i rozmiar wyznacza Leaflet. | Dokładnie ten sam adres i zestaw parametrów. Przeglądarka pobiera obraz od razu w trybie CORS. Zgodność konfiguracji sprawdza `tests/imagery.test.mjs`, a zapytania i liczbę odczytów kontroluje Edge. |
| Zapis widoku HD | Drugie otwarcie tych samych URL-i mogło ponownie pobierać kafelki. | Gotowe obrazy z mapy trafiają bezpośrednio do raportu. |
| Stary Analizator nieruchomości | `a1aa39d`, `index.html:177,211`, Esri i archiwalna ortofotomapa. Bieżące HD dodano w Centrum. | Pozostaje istniejący WMS GUGiK HD. [Historia podkładu](m4b4-ortofotomapa.md). |

## Wyniki

- **Przed**: 20/20 na mapie, 20 odczytów podczas zapisu. Zablokowany powtórny odczyt zostawił jasny prostokąt w PDF. **Po**: 20/20 w teście z atrapą, 0 odczytów podczas zapisu. Obejrzano obie wyrenderowane strony i porównano piksel w miejscu, w którym wcześniej była luka.
- **Olsztyn, rzeczywiste zdjęcie GUGiK**: 16/16 kafelków z pikselami obrazu. Wszystkie odpowiedzi HTTP 200 w PNG pozwalały przeglądarce użyć obrazu w PDF. Kliknięcie zapisu wykonało 0 dodatkowych odczytów. Wyrenderowano i obejrzano stronę A4 z pełnym kadrem, skalą i podpisem źródła.
- **Ruciane-Nida, badany kadr**: WMS zwrócił pliki PNG bez widocznego zdjęcia. To odrębne od błędu podczas zapisu. Porównano pusty widok i pusty PDF, a niezależna próbka miała kanał alfa równy zero. Końcowy test pikseli na fiksturze wymusił pojedynczy transparentny PNG/canvas i potwierdził ostrzeżenie o jednym kafelku. Test sprawdził także kolor wczytanego kafelka przy animacji zatrzymanej na przezroczystości 0.
- `node --test`: **280/280**, w tym start z atrapą DOM i zapis porównania archiwalnego. Cztery uruchomienia Edge z oknem. Publiczna próba wykonała 36 GET w przeglądarce i 5 dodatkowych próbek GET WMS. W pozostałych scenariuszach użyto atrap.

## Odtworzenie

`node scripts/ortho-pdf-smoke.mjs "<ścieżka do Edge>" fixture` uruchamia test z kontrolowaną odpowiedzią. Dodaj `live Olsztyn`, aby użyć rzeczywistego HD w publicznym punkcie. Dowody i wspólny licznik testu pozostają w `.local-results/ortho-pdf/`.

Lokalnie przejdź do **Analizy działki**, przybliż Olsztyn do poziomu 19 i w **Podkładach mapowych** wybierz **Ortofotomapa GUGiK – wysoka rozdzielczość**. Gdy pojawi się zdjęcie, wybierz **Dodaj widok mapy do raportu** i **Pobierz PDF**. Porównaj kadr na mapie z treścią strony PDF.

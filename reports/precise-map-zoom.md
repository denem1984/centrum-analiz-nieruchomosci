# Precyzyjny zoom map

Po akceptacji właściciela scalono [PR #54](https://github.com/denem1984/centrum-analiz-nieruchomosci/pull/54) jako `0147000`. W Starcie, Działkach, RCN i Podobnych zwykły scroll uruchamia standardowy zoom Leaflet. **Shift + scroll** zmienia skalę wokół kursora w krokach po 0,1. Drobne delty sumują się w obrębie gestu, a zakres zoomu ogranicza mapa. W Działkach precyzyjne przyciski i suwak nadal są dostępne w panelu.

## Wyniki końcowej próby Edge

| Mapa | Przybliżenie zwykłym scrollem | Zmiana skali z Shiftem w obu kierunkach | Odchylenie punktu pod kursorem |
|---|---:|---:|---:|
| Start | 0,8 | +0,1 / −0,1 | 0,74 px |
| Działki | 0,8 | +0,1 / −0,1 | 0,98 px |
| RCN | 0,8 | +0,1 / −0,1 | 0,34 px |
| Podobne | 0,8 | +0,1 / −0,1 | 0,35 px |

Scenariusz wysłał zdarzenia rolki przez Edge. Sprawdził normalny zoom w obu kierunkach, brak przewinięcia strony przy rolce nad mapą, normalne przewijanie poza mapą, maksymalną skalę i składanie krótkich zdarzeń. Żądania usług obsługiwały atrapy. Zmiana używa istniejących źródeł i parametrów warstw. Dotychczasowe adresy i testy URL opisuje [raport map i wspólnych warstw](shared-maps-layout-a.md#porównanie-źródeł-map).

## RAPORT dla kierownika

1. Status — WYKONANE. Precyzyjny zoom jest gotowy do ręcznego odbioru.
2. `denem1984/centrum-analiz-nieruchomosci`, gałąź `feat/precise-map-zoom`, baza `0147000a7badce80987b06d83707a6a8902a8413`, implementacja `6dc14a393aa8258354d39d69f4d53294ff69d4bc`. [Gałąź, aktualny SHA i PR](https://github.com/denem1984/centrum-analiz-nieruchomosci/compare/main...feat/precise-map-zoom).
3. Commit implementacji zmienił 11 plików, +273/−14. Obejmuje wspólną obsługę rolki, podłączenie czterech map i testy. [Pełna lista plików i linii](https://github.com/denem1984/centrum-analiz-nieruchomosci/compare/0147000...feat/precise-map-zoom).
4. Kryteria — zwykły scroll na czterech mapach TAK, precyzyjne przybliżanie i oddalanie z Shiftem TAK, zachowanie punktu pod kursorem TAK. Testy obejmują limity i demontaż widoku.
5. `node --test --test-concurrency=1 --test-reporter=spec scripts/*.test.mjs tests/*.test.mjs` — 212/212 w 4,23 s, w tym start z atrapą DOM. `node scripts/start-browser-smoke.mjs --headed --browser "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe" --precise-zoom` — trzy przebiegi PASS. Obejrzano zrzuty. `node --check scripts/start-browser-smoke.mjs` i `git diff --cached --check` — PASS. Podgląd i plik zoomu zwróciły HTTP 200. Skan plików przeszedł przed zapisem implementacji.
6. [FAKT] Testy przeglądarkowe użyły zdarzeń rolki z CDP i atrap usług. Wysłano 0 żądań do usług zewnętrznych. Wielkość kroku zwykłego zoomu zależy od ruchu rolki. Kroki z Shiftem stosują nowy widok w bieżącej klatce, bez przejścia animowanego kafli. Płynność sprzętowego gładzika pozostaje do ręcznej próby.
7. Zakazane obszary — NIE. Scalono wyłącznie zaakceptowany PR #54. Zmiany tego etapu są w otwartym PR. Wdrożenia nie wykonywano.
8. Sekretów ani wartości zmiennych środowiskowych nie odczytano ani nie zapisano.
9. Do odbioru pozostała próba fizyczną myszą lub gładzikiem z rzeczywistym podkładem i warstwami.
10. [Podgląd lokalny](http://127.0.0.1:8092/#/start). Ustawić kursor przy krawędzi budynku albo działki. Przewinąć raz w obie strony, a potem powtórzyć z Shiftem. Wykonać tę próbę także w Działkach, RCN i Podobnych. W Działkach można porównać wartość z suwakiem w panelu.
11. Po akceptacji przejść do końcowego odbioru z rzeczywistymi warstwami. Postęp **89,8% (92,5/103 pkt)**.

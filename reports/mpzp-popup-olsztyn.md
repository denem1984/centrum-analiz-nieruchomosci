# MPZP w Olsztynie — ratusz i Dworzec Główny

| Punkt | Odczyty usług | Wynik w Edge po poprawce |
|---|---|---|
| Ratusz, pl. Jana Pawła II 1 | KIMPZP, gminny WMS i RU zwróciły puste wyniki punktowe. Rysunki planów są widoczne w sąsiedztwie. | Popup informuje, że WMS miasta nie wskazał planu w klikniętym punkcie. Widoczne jest odwołanie do punktu w Geoportalu. 4/4 kafelki, rysunki z KIMPZP i WMS gminy. |
| Dworzec Główny i okolice | KIMPZP zwrócił pustą odpowiedź. RU udostępnia metadane planu. Gminny WMS udostępnia także uchwałę i przeznaczenie terenu. | Popup pokazał MPZP części Śródmieścia w rejonie Dworca Głównego, uchwałę XLVI/757/13 z 18 listopada 2013, symbol 3U i przeznaczenie usługowe w punkcie kliknięcia oraz link do danych planu. Punktowy odczyt wykonany kilka metrów dalej zwrócił 2KDZ. |

[FAKT] Wcześniejszy popup mógł zakończyć wyszukiwanie na metadanych RU, zanim dotarł do gminnego WMS. Parser uznawał też standardową pustą stronę ArcGIS WMS za nierozpoznaną odpowiedź. Próba audytowa dodatkowo nie przepuszczała części tras planowania. Obecny test pozwala na publiczne trasy WMS miasta i porównuje przeznaczenie wyświetlone w popupie z odpowiedzią dla faktycznego kliknięcia.

[FAKT] Dla planu dworca WMS miasta podaje 5 lutego 2014, a wcześniejszy odczyt RU podawał 6 lutego 2014. Popup oznacza pole datą według WMS gminy. [Uchwała w BIP Olsztyna](https://bip.olsztyn.eu/1627/63.-miejscowy-plan-zagospodarowania-przestrzennego-srodmiescie-dworzec-glowny.html) · [Karta aktu w RU](https://rejestr-urbanistyczny.gov.pl/published/details/mpzp/2574)

## Kontrakty odczytów

Poprawka używa istniejących adresów i parametrów modułu. Zmienia kolejność zapytań i dopuszcza udokumentowane zapytania do miejskiego WMS w kontrolowanym teście Edge.

| Funkcja | Poprzedni front Centrum w `d8fa072` | Obecny front i dowód |
|---|---|---|
| Punkt krajowy | `planning-services.js` — GET KIMPZP GetFeatureInfo, WMS 1.1.1, EPSG:4326, HTML. | Bez zmiany adresu. Jeżeli odpowiedź nie zawiera przeznaczenia, popup może ją uzupełnić wynikiem z gminy. |
| Punkt gminny | `mpzp-municipal.js` — odczyt katalogu EZiUDP i WMS zarejestrowanego przez gminę. Olsztyn ogłasza warstwy `LU.ZoningElement,LU.SpatialPlan`. GET GetFeatureInfo, WMS 1.1.1, EPSG:4326, 101 × 101, piksel 50/50, HTML. | Wczesny odczyt przed samymi metadanymi RU. Pełny adres i odrzucanie nadmiarowych parametrów sprawdza `scripts/planning-allowlist.test.mjs`. |
| Dane RU i działki | `planning-services.js` — istniejące GET, publiczny WMS RU w EPSG:4326 i JSON. | RU pozostaje źródłem zapasowym po wyniku bez przeznaczenia. Odczyt szczegółów działki odbywa się równolegle. |

[Rejestr usług GUGiK](https://mapy.geoportal.gov.pl/wss/ext/EZiUDP) · [Macierz starego Analizatora i Centrum](../docs/dzialki-planning.md)

## Raport dla kierownika

1. **Stan** — poprawka lokalna po dwóch zaliczonych próbach Edge w rzeczywistej aplikacji.
2. **Rewizja** — Centrum, baza `d8fa072`, gałąź `fix/mpzp-popup-olsztyn`. [Różnice i testy](https://github.com/denem1984/centrum-analiz-nieruchomosci/compare/main...fix/mpzp-popup-olsztyn)
3. **Zmiana** — parser pustej odpowiedzi ArcGIS, kolejność źródeł, treść popupu, testy logiki i scenariusz przeglądarkowy.
4. **Dowody** — 249/249 w 4,33 s, w tym start z atrapą DOM. Edge z oknem zaliczył ratusz i dworzec. Obejrzano oba zrzuty, z pełnymi popupami i rysunkiem w tych widokach. Podgląd i zmienione moduły zwróciły HTTP 200.
5. **Powtórka** — `node scripts/m10-planning-similar.mjs --headed --browser "<ścieżka do Edge>" --live-public-get --olsztyn-mpzp`. [Podgląd z CSP Report-Only](http://127.0.0.1:8152/#/start)
6. **Ograniczenia** — podkład w smoke jest neutralny, MPZP pochodzi z rzeczywistych usług. Przy szerszym widoku dworca cztery krajowe obrazy zawierały rysunek, ale panel wskazał częściowe uzupełnienie źródeł gminnych. Ocena punktowa nie oznacza potwierdzenia pokrycia całej dzielnicy.
7. **Zakres operacji** — odczyty GET do istniejących publicznych usług. Bez zmian usług produkcyjnych i bez wdrożenia. Zużyto cztery starty Edge, w tym jedną nieudaną próbę uruchomienia CDP. Wyniki i liczniki są poza repozytorium.
8. **Dane** — użyto publicznych punktów kontrolnych. Nie odczytano ani nie zapisano sekretów.
9. **Otwarte kwestie** — różnica daty wejścia w życie planu dworca w źródłach jest opisana przy wynikach.
10. **Test ręczny** — w Starcie wyszukaj Olsztyn i pl. Jana Pawła II 1. W Analizie działki rozwiń „Planowanie przestrzenne”, włącz MPZP i kliknij punkt ratusza. Przy Dworcu Głównym kliknij obszar w obrębie planu, np. w pobliżu 53.78445, 20.49690. Sprawdź numer uchwały i symbol terenu.
11. **Dalszy krok** — odbiór właściciela.

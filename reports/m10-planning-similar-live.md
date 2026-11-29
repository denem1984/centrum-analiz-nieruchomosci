# M10 — Działki i Podobne na rzeczywistych danych

Próba lokalna w Edge z oknem, 1280 × 900 px. Punktem odniesienia był olsztyński ratusz przy pl. Jana Pawła II 1. Do porównania użyto adresów dwóch publicznych instytucji i działki wskazanej przez KIEG w punkcie testowym. Po zgodzie właściciela przeglądarka wykonała ograniczone GET-y do publicznych usług używanych przez oba moduły. Podkład zastąpiono neutralnymi kafelkami, żeby osobno mierzyć piksele żywych warstw planowania. [Adres ratusza w BIP](https://bip.olsztyn.eu/715/ku-ua-04-zaswiadczenie-z-miejscowego-planu-zagospodarowania-przestrzennego-lub-ze-studium-uwarunkowan-i-kierunkow-zagospodarowania-przestrzennego.html) · [Muzeum](https://muzeum.olsztyn.pl/8376%2Ckontakt.html) · [Teatr](https://teatr.olsztyn.pl/deklaracja-dostepnosci/)

## Działki

| Sprawdzenie | Wynik dla testowanego widoku i punktu |
|---|---|
| MPZP na mapie | 4/4 rzeczywiste kafelki KIMPZP zawierały rysunek. |
| MPZP w oknie po kliknięciu | KIEG wskazał działkę. Gminne wyszukiwanie, wyszukiwanie w Rejestrze Urbanistycznym i szczegóły działki zwróciły HTTP 200, ale bez szczegółów MPZP dla punktu. Okno wyjaśniło różnicę między obrazem a szczegółami i podało link do Geoportalu. |
| Uchwalony POG z Rejestru Urbanistycznego | W przebiegu 3 otrzymano 25/25 obrazów, dwa zawierały rysunek. W przebiegu 4 otrzymano 15/25 obrazów, dwa zawierały rysunek, a jedno żądanie dostało HTTP 503. Miasto potwierdza uchwałę XXVI/373/26 z 27 maja 2026 r. [Uchwalony plan ogólny miasta w BIP](https://bip.olsztyn.eu/3117/9721_plan-ogolny-miasta-olsztyna-etap-uchwalony.html) |
| Uzupełnienie i popup uchwalonego POG z e-mapy | W każdym z ostatnich trzech przebiegów dwa odczyty `GetCapabilities` dla Olsztyna dostały HTTP 404, a przeglądarka zablokowała odczyt przez CORS. Mapa oznaczyła uzupełnienie jako niepełne, a popup pokazał błąd i przycisk ponowienia. Raster z Rejestru Urbanistycznego był widoczny. |
| Projektowany POG z Rejestru Urbanistycznego | W przebiegu 3 otrzymano 25/25 przezroczystych obrazów. W przebiegu 4 kompletność spadła do 6/25, a dwie odpowiedzi miały HTTP 503. Otrzymane obrazy nie zawierały rysunku w testowanym widoku. [Opis warstw Rejestru Urbanistycznego](https://www.gov.pl/web/gugik/nowe-uslugi-w-geoportalu--rejestr-urbanistyczny) |
| Projektowany POG z GUGiK | 25/25 kafelków zawierało rysunek. Popup zwrócił strefę `92SU`, symbol `SU` i status „w trakcie przyjmowania” z warstwy projektów. Uchwała wymieniona w BIP dotyczy uchwalonego planu ogólnego. [Opis projektowanych planów ogólnych GUGiK](https://www.gov.pl/web/gugik/projektowane-plany-ogolne-gmin-pog-w-serwisie-wwwgeoportalgovpl) |

Powyższe wyniki pokazują zachowanie w jednym widoku. Wcześniejsza rzeczywista próba w Pile uzyskała zarówno szczegóły MPZP, jak i dane gminnego POG. [Wyniki M4d.2](../docs/dzialki-planning.md#wyniki)

## Podobne

| Nieruchomość porównawcza | Odległość od ratusza |
|---|---:|
| Muzeum, Zamkowa 2 | 364 m |
| Teatr, 1 Maja 4 | 168 m |
| Działka wskazana przez KIEG przy ratuszu | 37 m |

UUG odpowiedział HTTP 200 dla wszystkich trzech adresów. Oba formularze porównawcze zwróciły listę kandydatów. Wskazano wyniki o zgodnych kodach miejscowości, ulicy i numerze. Backend Podobnych zwrócił HTTP 200 dla powiatu, gminy, obrębu i działki. Odpowiedź ULDK zawierała dokładny identyfikator i geometrię. Każdą z trzech odległości w linii prostej sprawdzono osobnym obliczeniem Haversine’a. Po włączeniu „Linie i odległości” oraz „Adres lub działka” sprawdzono cztery markery i trzy etykiety odległości. Na zrzucie część etykiet nachodzi na siebie w tym zagęszczeniu punktów. Próba nie obejmowała cen ani dat transakcji.

## Stary front vs nowa aplikacja

Porównano kontrakty obu frontów w kodzie. Próbę sieciową wykonano z Centrum. Tabele źródłowe podają pełne adresy, parametry, rewizje i linie. [Działki](../docs/dzialki-planning.md#stary-front-vs-nowa-aplikacja--żądania) · [Podobne](../docs/parity-podobne.md#żądania-http)

| Funkcja | Stary front | Centrum i test URL |
|---|---|---|
| MPZP i POG, rysunek | Działki, `index.html:211,242–269`. KIMPZP GetMap WMS 1.1.1 EPSG:3857, oba warianty w RU GetMap 1.3.0 EPSG:4326, projekt GUGiK GetMap 1.3.0 EPSG:3857, uzupełnienie e-mapa GetMap 1.1.1 EPSG:2180. Odpowiedzi PNG. | Te same publiczne punkty końcowe i warstwy. Pełne URL-e sprawdzają `tests/dzialki-planning.test.mjs` i `scripts/planning-allowlist.test.mjs`. W próbie e-mapy żądanie mapy nie nastąpiło po nieudanym GetCapabilities. |
| MPZP i POG, szczegóły | Działki, `index.html:219–225,270–349,710–736`. `/api/mpzp-gmina-info`, `/api/mpzp-info`, `/api/dzinfo` zwracają JSON. GetCapabilities gminnego WMS zwraca XML, GetFeatureInfo projektu GUGiK zwraca HTML. | Te same trasy i parametry sprawdza `tests/dzialki-planning.test.mjs`. W Edge wszystkie trzy GET-y MPZP oraz GetFeatureInfo GUGiK zwróciły 200. GetCapabilities gminy wróciło z 404/CORS, więc nie potwierdzono odczytu szczegółów z gminnego WMS. |
| Powiat, gmina, obręb i działka | Podobne, `index.html:367–387,487–505,554–613`. `/api/prg/1/query`, `/api/prg/0/query`, `/api/regions` zwracają JSON. `/api/uldk` zwraca tekst z geometrią WKT w EPSG:4326. | Te same cztery trasy. Próba dopuszcza pełne URL-e z parametrami powiatu, gminy i dokładnego ID działki. Wszystkie cztery odpowiedzi HTTP 200. |
| Adres | Podobne, `index.html:629–631`. Nominatim, JSON ze współrzędnymi w EPSG:4326. | Zgodnie z D40, GET `https://services.gugik.gov.pl/uug/?request=GetAddress&address=…`, JSON ze współrzędnymi w EPSG:2180. Próba dopuszcza dokładne URL-e publicznych adresów i kontroluje zgodność przekodowanego punktu z obliczoną odległością. |

## Odtworzenie

W [lokalnym podglądzie](http://127.0.0.1:8092/#/start) wybierz z list w Starcie Olsztyn, pl. Jana Pawła II 1. W Działkach włącz pojedynczo MPZP, uchwalony POG i oba źródła projektowanego POG. Kliknij punkt ratusza i porównaj sekcje okna oraz stany warstw. W Podobnych wpisz oba adresy z tabeli, wskaż prawidłowe pozycje z list i włącz linie oraz etykiety. Dla próby działki użyj identyfikatora wskazanego przez Działki w tym samym punkcie. Dostępność i treść usług mogą się zmienić.

Automat z ograniczonymi publicznymi GET-ami, do uruchomienia przez właściciela na stanowisku z dostępnym budżetem próby:

```powershell
node scripts/m10-planning-similar.mjs --headed --browser 'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe' --live-public-get
```

Trwały budżet to cztery starty Edge na zadanie. Wykorzystano 4/4. Przebiegi 1–3 pozwoliły poprawić w skrypcie wybór kandydata UUG, oczekiwanie na kafelki i włączenie etykiet. Przebieg 4 wykonał wszystkie trzy scenariusze i wykazał opisane braki usług. Obejrzano oba zrzuty końcowe. Zrzuty oraz odpowiedzi testowe pozostały w ignorowanym katalogu `.local-results/m10-planning-similar/`.

## RAPORT dla kierownika

1. Status — CZĘŚCIOWO. Zaplanowane próby wykonano. Szczegóły MPZP i uzupełnienie gminnego POG są niedostępne w testowanym punkcie.
2. Repozytorium `denem1984/centrum-analiz-nieruchomosci`, gałąź `docs/m10-planning-similar-live`, od `7b9e962efcbc48a916ef061ead0788ccef2b4e22` do SHA gałęzi w [porównaniu i odnośniku do PR](https://github.com/denem1984/centrum-analiz-nieruchomosci/compare/main...docs/m10-planning-similar-live).
3. Zmienione pliki — `scripts/m10-planning-similar.mjs` (+383/−0), ten raport (+63/−0), `docs/PROJECT_STATE.md` (+8/−6), `IMPLEMENTATION_PLAN.md` (+2/−2).
4. Kryteria — MPZP, uchwalony POG z RU i projekt GUGiK na mapie TAK. Szczegóły MPZP oraz gminnego POG NIE, z dowodami HTTP i stanami popupu powyżej. Projekt RU zwrócił przezroczyste obrazy i okresowo HTTP 503. Dwa adresy, działka, odległości, markery i etykiety w Podobnych TAK.
5. Polecenia — powyższy scenariusz Edge 4 razy, w końcowej próbie wykonane 3/3 scenariusze. `node --test --test-reporter=spec scripts/*.test.mjs tests/*.test.mjs` 206/206 z lokalnym loopbackiem, w tym start Działek z atrapą DOM. `node --check scripts/m10-planning-similar.mjs` oraz `git diff --check` poprawne. GET strony lokalnej i plików `planning-layers.js` oraz `podobne/index.js` po 200.
6. Odstępstwa i założenia — [FAKT] neutralny podkład, rzeczywiste warstwy tematyczne i odczyty publiczne, pojedynczy widok w Olsztynie. [HIP] dostępność usług i nagłówki mogą się różnić dla innych gmin i docelowego adresu. Brak pełnej próby z tego adresu.
7. Dotknięto zakazanych obszarów? NIE. Brak wdrożeń, operacji administracyjnych i zapisów w repozytoriach źródłowych.
8. Sekrety — żadnych nie odczytano ani nie zapisano. Wyniki przeglądarki i zrzuty są lokalne.
9. Otwarte kwestie — źródło szczegółów MPZP i gminnego POG w Olsztynie, okresowe 503 Rejestru Urbanistycznego oraz nakładanie etykiet przy bliskich punktach w Podobnych.
10. Test ręczny właściciela — opis w sekcji „Odtworzenie”.
11. Następny krok po akceptacji — ustalić zakres poprawki obsługi gminnego POG i MPZP, a później wykonać odbiór z docelowego adresu i sprawdzić Oferty z pięcioma źródłami. Szacunek ukończenia projektu wynosi 82/93 pkt, około 88%.

# DECISIONS.md — decyzje i kwestie otwarte

**Data aktualizacji:** 2026-10-26. Ustalenia właściciela z tej daty mają pierwszeństwo przed starszymi zapisami.

## D1 — Źródło danych RCN (2026-10-27)

- **Status:** rozstrzygnięte; potwierdzone przez właściciela.
- **Decyzja:** `źródło danych RCN = r2_parquet` [FAKT: odczyt właściciela z panelu 2026-10-27]. To niesekretna wartość trybu.
- **Wpływ architektury:** moduł RCN planuje się i porównuje z danymi Parquet w R2. Szczegóły pomiaru znajdują się w CONFIG.md.

## D2 — Wspólny słownik lokalizacji (2026-10-27)

- **Status:** katalogi zweryfikowane w M3b na pełnym archiwum GUS z 2026-07-17. Wspólne wyszukiwanie i podłączenie modułów zaplanowano w M3c zgodnie z D39.
- **Decyzja:** [FAKT z kodu] RCN ładuje SIMC z cache, a przy jego braku pobiera SIMC i TERC, z małym `teryt_places.csv` jako fallback. Kod zwraca TERYT gminy i SIMC miejscowości; szczegóły i ograniczenia próbek zapisano w reports/m1c-d2-simc.md.
- **Wpływ architektury:** TERC identyfikuje jednostkę administracyjną, SIMC miejscowość, a para SIMC i ULIC ulicę w danej miejscowości. Kody zachowujemy jako tekst. Wyniki o tej samej nazwie rozróżniamy kodem, rodzajem i położeniem administracyjnym. Obręby ewidencyjne pozostają danymi PRG/ULDK. [Wyniki M3b](reports/m3b-location-dictionaries.md).

## D3 — Miejsce aplikacji (2026-10-26)

- **Status:** rozstrzygnięte; NIEBLOKUJĄCE.
- **Decyzja:** Centrum Analiz Nieruchomości jest samodzielną aplikacją, poza portalem i panelem denem.pl. Nie modyfikujemy repozytorium denem1984/denem.
- **Wpływ architektury:** wcześniejszy wariant powłoki w panelu został odrzucony; sprawdzanie kodu panelu nie jest warunkiem startu.

## D4 — Sposób otwierania modułów (2026-10-26)

- **Status:** rozstrzygnięte dla planowanej architektury; NIEBLOKUJĄCE.
- **Decyzja:** moduły są natywnymi zakładkami aplikacji, a integracja odbywa się przez bezpośrednie wywołania API. Nie zakładamy iframe.
- **Wpływ architektury:** kontrola nagłówków pod kątem osadzania nie jest wymagana. D4 wraca tylko wtedy, gdy właściciel ponownie rozważy iframe.

## D5 — Brak logowania (2026-11-27)

- **Status:** rozstrzygnięte przez właściciela 2026-11-27.
- **Decyzja:** „w ogóle nie będzie logowania do aplikacji”. Brak logowania dotyczy całej aplikacji i wszystkich etapów. Nie przenosić bramek dostępu starych frontów.
- **Wniosek techniczny:** [FAKT: pomiar właściciela 2026-10-27] preflight Ofert, Działek i Podobnych nie dopuszcza nagłówka Authorization; RCN go dopuszcza. [HIP] Nowa aplikacja nie powinna przekazywać tokenów do trzech pierwszych usług. To ograniczenie transportu CORS nie rozstrzyga modelu dostępu aplikacji.
- [FAKT: ustalenie właściciela 2026-10-27] Moduł Gminy korzysta z pliku danych (opcja B) i nie zależy od Supabase ani logowania modułu.
- **Wpływ architektury:** D5 nie blokuje M8. Gminy korzystają z pliku danych. Nie dodawać integracji tożsamości ani przekazywania tokenów do usług. Szczegóły historycznych pomiarów CORS są w CONFIG.md.

## D6 — Technologia i automatyzacja testów (2026-10-27)

- **Status:** przyjęta przez właściciela przez przekazanie zadania.
- **Decyzja:** aplikacja jest statyczna: czysty HTML, moduły ES i CSS, bez kroku budowania i bez zależności npm. Testy uruchamiają się przez `node --test`.
- **Powód:** uproszczone wdrożenie jako Render Static Site z katalogiem publikacji `app/` i bez build command, ograniczona dostępność sieci w środowisku wykonawcy oraz spójność ze starymi aplikacjami opartymi na czystym HTML/JS.
- **Biblioteki zewnętrzne:** w M2 nie ładujemy CDN ani innych zasobów zewnętrznych. Właściciel rozstrzygnął w D15, że potrzebne biblioteki będą lokalnymi, przypiętymi plikami z licencjami, bez CDN i npm. Moduł M4b używa Leaflet 1.9.4. Poprzedni frontend używał też proj4 2.9.0, jsPDF 2.5.1, AutoTable 3.5.31 i html2canvas 1.4.1 [FAKT z kodu: index.html:1,21].
- **Wpływ architektury:** brak build command; testy nie wysyłają żądań do backendów. Jedynymi połączeniami aplikacji M2 są lekkie GET-y zdrowia z konfiguracji.

## D7 — Łączenie backendów źródłowych (2026-10-26)

- **Status:** poza zakresem M0–M10.
- **Decyzja:** nie zmieniamy ani nie łączymy backendów w pięciu repozytoriach źródłowych. Ewentualne prace wymagają osobnego polecenia właściciela.
- **Wpływ architektury:** nowa aplikacja łączy moduły przez API; nie wymaga łączenia usług.

## D8 — Identyfikatory dostępu do modułów (zamknięte 2026-11-27)

- **Status:** nie dotyczy po decyzji D5.
- **Decyzja:** aplikacja nie będzie miała logowania; nie tworzyć identyfikatorów ani uprawnień dostępu do zakładek.
- **Wpływ architektury:** wszystkie natywne moduły są dostępne bez bramki.

## D9 — Mapowanie BDL ↔ TERYT (2026-10-27)

- **Status:** zweryfikowane w M3b dla katalogu i w M8 dla rzeczywistego pliku wskaźników. Każda z 2479 gmin ma jedno dopasowanie i komplet wartości za 2025 r. Sześć gmin korzysta z potwierdzonego kodu z roku danych zgodnie z D41.
- **Decyzja:** [FAKT: odczyt właściciela z panelu 2026-10-27] `gus_bdl_commune_wide` nie ma kolumny TERYT. [FAKT z danych] Dołączony CSV zawiera 100 jednostek i tylko jeden kod województwa; wyprowadzona reguła daje 100 unikalnych kandydatów TERC7, ale tylko jeden kandydat można porównać z lokalnym 22-wierszowym fallbackiem RCN. Szczegóły są w reports/m1c-d9-mapping.md.
- **Reguła dla zweryfikowanego zbioru:** z publicznego BDL wybieramy poziom 6 i rodzaje 1–3, wyprowadzamy kandydata TERC7 i potwierdzamy go w TERC z właściwego okresu. Dopasowanie wymaga relacji 1:1. Walidacja odrzuciła 226 rekordów spoza tego wykazu. [Wyniki M3b](reports/m3b-location-dictionaries.md).
- **Wpływ architektury:** dla Gminy w M8 użyć jawnej, wersjonowanej mapy wygenerowanej z rejestrów i sprawdzić pokrycie dla faktycznego pliku wskaźników oraz lat analizy.

## D10 — Zakres raportu zbiorczego (2026-10-26)

- **Status:** D39 obejmuje opcjonalne Oferty w raporcie RCN. Do odbioru M9c przyjęto widok i PDF z lokalizacją, podsumowaniami pięciu modułów, źródłami i oznaczeniem braków. Wyniki są przechowywane w pamięci bieżącej karty. Szerszy zakres i odbiorcy raportu pozostają do uzgodnienia, gdy pojawi się potrzeba udostępnienia. [Raport odbioru M9c](reports/m9c-raport-zbiorczy.md)
- **Decyzja:** określić odbiorcę, format i wymagane sekcje raportu.
- **Wpływ architektury:** raport pozostaje w M9. Dołączenie Ofert wymaga wspólnej lokalizacji ze Startu.

## D11 — Trwałość analiz (2026-10-26)

- **Status:** zachowanie bieżącej analizy przy przełączaniu zakładek jest wymagane. Trwały zapis analiz pozostaje otwarty.
- **Decyzja:** RCN, Oferty, Podobne i Gminy zachowują wyniki oraz ustawienia w pamięci bieżącej karty, dopóki lokalizacja jest ta sama. Zmiana lub wyczyszczenie lokalizacji rozpoczyna te analizy od nowa. Działki zachowują swój dotychczasowy stan roboczy.
- **Wpływ architektury:** ponowne otwarcie modułu przywraca jego widok. Odświeżenie strony kończy sesję analiz. Raport zbiorczy pokazuje wyniki bieżącej lokalizacji.

## D12 — Zasady prezentowania ofert (2026-10-26)

- **Status:** do rozstrzygnięcia przed udostępnieniem wyników ofert dodatkowym użytkownikom.
- **Decyzja:** właściciel oceni warunki użycia źródeł ofert w planowanym sposobie prezentacji.
- **Wpływ architektury:** bez zmiany integracji API; decyzja dotyczy sposobu użycia wyników.

## D13 — Dokumentacja RCN (2026-10-26)

- **Status:** otwarte; poza zakresem M0.
- **Decyzja:** ustalić, czy aktualizować dokumentację w repozytorium RCN.
- **Wpływ architektury:** brak wpływu. Repozytorium RCN pozostaje tylko do odczytu bez osobnego polecenia.

## D14 — DenemContext v1 (2026-10-27)

- **Status:** przyjęta do czasu M3b; M3b ma zweryfikować kontrakt na plikach TERC/SIMC od właściciela.
- **Decyzja:** wspólny kontekst przekazuje jawnie rozdzielone pola `voivodeship.code`, `powiat.code`, `gmina.terc7`, `place.simc7`, `parcel`, `point` i opcjonalne `bdlUnitId`. Wszystkie kody są tekstem, a kontekst ma wersję `"1"`.
- **Powód:** TERC gminy, SIMC miejscowości i identyfikator jednostki BDL opisują różne klucze; jedno niejednoznaczne pole utrudniłoby walidację i mapowanie. D9 pozostaje otwarte, dlatego `bdlUnitId` nie jest wypełniany w M3a.
- **Zakres M3a:** walidacja, magazyn tylko w pamięci, przekazanie kontekstu w hash URL oraz wyszukiwanie na fiksturach. Brak rzeczywistego słownika; M3b zależy od plików TERC/SIMC od właściciela i walidacji D2/D9.

## D15 — Dostęp i integracja modułu Działki (2026-11-01)

- **Status:** przyjęte przez właściciela przez przekazanie zadania.
- **1. Dostęp:** zakładka działa bez własnej bramki do czasu decyzji D5 przed M8. Nie przenosi się biblioteki logowania starego frontu ani nie odtwarza jego ekranu logowania. [FAKT: decyzja właściciela 2026-11-01]
- **2. Kod gminy:** dozwolone jest wyprowadzenie sześciocyfrowego `teryt` z `gmina.terc7` przez pominięcie ostatniej cyfry jako osobna, testowana funkcja czysta. Przed użyciem w M4c należy sprawdzić w kodzie frontu, jak budowany jest parametr `teryt` dla właściwej trasy; przy wątpliwości należy się zatrzymać i zapytać. [FAKT: decyzja właściciela 2026-11-01]
- **3. Działka:** `parcel.id` przejmuje identyfikator działki bez zmian. `obrebTeryt` ustawia się wyłącznie przy niezależnie potwierdzonym kodzie obrębu; w innym przypadku pole pomija się. [FAKT: decyzja właściciela 2026-11-01]
- **4. Biblioteki:** używane biblioteki dostarcza się jako lokalne, przypięte pliki w `app/vendor/dzialki/` wraz z licencjami, bez CDN, w wersjach obecnego frontu. [FAKT: decyzja właściciela 2026-11-01]
- **5. Lista PDF:** robocza lista raportu przetrwa przełączanie zakładek w pamięci aplikacji i jest czyszczona po odświeżeniu strony. [FAKT: decyzja właściciela 2026-11-01]

## D16 — Baseline regresji M4 per podetap (2026-11-01)

- **Status:** przyjęte przez właściciela przez przekazanie zadania.
- **Decyzja:** baseline zapisuje się bezpośrednio przed każdym podetapem, osobno dla przypisanych przypadków: M4b→D2; M4c→D1; M4d→D4, D5, D6; M4e→D3; M4f→D7. [FAKT: decyzja właściciela 2026-11-01]

## D17 — Mapa modułu Działki M4b (2026-11-01)

- **Status:** zakres M4b realizowany zgodnie z zadaniem; dostawa biblioteki lokalna na mocy D15.
- **Decyzja implementacyjna:** w M4b zakładka Działki pokazuje trzy podkłady: OpenStreetMap, Esri World Imagery i archiwalną ortofotomapę GUGiK, z pojedynczym aktywnym podkładem, widoczną atrybucją, suwakiem roku 1995–2025, krokiem zoomu 0,1 i skalą metryczną. Poprzedni front definiuje środek początkowy [52.07, 19.48], zoom 6 i limit 22. [FAKT z kodu: index.html:177,211]
- **Polityka błędów kafelków:** do dwóch ponowień dla kafelka, z opóźnieniami około 1,5 s i 4 s, jitterem do 250 ms i limitem sześciu równoczesnych prób na warstwę. Ponowienie uruchamia także obraz o wymiarach 1×1 (heurystyka pustej odpowiedzi). Zmiana warstwy/roku, odłączenie kafelka i odmontowanie anulują oczekujące próby. [FAKT: implementacja M4b.2]
- **Ograniczenie M4b:** nie dodawać wyszukiwania działek ani warstw tematycznych; pozostają oznaczone jako planowane na kolejne etapy. Moduł korzysta z istniejącego stanu sondy zdrowia, nie inicjuje własnych wywołań API Działek.
- **Adnotacja implementacyjna M4b.1 (2026-11-02):** porównanie kodu frontu z rewizji `a1aa39d` potwierdza adres WMS `/wss/service/PZGIK/ORTO/WMS/StandardResolutionTime`, warstwę `Raster`, WMS 1.3.0, EPSG:3857, `image/png`, `transparent: true` i format parametru czasu `<rok>-12-01` z wyjątkiem 2025 (`2025-11-01`). [FAKT z kodu: index.html:211] Nowy moduł został dopasowany do tych parametrów; wyników WMS z prawdziwej przeglądarki nie uzyskano w tym przebiegu.

## D18 — Wyszukiwanie działki M4c

- **Status:** implementacja M4c/M4c.1 scalona w PR #10; porównanie z baseline D1 po zmianach wykonuje właściciel.
- **Decyzja implementacyjna:** zależne listy administracyjne korzystają z publicznego PRG, a wybór obrębu i działki z publicznego ULDK. Żądania są GET, a ich pełne adresy są sprawdzane testami jednostkowymi.
- **Kontekst:** `parcel.id` zachowuje identyfikator z odpowiedzi; `point` jest punktem wewnątrz geometrii WKT w EPSG:4326; kody województwa/powiatu pochodzą z prefiksu identyfikatora jednostki i nazw wybranych list PRG. Rodzaj 1/2/3 daje odpowiadający kod TERC7; rodzaj 4/5 mapuje się na rodzaj 3 [HIP z definicji TERYT do weryfikacji na pełnym TERC w M3b]; pozostałe rodzaje nie ustawiają gminy. `obrebTeryt` jest pomijane bez niezależnego potwierdzenia.
- **Dane EGiB:** stary front pobiera geometrię do EGiB z ULDK, a następnie odpytuje KIEG WMS GetFeatureInfo bezpośrednio z przeglądarki; nie jest to trasa backendu Działek. Nowe adresy i parametry są porównane z `index.html` rewizji `a1aa39d` i testowane na atrapach. [FAKT z kodu: `reports/m4a-dzialki-analysis.md`, `docs/dzialki-module.md`]
- **Zakres:** wybory formularza, wynik i dane EGiB są przechowywane w pamięci aplikacji przy przełączaniu zakładek; stan nie jest utrwalany po odświeżeniu strony.

## D19 — Pełny parytet funkcji modułu Działki (2026-11-02)

- **Status:** wymaganie właściciela przekazane w zadaniu M4c.1.
- **Decyzja:** nowa aplikacja ma zachować każdą opcję obecnej aplikacji Działki. Zmiany funkcjonalne względem starej aplikacji wymagają zgody właściciela.
- **Wykonanie:** `docs/parity-dzialki.md` jest macierzą wszystkich elementów z inwentarza M4a i baseline D1–D7. Macierz aktualizuje się w każdym podetapie M4. Status „zrobione” nie zastępuje porównania właściciela w przeglądarce.
- **Baseline:** właściciel dostarczył D1 przed M4c.1. Wartości testowe i zrzuty pozostają poza publicznym repozytorium; do repo trafia opis funkcji i status parytetu, bez wyników konkretnej nieruchomości.

## D20 — Niezawodność kafelków archiwalnych (2026-11-03)

- **Status:** konfiguracja domyślna pozostaje K0 na podstawie kryterium pomiaru M4b.2; decyzja implementacyjna, bez zmiany liczb retry.
- **Pomiar skorygowany:** po trzy wczytania każdej konfiguracji K0–K3, stan po 35 s, widok testowy Piły, zoom 17,6. Mediana końcowej frakcji: K0 75,0%, K1 66,7%, K2 50,0%, K3 33,3%; każda konfiguracja wysłała 36 żądań GetMap. Żadna konfiguracja K1–K3 nie poprawiła K0 o co najmniej 10 p.p. w dwóch z trzech odpowiadających sobie wczytań. Czasy 90% i 95% nie zostały osiągnięte w żadnym z 12 wczytań skorygowanego przebiegu.
- **Odpowiedzi:** 77 z 144 żądań GetMap otrzymało HTTP 200 i `image/png`; 67 nie miało statusu HTTP po 35 s i nie wygenerowało zdarzenia błędu ani anulowania. Nie zaobserwowano obrazu 1×1, błędu kafelka ani ponowienia. Dwa uruchomienia narzędzia wysłały łącznie 288 żądań ortofotomapy; limit 800 nie został przekroczony. [FAKT z przebiegu browser-smoke]
- **Wniosek:** nie ma podstaw z tego pomiaru, by zwiększyć liczbę prób, wydłużyć backoff ani zmienić równoległość. Brak statusu HTTP w chwili pomiaru jest zgodny z opóźnieniem usługi lub sieci, ale jego źródło pozostaje niezweryfikowane [HIP]. UI zachowuje licznik, a po wyczerpaniu prób pokazuje komunikat z prośbą o ponowienie później lub zmianę roku.

## D21 — EGiB i kliknięcia mapy (2026-11-13)

- **Status:** M4d.1 jest w trakcie realizacji; kontrakty zewnętrzne sprawdzane są względem starego publicznego frontu `a1aa39d` i testowane z pełnymi adresami w testach offline.
- **Implementacja:** panel mapy dzieli pracę na numerowane sekcje 1–3 i pamięta w module stan grup oraz warstw. Numery i kontury działek są domyślnie włączone, kontury budynków wyłączone. WFS GeoJSON odświeża widok od zoomu 13; KIEG WMS dostarcza kontury działek i budynków, a GetFeatureInfo dostarcza pola popupu. Żądania są GET, a odświeżenie WFS debounced i poprzednie żądanie jest anulowane.
- **DenemContext:** kliknięcie działki na mapie nie zmienia kontekstu; wyszukiwanie pozostaje jego źródłem w tym etapie.
- **Pytanie otwarte do właściciela:** czy kliknięcie działki na mapie ma ustawiać kontekst lokalizacji?
- **Ograniczenie:** M4d.1 nie implementuje planowania przestrzennego, inwestycji, infrastruktury ani M4b.3. Zakres M4d.2/M4d.3 pozostaje osobny.

## D22 — Ponawianie kafelków KIEG (2026-11-13)

- **Status:** M4d.1b częściowo zmierzone; konfiguracja domyślna pozostaje K0, bo nie uzyskano trzech porównywalnych przebiegów dla każdego wariantu.
- **Stary front:** w `index.html` rewizji `a1aa39d` obie definicje WMS KIEG (`dzialki` i `budynki`) są na jednej fizycznej linii 211. Obie używają 256 px (domyślny rozmiar Leaflet), `image/png`, przezroczystości, opacity 0,95, `maxZoom:22`, `updateWhenZooming:false`, `updateWhenIdle:true` i `keepBuffer:1`; warstwy mają osobne pane. Nie znaleziono obsługi KIEG `tileerror`/`tileload`, ponowienia, `errorTileUrl`, `setUrl`, `redraw` ani cache-bustingu. [FAKT z kodu: `index.html:211`]
- **Decyzja implementacyjna:** nowa aplikacja obejmuje oba kafelkowe overlaye KIEG polityką K0: dwa ponowienia po 1500 i 4000 ms, jitter do 250 ms, równoległość do 6 na warstwę; statystyki KIEG pozostają oddzielone od podkładów. Nie dodaje się query parametru do URL, bo stary front go nie wysyła, a zgodność usługi z dodatkowymi parametrami nie została potwierdzona.
- **Pochodzenie strony:** hipoteza wpływu różnicy `localhost`/hostingu nie jest sprawdzana przez zmianę nagłówków ani podszywanie się pod domenę. Do sprawdzenia po wdrożeniu podglądowym (M10).
- **Wynik przed/po:** wariant bez retry wysłał 100 żądań KIEG, a limit zatrzymał 14 dalszych; selektor DOM w tej wersji narzędzia nie odczytał kafelków IMG, więc końcowej frakcji „przed” nie da się wiarygodnie odtworzyć. Wariant K0 wysłał 100 żądań i zatrzymał 81 dalszych prób; pierwszy 25-sekundowy przebieg osiągnął 2/12 kafelków (16,7%), a kolejne dwa były ograniczone wyczerpaniem limitu. Nie ma podstaw do zmiany K0 na podstawie tych wyników. Pełny łączny budżet nie został przekroczony: przerwane wcześniejsze uruchomienie miało limit 300, a dwa późniejsze wysłały po maksymalnie 100; dokładnej sumy pierwszego uruchomienia nie da się odzyskać.

## D23 — Wymagana kompletność konturów KIEG (2026-11-14)

- **Wymaganie właściciela:** „Kontury działek muszą wczytywać się w CAŁOŚCI. Skuteczność (kompletność) ma pierwszeństwo przed szybkością. Niepełne kontury są nieakceptowalne.” Stara aplikacja według właściciela finalnie ładowała pełne kontury.
- **Mechanizm M4d.1c:** panel liczy widoczne kafelki IMG KIEG i ogłasza kompletność wyłącznie dla niepustego widoku, gdy każdy widoczny obraz zakończy dekodowanie i ma wymiary większe niż 1×1. Przez maksymalnie 40 s wykonuje sweep co 3 s dla widocznych obrazów bez poprawnego obrazu; pomija żądania w toku. Po oknie pokazuje liczbę niezaładowanych i przycisk ponowienia. [FAKT z kodu: `egib-layers.js`, `tile-retry.js`]
- **Polityka retry:** konfiguracja K0 pozostaje domyślna (2 próby, 1500/4000 ms, jitter do 250 ms, do 6 równoległych retry na warstwę); dodatkowy sweep powtarza ten sam URL bez nowych parametrów. Nie wdrożono V2 ani V3, ponieważ eksperyment nie objął tych wariantów.
- **Pomiar:** V0 headless w Chrome 157, User-Agent z CDP `HeadlessChrome/157.0.0.0`; trzy końcowe frakcje wyniosły 0/12 (0%), 11/12 (91,7%) i 12/12 (100%, po 8256 ms). Wysłano 112 żądań KIEG, odnotowano 29 ORB. Odpowiedzi 302 rozdzieliły się 32→01 i 27→02; 29 końcowych żądań do 01 zakończyło się ORB (29/29), a 24 trafiły do 02. Korelacja dotyczy wyłącznie V0 headless i nie rozstrzyga przyczyny.
- **Ograniczenie pomiaru:** cztery uruchomienia przeglądarki zakończyły się przed CDP; piąte zebrało V0. W granicy zgody (5 uruchomień, 900 żądań) V1 headed, V2 i V3 nie zostały zbadane. Żaden dostępny wynik nie spełnia kryterium trzech z trzech wczytań do 20 s; wariant zwycięski nie został wybrany. Wpływ trybu przeglądarki, zachowanie sweepu oraz przełączenie węzła pozostają niezweryfikowane [HIP].
- **Fallback WFS [HIP]:** GeoJSON `/api/wfs` daje geometrię parcel dla zwróconego bbox, z której aplikacja rysuje przerywane obrysy i etykiety. Może być częściowym fallbackiem dla tych działek, lecz nie potwierdzono równoważności pokrycia z KIEG; nie zastępuje konturów budynków ani stylu WMS. Nie wdrażać jako pełnego zastępstwa bez porównania.
- **Pochodzenie strony:** hipoteza różnicy localhost/hostingu pozostaje do sprawdzenia po wdrożeniu podglądowym (M10), bez zmiany nagłówków ani podszywania się pod domenę.

## D24 — Przejęcie i małe zależne PR-y (2026-11-27)

- **Status:** polecenie właściciela w zadaniu przejęcia.
- **Decyzja:** agent prowadzi plan, kod, testy, dokumentację i PR-y; właściciel podejmuje decyzje produktowe, scala oraz wdraża. Otwarty PR nie blokuje niezależnej pracy. Zmiana zależna jest PR-em do gałęzi poprzednika, z jawną kolejnością w PROJECT_STATE.md.
- **Powód:** małe zakresy do samodzielnego sprawdzenia przy zachowaniu pełnego parytetu. Alternatywa: jeden zbiorczy PR obejmujący wiele modułów — odrzucona jako trudniejsza do odbioru.
- **Sieć:** obowiązują nowe budżety zadania z AGENTS.md; stare limity eksperymentów nie są ponowną zgodą. Nie wykonuje się operacji zarządzania usługami, wdrożeń ani odczytów wartości konfiguracji.

## D25 — Szybki test startowy i izolowany Edge/CDP (2026-11-27)

- **Decyzja:** test startowy odmontowuje ostatnią mapę także po błędzie asercji, zamiast skracać produkcyjne okno kompletności. PR #13: 119/119 PASS w 0,69 s.
- **Edge:** nowy profil na każdy start, port wybiera przeglądarka, `DevToolsActivePort` wskazuje instancję. Sprawdzenie portu i socketu ogranicza połączenie do lokalnej przeglądarki; wyjście launchera nie kończy od razu oczekiwania. Alternatywa: stały port wybrany przez wcześniejszy test wolnego gniazda — odrzucona, bo tworzy wyścig i nie identyfikuje profilu.
- **Dowód:** PR #14, `--headed --check-browser` PASS w rzeczywistym Edge; zrzut obejrzany. Ten sprawdzian nie otwiera mapy i nie dowodzi dostępności usług.
- **Ograniczenia źródeł:** lokalny checkout nie ma `.gitattributes` ani atrybutów SRI w loaderze Leaflet; istnieją testy SHA-256 plików vendor. Nie opisywać stanu z załącznika jako już wdrożonej ochrony.

## D26 — Pełne źródła planowania i jawna niepełność (2026-11-27)

- **Decyzja:** M4d.2 zachowuje pięć warstw oraz uzupełniający gminny POG w EPSG:2180, rysowany po przeliczeniu w lokalnym proj4 2.9.0. Sam raster krajowy byłby utratą funkcji; tego wariantu nie przyjęto. Biblioteka ma licencję, SRI, test blobu i ochronę końców linii vendor.
- **Popup:** wspólny z EGiB; planowanie działa również po błędzie danych EGiB. MPZP zachowuje priorytet gmina→RU oraz równoległe szczegóły działki. Niepowodzenie jednego źródła oznacza niepełny wynik, a nie brak planu.
- **Identyfikacja punktu:** kiedy krajowy WMS nie podaje przeznaczenia, popup sprawdza gminny WMS zgłoszony w EZiUDP przed odczytem metadanych z RU. Rozpoznana pusta odpowiedź gminy oznacza brak wyniku dla tego punktu. Przy dacie obowiązywania zwróconej przez WMS gminy popup wskazuje źródło pola. [Sprawdzenie w Olsztynie](reports/mpzp-popup-olsztyn.md).
- **Kompletność:** otrzymanie wszystkich widocznych obrazów WMS nie dowodzi pełnej publikacji danych przez gminę. Etykiety to „Kafelki wczytane” z informacją o tym ograniczeniu. Canvas nie ukrywa błędów jako poprawnego pustego kafelka.
- **Testy przeglądarki:** najpierw prawdziwy Leaflet z odpowiedziami CDP bez wysyłania żądań, potem jeden pomiar usług w Edge z oknem; ostatni przebieg offline obejmuje 390 px. Cztery starty zużywają limit zadania m4d2; licznik nie został wyzerowany. Szczegóły i ograniczenia: docs/dzialki-planning.md.

## D27 — Warstwy tematyczne i uzupełnienie własności (2026-11-27)

- M4d.3 zachowuje RWDZ, ISOK, KIUT i własność z parametrami starego frontu; wszystkie domyślnie wyłączone. Przywrócono źródłową kolejność pane, aby kontury i zaznaczenia pozostały nad rastrami. RWDZ współdzieli popup z EGiB i planowaniem.
- Własność nie kończy się na kolorowaniu braków: do 60 brakujących grup na partię, cztery GET-y równolegle, punkt wewnątrz geometrii oraz kontrola identyfikatora odpowiedzi. Cache w pamięci i ręczne ponowienie pozwalają kontynuować dalsze partie. Alternatywę „zawsze szare braki” odrzucono jako utratę funkcji. Pozostałe braki są jawnie niepełnym wynikiem.
- Headed smoke zapisuje statusy, nie treść wpisów RWDZ; szczegóły mogą zawierać nazwiska i są pomijane w screenshot live. Atrapy używają wyłącznie fikcyjnych pól. Nie wykonuje się zmian backendu ani odczytów konfiguracji.
- Trzeci start zadania m4d3 uzyskał live PASS po naprawieniu atomowego zapisu licznika w osobnym PR #19. Drugi start przerwano przy EPERM, bez zerowania stanu. Pojedynczy widok nie zastępuje odbioru baseline D6.

## D28 — Wspólne wyszukiwanie lokalizacji w Start (2026-11-27)

- **Decyzja właściciela:** jedno wyszukiwanie w Start; zakładki pobierają potrzebny zakres tej samej lokalizacji, bez powtarzania kaskady. Województwo, powiat, gmina, obręb, miejscowość i ulica są osobnymi polami. Nie przerywa to bieżącej pracy.
- **Realizacja:** po M4e/M4f i słownikach M3b wykonać M3c — kontrakt v2 z migracją v1, wspólny formularz i adaptery. V1 nie przechowuje osobnej ulicy i obrębu niezależnego od działki. Szczegółowy plan i kryteria: `docs/shared-location-start.md`.
- Filtry analizy pozostają w modułach. Podobne korzysta ze wspólnej lokalizacji dla nieruchomości analizowanej; nieruchomości porównawcze zachowują własne adresy. Zmiana kontekstu unieważnia stare wyniki, nie uruchamia automatycznie ciężkich zapytań i czyści zależne pola. Nie utożsamiamy obrębu z miejscowością.
- Alternatywę powielania pełnej kaskady w każdej zakładce odrzucono. Działający formularz Działek zastąpić dopiero wraz z gotowym Start i adapterem, bez przejściowej utraty funkcji.

## D29 — AI czyta mapę i internet, raport bez źródeł (2026-11-27)

Decyzja historyczna. Zastąpiona przez D43.

- **Wymaganie właściciela:** profesjonalne raporty RCN, Działek i podobieństwa gmin, z odczytem istniejącej mapy i rzeczywistym internetem, bez wewnętrznej bazy wiedzy DENEM, bez sekcji źródeł/odnośników w raporcie i bez generowania obrazów. Odczyt screenshotu jest osobnym kosztem wejścia, nie generacją obrazu.
- **Analiza, nie aktywacja:** `docs/ai-reports-feasibility.md`. Preferencja Gemini wymaga osobnej usługi serwerowej i limitów kosztów przy zachowaniu braku logowania. Wbudowane Google Grounding ma warunki wyświetlania linków; osobne wyszukiwanie jest rekomendowanym kierunkiem do weryfikacji dla raportu bez przypisów. Nie kupiono usług, nie wywołano modelu, nie dotknięto DENEM ani infrastruktury.

## D30 — Odbiór większych etapów i lokalny podgląd (2026-11-27)

- **Decyzja właściciela:** po większym etapie agent zatrzymuje pracę, podsumowuje wykonane i pozostałe zadania, publikuje zaktualizowaną estymację procentową i udostępnia lokalną aplikację do testów. Kontynuacja następnego etapu dopiero po wyraźnym zatwierdzeniu. Zastępuje wcześniejsze polecenie pracy nieprzerwanej do końca roadmapy; rutynowe wybory wewnątrz etapu pozostają samodzielne.
- Bieżący odbiór: M4d.2/M4d.3, podgląd M4d.3 z rewizji `9c07bb4` w oddzielnym ignorowanym katalogu, bez rozpoczętego szkicu M4e.1. Szkic jest nieukończony, nie podlega teraz odbiorowi. Stan i estymacja w `docs/PROJECT_STATE.md`.

## D31 — Bez heurystycznej „rodziny działek” (2026-11-27)

- Właściciel odrzucił rozpoznawanie po wspólnym numerze bazowym. Sprawdzony opis publicznych danych nie dał potwierdzonej relacji podziału; nie dodajemy tej opcji. Rozpoczęty szkic usunięto przed dostawą. To jawna zgoda na odstępstwo od historycznego parytetu, nie zadanie do przywrócenia przez kolejną heurystykę.
- Wiarygodny powrót wymaga danych zdarzeń przed/po z datą i geometrią lub zweryfikowanej dokumentacji. Sama zbieżność numerów, sąsiedztwo lub AI nie wystarcza. Ocena: `docs/parcel-history-assessment.md`.

## D32 — RCN wykorzystuje obecny kod i dane R2 (2026-11-27)

- **Decyzja właściciela:** wykorzystać bazę i kod `rcn-web-app`; właściciel aktualizuje pliki RCN Geoportalu w Cloudflare R2. Nie zmieniamy danych, importu ani istniejącego backendu. Przegląd dotyczy możliwych poprawek prezentacji i adaptacji do wspólnej aplikacji.
- Źródło pozostaje tylko do odczytu; wszystkie przyszłe zmiany UI w repo Centrum. Zachować obecne filtry, obliczenia i eksporty. `docs/rcn-presentation-review.md` zawiera przegląd z liniami dowodowymi, bez twierdzenia o wykonanym teście produkcji lub odczycie konfiguracji R2.

## D33 — Agent sam scala sprawdzone PR-y (2026-11-28)

- **Decyzja właściciela:** „Kontynuuj. I rób sam to merge”. Agent może sam scalać PR-y do main po pozytywnych kontrolach i sprawdzeniu zależności. Zastępuje wcześniejszy zakaz merge w AGENTS.md oraz podział tej czynności w D24.
- Najpierw zielone testy i skany, potem scalenia w kolejności zależności, z kontrolą oczekiwanego SHA. Zależne PR-y przenosić na main po scaleniu poprzednika; zachować historię stosu przez merge commit.
- D30 nadal obowiązuje: po większym etapie podsumowanie, lokalny podgląd, estymacja i zatrzymanie do akceptacji dalszej pracy. Merge nie oznacza odbioru danych produkcyjnych, zgody na wdrożenie, koszty AI ani zarządzanie usługami. Pięć źródeł i DENEM pozostają tylko do odczytu.

## D34 — Oddzielne przewijanie i sprawdzone linie zabudowy (2026-11-28)

- Właściciel wymaga nieruchomej mapy podczas przewijania lewego menu. Opcja linii ma pozostać po potwierdzeniu działającej warstwy z nieprzekraczalnymi liniami.
- Obszar roboczy ma ograniczoną wysokość okna, osobne przewijanie panelu i blokadę przekazywania jego przewijania na stronę. Na telefonie mapa jest nad panelem. ResizeObserver aktualizuje Leaflet; wysoki wynik pomiaru ma własne przewijanie.
- `wektor-lzb` KIMPZP zostaje: rzeczywisty test w publicznym przykładzie GUGiK pokazał linie z pełnymi i pustymi trójkątami oraz zgodną legendę. Dodano opis wymaganego zbliżenia i danych wektorowych gminy. Nie dodano nowej usługi ani parametrów i nie potwierdzono pokrycia każdej gminy. Dowody: `docs/map-panel-scroll.md`, `reports/map-panel-scroll.md`.
- Poprawka nie rozpoczyna M4f. Po dostawie nadal akceptacja kontynuacji; postęp pozostaje około 31% / 69%.

## D35 — Własne wyszukiwanie lokalizacji w każdym module (2026-11-28)

- Właściciel polecił kontynuować PDF i zapisać, że wyszukiwanie lokalizacji będzie osobno dla każdego modułu. To ustalenie zastępuje D28 i rozbudowę Start o centralny formularz lokalizacji.
- Moduły dobierają pola, filtry i sposób wyszukiwania do własnych danych. Mogą korzystać z tych samych słowników oraz pomocniczego kodu. Wybór w Start nie stanowi warunku użycia modułu.
- Zachowanie istniejących linków DenemContext v1 nie wymaga wdrożenia centralnego formularza. Dalsza realizacja po M4f obejmuje weryfikację słowników i formularze poszczególnych modułów.

## D36 — Raport PDF w przeglądarce (2026-11-28)

- Lista działek i zapisanych widoków pozostaje w pamięci zgodnie z D15. Działkę można dodać z wyniku wyszukania lub menu mapy. Widok utrwala geometrię, etykiety i dostępne rastry. PDF wymienia ograniczenia widoku, a dane działki obejmują wynik sprawdzenia MPZP.
- Do pobierania PDF użyto lokalnych jsPDF i Noto Sans z weryfikacją integralności. PDF zachowuje polskie znaki, a aktualną mapę zapisuje do obrazu PNG w chwili dodawania widoku. Kafelki z ograniczeniami CORS mogą zostać pominięte z informacją w raporcie.

## D37 — Informacja o działce, zaznaczenie i legendy (2026-11-28)

- Wspólny popup mapowy przenosi fokus do przewijanej treści i oddaje go przy zamknięciu. Enter na mapie Analizy działki odczytuje środek widoku. W RCN adres z położeniem jest przyciskiem, a punkt analizowany w Podobnych pozwala otworzyć popup z klawiatury. [Odbiór przy powiększeniu](reports/klawiatura-popupow.md).

- Lewy klik pokazuje informacje. Prawy przycisk udostępnia osobne „Zaznacz działkę” i „Odznacz działkę”, również dla działki wskazanej wcześniej w wyszukiwaniu. Odznaczenie dotyczy obrysu na mapie. Wyszukany wynik nadal jest dostępny w formularzu i raporcie.
- Mapa własności i obie legendy (panel i PDF) używają wspólnej palety. Własność ma kryjące wypełnienie. Zaznaczenie nad nią jest obrysem. Aby zobaczyć rysunki warstw pod działkami, można wyłączyć mapę własności.
- Popup dopasowuje wymiary do mapy. Pusty wynik szczegółów MPZP pozostawia informację o rysunku i odnośnik do sprawdzenia wskazanego miejsca bezpośrednio w KIMPZP. Przejście do usługi jest inicjowane przez użytkownika.
- Każdy zapisany widok PDF dobiera legendy do własnych warstw. MPZP ma przykładowe kody rysunku, POG ma słownik 13 stref z rozróżnieniem włączonych warstw uchwalonych i projektowanych. Widok z oboma rodzajami dostaje obie legendy.

## D38 — Porównywalność stawek RCN w Centrum (2026-11-28)

- Dla gruntu niezabudowanego do statystyk ceny/m² trafia bezpośrednia cena działki, potwierdzona powierzchnia z konturu i zgodny iloraz. Cena aktu lub nieruchomości o niepotwierdzonym zakresie, udział oraz niepotwierdzona jednostka powierzchni pozostają oznaczone w tabeli.
- Dla gruntu zabudowanego wskaźnik dotyczy całej transakcji. Wymaga powiązania po ID transakcji, pełnej podstawy powierzchniowej dla budynków, bezpiecznej ceny aktu i zgodnego ilorazu. Stwierdzona niepełna suma działek wyłącza wskaźnik. Osobno oznaczamy podstawę z powierzchni użytkowej i ze szacunku kondygnacji.
- Zakres wdrożenia obejmuje Centrum. [Weryfikacja kodu, testy i ograniczenia po stronie API](reports/m5-rcn-review.md).

## D39 — Wspólna lokalizacja ze Startu oraz Oferty w raporcie RCN (2026-11-28)

- Właściciel przywrócił wspólne wyszukiwanie. Start ustala lokalizację i pokazuje ją na mapie. Moduły odczytują potrzebne im identyfikatory z tego samego wyboru. D39 zastępuje D35 jako docelowy sposób wyszukiwania.
- W M3c przewidziano wybór jednostki administracyjnej, adresu lub działki według posiadanych danych. RCN korzysta z miejscowości i ulicy, Oferty z miejscowości i jej kodów, Działki z gminy, obrębu i działki, Podobne z działki lub adresu, a Gminy z gminy. Formularze zachowują własne filtry analizy, między innymi okres, powierzchnię i promień.
- Wynik wyszukiwania powinien rozróżniać powtarzalne nazwy przez kody i jednostki nadrzędne. Moduł pokazuje, jakiej części lokalizacji używa, jakiej jednostki mu brakuje i czy jego API obsługuje mniej dokładny zasięg. Zmiana lokalizacji oznacza wcześniejszy wynik jako pochodzący z poprzedniej lokalizacji.
- W M9 raport RCN otrzyma opcjonalną sekcję z wynikami Ofert dla tej samej lokalizacji. Podczas dołączania trzeba sprawdzić powiązanie identyfikatorów, pokazać zastosowane filtry i przedstawić ceny transakcyjne RCN oraz ceny ofertowe w osobnych sekcjach z własnymi statystykami. Wynik z innej lokalizacji lub brak wyników trzeba pokazać przed wygenerowaniem raportu. Zakres dołączanych wierszy i format załącznika są do potwierdzenia w M9. Udostępnianie wyników Ofert nadal podlega decyzji D12.
- Kolejność robocza to odbiór M6, pozostałe moduły M7–M8, wspólne wyszukiwanie M3c i raport M9. Ten zapis aktualizuje plan bieżącego etapu.

## D40 — Lokalizowanie adresu i działki w Podobnych (2026-11-28)

- Publiczne Nominatim ogranicza wykorzystanie przez aplikacje i wymaga od dewelopera świadomej decyzji o zgodności z polityką usługi. Centrum używa do adresów GUGiK UUG po zatwierdzeniu formularza. Przy wielu wynikach użytkownik wybiera punkt. [Zasady Nominatim](https://operations.osmfoundation.org/policies/nominatim/) · [API GUGiK](https://services.gugik.gov.pl/uug/opis.html)
- Podobne zachowują PRG, listę obrębów i ULDK z dotychczasowego API. Awaryjny wynik wyszukania działki po nazwie obrębu jest akceptowany tylko przy identycznym identyfikatorze. Punkt pochodzi z geometrii działki.
- Na mapie pozostały oba dotychczasowe podkłady Esri. Osobny plan poprawy aktualności zdjęć pozostaje w M4b.4.

## D41 — Zbiór BDL i rok odniesienia w Gminach (2026-11-28)

- Moduł odczytuje jeden lokalny plik JSON z siedmioma seriami GUS BDL. Rok 2025 jest wspólny dla wszystkich wskaźników. Wskaźnik 747072 to średnia trzyletnia opublikowana przez GUS.
- Gminy są identyfikowane bieżącym TERC i odpowiadającym mu identyfikatorem BDL dla roku danych. Sześć zmian rodzaju od 1 stycznia 2026 r. ma jawne powiązania z 2025 r. Filtr rodzaju i prezentacja statystyk używają klasyfikacji z roku danych. Sprawdzono komplet 2479 gmin. [Wykaz zmian TERC](https://dziennikustaw.gov.pl/D2025000157101.pdf)
- Gminy z brakami można znaleźć w słowniku. Do rankingu wchodzą gminy z siedmioma wartościami. Wagi i algorytm przepisano z kodu modułu źródłowego. Podobieństwo dotyczy wskaźników w wybranej puli. [Porównanie frontów](docs/parity-gminy.md)

## D42 — Aktualność podkładu fotograficznego (2026-11-29)

- GUGiK HD jest pierwszą opcją fotograficzną w Start, Działkach, RCN i Podobnych. Dostępne są także aktualna warstwa standardowa, Esri oraz archiwum w Działkach.
- Porównanie środka widoku pokazuje oddzielnie daty arkuszy GUGiK i metadane Esri w danej skali. W trzech zbadanych punktach najnowszy barwny arkusz GUGiK HD wyprzedził datę Esri. [Pomiary i odbiór](reports/m4b4-ortofotomapa.md)

## D43 — Raporty bez AI i kondygnacja w Word RCN (2026-11-29)

- Ustalenie właściciela przy próbie budżetowej: raporty mają wrócić do formy sprzed Gemini. Próba dostawców jest anulowana. Obowiązuje raport Word RCN z opcjonalnym dołączeniem Ofert oraz dotychczasowe eksporty pozostałych modułów.
- W Word RCN opis kategorii i nagłówek tabeli używają terminu „kondygnacja”, zgodnego z danymi RCN. Zachowujemy wartości i przedziały zwrócone przez źródło oraz układ raportu. [Opis poprawki](reports/rcn-word-levels.md)

## D44 — Zakres Ofert w raporcie Word RCN (2026-11-30)

- Właściciel zatwierdził dwa zakresy. Domyślny obejmuje wszystkie wyniki Ofert po filtrach i usunięciu duplikatów. Drugi obejmuje pozycje zaznaczone w tabeli Ofert. Wymaga zaznaczenia co najmniej jednej pozycji.
- Word podaje zakres i liczebność próby. Statystyki liczy osobno dla każdego zakresu. Wybór oferty zachowuje się przy zmianie modułu w tej samej lokalizacji. Nowe wyszukiwanie Ofert usuwa poprzednie zaznaczenia. [Test i podgląd](reports/rcn-offer-report-scope.md).

## D45 — Narzędzia z plików i linków (2026-11-30)

- Nazwane pliki HTML i linki użytkownik dodaje we własnej przeglądarce. Pliki są przechowywane lokalnie i otwierane w izolowanej ramce. Linki otwierają się w nowej karcie.
- Zakładkę otwiera lokalny kod złożony z 4–8 cyfr. Użytkownik ustawia go przy pierwszym wejściu na danym adresie i w danym profilu. Kod blokuje interfejs. Dane przeglądarki nie są przez niego szyfrowane. [Próba ręczna](reports/local-tools-library.md).

## D46 — Wspólny publiczny kod Narzędzi (2026-11-30)

- Właściciel wybrał jeden jawny kod Narzędzi publikowany w statycznej aplikacji. Od pierwszego wejścia zakładka wymaga tego samego kodu na każdym komputerze. Zastępuje to indywidualne ustawianie kodu z D45.
- Biblioteka plików i linków pozostaje lokalna dla danej przeglądarki i adresu. Kod blokuje interfejs Narzędzi i nie jest poświadczeniem do konta.

## D47 — Narzędzia w osobnym oknie (2026-11-30)

- Kliknięcie nazwy otwiera narzędzie w osobnym oknie. Dotyczy zapisanych linków i plików HTML. Pliki HTML zachowują izolowaną ramkę i przycisk pobrania. Biblioteka pozostaje lokalna, zgodnie z D46.

## D48 — Wspólny katalog opublikowanych narzędzi (2026-11-30)

- Amortyzacja, KW, Zobowiązania, Weryfikator operatów i QR Studio mają osobne repozytoria GitHub i strony statyczne na Render. Centrum prezentuje ich adresy w katalogu dostępnym na każdym komputerze.
- Dodawanie pozycji przyjmuje nazwę i adres strony. Własne linki oraz wcześniej wgrane pliki zachowują się w lokalnym profilu. [Sprawdzenie ręczne](reports/local-tools-library.md).

## D49 — Przyłącza i legendy raportu Działek (2026-11-30)

- KIUT jest rysowany przed etykietami działek i po ich wypełnieniach. PDF zachowuje kontrast sieci z mapy.
- W raporcie legenda MPZP lub POG pojawia się, kiedy odpowiedni raster pozostaje widoczny na zapisanym obrazie. Własność używa dwóch kolumn i planuje miejsce na całą legendę.

## D50 — Podkłady w Start i skala cen w raporcie RCN (2026-11-30)

- Start udostępnia wyłącznie podkłady. Katalog poszerzono o mapy topograficzną i jasnoszarą Esri. Wyszukana lokalizacja zachowuje znacznik lub obrys.
- Raport Word RCN objaśnia kolory punktów na mapie liczbami w zł za m². Zakres pochodzi z transakcji przekazanych do tej mapy. [Scenariusz odbioru](reports/start-podklady-legenda-rcn.md).

## D51 — Weryfikacja ryzyka Klimada i świadectwa energetycznego (2026-12-01)

- Start i raport pokazują osobno wartości dla powodzi i podtopień w gminie. Źródło to sektor Gospodarka wodna, RCP 8.5, 2041–2050, wskaźnik Ryzyko. Prezentacja obejmuje klasy liczbowe, dane odczytu i oznaczenia brakujących wartości.
- Dane dobieramy po kanonicznym TERYT oraz zweryfikowanych historycznych zmianach rodzaju gminy. Wynik przy starszym kodzie pokazuje kod użyty przez Klimadę.
- Świadectwo zapisuje się po sprawdzeniu wykazu MRiT. Weryfikacja i raport zbiorczy korzystają z bieżącej lokalizacji oraz wpisów zachowanych w pamięci karty. [Scenariusz odbioru](reports/start-weryfikacja-klimada-energia.md).

## D52 — Archiwalna ortofotomapa GUGiK (2026-12-01)

- Start, Działki, RCN i Podobne odczytują stan z archiwum HD od 2012 r. Wcześniejsze lata korzystają z archiwum standardowego. Przełączenie roku zachowuje datę żądania wynikającą z wyboru użytkownika.
- Przy małej skali mapa prosi o przybliżenie, a przy błędach ładowania informuje o dostępności zdjęć. [Pomiary i scenariusz odbioru](reports/ortofotomapa-archiwalna.md).

## D53 — Wspólny katalog podkładów i nazwy modułów (2026-12-01)

- Start, Analiza działki, Analiza RCN i Rozkład nieruchomości podobnych korzystają z jednego katalogu ośmiu podkładów. Warstwy EGiB, planowania, inwestycji, zagrożeń, uzbrojenia i własności są dostępne w Analizie działki.
- Jasnoszarą mapę Esri zastępują dwa podkłady NMT GUGiK. Cieniowanie pokazuje formy terenu. Hipsometria z cieniowaniem pokazuje wysokość w kolorze i pozwala prześledzić spadek ku obniżeniom.
- Nazwy w nawigacji i nagłówkach zmieniają się zgodnie z nazwami właściciela. Adresy zakładek pozostają kompatybilne z zapisanymi linkami. [Scenariusz odbioru](reports/podklady-terenu-nazwy.md).

## D54 — Porównanie dwóch lat ortofotomapy (2026-12-01)

- W Analizie działki archiwalny podkład pozwala włączyć porównanie. Każda strona ma własny wybór roku, a obie strony używają tej samej mapy i tego samego powiększenia. Domyślne lata to 2011 i 2025.
- Separator działa myszą i z klawiatury. Każda połowa korzysta z istniejącej usługi archiwum odpowiedniej dla wybranego okresu. Obrysy i warstwy tematyczne są rysowane ponad zdjęciami. Zapis mapy do PDF uwzględnia położenie podziału i oba lata. [Odbiór](reports/porownanie-ortofotomap.md).

## D55 — Kafelki widoczne w porównaniu ortofotomap (2026-12-02)

- Porównanie wysyła żądania dla kafelków przecinających widoczną część każdej strony. Kolejka obsługuje maksymalnie cztery aktywne żądania łącznie i dzieli miejsca między obie strony. Przesunięcie separatora dodaje odsłonięte kafelki do kolejki.
- Próba kończy się po 10 s bez obrazu. Po błędzie lub przekroczeniu czasu przewidziano jedno automatyczne ponowienie po 1,5 s dla wciąż widocznego kafelka. Ręczne ponowienie wznawia brakujące kafelki bieżącej strony. [Pomiary i odbiór](reports/ladowanie-porownania-ortofotomap.md).

## D56 — Potwierdzenie zapisu do raportu na mapie (2026-12-02)

- Dodanie działki lub widoku mapy pokazuje postęp i wynik na środku mapy. Potwierdzenie znika po czterech sekundach. Ostrzeżenie o niepełnym widoku lub błąd można zamknąć ręcznie.
- Komunikat znajduje się poza elementem mapy używanym do zapisania obrazu w PDF. [Test i odbiór](reports/dzialki-potwierdzenie-raportu.md).

## D57 — Źródła rysunku i opisu MPZP (2026-12-02)

W Analizie działki KIMPZP dostarcza rysunek krajowy. Od przybliżenia 13 Centrum uzupełnia brakujące fragmenty rysunkami gmin wskazanych przez PRG. Adresy usług pobiera z EZiUDP, a warstwy i układy współrzędnych z katalogu WMS. Popup rozróżnia strefę pod kursorem i przeznaczenia występujące na działce. [Wyniki odbioru](reports/mpzp-zrodla-gminne.md).

## D58 — Popup zaznaczonej działki (2026-12-02)

Kliknięcie zaznaczonego obrysu korzysta z tego samego składania informacji o działce i warstwach co popup mapy. Dane MPZP pobierają się dla punktu kliknięcia i znanego ID działki. Przeznaczenia są nad linkami do dokumentów. [Odbiór](reports/popup-mpzp-zaznaczonej-dzialki.md).

## D59 — Działka pod adresem, widok PDF i zakres RCN (2026-12-02)

Analiza działki może zaznaczyć parcelę w punkcie dokładnego adresu ze Startu. Adres pozostaje wspólną lokalizacją. PDF zachowuje kontur zaznaczenia i widoczną treść otwartego popupu. Standardowa ortofotomapa korzysta z WMTS GUGiK. Zakres całej miejscowości w RCN pomija ulicę tylko w tym module. [Odbiór](reports/uwagi-pdf-dzialki-rcn.md).

## D60 — Oczekiwanie na warstwy przed zapisem mapy w PDF (2026-12-02)

Zapis widoku czeka na aktywne warstwy do 42 sekund. Rozróżnia opóźnienie kafelków od niepełnego pokrycia usług. Po przekroczeniu limitu zapisuje dostępny obraz i wymienia braki. Zmiana widoku podczas oczekiwania anuluje zapis. [Odbiór](reports/pdf-czekaj-na-warstwy.md).

## D61 — Dane lokalu w PDF Analizy działki (2026-12-03)

Start przechowuje opcjonalny numer lokalu w bieżącej karcie, poza lokalizacją używaną do wyszukiwania. PDF Analizy działki może zawierać adres, dane Klimady i zapis świadectwa ze Startu. Dołączenie włącza się domyślnie, gdy punkt adresowy należy do jedynej działki dodanej do raportu. [Odbiór](reports/pdf-dane-lokalu.md).

## D62 — Układ i zakres raportu zbiorczego (2026-12-03)

Podgląd i PDF zawierają sekcje z wynikiem zapisanym dla bieżącej lokalizacji. Wykonana analiza bez wyników zachowuje status „Brak wyników”. Statystyki mają postać tabel, a wykresy Ofert i Gmin korzystają z już obliczonych danych. [Odbiór](reports/raport-laczny-czytelnosc.md).

## D63 — Nachylenie i profil terenu w Analizie działki (2026-12-02)

Nachylenie w procentach jest oddzielną, domyślnie wyłączoną warstwą z sześcioma przedziałami legendy. Mapa korzysta z wysokości GUGiK i dostosowuje odstęp punktów do przybliżenia. Profil tej samej powierzchni powstaje po narysowaniu linii, a wskaźnik wykresu pokazuje położenie na mapie. W panelu obowiązuje jeden model gruntu. [Wyniki i odbiór](reports/nachylenie-profil-terenu.md).

## D64 — Lokalny odbiór polityki CSP (2026-12-04)

Lokalny podgląd może wysyłać nagłówek CSP Report-Only. Scenariusze Edge zapisują naruszenia podczas testów z atrapami usług. Decyzja o egzekwowaniu polityki na Renderze wymaga osobnego sprawdzenia źródeł gminnych i historycznych narzędzi HTML. [Polityka i wyniki](docs/hosting-headers.md).

## D65 — Rysunek MPZP w PDF podczas animacji kafelków (2026-12-04)

Zapis obrazu korzysta z przezroczystości warstwy dla gotowych kafelków MPZP rysowanych na canvasie. Przejściowa przezroczystość kafelka w animacji Leaflet nie decyduje o obrazie raportu. Nadal rozróżniamy kafelki w trakcie pobierania, puste rastry i rysunki zasłonięte przez inne warstwy.

## D66 — Kolejka porównania ortofotomap i zapis do PDF (2026-12-04)

Pobieranie zdjęć porównawczych GUGiK nie wymaga klatek animacji przeglądarki. Eksport rysuje wczytane kafelki przy przezroczystości warstwy, aby odtworzyć obie strony i położenie separatora również w trakcie przejściowej animacji Leaflet. [Pomiary i scenariusz odbioru](reports/audyt-mapy-pdf.md).

## D67 — Zachowanie widoczności popupów na mapie (2026-12-04)

Kliknięcie punktu RCN przewija wyłącznie wyniki w tabeli. W obu modułach długi popup ma pierwszeństwo przed przyciskami zoomu, a w RCN także przed legendą cen. [Próby i scenariusz odbioru](reports/audit-popupy-rcn-podobne.md).

## D68 — Podpowiedź przy pustym widoku KIUT (2026-12-04)

Analiza działki sugeruje większe przybliżenie po potwierdzeniu, że poprawnie wczytane kafelki są przezroczyste w widocznej części mapy. Status błędu pobierania zachowuje własny komunikat. [Wyniki z Piły](reports/kiut-podpowiedz.md).

## D69 — Domyślny stan menu warstw Analizy działki (2026-12-04)

Grupy w panelu Warstwy mapy startują zwinięte. Stan rozwinięcia jest zachowywany podczas przełączania modułów w tej samej sesji. [Próba odbioru](reports/zwiniete-warstwy.md).

## D70 — Liczniki portali w Analizie cen ofertowych (2026-12-07)

„Przyjęte” pochodzi z końcowej listy ofert, według portalu widocznego w tabeli. Brak przypisania do statusu portalu powoduje komunikat o różnicy. Podsumowanie duplikatów uwzględnia dwa niezależne etapy. W starszej odpowiedzi mieszkaniowej, która zwraca tę samą liczbę pod dwiema nazwami, każdy duplikat jest liczony raz. [Próby i scenariusz odbioru](reports/oferty-liczniki.md).

## Zasady repozytorium

[FAKT: decyzja właściciela z 2026-10-26] Repozytorium jest publiczne. Nie zapisujemy w nim wartości sekretów, konfiguracji, tokenów, kluczy, danych osobowych ani identyfikatorów kont lub usług. Wyjątkiem jest niesekretna wartość trybu źródło danych RCN. Pięć repozytoriów źródłowych jest tylko do odczytu.

## Źródła do potwierdzenia w M1

- CORS `*` dla backendów RCN, Oferty, Działek i Podobnych: [FAKT: pomiar właściciela 2026-10-27; wynik w CONFIG.md].
- Punkt wejścia usługi Ofert `node server.js`: [FAKT z kodu: server.js:1-2,10-17; przegląd checkoutu zgodnego z wdrożonym SHA; reports/m1a-code-review.md C1].

## D71 — Próba wymuszania CSP lokalnie (2026-12-07)

Render pozostaje w trybie Report-Only. W scenariuszu RCN `Invalid InterceptionId` jest dopuszczalny tylko wtedy, gdy Edge potwierdził anulowanie tego samego żądania. Miesiąc użyty w teście dymka ma trzy stawki. Lista obrazów obejmuje jawnie wskazane źródła. Katalog MPZP nadal może wskazać dynamiczny host HTTPS dla `fetch`. Przy wymuszeniu skrypty w starszych, zapisanych plikach Narzędzi wymagają osobnego rozwiązania. [Wynik próby](reports/csp-naglowki.md).

## Kwalifikacja stawek RCN po audycie f5f7bcc

- Jedna obserwacja na potwierdzony akt wieloskładnikowy. Akt mieszany pozostaje z ceną całkowitą i bez stawki. Starszy RCN nie potwierdza pełnego składu gruntu zabudowanego.
- Przełącznik stawek niepotwierdzonych jest domyślnie wyłączony. Liczebność próby 0–2 ukrywa średnią i medianę. W przedziale 3–9 obowiązuje ostrzeżenie. Wyliczenie zakresu wartości nadal wykorzystuje współczynniki 0,8 i 1,2.
- Word z listą dla 0–2 stawek i XLSX są generowane lokalnie. Przy większej próbie zachowujemy dotychczasową formę Worda i dodajemy kwalifikację. [Wyniki](reports/rcn-klasy-stawek.md).

## D72 — Lokalny odbiór eksportów RCN z nowymi klasami (2026-12-08)

Fikcyjna próba eksportowa obejmuje osiem potwierdzonych stawek, rozszerzenie do czterdziestu i osobne wiersze wykluczone. Test używa przycisków aplikacji i zachowuje rzeczywistą strukturę Word i XLSX. Bazowy Word zastępuje odpowiedź zewnętrznego generatora. [Dowody i scenariusz](reports/rcn-fikstury-eksportow.md).

## D73 — Braki NMT, krok siatki, percentyle i wersja (2026-12-08)

Wartość 0 m zachowujemy po potwierdzeniu przez sąsiednie odczyty. Legenda PDF nachylenia korzysta z kroku siatki zapisanego rastra. Braki wskaźnika pomijamy w percentylu. Wersja stopki ma jedno źródło w konfiguracji. [Próby F2](reports/audyt-f2.md).

## D74 — Weryfikacja miejscowości w Ofertach (2026-12-10)

Przy promieniu 0 km Centrum sprawdza każdą ofertę przed użyciem w analizie. Wykorzystuje miejscowość, dostępne kody i adres odnośnika, jeżeli portal koduje w nim lokalizację. Wyniki sprzeczne albo bez potwierdzenia w rozpoznawanym odnośniku pomija osobno od duplikatów. [Wyniki i zakres](reports/oferty-zasieg.md).


## D75 — Odległość ofert komercyjnych (2026-12-10)

Wybór miejscowości zachowuje SIMC i TERYT. Wynik opieramy na lokalizacji z ogłoszenia. Jeśli dostępna jest tylko miejscowość, stosujemy odległość od jej punktu reprezentacyjnego. Zakres portali opisujemy jako częściowy. [Testy Pisza i zakres](reports/oferty-zasieg.md#kontynuacja--pisz-i-promień-30-km).


## D76 — Punkty referencyjne działek (2026-12-10)

Etykieta EGiB i lokalizacja po wyszukaniu używają wspólnego obliczenia środka w lokalnym układzie współrzędnych. Jeśli środek wypada poza działką, wybieramy punkt w jej granicach. [Wyniki pomiaru](reports/dzialki-polozenie-etykiet.md).


## D77 — Gotowe kafelki GUGiK HD w PDF (2026-12-11)

Mapę HD wczytujemy z CORS i używamy jej gotowych obrazów w zapisie PDF. Zapis korzysta z widoczności warstwy po doczytaniu kafelka i oznacza całkowicie przezroczysty kafelek jako brak obrazu. [Próby PDF](reports/ortofoto-hd-w-pdf.md).

## D78 — Statusy planu ogólnego gminy (2026-12-11)

- Rozdzielono projekt, plan w trakcie przyjmowania i plan obowiązujący według kategorii Rejestru Urbanistycznego. Nazwa ustawowa kategorii w trakcie przyjmowania obejmuje też uchwalone plany czekające na wejście w życie.
- W popupie rozróżniono datę wejścia w życie od początku wersji danych. Dla każdej gminy działa punktowy odczyt RU. Gminny WMS jest używany tylko wtedy, gdy podaje status zgodny z włączoną warstwą.
- W razie braku danych z usług dostępna jest opcjonalna kopia stref oficjalnie opublikowanego planu. Kopia Gołdapi obejmuje całą gminę, ma jawne źródło i ładuje się na żądanie. [Wyniki i kontrakty](reports/pog-statusy.md).

## D79 — Import listy działek (2026-12-11)

W Analizie działki wklejenie pełnych identyfikatorów zaznacza potwierdzone geometrie i dodaje je do szkicu PDF. Import korzysta z istniejącego zapytania ULDK i obsługuje wynik częściowy. Wspólna lokalizacja Startu zachowuje dotychczasową wartość. [Zakres i odbiór](reports/dzialki-import-listy.md).

## D80 — Oznaczenia i rysunek planu w popupie działki (2026-12-11)

W pop-upie planu miejscowego oznaczenia ze źródeł punktowych i z danych działki są widoczne nad uchwałą. Przy braku oznaczenia użytkownik może otworzyć fragment rysunku z obrysem działki. [Wyniki i odbiór](reports/mpzp-oznaczenia-popup.md).

## D81 — Rysunek MPZP w PDF i ręczny rozmiar popupu (2026-12-11)

Zapis widoku mapy zachowuje widoczną część rozwiniętego rysunku MPZP w popupie wraz z obrysem działki. W Analizie działki użytkownik może powiększyć lub zmniejszyć popup, a Widok mapy w PDF odtwarza jego stan z chwili dodawania widoku. [Wynik testów](reports/pdf-rysunek-i-rozmiar-popupu.md).

## D82 — Stawki z RCN w analizie lokali (2026-12-14)

- Lokale domyślnie uwzględniają także stawki zwracane przez dotychczasowe API z cen nieruchomości lub aktów. Interfejs oznacza źródło ceny i pozwala wybrać tylko stawki potwierdzone. Analiza lokali z potwierdzoną podstawą stawki nie jest uzależniona od liczby powiązanych działek ani budynków. [Odbiór](reports/rcn-stawki-lokali.md).


## D83 — Dane WroSIP w Analizie działki

Gdy wszystkie zwrócone działki pochodzą z powiatu wrocławskiego i brak grup rejestrowych, Centrum pokazuje oficjalną mapę powiatu razem z jej legendą. Gdy źródła planistyczne nie podają pełnego oznaczenia, popup pozwala rozwinąć informację WroSIP dla klikniętego punktu. Odpowiedź powiatu jest wyświetlana w ramce i pozostaje w domenie źródła. PDF zgłasza brak powiatowego rastra zamiast używać legendy krajowej. [Wyniki odbioru](reports/dzialki-wlasnosc-oznaczenia.md).

## D84 — Komunikaty o ograniczeniach przed eksportem

Komunikaty o błędach usług, niepełnych mapach i ograniczeniach prób są widoczne w aplikacji przed pobraniem. Wyniki, liczebności, zakresy, dane źródłowe i legendy trafiają do plików. Komunikat o pominięciu powiatowego rastra WroSIP pozostaje przy widoku mapy w roboczej liście. [Wyniki odbioru](reports/komunikaty-poza-raportami.md).

## D85 — Mapa własności w PDF

Zapis widoku własności wymaga widocznej warstwy grup rejestrowych. Zapis z krajowych geometrii automatycznie dołącza legendę z paletą Centrum. Gdy przeglądarka może tylko wyświetlić warstwę WroSIP, użytkownik może dodać do raportu własne obrazy mapy i odpowiadającej jej legendy. Informacja o ograniczeniu jest widoczna w aplikacji. [Próba i sposób odbioru](reports/mapa-wlasnosci-w-pdf.md).

## D86 — Rozbudowa raportu zbiorczego

Raport zbiorczy korzysta z transakcji przyjętych do statystyk RCN oraz zaznaczonych ofert. Podkład mapy transakcji ładuje się dopiero podczas tworzenia PDF. Dopisanie załącznika Analizy działki korzysta z tego samego generatora co raport osobny i zachowuje jego układ, także dla lokalu. Dane szkicu są powiązane z bieżącą lokalizacją. [Wyniki i sposób odbioru](reports/raport-zbiorczy-rynek-dzialka.md).

## D87 — Format adresów WMS w EZiUDP

Rozpoznawanie gminnego WMS dla MPZP przyjmuje adres HTTPS w czystej postaci oraz wartość z prefiksem `WMS=`. Adres po odczycie przechodzi dotychczasową walidację, a parametry WMS tworzy istniejący kod. [Odbiór MPZP i PDF w Olsztynie](reports/mpzp-ratusz-pdf.md).

## D88 — Grupy rejestrowe z GIS Białegostoku

Dla widoku Białegostoku miejskie dane mogą uzupełnić brakujące grupy, dopasowując pełne identyfikatory działek. Przy pustej odpowiedzi krajowej i środku widoku w zasięgu miasta można wyświetlić geometrię z GIS miasta. Mapa i PDF używają palety Centrum i podają źródło zastosowanych danych. [Wyniki odbioru](reports/mapa-wlasnosci-bialystok.md).

## D89 — Miejskie mapy własności przez usługę Działki

Dla Krakowa, Żor, Tychów, Piekar Śląskich i Sosnowca Centrum pokazuje mapę własności publikowaną przez miasto, gdy działki nie mają krajowych grup rejestrowych. Obrazy przekazuje usługa Działki z zamkniętą listą miast, ponieważ ich serwery nie pozwalają na zapis w PDF. Legenda w aplikacji i PDF jest legendą danego miasta. Tą samą drogą działa powiat wrocławski (WroSIP), co zastępuje opis rastra z D83 i dodawanie własnych obrazów z D85. Mapa własności z legendą trafia zawsze do jednego raportu PDF, bez osobnego wydruku. Grupę rejestrową działki z Białegostoku w karcie i raporcie uzupełnia GIS miasta. [Wyniki odbioru](reports/mapy-wlasnosci-miast.md).

## D90 — Dodatkowe źródła planów miejscowych

Gdy usługa krajowa nie podaje planu, Centrum czyta źródła miast i platform gminnych. Dane z serwerów bez CORS przekazuje usługa Działki z zamkniętą listą pięciu miast i 328 gmin. Odmów dostępu nie omijamy. Źródeł, które nie wskazują aktualnego planu, nie podłączamy. [Pomiar i wyniki](reports/mpzp-pokrycie.md).

## D91 — Plany ogólne spoza Rejestru i daty wejścia w życie

Gdy Rejestr Urbanistyczny nie podaje planu ogólnego, Centrum czyta usługę gminy (iGeoMap, Wrocław, Gdynia), a uchwałę i daty bierze z wykazu ułożonego z dzienników wojewódzkich i Rejestru. O tym, czy plan obowiązuje, decyduje data wejścia w życie. Plan uchwalony i projekt są zawsze opisane osobno. Nieważność części planu daje ostrzeżenie, ale nie ukrywa planu. [Pomiar i wyniki](reports/pog-pokrycie.md).

## D92 — Kopie stref planu ogólnego z dzienników urzędowych

Gdy Rejestr Urbanistyczny i usługa gminy nie podają stref uchwalonego planu, Centrum używa kopii przeliczonej z GML ogłoszonego z uchwałą. Kopie są w repozytorium w zwartym zapisie, bo dzienniki nie udostępniają stref punktowo, a pełne pliki mają po kilka megabajtów. Stref z uchwał unieważnionych w całości nie dodajemy z dzienników. [Zakres i kontrola](reports/pog-pokrycie.md).

## D93 — Unieważnione części planów ogólnych

Gdy rozstrzygnięcie nadzorcze unieważnia tylko część planu ogólnego, Centrum pokazuje tę część na mapie i sprawdza ją dla działki w jedynym raporcie PDF. Granice są przygotowane z dokumentów i zapisane w repozytorium, bo źródła planów nadal pokazują unieważnione strefy jak ważne. Rozstrzygnięcie przypisujemy po województwie, numerze i dacie uchwały, bo sam numer powtarza się między gminami. [Sposób i ograniczenia](reports/pog-pokrycie.md).

## D94 — Plany ogólne tylko ze źródeł na żywo

Aplikacja nie przechowuje danych o planach ogólnych, które wymagają odświeżania. Strefy, daty, uchwały i nieważność czyta na bieżąco z Rejestru Urbanistycznego, usług gmin i państwowego spisu usług. Decyzja zastępuje wykaz uchwał z D91 oraz D92, D93 i kopię Gołdapi. Skutkiem są braki tam, gdzie gmina nie opublikowała danych. [Zakres i skutki](reports/pog-pokrycie.md).

## D95 — Wszystkie strefy planu ogólnego na działce

Raport PDF wymienia wszystkie strefy planu ogólnego na działce z przybliżonym udziałem w powierzchni. Granice stref są pobierane na żywo przy dodawaniu działki. Bez kompletnej odpowiedzi raport podaje strefę z jednego punktu i zaznacza to przy niej. [Źródła i ograniczenia](reports/pog-pokrycie.md).

## D96 — Ochrona listy raportu

Aplikacja pyta o potwierdzenie, zanim zmiana lokalizacji usunie działki i widoki mapy z raportu Analizy działki. Dotyczy to też przycisku Wstecz. Przy odświeżaniu i zamykaniu strony ostrzega przeglądarka własnym komunikatem. Lista nadal nie jest zapisywana na dysku ani w przeglądarce.

## D97 — Grunty po aktach i nowy wykres cen RCN

W gruntach RCN jeden akt to jedna pozycja: cena całego aktu podzielona przez sumę powierzchni jego działek, z udziałami liczonymi proporcjonalnie. Grunt niezabudowany sprzedany z budynkiem albo lokalem nie jest pozycją tego modułu. Próg skrajnych cen liczy się osobno dla roku, jeśli rok ma co najmniej 30 transakcji. Wykres cen rozdziela rynek pierwotny i wtórny lokali, sam dobiera miesiąc, kwartał lub rok do liczby transakcji i przerywaną linią oznacza niepełne okresy. Bez wybranego rodzaju budynku wykres gruntów zabudowanych obejmuje budynki mieszkalne. Właściciel zgodził się 22 grudnia 2026 na potrzebną do tego zmianę w `rcn-web-app` i jej wdrożenie. Dotychczasowy RCN Analizator działa bez zmian.

## D98 — Mieszkania z ceną całego aktu

Gdy rejestr podaje przy mieszkaniu tylko cenę całego aktu, a akt obejmuje kilka lokali, cena nie jest już dzielona przez powierzchnię jednego mieszkania. Same mieszkania tworzą jedną pozycję: cena aktu podzielona przez sumę ich powierzchni. Mieszkanie sprzedane razem z garażem lub innym lokalem zostaje na liście bez stawki. Pozostałe mieszkania liczą się jak dotąd. Skład aktu dostarcza `rcn-web-app` w trybie `act_mode`; właściciel zgodził się na tę zmianę i jej wdrożenie 22 grudnia 2026.

## D99 — Raport Word zgodny z ekranem

Raport Word z Analizy RCN pokazuje ten sam wykres cen co ekran, a zdanie pod nim porównuje medianę z pierwszej i drugiej połowy okresu na tych samych danych. Grunt zabudowany bez jednostki porównawczej dostaje pełny raport z cenami całych nieruchomości, a nie samą listę. Opis metody mówi o cenie całego aktu, wybranej jednostce i pominiętych cenach skrajnych. Raport nadal powstaje w `rcn-web-app`; Centrum poprawia gotowy plik, więc usługa i dotychczasowy RCN Analizator zostają bez zmian. Liczba transakcji na ekranie w widoku cen całych nieruchomości obejmuje tylko te, z których liczona jest mediana. Załącznik nie ma kolumny z uwagami o podobieństwie. Bez powierzchni nieruchomości analizowanej raport pomija ocenę podobieństwa i tabelę transakcji najbardziej zbliżonych. Opis lokalizacji wymienia każde udogodnienie raz, a dalsze otoczenie tylko wtedy, gdy wnosi coś nowego.

## D100 — Grunt zabudowany domyślnie pokazuje domy

Filtr „Rodzaj budynku” jest od razu ustawiony na budynki mieszkalne z gospodarczymi i garażami, bez obiektów komercyjnych. Samodzielne garaże zaniżały medianę. Rejestr zapisuje garaże jako „transportu i łączności”, a budynki pomocnicze często jako „pozostałe niemieszkalne”, dlatego filtr dopuszcza oba rodzaje obok budynku mieszkalnego. Wybór „Wszystkie” pozostaje dostępny. Wykres przy wyborze „Wszystkie” używa tej samej definicji domów.

## D101 — Ocena lokalizacji od wybranej nieruchomości

Gdy w Start wybrano działkę lub adres, raport Word podaje ocenę lokalizacji liczoną od tego punktu, a nie od środka transakcji. Przy samej ulicy liczy ją od punktu orientacyjnego i to zaznacza. Centrum wysyła do istniejącej usługi drugie, małe zapytanie z samym punktem i trzema fikcyjnymi transakcjami bez położenia, równocześnie z głównym raportem. Z odpowiedzi bierze tylko pasek, opis, tabelę punktów i zdanie podsumowania. Gdy ocena nie przyjdzie, zostaje dotychczasowa. Usługa `rcn-web-app` pozostaje bez zmian.

## D102 — Wybrana nieruchomość na mapie w raporcie Word

Na mapie transakcji w raporcie Word czarny romb pokazuje nieruchomość wybraną w Start, a przy samej ulicy jej punkt orientacyjny. Legenda pod mapą go objaśnia. Centrum dorysowuje go na gotowym obrazie, bo kadr mapy wynika wprost z położenia wysłanych transakcji. Zmiana sposobu kadrowania mapy w `rcn-web-app` wymaga zmiany `report-word-map-marker.js`. Gdy punkt wypada poza kadrem, mapa zostaje bez znacznika.

## D103 — Odległość w ocenie podobieństwa

Gdy w Start wybrano działkę lub adres, Centrum wysyła do raportu Word odległość każdej transakcji od tego punktu. Usługa używa jej w ocenie podobieństwa z dotychczasową wagą lokalizacji i nie przyznaje za nią punktów od 1,5 km. Transakcja bez położenia jest traktowana jak odległa. Przy wyszukiwaniu po ulicy zostaje porównanie nazw ulic, a przy samej ulicy ze Startu dotychczasowa ocena.

## D104 — Jedna ocena podobieństwa na ekranie i w raporcie Word

„Znajdź podobne” liczy podobieństwo w Centrum tym samym wzorem, którego usługa używa w raporcie Word: powierzchnia, odległość od działki lub adresu ze Startu (D103), z wagami ustawionymi w filtrach (domyślnie 60% i 40%). Rynek nie ma wagi, bo zawęża go filtr i nie różnicuje wyników; usługa dostaje dla niego jawne zero. Data transakcji nie wpływa już na ocenę. Zmiana wag od razu przelicza wynik. Kolumna „Podobieństwo” jest w tabelach wszystkich rodzajów nieruchomości, ale tylko w tym trybie. Zmiana wzoru w `rcn-web-app` wymaga zmiany `similarity.js`.

## D105 — Filtry „Znajdź podobne” działają w Centrum

„Znajdź podobne” pobiera z usługi te same transakcje co „Szukaj”, a filtr powierzchni i ceny za m² stosuje Centrum. Wcześniej usługa odrzucała transakcje różniące się powierzchnią o ponad 20%, także przy ustawieniu „wszystkie” i przy własnym zakresie. Zmiana filtra po wyszukaniu działa od razu na pełnym zbiorze.

## D106 — „Pomiń” zostaje po ponownym wyszukaniu

Transakcje ręcznie pominięte w Analizie RCN zostają pominięte po ponownym wyszukaniu, zmianie rodzaju nieruchomości i powrocie z innej zakładki. Przywraca je odznaczenie, „Wyczyść” albo odświeżenie strony. Transakcję rozpoznaje numer transakcji razem z numerem wpisu. Nietypowe powierzchnie działek właściciel wyklucza ręcznie, więc aplikacja ich nie odrzuca. Przycisk „Pominięte” przy tabeli pokazuje same pominięte pozycje. Podgląd zmienia tylko tabelę na ekranie, bez wpływu na statystyki i raporty.

## D107 — Tabela domów bez jednostki porównawczej

Dopóki nie wybrano jednostki porównawczej, tabela gruntów zabudowanych nie pokazuje kolumn „Cena/m²”, „Pow. porównawcza m²” i „Kondygnacje”. Po wyborze jednostki kolumny wracają.

## D108 — Liczba transakcji przy jednostkach porównawczych

Lista jednostek porównawczych pokazuje, ile transakcji trafi do statystyk po wyborze każdej z nich. Liczba uwzględnia bieżące filtry, skrajne ceny i pominięte transakcje. Przy przeliczniku z kondygnacjami pojawia się po wpisaniu domyślnych kondygnacji.

## D109 — Automatyczne kondygnacje domów w RCN

Po wyborze jednostki zależnej od kondygnacji aplikacja uzupełnia je na bieżąco z usług publicznych. Budynek łączymy z transakcją przez numer działki i zgodność powierzchni zabudowy. Dom stojący częściowo na sąsiedniej działce dobieramy tylko przy zgodnej liczbie budynków i powierzchni. Liczbę bierzemy z ewidencji budynków, a gdy pole jest puste, z BDOT10k. Do powierzchni porównawczej wchodzi sam dom (D125). Ręczny wpis ma pierwszeństwo, a brak danych zostawia pole puste. Domy o nieznanej liczbie kondygnacji są w tabeli, ale nie wchodzą do statystyk jednostki „pow. zabudowy, 1 kondygnacja”. Naraz sprawdzamy najwyżej cztery transakcje, a po serii błędów usługi pobieranie się zatrzymuje. Brakujące kondygnacje ponawiamy co minutę, najwyżej pięć razy na jedno wyszukiwanie. Raport Word i plik XLSX czekają na koniec uzupełniania, a gdy usługa nie odpowiada, powstają od razu z dostępnych danych.

## D110 — Jedna jednostka w całym porównaniu domu

Wartość każdej nieruchomości, transakcyjnej i analizowanej, dzielimy przez jej powierzchnię porównawczą ustaloną tym samym wzorem. Ekran, PDF i Word porównują ceny za m² tej jednostki, a nie ceny całych nieruchomości. „1 kondygnacja” to 100% powierzchni zabudowy. Gdy podano wartość nieruchomości analizowanej bez danych do jej powierzchni porównawczej, raport Word prosi o ich uzupełnienie. Tabele grup i miejscowości w Wordzie też podają ceny za m² jednostki. Przeliczamy je tylko przy zgodnej liczebności grup. Ocena podobieństwa domów porównuje powierzchnię porównawczą zamiast powierzchni działki, gdy podano dane nieruchomości analizowanej. Kolejność i procenty ustala wtedy Centrum, a usługa dostaje gotową kolejność z zerowymi wagami. Filtr powierzchni w „Znajdź podobne” też dotyczy wtedy powierzchni porównawczej. Własny zakres od–do przechodzi na nią od razu po wyborze jednostki, a tolerancja po podaniu danych nieruchomości analizowanej. Kondygnacje uzupełniamy dla wszystkich domów z okresu i obszaru, także tych jeszcze niewidocznych z powodu filtra. Dom, dla którego źródła nie podają kondygnacji, nie przechodzi włączonego filtra. Dom czekający na odpowiedź usługi zostaje w tabeli poza statystykami, żeby przy awarii dało się wpisać kondygnacje ręcznie. Po podaniu danych nieruchomości analizowanej „Znajdź podobne” stosuje dla domów domyślną tolerancję ±20%, dopóki użytkownik nie wybierze innego sposobu filtrowania.

## D111 — Średnie wg ulic tylko z policzoną średnią

Średnią dla ulicy liczymy od trzech transakcji. Ulic z mniejszą liczbą nie pokazujemy na ekranie ani w pliku XLSX, a pozostałe pokazujemy wszystkie, bez limitu. Kolumna z różnicą porównuje średnią ulicy ze średnią wszystkich transakcji w statystykach. Obok jest udział rynku pierwotnego, liczony z transakcji o znanym rynku. Tabelę na ekranie można sortować nagłówkami, domyślnie od ulic z największą liczbą transakcji. Kliknięcie ulicy zawęża do niej tabelę transakcji i przybliża mapę, a punkty z pozostałych ulic przygasza. Na wykresie cen w czasie dochodzi linia tej ulicy, liczona tą samą miarą co pozostałe i tylko z okresów z co najmniej 3 jej transakcjami, oraz kropka dla każdej jej transakcji. Statystyki, raporty i plik XLSX się nie zmieniają. Powrót do wszystkich transakcji znów pokazuje na mapie całość. Gdy żadna ulica nie ma średniej, znika cała tabela i arkusz. Tabela działa przy lokalach, działkach i domach, a przy domach po wybraniu jednostki porównawczej. Na ekranie nie pokazujemy jej, gdy jedyną pozycją jest „brak ulicy”. Ulice o tej samej nazwie z różnych miejscowości są rozdzielone. Gdy większość transakcji nie ma ulicy, a działki leżą w co najmniej dwóch obrębach, tabela i arkusz dzielą transakcje na obręby z numerów działek. Nazwy obrębów podaje na bieżąco ULDK, jednym zapytaniem na gminę, a bez odpowiedzi zostają numery. Tabela transakcji, mapa, raporty Word i PDF oraz pozycje dodawane do Rozkładu nieruchomości podobnych opisują transakcje bez adresu nazwą obrębu i numerem działki, na przykład „Spręcowo, dz. 111/5”. Pełny identyfikator jest w podpowiedzi, w kolumnie „ID działki” i w pliku XLSX.

## D112 — Węższe przedziały rozkładu stawek RCN

Wykres „Rozkład stawek transakcyjnych” w raporcie zbiorczym ma około 8 przedziałów zamiast 4. Ich szerokość wyznacza środkowe 90% stawek, a dalsze wartości trafiają do skrajnych słupków „poniżej …” i „… i więcej”. Wykres nadal obejmuje wszystkie stawki, a statystyki się nie zmieniają. Przedziały ofert zostają bez zmian.

## D113 — Średnie wg ulic lub obrębów w raporcie zbiorczym

Raport zbiorczy ma pod wykresem stawek tabelę średnich wg ulic albo obrębów, tę samą co na ekranie RCN. Mieści do 10 pozycji z największą liczbą transakcji i podaje ich liczbę, średnią cenę za m² oraz różnicę od średniej wszystkich transakcji. Tabeli nie ma, gdy nie widać jej na ekranie RCN. Pełna lista jest w pliku XLSX.

## D114 — Wykres cen w czasie w raporcie zbiorczym

Raport zbiorczy ma pod tabelą średnich ten sam wykres cen w czasie co raport Word, z takim samym podpisem i zdaniem o zmianie mediany. Wykres obejmuje wszystkie transakcje ze statystyk, bez linii ulicy wybranej na ekranie. Obraz powstaje dopiero przy pobieraniu PDF. Bez okresu z co najmniej 3 transakcjami wykresu nie ma.

## D115 — Raport PDF czeka na kondygnacje

Po przejściu do raportu moduł RCN dalej uzupełnia kondygnacje w tle. Karta RCN w raporcie pokazuje postęp, a PDF powstaje dopiero po zakończeniu, tak jak raport Word i plik XLSX. Gdy usługa kondygnacji nie odpowiada, raport nie czeka.

## D116 — Raport PDF czeka na starsze transakcje

Przy dużych wyszukiwaniach RCN najpierw pokazuje najnowsze transakcje, a starsze dobiera w tle. Raport PDF powstaje dopiero po ich dobraniu, a karta RCN pokazuje postęp. Po przerwaniu dobierania albo błędzie usługi raport obejmuje to, co udało się pobrać.

## D117 — Ustawienia startowe

Analiza RCN zaczyna od ostatnich 12 miesięcy, także po „Wyczyść”. W Starcie sposób wyszukiwania nie jest wybrany z góry: pola formularza pojawiają się dopiero po jego wybraniu. Zapisana lokalizacja nadal otwiera się ze swoim sposobem wyszukiwania.

## D118 — Krótsze adresy pod mapą w raporcie zbiorczym

Adresy z jednego punktu mapy mają wspólną ulicę i listę numerów, np. „Alfa, Aleja Lipowa 18, 20, 26”. Przed aleją, placem, rondem i osiedlem nie ma „ul.”. Opisy działek bez adresu zostają bez zmian.

## D119 — Opisy pod mapą od największej liczby transakcji

Mapa w raporcie zbiorczym numeruje do 12 punktów, zaczynając od tych z największą liczbą transakcji. Punkt zbyt blisko już opisanego jest pomijany, żeby numery się nie nakładały. Przy równych liczbach decyduje kolejność danych. Gdy w jednym budynku bez adresu jest więcej niż 8 lokali, opis podaje sam budynek.

## D120 — Średnia cena w tabeli pod mapą

Tabela pod mapą w raporcie zbiorczym podaje średnią cenę za m² z transakcji w danym punkcie, liczoną z tych samych stawek co statystyki. Pokazuje ją także przy jednej lub dwóch transakcjach, bo liczba transakcji jest w kolumnie obok. Gdy żaden opisany punkt nie ma stawki, kolumny nie ma.

## D121 — Analizowana nieruchomość na mapie w raporcie zbiorczym

Czerwony kwadrat pokazuje na mapie transakcji działkę lub adres wybrany w Starcie, a opis pod mapą podaje, co oznacza. Przy samej ulicy opis mówi o punkcie orientacyjnym ulicy. Przy wyborze samego obszaru znaku nie ma. Mapa obejmuje też tę nieruchomość, a numery transakcji nie zachodzą na jej znak.

## D122 — Najbliższe transakcje w raporcie zbiorczym

Pod mapą jest tabela do 10 transakcji leżących najbliżej adresu lub działki ze Startu: adres, odległość w linii prostej, data, powierzchnia i cena za m². Korzysta z tych samych transakcji co statystyki, a powierzchnia to ta, przez którą podzielono cenę. Przy domach bez jednostki porównawczej tabela podaje powierzchnię gruntu i całą cenę. Przy równej odległości pierwsza jest nowsza transakcja. Dla samej ulicy lub obszaru tabeli nie ma.

## D123 — Średnia z najbliższych transakcji

Pod tabelą najbliższych transakcji jest ich średnia cena za m² i różnica od średniej z całej analizy. Linia nie pojawia się, gdy tabela obejmuje wszystkie transakcje z położeniem, bo powtarzałaby średnią z podsumowania, ani przy domach bez jednostki porównawczej.

## D124 — Kolumna „Odległość” w tabeli transakcji RCN

Gdy w Starcie wybrano adres lub działkę, tabela transakcji ma za datą kolumnę „Odległość” w linii prostej, z sortowaniem. Liczy ją ta sama funkcja co tabelę „Najbliższe transakcje” w raporcie PDF. Domyślna kolejność tabeli, statystyki, eksport XLSX i raport Word się nie zmieniają.

## D125 — Powierzchnia porównawcza to sam dom

Gdy akt obejmuje dom razem z garażem lub budynkiem gospodarczym, powierzchnia zabudowy i kondygnacje dotyczą tylko budynku mieszkalnego z ewidencji. Tak samo należy podać powierzchnię nieruchomości analizowanej. Wzór się nie zmienia. Budynki dobieramy po działce i zgodności powierzchni z aktem. Gdy powierzchnia się nie zgadza, wystarczy, że na działkach stoi jeden budynek mieszkalny, nie większy niż zabudowa z aktu. Domu, którego nie da się wydzielić, nie liczymy bez ręcznego wpisu kondygnacji, a domyślna liczba go nie obejmuje. Transakcje bez powierzchni zabudowy lub położenia, zwykle najnowsze, dostają je z ewidencji po numerze działki. Położenie uzupełniamy także bez wybranej jednostki porównawczej. Akty bez budynku mieszkalnego liczymy jak dotąd, ze wszystkimi budynkami.

## D126 — Domy sprzedane jako lokale

Przy gruntach zabudowanych i jednostce „pow. użytkowa” jest pole „Dołącz domy sprzedane jako lokale”, domyślnie wyłączone. Dołącza połówki bliźniaków i szeregówki, które Rejestr zapisuje jako lokale z dokładną powierzchnią użytkową. Za dom uznajemy lokal mieszkalny od 80 m², położony na pierwszej kondygnacji, w budynku mieszkalnym zajmującym według ewidencji mniej niż 300 m². Próba na 7 gminach: z 222 lokali, dla których znany był inny lokal z tego samego budynku, w 210 oba stały obok siebie i miały piętro, w 5 drugi lokal leżał wyżej. Mieszkanie na całym parterze małego budynku może przejść przez tę regułę, takie pozycje użytkownik pomija ręcznie. Cena to cena lokalu, a gdy Rejestr podaje tylko cenę aktu, bierzemy ją pod warunkiem, że w akcie jest jedno mieszkanie. Obszar, okres, rynek i ceny od–do są te same co przy gruntach, a powierzchnia gruntu tych domów nie jest znana. W tabeli i pliku XLSX mają opis „dom sprzedany jako lokal”, a raporty podają ich liczbę. Inne jednostki porównawcze się nie zmieniają. Raporty czekają na pobranie tych domów.

## D127 — Powierzchnia porównawcza w załączniku raportu Word

Po wybraniu jednostki porównawczej tabela transakcji w załączniku raportu Word pokazuje „Pow. porówn. m²” zamiast „Pow. gruntu m²”, z dokładnością do 0,01 m². Cena podzielona przez tę powierzchnię daje cenę za m² z tego samego wiersza. Bez jednostki porównawczej zostaje powierzchnia gruntu. Kolejność transakcji przy wybranej jednostce ustala Centrum, także bez danych nieruchomości analizowanej, a data w każdym wierszu potwierdza dopasowanie.

## D128 — Średnia powierzchnia porównawcza w raporcie PDF

Dla gruntów zabudowanych z wybraną jednostką raport zbiorczy podaje „Średnią powierzchnię porównawczą” zamiast „Średniej powierzchni gruntu”. Domy sprzedane jako lokale nie mają powierzchni gruntu, więc średnia działek pochodziła tylko z części transakcji.

## D129 — Weryfikacja wartości domu na podstawie podobnych domów

Cel: cena całej nieruchomości podzielona przez powierzchnię domu, a gdy powierzchnia użytkowa nie jest znana, przez powierzchnię porównawczą. Jednostka „pow. zabudowy, powyżej 1 kond. × kond. × 0,8” liczy dom z jedną kondygnacją jako 100% powierzchni zabudowy, a wyższy jako powierzchnię zabudowy × kondygnacje × 0,8. Wcześniej mnożyła przez 0,8 także domy z jedną kondygnacją.

Sprawdzenie na transakcjach od 2025 r. w powiatach wrocławskim, olsztyńskim i giżyckim: numer budynku z RCN odnaleziono w EGiB dla 933 z 934 domów. Kondygnacje podawała tylko ewidencja giżycka, w pozostałych dwóch powiatach pochodzą z BDOT10k i brakuje ich dla ok. 1/3 domów, głównie nowych. W powiecie wrocławskim, na 151 domach ze znaną powierzchnią użytkową i kondygnacjami, stosunek powierzchni użytkowej do zabudowa × kondygnacje przy dwóch kondygnacjach wynosi 0,75. Domy z jedną kondygnacją według BDOT10k często mają użytkowe poddasze, dlatego porównujemy je między sobą.

599 domów wyceniono na podstawie pozostałych i porównano z ceną z aktu. Połowa wycen myliła się o mniej niż 28% przy poprzednim wzorze, 24% przy nowym i 21% po ograniczeniu do 15 najbliższych domów z tej samej grupy kondygnacji (jedna albo więcej) i o powierzchni porównawczej ±30%. Taki dobór stosuje „Wartość wg podobnych domów”: mediana ceny za m² razy powierzchnia porównawcza, z przedziałem od pierwszego do trzeciego kwartyla. Potrzeba co najmniej 5 domów. Bez punktu nieruchomości liczą się wszystkie pasujące z wybranego obszaru. Wynik jest na ekranie oraz w raportach PDF i Word.

Dane mojego domu (powierzchnia zabudowy, kondygnacje) aplikacja wpisuje sama z tych samych źródeł, gdy w Starcie wybrano działkę z jednym budynkiem mieszkalnym albo adres. Można je zmienić.

## D130 — Podgląd domów użytych do wyliczenia wartości

Przycisk „Podobne domy” nad tabelą transakcji zostawia w niej tylko domy, z których policzono „Wartość wg podobnych domów”. Pominięcie domu od razu przelicza wartość i dobiera następny pasujący dom. Podgląd nie zmienia statystyk ani raportów.

## D131 — Podobne domy w raporcie PDF

Gdy policzono „Wartość wg podobnych domów”, raport PDF zamiast „Najbliższych transakcji” pokazuje domy, z których ją policzono: adres, odległość, datę, powierzchnię porównawczą, cenę i cenę za m², a pod tabelą wyliczenie (mediana × powierzchnia porównawcza). Tabela ma najwyżej 15 wierszy; więcej pasujących domów może być tylko bez punktu nieruchomości i wtedy zostają te o najbliższej powierzchni. Pominięte transakcje do niej nie trafiają.

## D132 — Bez przyjmowania kondygnacji

Aplikacja nie przyjmuje liczby kondygnacji, której nie zna. Pochodzi ona wyłącznie z ewidencji, BDOT10k, Rejestru albo z ręcznego wpisu użytkownika, tak jak w operacie szacunkowym. Usunięto pole „Domyślne kondygnacje” oraz przyjmowanie jednej kondygnacji dla małych garaży i budynków gospodarczych. Transakcja bez danych nie wchodzi do statystyk, dopóki użytkownik nie wpisze kondygnacji w tabeli.

## D133 — Trzy jednostki porównawcze domów, grunt tylko jako informacja

Moduł „Grunt zabudowany” nie używa powierzchni działki do żadnych obliczeń: nie ma jej w polach nieruchomości analizowanej, filtrach ani w ocenie podobieństwa. Powierzchnię gruntu z Rejestru aplikacja nadal pokazuje jako informację: w tabeli, kafelkach, okienku na mapie, XLSX oraz w raportach PDF i Word.

Zawsze wybrana jest jedna z trzech jednostek: powierzchnia użytkowa, powierzchnia zabudowy albo powierzchnia użytkowa wyliczona z zabudowy (1 kondygnacja = 100% zabudowy, więcej = zabudowa × kondygnacje × 0,8; domyślna). Przez tę samą jednostkę dzielona jest wartość nieruchomości analizowanej i cena każdej transakcji. Opcja „brak — same wyniki” została usunięta.

Powierzchnia zabudowy obejmuje domy o dowolnej liczbie kondygnacji i nie wymaga jej podania. Gdy domu nie da się oddzielić od garażu lub innych budynków, transakcja nie wchodzi do statystyk, bo miałaby inną jednostkę niż pozostałe.

Przy pustym polu kondygnacji jest link do Street View w miejscu transakcji.

## D134 — Jednostka domów wybierana jednym kliknięciem albo same ceny

Nad wynikami modułu „Grunt zabudowany” są cztery przyciski: same ceny transakcji, powierzchnia użytkowa, powierzchnia zabudowy, powierzchnia zabudowy i kondygnacje (pum = zabudowa × kondygnacje × 0,8). Każdy pokazuje, ile transakcji trafi do analizy. Zawsze działa tylko jeden wybór. Kliknięcie przelicza transakcje i nieruchomość analizowaną oraz ustala treść raportów PDF, Word i pliku XLSX.

Po wyszukaniu działają same ceny transakcji: statystyki, wykresy, mapa i raporty podają wtedy ceny całych nieruchomości, bez ceny za m². Zmienia to D133, w której zawsze była wybrana jedna z trzech jednostek.

Sama powierzchnia zabudowy porównuje tylko domy z jedną kondygnacją (100% zabudowy), po stronie transakcji i nieruchomości analizowanej. To także zmiana wobec D133. Wzór z kondygnacjami obejmuje domy o każdej znanej ich liczbie. Kondygnacje, których brakuje, można wpisać w tabeli z pomocą linku do Street View.

Powierzchnię użytkową, powierzchnię zabudowy i kondygnacje swojego domu wpisuje się raz, a wybrana jednostka bierze z nich potrzebne dane. Dane domów z ewidencji pobierają się także przed wyborem jednostki, bo bez nich nie da się podać liczb na przyciskach. Raporty czekają tylko na dane potrzebne wybranej jednostce.

## D135 — Domy bez liczby kondygnacji na górze tabeli

Przy jednostkach z powierzchnią zabudowy tabela zaczyna się od domów, którym brakuje kondygnacji. Po wpisaniu liczby dom wraca na swoje miejsce, a na górze jest następny do uzupełnienia. Pominięte transakcje nie trafiają na górę. Sortowanie według innej kolumny działa jak dotąd.

## D136 — Wzór z kondygnacjami także wymaga powierzchni samego domu

Gdy dom sprzedano z garażem lub innym budynkiem i nie udało się ustalić powierzchni samego domu, transakcja nie wchodzi do statystyk także przy wzorze z kondygnacjami. Wpisanie kondygnacji tego nie zmienia, bo wzór objąłby wszystkie budynki. Dotąd zasada obowiązywała tylko przy samej powierzchni zabudowy (D133).

## D137 — Aktualizacja cen na datę analizy

We wszystkich trzech modułach Analizy RCN można podać roczną zmianę cen w procentach i dzień, na który ceny mają być przeliczone. Domyślnie pole jest puste i liczą się ceny z aktów. Wzór: cena z aktu × (1 + zmiana roczna × liczba dni od transakcji / 365).

Aplikacja wylicza zmianę z linii trendu cen transakcji w statystykach, razem z przedziałem 95%. Rynek pierwotny i wtórny mają w tym wyliczeniu osobne poziomy cen, żeby zmiana ich udziału nie udawała zmiany cen. Wynik pojawia się od 10 transakcji i pół roku danych. Sam niczego nie zmienia: użytkownik go przyjmuje, wpisuje własną wartość albo zostawia ceny z aktów.

Po aktualizacji przeliczone są statystyki, średnie według ulic, kolory na mapie, wartość według podobnych domów i raporty. Cena z aktu zostaje widoczna obok w tabeli, w plikach i przy adresach w raportach. Wykres cen w czasie, filtry ceny i odrzucanie skrajnych cen używają cen z aktów. Zmiana modułu i „Wyczyść” kasują wpisaną wartość.

## D138 — Porównanie parami

We wszystkich trzech modułach Analizy RCN można zaznaczyć w tabeli od 3 do 5 transakcji i porównać je parami z analizowaną nieruchomością. Użytkownik podaje cechy, ich wagi oraz oceny (gorsza, przeciętna, lepsza) swojej nieruchomości i każdej transakcji. Aplikacja podpowiada tylko nazwy cech. Wag ani ocen nie zakłada, a cecha bez wagi nie bierze udziału. Wynik pojawia się, gdy wagi dają 100% i wszystkie oceny są podane.

Zakres cechy to waga × (cena maksymalna − cena minimalna). Poprawka to różnica ocen w stosunku do całej skali × zakres cechy. Cena minimalna i maksymalna pochodzą z transakcji w analizie, można je zmienić. Średnia cen po poprawkach pomnożona przez powierzchnię porównawczą daje wartość; przy samych cenach transakcji wartością jest sama średnia. Ceny są w tej samej jednostce i po tej samej aktualizacji (D137) co reszta analizy. Każdy krok jest zaokrąglany, żeby działania w raporcie dało się sprawdzić na kalkulatorze.

Tabele trafiają do raportu PDF, do Worda przed rozdziałem 7 i do osobnego arkusza XLSX. „Wyczyść” kasuje porównanie, a zmiana modułu zachowuje je osobno dla każdego modułu.

## D139 — Ceny ofertowe obok transakcyjnych

Analiza RCN pokazuje, o ile procent mediana cen ofertowych różni się od mediany cen transakcji. Oferty pobierają się same po wyniku RCN, raz dla miejscowości i rodzaju nieruchomości, z tej samej usługi co zakładka Analiza cen ofertowych. Porównanie używa ofert z zakresu powierzchni transakcji przyjętych do analizy i tej samej jednostki: cena za m² albo cena całego domu. Wymaga co najmniej trzech ofert.

Porównania nie ma, gdy transakcje są zawężone do ulicy, promienia, obszaru z mapy, rynku lub przeznaczenia, gdy obejmują gminę z wieloma miejscowościami oraz przy powierzchni zabudowy, bo ofert nie da się zawęzić tak samo. Liczba trafia do PDF, Worda i arkusza Statystyki.

GUS odrzuca zapytania usługi Ofert o kody miejscowości, dlatego zakres miejscowości rozszerza D140.

## D140 — Oferty bez pytania GUS

Centrum wysyła do usługi Ofert kod TERYT, SIMC oraz nazwy powiatu i gminy. Usługa korzysta z tych danych i nie odpytuje GUS, więc oferty działają w całej Polsce, a nie tylko w miastach z jej listy awaryjnej. Zapytania bez powiatu działają po staremu. Domy w Domiporcie są szukane we właściwym województwie, wcześniej zawsze w warmińsko-mazurskim.

Zmianę w repozytorium Analizator-cen-ofertowych (`d8e860f`) wprowadzono i wdrożono za zgodą właściciela z 2026-12-23.

## D141 — Miejscowość w ofertach z listy Centrum

W zakładce Analiza cen ofertowych można wpisać miejscowość bez wybierania jej w Start. Podpowiedzi pochodzą ze słownika SIMC, z którego korzysta Start, a nie z GUS przez usługę Ofert. Lista pomija części miejscowości, bo portale ich nie rozróżniają. Powtarzającą się nazwę zawęża dopisana gmina, powiat lub województwo. Miasto wybrane w Start jako cała gmina jest wpisywane od razu.

Miejscowość wybrana w Start nadal obowiązuje w zakładce i nie da się jej tam zmienić.

## D142 — Oferty całego miasta w raportach

Zaznaczone oferty trafiają do raportu zbiorczego także wtedy, gdy w Start wybrano miasto jako gminę, bez miejscowości. Raport Word z Analizy RCN przyjmuje takie oferty, gdy analiza obejmuje całą gminę miejską. W gminie miejsko-wiejskiej transakcje obejmują też wsie, więc do Worda potrzebna jest miejscowość.

Oferty dla innej miejscowości niż wybrana w Start są widoczne w zakładce, ale nie trafiają do raportów.

## D143 — Lokale przy numerze działki w jednym opisie

Opis punktu pod mapą w raporcie zbiorczym łączy numery lokali także wtedy, gdy budynek jest podany z działką, np. „Alfa, dz. 14/1, bud. 1, lok. 5, 69, 107”. Powyżej 8 lokali zostaje sam budynek, jak w D119. Numery samych działek nadal nie są łączone.

## D144 — Strefa planu ogólnego przy działkach bez przeznaczenia

Przy transakcjach gruntów niezabudowanych, dla których rejestr cen nie podaje przeznaczenia albo podaje „inne” lub „brak planu i warunków”, Centrum pobiera na żywo strefę obowiązującego planu ogólnego z Rejestru Urbanistycznego. Strefa jest podpisana osobno w tabeli i szczegółach, a w XLSX ma własną kolumnę. Nie zastępuje wpisu z rejestru.

Strefę odczytujemy w jednym punkcie wewnątrz każdej działki z aktu. Bez obrysów wszystkich działek strefy nie ma. Plan przed datą wejścia w życie albo z nieważną uchwałą nie daje strefy. Plan ogólny obejmuje całą gminę, więc po trzech pustych odpowiedziach nie pytamy o jej kolejne działki.

Filtr „Wpis w rejestrze lub strefa planu ogólnego” działa na pobranych transakcjach, bez nowego wyszukiwania. Wybrane przeznaczenie jest opisane w raporcie zbiorczym, Wordzie i XLSX. Pomiar w 24 gminach (23.12.2026): użyteczny wpis miało 52% z 2960 transakcji, a strefę podało 10 gmin. Plany miejscowe dały przeznaczenie dla 15 ze 115 działek bez wpisu, dlatego ich tu nie używamy.

## D145 — Szerokość i długość działek w transakcjach

Przy gruntach niezabudowanych Centrum podaje przybliżone wymiary działki z obrysu, który przychodzi razem z transakcją. Są to boki najmniejszego prostokąta opisanego na działce. Nie ma dodatkowych zapytań. Wymiary są w tabeli (sortowanie według szerokości), w okienku na mapie i w XLSX, gdzie szerokość i długość mają też osobne kolumny liczbowe.

Działka wypełniająca mniej niż 70% prostokąta jest oznaczona jako nieregularna. Kilka działek z jednego aktu, które razem wypełniają co najmniej 70% wspólnego prostokąta, dostaje jeden wymiar z dopiskiem „razem”. W innym akcie podajemy wymiary trzech największych działek. W obu przypadkach nieregularnych kolumny liczbowe zostają puste. Bez obrysów wszystkich działek z aktu wymiarów nie ma.

Pomiar w 5 gminach (23.12.2026): połowa z 383 pojedynczych działek wypełnia prostokąt w co najmniej 90–99%, zależnie od gminy, a poniżej 70% jest 45. Powierzchnia obrysu bywa mniejsza od powierzchni transakcji, bo ta obejmuje także udział we wspólnej działce, zwykle w drodze.

## D146 — Wymiary i strefa działki analizowanej nad tabelą

Gdy w Start wybrano działkę, nad tabelą transakcji gruntów niezabudowanych Centrum pokazuje jej wymiary i strefę planu ogólnego. Obrys pochodzi na żywo z ULDK, a wymiary i strefę liczy ten sam kod co przy transakcjach (D144, D145), więc wartości można porównywać wprost. Po błędzie usługi kolejna próba następuje po minucie, najwyżej pięć razy. Gdy Rejestr Urbanistyczny nie podaje strefy, widać same wymiary.

## D147 — Wymiary i strefa w porównaniu parami

W gruntach niezabudowanych porównanie parami podaje dla działki analizowanej i każdej wybranej transakcji wymiary oraz przeznaczenie z rejestru i strefę planu ogólnego. To informacja przy ustalaniu ocen, która nie zmienia wag, poprawek ani wartości. Strefę pobieramy tu także dla transakcji z wpisem w rejestrze, bo dla działki analizowanej znamy tylko strefę. Te same dane są w arkuszu XLSX, raporcie Word i raporcie zbiorczym PDF.

## D148 — Kondygnacje domów bez odczytu z BDOT10k

Warunki usługi WMS BDOT10k wykluczają automatyczne pobieranie i kolekcjonowanie opisów przez GetFeatureInfo, dlatego Centrum nie odczytuje już z niej kondygnacji. Zmienia to D109. Liczba kondygnacji pochodzi z ewidencji (WFS EGiB, bez ograniczeń), z Rejestru albo z ręcznego wpisu, a brakującej nadal nie zastępujemy (D132).

Mapa własności pozostaje bez zmian, także z uzupełnianiem brakujących grup z KIEG. Tak zdecydował właściciel 23.12.2026, znając podobny zapis w warunkach KIEG.

Automatyczne ustalanie dostępu działki do drogi zbadano i zaniechano: użytek „dr” podaje w WFS 33 z 90 sprawdzonych powiatów, a brak styku z taką działką nie oznacza braku dojazdu.

## D149 — Pełniejsze wyniki Analizy cen ofertowych

Właściciel zatwierdził pakiet 24.12.2026 po sprawdzeniu 22 wyszukiwań w 10 miejscowościach. Zmiany obejmują usługę ofert i Centrum.

- Nieruchomości-online: adres bez polskich liter, filtr powierzchni po stronie portalu i do 25 stron. Promień liczymy między punktami miejscowości z GUGiK, a oferta dostaje `distanceKm`.
- Morizon: powierzchnia działek z właściwego pola. Czytamy tylko strony 1–10, bo dalszych zabrania robots.txt portalu.
- Domiporta: filtr powierzchni w adresie, bez parametru `Distance`, którego zabrania robots.txt.
- Adresowo: właściwa strona miejscowości znajdowana przez powiat i gminę. Lista ogólnopolska nie jest używana. Powierzchnię mieszkań co do ułamka bierzemy ze szczegółów ogłoszenia.
- Gratka usunięta. Powtarzała ogłoszenia Morizona i nie wnosiła nowych ofert.
- „Bez filtra powierzchni” obejmuje 0–2 000 000 m². Po wyborze rodzaju innego niż mieszkanie filtr wyłącza się sam, chyba że ustawiono go ręcznie.
- Przycisk „Zaznacz wszystkie” obejmuje wszystkie znalezione oferty.

Reguła duplikatów pozostaje bez zmian: ta sama cena i powierzchnia to jedna oferta, bez porównywania ulic.

## D150 — Lokal użytkowy jako osobny rodzaj w Ofertach

Właściciel zatwierdził zmianę 24.12.2026. Obejmuje ona usługę ofert i Centrum.

- Rodzaj „Lokal użytkowy” obejmuje lokale użytkowe w Nieruchomościach-online i Domiporcie, handel i usługi, biura oraz lokale gastronomiczne w Morizonie, a w Adresowie ogłoszenia opisane jako lokal albo biuro. Magazyny, hotele, garaże i całe budynki zostają w rodzaju „Nieruchomość komercyjna”.
- Promień: Morizon, Domiporta i Adresowo nie mają dozwolonego filtra odległości. Usługa czyta listy miejscowości, powiatu i województwa, a odległość liczy między punktami miejscowości z GUGiK.
- Ofertę z dzielnicą w nazwie miejscowości przypisujemy do miejscowości.
- O nazwie powtarzającej się w województwie rozstrzyga powiat podany w adresie ogłoszenia, nazwie zdjęcia albo na liście portalu. Bez niego ofertę przyjmujemy tylko wtedy, gdy wszystkie takie miejscowości leżą w promieniu.
- Listy obejmują województwo szukanej miejscowości. Oferty zza jego granicy opisuje D152.
- Archiwalne ogłoszenia Nieruchomości-online nie trafiają do wyników.

Te same poprawki działają dla rodzaju „Nieruchomość komercyjna”. Reguła duplikatów pozostaje bez zmian.

## D151 — Ponowne wczytanie strony, gdy hosting nie odpowie

Właściciel zatwierdził zmianę 24.12.2026. Podczas sprawdzania hosting chwilowo nie oddał jednego pliku i strona została pusta.

- `app/js/load-guard.js` wczytuje stronę ponownie, gdy plik zwróci błąd albo przez 10 sekund nie przybywa żaden plik. Działa tylko do chwili uruchomienia aplikacji, więc nie przerywa pracy.
- Przed ponownym wczytaniem sprawdza, czy serwer odpowiada. Po trzech nieudanych próbach pokazuje komunikat z przyciskiem.
- Skrypt jest osobnym plikiem, bo zasady hostingu dopuszczają tylko własne pliki skryptów. Nie pomoże, gdy serwer nie odda samej strony głównej.

## D152 — Oferty lokali zza granicy województwa

Właściciel zatwierdził zmianę 24.12.2026. Dotyczy rodzajów „Lokal użytkowy” i „Nieruchomość komercyjna” w usłudze ofert.

- Powiaty w zasięgu promienia podaje Państwowy Rejestr Granic GUGiK jednym zapytaniem bez geometrii. Dane są bezpłatne.
- Z Morizona, Domiporty i Adresowa doczytujemy listy powiatów innych województw. Gdy promień nie sięga granicy, nie ma dodatkowych zapytań do portali.
- O przyjęciu oferty nadal decyduje odległość między punktami miejscowości.
- Gdy rejestr granic nie odpowie, wyszukiwanie działa jak dotąd, a wynik jest oznaczony jako częściowy.

## D153 — Promień dla domów i działek w Morizonie i Domiporcie

Właściciel zatwierdził zmianę 24.12.2026. Wcześniej promień dla domów i działek działał tylko w Nieruchomościach-online.

- Usługa ofert czyta zwykłe listy powiatów w zasięgu, najwyżej po 10 stron z powiatu, i liczy odległość między punktami miejscowości z GUGiK. Filtrów promienia portali nie używa, bo Domiporta wyklucza taki adres w robots.txt.
- Gdy lista powiatu jest dłuższa albo rejestr granic nie odpowie, doczytuje listę samej miejscowości i oznacza wynik jako częściowy.
- Nazwy powiatów się powtarzają, więc adres w Morizonie zawiera województwo. Poprawka działa też dla lokali i nieruchomości komercyjnych.
- Stronę, która nie odpowiedziała, pobiera jeszcze raz. Odmowy nie ponawia.
- Adresowo działa jak dotąd. Mieszkania opisuje D154.

## D154 — Promień dla mieszkań w Morizonie i Domiporcie

Właściciel zatwierdził zmianę 24.12.2026. Mieszkania korzystają z tego samego sposobu co domy i działki (D153).

- Lista miasta na prawach powiatu jest zarazem listą miejscowości, więc usługa czyta ją tylko raz.
- Domiporta: o rodzaju decyduje adres ogłoszenia. Wcześniej domy ze słowem „mieszkanie” w opisie wypadały z wyników, także bez promienia.
- Morizon: strona z samymi ogłoszeniami bez ceny nie kończy odczytu listy. Koniec wyznacza numer ostatniej strony, najwyżej dziesiątej.

## D155 — Podobieństwo gmin wybiera gminę po kodzie TERC

Właściciel zatwierdził poprawkę 24.12.2026.

- Sześć gmin zmieniło rodzaj 1.01.2026. Start podaje ich nowy numer BDL, a dane za 2025 r. mają stary, dlatego moduł ich nie znajdował.
- O wyborze gminy decyduje sam kod TERC. Dane, wagi i ranking się nie zmieniły.
- Test sprawdza wszystkie gminy, miasta i obszary wiejskie ze słownika Startu.

## D156 — Filtr „Podobna wielkość gminy”

Właściciel zatwierdził filtr 24.12.2026.

- Filtr zostawia gminy mające od połowy do dwukrotności liczby mieszkańców wybranej gminy. Jest domyślnie wyłączony i wtedy ranking jest taki jak dotąd.
- Liczba mieszkańców to zmienna GUS BDL 72305, stan na 31.12.2025, pobrana 24.12.2026. Nie jest wskaźnikiem i nie ma wagi. Siedem wskaźników pozostało z pobrania 28.11.2026.
- Filtr tylko ukrywa gminy innej wielkości. Podobieństwo liczy się jak bez niego, bo w grupie kilku miast percentyle nic by nie mówiły (Kraków i Łódź miały 0%).
- Plik danych ma wersję 2: liczba mieszkańców jest w wierszu po wskaźnikach, przed kodem TERC z roku danych.

## D157 — Poprawki raportu zbiorczego PDF

Właściciel zatwierdził paczkę 24.12.2026 po przeglądzie raportów dla Olsztyna, Nysy i Dopiewa. Obliczenia się nie zmieniły.

- Zapis widoku mapy i danych działki kończy się także po zmianie zakładki. Moduł czeka wtedy poza ekranem, a powrót do niego przywraca tę samą mapę. PDF czeka na koniec zapisu i podaje powód, jeśli widoku nie udało się zapisać. Zmiana lokalizacji nadal przerywa zapis i czyści listę.
- Analiza działki jest zwykłą częścią raportu: ten sam wygląd i jedna numeracja stron. Osobny raport modułu „Analiza działki” zostaje bez zmian.
- Gdy następny blok części RCN nie mieści się na stronie, wolne miejsce zajmuje pierwszy kolejny, który się mieści.
- Tysiące mają odstęp, a kwoty od 1000 zł są bez groszy. Mediana podobnych domów zachowuje grosze, bo wchodzi do pokazanego działania.
- Część ofertowa pokazuje wyliczenie stawki analizowanej nieruchomości, bo jej powierzchnia może być inna niż w RCN.
- Plany ogólne w opisie działki rozdziela pusty wiersz, a miasto na prawach powiatu nie ma powtórzonej nazwy.

## D158 — Numer domu przy wyszukiwaniu działki

Właściciel zatwierdził zmianę 24.12.2026.

- Start pokazuje pole „Numer adresowy (opcjonalny)” także w trybie „Działka”, po wybraniu ulicy. Numer trafia do adresu w raporcie zbiorczym. O położeniu nadal decyduje działka, a zakres RCN i ofert się nie zmienia.
- Numeru nie sprawdza żadne źródło. Jest wpisany ręcznie i jego brak nie blokuje wyboru działki.
- Powierzchnia działki z obrysu ma odstęp w tysiącach. Powierzchnia z ewidencji pozostaje w hektarach.

## D159 — Jeden wpis dla tego samego planu ogólnego

Właściciel zatwierdził zmianę 24.12.2026.

- Gdy usługa gminy i Rejestr Urbanistyczny opisują ten sam plan na różnym etapie, raport pokazuje jeden wpis z uzupełnionymi danymi uchwały i oboma źródłami.
- Wpisy są łączone tylko przy tym samym tytule, tych samych strefach, udziałach, parametrach i obszarach uzupełnienia oraz bez sprzecznych danych uchwały. Każda różnica lub rozstrzygnięcie o nieważności zostawia dwa wpisy.
- Projekt planu zawsze pozostaje osobno.
- Plan uchwalony z przyszłą datą wejścia w życie ma nagłówek „UCHWALONY – jeszcze nie obowiązuje”, niezależnie od statusu w źródle.

## D160 — Odczyt planu miejscowego z Rejestru wprost

Właściciel zatwierdził zmianę 24.12.2026.

- Rejestr Urbanistyczny jest pytany o plan miejscowy tylko wprost z przeglądarki, jednym zapytaniem o trzy etapy. Trasa `/api/mpzp-info` usługi Działki nie jest już używana, bo nie łączyła się z Rejestrem i opóźniała odczyt o około 10 sekund.
- Rejestr pozostaje ostatnim źródłem, gdy usługa krajowa i gmina nie podały planu. Projekt ma oznaczenie „PROJEKT – nie obowiązuje”, a jego data jest datą wersji danych.
- Raport pisze „Sprawdzone źródła nie wskazały planu miejscowego w tym miejscu” tylko po komplecie odpowiedzi. Gdy źródło zawiodło, zostaje informacja o niepełnych danych, także wtedy, gdy znaleziono sam projekt.
- Pusty szablon strony iGeoMap i brak gminy na wspólnym serwerze vmpzp są poprawną odpowiedzią, a nie awarią.

## D161 — Bez ponowienia po braku odpowiedzi

Właściciel zatwierdził zmianę 24.12.2026.

- Zapytanie o plan, na które serwer nie odpowiedział przez cały limit czasu, nie jest ponawiane. Przy milczącym Rejestrze Urbanistycznym dodanie działki trwa około 22 zamiast 44 sekund.
- Szybkie błędy, czyli zerwane połączenie i odpowiedzi 5xx, nadal mają jedno ponowienie po przerwie. Wynik bez odpowiedzi źródła pozostaje oznaczony jako niepełny.

## D162 — Wszystkie plany miejscowe na działce z udziałem

Właściciel zatwierdził zmianę 24.12.2026.

- Raport czyta granice planów miejscowych dla całej działki i podaje udział każdego planu, jak przy planie ogólnym. Źródłem jest usługa gminy na platformie iGeoMap lub Gison (1784 gminy według EZiUDP), a bez planu obowiązującego także Rejestr Urbanistyczny.
- Przeznaczenie terenu nadal pochodzi z odczytu w jednym punkcie. Ten sam plan z obu źródeł daje jeden wpis. Połączenie wymaga zgodnego numeru uchwały albo tytułu. Bez nich wystarcza jedyny plan w tym punkcie, o ile dane się nie wykluczają.
- Plan i jego zmiana, podane przez źródło jako obowiązujące, są pokazywane osobno z datami. Aplikacja nie rozstrzyga, który zastąpił który.
- „Pozostała część” bez planu i zdanie o braku planu „na działce” pojawiają się tylko po odpowiedzi usługi gminy. Rejestr nie zna wszystkich planów.
- Data „obowiązuje od” z Rejestru jest datą wersji danych i tak jest podpisana.
- Gdy gmina nie udostępnia granic, zostaje opis z punktu. Awaria odczytu granic oznacza niepełne dane.
- Tytuł planu miejscowego zaczyna się w okienku i raporcie wielką literą i nie ma podwójnych odstępów. Dotyczy to tylko wyświetlania: pobieranie i porównywanie planów korzysta z tytułu podanego przez źródło (decyzja właściciela z 25.12.2026).

## D163 — Granice planów miejscowych bez iGeoMap

Decyzja właściciela z 24.12.2026. Zmienia źródła z D162.

- Granice planów miejscowych nie są czytane z iGeoMap. Po pomiarze (ponad 100 zapytań w kilka minut) serwer blokował łącze dłużej niż podaną godzinę.
- Usługę gminy z granicami ma teraz 582 gmin na platformie Gison. W pozostałych granice podaje Rejestr Urbanistyczny, a obok nich zostaje odczyt w jednym punkcie.
- Wcześniejsze użycie iGeoMap (opis w punkcie, rysunek planu miejscowego i plan ogólny) pozostaje bez zmian. Właściciel potwierdził to 24.12.2026.

## D164 — Oznaczenie terenu z rysunku planu wpisywane w popupie

Decyzja właściciela z 24.12.2026. Rozwiązanie ma działać w całej Polsce.

- Większość gmin udostępnia oznaczenie terenu tylko jako obraz. Raport GUGiK o działce nie zawierał planu dla żadnej z 14 sprawdzonych działek, a Rejestr Urbanistyczny nie podaje oznaczeń. Odczyt z obrazu przez program mylił oznaczenia, dlatego nie jest używany.
- Gdy źródło nie podało oznaczenia tekstem, popup działki od razu pokazuje rysunek planu z jej obrysem i dwa pola: oznaczenie z rysunku oraz opis z uchwały. Rysunek można oddalić, przybliżyć i otworzyć na całe okno razem z polami do wpisania. Duży widok powiększa ten sam obraz, bo na dokładniejszym oznaczenia wychodzą mniejsze. Najpierw pobierany jest rysunek krajowy razem z warstwami wektorowymi, bo to w nich są oznaczenia terenów, a gdy nie obejmuje działki, rysunek z usługi gminy. Tę samą kolejność ma mapa.
- Rysunek pojawia się także wtedy, gdy źródła nie podały nazwy planu, ale mają jego obraz. Bez planu i bez obrazu blok jest ukryty.
- Wpis trafia do raportu PDF w wierszu „Zagospodarowanie (MPZP)” z podpisem „Oznaczenie z rysunku planu”. Działa przed dodaniem działki do raportu i po nim. Aplikacja niczego nie podpowiada ani nie uzupełnia.
- Rysunek planu w skali wybranej w popupie trafia do raportu PDF w całości, pod dane działki, a nie jako wycinek popupu na mapie. Zmienia to D81. Zwinięty rysunek jest pomijany. Rysunek jest w raporcie tylko wtedy, gdy popup działki był otwarty, dlatego raport nie wysyła dodatkowych zapytań.
- Gdy działka jest na liście raportu, jej popup nie jest rysowany na widoku mapy, bo te same dane są w opisie działki. Kolejność dodawania nie ma znaczenia (decyzja właściciela z 25.12.2026, zmienia D81).
- W pozostałych przypadkach popup na widoku mapy w raporcie nie ma przycisków, podpowiedzi ani rysunku i stoi nad wskazanym punktem. Ta sama legenda jest w raporcie raz. Projekty planów stoją za planami obowiązującymi, a każda data ma opis.
- Link do uchwały, jeśli podało go źródło, stoi tuż pod polem na opis. Tak samo link „Dokument planu”, który zachowuje nazwę, bo czasem prowadzi do strony gminy.
- iGeoMap nie podaje oznaczenia tekstem, tylko odsyła do e-mapa.net, a ten serwis odmawia aplikacjom dostępu. Automatu stamtąd nie będzie.
- Wpis dotyczy jednej działki i trwa do zamknięcia lub odświeżenia strony, tak jak lista raportu.
- Przypomnienie, że źródła nie podały przeznaczenia terenu, stoi tylko przy działce na liście raportu. Okienko na środku mapy pokazuje wtedy zwykłe potwierdzenie, które samo znika (decyzja właściciela z 25.12.2026).

## D165 — Wyraźny obrys zaznaczonej działki

Decyzja właściciela z 25.12.2026. Uzupełnia D37.

- Przy włączonej warstwie planu miejscowego, planu ogólnego, linii zabudowy albo mapy własności zaznaczona działka ma sam obrys, bez wypełnienia. Bez tych warstw wypełnienie zostaje.
- Obrys w kolorze zaznaczenia leży na szerszej białej linii, dzięki czemu widać go także na tle w tym samym kolorze. Kontury działek z EGiB są rysowane pod zaznaczeniem, bo wcześniej je zasłaniały.
- Raport PDF pokazuje obrys tak samo jak mapa na ekranie.
- Rysunek planu w okienku działki, na całym oknie i w raporcie ma taki sam czerwony obrys na białej linii.

## D166 — Plan miejscowy dla całej działki w okienku

Decyzja właściciela z 25.12.2026. Uzupełnia D162.

- Gdy w klikniętym punkcie źródła nie wskazują obowiązującego planu, okienko pyta o ten sam punkt wewnątrz działki co raport i zaznacza, że plan pochodzi z innej części działki.
- Okienko od razu pokazuje odczyt z punktu. Granice planów czyta w tle i dopisuje udział w działce oraz plany, których punkt nie wskazał. Rysunek i wpisane oznaczenie zostają bez zmian.
- Awaria odczytu granic nie wywołuje komunikatu, jeśli obowiązujący plan jest już znany z punktu.
- Gdy gmina nie udostępnia granic, a działka leży w kilku planach, okienko pokazuje plan z klikniętego punktu.

## D167 — Wszystkie strefy planu ogólnego w okienku

Decyzja właściciela z 25.12.2026.

- Okienko od razu pokazuje strefę z klikniętego punktu, a po odczycie granic wszystkie strefy na działce z udziałami, tak jak raport. Korzysta z tych samych źródeł co raport.
- Przy kilku strefach zaznaczona jest ta, w której leży kliknięty punkt.
- Granice odczytane raz dla działki służą kolejnym kliknięciom do zamknięcia lub odświeżenia strony.
- Bez granic stref okienko pisze, że odczyt dotyczy tylko klikniętego punktu.
- Strefy stoją na górze, pod nimi dane planu, a na końcu krótkie zdanie o sprawdzeniu nieważności w dzienniku urzędowym. Stwierdzona nieważność zostaje na samej górze.
- Limity zabudowy stoją zaraz pod udziałem strefy, przed profilami. Okienko i raport zapisują je tak samo: „15 m”, „0,5”, „30%”.
- Nazwy stref i profile pisane w źródle samymi wielkimi literami okienko pokazuje małymi. Napis „Wczytano.” nad planami i pozwoleniami na budowę został usunięty.
- Status planu i jego tytuł pisane samymi wielkimi literami okienko też zapisuje zwykłymi. W tytule małe litery dostają tylko znane słowa, np. „ogólny” i „gminy”, a każde inne uchodzi za nazwę własną: „Plan ogólny gminy Nowe Miasto Lubawskie”. Raport PDF zapisuje tytuł tak samo.

## D168 — Powtórzony projekt planu ogólnego w raporcie

Decyzja właściciela z 25.12.2026.

- Gdy inne źródło pokazuje uchwalony plan jeszcze jako projekt, z tymi samymi strefami, udziałami i limitami na działce, raport zastępuje opis projektu zdaniem „Rejestr Urbanistyczny nadal oznacza ten plan jako projekt.”
- Pełny opis zostaje, gdy projekt czymś się różni, dotyczy zmiany planu, pochodzi z tego samego źródła co plan uchwalony, odczytano go tylko w punkcie albo uchwałę unieważniono.
- Opis jednej strefy nie dzieli się między strony. Gdy się nie mieści, przechodzi na nową stronę w całości, w raporcie działki i w raporcie zbiorczym.
- Gdy opis działki przechodzi na kolejną stronę, na jej górze stoi numer działki z dopiskiem „(cd.)”.

## D169 — Poprawki okienka i raportu po sprawdzeniu nowych miejsc

Decyzja właściciela z 25.12.2026. Pobieranie i porównywanie planów zostaje bez zmian.

- Gdy ewidencja nie podaje powierzchni, okienko i raport liczą ją z tego samego obrysu w stopniach. Układ 2180 zniekształca powierzchnię o ułamek procenta.
- Wpis „wod-kan” bez uchwały i dokumentu, podany przez gminę wśród planów miejscowych, nie jest pokazywany obok planu obowiązującego. Gdy jest jedynym wpisem, zostaje.
- Okienko podaje opis klasoużytków, tak jak raport.
- Brak planu miejscowego opisuje jedno zdanie, a statusy planu ogólnego bez danych są wymienione razem w jednym zdaniu. Nieudany odczyt nadal ma osobny komunikat.

## D170 — Powierzchnia małych fragmentów i pozostałe poprawki po sprawdzeniu trudnych działek

Decyzja właściciela z 25.12.2026. Zapytania o plany zostają bez zmian.

- Przy udziale poniżej 1% okienko i raport podają powierzchnię. Fragment od 100 m² jest opisany jako mały fragment działki w strefie, planie albo obszarze uzupełnienia zabudowy. Dopisek o niedokładności granic zostaje tylko przy mniejszych skrawkach.
- Skrawek poniżej 0,05% działki jest pomijany tylko wtedy, gdy ma mniej niż 100 m².
- Klasoużytki złożone, np. „W/ŁIV” i „Lzr/RV”, mają opis obu części. Raport oddziela klasoużytki średnikiem.
- Gdy usługa gminy z granicami planów sprawdziła całą działkę, awaria usługi krajowej nie oznacza wyniku jako niepełnego. Awaria usługi Działki, usługi gminy albo Rejestru nadal go tak oznacza.
- Tytuł i status planu miejscowego pisane samymi wielkimi literami są zapisywane zwykłymi. Przed tytułem zaczynającym się od „MPZP” nie ma drugiego „MPZP”.
- W PDF liczba nie rozdziela się od jednostki.

## D171 — Nazwa i limity przy małym fragmencie strefy, wąskie paski po szerokości

Decyzja właściciela z 25.12.2026. Uzupełnia D170, zapytania o plany zostają bez zmian.

- Mały fragment strefy planu ogólnego ma w okienku i raporcie nazwę strefy, powierzchnię i limity zabudowy, tak jak większa strefa. Okienko pomija przy nim profile.
- Pasek węższy średnio niż 3 m zachowuje dopisek o niedokładności granic bez względu na powierzchnię. Dotyczy to stref, obszarów uzupełnienia zabudowy i planów miejscowych.

## D172 — Plan miejscowy w pięciu punktach dużych działek

Decyzja właściciela z 25.12.2026.

- Gdy gmina nie udostępnia granic planów miejscowych, a działka ma ponad 1 ha, okienko i raport sprawdzają plan w pięciu punktach rozłożonych po działce. Przy każdym planie jest liczba punktów, w których go wskazano. To nie jest udział w powierzchni.
- Dodatkowe punkty są odczytywane po kolei z tych samych źródeł co pierwszy, więc w gminach na platformie iGeoMap także z niej, przez usługę Działki. Nieudany odczyt przerywa sprawdzanie, a raport podaje liczbę punktów, które odpowiedziały.
- Limit wynosi 40 dodatkowych punktów w ciągu 10 minut. Po jego przekroczeniu zostaje odczyt w jednym punkcie.

## D173 — Uszkodzony wpis w Rejestrze nie blokuje planów na działce

Decyzja właściciela z 25.12.2026.

- Rejestr Urbanistyczny odrzuca całe zapytanie o granice planów, gdy jeden z planów w okolicy ma u niego uszkodzony wpis (Kobierzyce). Aplikacja pyta wtedy o plany pojedynczo, najwyżej o 10, i pomija uszkodzony.
- Gdy granic nie da się odczytać w całości, a żaden plan nie obejmuje całej działki, działka powyżej 1 ha jest sprawdzana w pięciu punktach (D172), także w Rejestrze. Komplet pięciu odczytów usuwa informację o niepełnych danych. Awaria usługi gminy z granicami nadal daje wynik niepełny.
- Data podkładu mapowego z Rejestru nie jest pokazywana jako data uchwały. Zostaje data wersji danych.

## D174 — Rysunek planu dla całej dużej działki

Decyzja właściciela z 25.12.2026.

- Usługa krajowa nie rysuje planu przy małej dokładności i nie wydaje dużych obrazów. Rysunek działki, która nie mieści się w jednym obrazie, powstaje więc z 4 albo 9 obrazów, w okienku i w raporcie. Margines wokół takiej działki jest węższy.
- Dodatkowe zapytania idą tylko do usługi krajowej, najwyżej cztery naraz. Usługa gminy dostaje jedno, tak jak dotąd.
- Działka za duża także na 9 obrazów zaczyna od zbliżenia.
- Gdy usługa nie wyda jednego z obrazów, reszta rysunku jest pokazywana, a brakująca część jest szara i podpisana, także w raporcie.

## D175 — Plany miejscowe Wrocławia z usługi miasta

Decyzja właściciela z 25.12.2026.

- Usługa krajowa nie ma planów Wrocławia, a WMS miasta nie pozwala przeglądarce odczytać odpowiedzi. Okienko, mapa i raport nie pokazywały więc planu. Aplikacja czyta teraz ArcGIS REST tego samego serwera, który na to pozwala. Miasto podaje „brak ograniczeń w publicznym dostępie i wykorzystywaniu”.
- Usługa podaje granice planów, więc działka dostaje wszystkie plany z udziałem, także projekty. Gdy odpowie, aplikacja nie pyta już o Wrocław usługi krajowej ani Rejestru.
- Pole miasta „obowiązuje od” to data ostatniej zmiany planu: w 282 z 590 planów różni się od roku uchwały o ponad rok. Raport podaje ją jako wersję danych, a okienko jej nie pokazuje.
- Miasto nie podaje oznaczenia terenu tekstem. Oznaczenie odczytuje się z rysunku, a obok jest link do uchwały i legendy rysunku.

## D176 — Uchwały zmieniające plan miejscowy Wrocławia

Decyzja właściciela z 25.12.2026.

- Przy planie z usługi miasta okienko i raport podają uchwały zmieniające, uchylające i dokumenty unieważniające (także wyroki i rozstrzygnięcia nadzorcze). W okienku numer jest linkiem.
- Plan pozostaje na liście obowiązujących, więc uchylenie i unieważnienie są opisane jako częściowe. Usługa nie mówi, której części planu dotyczą.
- Dane są czytane na żywo przy każdym sprawdzeniu. Niczego nie trzeba aktualizować ręcznie.

## D177 — Plany miejscowe Katowic z usługi miasta

Decyzja właściciela z 25.12.2026.

- Przeglądarka nie może odczytać odpowiedzi serwera Katowic, dlatego przekazuje je usługa Działki. Adres i warstwy pochodzą z zamkniętej listy.
- Miasto jest pytane przed usługą krajową. Usługa krajowa zna w Katowicach samo oznaczenie terenu, a miasto także nazwę planu, uchwałę, daty i dokument. Po awarii miasta wraca dotychczasowa kolejność.
- Data wygaśnięcia planu oznacza tu zastąpienie jego fragmentu. Miasto usuwa fragment z obszaru planu, więc pozostała część nadal jest pokazywana jako obowiązująca.
- Gdy w jednym punkcie są stary plan i jego obowiązujący następca, aplikacja pokazuje tylko następcę.
- Rysunek pozostaje krajowy, bo rysunek miasta nie ma oznaczeń terenów.
- Dane są czytane na żywo. Niczego nie trzeba aktualizować ręcznie.

## D178 — Plany miejscowe Bielska-Białej i Gdyni oraz nieczytelny spis warstw

Decyzja właściciela z 25.12.2026.

- Oba miasta są czytane z ich adresów w spisie EZiUDP. Warstwy rozpoznajemy po opisie, bo ich nazwy to numery albo daty wydania i zmieniają się przy aktualizacji. Niczego nie trzeba aktualizować ręcznie.
- Bielsko-Biała podaje oznaczenie i przeznaczenie terenu, nazwę planu, datę obowiązywania i stronę planu. Teren łączy się z planem po numerze planu. Akt bez daty obowiązywania jest dopiero przygotowywany, więc nie jest pokazywany jako plan.
- Gdynia podaje nazwę planu, datę obowiązywania i rysunek. Numer i data uchwały pochodzą z końca tytułu. Oznaczenie terenu widać tylko na rysunku.
- Usługa bez żadnej warstwy w spisie (Leszno) oznacza wynik niepełny, a nie brak planu.
- Błąd usługi krajowej nie czyni wyniku niepełnym, gdy odpowiedział serwer gminy, bo usługa krajowa tylko pośredniczy w planach gmin.

## D179 — Plany miejscowe Częstochowy, Rzeszowa i Świdnicy

Decyzja właściciela z 25.12.2026.

- Częstochowa jest czytana z serwera miasta. Nazwa, numer i data planu pochodzą z pola z uchwałą o planie, bo tytuł bywa uchwałą o przystąpieniu do sporządzenia planu. Pole „data” to data podkładu mapowego i nie jest pokazywane.
- Tekst jednolity nie jest osobnym planem. Jest odnośnikiem przy planie, którego dotyczy.
- Wpis bez uchwały o planie jest dopiero przygotowywany, więc nie jest pokazywany jako plan.
- Świdnica podaje w punkcie także dawne wersje terenów. Pokazywane jest tylko bieżące oznaczenie. Miasto nie podaje opisu przeznaczenia.
- Rzeszów podaje komplet przez usługę krajową. Zmienił się tylko odczyt: pełna nazwa planu, daty i opis terenu.
- Dane są czytane na żywo. Niczego nie trzeba aktualizować ręcznie.

## D180 — Sosnowiec: jeden wpis dla jednego planu miejscowego

Decyzja właściciela z 25.12.2026.

- Miasto podaje teren i zasięg planu jako osobne wiersze, a nazwa planu bywa w nich zapisana inaczej. Łączy je numer i rok uchwały. Plan i jego zmiana mają różne uchwały, więc pozostają osobnymi wpisami.
- Nazwa pochodzi z wiersza terenu, a numer, data uchwały i późniejsze zmiany z wiersza zasięgu.
- W każdym mieście punkt na granicy terenów tego samego planu daje jeden wpis z oboma oznaczeniami.
- Polskie litery zakodowane przez miasto dwa razy są odtwarzane. Znak, którego nie da się odtworzyć, zostaje bez zmian. Aplikacja go nie zgaduje.

## D181 — Krótsze czekanie na plan miejscowy

Decyzja właściciela z 25.12.2026.

- W pomiarze 136 miejsc usługa krajowa nie odpowiadała w 9 z nich, a w kilku zgłaszała błąd dopiero po 8–15 sekundach. Odpowiedzi z planem przychodziły najdalej po 3 sekundach.
- Po 3 sekundach ciszy aplikacja pyta serwer gminy, nie przerywając pytania do usługi krajowej. Na każde z tych źródeł czeka najwyżej 10 sekund, więc milczenie obu nie sumuje się już do 40 sekund.
- Gdy gmina nie zna planu, liczy się także spóźniona odpowiedź krajowa. Brak odpowiedzi obu źródeł nadal daje wynik niepełny, a nie „brak planu”.
- Sosnowiec jest czytany od razu z serwera miasta, tak jak Katowice.
- Nie ma listy wolnych gmin, bo zmienia się z dnia na dzień.

## D182 — Uchwała planu miejscowego z Rejestru Urbanistycznego

Decyzja właściciela z 25.12.2026.

- Plan w Rejestrze nie ma numeru uchwały, ale wskazuje jeden dokument. Aplikacja dopytuje o niego i pokazuje numer uchwały oraz link do jej treści, w okienku i w raporcie PDF.
- Zbiór dokumentów jest publiczny i bez ograniczeń. W pomiarze 109 planów z około 50 miejsc każdy miał dokument z linkiem, a 105 czytelny numer.
- To jedno dodatkowe pytanie na działkę, tylko gdy plan pochodzi z Rejestru. Jego awaria nie zmienia listy planów.
- Numer jest brany tylko wtedy, gdy stoi zaraz po pierwszym słowie „uchwała”. Inaczej zostaje sam link.
- Numer i dokument podane przez gminę mają pierwszeństwo. Gdy numery się różnią, uchwała z Rejestru nie jest dopisywana.
- Plany o tym samym tytule, ale z różnymi uchwałami, są osobnymi wpisami.
- Numer z Rejestru łączy wpisy tego samego planu z gminy i z Rejestru, choć tytuły się różnią. Dlatego jeden plan nie pojawia się dwa razy.
- Oznaczenia terenu Rejestr nie podaje. Platforma inspire-hub (192 gminy) zwraca błąd co najmniej od 24.12.2026. Po jej powrocie dotychczasowy odczyt poda oznaczenia bez zmian w aplikacji.

## D183 — Plan z Rejestru bez czekania na usługi, które milczą

Decyzja właściciela z 25.12.2026.

- Platforma inspire-hub zwraca błąd dopiero po 1–4 sekundach, a okienko pytało kolejno usługę krajową i serwer gminy. Rejestr, który odpowiada w ułamku sekundy, był pytany na końcu.
- Gdy usługi nie odpowiedzą w pół sekundy, okienko pokazuje plan z Rejestru z udziałem i uchwałą. Oznaczenie terenu i rysunek dochodzą, gdy odpowiedzą pozostałe źródła. Pełny wynik powstaje tak samo jak dotąd.
- Gdy błąd zwróci i serwer gminy, i usługa krajowa, przez 5 minut nie są pytane ponownie o tę gminę. „Spróbuj ponownie” pyta je od razu.
- Dotyczy to każdej gminy z planem w Rejestrze, nie tylko tej platformy. Gdy Rejestr nie ma planu, komunikat o niepełnym wyniku zostaje.

## D184 — Rysunek planu, gdy usługi zwróciły błąd

Decyzja właściciela z 25.12.2026.

- Gdy serwer gminy i usługa krajowa zwróciły przed chwilą błąd, okienko od razu pisze „Rysunek jest teraz niedostępny.” i pokazuje przycisk „Spróbuj ponownie”. Wcześniej czekało na to około 8 sekund.
- Serwer gminy nie jest wtedy pytany o rysunek. Usługa krajowa jest sprawdzana w tle, bo na granicy gmin rysuje też plan sąsiedniej gminy, a platforma może w każdej chwili wrócić. Taki rysunek pojawia się sam.
- Przycisk pyta oba źródła tak jak dotąd.

## D185 — Szybszy rysunek planu z usługi krajowej

Decyzja właściciela z 25.12.2026.

- Okienko pyta usługę krajową osobno o skany planów i osobno o warstwy wektorowe. Pokazuje tę część, która przyjdzie pierwsza, a potem składa obie. Skan leży na wierzchu.
- W pomiarze 15 miejsc złożony obraz był identyczny co do piksela z obrazem pobieranym dotąd w całości.
- Skan bez przezroczystych miejsc zakrywa resztę, więc drugie zapytanie jest wtedy przerywane.
- Gdy jedna część nie przyjdzie, okienko pokazuje drugą z dopiskiem „Nie wczytała się część rysunku.” i przyciskiem „Spróbuj ponownie”. Niepełny rysunek nie trafia do raportu PDF.
- Rysunek dużej działki, składany z kilku obrazów, jest pobierany jak dotąd.

## D186 — Rysunek planu wczytywany razem z odczytem planu

Decyzja właściciela z 25.12.2026.

- Zapytania o rysunek krajowy wychodzą zaraz po pytaniu o plan do tej samej usługi. Wcześniej czekały na koniec odczytu planu. Okienko odbiera te same zapytania i ich nie powtarza.
- Pytanie o plan jest zawsze pierwsze, a z góry idą najwyżej dwa zapytania o rysunek. Przeglądarka utrzymuje sześć połączeń z serwerem, więc odwrotna kolejność opóźniała plan o 2 sekundy. Z tego samego powodu pytanie o kolejny punkt działki przerywa rysunek, który rusza wtedy po odczycie planu, tak jak dotąd.
- Gdy oznaczenie terenu poda sama gmina, rysunek nie jest pobierany. Gdy poda je usługa krajowa, zapytania o rysunek są przerywane. Do zmiany karty aplikacja pamięta taką gminę i przy kolejnych działkach nie pyta o rysunek z góry.
- Miasto z własnym serwerem planów nie dostaje takich zapytań, bo usługa krajowa nie ma jego rysunku.

## D187 — Niepełne rysunki planu

Decyzja właściciela z 25.12.2026.

- W pomiarze 60 miejsc rysunek z dziurami przychodził tylko w Poznaniu. Skawina, Sułkowice i Augustów czasem oddawały pusty obraz zamiast planu. Usługa krajowa przekazuje obrazy z serwerów gmin i nie zgłasza braków.
- Serwer Poznania w układzie EPSG:4326 oddał niepełny obraz 8 razy na 24, a w EPSG:3857 ani razu. Katalog serwera nie wymienia tego układu, choć serwer go obsługuje. Gdy odmówi, okienko użyje usługi krajowej.
- Okienko pobiera rysunek Poznania najpierw z serwera miasta, także w częściach dla dużej działki. Mapa uzupełnia z niego puste miejsca. Reguła dotyczy każdego serwera ArcGIS ze spisu EZiUDP z warstwą „app.RysunkiAktuPlanowania.MPZP”, więc adresu nie trzeba aktualizować ręcznie.
- Pusty skan z usługi krajowej jest pytany drugi raz tylko wtedy, gdy plan istnieje, a żadne źródło nie narysowało działki. W rysunku dużej działki drugi raz pytana jest pusta część obok narysowanych.
- Obrazu z dziurami z innych gmin aplikacja nie rozpozna, bo puste miejsce może też oznaczać teren bez planu.

## D188 — Rysunek planu z pliku wskazanego w Rejestrze

Decyzja właściciela z 26.12.2026.

- Część gmin (na przykład Rybnik) ma w Rejestrze Urbanistycznym plan i plik z rysunkiem, ale żadna usługa mapowa nie pokazuje tego rysunku. Okienko wycina wtedy fragment pliku i nakłada obrys działki. Adres pliku podaje Rejestr, więc nie ma listy gmin do odświeżania.
- Plik jest czytany tylko wtedy, gdy źródła podały plan, a usługa krajowa zwróciła pusty obraz. Pobieranie rusza równolegle z pozostałymi źródłami. Wygrywa pierwsze, które narysowało działkę.
- Adres pliku odczytuje z Rejestru przeglądarka, bo usługa Działki nie łączy się z Rejestrem (sprawdzone na Renderze). Plik pobiera usługa Działki (`/api/mpzp-rysunek`), bo serwery gmin nie pozwalają na odczyt z przeglądarki.
- Usługa nie jest otwartym pośrednikiem: przepuszcza tylko pliki TIFF, rozpoznane po początku pliku. Odrzuca adresy wewnętrzne, także po przekierowaniu, a do jednego serwera wysyła najwyżej cztery zapytania naraz.
- Czytane są tylko potrzebne fragmenty pliku. Serwer, który tego nie umie, oddaje plik od początku, najwyżej 32 MB. Gdy działka leży dalej, zostaje łącze.
- Obsługiwany jest GeoTIFF bez kompresji, LZW, deflate i JPEG. Przy innym formacie i pliku bez położenia w terenie okienko pokazuje łącze „Otwórz rysunek planu”. Łącza nie ma, gdy adres z Rejestru nie działa.
- Serwer Opola nie przyjmuje połączeń z Rendera i nie pozwala na odczyt z przeglądarki. Aplikacja tego nie obchodzi: po 6 sekundach pokazuje łącze, a przez 10 minut nie ponawia połączenia z takim serwerem.
- Raport PDF podaje przy takim rysunku źródło „Rejestr Urbanistyczny”.

## D189 — Bez osobnej warstwy linii zabudowy

Decyzja właściciela z 28.12.2026. Zastępuje zapis o linii zabudowy z D34.

- Osobna warstwa „Linie zabudowy w MPZP” jest usunięta razem z ikoną 20×20, która niczego nie wyjaśniała. Pokazywała `wektor-lzb` z usługi krajowej, a tę samą warstwę zawierają warstwa MPZP i rysunek planu w okienku działki.
- Lista warstw jest wspólna, więc opcja znika też z map w modułach RCN i Rozkład nieruchomości podobnych.
- Znak „?” przy MPZP wyjaśnia linie słownie: puste trójkąty oznaczają linię nieprzekraczalną, pełne obowiązującą. Potwierdzają to osobne warstwy obu linii w WMS Warszawy. Ten sam opis jest w objaśnieniach MPZP pod mapą w raporcie PDF.
- Raport z rysunkiem planu, ale bez mapy z MPZP, ma jeden wiersz o liniach zabudowy pod pierwszym rysunkiem. Dotyczy to raportu działki i raportu zbiorczego.

## D190 — Widoczne wczytywanie i pełny plan na mapie

Decyzja właściciela z 28.12.2026.

- Na dole mapy w module Działki widać, które warstwy jeszcze się wczytują, a także odczyt klikniętej działki i rysunku planu. Znak pojawia się po pół sekundy i znika po wczytaniu.
- Gdy warstwa nie wczyta się w całości, to samo miejsce podaje jej nazwę i przycisk „Spróbuj ponownie”. Komunikat można ukryć. Nie obejmuje podpowiedzi „przybliż mapę” ani nieustalonych grup własności.
- Znak leży poza mapą, więc nie trafia na widok zapisany w raporcie PDF.
- Kliknięcie działki przed wczytaniem obrysów pobiera jej obrys z ULDK, najdłużej 5 sekund. Bez obrysu okienko otwiera się tak jak wcześniej.
- Kafelek MPZP czeka na usługę krajową do 25 sekund zamiast 12, bo skany przychodziły po 6–17 sekundach. Okno sprawdzania MPZP ma 60 sekund, a zapis widoku do raportu czeka do 62.
- Serwer Nowogardu zwracał błąd 500 zawsze dla tej samej granicy kafelka, a obszar minimalnie większy rysował. Po błędzie rysowania aplikacja pyta serwer gminy raz o obszar większy o 1% z każdej strony i przycina obraz. Po odmowie (błąd 4xx) nie pyta ponownie.

## D191 — Trzy poprawki raportu zbiorczego

Decyzja właściciela z 28.12.2026, po sprawdzeniu raportu na żywo.

- Działka zaznaczona na mapie i dodana do PDF z listy dostaje nazwy powiatu, gminy i obrębu z ULDK. Wcześniej zapisany obrys pomijał to pytanie i raport pokazywał „Brak danych”.
- Raport zbiorczy podaje Klimadę i świadectwo energetyczne raz, w części „Weryfikacja nieruchomości”. Osobny raport o działce zachowuje blok lokalu (D61).
- Tabele porównania parami, które mieszczą się na stronie, nie są dzielone między strony.
- Próba przeglądarkowa `scripts/combined-report-smoke.mjs` jest dopasowana do obecnej aplikacji. Czyta też tekst PDF: sprawdza jednokrotne dane lokalu, nazwy przy działce i niepodzieloną tabelę cech.

## D192 — Adresy we wsiach bez ulic

Decyzja właściciela z 28.12.2026, po sprawdzeniu raportu zbiorczego dla domu na wsi.

- W Starcie numer domu można podać bez ulicy, także przy wyszukiwaniu działki. Zmienia to D158. Adres „Krasienin 20” ma punkt z GUGiK i działa w modułach tak jak adres z ulicą.
- Pole numeru jest nieaktywne tylko podczas filtrowania ulic, zanim ulica zostanie wybrana. Numer bez ulicy nie jest dopasowywany do domu przy ulicy.
- Zapytanie Startu o położenie zawiera kod powiatu. Usługa GUGiK oddaje najwyżej 15 wyników, a 464 nazwy miejscowości powtarzają się w kraju częściej.
- Powierzchnia z ewidencji ma zapis „16 600 m² (1,6600 ha)” w okienku działki, module i raportach.

## D193 — Częste nazwy miejscowości w Rozkładzie

Decyzja właściciela z 28.12.2026. Dotyczy tego samego limitu 15 wyników GUGiK co D192.

- Adres wpisany ręcznie jest szukany z limitem 200 wyników. „Nowa Wieś 5” daje 95 adresów zamiast 15.
- Lista do wyboru zaczyna się od adresów najbliższych nieruchomości analizowanej i podaje odległość. Bez punktu odniesienia jest ułożona według województwa, powiatu i gminy. Długa lista przewija się w swoim polu.
- Adresy z pliku AMRON są szukane w powiecie zapisanym przy kodzie miejscowości.

## D194 — Podobna ulica nie zastępuje wpisanej, filtry RCN w raporcie

Decyzja właściciela z 28.12.2026, po sprawdzeniu raportu zbiorczego dla działki niezabudowanej.

- Usługa adresowa GUGiK zamiast nieznanego adresu oddaje podobny, np. „Kalinowa 1” dla „Kanarkowa 1”. Rozkład sam przyjmuje pojedynczy wynik tylko wtedy, gdy zawiera wszystkie wpisane słowa i numer. Inaczej pokazuje go do wyboru.
- Część RCN raportu zbiorczego ma wiersz „Filtry” z użytymi zawężeniami: powierzchnią, ceną, stawką, rynkiem, prawem, użytkiem i rodzajem budynku. Nieużyte filtry się nie pojawiają.
- Wiersz „Analizowana nieruchomość” z wyliczeniem stawki jest także przy gruntach i lokalach. Powierzchnia w porównaniu parami ma zapis „1 065 m²”.

## D195 — Dokładna nazwa na początku listy miejscowości, krótszy opis ofert

Decyzja właściciela z 28.12.2026, po sprawdzeniu raportu zbiorczego dla lokalu użytkowego.

- Lista miejscowości w Start ma kolejność jak w Ofertach: dokładna nazwa, początek nazwy, pozostałe. Przy równej trafności miasto stoi przed wsią, a miasto na prawach powiatu przed innymi miastami.
- Promień 0 km oznacza samą miejscowość, więc raport PDF, Word i podsumowanie Ofert go nie wypisują. Rodzaj nieruchomości ma w nich małą literę.
- Adresy w raporcie nie mają „ul.” także przed nazwami rynków, szos, traktów, zaułków, pasaży, wybrzeży, wałów, plant i promenad.

## D196 — Działka spod adresu w panelu, dane z RCN w Ofertach, zwykłe litery w adresach

Decyzja właściciela z 28.12.2026, po sprawdzeniu raportu zbiorczego dla mieszkania w małym mieście.

- „Zaznacz działkę pod adresem” wczytuje działkę do panelu „Działka i raport”, więc przycisk „Dodaj działkę do raportu” działa jak przy wyszukanej działce. Wybór zostaje po zmianie zakładki, a zmiana adresu go usuwa.
- Wartość i powierzchnia wpisane w Analizie RCN wypełniają puste pola Ofert oraz filtr powierzchni, jeśli rodzaj nieruchomości jest ten sam. Pole zmienione ręcznie w Ofertach zostaje. Dane są w pamięci strony, dla jednej lokalizacji. Przycisk czyszczenia filtrów RCN je usuwa.
- Część powiatów zapisuje adresy w RCN wielkimi literami. Aplikacja pokazuje je zwykłym zapisem. Skróty, liczby rzymskie i numery budynków zostają bez zmian.

## D197 — Zapasowy odczyt planu ogólnego z granic stref Rejestru

Decyzja właściciela z 28.12.2026. Tego dnia opis punktu (WMS) Rejestru Urbanistycznego nie odpowiadał w żadnym z czterech sprawdzonych miejsc, a usługa granic (WFS) odpowiadała po 5–12 sekundach.

- Okienko na mapie i raport PDF najpierw pytają o opis punktu. Gdy przez 4 sekundy nie ma odpowiedzi albo przychodzi błąd, plan, strefy i obszar uzupełnienia zabudowy są odczytywane z granic. Liczy się pierwsza poprawna odpowiedź.
- Po udanym zapasowym odczycie opis punktu nie jest pytany przez 5 minut, żeby nie obciążać przeciążonego serwera. Nieudany zapasowy odczyt znosi tę przerwę.
- W raporcie i w okienku zaznaczonej działki ta sama odpowiedź służy opisowi planu i udziałom stref.
- Kolorowa warstwa planu ogólnego na mapie i strefy w Analizie RCN zostają bez zmian.

## D198 — Rodzaj i powierzchnia domu z RCN w Ofertach, „miasto” w zakresie raportu

Decyzja właściciela z 28.12.2026, po sprawdzeniu raportu zbiorczego dla domu w małym mieście.

- Rodzaj nieruchomości w Ofertach idzie za ostatnią analizą RCN dla tej samej lokalizacji. Rodzaj wybrany ręcznie w Ofertach zostaje.
- Powierzchnia domu w Ofertach to powierzchnia użytkowa wpisana w RCN, a bez niej powierzchnia przeliczona z zabudowy i kondygnacji według wzoru z RCN. Bez tych danych pole zostaje puste. Powierzchnia przechodzi bez zaokrąglenia, żeby cena za m² była w obu modułach taka sama.
- Zakres RCN i nagłówek lokalizacji w raporcie zbiorczym dla gminy miejskiej to „miasto Lubaczów”, a nie „gmina Lubaczów”, bo obok bywa gmina wiejska o tej samej nazwie.

## D199 — Adresy w pięciu największych miastach, krótsza lista ofert w raporcie

Decyzja właściciela z 29.12.2026, po sprawdzeniu raportu zbiorczego dla mieszkania w Poznaniu.

- Słownik ULIC przypisuje ulice Warszawy, Krakowa, Łodzi, Poznania i Wrocławia do dzielnic. W Start miasto ma jedną listę ulic ze wszystkich dzielnic, a wyszukana dzielnica oznacza całe miasto, bo tak podają adresy GUGiK i RCN. Ta sama zasada dotyczy adresów z plików AMRON.
- Raport zbiorczy wypisuje najwyżej 30 ofert, najbliższych powierzchnią analizowanej nieruchomości, a bez powierzchni najbliższych medianie ceny za m². Statystyki i wykres obejmują wszystkie wybrane oferty, a pełna lista jest w pliku Excel z Ofert.
- Wykresy ofert w raporcie PDF i Word mają przedziały liczone tak samo jak wykres transakcji.
- Profil w Podobieństwie gmin idzie za rodzajem nieruchomości z ostatniej analizy RCN. Gotowy ranking liczy się wtedy od nowa. Profil wybrany ręcznie zostaje.
- W danych RCN z Poznania nie ma nazw ulic, więc wyszukiwanie z ulicą nic nie znajduje. Trzeba wtedy wybrać „Cała miejscowość”, w razie potrzeby z promieniem.

## D200 — Niesprawdzony plan miejscowy i niedostępna grupa rejestrowa w raporcie

Decyzja właściciela z 29.12.2026, po sprawdzeniu raportu zbiorczego dla mieszkania w Krakowie.

- Gdy źródła podały tylko projekt planu miejscowego, a sprawdzenie planu obowiązującego się nie udało, wiersz MPZP w raporcie zaczyna się od zdania „Nie udało się sprawdzić, czy na działce obowiązuje plan miejscowy”. To wyjątek od zasady, że komunikaty o źródłach zostają w aplikacji. Ponowne dodanie działki po powrocie serwera gminy uzupełnia wpis.
- Powiat, który nie udostępnia danych, może wpisać w polu ewidencji „brak_uprawnień”. Aplikacja traktuje to jak brak danych.

## D201 — Najpierw rysunek planu z miasta, obrys działki tylko z bieżącego adresu

Decyzja właściciela z 29.12.2026, po sprawdzeniu raportu zbiorczego dla mieszkania we Wrocławiu.

- We Wrocławiu, Gdańsku, Białymstoku, Piekarach Śląskich, Szczecinie, Gliwicach i Sosnowcu mapa pyta o rysunek planu najpierw miasto. Usługa krajowa jest pytana dopiero po błędzie miasta albo po 3 sekundach ciszy. Pomiar w dwóch miejscach każdego miasta: usługa krajowa 4–7 s, miasto 0,1–2,6 s. W Gdańsku, Szczecinie i Sosnowcu usługa krajowa nie narysowała nic, w pozostałych to samo co miasto.
- W Warszawie i Kielcach kolejność zostaje, bo usługa krajowa dorysowuje linie, których nie ma w warstwach miasta. W pozostałych gminach rysunek powstaje tak jak dotąd.
- Obrys działki zaznaczonej pod adresem albo wybranej w Start znika po zmianie lokalizacji. Działki wskazane na mapie lub z listy zostają.

## D202 — Rysunek planu z gminy i z usługi krajowej jednocześnie

Decyzja właściciela z 29.12.2026.

- Mapa pyta gminę i usługę krajową w tej samej chwili. Od razu pokazuje rysunek, który przyszedł pierwszy, a potem składa oba. Rysunek krajowy leży na wierzchu, tak jak dotąd. Warstwa jest „wczytana” dopiero po komplecie, więc raport PDF nie dostaje niepełnego rysunku.
- W pomiarze 30 miejscowości usługa krajowa odpowiadała po 3,8–6,6 s, a gminy z własnym serwerem planów zwykle po 0,5–2,3 s. Dotyczy to też Warszawy i Kielc, gdzie usługa krajowa dorysowuje linie.
- Gdy rysunek krajowy nie ma pustych miejsc, pytanie do gminy jest przerywane.
- Rysunek z własnego serwera podało 12 z 30 miejscowości. W 7 gmina go nie ma, nie pozwala go odczytać albo serwer nie działał, więc zostaje sama usługa krajowa.
- iGeoMap (11 z 30 miejscowości) ma limit zapytań, więc jest pytany jak dotąd: po usłudze krajowej i tylko o puste miejsca. W tych gminach nic się nie zmienia.
- Siedem miast z D201 nadal wystarcza zapytać samych.

## D203 — Widok mapy w raporcie także bez mapy własności

Decyzja właściciela z 29.12.2026. Tego dnia serwery map Krakowa były odłączone od internetu po cyberataku.

- Gdy mapa własności jest włączona, ale nie ma jej na obrazie, widok mapy zapisuje się bez niej. Dotąd aplikacja odmawiała zapisu.
- Aplikacja informuje: „Mapa własności nie jest widoczna na zapisanym obrazie”. Raport PDF nie wymienia wtedy tej warstwy ani jej legendy.

## D204 — Krótsze czekanie na niedziałającą mapę własności

Decyzja właściciela z 29.12.2026.

- Mapa własności z serwera miasta przestaje się wczytywać po czterech błędach, jeśli nie przyszedł żaden obraz i minęło co najmniej 8 sekund. Wcześniej próby trwały zawsze 40 sekund. Nieudane połączenie z Krakowem kończy się błędem po 10,5 sekundy.
- Gdy przyszedł choć jeden obraz albo serwer odpowiada powoli, ale bez błędów, czekanie trwa do 40 sekund, tak jak dotąd. Spóźniony obraz wznawia wczytywanie.
- Pozostałe warstwy mapy czekają bez zmian.

## D205 — Zapis widoku mapy bez drugiego pobierania warstw

Decyzja właściciela z 30.12.2026.

- Kontury działek, krajowe plany ogólne i mapa zagrożenia powodziowego trafiają do raportu z obrazów, które są już na mapie. Wcześniej zapis pobierał je drugi raz, co w Krakowie zajęło 10 sekund.
- Po błędzie kafelka mapa ponawia go w dawnym trybie. Wyświetlanie warstw nie zależy więc od zgody usługi na odczyt obrazu. Taki kafelek zapis pobiera drugi raz, tak jak wcześniej.
- Bez zmian zostają: ortofotomapa archiwalna, bo 30.12.2026 usługa nowszych lat nie odpowiadała, plany ogólne z serwerów miast oraz pozwolenia na budowę (GUNB RWDZ), bo ta usługa nie zezwala na odczyt obrazu.

## D206 — Pozwolenia na budowę na mapie w raporcie

Decyzja właściciela z 30.12.2026.

- Warstwa pozwoleń na budowę (GUNB RWDZ) trafia na mapę w raporcie PDF razem z legendą. Wcześniej raport ją wymieniał, ale obrazu nie było, bo usługa krajowa nie pozwala przeglądarce go zapisać.
- Obraz do raportu przekazuje usługa Działki (`/api/rwdz-map`), z jednym stałym adresem i dwiema stałymi warstwami. Pyta o niego tylko przy zapisie widoku. Mapa na ekranie działa bez zmian.
- Zbiór RWDZ ma licencję CC0 1.0 (dane.gov.pl, zbiór 3467). Regulamin Geoportalu z 8.07.2024 pozwala publikować materiały z podaniem źródła. Raport podaje „GUNB RWDZ / Geoportal”.
- Gdy obrazu nie uda się pobrać, aplikacja o tym informuje, a raport nie wymienia tej warstwy.

## D207 — Numery działek przy oddalonej mapie (cofnięta przez D208)

Decyzja właściciela z 30.12.2026.

- Od przybliżenia 17 (widok po wyszukaniu adresu i bliżej) numery działek są widoczne jak dotąd.
- Przy mapie bardziej oddalonej numery znikają, gdy ponad połowa widocznych nachodzi na inne. W pomiarze ośmiu miejsc przy przybliżeniu 16 nachodziło na siebie około 90% numerów w miastach i 17% na terenach rolniczych pod Suwałkami, dlatego sam próg przybliżenia ukrywałby też numery czytelne.
- Kontury działek i klikanie działają bez zmian. Raport PDF nie wymienia numerów działek, gdy nie ma ich na zapisanej mapie.

## D208 — Numery działek zawsze widoczne, wielkość zależna od przybliżenia

Decyzja właściciela z 30.12.2026. Cofa D207.

- Numery działek są widoczne przy każdym przybliżeniu od 13, także gdy nachodzą na siebie. Aplikacja ich nie ukrywa.
- Wielkość numerów rośnie razem z przybliżeniem: od 5,5 px (13) przez 10 px (16) i 12 px (17) do 15 px (19 i bliżej). Raport PDF zachowuje wielkość z mapy, a biała obwódka numeru maleje razem z nim.

## D209 — Wszystkie działki z widoku mapy

Decyzja właściciela z 30.12.2026.

- Krajowa usługa działek oddaje najwyżej 1000 działek na zapytanie. Usługa Działki pobiera teraz kolejne strony, najwyżej trzy naraz, więc przy oddalonej mapie nie brakuje konturów, numerów ani krajowej mapy własności. Usługa krajowa obsługuje stronicowanie i nie ma ograniczeń dostępu.
- Granica to 8000 działek w widoku. Przy większej liczbie mapa pokazuje pierwszą stronę, jak dotąd, a aplikacja mówi, że trzeba ją przybliżyć.
- Nieudana strona jest ponawiana raz. Trwała awaria daje błąd z przyciskiem ponowienia zamiast mapy z dziurą.
- Przesunięcie mapy przerywa pobieranie także w usłudze Działki.
- Usługa Działki porównuje liczbę różnych działek z liczbą podaną przez usługę krajową. Przy różnicy pobiera strony drugi raz i łączy wyniki, bo serwery krajowe miewają chwilowo różne dane (raz zmierzono 29 powtórzeń na 6549 działek).

## D210 — Pamięć pobranych działek

Decyzja właściciela z 30.12.2026.

- Działki pobrane dla widoku mapy (kontury, numery i krajowa mapa własności) zostają w pamięci przeglądarki. Przybliżenie, powrót do szerszego widoku i ponowne otwarcie Analizy działki nie wymagają pobierania.
- Po przesunięciu mapy aplikacja pobiera tylko brakujący pas, gdy ma w pamięci co najmniej połowę widoku.
- Pamięć obejmuje do 30 000 działek i znika po odświeżeniu strony. Wyniki niepełne, puste i błędy nie są zapamiętywane. „Spróbuj ponownie” przy konturach pobiera działki od nowa.

## D211 — Ostrzeżenie o brakach dopiero po zatrzymaniu mapy

Decyzja właściciela z 30.12.2026.

- Komunikat „Nie wczytano w całości” nie pojawia się, gdy mapa jest w ruchu. Kafelki są pobierane dopiero po jej zatrzymaniu.
- Stan konturów EGiB jest liczony na nowo przy każdym odczycie. Wcześniej tuż po przesunięciu obowiązywał wynik sprzed ruchu, więc wczytywane kontury uchodziły za brakujące, także przy zapisie widoku do PDF.
- Prawdziwy brak jest zgłaszany jak dotąd, po upływie czasu na wczytanie.
- „Spróbuj ponownie” przy numerach i konturach działek znów działa. Wcześniej przycisk przerywał błąd w kodzie i nie wysyłał zapytania.
- Po chwilowej awarii usługi Działki przesunięcie mapy sprawdza ją na nowo. Wcześniej wracała zapamiętana odmowa aż do odświeżenia strony.

## D212 — Praca po chwilowej odmowie usługi w RCN, ofertach i Rozkładzie

Decyzja właściciela z 30.12.2026.

- Żadna z tych zakładek nie wymaga odświeżenia strony. Gdy nie otworzy się RCN albo mapa Rozkładu, zakładka ma przycisk „Spróbuj ponownie”.
- W RCN porównanie z ofertami i domy sprzedane jako lokale są ponawiane po minucie, najwyżej dwa razy na wyszukiwanie.
- Położenia z pliku AMRON: po serii odmów aplikacja czeka 15 s i pyta tylko o brakujące pozycje, najwyżej trzy razy. Potem braki uzupełnia ponowne wczytanie tego samego pliku. Adres, którego nie ma w usłudze, nie jest ponawiany.
- Komunikaty o odmowie są po polsku, bez treści strony HTML zwróconej przez serwer.
- Sposób pobierania danych, duplikaty ofert i obliczenia bez zmian.

## D213 — Praca po chwilowej odmowie usługi w Starcie, Podobieństwie gmin i raporcie zbiorczym

Decyzja właściciela z 30.12.2026.

- Start: słownik gmin, obręby, ulice i mapa mają po odmowie przycisk „Spróbuj ponownie”. Słownik gmin wczytuje też każda następna czynność w formularzu.
- Odmowa usługi adresowej ma inny komunikat niż brak adresu. Przy powrocie do Startu zostaje wtedy na mapie zapisane położenie, a nie granica gminy.
- Klimada 2.0 jest ponawiana po minucie, najwyżej dwa razy dla lokalizacji.
- Podkład mapy transakcji w raporcie zbiorczym ponawia nieudany kafelek jeden raz. Gdy podkładu nadal brak, informuje o tym strona raportu, a nie PDF.
- Sposób wyszukiwania lokalizacji, ranking gmin i treść raportu bez zmian.

## D214 — Uzupełnianie braków działek przed utworzeniem PDF

Decyzja właściciela z 30.12.2026.

- Gdy przy dodawaniu działki do raportu któreś źródło nie odpowiedziało, aplikacja czyta tę działkę ponownie przed utworzeniem PDF, w Analizie działki i w raporcie zbiorczym.
- Najwyżej trzy próby dla działki, trzy działki naraz i minuta na nowe odczyty. Ponowne dodanie działki do listy zaczyna liczenie od nowa.
- Odczyt, w którym brakuje czegoś, co już jest w raporcie, nie zastępuje poprzedniego. Znane dane ewidencyjne nie są pobierane drugi raz.
- Brak odpowiedzi ULDK też jest brakiem, bo raport nie ma wtedy nazwy gminy i obrębu.
- Sposób odczytu planów, kolejność źródeł i przerwy po odmowie bez zmian.
- Analiza działki zapamiętuje środek mapy od razu po jej ustawieniu na wybranym miejscu. Wcześniej nieprzesunięta mapa po powrocie do zakładki pokazywała środek Polski.
- Uwaga o niesprawdzonym planie ogólnym nie radzi już ponownego dodania działki, bo aplikacja sama uzupełnia braki.

## D215 — Wszystkie strefy projektu planu ogólnego z GUGiK

Decyzja właściciela z 30.12.2026.

- Raport PDF i okienko zaznaczonej działki podają dla projektu z GUGiK wszystkie strefy z udziałami i limitami oraz tytuł projektu. Wcześniej była to jedna strefa z jednego punktu.
- Usługa GUGiK nie wydaje granic jako danych (WFS wyłączony), ale jej oficjalny format SVG zawiera dokładne kształty stref. Opis każdej strefy pochodzi z pytania o punkt w jej środku.
- Pomiar z 30.12.2026: na 10 działkach oznaczenia były takie same jak w Rejestrze, a udziały różniły się najwyżej o 0,1 punktu procentowego.
- Obszar uzupełnienia zabudowy usługa rysuje samymi kreskami, więc zostaje odczyt w jednym punkcie, z uwagą w aplikacji.
- Gdy kształty nie przyjdą albo nie zgadzają się z opisem punktu, zostaje odczyt w jednym punkcie. Projekty dwóch wersji nakładające się na siebie też na tym kończą.
- W raporcie GUGiK jest pytany dopiero wtedy, gdy Rejestr i usługa gminy nie podają żadnego planu ogólnego. Bez iGeoMap.

## D216 — Obszar uzupełnienia zabudowy z projektu GUGiK na całej działce

Decyzja właściciela z 31.12.2026. Zmienia D215 w części o obszarze uzupełnienia zabudowy.

- Raport PDF i okienko zaznaczonej działki podają udział obszaru uzupełnienia zabudowy w powierzchni działki, tak jak przy planach z Rejestru, zamiast odczytu w jednym punkcie.
- Zamierzony odczyt w kilku punktach zastąpił dokładny kształt. Usługa GUGiK ogłasza obsługę własnego stylu (SLD), a jednolite wypełnienie zamiast kresek pokazuje cały obszar. Tak samo są teraz czytane strefy.
- Pomiar z 31.12.2026: 65,93% wobec 65,92% w Rejestrze, a opis 72 punktów na 8 działkach zgadzał się z kształtem.
- Część gmin nie przekazała do GUGiK obszarów uzupełnienia, choć przekazała strefy. Raport pisze wtedy, że źródło nie wskazało takiego obszaru, a nie że go nie ma.
- Gdy kształtu nie uda się odczytać, zostaje jeden punkt i uwaga o tym.

## D217 — Pięć punktów planu miejscowego także na długich działkach

Decyzja właściciela z 31.12.2026. Rozszerza D172.

- Gdy gmina nie udostępnia granic planów miejscowych, plan jest sprawdzany w pięciu punktach także na działce do 1 ha, jeśli przekątna prostokąta opisanego na niej ma ponad 200 m. Chodzi głównie o drogi i wąskie pasy, które mogą przechodzić przez kilka planów.
- Na bardzo wąskich działkach punkty leżą w połowie szerokości, żeby nie odezwał się plan sąsiedniej działki.
- Limit zapytań do gmin, kolejność źródeł i przerywanie po odmowie zostają bez zmian.

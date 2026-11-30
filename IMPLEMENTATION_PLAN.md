# IMPLEMENTATION_PLAN.md — plan M0–M10

**Stan na 2026-11-28.** Działki mają pomiary, niezależny panel i raport PDF M4f. Słowniki M3b, RCN M5, Oferty M6 i Podobne M7 zatwierdzono i scalono. Gminy M8 są gotowe do lokalnego odbioru. [Stan projektu i testy](docs/PROJECT_STATE.md)

## Kolejność dalszej realizacji

**Dodatkowy plan właściciela z 2026-11-27:** po bieżącej implementacji M4d.2 przeanalizować i wskazać aktualniejszy podkład niż obecne Esri. Porównać datę zdjęcia w danym miejscu, szczegółowość obrazu, pokrycie i warunki użycia (także aktualną ortofotomapę). Nie przerywać obecnej pracy; nie usuwać istniejących opcji. Szczegółowe kryteria i kolejność w PROJECT_STATE.md. Nie uznawać hipotezy o nieaktualności Esri za potwierdzoną bez daty zobrazowania.

M4b.4 dodaje bieżącą ortofotomapę GUGiK HD i standardową oraz porównanie metadanych dla środka mapy. [Pomiar w trzech miejscach i lokalny podgląd](reports/m4b4-ortofotomapa.md).

M4d.2 → M4d.3 → M4e → M4f → M3b (słowniki) → M5–M8 (moduły) → M3c (wspólne wyszukiwanie w Start, D39) → M9 (w tym RCN z opcjonalną analizą Ofert) → M10. Osobne PR-y dla podetapów. M8 odtworzył plik wskaźników z publicznego BDL. D5 ustala aplikację bez logowania.

M3c według D39 obejmuje formularz i mapę Startu, wspólną lokalizację jednostki, adresu lub działki, zachowanie odnośników v1 i podłączenie modułów. Kryterium odbioru to jedno wyszukanie, po którym RCN, Oferty, Działki, Podobne i Gminy użyją potrzebnych im pól. Test powinien objąć powtarzalne nazwy, brak wymaganego pola oraz zmianę lokalizacji po wykonaniu analizy. [Projekt formularza](docs/shared-location-start.md).

**Wyszukiwanie Startu.** Tryb „Miejscowość lub adres” pozwala zatwierdzić całą miejscowość oraz zawęzić wybór do ulicy i numeru. Pole ulicy filtruje listę na bieżąco po wpisywanych literach. [Wyniki i podgląd](reports/start-place-street-search.md)

**Kolejne poprawki map.** Powiększyć mapę RCN co najmniej do rozmiaru mapy Działek w tym samym oknie i przenieść „Dynamikę ceny w czasie” pod mapę. Ustawić OpenStreetMap jako domyślny podkład Podobnych. Ujednolicić pierwsze centrowanie modułów po wyborze lokalizacji w Starcie zgodnie z jej dokładnością i widoczną geometrią. W Starcie dodać płynne przejście z widoku Polski do pierwszej zatwierdzonej lokalizacji, na wzór wcześniejszego Rozkładu nieruchomości podobnych. [Kryteria map](docs/shared-location-start.md#widoki-i-centrowanie-map)

**Wspólny wygląd.** Wariant A obejmuje kompaktową nawigację, panele ustawień po lewej, mapy lub wyniki po prawej oraz wspólną hierarchię tekstu i ikon. [Wyniki i lokalny podgląd](reports/dashboard-layout-a.md).

**Precyzyjny zoom map.** Start, Działki, RCN i Podobne używają zwykłego scrolla do standardowego zoomu. Shift + scroll robi mniejsze kroki wokół kursora. [Wyniki i lokalny podgląd](reports/precise-map-zoom.md).

**Odbiór map na rzeczywistych danych.** Punktowy odbiór wszystkich czterech map obejmuje publiczne podkłady, planowanie, EGiB, warstwy tematyczne oraz transakcje i punkty adresowe. Pokrycie i stany błędów są opisane dla sprawdzonych lokalizacji. [Wyniki i lokalny podgląd](reports/final-live-maps.md).

**Końcowy odbiór lokalny.** Po scaleniu #56 sprawdzono wspólny przebieg od Startu do raportu zbiorczego, eksporty, prezentację planowania w Działkach i rzeczywiste odczyty RCN oraz Ofert. [Wyniki, zakres i lokalny podgląd](reports/final-local-app-acceptance.md).

**Odbiór z docelowego adresu.** Właściciel zatwierdził odbiór lokalny i polecił scalenie #57. Przygotowano [próbę z docelowego adresu](reports/target-origin-acceptance.md) obejmującą pięć źródeł komercyjnych Ofert, kontrolę odczytu Adresowo oraz połączenia pozostałych modułów. Wykonanie oczekuje na adres i potwierdzenie uruchomionych wersji.

D30 wymaga podsumowania, lokalnego podglądu, estymacji i akceptacji po większych etapach. D31 pomija rodzinę działek opartą na wspólnym numerze. D32 ustala wykorzystanie obecnego kodu i danych RCN z R2, z poprawkami prezentacji. D43 przywraca dotychczasowe raporty bez AI i ujednolica termin „kondygnacja” w Wordzie RCN. [Odbiór poprawki](reports/rcn-word-levels.md)

## Etapy i zależności

| Etap | Zakres i zależności | Kryterium akceptacji | Główne ryzyko |
|---|---|---|---|
| **M0** | **Wykonane.** Dokumentacja, zasady i skaner sekretów. | Dokumenty opisują architekturę samodzielnej aplikacji, zakazy, plan i checklistę M1; skaner przechodzi pozytywne i negatywne przypadki. | Sprzeczności ze starszymi dokumentami; nie dopisywać niepotwierdzonych faktów. |
| **M1** | **Wykonane warunkowo.** Pomiary odczytowe CORS, dwóch czasów, D1, SHA, punkt wejścia Ofert i przegląd kodu. D2 i D9 pozostają otwarte i przechodzą do M3b/M8 po dostarczeniu plików przez właściciela. | Wyniki potwierdzone w CONFIG.md i reports; nie wykonano zmian konfiguracji ani danych. | Niepełne źródła TERC/SIMC i próbka zamiast pełnego eksportu gmin. |
| **M2** | **Wykonane.** Statyczna powłoka z natywnymi zakładkami, makietami, kartami zdrowia, serwerem lokalnym i testami Node. Bez build, lint ani zależności npm. Lekkie health-checki to GET-y z allowlisty. Zależność: M1. | Router, rejestr, health-checki, zgodność z allowlistą i path traversal są testowane przez `node --test`; lokalny podgląd działa. | CORS lub czas odpowiedzi mogą uniemożliwić odczyt stanu usługi. |
| **M3a** | **Wykonane.** DenemContext v1, pamięciowy magazyn, pasek lokalizacji i wyszukiwanie na jawnie fikcyjnych danych. Zależność: M2; bez prawdziwego słownika. | Testy walidacji, kodowania/dekodowania, routera i fikstur; wybór rozróżnia powtarzalne nazwy. | Kontrakt użycia pól przez istniejące API wymaga potwierdzenia w M4–M8. |
| **M3b** | Weryfikacja pełnych katalogów TERC, SIMC i ULIC z archiwum GUS oraz publicznego BDL wykonana. [Raport i podgląd lokalny](reports/m3b-location-dictionaries.md). | Zgodność relacji, identyfikatory z zerami wiodącymi, powtarzalne nazwy, połączenie 2479 gmin i zachowanie dotychczasowego kontekstu. | Archiwum ma datę 2026-07-17. Przy M8 sprawdzić okres oraz pokrycie faktycznego pliku wskaźników. |
| **M4** | **M4a:** analiza i plan portu w PR #8; wykonane po scaleniu. **M4b:** mapa, podkłady i stan usługi — wykonane; baseline D2 zapisany przez właściciela 2026-11-01. **M4b.1:** parametry archiwalnego WMS dopasowane do publicznego frontu; browser-smoke i testy offline są dostępne. **M4b.2:** pomiar K0–K3 wykonany; K0 zachowano jako domyślny po wyniku bez istotnej poprawy. **M4b.3 — backlog:** niezawodność ortofotomapy: limit czasu na kafelek, kafelki 512 px; powód: 67/144 żądań WMS bez odpowiedzi w 35 s. **M4c/M4c.1:** implementacja scalona w PR #10; porównanie baseline po zmianach pozostaje do wykonania przez właściciela. **M4d.1 (scalone, PR #12):** grupa EGiB, zaznaczanie działek kliknięciem, popupy i układ panelu „3. Warstwy mapy”. **M4d.2:** Planowanie przestrzenne. **M4d.3:** Inwestycje i zagrożenia oraz Infrastruktura i własność. Baseline właściciel zapisuje osobno przed każdym podetapem: M4b→D2; M4c→D1; M4d→D4, D5, D6; M4e→D3; M4f→D7. D6 i decyzje z reports/m4a-dzialki-analysis.md stosuje się przed zależnymi pracami. | M4b: wybór podkładu, lata archiwum, zoom, atrybucja i cleanup mapy działają. M4c/M4c.1: formularz prowadzi przez powiat, gminę, obręb i numer; wynik ma obrys, popup, raport EGiB, kontekst i zachowuje stan; wszystkie nowe URL-e są porównane ze starym frontem i testowane. M4d.1: panel EGiB, przełączanie wielu działek, popup i porównanie każdego URL-a ze starym frontem; browser-smoke oraz test startowy z atrapą DOM/fetch. Każdy interfejsowy podetap ma test startowy z atrapą DOM/fetch; właściciel porównuje przypisane baseline przed i po podetapie. | Dostępność podkładów, PRG/ULDK i KIEG; różnice odpowiedzi należy sprawdzić przez browser-smoke; identyfikatory muszą pozostać zgodne z DenemContext i cyklem życia listy PDF. |
| **M5** | Pełny moduł RCN: trzy typy nieruchomości, wszystkie filtry i tryby przestrzenne, statystyki, podobne, mapa, wykresy, tabela i eksporty. Zależność: M3b. | Wszystkie opcje zinwentaryzowanego frontu są odwzorowane i sprawdzone; samo wyszukiwanie i podstawowe statystyki nie wystarczają. Plan podetapów w PROJECT_STATE.md. | Różny tryb źródła danych lub czas odpowiedzi; eksporty starego frontu używają POST, obecna zgoda sieciowa obejmuje GET. |
| **M6** | Natywna zakładka Oferty z własnym formularzem, kalkulatorem i XLSX. [Raport i próba ręczna](reports/m6-oferty.md). | Test klienta porównuje adresy z istniejącym API. Test z atrapą DOM i Edge sprawdza wyniki, wybór ofert, porównanie i plik XLSX. | Odpowiedzi portali, zasięg geograficzny i zgodność wyników ze starym frontem pozostają do próby właściciela. D12 przed udostępnieniem dodatkowym użytkownikom. |
| **M7** | Natywna zakładka Podobne z adresami GUGiK UUG oraz działkami z istniejącego API. [Raport i próba ręczna](reports/m7-podobne.md) | Formularze, odległości, etykiety i układ sprawdzone lokalnie. Próba M10 potwierdziła UUG, PRG, ULDK i odległości dla Olsztyna. [Wyniki próby](reports/m10-planning-similar-live.md#podobne) | Odbiór z docelowego adresu. |
| **M8** | Gminy korzystają z lokalnego pliku siedmiu wskaźników GUS BDL oraz mapowania z M3b i D41. [Raport i próba ręczna](reports/m8-gminy.md) | Wybór gminy, trzy profile, kraj lub województwo, ten sam typ, top 20, objaśnienia, porównania i PDF. Weryfikacja TERC i BDL dla wspólnego roku danych. | Różnice ze starym eksportem przy innym roku referencyjnym. Wspólna lokalizacja po M3c. |
| **M3c** | Wspólna lokalizacja w Start, pięć adapterów i odnośniki v2. [Raport i podgląd](reports/m3c-start.md) | Obszar, adres i działka na mapie. Zapis kodów i dokładności wyniku, zachowanie odnośników v1, walidacja URL i reset po zmianie lokalizacji. | Odbiór właściciela w lokalnym podglądzie przed rozpoczęciem M9. |
| **M9** | Zatwierdzony Word RCN z opcjonalnymi Ofertami. M9c dodaje raport PDF z pięciu modułów. [Raport zbiorczy i podgląd](reports/m9c-raport-zbiorczy.md) · [Word RCN](reports/m9-rcn-oferty.md). | Jedna lokalizacja, pięć sekcji, źródła, filtry, oznaczenia braków oraz odrębne statystyki cen transakcyjnych i ofertowych. | Odbiór M9c przez właściciela. D12 przed szerszym udostępnieniem. |
| **M10** | Regresja, dane publiczne, eksporty i poprawka planowania zaakceptowane. Pięć źródeł wypróbowano dla mieszkań, domów i działek. Poprawiony backend lokalnie zwrócił również pięć źródeł komercyjnych. [Pięć źródeł](reports/m10-five-offer-sources.md) · [Poprawka komercyjna](reports/m10-commercial-adresowo.md) | Odebrać poprawkę komercyjną i sprawdzić połączenia z docelowego adresu. Wdrożenie wymaga osobnej zgody. | Wyniki zależą od dostępności i zasięgu usług. |

M1 jest pomiarem tylko do odczytu. Wartości sekretów nie są odczytywane ani zapisywane. Właściciel odczytuje w M1 niesekretną wartość źródło danych RCN, aby zamknąć D1. M0 nie wykonuje żadnych czynności na usługach zewnętrznych.

## M4b.2 — wynik pomiaru niezawodności ortofotomapy (2026-11-03)

Skorygowany przebieg browser-smoke wykonał po trzy wczytania K0–K3 po 35 s w stałym widoku Piły przy zoomie 17,6. Mediany końcowej frakcji wyniosły: K0 75,0%, K1 66,7%, K2 50,0%, K3 33,3%; wszystkie wysłały po 36 żądań GetMap. Żadna konfiguracja K1–K3 nie spełniła kryterium poprawy co najmniej 10 p.p. w dwóch z trzech porównywanych wczytań, więc parametry K0 pozostały domyślne. Spośród 144 żądań GetMap 77 uzyskało HTTP 200 `image/png`, a 67 nie otrzymało statusu HTTP w 35 s; nie zarejestrowano błędów kafelków ani ponowień. Dwa przebiegi eksperymentu wysłały łącznie 288 żądań wobec limitu 800. Szczegóły i ograniczenia pomiaru: `docs/dzialki-module.md` oraz D20 w `DECISIONS.md`.

## Zakres pomiarów M1

- Zmierzyć CORS oraz odpowiedź na OPTIONS z nagłówkiem Authorization dla backendów RCN, Ofert, Działek i Podobnych z origin spoza ich domen.
- Zmierzyć zimny i ciepły start; zapisać metodę, czas i oznaczenie [FAKT]/[HIP].
- D2 pozostaje otwarte; właściciel dostarcza pliki TERC/SIMC z GUS do analizy i testów w M3.
- D9 pozostaje otwarte; w M3b/M8 zweryfikować mapowanie na podstawie pełnego eksportu gmin oraz plików TERC/SIMC od właściciela.
- Sprawdzić w kodzie punkt wejścia Ofert i rozbieżność opisaną w AUDIT.md.
- Sprawdzić wyłącznie przez odczyt kodu rcn-web-app, czy frontend wywołuje data_source_refresh lub trasy admin/debug.
- Właściciel odczytuje niesekretną wartość źródło danych RCN. Status token administratora jest osobną pozycją checklisty i jest zapisywany tylko jako ustawiony / nieustawiony / nieznany, bez komentarza o skutkach.
- Zapisać wyniki i źródła w CONFIG.md. Nie odczytywać wartości sekretów ani nie wykonywać zmian konfiguracji.

## Macierz testów regresyjnych

Właściciel wykonuje testy ręczne przed i po odpowiednich etapach. Do macierzy można dodać przypadki, nie usuwając istniejących bez decyzji kierownika.

| Moduł | Przypadek | Oczekiwanie |
|---|---|---|
| RCN | Lokale, Olsztyn (gmina miejska) | wyniki, statystyki i eksport XLSX |
| RCN | Lokale, Pisz, Biała Piska, Piecki (gminy wieloosadnicze) | tylko transakcje z wybranej miejscowości |
| RCN | grunt niezabudowany, polygon i promień | jakość ceny/m² oznaczona |
| Oferty | Olsztyn, Pisz, dom i działka, tolerancja 10% | oferty z co najmniej jednego portalu; błąd jednego portalu nie blokuje reszty |
| Oferty | resolve-location dla miejscowości spoza listy awaryjnej | poprawny TERYT/SIMC |
| Działki | działka w powiecie piskim, gmina Pisz, obręb Łupki | etykiety numerów działek widoczne; MPZP/POG się ładują |
| Działki | raport PDF | plik generuje się |
| Podobne | 1 analizowana i 3 podobne (adres i działka) | markery i linie na mapie |
| Gminy | gmina docelowa, zakres kraj / województwo, 3 profile | ranking i PDF |
| Wszystkie | wejście bez kontekstu | zachowanie zgodne z kryterium danego modułu |

Testy ręczne wykonuje właściciel. Automatyczne testy nowej aplikacji rozwijane są od M2. D6 dotyczy zakresu automatyzacji; nie oznacza testowania ani modyfikowania backendów źródłowych.




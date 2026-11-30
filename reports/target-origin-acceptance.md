# Odbiór Centrum z docelowego adresu

**Stan 30 listopada 2026.** Odbiór lokalny zatwierdzony. [PR #57 Centrum](https://github.com/denem1984/centrum-analiz-nieruchomosci/pull/57) scalono jako `514256c`. Scenariusz jest gotowy do uruchomienia z docelowego adresu. Wyniki z tego adresu są jeszcze do zebrania.

## Przed rozpoczęciem

1. Ustal pełny adres HTTPS Centrum z właściwą ścieżką, jeśli aplikacja działa w podkatalogu. Użyj tej samej wersji hosta i ścieżki, z której ma być używana. Dopisz `#/start`. Jeśli aplikacja pod tym adresem jeszcze nie działa, pozostaw odbiór oczekujący.
2. W swojej historii wersji potwierdź, że pod tym adresem jest kod aplikacji sprawdzony w #57 lub jego nowsza rewizja. Dla backendu Ofert potwierdź obecność [poprawki #4](https://github.com/denem1984/Analizator-cen-ofertowych/pull/4), scalonej jako `a3db5e7`. Obecność commitu w GitHubie opisuje stan kodu. Uruchomioną wersję potwierdza właściciel.
3. Otwórz adres w oknie prywatnym Edge lub Chrome, w zwykłym trybie aplikacji. Zanotuj adres po przekierowaniu, datę oraz wersje frontu i backendu. Po odbiorze zdecyduj oddzielnie o udostępnieniu Ofert dodatkowym osobom zgodnie z [D12](../DECISIONS.md#d12--zasady-prezentowania-ofert-2026-10-26).

## Próba komercyjnych Ofert

1. W **Start** wybierz „Miejscowość lub adres”. Wyszukaj **Olsztyn**, wybierz miasto w województwie warmińsko-mazurskim (TERC `2862011`, SIMC `0964465)), pozostaw ulicę pustą i kliknij „Ustal lokalizację”.
2. W **Ofertach** sprawdź, czy miejscowość to Olsztyn. Ustaw **Nieruchomość komercyjna**, **Powierzchnia z tolerancją**, **100 m²**, **±50%** i **0 km**. Kliknij „Szukaj ofert” raz. Poczekaj, aż strona pokaże wynik lub błąd.
3. Rozwiń „Wyniki według źródła”. Powinno być pięć kart: **Adresowo, Domiporta, Gratka, Morizon, Nieruchomości-online**. Sprawdź na każdej „Po filtrze”, „Duplikaty”, „Przyjęte” i ewentualny komunikat o niedostępności.
4. Porównaj licznik „Przyjęte do analizy” z liczbą ofert nad tabelą oraz sumą „Przyjęte” na kartach. Licznik „Po filtrze powierzchni” pomniejszony o „Usunięte duplikaty” powinien dać ten sam wynik. Zaznacz jedną pozycję, sprawdź „Wybrane oferty” i otwórz pobrany XLSX. W pliku ma być jedna pozycja, z powierzchnią i ceną zgodną z tabelą.
5. Potwierdź co najmniej jedną komercyjną pozycję Adresowo z Olsztyna w zakresie **50–150 m²**, w tabeli lub przed deduplikacją. Liczby ofert zmieniają się między próbami. We wcześniejszym teście poprawki Adresowo miało 15 wyników przed deduplikacją, w tym 14 przyjętych. [Wynik lokalny](m10-commercial-adresowo.md).

| Sytuacja | Jak zapisać wynik |
|---|---|
| Pięć kart, brak ostrzeżeń o dostępności, spójne liczniki i potwierdzona pozycja Adresowo | Zaliczono. Portal z wynikami przed deduplikacją może mieć zero w tabeli, jeżeli wszystkie odrzucono jako duplikaty. |
| Pięć kart, Adresowo zwróciło zero przed deduplikacją i brak ostrzeżenia | Potwierdzono obsługę statusów. Odczyt pozycji Adresowo pozostaje do potwierdzenia. Zrób jedną próbę bez filtra powierzchni i zapisz zmianę filtra. |
| Brak kart, niepełna lista źródeł lub pojawia się Otodom | Zapisz oczekiwany i rzeczywisty zestaw. Podaj stan `sources` oraz znaną rewizję backendu. |
| Karta oznacza niedostępność lub całe wyszukiwanie się nie udaje | Zapisz nazwę źródła albo komunikat błędu, godzinę i status HTTP. Oznacz wynik częściowy, jeśli inne portale zwróciły oferty. |

**Diagnostyka opcjonalna.** Przed kliknięciem „Szukaj ofert” otwórz F12 → Sieć i ustaw filtr `/api/live/combined`. Sprawdź metodę GET i HTTP 200. Gdy interfejs zgłosi błąd, zapisz dokładny komunikat w karcie Konsola, np. o CORS, albo status HTTP i nazwę portalu. Jeżeli Adresowo było przed deduplikacją, a w tabeli go nie ma, w podglądzie JSON sprawdź pozycje w `duplicates` z Adresowo. Do raportu skopiuj wyłącznie nazwy źródeł, liczniki i komunikat błędu bez danych ogłoszeń, pełnej odpowiedzi oraz nagłówków sesji.

## Próba pozostałych połączeń z tego samego adresu

| Krok w tej samej karcie | Oczekiwany wynik |
|---|---|
| **Start** — otwórz, wybierz miasto jak wyżej | Aplikacja otwiera się bez logowania, działa słownik i pojawia się podkład Startu. |
| **RCN** — Olsztyn, „Lokale”, ostatnie 12 miesięcy, bez ulicy i ograniczenia przestrzennego, „Szukaj” | Pojawiają się tabela, statystyki, markery i wykres czasu. Odczyt w przeglądarce działa również z docelowego adresu. |
| **Gminy** — „Oblicz podobieństwo” dla Olsztyna, wybierz jedną gminę i wykonaj porównanie | Ranking, porównanie i lokalny PDF się otwierają. |
| **Raport** — otwórz przed zmianą lokalizacji i pobierz PDF | Wyniki RCN, Ofert i Gmin dla bieżącej lokalizacji. Moduły bez wykonanej analizy są jawnie oznaczone. Eksport działa. |
| **Start → Działki** — ustal adres ratusza, pl. Jana Pawła II 1 w Olsztynie. W Działkach przełącz kontury EGiB, ortofoto i uchwalony POG. Kliknij punkt ratusza. | Widać punkt, podkład i warstwy. Poprzednia próba w punkcie ratusza odczytała strefę 92SU. Zapisz osobno, czy wyświetla się rysunek i czy popup zwraca szczegóły. |
| **Podobne** — zostaw adres ratusza jako nieruchomość analizowaną, dodaj `Olsztyn, Zamkowa 2` jako porównawczą | Dwa punkty i odległość około 364 m w linii prostej. |
| **Eksporty RCN, dodatkowa próba właściciela** — przywróć Olsztyn bez ulicy i wykonaj RCN oraz Oferty ponownie dla tej samej lokalizacji. Pobierz XLSX RCN i Word RCN z dołączoną analizą Ofert. | XLSX zawiera wybrane transakcje. Word zachowuje sekcję RCN i ma osobną analizę Ofert ze stopką. Te opcje wywołują eksport w API RCN. |

Poprzednie próby wykazały, że pokrycie i dostępność warstw mogą różnić się między punktami. [Odbiór map](final-live-maps.md) · [Odbiór eksportów](m10-live-exports.md).

### Powiązanie tras z dotychczasowymi frontami

| Obszar | Źródło i sposób sprawdzenia |
|---|---|
| Komercyjne Oferty | W starym froncie `index.html:84–91` i `server.js:11–16` w rewizji `596451b` prowadzą do GET `/api/live/combined`. Dla opisanej próby ścieżka na [skonfigurowanym hoście Ofert](../app/js/config.js) to `/api/live/combined?location=Olsztyn&teryt=2862011&simc=0964465&area=100&tolerance=50&radius=0&propertyType=Nieruchomo%C5%9B%C4%87%20komercyjna`. Jednostki to m² i km, odpowiedź JSON, operacja bez CRS. Pełny URL i interpretację pięciu stanów potwierdza [test z atrapą](../tests/oferty.test.mjs). |
| RCN, geokodowanie, Działki i mapy | [Porównanie tras RCN i Ofert](final-local-app-acceptance.md#stary-front-a-aplikacja) oraz [adresy, CRS, formaty i testy map](final-live-maps.md#stary-front-vs-nowa-aplikacja). Instrukcja wykorzystuje istniejące wywołania aplikacji. |

### Co odesłać po teście

Podaj adres Centrum, datę, wynik każdego kroku oznaczony jako **OK**, **częściowo** lub **błąd**, trzy globalne liczniki Ofert oraz stan Adresowo. Dołącz rewizje, jeśli masz je pod ręką. Przy błędzie wystarczą krok, status HTTP i krótki komunikat. Jeśli pod docelowym adresem brakuje którejś wersji, podaj adres, gdy będzie dostępny, i wskaż etap, który czeka na uruchomienie.

## RAPORT dla kierownika

1. Status — WYKONANE w zakresie przygotowania. Próba z docelowego adresu oczekuje na wykonanie. Wagi projektu dają nadal **90,3% (93/103 pkt)**.
2. `denem1984/centrum-analiz-nieruchomosci`, `docs/target-origin-acceptance`, baza `514256cbaa77c01501db186d5d3effbf957c7455`. [Końcowy SHA, diff i PR](https://github.com/denem1984/centrum-analiz-nieruchomosci/compare/514256c...docs/target-origin-acceptance).
3. Instrukcja odbioru, test Ofert, plan i stan projektu. [Pliki i liczby linii](https://github.com/denem1984/centrum-analiz-nieruchomosci/compare/514256c...docs/target-origin-acceptance).
4. Scalenie #57 — TAK. Scenariusz z docelowego adresu i komercyjnych Ofert — TAK, kroki i kryteria powyżej. Próba z docelowego adresu — OCZEKUJE. Wdrożenie pozostaje poza zakresem.
5. GitHub: odczyt CI, scalenie #57 i potwierdzenie scalenia #4. `git fetch origin main` i `git switch -c docs/target-origin-acceptance FETCH_HEAD` — PASS. `node --test --test-concurrency=2 --test-reporter=spec scripts/*.test.mjs tests/*.test.mjs` — 213/213, w tym start z atrapą DOM i pełny URL próby komercyjnej. `git diff --cached --check`, skan śledzonych plików i historii — PASS.
6. [FAKT] Scenariusz bazuje na znanych publicznych lokalizacjach. Nowy test korzysta z fikcyjnych ofert. Nie wykonano połączeń z docelowego adresu ani testowych wywołań zewnętrznych w tym etapie.
7. Zakazane obszary — NIE. Wykonano zatwierdzone scalenie Centrum i przygotowano osobny PR z dokumentacją i testem. Bez wdrożenia.
8. Sekretów ani wartości zmiennych środowiskowych nie odczytano ani nie zapisano.
9. Otwarte — dokładny docelowy adres HTTPS oraz potwierdzenie, że pod nim działa właściwy front i wersja backendu Ofert obejmuje #4.
10. Test ręczny właściciela — wyżej, w kolejności od przygotowania przez Oferty do pozostałych połączeń.
11. Zatrzymanie do akceptacji i przekazania adresu lub wyników prób. Następny etap to ocena wyniku odbioru i ewentualnych rozbieżności.

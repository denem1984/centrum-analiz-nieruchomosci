# Zasięg wyników Ofert przy promieniu 0 km

**Stan 10 grudnia 2026 r.** Poprawka w Centrum na bazie `090ed2b`. Gałąź `fix/oferty-zasieg` jest gotowa do lokalnego odbioru.

## Diagnoza

[FAKT] Centrum wysyłało poprawne TERYT, SIMC i `radius=0`. Zła lokalizacja pojawiała się już w odpowiedzi. Dla domów i działek Adresowo zwracało także karty z nazwami innych miejscowości. W parserze ofert komercyjnych funkcja tworząca wiersz podstawia nazwę szukanej miejscowości do pola `locality`, nawet gdy link wskazuje inną miejscowość. Stary frontend i Centrum prezentowały te wiersze jako gotowe do analizy. [Parytet żądań](../docs/parity-oferty.md) · [Parser komercyjny](https://github.com/denem1984/Analizator-cen-ofertowych/blob/bc4a893afbc850581357e237124e96c567b6f2cf/parser-commercial-v01.js#L113).

[FAKT] Centrum filtruje każdy wiersz przed wyliczeniem wyników i zapisaniem ich do raportów. Przy promieniu 0 km weryfikuje nazwę miejscowości i dostępne kody administracyjne. Linki Adresowo, lokalne subdomeny Nieruchomości-online i rozpoznawane ścieżki komercyjne wymagają zgodnego położenia. Brak możliwości potwierdzenia położenia jest osobnym powodem pominięcia. Oferty z dzielnicą zachowują się, gdy link potwierdza miasto. Odpowiedź wskazująca inny SIMC jest odrzucana. Dla źródła deklarującego promień 0 stosujemy tę samą regułę przy szerszym wyszukiwaniu. Dodatni promień deklarowany przez portal nadal zależy od danych tego portalu.

Liczniki weryfikacji lokalizacji są oddzielone od usuwania duplikatów. Tabela, porównanie, eksport i raporty używają tej samej przefiltrowanej listy. Zmiana działa na istniejącej odpowiedzi i zachowuje adres, metodę oraz parametry żądania.

## Rzeczywiste odpowiedzi

Szesnaście GET do istniejącej trasy Ofert. Ruciane-Nida, Pisz, Olsztyn i Łódź, cztery typy, pięć portali, promień 0 km i tryb bez filtra powierzchni. Wszystkie zbiorcze odpowiedzi HTTP 200. Te same odpowiedzi odtworzono lokalnie dla poprawionego frontendu.

| Miejscowość | Mieszkania | Domy | Działki | Komercyjne |
| --- | ---: | ---: | ---: | ---: |
| Ruciane-Nida | 19 → 19 | 44 → 4 | 40 → 3 | 39 → 1 |
| Pisz | 14 → 14 | 44 → 4 | 41 → 5 | 38 → 0 |
| Olsztyn | 633 → 633 | 157 → 157 | 82 → 82 | 114 → 105 |
| Łódź | 2 785 → 2 785 | 246 → 246 | 129 → 129 | 188 → 155 |

- W Rucianem-Nidzie usunięto 40 domów i 36 działek Adresowo z innych miejscowości oraz jedną działkę Nieruchomości-online z Wólki. W 38 ofertach komercyjnych Adresowo etykieta powielała „Ruciane-Nida”, a link go nie potwierdzał. Pozostała jedna oferta Domiporta.
- Adresowo zwróciło niemal te same linki dla Rucianego-Nidy i Pisza. Powtórzyło się 39 z 40 linków domów, 35 z 36 działek i 37 z 38 nieruchomości komercyjnych. Żaden link do mieszkania się nie powtórzył. Wynik potwierdza problem z dopasowaniem tych trzech typów w odpowiedzi backendu.
- Morizon i Gratka zwracały status 404 dla komercyjnych w czterech miastach. Dla domów i mieszkań Gratka przekazała wiersze przed deduplikacją, a końcowa lista w tych próbach nie zawierała osobnych wierszy Gratki. Dla działek Gratka i Morizon zgłosiły zero ofert. Status wyszukiwania nie potwierdza, czy portale mają ogłoszenia.
- Komercyjne Nieruchomości-online zwróciły dane dla Olsztyna. Trzy wiersze prowadziły do subdomen sąsiednich miejscowości. Dla pozostałych trzech miast backend nie zwrócił dostępnych wyników tego kanału. Adresowo zwracało też komercyjne odnośniki zawierające tylko identyfikator. Przy braku wiarygodnego położenia pozostają poza analizą.
- Wynik po weryfikacji może być niższy od faktycznej liczby ogłoszeń. Ta zmiana nie poprawia doboru stron portali na backendzie ani deduplikacji wykonanej przed otrzymaniem odpowiedzi przez Centrum.

## Testy i odtworzenie

- `node --test --test-concurrency=2 --test-reporter=spec scripts/*.test.mjs tests/*.test.mjs`: **277/277**, obejmuje start w atrapach DOM, wszystkie cztery typy i pięć portali, niezgodność SIMC, etykietę skopiowaną z zapytania, anonimowy link, dzielnicę, promień oraz zgodność raportu z listą.
- Edge z oknem: `oferty-browser-smoke.mjs`, `combined-report-smoke.mjs --csp-report-only` oraz `rcn-offers-report-smoke.mjs`: PASS na fiksturach. Obejrzany zrzut dla promienia 0 km pokazuje jedną pozycję spoza miasta, dwa wyniki bez potwierdzenia i liczniki po weryfikacji.
- Trzy próby Edge lokalne i 16 publicznych odczytów wyłącznie przez istniejący klient GET. Zestawienia, liczniki ruchu i zrzuty pozostają w lokalnych dowodach. [NIEZWERYFIKOWANE] Rzeczywisty promień poszczególnych ofert przy dodatnim promieniu. Backend nie podaje współrzędnych dla zbadanych wierszy.

## Sprawdzenie ręczne

W [lokalnym podglądzie](http://127.0.0.1:8147/#/start) wybierz w Starcie Ruciane-Nidę w powiecie piskim. Przejdź do Ofert, ustaw 0 km i sprawdź domy, działki oraz komercyjne. Porównaj liczbę przyjętych wierszy z komunikatem o pominiętych ofertach i kartami portali. Liczba wyników może różnić się od zapisu testu wraz ze zmianami ofert. Wdrożenie pozostaje poza tym etapem.

## Kontynuacja — Pisz i promień 30 km

[FAKT] Przy 157 m² ±20% i 30 km publiczna odpowiedź pokazała 38 wyników Adresowo. Wszystkie pięć źródeł zgłosiło zastosowany promień 0 km. Adres `https://adresowo.pl/nieruchomosci-komercyjne/pisz/` przekierował na listę ogólnopolską. W starszym parserze nazwa wyszukiwania była wpisywana w pole miejscowości ogłoszenia. [Poprawka backendu](https://github.com/denem1984/Analizator-cen-ofertowych/pull/5).

[FAKT] Nowa próba zachowuje TERYT i SIMC, czyta lokalizację z metadanych ogłoszenia lub jego karty i porównuje punkty w WGS 84. Położenie podane wyłącznie jako miejscowość oznacza odległość do jej punktu reprezentacyjnego. Zakres wyszukiwania pozostaje częściowy, ponieważ portale udostępniają różne listy lokalne i regionalne, a odczyt ma limit stron. [Dokumentacja GUGiK UUG](https://services.gugik.gov.pl/uug/opis.html).

| Miejscowość | Powierzchnia | Promień | Przyjęte | Wynik |
| --- | ---: | ---: | ---: | --- |
| Pisz | 157 m² ±20% | 0 km | 3 | Wszystkie w Piszu |
| Pisz | 157 m² ±20% | 30 km | 6 | 3 w Piszu i 3 w okolicy, do 28,32 km |
| Ruciane-Nida | 157 m² ±20% | 30 km | 6 | Miasto i okolica |
| Marki | 157 m² ±20% | 15 km | 10 | Marki, Ząbki i Warszawa wewnątrz badanego zakresu według dostępnych danych |

W próbach komercyjnych odczytano strony wszystkich pięciu portali. W obu końcowych próbach dla Pisza liczby przyjęte w Centrum i backendzie były równe. Ceny z ogłoszeń są zmienne. Powyższe liczby opisują wykonane próby.

| Ruch | Poprzedni kod źródłowy | Nowy wariant i dowód |
| --- | --- | --- |
| Centrum → Oferty | Zachowana ścieżka `GET /api/live/combined` i parametry `location, teryt, simc, area, tolerance, radius, propertyType` | Te same URL-e w Edge i teście klienta, JSON, bez współrzędnych wejściowych |
| Oferty → listy komercyjne | [Stare adresy źródeł, linie 248–300](https://github.com/denem1984/Analizator-cen-ofertowych/blob/a3db5e75b7a9e6f85f17daa27f4cc8e397a61a78/parser-commercial-v01.js#L248-L300) | GET HTML listy miasta, gminy, powiatu lub regionu, zależnie od portalu. Test sprawdza adres lokalny Nieruchomości-online, adres gminny Adresowo oraz odrzucenie przekierowania na listę ogólnopolską. |
| Oferty → geokodowanie | [GUS przez resolver w starszej trasie](https://github.com/denem1984/Analizator-cen-ofertowych/blob/a3db5e75b7a9e6f85f17daa27f4cc8e397a61a78/live-combined-api-v05.js#L8-L14) | `GET https://services.gugik.gov.pl/uug/?request=GetAddress&address=Pisz&srid=4326`, JSON, WGS 84. Test zachowuje SIMC i parametry, publiczny odczyt zwrócił właściwy punkt. |

Testy `node --test` w Centrum **278/278**. Dwa testy Ofert w Edge z oknem na fiksturach zakończyły się PASS. Na zrzutach sprawdzono przyjęcie ogłoszenia z sąsiedniej miejscowości, odrzucenie odległości 42 km, licznik 2 oraz komunikat, gdy źródła nie przeszukały promienia. W backendzie **7/7** testów, łącznie z obiema ścieżkami serwera, pięcioma portalami, podwójną nazwą miejscowości i przekierowaniem Adresowo.

Scenariusz odbioru w [podglądzie z danymi przykładowymi](http://127.0.0.1:8188/?oferty=demo#/oferty). Wpisz Pisz, wybierz nieruchomość komercyjną oraz 157 m² ±20%. Porównaj 0 km z 30 km i rozwiń „Wyniki według źródła”. Najpierw do odbioru jest [#5 backendu](https://github.com/denem1984/Analizator-cen-ofertowych/pull/5), następnie [#100 Centrum](https://github.com/denem1984/centrum-analiz-nieruchomosci/pull/100).

# M10 — Pięć źródeł Ofert na bieżących danych

Właściciel zatwierdził poprawkę planowania Olsztyna. [PR #49 Centrum](https://github.com/denem1984/centrum-analiz-nieruchomosci/pull/49) scalono jako `f4edd9d553a69930bcc33ec3a4a248576c66cf93`. Próba Ofert użyła aktualnego frontu Centrum uruchomionego lokalnie oraz publicznego API Ofert. Kod źródłowy backendu sprawdzono na scalonej rewizji `b974f05b0dd5ccbb5951830c07278af123a9cddd`. Publiczna odpowiedź pokazuje zachowanie usługi dla badanych wejść. SHA uruchomionej usługi nie było mierzone. [PR #3 backendu](https://github.com/denem1984/Analizator-cen-ofertowych/pull/3)

## Wyniki

We wszystkich próbach użyto miejscowości Olsztyn, TERC `2862011`, SIMC `0964465` i promienia 0 km. Każde z pięciu wyszukiwań otrzymało HTTP 200. Liczba wierszy i trzy liczniki podsumowania były zgodne z JSON. W każdej kategorii zaznaczenie wiersza odblokowało XLSX. W zwróconych wierszach z kompletem wartości nie wykryto powierzchni poza filtrem ani różnicy ceny za m² większej niż 1 zł/m² względem ilorazu ceny i powierzchni.

| Typ i filtr | Po filtrze | Duplikaty | W tabeli | Odbiór źródeł |
|---|---:|---:|---:|---|
| Mieszkania, 62 m² ±20% | 498 | 215 | **283** | Pięć statusów HTTP 200. Wszystkie portale dostarczyły oferty przed deduplikacją. |
| Domy, 150 m² ±30% | 146 | 86 | **60** | Pięć statusów HTTP 200. Wszystkie portale dostarczyły oferty przed deduplikacją. |
| Działki, 1000 m² ±30% | 28 | 14 | **14** | Pięć statusów HTTP 200. Wszystkie portale dostarczyły oferty przed deduplikacją. |
| Komercyjne, 100 m² ±50% | 95 | 45 | **50** | W tabeli dwa portale. Z duplikatami w odpowiedzi widać cztery. Brak statusów źródeł w JSON. |

| Portal | Mieszkania po filtrze | Domy po filtrze | Działki po filtrze | Komercyjne przed deduplikacją* |
|---|---:|---:|---:|---:|
| Nieruchomości-online | 182 | 46 | 9 | 26 |
| Morizon | 81 | 38 | 7 | 36 |
| Domiporta | 68 | 14 | 2 | 5 |
| Gratka | 76 | 37 | 7 | 28 |
| Adresowo | 91 | 11 | 3 | 0 |

\* Zliczono 50 ofert końcowych i wszystkie 45 rekordów odrzuconych jako duplikaty. W tabeli zostało 36 ofert Morizon i 14 Nieruchomości-online. Pozostałe 12 z Nieruchomości-online, 5 z Domiporty i 28 z Gratki były w duplikatach. Tryb komercyjny dwukrotnie zwrócił te same sumy 95/45/50. Otodom nie wystąpił na listach portali ani w zliczonych rekordach komercyjnych.

## Ustalenia techniczne

- [FAKT z kodu] Testy scalonego backendu potwierdziły pięć wywołań i zero Otodom dla każdego z czterech typów w obu punktach wejścia. Próby używają atrap portali. [Test backendu](https://github.com/denem1984/Analizator-cen-ofertowych/blob/b974f05b0dd5ccbb5951830c07278af123a9cddd/test-combined-without-otodom.cjs)
- [FAKT z kodu] Tryb komercyjny buduje `sources` na potrzeby liczenia, a końcowy JSON pomija to pole. Centrum nie otrzymuje statusów i dlatego nie wyświetla kart dla tej kategorii. [Zwracany obiekt](https://github.com/denem1984/Analizator-cen-ofertowych/blob/b974f05b0dd5ccbb5951830c07278af123a9cddd/live-combined-api-v05.js#L8)
- [FAKT z kodu i próby na atrapie] Nakładka komercyjna zastępuje wynik Adresowo odpowiedzią parsera mieszkań. Filtr komercyjny odrzuca mieszkania. Lokalna próba w pamięci odtworzyła utratę poprawnego lokalu użytkowego z bazowego parsera Adresowo. [Nakładka](https://github.com/denem1984/Analizator-cen-ofertowych/blob/b974f05b0dd5ccbb5951830c07278af123a9cddd/parser-commercial-v07.js#L67-L83) · [Komercyjna ścieżka Adresowo](https://github.com/denem1984/Analizator-cen-ofertowych/blob/b974f05b0dd5ccbb5951830c07278af123a9cddd/parser-commercial-v01.js#L245) · [Parser mieszkań](https://github.com/denem1984/Analizator-cen-ofertowych/blob/b974f05b0dd5ccbb5951830c07278af123a9cddd/parser-adresowo-v05.js#L23-L27)
- [FAKT z próby] W domach i działkach per-portalowe pole „Przyjęte” odpowiadało wynikowi przed deduplikacją między portalami. Suma tych kart wynosiła 146 i 28, a w tabelach końcowych było 60 i 14 pozycji. Globalne liczniki były spójne.

## Stary front vs Centrum

| Operacja | Stary front | Centrum i dowód |
|---|---|---|
| Wyszukiwanie Ofert | `index.html:84–91`, `server.js:11–16` w rewizji `596451b`. GET `/api/live/combined`. Parametry `location, teryt, simc, area, tolerance, radius, propertyType`. Powierzchnia w m², promień w km, odpowiedź JSON. | Ta sama publiczna trasa i parametry. Wspólną lokalizację przekazano ze Startu. W Edge dopuszczono tylko zapytanie o dokładnie wybranych parametrach. `tests/oferty.test.mjs` sprawdza pełne URL-e i kodowanie. |

[Macierz Ofert i pełne adresy](../docs/parity-oferty.md)

## Podgląd i odtworzenie

Otwórz [lokalny podgląd](http://127.0.0.1:8092/#/start), wybierz miasto Olsztyn w Starcie i przejdź do Ofert. Ustaw typ, powierzchnię i tolerancję z tabeli. Po wyszukaniu rozwiń „Wyniki według źródła”. W komercyjnych sprawdź kolumnę „Źródło” w tabeli. Liczebność ofert może się zmieniać.

```powershell
node scripts/m10-owner-data.mjs --headed --browser 'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe' --five-offer-sources
```

Tryb wykonuje po jednym GET na typ. Opcjonalnie ogranicz go przez `--pozostale-typy` albo `--komercyjne`. W tym zadaniu wykonano trzy starty Edge i pięć GET-ów, w tym odrębną powtórkę komercyjnych. Ruch do pozostałych usług z testowanej strony zablokowano. Zrzuty oraz zbiorcze wyniki są w ignorowanym `.local-results/m10-five-offer-sources/`.

## RAPORT dla kierownika

1. Status — CZĘŚCIOWO. Próby wszystkich typów wykonano. Pięć portali potwierdzono dla trzech typów, cztery dla komercyjnych przed deduplikacją.
2. Repozytorium `denem1984/centrum-analiz-nieruchomosci`, gałąź `docs/m10-five-offer-sources`, od `f4edd9d553a69930bcc33ec3a4a248576c66cf93` do SHA gałęzi w [porównaniu i linku do PR](https://github.com/denem1984/centrum-analiz-nieruchomosci/compare/main...docs/m10-five-offer-sources).
3. Zmieniono skrypt odbioru i dokumentację. [Pliki oraz liczba linii](https://github.com/denem1984/centrum-analiz-nieruchomosci/compare/f4edd9d...docs/m10-five-offer-sources)
4. Kryteria — scalenie #49 TAK, publiczne GET 5/5, wyniki i wybór ofert we wszystkich typach TAK, pięć potwierdzonych źródeł dla komercyjnych NIE, lokalny podgląd TAK.
5. Polecenia — `node --test --test-reporter=spec scripts/*.test.mjs tests/*.test.mjs` 208/208 z testem startowym Ofert na atrapie DOM. `node --test --test-reporter=spec .local/oferty-five-source/test-combined-without-otodom.cjs` 2/2 (osiem wariantów). Izolowana próba parsera komercyjnego z atrapami potwierdziła utratę wpisu Adresowo. `node --check scripts/m10-owner-data.mjs` i `git diff --check` zaliczone. Lokalna strona i moduł Oferty HTTP 200.
6. Odstępstwa i założenia — [FAKT] Edge z oknem, jedna miejscowość i promień 0 km. Podgląd łączy się z bieżącym publicznym backendem. Sprawdzenie dotyczy zwróconych ogłoszeń, bez weryfikowania ich aktualności na stronach portali.
7. Dotknięto zakazanych obszarów? NIE. Bez wdrożenia, zmian repozytorium źródłowego i operacji administracyjnych.
8. Sekrety — żadnych nie odczytano ani nie zapisano.
9. Otwarte kwestie — Adresowo i statusy portali dla trybu komercyjnego oraz znaczenie liczników per portal po deduplikacji domów i działek.
10. Test ręczny właściciela — kroki w sekcji „Podgląd i odtworzenie”.
11. Po akceptacji do rozstrzygnięcia poprawka backendu dla komercyjnych i odbiór z docelowego adresu. Szacunek ukończenia **88,4% (82,25/93 pkt)**.

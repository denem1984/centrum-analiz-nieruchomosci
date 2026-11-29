# Raport Word RCN z analizą Ofert

[Podgląd przykładowy](http://localhost:8088/?start=demo#/start) · [Podgląd z danymi rzeczywistymi](http://localhost:8088/#/start).

## Sprawdzenie lokalne

1. W Start wyszukaj **Olsztyn** i wybierz miasto **SIMC 0964465**. Kliknij **Ustal lokalizację**.
2. W RCN otwórz **Lokale**, kliknij **Szukaj**, a następnie **Raport Word**. W podglądzie otrzymasz przykładowy raport z 12 transakcjami i bez części ofertowej.
3. Przejdź do Ofert, pozostaw typ **Mieszkanie** i kliknij **Szukaj ofert**. W podglądzie pokaże się pięć ofert.
4. Wróć do RCN, ponownie kliknij **Szukaj**, zaznacz **Dołącz analizę ofert do raportu Word** i pobierz raport. W Wordzie zobaczysz oddzielną stronę **Analiza cen ofertowych** z liczebnością, medianą, średnią, promieniem i filtrem powierzchni.
5. W Ofertach zmień typ na **Dom** i wyszukaj. Wróć do RCN, ponownie wyszukaj **Lokale**, sprawdź komunikat o potrzebnym typie oraz możliwość pobrania zwykłego raportu.

## Zakres i podstawa porównania

RCN pobiera dokument bazowy dotychczasowym eksportem. Jeśli użytkownik zaznaczy opcję Ofert, przeglądarka dopisuje osobną sekcję Word po treści RCN i przed końcowymi właściwościami sekcji. Wykorzystuje już używaną lokalną bibliotekę SheetJS i dotychczasowy mechanizm pobrania pliku. Zestaw zawiera statystyki ostatniego wyniku po usunięciu duplikatów, bez kopiowania adresów i linków ogłoszeń. Liczebność cen może być mniejsza od liczby ofert. Dane pozostają w pamięci otwartej karty i znikają po odświeżeniu.

Aplikacja sprawdza SIMC i TERC wyniku Ofert zgodnie z wyborem w Start, nazwę miejscowości i TERYT6 zastosowane w RCN, zgodność typu nieruchomości i trybu danych. Powiązanie obejmuje lokale mieszkalne z mieszkaniami, grunty niezabudowane z działkami oraz grunty o wyłącznie mieszkalnej lub mieszkalnej i gospodarczej zabudowie z domami. Dla działek i domów raport oznacza ograniczenie portali filtrujących po nazwie miejscowości. Przy różnym zasięgu zachowuje zakres RCN i filtry Ofert widoczne w osobnych częściach. Wynik pusty, z innej miejscowości lub innego typu blokuje wyłącznie dołączenie Ofert.

## Stary front i nowa aplikacja

| Cel | Stary front i rewizja | Nowa aplikacja |
|---|---|---|
| Podstawowy Word RCN | RCN `85cb2f91348e10fc1fa3491c5e4e0c07b4a952bb`, `static/app.js:2555–2559`. POST `/api/export_current.docx`, JSON `{records, params}`, odpowiedź DOCX. Rekordy zachowują współrzędne z wyszukiwania w EPSG:4326. | Identyczna metoda i ścieżka oraz te same pola ciała żądania. Eksport z opcją dopisania Ofert przesyła tylko dotychczasowe dane RCN. Przykładowy Word powstaje lokalnie. |
| Wyniki Ofert | Oferty `596451bae3af76790c0b96b0c5927191ced7add8`, `index.html:84–91` i `server.js:12–16`. GET `/api/live/combined` z `location, teryt, simc, area, tolerance, radius, propertyType`. JSON, promień w km i powierzchnia w m². | Używana jest ostatnia analiza zakończona w zakładce Oferty. Eksport Word wykorzystuje wyłącznie zapisane statystyki i filtry. |

Pełne adresy istniejących żądań opisują testy klienta i macierze. M9 nie dodaje tras zewnętrznych. [Parytet RCN](../docs/parity-rcn.md) · [Parytet Ofert](../docs/parity-oferty.md)

## RAPORT dla kierownika

1. **Status — WYKONANE.** Opcjonalna analiza Ofert w Wordzie RCN jest gotowa do odbioru.
2. `centrum-analiz-nieruchomosci`, gałąź `feat/m9-rcn-oferty-report`, baza etapu `457407a` z PR #35. Implementacja `0029a21`. [PR #36](https://github.com/denem1984/centrum-analiz-nieruchomosci/pull/36)
3. Implementacja i dokumentacja etapu objęły 15 plików, `+579/−38` linii. Zmiany obejmują dane z wyszukiwania Ofert, opcję raportu w RCN, dopisanie sekcji Word, testy i opis odbioru.
4. Spełniono kryteria: zwykły i rozszerzony Word, blokada rozbieżności typu, weryfikacja różnego SIMC i TERC oraz braku wyników, statystyki według odrębnych prób i zachowanie stylów pliku bazowego. Dowody w testach Node i Edge.
5. `node --test` — 197/197. Dwa przebiegi `scripts/rcn-offers-report-smoke.mjs --headed --browser …` — PASS i zero wysłanych żądań zewnętrznych. Zmienione zasoby podglądu — HTTP 200. Obejrzano zrzuty interfejsu w Edge i wszystkie trzy strony obu plików po renderze.
6. [FAKT] W pakiecie Windows brakuje LibreOffice potrzebnego skryptowi `render_docx.py`. Układ potwierdzono przez otwarcie i eksport w Microsoft Word oraz rasteryzację PDF przez PDFium. W trybie danych rzeczywistych zestawienie dołącza się lokalnie do dokumentu z istniejącej trasy eksportu.
7. Zakazane obszary — NIE. Otwarte PR #35 i PR M9 pozostają do odbioru.
8. Wartości sekretów ani zmiennych środowiskowych nie odczytywano i nie zapisywano.
9. Odbiór z rzeczywistymi danymi przez właściciela jest otwarty. D10 nadal dotyczy zakresu pełnego raportu zbiorczego. D12 dotyczy zasad szerszego udostępniania.
10. Scenariusz ręczny znajduje się na górze dokumentu. Polecenie smoke podano niżej.
11. Odbiór Startu i Worda RCN. Pozostał raport zbiorczy, raporty Gemini, regresja końcowa i podkład z aktualniejszymi zdjęciami. Szacunkowo wykonano 76/102 punkty prac, około 75%.

```powershell
node scripts/rcn-offers-report-smoke.mjs --headed --browser "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"
```

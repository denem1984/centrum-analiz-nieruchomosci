# Rysunek MPZP w PDF Analizy działki

1. **Stan — gotowe do lokalnego odbioru.** Podgląd działa pod [adresem 127.0.0.1:8141](http://127.0.0.1:8141/#/dzialki).
2. **Rewizja** — Centrum, gałąź `fix/mpzp-widok-pdf`, baza `892ef9f`. Końcowa rewizja jest w metadanych PR.
3. **Zmiana** — dobór przezroczystości gotowych kafelków w zapisie obrazu, sprawdzenie regresyjne w Edge i dokumentacja.
4. **[FAKT] Przyczyna.** W próbie na Renderze kafelek miejskiego WMS Krakowa był oznaczony jako wczytany i zawierał rysunek. Edge w karcie w tle przez kolejne 1,4 s utrzymywał przejściową przezroczystość kafelka równą 0. Dotychczasowy zapis pomijał rysunek i jego legendę. Ustawienie pełnej widoczności gotowego kafelka wyłącznie w teście przywróciło oba elementy. W lokalnym teście regresyjnym odtworzono ten stan na fikcyjnym obrazie.
5. **[FAKT] Wynik.** Przy zapisie gotowe kafelki MPZP na canvasie używają ustawionej przezroczystości całej warstwy. W Edge z lokalnej Analizy działki pobrano dwa PDF-y po wymuszeniu na gotowych kafelkach przejściowej przezroczystości 0. Na obu stronach widać rzeczywiste rysunki gminne, popup i legendę „Orientacyjne oznaczenia MPZP”. Marki zachowały ostrzeżenie o niepełnej warstwie. W obu próbach niedostępność krajowego źródła zasymulowano w przeglądarce do sprawdzenia ścieżki gminnej. Adresy i parametry WMS po poprawce są takie same.
6. **[FAKT] Starsze Narzędzia HTML.** Na publicznym Renderze z działającym nagłówkiem Report-Only przykładowy lokalny plik HTML otworzył się w osobnym oknie, a osadzony skrypt odpowiedział z izolowanej ramki bez dostępu do okna otwierającego. Rejestry nie wykazały naruszeń CSP. Próba używała fikcyjnego pliku.
7. **Kontrole** — 243/243 w 3,47 s, start aplikacji z atrapą DOM. 19/19 w Edge z `--report-pdf` na danych fikcyjnych. Oddzielny przebieg na rzeczywistych gminnych WMS wygenerował oba PDF-y. Obejrzano strony z `pdftoppm` i potwierdzono obecność legendy. Zmienione zasoby lokalne zwróciły HTTP 200. `git diff --check` i skany sekretów plików i historii przeszły.
8. **Zakres operacji** — zmiany w Centrum. Odczyty GET ograniczano w Edge i zapisywano w lokalnych licznikach. Wdrożenie i nagłówki produkcyjne pozostawiono bez zmian.
9. **Dane** — publiczne punkty i fikstury. PDF-y, zrzuty i wyniki pomiarów przechowywane lokalnie.
10. **Odbiór ręczny** — w Analizie działki włącz MPZP, otwórz popup i po ustawieniu mapy wybierz „Dodaj widok mapy do raportu”. W pobranym PDF sprawdź rysunek, popup i legendę. Pokrycie i ewentualne braki zależą od odpowiedzi dostawcy.
11. **Następny krok** — zatwierdzenie lokalnego odbioru.

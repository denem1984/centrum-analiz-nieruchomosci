# Odbiór lokalny na rzeczywistych danych

**29 listopada 2026** · [Podgląd standardowy](http://127.0.0.1:8092/#/start)

Po zatwierdzeniu regresji PR #42 scalono jako `08ee76b9f6deb8f619c5740204e546aa814c5519`. Odbiór używa tej rewizji aplikacji. Scenariusze wykonano w Edge z lokalnego originu. Przeglądarka wysłała wyłącznie dopuszczone GET do publicznych źródeł. Serwisy Render, Supabase i R2 pozostały odizolowane, a usługi planistyczne w próbie PDF Działek były poza listą dopuszczonych adresów.

## Wyniki

| Obszar | Dane i wynik |
|---|---|
| Start i Działki | **Potwierdzone.** Obrys miejskiej gminy Olsztyn z PRG oraz rzeczywisty punkt adresowy z UUG. Obrys działki z ULDK przekazano ze Startu do Działek. KIEG zwrócił powierzchnię, grupę rejestrową i klasoużytek próbki z powiatu piskiego. Wygenerowano PDF działki. Raport oznacza informacje planistyczne jako niepełne w tym przebiegu. |
| Podkłady | **Potwierdzone.** Rzeczywista ortofotomapa GUGiK HD w Olsztynie. Metadane środka potwierdziły arkusz HD z 14.08.2025 i piksel 5 cm. Odczytano też metadane podkładu standardowego i Esri. Pozostałe przełączenia w tym skrypcie korzystają z atrap. |
| Podobne | **Potwierdzona lokalizacja adresowa i obliczenie odległości.** Punkt ze Startu i punkt orientacyjny ulicy z UUG dały 1,8 km. Wartości porównawcze oraz ścieżka przez dotychczasowe proxy działek pozostają do odbioru na własnych danych. |
| Gminy | **Potwierdzone.** Olsztyn ze Startu, 2478 porównywanych gmin z lokalnego pliku BDL za 2025 r. PDF pokazuje parę Olsztyn–Nowy Sącz i wynik 93,8% dla profilu działek budowlanych. |
| RCN | **Potwierdzone obliczenia na próbce publicznej.** 24 rekordy lokali z WFS z obszaru testowego w Olsztynie przepuszczono lokalnie przez interfejs RCN. Widok pokazał 24 stawki. Niezależne obliczenie z tego samego zapytania zgodziło się z ekranem dla minimum, maksimum i średniej. Próba pomijała odrzucanie skrajnych i obejmowała wszystkie funkcje lokali. Bieżące dane właściciela z R2 i pełny eksport Word z jego API pozostają do odrębnego odbioru. |
| Oferty | **Do odbioru.** Aktualne odpowiedzi portali i eksport na danych z istniejącego backendu poza dozwoloną listą tej próby. Ścieżka, XLSX i opcjonalny rozdział Worda przeszły regresję na atrapach. |

Pierwszy adres z numerem 1 zwrócił pusty wynik UUG. Aplikacja zachowała wskazane kody i podała komunikat o braku punktu. Po sprawdzeniu kolejnego adresu próba potwierdziła poprawny punkt. W publicznym WFS pierwsze porcje nie zawierały dat potrzebnych do filtrowania. Zapytanie z jednym filtrem FES dla obszaru, daty i dodatniej ceny lokalu dało 24 przydatne obserwacje. Pierwotna asercja sprawdzała medianę w panelu Lokale, w którym aplikacja pokazuje minimum, maksimum i średnią. Zapis ekranu i niezależne obliczenie potwierdziły zgodność tych trzech wartości. Scenariusz kieruje przyszłą asercję do właściwych kart. Po wykorzystaniu czterech uruchomień Edge nie powtarzano pełnej próby.

## Porównanie zakresu i tras

| Źródło | Oddzielenie od starego frontu i dowód |
|---|---|
| PRG, ULDK, KIEG | Wywołania bezpośrednie z aktualnych formularzy z budżetem, dokładne adresy PRG i ULDK oraz ograniczony KIEG GetFeatureInfo z oknem 200 m. Definicje tras i porównanie udokumentowano w [parytecie Działek](../docs/parity-dzialki.md) oraz [odbiorze Startu](m3c-start.md). |
| UUG | GET `/uug/?request=GetAddress&address=…`, JSON i przeliczenie współrzędnych EPSG:2180. Obie funkcje z aplikacji przeszły na rzeczywistych odpowiedziach. [Parytet Podobnych](../docs/parity-podobne.md) |
| Ortofotomapa | GUGiK HD GetMap EPSG:3857, skorowidz i Esri Identify w istniejącym scenariuszu. 19 publicznych GET i render obrazu w Edge. [Adresy, parametry i odniesienie do starych frontów](m4b4-ortofotomapa.md) |
| RCN | Publiczny GET `/wss/service/rcn` WFS 2.0.0, `ms:lokale`, EPSG:2180, filtr FES i limit 24. Próbka przeszła przez przechwyconą trasę `/api/search`. Ten scenariusz mierzy przetwarzanie i wyświetlenie próbki. Parytet kontraktu starego frontu jest w [macierzy RCN](../docs/parity-rcn.md). [Źródło WFS](https://www.geoportal.gov.pl/pl/dane/rejestr-cen-nieruchomosci-rcn/) |

## Próba ręczna

W [podglądzie standardowym](http://127.0.0.1:8092/#/start) wybierz rzeczywistą lokalizację. Sprawdź obrys albo punkt ze Startu, następnie Działki i geokodowanie w Podobnych. W RCN i Ofertach użyj tej samej miejscowości, pobierz Word i XLSX oraz porównaj uzyskane rekordy i zakresy z danymi właściciela. Raport zbiorczy pokazuje stany dostępnych analiz. [Macierz odbioru](../IMPLEMENTATION_PLAN.md#macierz-testów-regresyjnych)

Serwer można wznowić poleceniem `node scripts/serve.mjs --port 8092`. Dwa gotowe scenariusze to `scripts/imagery-browser-smoke.mjs --live --task m10-live-acceptance` oraz `scripts/m10-live-acceptance.mjs --parcel <identyfikator>`, oba uruchamiane z `--headed --browser`. Bieżący licznik wykorzystał cztery starty Edge. Szczegóły i próbki pozostały w ignorowanym `.local-results/`.

## RAPORT dla kierownika

1. **Status — CZĘŚCIOWO.** Próba publicznych danych zakończona. Odbiór właściwych backendów RCN i Ofert pozostaje otwarty.
2. `denem1984/centrum-analiz-nieruchomosci`, `docs/m10-live-acceptance`, baza `08ee76b`. [Porównanie](https://github.com/denem1984/centrum-analiz-nieruchomosci/compare/main...docs/m10-live-acceptance)
3. Zmieniono scenariusz ortofotomapy, dodano scenariusz odbioru i uaktualniono dokumentację. Dokładna statystyka w PR.
4. Kryteria są w tabeli. Potwierdzono rzeczywiste publiczne źródła i dwa pobrane PDF. Świadectwo RCN ma zakres próbki WFS i porównania z ekranem.
5. `node --test` — 204/204. `node --check scripts/m10-live-acceptance.mjs` — PASS. Wykonano jeden przebieg `imagery-browser-smoke`, trzy przebiegi lokalnego odbioru, punktowe GET diagnostyczne i niezależne wyliczenie statystyk. Łącznie 62 publiczne GET zapisane w budżecie. Weryfikacja wizualna zrzutów, odczyt PDF i render PDFium przeszły. Podgląd standardowy i plik BDL zwracają HTTP 200.
6. [FAKT] Aplikacja pozostała w rewizji scalonej po regresji. Pusty wynik pierwszego adresu, braki dat i korektę asercji RCN udokumentowano w wynikach.
7. Zakazane obszary — NIE. Scalono zatwierdzony PR #42.
8. Nie odczytywano ani nie zapisywano wartości sekretów lub konfiguracji.
9. Do odbioru pozostają rzeczywiste dane RCN i Oferty z usług właściciela, warstwy planowania w wybranym miejscu oraz połączenia z docelowego adresu.
10. Test ręczny właściciela podano powyżej.
11. Zatrzymanie po próbie lokalnej. Postęp **80,75/93, około 87%**.

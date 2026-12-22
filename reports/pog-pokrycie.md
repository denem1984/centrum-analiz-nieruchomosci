# Pokrycie planów ogólnych gmin (POG): pomiar, źródła i daty wejścia w życie

## Pomiar

Próba objęła 66 miast na prawach powiatu i 70 wylosowanych gmin, po jednym punkcie w każdej (22.12.2026). Przed zmianą pytano tylko Rejestr Urbanistyczny.

| Wynik w punkcie | Miasta przed | Miasta po | Gminy przed | Gminy po |
| --- | --- | --- | --- | --- |
| Plan uchwalony i ogłoszony jako obowiązujący | 33/66 | 41/66 | 19/70 | 22/70 |
| Strefa planu uchwalonego | 32/66 | 33/66 | 18/70 | 19/70 |
| Data wejścia w życie planu uchwalonego | nie mierzono | 40/66 | nie mierzono | 20/70 |
| Brak jakiejkolwiek informacji | 17/66 | 8/66 | 42/70 | 24/70 |

Cztery miasta mają ponadto uchwałę, która jeszcze nie obowiązuje albo której status źródło podaje jako „w trakcie przyjmowania”. „Brak informacji” nie oznacza braku planu. Próba jest mała i nie dowodzi kompletności w całej Polsce. Jeden punkt w Gdyni wypadł na morzu, dlatego zaniża wynik strefy; na lądzie strefa jest dostępna.

## Przyczyny braków

1. Nie każda uchwalona gmina jest w Rejestrze Urbanistycznym, na przykład Kalisz, Bytom i Sopot.
2. Część uchwał wchodzi w życie dopiero w 2027 r., na przykład w Sosnowcu (1 stycznia) i Koninie (1 lutego).
3. Projektów w opracowaniu wiele gmin nie udostępnia w usługach krajowych.

## Rozwiązanie

| Źródło | Co daje | Żądanie |
| --- | --- | --- |
| Rejestr Urbanistyczny | status, strefa, obszar uzupełnienia zabudowy | GET WMS 1.3.0 `GetFeatureInfo`, EPSG:4326, JSON; dopisano warstwę obszaru uzupełnienia |
| `pog.igeomap.pl` (520 gmin ze spisu EZiUDP) | strefa, obszar uzupełnienia, uchwała, daty | GET WMS 1.1.1 `GetFeatureInfo`, EPSG:2180, HTML; rysunek jak w e-mapie |
| Wrocław i Gdynia | strefa i rysunek z usługi miasta | GET WMS 1.3.0, EPSG:4326, XML i PNG |
| Wykaz uchwał `app/data/pog/uchwaly-WW.json` | numer, daty, odnośnik, rozstrzygnięcie o nieważności | GET do plików aplikacji |
| GUGiK, projekty | strefa projektu, gdy Rejestr jej nie ma | dotychczasowy WMS |

Stary front nie miał odpowiednika tych żądań poza Rejestrem i GUGiK.

W mapie i jedynym raporcie PDF rozdzielono: „UCHWALONY”, „UCHWALONY – jeszcze nie obowiązuje”, „UCHWALONY LUB W TRAKCIE PRZYJMOWANIA”, „PROJEKT – nie obowiązuje” i „UCHWAŁA Z ROZSTRZYGNIĘCIEM O NIEWAŻNOŚCI”. Stwierdzenie nieważności części planu daje ostrzeżenie i nie ukrywa planu. O tym, czy plan już obowiązuje, decyduje data wejścia w życie, a nie sam status źródła.

## Wykaz uchwał

Stan na 22.12.2026: @N@ gmin z uchwałą, w tym @F@ z datą przyszłą; @B@ bez daty.

1. Publiczne API dzienników wojewódzkich podaje akty ze słowem kluczowym „plany ogólne”. Bierzemy uchwały o planie ogólnym, bez zmian, sprostowań i planów miejscowych.
2. Kod gminy pochodzi z identyfikatora planu w załączonym GML, a gdy go nie ma, z tytułu uchwały. Trzy błędne lub brakujące kody poprawiono ręcznie.
3. Data wejścia w życie pochodzi z zapisu uchwały. „Po upływie 14 dni od ogłoszenia” oznacza piętnasty dzień po ogłoszeniu. Pozostałe daty podaje Rejestr Urbanistyczny.
4. Rozstrzygnięcia o nieważności dopasowano po numerze uchwały i województwie.

Wykaz trzeba odświeżać. Po dacie `stan` nowe uchwały widać tylko wtedy, gdy podaje je Rejestr lub usługa gminy.

## Ograniczenia

- Dzienniki mazowiecki, opolski i warmińsko-mazurski nie udostępniły listy (błąd lub odmowa). Odmów nie omijano; uchwały z tych województw pochodzą z Rejestru, więc wykaz jest tam niepełny.
- Dzienniki łódzki i lubuski ograniczyły liczbę zapytań. Pobieranie zatrzymano, a resztę odczytano później po jednym pliku na 25 sekund.
- Gdy znana jest tylko uchwała (np. Kalisz, Bytom), aplikacja podaje daty i odnośnik oraz pisze, że strefa nie jest dostępna w sprawdzonych źródłach.
- Daty z Rejestru bywają o jeden dzień wcześniejsze niż wynika z uchwały. Pierwszeństwo ma data z wykazu; Rejestr jest pytany o akt tylko wtedy, gdy wykaz go nie zawiera.
- Nie podłączono serwerów bez zgody na odczyt w przeglądarce (voxly, inspire-hub) ani gison, który podaje sam akt bez strefy.
- Dopasowanie nieważności jest automatyczne. Zakres rozstrzygnięcia i późniejsze wyroki trzeba sprawdzić w dokumencie.

## Odbiór

W lokalnym podglądzie na rzeczywistych usługach sprawdzono rysunek i opis strefy we Wrocławiu oraz jeden PDF z pięcioma działkami: Wrocław (usługa miasta), Kalisz (sama uchwała), Lublin (wejście w życie 1.01.2027 i nieważność części), Olsztyn (strefa z obszarem uzupełnienia zabudowy) i Wysoka (iGeoMap).

Sprawdzono też plany miejscowe w trzech gminach obsługiwanych przez iGeoMap, pominiętych w [pomiarze MPZP](mpzp-pokrycie.md). Wszystkie odpowiedziały, bez błędu limitu.

Próba ręczna: wybierz działkę we Wrocławiu, włącz „Plan ogólny gminy – obowiązujący”, kliknij mapę i pobierz PDF. Opis powinien zawierać strefę i datę 2026-09-19.

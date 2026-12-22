# Pokrycie planów ogólnych gmin (POG): pomiar, źródła i daty wejścia w życie

## Pomiar

Próba objęła 66 miast na prawach powiatu i 70 wylosowanych gmin, po jednym punkcie w każdej (22.12.2026). Przed zmianą pytano tylko Rejestr Urbanistyczny.

| Wynik w punkcie | Miasta przed | Miasta po | Gminy przed | Gminy po |
| --- | --- | --- | --- | --- |
| Plan uchwalony i ogłoszony jako obowiązujący | 33/66 | 41/66 | 19/70 | 22/70 |
| Strefa planu uchwalonego | 32/66 | 33/66 | 18/70 | 19/70 |
| Data wejścia w życie planu uchwalonego | nie mierzono | 40/66 | nie mierzono | 21/70 |
| Brak jakiejkolwiek informacji | 17/66 | 8/66 | 42/70 | 24/70 |

Cztery miasta mają ponadto uchwałę, która jeszcze nie obowiązuje albo której status źródło podaje jako „w trakcie przyjmowania”. „Brak informacji” nie oznacza braku planu. Próba jest mała i nie dowodzi kompletności w całej Polsce. Punkty w Gdyni i Sopocie wypadły na morzu, dlatego zaniżają wynik strefy; na lądzie strefa jest dostępna. Tabela nie obejmuje stref dodanych później z Dziennika Urzędowego.

## Przyczyny braków

1. Nie każda uchwalona gmina jest w Rejestrze Urbanistycznym, na przykład Kalisz i Bytom.
2. Część uchwał wchodzi w życie dopiero w 2027 r., na przykład w Sosnowcu (1 stycznia) i Koninie (1 lutego).
3. Projektów w opracowaniu wiele gmin nie udostępnia w usługach krajowych.

## Rozwiązanie

| Źródło | Co daje | Żądanie |
| --- | --- | --- |
| Rejestr Urbanistyczny | status, strefa, obszar uzupełnienia zabudowy | GET WMS 1.3.0 `GetFeatureInfo`, EPSG:4326, JSON; dopisano warstwę obszaru uzupełnienia |
| `pog.igeomap.pl` (520 gmin ze spisu EZiUDP) | strefa, obszar uzupełnienia, uchwała, daty | GET WMS 1.1.1 `GetFeatureInfo`, EPSG:2180, HTML; rysunek jak w e-mapie |
| Wrocław i Gdynia | strefa i rysunek z usługi miasta | GET WMS 1.3.0, EPSG:4326, XML i PNG |
| Kalisz, Bytom, Sopot, Konin | strefa, rysunek i obszar uzupełnienia z GML ogłoszonego z uchwałą | GET `/data/pog/<kod>.geojson.gz` z plików aplikacji |
| Wykaz uchwał `app/data/pog/uchwaly-WW.json` | numer, daty, odnośnik, rozstrzygnięcie o nieważności | GET do plików aplikacji |
| GUGiK, projekty | strefa projektu, gdy Rejestr jej nie ma | dotychczasowy WMS |

Stary front nie miał odpowiednika tych żądań poza Rejestrem i GUGiK.

W mapie i jedynym raporcie PDF rozdzielono: „UCHWALONY”, „UCHWALONY – jeszcze nie obowiązuje”, „UCHWALONY LUB W TRAKCIE PRZYJMOWANIA”, „PROJEKT – nie obowiązuje” i „UCHWAŁA Z ROZSTRZYGNIĘCIEM O NIEWAŻNOŚCI”. Stwierdzenie nieważności części planu daje ostrzeżenie i nie ukrywa planu. O tym, czy plan już obowiązuje, decyduje data wejścia w życie, a nie sam status źródła.

## Wykaz uchwał

Stan na 22.12.2026: 1167 gmin z uchwałą, w tym 41 z datą przyszłą; 3 bez daty.

1. Publiczne API dzienników wojewódzkich podaje akty ze słowem kluczowym „plany ogólne”. Bierzemy uchwały o planie ogólnym, bez zmian, sprostowań i planów miejscowych.
2. Kod gminy pochodzi z identyfikatora planu w załączonym GML, a gdy go nie ma, z tytułu uchwały. Trzy błędne lub brakujące kody poprawiono ręcznie.
3. Data wejścia w życie pochodzi z zapisu uchwały. „Po upływie 14 dni od ogłoszenia” oznacza piętnasty dzień po ogłoszeniu. Pozostałe daty podaje Rejestr Urbanistyczny.
4. Rozstrzygnięcia o nieważności dopasowano po numerze uchwały i województwie.

Wykaz trzeba odświeżać. Po dacie `stan` nowe uchwały widać tylko wtedy, gdy podaje je Rejestr lub usługa gminy.

## Ograniczenia

- Dzienniki mazowiecki, opolski i warmińsko-mazurski nie udostępniły listy (błąd lub odmowa). Odmów nie omijano; uchwały z tych województw pochodzą z Rejestru, więc wykaz jest tam niepełny.
- Dzienniki łódzki i lubuski ograniczyły liczbę zapytań. Pobieranie zatrzymano, a resztę odczytano później po jednym pliku na 25 sekund.
- Gdy znana jest tylko uchwała (np. Lublin, Sosnowiec), aplikacja podaje daty i odnośnik oraz pisze, że strefa nie jest dostępna w sprawdzonych źródłach.
- Daty z Rejestru bywają o jeden dzień wcześniejsze niż wynika z uchwały. Pierwszeństwo ma data z wykazu; Rejestr jest pytany o akt tylko wtedy, gdy wykaz go nie zawiera.
- Nie podłączono serwerów bez zgody na odczyt w przeglądarce (voxly, inspire-hub) ani gison, który podaje sam akt bez strefy.
- Dopasowanie nieważności jest automatyczne. Zakres rozstrzygnięcia i późniejsze wyroki trzeba sprawdzić w dokumencie.

## Strefy z Dziennika Urzędowego

| Miasto | Strefy | Obszary uzupełnienia | Powierzchnia stref / miasta | SHA-256 pliku GML |
| --- | --- | --- | --- | --- |
| [Kalisz](https://edziennik.poznan.uw.gov.pl/legalact/2026/3790) | 1093 | 240 | 69,20 / 69,4 km² | `f656fb51f75b3cd7576aac6941e434560ff3ef35a9eac607d147700cb594a08c` |
| [Bytom](https://dzienniki.slask.eu/legalact/2026/4833) | 898 | 94 | 69,24 / 69,4 km² | `b937854d5286e5296899e9351dc24e1db02b0067f32c46016c7eb8d52d5df1ab` |
| [Sopot](https://edziennik.gdansk.uw.gov.pl/legalact/2026/3219) | 765 | 18 | 17,30 / 17,3 km² | `020f83b1ca48c1a2658abb152f45a7ec5ebb3647fbe5fc23ef91707aad020387` |
| [Konin](https://edziennik.poznan.uw.gov.pl/legalact/2026/6136) | 780 | brak w pliku | 82,08 / 82,2 km² | `9ac149d2f87c652e5dbb07ca35efbbee2cf76465be7c249dcf5795faeaf48746` |

Pliki przeliczono skryptem `scripts/prepare-pog-snapshot.py` z EPSG:2177 na WGS84. W 13 punktach Bytomia i Sopotu symbol strefy był taki sam jak w usłudze GUGiK; dla Kalisza i Konina GUGiK nie podał stref. Sopot jest też w Rejestrze Urbanistycznym, więc jego kopia służy jako zapas. Po zmianie uchwały kopię trzeba przygotować ponownie. Jeden PDF z działkami ze wszystkich czterech miast sprawdzono w lokalnym podglądzie.

## Odbiór

W lokalnym podglądzie na rzeczywistych usługach sprawdzono rysunek i opis strefy we Wrocławiu oraz jeden PDF z pięcioma działkami: Wrocław (usługa miasta), Kalisz (sama uchwała), Lublin (wejście w życie 1.01.2027 i nieważność części), Olsztyn (strefa z obszarem uzupełnienia zabudowy) i Wysoka (iGeoMap).

Sprawdzono też plany miejscowe w trzech gminach obsługiwanych przez iGeoMap, pominiętych w [pomiarze MPZP](mpzp-pokrycie.md). Wszystkie odpowiedziały, bez błędu limitu.

Próba ręczna: wybierz działkę we Wrocławiu, włącz „Plan ogólny gminy – obowiązujący”, kliknij mapę i pobierz PDF. Opis powinien zawierać strefę i datę 2026-09-19.

# Pokrycie planów ogólnych gmin (POG): pomiar, źródła i daty wejścia w życie

## Pomiar

Próba objęła 66 miast na prawach powiatu i 70 wylosowanych gmin, po jednym punkcie w każdej (22.12.2026). Przed zmianą pytano tylko Rejestr Urbanistyczny.

| Wynik w punkcie | Miasta przed | Miasta po | Gminy przed | Gminy po |
| --- | --- | --- | --- | --- |
| Plan uchwalony i ogłoszony jako obowiązujący | 33/66 | 41/66 | 19/70 | 22/70 |
| Strefa planu uchwalonego | 32/66 | 33/66 | 18/70 | 19/70 |
| Data wejścia w życie planu uchwalonego | nie mierzono | 40/66 | nie mierzono | 21/70 |
| Brak jakiejkolwiek informacji | 17/66 | 8/66 | 42/70 | 24/70 |

Cztery miasta mają ponadto uchwałę, która jeszcze nie obowiązuje albo której status źródło podaje jako „w trakcie przyjmowania”. „Brak informacji” nie oznacza braku planu. Próba jest mała i nie dowodzi kompletności w całej Polsce. Punkty w Gdyni i Sopocie wypadły na morzu, dlatego zaniżają wynik strefy; na lądzie strefa jest dostępna. Tabela nie obejmuje stref dodanych później z dzienników; z nimi strefę uchwaloną miało 36 miast i 20 gmin, a kolejne 3 miasta strefę planu, który jeszcze nie obowiązuje.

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
| Granice unieważnionych części planów 22 gmin | kreskowanie na mapie, opis w okienku i w PDF | GET `/data/pog/niewazne-<kod>.json` z plików aplikacji |
| Kopie stref 195 gmin | strefa, rysunek i obszar uzupełnienia z GML ogłoszonego z uchwałą | GET `/data/pog/<kod>.json.gz` z plików aplikacji |
| Wykaz uchwał `app/data/pog/uchwaly-WW.json` | numer, daty, odnośnik, rozstrzygnięcie o nieważności | GET do plików aplikacji |
| GUGiK, projekty | strefa projektu, gdy Rejestr jej nie ma | dotychczasowy WMS |

Stary front nie miał odpowiednika tych żądań poza Rejestrem i GUGiK.

W mapie i jedynym raporcie PDF rozdzielono: „UCHWALONY”, „UCHWALONY – jeszcze nie obowiązuje”, „UCHWALONY LUB W TRAKCIE PRZYJMOWANIA”, „PROJEKT – nie obowiązuje” i „UCHWAŁA Z ROZSTRZYGNIĘCIEM O NIEWAŻNOŚCI”. Stwierdzenie nieważności części planu daje ostrzeżenie i nie ukrywa planu. O tym, czy plan już obowiązuje, decyduje data wejścia w życie, a nie sam status źródła.

## Wykaz uchwał

Stan na 22.12.2026: 1167 gmin z uchwałą, w tym 41 z datą przyszłą; 3 bez daty.

1. Publiczne API dzienników wojewódzkich podaje akty ze słowem kluczowym „plany ogólne”. Bierzemy uchwały o planie ogólnym, bez zmian, sprostowań i planów miejscowych.
2. Kod gminy pochodzi z identyfikatora planu w załączonym GML, a gdy go nie ma, z tytułu uchwały. Trzy błędne lub brakujące kody poprawiono ręcznie.
3. Data wejścia w życie pochodzi z zapisu uchwały. „Po upływie 14 dni od ogłoszenia” oznacza piętnasty dzień po ogłoszeniu. Pozostałe daty podaje Rejestr Urbanistyczny.
4. Rozstrzygnięcia o nieważności dopasowano po województwie, numerze i dacie uchwały. Jest ich 77: 55 dotyczy całej uchwały, a 22 jej części. Zakres pochodzi z tytułu, a w 26 przypadkach, w których tytuł go nie podawał, z treści dokumentu.

Wykaz trzeba odświeżać. Po dacie `stan` nowe uchwały widać tylko wtedy, gdy podaje je Rejestr lub usługa gminy.

## Ograniczenia

- Dzienniki mazowiecki, opolski i warmińsko-mazurski nie udostępniły listy (błąd lub odmowa). Odmów nie omijano; uchwały z tych województw pochodzą z Rejestru, więc wykaz jest tam niepełny.
- Dzienniki łódzki i lubuski ograniczyły liczbę zapytań. Pobieranie zatrzymano, a resztę odczytano później po jednym pliku na 25 sekund.
- Gdy znana jest tylko uchwała , aplikacja podaje daty i odnośnik oraz pisze, że strefa nie jest dostępna w sprawdzonych źródłach. Przy uchwale unieważnionej w całości pisze, że z tego powodu nie podaje strefy.
- Daty z Rejestru bywają o jeden dzień wcześniejsze niż wynika z uchwały. Pierwszeństwo ma data z wykazu; Rejestr jest pytany o akt tylko wtedy, gdy wykaz go nie zawiera.
- Nie podłączono serwerów bez zgody na odczyt w przeglądarce (voxly, inspire-hub) ani gison, który podaje sam akt bez strefy.
- Dopasowanie nieważności jest automatyczne. Przy nieważności części planu aplikacja podaje unieważnione strefy i działki oraz sprawdza, jaka część działki w nich leży. Wynik jest porównaniem granic, więc przy samej granicy strefy decyduje dokument. Rozstrzygnięcie można zaskarżyć do sądu, więc trzeba też sprawdzać późniejsze wyroki.

## Strefy z Dziennika Urzędowego

Sprawdzono 599 gmin z wykazu, które nie mają usługi iGeoMap i mają uchwałę w dostępnym dzienniku. W każdej zapytano Rejestr Urbanistyczny o jeden punkt, a gdy nie było strefy, o dwa kolejne. Tam, gdzie w żadnym punkcie nie było strefy planu uchwalonego, przygotowano kopię z GML ogłoszonego razem z uchwałą.

- Aplikacja ma 195 kopii (31 MB), w tym Gołdap z wcześniejszej zmiany. Kopię Wiśniowej usunięto, bo stwierdzono nieważność całej uchwały. Przeglądarka pobiera tylko plik gminy, w której leży działka.
- Rejestr ma pierwszeństwo. Kopia jest używana, gdy nie poda on strefy.
- W 45 gminach strefy pominięto, bo stwierdzono nieważność całej uchwały. Potwierdziła to treść wszystkich 45 rozstrzygnięć: żadna sentencja nie ogranicza nieważności do części planu. Aplikacja podaje tam uchwałę i rozstrzygnięcie. W dziennikach nie było do 22.12.2026 nowych uchwał tych gmin ani wyroków w tych sprawach.
- Wrocław i Gdynia mają własne usługi, więc nie mają kopii. Sopot jest w Rejestrze; jego kopia to zapas.

Pliki przelicza `scripts/prepare-pog-snapshot.py` na WGS84 z dokładnością do 0,000001 stopnia (do 11 cm). Skrawki stref mniejsze od tej dokładności znikają. Wykaz oznacza kopię polem `s`; test pilnuje, żeby każda kopia miała wpis i odwrotnie.

Kontrola kopii: powierzchnia stref zgadza się z granicą gminy z dokładnością do 1%, a trzy punkty w gminie trafiają w jedną strefę. Wyjątki wynikają ze źródeł: Sopot i Nowe Warpno mają w granicach wodę, a plany kilku gmin (Żagań, Dragacz, Międzyrzecz, Nowogród Bobrzański, Ułęż, Lublin, Goniądz, Ińsko, Kodeń) pomijają część terenu. W 36 z 38 punktów strefa była taka sama jak w projekcie z Rejestru. Dwa różne punkty dotyczą Zawidowa, gdzie Rejestr ma inną, wcześniejszą wersję.

Po zmianie lub unieważnieniu uchwały kopię trzeba przygotować ponownie albo usunąć razem z odświeżeniem wykazu.

## Odbiór

W lokalnym podglądzie na rzeczywistych usługach sprawdzono rysunek i opis strefy we Wrocławiu oraz jeden PDF z pięcioma działkami: Wrocław (usługa miasta), Kalisz (sama uchwała), Lublin (wejście w życie 1.01.2027 i nieważność części), Olsztyn (strefa z obszarem uzupełnienia zabudowy) i Wysoka (iGeoMap).

Osobne PDF-y objęły działki z Kalisza, Bytomia, Sopotu i Konina oraz z Trzcianki, Lublina, Kodnia i Będzina. Rysunek stref z kopii sprawdzono w Kaliszu, Koninie i Trzciance.

Sprawdzono też plany miejscowe w trzech gminach obsługiwanych przez iGeoMap, pominiętych w [pomiarze MPZP](mpzp-pokrycie.md). Wszystkie odpowiedziały, bez błędu limitu.

Próba ręczna: wybierz działkę we Wrocławiu, włącz „Plan ogólny gminy – obowiązujący”, kliknij mapę i pobierz PDF. Opis powinien zawierać strefę i datę 2026-09-19.

## Unieważnione części planów

Przeczytano 23 rozstrzygnięcia nadzorcze przypisane wcześniej do uchwał unieważnionych w części. Jedno było przypisane błędnie, więc gmin jest 22. Każdy dokument wymienia strefy, działki albo złoża, których dotyczy nieważność. Opis z dokumentu jest w wykazie uchwał (`un.o`), a granice w plikach `niewazne-<kod>.json` (razem 27 KB).

Granice powstały tak:

- cała strefa lub obszar uzupełnienia zabudowy: z GML planu, a w Sławnie z Rejestru Urbanistycznego;
- działki w strefie: część wspólna strefy i działek z ULDK (GUGiK); w Pyrzycach przyjęto całe działki, bo dziennik nie ma GML, a próbne punkty na nich leżały we właściwych strefach;
- strefy w granicach złoża (Lublin, Ostrów Lubelski, Brzeżno): część wspólna z granicą złoża z MIDAS (PIG-PIB, CC BY 4.0). W Brzeżnie powierzchnie zgadzają się z podanymi w rozstrzygnięciu.

Udział nieważnej części działki liczony jest na siatce punktów i jest przybliżony. Poniżej 1% aplikacja pisze o styku i odsyła do mapy. Gdy pliku nie uda się pobrać, zostaje ogólne ostrzeżenie z opisem i odnośnikiem; aplikacja nie pisze wtedy, że działka jest poza unieważnioną częścią.

Rozbieżność w dokumencie: rozstrzygnięcie dla Nowogardu podaje działkę 91 w obrębie 7, ale strefa 11SN leży na działce 91 w obrębie 6. Zaznaczono działkę leżącą w strefie 11SN, a opis podaje tę różnicę.

Poprawione przypisania:

- Siennica Różana: usunięto ostrzeżenie. Dotyczyło ono Rejowca, który ma uchwałę o tym samym numerze.
- Frysztak i Wiśniowa: dodano nieważność całej uchwały. Rozstrzygnięcia podają inny numer uchwały niż dziennik, ale rada, data i tytuł są zgodne.

## Obraz mapy w PDF

Serwery map mają na odpowiedź łącznie 30 s zamiast 12 s, bo pierwsze pobranie widoku bywa wolne. Granice i kreskowanie narysowane przez aplikację nie zależą już od tego limitu. Liczba zapytań się nie zmieniła.

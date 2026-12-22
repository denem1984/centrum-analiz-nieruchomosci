# Pokrycie planów ogólnych gmin (POG): pomiar, źródła i daty wejścia w życie

## Pomiar

Próba objęła 66 miast na prawach powiatu i 70 wylosowanych gmin, po jednym punkcie w każdej (22.12.2026).

| Strefa planu uchwalonego w punkcie | Miasta | Gminy |
| --- | --- | --- |
| Sam Rejestr Urbanistyczny | 32/66 | 18/70 |
| Rejestr i usługi gmin | 33/66 | 19/70 |

Brak strefy nie oznacza braku planu. Próba jest mała i nie dowodzi kompletności w całej Polsce. Punkty w Gdyni i Sopocie wypadły na morzu, dlatego zaniżają wynik.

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
| Spis usług EZiUDP | czy gmina ma plan w iGeoMap | GET `integracja.gugik.gov.pl/eziudp/api.php`, `zbior=POG`, JSON; raz na gminę w sesji |
| Dokumenty w Rejestrze | uchwała, data wejścia w życie, rozstrzygnięcie o nieważności | GET WFS `app-pog:DokumentFormalny`, XML |
| GUGiK, projekty | strefa projektu, gdy Rejestr jej nie ma | dotychczasowy WMS |

Stary front nie miał odpowiednika tych żądań poza Rejestrem i GUGiK.

W mapie i jedynym raporcie PDF rozdzielono: „UCHWALONY”, „UCHWALONY – jeszcze nie obowiązuje”, „UCHWALONY LUB W TRAKCIE PRZYJMOWANIA”, „PROJEKT – nie obowiązuje” i „UCHWAŁA Z ROZSTRZYGNIĘCIEM O NIEWAŻNOŚCI”. Stwierdzenie nieważności części planu daje ostrzeżenie i nie ukrywa planu. O tym, czy plan już obowiązuje, decyduje data wejścia w życie, a nie sam status źródła.

## Tylko źródła na żywo

Decyzją właściciela z 22.12.2026 aplikacja nie zawiera danych o planach ogólnych, które trzeba odświeżać. Usunięto wykaz uchwał z dzienników, kopie stref 195 gmin i granice unieważnionych części planów 22 gmin (razem około 31 MB). Pozostają w historii repozytorium.

Skutki:

- Gmina, której plan nie jest w Rejestrze ani w podłączonej usłudze, nie ma w aplikacji strefy ani daty. Pojawi się sama, gdy opublikuje dane.
- Nieważność widać tylko wtedy, gdy Rejestr zawiera rozstrzygnięcie przypisane do tej wersji planu. Stare rozstrzygnięcie nie obciąża nowego planu.
- Rejestr nie podaje, których stref dotyczy nieważność części planu. Aplikacja odsyła do dokumentu.
- Gdy źródło nie podaje rozstrzygnięcia, okienko na mapie przypomina o sprawdzeniu dziennika urzędowego.

Ministerstwo zapowiadało, że dane w Rejestrze mogą być niepełne do 30.11.2026 ([komunikat](https://www.gov.pl/web/zagospodarowanieprzestrzenne/rejestr-urbanistyczny-uruchomiony)). Nie ma pewności, kiedy trafią do niego wszystkie plany.

## Ograniczenia

- Rejestr odpowiadał 22.12.2026 nawet po 11 sekundach. Aplikacja czeka na niego do 20 sekund, wcześniej 8,5.
- Na mapie Rejestr rysuje samą granicę planu. Kolory stref są w osobnych warstwach, dostępnych tylko w dużym zbliżeniu. W próbie dwa z pięciu zapytań o te warstwy nie dostały odpowiedzi w 20 s, dlatego ich nie włączono. Symbol strefy podaje okienko i PDF.
- Gdy nie uda się sprawdzić planu uchwalonego, raport nie podaje samego projektu z GUGiK, a aplikacja prosi o ponowne dodanie działki.
- Nie podłączono serwerów bez zgody na odczyt w przeglądarce (voxly, inspire-hub) ani gison, który podaje sam akt bez strefy.
- Adresy usług Wrocławia i Gdyni są zapisane w kodzie. Zmiana adresu przez miasto wymaga poprawki.

## Odbiór

Próba ręczna: wybierz działkę 060315_5.0008.467 (Rejowiec), włącz „Plan ogólny gminy – obowiązujący”, kliknij mapę i pobierz PDF. Opis powinien zawierać strefę 4SO, datę 2026-09-15 i źródło „Usługa gminy (iGeoMap)”.

## Obraz mapy w PDF

Serwery map mają na odpowiedź łącznie 30 s zamiast 12 s, bo pierwsze pobranie widoku bywa wolne. Granice narysowane przez aplikację nie zależą od tego limitu.

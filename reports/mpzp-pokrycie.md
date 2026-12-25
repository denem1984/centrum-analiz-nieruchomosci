# Pokrycie MPZP: pomiar, przyczyny braków i dodatkowe źródła

## Pomiar

Próba objęła miasta na prawach powiatu i wylosowane gminy, po dwa punkty w każdej. Punkty leżą w granicach gminy, nie tylko na terenach z planem, dlatego wynik porównano z pokryciem planami według GUS. Te same punkty sprawdzono przed zmianą i po niej (22.12.2026). Pominięto gminy obsługiwane przez `vmpzp.igeomap.pl`, bo pomiar bazowy przekroczył limit tego serwera (HTTP 429, przerwa godzinna).

| Wynik w punkcie | Miasta przed (124 pkt) | Miasta po | Gminy przed (110 pkt) | Gminy po |
| --- | --- | --- | --- | --- |
| Nazwa planu | 24% | 44% | 26% | 61% |
| Przeznaczenie terenu | 2% | 21% | 0% | 5% |
| Rysunek | 43% | 47% | 64% | 65% |
| Nazwa lub rysunek | 48% | 55% | 66% | 69% |
| Wynik oznaczony jako niepełny | 94% | 31% | 87% | 26% |
| Średnie pokrycie planami według GUS | 59% | 59% | 70% | 70% |

Przed zmianą mierzono tylko rysunek krajowy, a po zmianie krajowy i gminny. Centrum już wcześniej uzupełniało część rysunków z gmin, więc rzeczywisty wzrost w wierszach z rysunkiem może być mniejszy.

Wynik bliski GUS oznacza, że większość pozostałych punktów prawdopodobnie leży poza planami. Próba jest mała i nie dowodzi kompletności w całej Polsce.

## Przyczyny

1. Usługa krajowa KIMPZP nie zwraca opisu dla gmin z platformy gison i nie zna części planów, na przykład w Warszawie, Gdańsku i Szczecinie.
2. Centrum nie rozumiało części odpowiedzi: tabel pionowych, XML oraz innych nazw pól.
3. Wiele gminnych serwerów nie zezwala na odczyt w przeglądarce (CORS) albo ma w spisie stary adres `http`.
4. Wspólny serwer iGeoMap był pytany o każdą gminę, także spoza niego. Jego błąd oznaczał cały wynik jako niepełny.

## Rozwiązanie

- `mpzp-point-info.js` czyta wszystkie zmierzone układy odpowiedzi. Pomija projekty, plany uchylone, plan ogólny i studium.
- `mpzp-local-sources.js` zawiera miasta z własnym źródłem: Warszawa, Wrocław, Gdańsk, Białystok, Szczecin, Kielce, Gliwice, Piekary Śląskie, Sosnowiec i Katowice. Wrocław jest czytany przez ArcGIS REST tego samego serwera, bo jego WMS nie pozwala przeglądarce odczytać odpowiedzi (D175).
- Bielsko-Biała, Gdynia, Częstochowa i Świdnica są czytane z adresów w spisie EZiUDP. Warstwy rozpoznajemy po opisie, bo ich nazwy zmieniają się przy aktualizacji (D178, D179). Rzeszów podaje komplet przez usługę krajową.
- Gison jest pytany bezpośrednio. Zasięg zapytania pochodzi z katalogu serwera.
- Usługa Działki przekazuje dane sześciu miast oraz 328 gmin z platform e-świętokrzyskie, inspire-hub i voxly. Lista jest zamknięta; adres i warstwy nie zależą od parametrów aplikacji.
- `vmpzp.igeomap.pl` jest pytany tylko z wpisu gminy albo gdy spis nie podał adresu. Usługa Działki przestrzega odpowiedzi 429 i nagłówka `Retry-After`.
- Rysunek i opis trafiają do dotychczasowego, jedynego raportu PDF.

| Źródło | Stary front | Obecny frontend |
| --- | --- | --- |
| Rysunek planu | Brak odpowiednika. | GET `/api/mpzp-map`, `source`, `request=GetMap`, `srs`, `bbox`, `width`, `height`; `image/png`. |
| Opis planu | Brak odpowiednika. | GET `/api/mpzp-map`, `source`, `request=GetFeatureInfo`, `srs`, `bbox`; tekst. |

## Czego nie podłączono

- **Odmowa dostępu (403):** Łódź, Elbląg, własny serwer Kalisza, Mosina, Strzelce Wielkie. Odmów nie omijano.
- **Adres nie działa (404):** Konin, Wałbrzych, Oborniki Śląskie.
- **Niepoprawny certyfikat:** Ruda Śląska, Chorzów. Rysunek krajowy Rudy Śląskiej działa.
- **Bytom:** około 50 nakładających się arkuszy bez wskazania aktualnego. Podłączenie groziłoby pokazaniem nieobowiązującego planu.
- **Lublin:** serwer miasta nie odpowiada usłudze Działki na Renderze, a przeglądarce wysyła błędny, podwójny nagłówek CORS. Wpis w usłudze pozostał nieużywany.
- **Brak użytecznej usługi:** Mysłowice, Krosno, Grudziądz, Rybnik, Leszno (spis bez żadnej warstwy, więc wynik jest oznaczany jako niepełny), Słupsk, Troszyn, Wręczyca Wielka. Pozostaje Rejestr Urbanistyczny.

Brak danych nie oznacza braku planu; aplikacja tego nie sugeruje.

## Ograniczenia

- Gison podaje nazwę i uchwałę bez przeznaczenia terenu. Raport kieruje wtedy do rysunku planu.
- KIMPZP przy obciążeniu zwraca czasem pusty obraz. W pięciu punktach rysunek, obecny przed zmianą, za drugim razem był pusty; w powtórzonej próbie wrócił we wszystkich pięciu, choć nie w każdym rozmiarze obrazu.
- Zapisany w spisie adres może przestać działać lub zmienić układ odpowiedzi.

## Odbiór

22.12.2026 sprawdzono wdrożoną usługę i kod aplikacji: jeden PDF z działkami ze Szczecina, Warszawy, Piekar Śląskich, Białegostoku i Sierpca zawiera nazwę planu każdej działki, przeznaczenie w czterech z nich oraz rysunek planu Szczecina. Publiczna strona utworzyła PDF z tymi samymi pięcioma działkami; treść odczytano z pliku utworzonego lokalnie na tym samym kodzie.

## Powtórka

`node --test tests/dzialki-mpzp-coverage.test.mjs`; w usłudze `node --test` w folderze `api-dzialki`.

# M10 — Szczegóły planowania w Olsztynie

Właściciel zaakceptował próbę planowania i Podobnych. [PR #48](https://github.com/denem1984/centrum-analiz-nieruchomosci/pull/48) scalono jako `15e43c4b4141982d97915cfd7bafd13835ef3140`. Na tej bazie sprawdzono publiczne odczyty planowania i dodano uzupełnienie popupu Działek dla miasta Olsztyna.

## Wyniki

| Punkt | MPZP | Uchwalony plan ogólny |
|---|---|---|
| Ratusz, pl. Jana Pawła II 1 | Publiczne GetFeatureInfo Rejestru Urbanistycznego zwróciło poprawną pustą kolekcję. KIMPZP podał „brak wyniku dla wskazanego obszaru”. Popup zachował komunikat o braku szczegółów dla klikniętego punktu oraz link do Geoportalu. | Popup pokazał **92SU — strefa usługowa**, intensywność maks. 2,9, udział powierzchni zabudowy maks. 58%, wysokość maks. 63 m i udział powierzchni biologicznie czynnej min. 30%. Data obowiązywania zwrócona przez RU to 3 lipca 2026 r. |
| Dworzec Główny, punkt na terenie kolejowym | Popup pokazał **MPZP części Śródmieścia w rejonie Dworca Głównego**, status i datę obowiązywania 6 lutego 2014 r. Bezpośredni WMS RU potwierdził ten sam akt. | Popup pokazał **11SK — strefa komunikacyjna** i profil strefy. |
| Rejon muzeum, Zamkowa | Punktowy odczyt WMS RU zwrócił **Planty**, z datą obowiązywania 7 sierpnia 2019 r. To dodatkowa kontrola źródła poza próbą przeglądarkową. | Próba uzupełniająca obejmowała MPZP. |

Rejestr zwraca tytuł, status, datę i odnośnik do aktu MPZP. Przeznaczenie terenu i inne szczegółowe ustalenia MPZP zależą od tego, co publikuje dostawca danych działki i uchwała. Pusty wynik przy ratuszu dotyczy konkretnego punktu. Sprawdzenie nie rozstrzyga zasięgu publikacji w całym mieście. [Uchwała POG w Dzienniku Urzędowym](https://edzienniki.olsztyn.uw.gov.pl/legalact/2026/2447) · [Karta uchwalonego POG](https://rejestr-urbanistyczny.gov.pl/published/details/pog/1084) · [MPZP dworca w BIP](https://bip.olsztyn.eu/1627/63.-miejscowy-plan-zagospodarowania-przestrzennego-srodmiescie-dworzec-glowny.html) · [Karta MPZP Planty](https://rejestr-urbanistyczny.gov.pl/published/details/mpzp/2610)

## Stary front vs nowa aplikacja

Punkt odniesienia to stary front `analizator-nieruchomosci` z rewizji `a1aa39d711b2730dfcf62799e42ab7d79d4bf3d3`. [Macierz planowania](../docs/dzialki-planning.md)

| Funkcja | Stary front | Centrum po zmianie dla Olsztyna |
|---|---|---|
| Odczyt MPZP po kliknięciu | `index.html:320–349,841–843`. GET `/api/mpzp-gmina-info`, `/api/mpzp-info`, `/api/dzinfo`. | Dotychczasowa kolejność źródeł. Gdy żadne nie daje wyniku dla zidentyfikowanej działki w Olsztynie, GET do `https://rejestr-urbanistyczny.gov.pl/uslugi-sieciowe/wms-mpzp/ows`, warstwa `APP.MPZP.PrawnieWiazacyLubRealizowany`. |
| Odczyt uchwalonego POG po kliknięciu | `index.html:270–318,845–846`. GET GetFeatureInfo e-mapy, XML w EPSG:2180. Przy wcześniejszym odbiorze `GetCapabilities` dla Olsztyna dawało 404/CORS. | GET do `https://rejestr-urbanistyczny.gov.pl/uslugi-sieciowe/wms-pog/ows`. Zapytanie obejmuje uchwalony akt i 13 kategorii uchwalonych stref. Mapa korzysta z dotychczasowego rastra RU, a status wskazuje jego źródło dla Olsztyna. |

Oba nowe żądania używają WMS 1.3.0 `GetFeatureInfo`, EPSG:4326 z osią szerokość/długość, BBOX ±0,00005° od punktu i środkowego piksela 50/50 przy 101 × 101 px. Odpowiedź `application/json` jest obiektem FeatureCollection. Pełne URL-e sprawdza `tests/dzialki-planning.test.mjs`, a metodę, parametry i aktywny scenariusz sprawdza `scripts/planning-allowlist.test.mjs`. Próba Edge odczytała odpowiedzi z lokalnego origin bez modyfikacji CORS. [Opis usług Rejestru Urbanistycznego](https://www.gov.pl/web/zagospodarowanieprzestrzenne/rejestr-urbanistyczny-informacje) · [Opis warstw GUGiK](https://www.gov.pl/web/gugik/nowe-uslugi-w-geoportalu--rejestr-urbanistyczny)

## Podgląd i odtworzenie

W [lokalnym podglądzie](http://127.0.0.1:8092/#/start) wyszukaj w Starcie Olsztyn, pl. Jana Pawła II 1. W Działkach rozwiń „Planowanie przestrzenne”, włącz MPZP i „Plan ogólny gminy – uchwalony”. Kliknij punkt ratusza. Następnie przesuń mapę na Dworzec Główny i kliknij punkt na terenie kolejowym tuż za budynkiem `53.78447, 20.49702`. W oknie można przewinąć pozostałe parametry i otworzyć kartę aktu.

```powershell
node scripts/m10-planning-similar.mjs --headed --browser 'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe' --live-public-get --olsztyn-details
```

Wykorzystano 4/4 starty Edge w bieżącym zadaniu, w tym jedną osobną próbę CORS i trzy uruchomienia modułu po zmianie. Najpierw zsynchronizowano allowlistę z odczytem KIEG w CDP, a następnie dopuszczono zapytanie o gminę po automatycznym przesunięciu mapy przez okno. W ostatnim przebiegu oba scenariusze zaliczone, bez błędów JS. Na każdy widok przypadły 4/4 kafelki MPZP i 25/25 odczytów rastra POG. Sprawdzono zrzuty obu okien. Podkład próby jest neutralny, warstwy planowania i popupy korzystają z rzeczywistych odpowiedzi. Zrzuty, odpowiedzi i budżet są w ignorowanym `.local-results/`.

## RAPORT dla kierownika

1. Status — WYKONANE dla próby i lokalnego uzupełnienia. Szczegóły MPZP dla punktu ratusza nadal są niedostępne w sprawdzonych źródłach.
2. Repozytorium `denem1984/centrum-analiz-nieruchomosci`, gałąź `fix/olsztyn-planning-details`, od `15e43c4b4141982d97915cfd7bafd13835ef3140` do SHA gałęzi w [porównaniu i odnośniku do PR](https://github.com/denem1984/centrum-analiz-nieruchomosci/compare/main...fix/olsztyn-planning-details).
3. Zmieniono klienta, warstwy i renderer popupu planowania, testy URL i tryb browser-smoke oraz dokumentację stanu projektu. [Pliki i liczba linii](https://github.com/denem1984/centrum-analiz-nieruchomosci/compare/15e43c4...fix/olsztyn-planning-details)
4. Kryteria — scalony #48 TAK. Odczyt uchwalonych stref i parametrów dla dwóch punktów TAK. Odczyt MPZP dworca TAK. Szczegóły MPZP ratusza NIE, poprawny stan braku danych TAK. Lokalny podgląd TAK.
5. Polecenia — `node --check scripts/m10-planning-similar.mjs`, `node --test --test-reporter=spec scripts/*.test.mjs tests/*.test.mjs` (208/208 wraz z testem startowym Działek z atrapą DOM), `git diff --check`. Lokalny port 8092 zwrócił HTTP 200 dla strony i trzech modułów planowania. Polecenie Edge powyżej dało końcowe 2/2.
6. Odstępstwa i założenia — [FAKT] zmiana źródła w popupie i mapie ograniczona do miasta Olsztyna identyfikowanego przez KIEG. [FAKT] wynik obejmuje dwa punkty UI i dodatkowy punktowy odczyt MPZP. [HIP] publikacja aktów i odpowiedzi usług mogą zmieniać się z czasem.
7. Dotknięto zakazanych obszarów? NIE. Zmiany tylko w Centrum. Brak wdrożenia i operacji administracyjnych.
8. Sekrety — żadnych nie odczytano ani nie zapisano.
9. Otwarte kwestie — źródła nie podają szczegółów MPZP w punkcie ratusza. Próba nie ocenia połączeń z docelowego adresu.
10. Test ręczny właściciela — kroki w sekcji „Podgląd i odtworzenie”.
11. Następny krok po akceptacji — sprawdzenie Ofert z pięcioma źródłami i odbiór z docelowego adresu. Postęp około 88% (82/93 pkt).

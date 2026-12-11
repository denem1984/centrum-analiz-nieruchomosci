# Raport dla Claude’a po wdrożeniu Centrum Analiz Nieruchomości

**Stan na 11 grudnia 2026 r.** Audyt źródłowy dotyczył `f5f7bcc`. Do oceny poprawek i porównania z produkcją użyj **`647d0e629c0540348f1f9d0c7fe33b00049c4a19`** (`647d0e6`). [Rewizja kodu](https://github.com/denem1984/centrum-analiz-nieruchomosci/commit/647d0e629c0540348f1f9d0c7fe33b00049c4a19) · [Centrum na Renderze](https://centrum-analiz-nieruchomosci.onrender.com/#/start)

## 1. Stan wydania

- **[FAKT]** Render zakończył ręczne wdrożenie `647d0e6` statusem `live`. HTML oraz cztery publiczne zasoby JavaScript, obejmujące Oferty, geometrię działek, konfigurację HD i zapis widoków, zwróciły HTTP 200 i odpowiadały plikom Git. **Auto-Deploy wyłączony** przed wdrożeniem i po nim. Publiczny dokument zwraca `Content-Security-Policy-Report-Only`, a nagłówek wymuszający CSP jest nieobecny. Stopka ma etykietę wydania `2026.12.08`.
- **[FAKT]** W wydaniu są #94, #95, #98, #96, #97 i #99: kontrakt RCN, klasy i progi stawek, fikstury eksportów, liczniki Ofert, próby CSP, profil terenu, PDF nachylenia, percentyle Gmin i wersja. Po `090ed2b` doszły #100, #101 i #102: lokalizacja Ofert, punkty działek i ponowne użycie kafelków w PDF. [Poprzedni odbiór lokalny](https://github.com/denem1984/centrum-analiz-nieruchomosci/blob/647d0e6/docs/AUDIT_FIX_ROUND3.md)
- **[FAKT]** #77 Centrum zamknięto, a pracę frontendową przejął #95. Osobny #3 backendu RCN jest nadal otwarty. Publiczna odpowiedź Ofert potwierdziła działanie zmiany backendu Ofert #5. [#77 Centrum](https://github.com/denem1984/centrum-analiz-nieruchomosci/pull/77) · [#95 Centrum](https://github.com/denem1984/centrum-analiz-nieruchomosci/pull/95) · [#3 backendu RCN](https://github.com/denem1984/rcn-web-app/pull/3) · [#5 backendu Ofert](https://github.com/denem1984/Analizator-cen-ofertowych/pull/5)

## 2. Odbiór Rendera w Edge z oknem

| Próba | Wynik | Granica dowodu |
|---|---|---|
| Oferty: Pisz, komercyjne, 157 m² ±20%, 30 km | **[FAKT]** Z 20 ogłoszeń po filtrze powierzchni przyjęto 6: 3 w Piszu i 3 w okolicy. 7 odrzucono jako położone poza obszarem, w 7 zabrakło danych o miejscowości. Pięć portali zwróciło status. Tabela i licznik pokazują 6. | Portale mogą pokrywać tylko część koła. Gdy karta podaje samą miejscowość, odległość dotyczy jej punktu reprezentacyjnego. [#100 Centrum](https://github.com/denem1984/centrum-analiz-nieruchomosci/pull/100) |
| Analiza działki: mała działka w Rucianem-Nidzie | **[FAKT]** Pomiar w Edge umieścił środek napisu w zaznaczonym obrysie. Kliknięcie napisu otworzyło popup dla tego samego identyfikatora. W próbie źródłowej KIEG potwierdził też punkt zwracany przez wyszukiwanie. | Odbiór dotyczy położenia i identyfikacji. Przypadki z otworem, wklęsłe i wieloczęściowe mają regresję na fiksturach. [#101 Centrum](https://github.com/denem1984/centrum-analiz-nieruchomosci/pull/101) |
| PDF ortofotomapy GUGiK HD: Olsztyn, zoom 19 | **[FAKT]** 20/20 kafelków zawierało obraz. Zapis wykonał 0 dodatkowych odczytów kafelków. Obejrzano wyrenderowaną stronę A4 z pełnym zdjęciem, skalą, atrybucją i stopką. | Próba nie ustala pokrycia HD w kraju. Całkowicie przezroczysta odpowiedź dostawcy daje ostrzeżenie o braku obrazu. [#102 Centrum](https://github.com/denem1984/centrum-analiz-nieruchomosci/pull/102) |

**[FAKT]** Zestaw testów kodu wydania zawiera 280 testów Node, w tym start z atrapą DOM. Próby produkcyjne powyżej wykonano w jednym uruchomieniu Edge. Pozostałe źródła poza zakresem przepływów były odfiltrowane w scenariuszu. W ostatnim odbiorze nie powtarzano eksportów RCN i Gmin.

## 3. Otwarte sprawdzenia

| Priorytet | Co sprawdzić | Co już udowodniono |
|---|---|---|
| **P1 — RCN, źródło i stawki** | Użyć rzeczywistego aktu wieloskładnikowego z pełnym wykazem i udziałami. Objąć lokal z jednoznacznie ustaloną rolą garażu, komórki lub udziału oraz grunt z kilkoma budynkami. Sprawdzić zachowanie całej ceny i pełnej powierzchni po filtrze, kwalifikację stawki i liczebności w trzech klasach. Osobno odebrać [PR #3 backendu](https://github.com/denem1984/rcn-web-app/pull/3) przed decyzją o jego scaleniu i wdrożeniu. | **[FAKT]** Lokalny pilot publicznego GML potwierdził 3/3 prostych prób dla gruntu zabudowanego i 3/3 dla niezabudowanego, w tym akty z dwiema działkami. Po sparowaniu GML z GeoParquet cztery próby lokali zachowały cenę i łączną powierzchnię przy zwężaniu filtra. **[NIEZWERYFIKOWANE]** Dodatnia stawka lokalu z pełnym potwierdzeniem ról i złożony przypadek wielobudynkowy w realnym zbiorze. |
| **P2 — RCN, przekrojowe eksporty** | Na tym samym zatwierdzonym zbiorze porównać liczebność, medianę, stawki i wykresy między UI, Wordem, XLSX i PDF zbiorczym. Otworzyć Word bez Ofert, ze wszystkimi i z zaznaczonymi, a także fizyczny XLSX. | **[FAKT]** Testy lokalne na fiksturach sprawdziły strukturę i zawartość plików. **[NIEZWERYFIKOWANE]** Ta sama macierz na rzeczywistych aktach po odbiorze źródła. [Dowody eksportów z fikstur](https://github.com/denem1984/centrum-analiz-nieruchomosci/blob/647d0e6/reports/rcn-fikstury-eksportow.md) |
| **P2 — Gminy na Renderze** | Powtórzyć na obecnym adresie ranking Olsztyna dla trzech profili, porównanie i pobranie PDF. Sprawdzić zgodność liczebności i wyniku z widokiem. | **[FAKT]** Pełny test lokalny po integracji dał 2478 porównań Olsztyna, wynik 93,8% dla Nowego Sącza w profilu działek i dwa PDF-y. [Odbiór lokalny Gmin](https://github.com/denem1984/centrum-analiz-nieruchomosci/blob/647d0e6/reports/audyt-f2.md) |
| **P2 — CSP i Narzędzia** | Przy zwykłym powiększeniu sprawdzić rzeczywiste najechanie na dymek wykresu RCN i otworzyć pięć narzędzi z katalogu. Zbierać ewentualne zgłoszenia CSP w użytych ścieżkach. Obowiązuje Report-Only. | **[FAKT]** Sprawdzono nagłówek produkcyjny. Lokalna aktywacja dymka i pojedyncze starsze Narzędzie HTML mają dowody. Lokalna próba wymuszania zatrzymała skrypt inline w izolowanej ramce, co jest ważne przy ewentualnej oddzielnej decyzji o wymuszaniu. [Zakres prób CSP](https://github.com/denem1984/centrum-analiz-nieruchomosci/blob/647d0e6/reports/csp-naglowki.md) |
| **P3 — Telefon, mapy i wydajność** | Fizyczny telefon: dotyk i długie popupy w normalnym widoku. Mapy: dodatkowe lokalizacje, awarie usług, kompletność wszystkich kombinacji podkładów i odróżnialność symboli KIUT. Wydajność: profil retencji po przełączaniu modułów, kontrast pozostałych stanów i zimny start backendów. | **[FAKT]** Istnieją wcześniejsze próby na Renderze i w symulacji wąskiego widoku. Odbiór HD w Olsztynie, archiwalnego separatora i wybranych warstw potwierdza konkretne kadry. Pełnej macierzy i telefonu fizycznego jeszcze nie objęto. [Zakres audytu](https://github.com/denem1984/centrum-analiz-nieruchomosci/blob/647d0e6/docs/AUDIT_PACKAGE.md) |

Próby Ofert dla czterech typów i pięciu portali istnieją z wcześniejszego odbioru. Na bieżącym wdrożeniu powtórzono komercyjne w Piszu. Kolejne pomiary domów i działek przy 0 km służą ocenie trwałości filtrów, gdy portale zmienią odpowiedzi. Szersze udostępnienie Ofert wymaga oddzielnej oceny D12. Pomiary 200% i 400% właściciel wyłączył z odbioru. Wzór i opis „Szacowanego zakresu wartości” pozostają poza zakresem zmian.

## 4. Jak odtworzyć

```powershell
git checkout --detach 647d0e629c0540348f1f9d0c7fe33b00049c4a19
node --test --test-concurrency=2 --test-reporter=spec scripts/*.test.mjs tests/*.test.mjs
node scripts/check-no-secrets.mjs
node scripts/check-no-secrets.mjs --history
```

Instrukcje prób Edge, warunki publicznych odczytów i scenariusze eksportów są w [przewodniku](https://github.com/denem1984/centrum-analiz-nieruchomosci/blob/647d0e6/docs/REVIEW_GUIDE.md). [Pakiet z 5 grudnia](https://github.com/denem1984/centrum-analiz-nieruchomosci/blob/647d0e6/docs/AUDIT_PACKAGE.md) i wcześniejsza paczka lokalna dla `090ed2b` dokumentują swoje rewizje. Podstawowe dowody nowego odbioru to porównanie pięciu plików, wynik Edge, zrzuty widoków oraz jedna wyrenderowana strona PDF. Raport używa tylko publicznych scenariuszy i agregatów.

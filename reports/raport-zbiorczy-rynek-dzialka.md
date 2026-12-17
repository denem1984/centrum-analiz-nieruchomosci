# Raport zbiorczy rynku i Analizy działki

1. **Stan:** wykonane lokalnie do odbioru.
2. **Kod:** poprawka na bazie wdrożonego `b405bbf`. [Zmiany względem main](https://github.com/denem1984/centrum-analiz-nieruchomosci/compare/main...feat/raport-zbiorczy-rynek-dzialki).
3. **Zakres:** raport zbiorczy, źródła danych RCN i Ofert, wspólny skład stron Analizy działki, typografia i kolor tabeli transakcji RCN. Wzorzec tabeli to [style pierwotnego Analizatora RCN](https://github.com/denem1984/rcn-web-app/blob/85cb2f9/static/styles.css#L130).
4. **[FAKT]** PDF podaje średnią cenę transakcji i powierzchnię, przedziały ceny i stawek, wykres rozkładu oraz zestawienie własnej stawki ze średnią. Zakres statystyk wynika z wyborów w RCN, w tym ręcznych wykluczeń. Pięć wskazanych pozycji i zestawienie porównawcze liczebności usunięto z PDF zbiorczego.
5. **[FAKT]** W teście 1 z 5 ofert weszła do PDF. Obie strony Analizy działki z adresem lokalu, Klimadą i świadectwem oraz widokiem mapy są piksel w piksel takie same w osobnym PDF i na końcu zbiorczego. W Edge z oknem skontrolowano także zawartość tabel, pobieranie PDF/Word/XLSX, blokadę nieprzewidzianych połączeń oraz brak naruszeń lokalnego CSP Report-Only. Scenariusz korzystał z fikstur.
6. **Założenia:** cenę za m² analizowanej nieruchomości wylicza się z danych wpisanych w danym module. W RCN dla gruntu zabudowanego podstawą porównania jest wpisana powierzchnia użytkowa budynków. Wykres odchylenia wymaga średniej i stawki nieruchomości. Przy bliskich lub licznych punktach mapa numeruje do 12 czytelnie rozmieszczonych pozycji adresowych, a pozostałe punkty są kropkami.
7. **Zakres operacyjny:** zmiany w Centrum. Bez zmiany usług i wdrożenia.
8. **Dane:** scenariusze i przykładowe eksporty używają fikstur. PDF właściciela obejrzano lokalnie. Brak danych właściciela w repozytorium i brak odczytu wartości sekretów.
9. **Kontrole:** `node --test scripts/*.test.mjs tests/*.test.mjs`, oba skany `scripts/check-no-secrets.mjs`, `node scripts/combined-report-smoke.mjs --headed --browser "ścieżka do Edge" --task zbiorczy-rynek-dzialki --csp-report-only`, render przez `pdftoppm` i porównanie obrazów stron.
10. **Odbiór ręczny:** wybierz lokalizację w Starcie. W RCN wyszukaj transakcje i wpisz cenę oraz powierzchnię. W Ofertach zaznacz ogłoszenia i wpisz dane porównywanej nieruchomości. W Analizie działki dodaj działkę i widoki mapy do jej raportu, a dla lokalu wybierz dołączenie danych ze Startu. Pobierz Raport zbiorczy i porównaj jego ostatnie strony z osobnym PDF.
11. **Dalszy krok:** odbiór właściciela. Test na opublikowanym adresie będzie możliwy po akceptacji i ręcznym wdrożeniu.

| Operacja | Stary front | Centrum |
| --- | --- | --- |
| Podkład mapy adresów | GET `https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png`, EPSG:3857, PNG 256 × 256, bez dodatkowych parametrów. [Kod źródłowy RCN w rewizji 85cb2f9](https://github.com/denem1984/rcn-web-app/blob/85cb2f9/static/app.js#L704) | GET `https://tile.openstreetmap.org/{z}/{x}/{y}.png`, EPSG:3857, PNG 256 × 256, bez dodatkowych parametrów. Eksport pobiera kafelki tylko dla jednego bieżącego kadru. Gdy podkład jest niedostępny, PDF zachowuje schemat punktów i listę adresów. Test jednostkowy sprawdza pełne URL-e dla fikcyjnych punktów, a Edge odtwarza odpowiedzi PNG. |

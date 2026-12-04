# Kafelki terenu w RCN po audycie

[FAKT] W macierzy czterech modułów na Renderze oba podkłady terenu w RCN miały atrybucję GUGiK i 0 widocznych kafelków po 20 s. OSM, Esri, ortofotomapy i oba roczniki archiwalne działały w tej samej mapie.

Style wykresów ustawiały szerokość każdego canvas w panelu RCN na 100%. Kafelki Leaflet są elementami canvas w kontenerze bez własnej szerokości, więc ich szerokość wynosiła zero. Reguła dotyczy teraz bezpośrednio wykresu dynamiki i histogramu. Test Edge sprawdza widoczne kafelki 256 × 256 obu podkładów przy włączonym RCN.

[FAKT] Po zmianie oba podkłady miały po 6/6 kafelków w lokalnym podglądzie w Olsztynie, z publicznymi odczytami GUGiK. Cieniowanie wczytało się po 641 ms, a wysokość terenu z cieniowaniem po 416 ms w kontrolowanym widoku 390 × 300, zoom 17. Oba zrzuty znajdują się w paczce audytowej.

Odbiór lokalny: w RCN wybierz Olsztyn, rozwiń Podkłady mapy i przełącz Cieniowanie oraz Wysokość terenu z cieniowaniem. Możesz uruchomić scenariusz node scripts/start-browser-smoke.mjs --headed --browser "<ścieżka Edge>" --rcn-terrain. Bez zmiany adresów usług i bez wdrożenia.

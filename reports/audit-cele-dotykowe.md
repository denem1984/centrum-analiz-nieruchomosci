# Cele dotykowe w Starcie i nawigacji

[FAKT] Przy szerokości 390 px na Renderze zmierzono 34 px dla pozycji nawigacji i 38 px dla widocznych przycisków oraz list Startu. Na gałęzi kontrolki w tych obszarach mają co najmniej 44 px w wąskim oknie lub przy urządzeniu dotykowym. Reguła obejmuje całą etykietę pól wyboru w formularzu Startu.

Test z atrapami usług w Edge sprawdza widoczne odnośniki nawigacji, przyciski i listy w widoku 390 × 844. Uruchom node scripts/start-browser-smoke.mjs --headed --browser "<ścieżka do Edge>" --touch-targets. Wynik zawiera etykietę i zmierzoną wysokość każdego elementu.

Pozostałe panele modułów, fizyczny telefon i interakcje z mapą nie są objęte pomiarem tej poprawki.

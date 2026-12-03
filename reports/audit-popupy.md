# Odbiór popupów mapowych po audycie

[FAKT] Analiza działki, RCN i Podobne korzystają ze wspólnego pozycjonowania popupu. Start nie tworzy popupu. Pozycja uwzględnia widoczną część mapy i obrys strzałki. Długa treść przewija się wewnątrz okienka, a przycisk zamykania pozostaje na miejscu. W Podobnych odświeżenie mapy zachowuje popup tej samej nieruchomości.

[FAKT] Edge z oknem przeszedł 72/72 kombinacji położenia i rozmiaru oraz zmianę rozmiaru otwartego okienka. Sprawdzono szerokość treści i jej potomków, całą strzałkę, co najmniej 8 px marginesu z tolerancją pomiaru pół piksela, pełną widoczność ostatniego przycisku, rolkę z Shift i zamknięcie myszą lub Esc. Widoki odpowiadające powiększeniu 200% i 400% używają wymiarów i DPR z emulacji. Rzeczywiste powiększenie ustawieniem przeglądarki i gest na telefonie są [NIEZWERYFIKOWANE].

[FAKT] Osobny scenariusz prezentacji planowania na fiksturach przeszedł 19/19 asercji. Obejmuje zapis PDF, długi popup planowania, kolory własności i wybór działki pod PPM.

Uruchom w PowerShell:

```powershell
node scripts/popup-stress-smoke.mjs "<ścieżka do Edge>"
node scripts/browser-smoke.mjs --headed --browser "<ścieżka do Edge>" --planning-presentation --task odbior-popup
```

W odbiorze lokalnym wyszukaj działkę, otwórz MPZP i zmniejsz szerokość okna. Przewiń treść kółkiem i dotykiem. Po przewinięciu otwórz odnośnik z końca i zamknij popup. Powtórz na wyniku RCN i punkcie analizowanym w Podobnych.

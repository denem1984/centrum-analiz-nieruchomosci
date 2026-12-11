# Rysunek MPZP w PDF i rozmiar popupu działki

1. **Status:** przygotowano do odbioru lokalnego.
2. **Kod:** baza `69e40e3`, gałąź `fix/pdf-rysunek-i-rozmiar-popupu`.
3. **Przed:** eksport odtwarzał ramkę i tekst popupu. Obszar rozwiniętego rysunku był biały. Rozmiar okna był ograniczony do stałej wartości.
4. **Po:** widoczny obraz MPZP w popupie i jego obrys SVG trafiają do zapisu mapy z tym samym położeniem. Przewijanie okna określa widoczny fragment zapisu. Uchwyt w prawym dolnym rogu zmienia szerokość i maksymalną wysokość okna w granicach widocznej mapy.
5. **Dowody:** 291 testów Node, okienkowy Edge z atrapami i lokalny eksport PDF dla dwóch działek z publicznych źródeł. Obejrzano trzy strony pobranych plików. Popup MPZP w PDF zawiera rysunek i niebieski obrys. W PDF POG zostały oznaczenie strefy, data wejścia w życie i legenda.
6. **[FAKT]** Zapis korzysta z już pobranego obrazu i z geometrii obrysu wyświetlonej w oknie. Test wykrywa niebieskie piksele w rozwiniętym podglądzie oraz ich brak po zwinięciu. Uchwyt pozostaje poza zrzutem PDF.
7. **Zakres operacyjny:** zmiany w Centrum. Test tylko pod adresem lokalnym i przez dotychczasowe publiczne GET-y map.
8. **Dane i sekrety:** fikstury w repo są fikcyjne. Pobrania i zrzuty dla użytkownika są w ignorowanym katalogu `.local-results`. Nie odczytywano wartości sekretów.
9. **Zależności:** brak nowych źródeł, parametrów lub tras HTTP. Rysunek nadal korzysta z dotychczasowego [GET WMS](mpzp-oznaczenia-popup.md).
10. **Odbiór ręczny:** w Analizie działki otwórz MPZP, kliknij działkę, rozwiń rysunek, powiększ popup i dodaj widok mapy do raportu. W POG sprawdź pozycję z datą przed kliknięciem „Dodaj widok mapy”.
11. **Następny krok:** odbiór właściciela przed scaleniem.

## Test okienkowy

```powershell
node scripts/mpzp-popup-drawing-smoke.mjs "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"
```

W użyciu klawiaturą ustaw fokus na uchwycie. Strzałki zmieniają rozmiar skokowo. Enter lub kliknięcie przełącza między maksymalnym i domyślnym rozmiarem.

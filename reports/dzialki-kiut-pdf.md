# Przyłącza i legendy PDF w Działkach

[Lokalny podgląd Działek](http://127.0.0.1:8124/#/dzialki)

## Próba ręczna

1. W Działkach przybliż mapę do terenu zabudowanego. Włącz **Przyłącza i sieci – KIUT**, następnie **Mapę własności**. Linie sieci powinny pozostać widoczne nad kolorami działek. Ich przebieg zależy od danych GUGiK i powiatu.
2. Zapisz widok z włączonym MPZP, gdzie widać rysunek planu. Zapisz drugi widok z włączonym MPZP w miejscu, gdzie raster jest pusty albo przykryty przez mapę własności. Legenda ma pojawić się tylko przy pierwszym widoku.
3. Zapisz osobny widok własności i pobierz PDF. Pod mapą sprawdź dwie kolumny oraz wszystkie 16 grup i pozycję „Nieustalona grupa rejestrowa”.

## Żądanie mapowe

| Warstwa | Stary front `index.html:211` | Centrum |
|---|---|---|
| KIUT | GET WMS 1.1.1 z `KrajowaIntegracjaUzbrojeniaTerenu`, lista przewodów i urządzeń, EPSG:3857, PNG 256 × 256 i tło przezroczyste | Ten sam adres, parametry, CRS i format. Zmienione są kolejność rysowania, kontrast i krycie. |

Test dokładnego URL-u jest w `tests/dzialki-thematic.test.mjs`. W pojedynczej próbie z tego samego obszaru Olsztyna obraz 512 × 512 po przeliczeniu udziału krycia miał cieńsze oznaczenia niż 256 × 256. Centrum nadal używa 256 × 256.

```powershell
node scripts/browser-smoke.mjs --headed --report-pdf --task dzialki-kiut-pdf-odbior
```

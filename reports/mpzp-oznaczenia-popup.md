# Oznaczenia MPZP w oknie działki

1. **Status:** przygotowano do odbioru lokalnego.
2. **Kod:** baza `5282c02`, gałąź [feat/oznaczenia-mpzp](https://github.com/denem1984/centrum-analiz-nieruchomosci/compare/main...feat/oznaczenia-mpzp).
3. **Zakres:** prezentacja symboli przed uchwałą, osobne pozycje dla klikniętego punktu i danych zwróconych dla działki, podgląd rysunku i dokumentacja.
4. **[FAKT]** Edge potwierdził 3 oznaczenia w poprawnej kolejności, wczytanie obrazu po rozwinięciu i widoczność obrysu. Osobny odczyt publicznego rysunku potwierdził poprawne osadzenie obrysu na rastrze. Na planach rastrowych podgląd pokazuje rysunek do odczytu przez użytkownika.
5. **Kontrole:** `node --test --test-concurrency=2 scripts/*.test.mjs tests/*.test.mjs`, `node scripts/mpzp-popup-drawing-smoke.mjs`. Obejrzano zrzuty z testów.
6. **[FAKT]** Zasięg rysunku jest wyliczany z geometrii działki. Komunikat rozróżnia brak oznaczenia, pusty obraz i błąd odczytu obrazu. Obraz pobiera się po rozwinięciu podglądu.
7. **Zakres operacyjny:** zmiany w Centrum, bez operacji na Renderze.
8. **Dane:** scenariusze w repo zawierają fikcyjne identyfikatory. Wyniki szczegółowych pomiarów zachowano lokalnie.
9. **Zależności:** gałąź MPZP opiera się na [PR #104](https://github.com/denem1984/centrum-analiz-nieruchomosci/pull/104) dotyczącym POG, aby oba widoki można było odebrać wspólnie.
10. **Odbiór ręczny:** w Analizie działki wyszukaj działkę, włącz „MPZP – plany miejscowe” i kliknij jej obrys. Sprawdź oznaczenia nad tytułem uchwały. Dla starszego planu bez danych terenów rozwiń „Pokaż rysunek planu z obrysem działki”.
11. **Następny krok:** odbiór właściciela obu podglądów.

## Żądania

Stary front w rewizji `a1aa39d` pobierał rysunek WMS MPZP jako obraz mapy. [Parytet Działek](../docs/parity-dzialki.md) · [Adresy i warstwy](../docs/dzialki-planning.md).

| Operacja | Stary front | Centrum |
| --- | --- | --- |
| Wskazanie terenu | `index.html:320–349` oraz istniejące źródła opisane w [parytecie](../docs/dzialki-planning.md). | Dotychczasowy `GetFeatureInfo` i dane działki. W oknie odczyt punktowy jest kontynuowany po odpowiedzi zawierającej sam tytuł planu. |
| Obraz wokół działki | `index.html:211`, istniejący WMS KIMPZP. | GET w tej samej usłudze lub na istniejącym gminnym adresie odkrytym w EZIUDP. `service=WMS&request=GetMap&version=1.1.1`, PNG, `transparent=true&width=620&height=420`, BBOX od geometrii i układ EPSG:3857 lub EPSG:4326. Warstwa rysunkowa w gminnej usłudze albo krajowa `raster`. Regresja porównuje cały URL. |

```powershell
node scripts/mpzp-popup-drawing-smoke.mjs "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"
```

# Nagłówki Centrum na Render Static Site

## Tryb na Renderze

CSP na Renderze pozostaje pod nazwą `Content-Security-Policy-Report-Only`. Próba blokowania odbywa się na serwerze lokalnym. Wynik z 7 grudnia jest w [raporcie próby](../reports/csp-naglowki.md).

Starszy plik HTML zapisany w Narzędziach otwiera się w osobnym oknie `about:blank` z izolowaną ramką `srcdoc`. Przy wymuszonym CSP treść statyczna i link do pobrania pozostają widoczne, a skrypty zapisane w samym pliku podlegają `script-src 'self'` i nie uruchamiają się. Jeśli takie narzędzie ma działać pod wymuszonym CSP Centrum, można użyć katalogu linków i udostępnić zaufane narzędzie pod osobnym adresem z własnymi nagłówkami. Główna polityka zachowuje `script-src 'self'`.

## Sprawdzenie lokalne

```powershell
node scripts/serve.mjs --port 8139 --csp-enforce
node scripts/serve.mjs --port 8140 --csp-report-only
$edge = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
node scripts/combined-report-smoke.mjs --headed --browser $edge --task odbior-naglowkow --csp-enforce
node scripts/rcn-browser-smoke.mjs --headed --browser $edge --task odbior-naglowkow --csp-enforce
node scripts/tools-browser-smoke.mjs --headed --browser $edge --task odbior-naglowkow --csp-enforce
```

Uruchom dwa polecenia podglądu w osobnych oknach terminala. Porównaj [tryb blokujący z danymi przykładowymi](http://127.0.0.1:8139/?start=demo#/start) z [trybem Report-Only na danych przykładowych](http://127.0.0.1:8140/?start=demo#/start). W Edge otwórz DevTools, wybierz **Network** i sprawdź nazwę nagłówka przy żądaniu dokumentu. Rejestr scenariuszy jest w `.local-results`. W trybie blokującym test Narzędzi oczekuje zatrzymania skryptu zapisanego w pliku testowym.

## Polityka do wklejenia jako Report-Only

```text
default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self' https://rcn-web-app.onrender.com https://analizator-cen-ofertowych.onrender.com https://analizator-nieruchomosci.onrender.com https://rozklad-nieruchomosci-podobnych2.onrender.com https://services.gugik.gov.pl https://uldk.gugik.gov.pl https://mapy.geoportal.gov.pl https://integracja.gugik.gov.pl https://integracja01.gugik.gov.pl https://integracja02.gugik.gov.pl https://rejestr-urbanistyczny.gov.pl https://opendata.geoportal.gov.pl https://vmpzp.igeomap.pl https://wms.e-mapa.net https://serwis.wrosip.pl https://wody.isok.gov.pl https://server.arcgisonline.com https://tile.openstreetmap.org https://*.tile.openstreetmap.org https://nominatim.openstreetmap.org https://ryzyko.ios.gov.pl https:; img-src 'self' data: blob: https://analizator-nieruchomosci.onrender.com https://services.gugik.gov.pl https://uldk.gugik.gov.pl https://mapy.geoportal.gov.pl https://integracja.gugik.gov.pl https://integracja01.gugik.gov.pl https://integracja02.gugik.gov.pl https://rejestr-urbanistyczny.gov.pl https://opendata.geoportal.gov.pl https://vmpzp.igeomap.pl https://wms.e-mapa.net https://serwis.wrosip.pl https://wody.isok.gov.pl https://server.arcgisonline.com https://tile.openstreetmap.org https://*.tile.openstreetmap.org; font-src 'self'; object-src 'none'; base-uri 'none'; frame-src 'self' https://serwis.wrosip.pl; frame-ancestors 'none'; form-action 'self'; worker-src 'self' blob:
```

- `img-src` ma listę jawnych hostów mapowych. `data:` i `blob:` zachowują obrazy tworzone w przeglądarce i używane przez mapy oraz raporty.
- `connect-src` dopuszcza ogólne `https:`, ponieważ dla MPZP aplikacja odczytuje w katalogu adres WMS gminy i pobiera raster przez `fetch`. Lokalna próba z zamkniętą listą zablokowała gminne `GetCapabilities`. Listę można zamknąć po zapewnieniu aktualizowanego katalogu hostów albo dedykowanej ścieżki dostarczania rastrowych danych.
- `style-src` zachowuje `unsafe-inline` dla stylów generowanych w przeglądarce. `script-src` zachowuje wyłącznie `self`.

## Gdzie wpisać nagłówki na Renderze

1. Otwórz Render Dashboard, wybierz **My Workspace** oraz istniejącą stronę statyczną **Centrum Analiz Nieruchomości**.
2. Otwórz **Headers** w ustawieniach usługi. Przy każdym wpisie podaj ścieżkę w polu **Path**, nazwę w **Name** i wartość w **Value**. Jeśli wpis już istnieje, edytuj go. Dla CSP wpisz podaną wyżej linię w całości jako jeden wpis `Content-Security-Policy-Report-Only`. [Dokumentacja Rendera dotycząca ścieżek i nagłówków](https://render.com/docs/static-site-headers).
3. Zapisz wpisy. Otwórz publiczny adres Centrum, wciśnij **F12**, wybierz **Network** i odśwież stronę. Kliknij żądanie dokumentu, następnie **Headers → Response Headers**. Dla dokumentu, pliku danych i biblioteki sprawdź wartości z tabeli. Adres można też sprawdzić poleceniem `curl.exe -I https://centrum-analiz-nieruchomosci.onrender.com/`. CDN Rendera obsługuje Brotli. Kompresję sprawdza się przy zwykłym GET, odczytując `Content-Encoding`. [Kompresja na Renderze](https://render.com/docs/static-sites#brotli-compression).

| Ścieżka | Nagłówek | Wartość |
| --- | --- | --- |
| `/*` | `Content-Security-Policy-Report-Only` | Jedna linia CSP powyżej |
| `/*` | `X-Content-Type-Options` | `nosniff` |
| `/*` | `X-Frame-Options` | `DENY` |
| `/*` | `Referrer-Policy` | `strict-origin-when-cross-origin` |
| `/*` | `Permissions-Policy` | `camera=(), microphone=(), geolocation=()` |
| `/` | `Cache-Control` | `no-cache` |
| `/index.html` | `Cache-Control` | `no-cache` |
| `/data/*` | `Cache-Control` | `public, max-age=3600, must-revalidate` |
| `/vendor/dzialki/leaflet-1.9.4/*` | `Cache-Control` | `public, max-age=31536000, immutable` |
| `/vendor/dzialki/proj4-2.9.0/*` | `Cache-Control` | `public, max-age=31536000, immutable` |
| `/vendor/oferty/sheetjs-0.20.3/*` | `Cache-Control` | `public, max-age=31536000, immutable` |
| `/vendor/rcn/chartjs-4.5.1/*` | `Cache-Control` | `public, max-age=31536000, immutable` |
| `/vendor/dzialki/pdf/*` | `Cache-Control` | `public, max-age=604800, must-revalidate` |

Przy publikowaniu katalogu `app` ścieżki HTTP zaczynają się od `/data/` i `/vendor/`. Wersjonowane pliki z rocznym cache wymagają zmiany ścieżki przy zmianie zawartości. Biblioteka PDF i font nie mają wersji w ścieżkach. Dla nich obowiązuje rewalidacja, zachowana również jako domyślna reguła dla pozostałych zasobów `vendor` lokalnie. Jeśli panel ma ogólną regułę `/vendor/*`, usuń nakładanie się z czterema regułami dla wersjonowanych bibliotek. W kodzie Centrum brak wywołań kamery, mikrofonu i geolokalizacji urządzenia. Pozycja z adresu jest pobierana z usług mapowych. Typowe pobieranie Word, PDF, XLSX i HTML nie wymaga tych uprawnień. Polityka nie dodaje reguł dla schowka.

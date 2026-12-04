# Nagłówki Centrum na Render Static Site

## Sprawdzenie przed włączeniem

W katalogu Centrum uruchom:

```powershell
node scripts/serve.mjs --port 8080 --csp-report-only
node scripts/combined-report-smoke.mjs --headed --browser "<ścieżka do Edge>" --task odbior-csp --csp-report-only
node scripts/rcn-browser-smoke.mjs --headed --browser "<ścieżka do Edge>" --task odbior-csp --csp-report-only
node --input-type=module -e "import { hostingPolicy } from './scripts/hosting-policy.mjs'; console.log(hostingPolicy())"
```

W Edge otwórz DevTools → Console. Oba scenariusze zapisują zdarzenia `securitypolicyviolation` w pliku `csp-violations.json`.

[FAKT] 4 grudnia 2026 na bazie `eb3c2e4` przeszły Start, Działki, RCN, Oferty, Podobne, Gminy, Raport i ekran wejścia do Narzędzi. Sprawdzono Word RCN z Ofertami i bez nich, XLSX Ofert, PDF działki z danymi lokalu i bez nich, PDF Gmin i PDF zbiorczy. Oddzielny test przeszedł ścieżkę Word i XLSX RCN przez atrapę API i potwierdził liczbę wybranych rekordów. Próba XLSX sprawdza pobranie odpowiedzi i parametry eksportu. Zawartość rzeczywistego skoroszytu zależy od backendu RCN. W obu scenariuszach Edge zapisał zero zdarzeń CSP.

[FAKT] Na Renderze w trybie Report-Only Edge odczytał rzeczywiste WMS Marek i Krakowa. Otworzył również fikcyjny plik w formacie starszych Narzędzi HTML w osobnym oknie z izolowaną ramką. Skrypt w ramce odpowiedział w teście, a rejestr naruszeń testowanej strony pozostał pusty. Wynik dotyczy tych źródeł i pliku testowego. [Wyniki i ograniczenia](../reports/mpzp-widok-pdf.md).

## Polityka do wklejenia

```text
default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self' https://rcn-web-app.onrender.com https://analizator-cen-ofertowych.onrender.com https://analizator-nieruchomosci.onrender.com https://rozklad-nieruchomosci-podobnych2.onrender.com https://services.gugik.gov.pl https://uldk.gugik.gov.pl https://mapy.geoportal.gov.pl https://integracja.gugik.gov.pl https://integracja01.gugik.gov.pl https://integracja02.gugik.gov.pl https://rejestr-urbanistyczny.gov.pl https://opendata.geoportal.gov.pl https://vmpzp.igeomap.pl https://wms.e-mapa.net https://wody.isok.gov.pl https://server.arcgisonline.com https://tile.openstreetmap.org https://*.tile.openstreetmap.org https://nominatim.openstreetmap.org https://ryzyko.ios.gov.pl https:; img-src 'self' data: blob: https://services.gugik.gov.pl https://uldk.gugik.gov.pl https://mapy.geoportal.gov.pl https://integracja.gugik.gov.pl https://integracja01.gugik.gov.pl https://integracja02.gugik.gov.pl https://rejestr-urbanistyczny.gov.pl https://opendata.geoportal.gov.pl https://vmpzp.igeomap.pl https://wms.e-mapa.net https://wody.isok.gov.pl https://server.arcgisonline.com https://tile.openstreetmap.org https://*.tile.openstreetmap.org https:; font-src 'self'; object-src 'none'; base-uri 'none'; frame-src 'self'; frame-ancestors 'none'; form-action 'self'; worker-src 'self' blob:
```

MPZP odkrywa usługę HTTPS gminy z katalogu. Dodanie źródła https: w connect-src i img-src zachowuje taki odczyt. W tych dwóch dyrektywach wpisy jawnych hostów dokumentują stałe zależności, a reguła schematu zezwala także na inne HTTPS. Wariant ścisły można wygenerować z parametrem municipalHttps: false po zapewnieniu aktualizowanej listy gminnych hostów. Style wstawiane w elementach i generowane przez mapy wymagają obecnie unsafe-inline dla stylów. Skrypty zachowują wyłącznie self. Stare, lokalnie zapisane narzędzia HTML mogą korzystać ze skryptów inline wewnątrz ramki. Ich zgodność z wymuszeniem CSP jest [NIEZWERYFIKOWANA].

## Kroki właściciela

1. W panelu Render wybierz statyczną stronę Centrum. W ustawieniach usługi wybierz Headers. Dodaj poniższe wpisy. [Dokumentacja składni i ścieżek](https://render.com/docs/static-site-headers).
2. Najpierw zachowaj tryb Report-Only. Po udanym odbiorze wszystkich potrzebnych czynności zmień nazwę nagłówka na Content-Security-Policy i powtórz odbiór. W razie problemu przywróć poprzednią nazwę. [Testowanie CSP](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/CSP#testing_your_policy).
3. W Network sprawdź Response Headers dla dokumentu i kilku plików. Render obsługuje Brotli automatycznie. Sprawdź nagłówek Content-Encoding odpowiedzi i porównaj rozmiar przesłany z rozmiarem po dekompresji. [Render Static Sites](https://render.com/docs/static-sites#brotli-compression).

| Ścieżka | Nagłówek | Wartość |
|---|---|---|
| /* | Content-Security-Policy-Report-Only | Linia CSP powyżej |
| /* | X-Content-Type-Options | nosniff |
| /* | Referrer-Policy | strict-origin-when-cross-origin |
| /* | Permissions-Policy | camera=(), microphone=(), geolocation=() |
| /* | X-Frame-Options | DENY |
| / | Cache-Control | no-cache |
| /index.html | Cache-Control | no-cache |
| /data/* | Cache-Control | public, max-age=3600, must-revalidate |
| /vendor/* | Cache-Control | public, max-age=604800, must-revalidate |

Przy katalogu publikacji app ścieżki HTTP zaczynają się od /data i /vendor. Zmiany nagłówków pozostają czynnością właściciela.

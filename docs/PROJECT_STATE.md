# Stan projektu — Centrum Analiz Nieruchomości

Wersja Centrum: 2026.12.04

## Aktualny stan

- 4 grudnia 2026 Render potwierdził wdrożenie commitu `625926e`. Auto-Deploy jest wyłączony. Produkcyjny CSP pracuje w trybie Report-Only. [Opublikowana aplikacja](https://centrum-analiz-nieruchomosci.onrender.com/#/start).
- [#71](https://github.com/denem1984/centrum-analiz-nieruchomosci/pull/71) i [#76](https://github.com/denem1984/centrum-analiz-nieruchomosci/pull/76) są scalone. Test w Edge nad Ukielem potwierdził nachylenie, profil i zapis mapy z legendą. Potwierdzenie pojawiło się na mapie i nie trafiło do PDF.
- [#82](https://github.com/denem1984/centrum-analiz-nieruchomosci/pull/82), [#78](https://github.com/denem1984/centrum-analiz-nieruchomosci/pull/78) i [#80](https://github.com/denem1984/centrum-analiz-nieruchomosci/pull/80) wprowadziły poprawki podkładów RCN, popupów i celów dotykowych.
- [#87](https://github.com/denem1984/centrum-analiz-nieruchomosci/pull/87) został wdrożony. PDF z Rendera zachował ortofotomapy Olsztyna z 2004 i 2023 oraz położenie separatora. Lokalny test w Pile potwierdził mapę własności i pełną legendę w PDF.
- [#86](https://github.com/denem1984/centrum-analiz-nieruchomosci/pull/86) poprawił zapis gotowych kafelków MPZP do PDF. [Diagnoza i wyniki](../reports/mpzp-widok-pdf.md).
- [#83](https://github.com/denem1984/centrum-analiz-nieruchomosci/pull/83) i [#84](https://github.com/denem1984/centrum-analiz-nieruchomosci/pull/84) dodały dane lokalu do PDF działki i raport zbiorczy ograniczony do wykonanych analiz.

## Kolejka akceptacji

- Do odbioru lokalnego jest poprawka długich popupów RCN i Podobnych. [Wyniki i scenariusz ręczny](../reports/audit-popupy-rcn-podobne.md).
- [#77](https://github.com/denem1984/centrum-analiz-nieruchomosci/pull/77) — kwalifikacja stawek RCN. Wstrzymany do sprawdzenia rzeczywistego aktu wieloskładnikowego.

[Historia etapów](HISTORY.md) · [Przewodnik odbioru](REVIEW_GUIDE.md) · [Decyzje](../DECISIONS.md) · [Uruchomienie lokalne](../scripts/README-run.md)

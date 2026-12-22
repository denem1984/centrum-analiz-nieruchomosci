import { safePlanningHref } from "./planning-services.js";
import { renderMpzpDrawing } from "./mpzp-popup-drawing.js";
import { cancelledHereText } from "./pog-cancelled.js";
import { cancelledText, noZoneText } from "./pog-acts.js";

const text = (value) => value === null || value === undefined ? "" : String(value);
function line(document, container, label, value, appOnly = false) {
  const content = text(value).trim();
  if (!content || content === "-") return;
  const row = document.createElement("p");
  if (appOnly) row.dataset.appOnly = "";
  row.textContent = (label ? label + ": " : "") + content;
  container.append(row);
}
function link(document, container, label, value) {
  const href = safePlanningHref(value);
  if (!href) return;
  const anchor = document.createElement("a");
  anchor.href = href;
  anchor.target = "_blank";
  anchor.rel = "noopener noreferrer";
  anchor.textContent = text(label) || "Dokument";
  container.append(anchor, document.createElement("br"));
}

function wrosipPlanDetails(document, container, value) {
  const href = safePlanningHref(value);
  if (!href || new URL(href).origin !== "https://serwis.wrosip.pl") return;
  const details = document.createElement("details");
  details.dataset.appOnly = "";
  details.className = "dzialki-county-plan-details";
  const summary = document.createElement("summary");
  summary.textContent = "Symbol i przeznaczenie terenu w WroSIP";
  details.append(summary);
  const help = document.createElement("p");
  help.textContent = "W tabeli powiatu sprawdź Identyfikatorterenu i przewiń w prawo do kolumny NAZWA_TERENU.";
  details.append(help);
  link(document, details, "Otwórz dane powiatu w osobnej karcie", href);
  details.addEventListener("toggle", () => {
    if (!details.open || details.querySelector("iframe")) return;
    const frame = document.createElement("iframe");
    frame.title = "Informacja planistyczna WroSIP dla wskazanego punktu";
    frame.setAttribute("sandbox", "");
    frame.referrerPolicy = "no-referrer";
    frame.src = href;
    details.append(frame);
  });
  container.append(details);
}

export function renderMpzp(document, container, data) {
  const plans = Array.isArray(data?.plans) ? data.plans.filter(Boolean) : [];
  const details = data?.mpzp;
  if (!plans.length && !details) {
    if (data?.municipalEmpty) line(document, container, "", "Gminny WMS nie wskazał planu w klikniętym punkcie.", true);
    wrosipPlanDetails(document, container, data?.countyInfoUrl);
    return false;
  }
  const links = [];
  const pointZones = new Set(plans.map(plan => text(plan.zone).trim()).filter(Boolean));
  const parcelZones = new Set();
  for (const zone of Array.isArray(details?.strefy) ? details.strefy : []) {
    if (!zone) continue;
    const label = [zone.etykieta, zone.opis].map(value => text(value).trim()).filter(Boolean).join(" – ");
    if (label) parcelZones.add(label);
    links.push({ label: ["Ustalenia szczegółowe", zone.etykieta].filter(Boolean).join(" – "), href: zone.ustalenia });
  }
  for (const zone of pointZones) line(document, container, "Oznaczenie w punkcie", zone);
  for (const zone of parcelZones) line(document, container, "Oznaczenie zwrócone dla działki", zone);
  if (!pointZones.size && !parcelZones.size) {
    line(document, container, "", "Dotychczasowe źródła nie zwróciły oznaczenia terenu.", true);
  }
  wrosipPlanDetails(document, container, data.countyInfoUrl);
  if (!pointZones.size && !parcelZones.size) {
    renderMpzpDrawing(document, container, data.geometry, data.drawingSource, data.drawingOptions);
  }
  for (const plan of plans) {
    line(document, container, "MPZP", plan.tytul || "plan miejscowy");
    line(document, container, "Uchwała", plan.uchwala);
    line(document, container, "Status", plan.status);
    if (plan.data && (plan.source || !plan.obowiazujeOd)) line(document, container, "Uchwała z dnia", plan.data);
    line(document, container, plan.source ? "Data obowiązywania wg " + plan.source : "Obowiązuje od", plan.obowiazujeOd);
    if (Array.isArray(plan.links)) links.push(...plan.links);
  }
  if (details) {
    if (!plans.length) line(document, container, "MPZP", details.nazwaAktu || "plan miejscowy");
    line(document, container, "Uchwała nr", details.numerUchwaly);
    line(document, container, "Data uchwały", details.dataUchwaly);
    for (const [key, label] of [["legenda", "Legenda"], ["uchwala", "Uchwała"], ["rysunek", "Rysunek"], ["gml", "GML"]]) {
      links.push({ label, href: details.linki?.[key] });
    }
  }
  for (const item of links) link(document, container, item.label, item.href);
  return true;
}

export function renderAdoptedPog(document, container, data) {
  const cancelled = data?.plan?.uniewaznienie;
  if (cancelled) {
    if (cancelled.tutaj) line(document, container, "Nieważność", cancelledHereText(cancelled.tutaj, cancelled.miejsce));
    line(document, container, "Uwaga", cancelledText(cancelled));
    link(document, container, "Dokument o nieważności uchwały", cancelled.legalUrl);
  }
  line(document, container, cancelled ? "Wejście w życie wg uchwały" : "Wejście w życie", data?.plan?.wejscieWZycie);
  line(document, container, "", data?.plan?.uwagaDaty);
  line(document, container, "", data?.plan?.uwagaStatusu);
  if (data?.actOnly) line(document, container, "", noZoneText(data.plan) ?? "Źródła nie zwróciły strefy dla tego punktu. Poniżej jest uchwała ogłoszona dla całej gminy.");
  for (const zone of data?.zones ?? []) {
    line(document, container, "POG – strefa", zone.oznaczenie + (zone.uniewazniona ? " (unieważniona)" : ""));
    line(document, container, "", zone.nazwa);
    for (const [key, label] of [["profilPodstawowy", "Profil podstawowy"], ["profilDodatkowy", "Profil dodatkowy"],
      ["maksNadziemnaIntensywnoscZabudowy", "Maks. intensywność zabudowy"], ["maksUdzialPowierzchniZabudowy", "Maks. udział powierzchni zabudowy"],
      ["maksWysokoscZabudowy", "Maks. wysokość zabudowy"], ["minUdzialPowierzchniBiologicznieCzynnej", "Min. udział powierzchni biologicznie czynnej"]]) line(document, container, label, zone[key]);
  }
  if (data?.infill?.length) line(document, container, "Obszar uzupełnienia zabudowy", data.infill.join(", "));
  else if (data?.infill && data.zones?.length) line(document, container, "Obszar uzupełnienia zabudowy", "źródło nie wskazało takiego obszaru w tym punkcie");
  if (data?.plan) {
    line(document, container, "", data.plan.tytul || "Plan ogólny");
    line(document, container, "Uchwała", data.plan.nrUchwaly);
    line(document, container, "Data uchwały", data.plan.dataUchwaly);
    line(document, container, "Data publikacji", data.plan.dataPublikacji);

    if (!data.plan.wejscieWZycie) line(document, container, "Wersja danych od", data.plan.wersjaOd ?? data.plan.obowiazujeOd);
    line(document, container, "Status", data.plan.status);
    link(document, container, "Rejestr Urbanistyczny", data.plan.href);
    link(document, container, "Uchwała w Dzienniku Urzędowym", data.plan.legalUrl);
    link(document, container, "Dane planu w BIP", data.plan.sourceUrl);
  }
  line(document, container, "Źródło", data?.source);
  return Boolean(data?.zones?.length || data?.plan);
}

export function renderDraftPog(document, container, records) {
  for (const record of records ?? []) {
    line(document, container, "Projektowany POG – strefa", [record.Oznaczenie || record.Symbol || "strefa", record.Nazwa].filter(Boolean).join(" – "));
    for (const label of ["Symbol", "Status", "Profil podstawowy", "Profil dodatkowy", "Maksymalna wysokość zabudowy", "Minimalny udział powierzchni biologicznie czynnej", "Obowiązuje od"]) line(document, container, label === "Obowiązuje od" ? "Wersja danych od" : label, record[label]);
  }
  return Boolean(records?.length);
}

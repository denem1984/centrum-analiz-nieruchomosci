import { safePlanningHref } from "./planning-services.js";
import { renderMpzpDrawing } from "./mpzp-popup-drawing.js";
import { cancelledText, lowered, titleText } from "./pog-acts.js";
import { infillLines, zoneNotes, zoneShare } from "./pog-info.js";
import { inForceFirst, parcelPlanNotes, planTitle, readScope, shownPlans, withAct } from "./mpzp-parcel.js";
import { EDGE, isEdge, isFragment, limitText, percent } from "./pog-parcel.js";
import { MPZP_SYMBOL_LABEL, planSymbol, planSymbolText, setPlanDrawing, setPlanSymbol } from "./mpzp-symbol.js";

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

// Numery stoją w jednym wierszu, bo plan bywa zmieniany kilkanaście razy.
function changeRows(document, container, changes) {
  for (const { nazwa, akty } of changes ?? []) {
    const row = document.createElement("p");
    const words = value => {
      const span = document.createElement("span");
      span.textContent = value;
      row.append(span);
    };
    words(nazwa + ": ");
    akty.forEach(({ nr, href }, i) => {
      if (i) words(", ");
      const address = safePlanningHref(href);
      if (!address) { words(nr); return; }
      const anchor = document.createElement("a");
      anchor.href = address;
      anchor.target = "_blank";
      anchor.rel = "noopener noreferrer";
      anchor.textContent = nr;
      row.append(anchor);
    });
    container.append(row);
  }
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

// Rysunek planu i pole na oznaczenie, gdy żadne źródło nie podało go tekstem.
function drawnSymbol(document, container, data, planKnown) {
  const id = data?.parcelId;
  // Znany plan wystarcza do pokazania pól, także gdy usługa nie oddała kształtu działki.
  if (!data?.geometry && !(planKnown && id) && !planSymbolText(id)) return null;
  const row = document.createElement("p");
  const form = document.createElement("div");
  form.className = "dzialki-mpzp-symbol";
  form.dataset.appOnly = "";
  const showRow = () => {
    const value = planSymbolText(id);
    row.textContent = value && MPZP_SYMBOL_LABEL + ": " + value;
    row.hidden = !value;
  };
  function field(key, name, hint, maxLength) {
    const label = document.createElement("label");
    const caption = document.createElement("span");
    caption.textContent = name;
    const input = document.createElement("input");
    input.type = "text";
    input.maxLength = maxLength;
    input.placeholder = hint;
    input.autocomplete = "off";
    input.value = planSymbol(id)[key];
    input.addEventListener("input", () => { setPlanSymbol(id, { ...planSymbol(id), [key]: input.value }); showRow(); });
    label.append(caption, input);
    form.append(label);
  }
  field("symbol", "Oznaczenie z rysunku", "np. 3MN", 80);
  field("opis", "Opis z uchwały", "np. zabudowa jednorodzinna", 500);
  form.hidden = !id || !planKnown && !planSymbolText(id);
  // Klawisze mapy, np. Enter i strzałki, nie mogą działać w trakcie wpisywania.
  form.addEventListener("keydown", event => { if (event.key !== "Escape") event.stopPropagation(); });
  showRow();
  container.append(row);
  const drawn = renderMpzpDrawing(document, container, data.geometry, data.drawingSource,
    { ...data.drawingOptions, planKnown, refused: data.serviceRefused, form, parcelId: id, onShown() { form.hidden = !id; },
      onDrawing: drawing => setPlanDrawing(id, drawing) });
  const block = container.querySelector("details");
  if (drawn && id) block.dataset.parcelId = id;
  container.append(form);
  return { drawn, form };
}

// Część usług podaje numer uchwały tylko na początku tytułu. Bez numeru link odróżnia sam tytuł.
const actFromTitle = title => text(title).match(/^\s*uchwała\s+nr\s+(\S*\d\S*)/i)?.[1] ?? text(title).trim();

// Tytuł zaczynający się od „MPZP” nie potrzebuje przed sobą tej samej nazwy.
function planName(document, container, tytul, etap) {
  const title = planTitle(tytul) || "plan miejscowy";
  line(document, container, [!/^mpzp(?!\p{L})/iu.test(title) && "MPZP", etap].filter(Boolean).join(" – "), title);
}

function planRows(document, container, plans) {
  for (const plan of plans) {
    planName(document, container, plan.tytul, plan.etap);
    line(document, container, "Uchwała", plan.uchwala);
    line(document, container, "Status", lowered(plan.status));
    changeRows(document, container, plan.zmiany);
    if (plan.data && !plan.etap && (plan.source || !plan.obowiazujeOd)) line(document, container, "Uchwała z dnia", plan.data);
    line(document, container, plan.source ? "Data obowiązywania wg " + plan.source : "Obowiązuje od", plan.obowiazujeOd);
    if (plan.etap) line(document, container, "Wersja danych od", plan.wersjaOd);
    if (plan.udzial) line(document, container, "Udział", percent(plan.udzial));
    else if (plan.punkty) line(document, container, "", readScope(plan).replace(/^w/, "W"));
    line(document, container, "Oznaczenie w innej części działki", plan.inneStrefy?.join("; "));
  }
}

// Plan znany z punktu zachowuje swój opis, a granice dodają do niego udział.
const wholePlans = ({ plans, alone }) => inForceFirst(shownPlans([...plans.filter(plan => plan.udzial >= EDGE)
  .map(({ read, ...plan }) => withActLink(read ? { ...read, udzial: plan.udzial, ...(plan.inneStrefy ? { inneStrefy: plan.inneStrefy } : {}) } : plan, plan.akt)), ...alone]));

// Dokument podany już przez gminę nie dostaje drugiego linku do tej samej uchwały.
function withActLink(base, akt) {
  const plan = withAct(base, akt);
  if (!plan.akt?.href || plan.links?.some(item => /^(?:Uchwała|Tekst jednolity|Dokument planu)$/.test(item.label) && safePlanningHref(item.href))) return plan;
  return { ...plan, nowaUchwala: true, links: [...(plan.links ?? []), { label: "Uchwała", href: plan.akt.href }] };
}

function wholeNotes(document, container, whole) {
  if (whole.none) line(document, container, "", "Sprawdzone źródła nie wskazały obowiązującego planu miejscowego na działce.");
  for (const note of parcelPlanNotes(whole)) line(document, container, "", note);
}

// Plan z Rejestru pokazany, zanim odpowiedzą usługi z oznaczeniem terenu. Pełny wynik zastępuje go w całości.
export function renderMpzpPreview(document, container, { plans, whole }) {
  const shown = whole ? wholePlans(whole) : inForceFirst(shownPlans(plans));
  container.replaceChildren();
  planRows(document, container, shown);
  if (whole) wholeNotes(document, container, whole);
  for (const item of shown.flatMap(plan => plan.links ?? [])) link(document, container, item.label === "Uchwała" ? "Otwórz uchwałę" : item.label, item.href);
}

// Drugie wywołanie, z polem „whole”, dopisuje plany z całej działki bez ruszania rysunku i wpisanych pól.
export function renderMpzp(document, container, data) {
  const whole = data?.whole;
  if (whole) {
    const list = container.querySelector("div.dzialki-mpzp-plans");
    (list ?? container).replaceChildren();
    if (list) {
      const shown = wholePlans(whole);
      planRows(document, list, shown);
      wholeNotes(document, list, whole);
      const added = shown.filter(plan => plan.nowaUchwala);
      for (const { akt } of added) link(document, list, added.length > 1 && akt.nr ? "Otwórz uchwałę " + akt.nr : "Otwórz uchwałę", akt.href);
      for (const plan of shown) if (plan.innaCzesc) for (const item of plan.links ?? []) link(document, list, item.label, item.href);
      return true;
    }
  }
  const plans = whole ? wholePlans(whole) : Array.isArray(data?.plans) ? shownPlans(data.plans.filter(Boolean)) : [];
  const details = data?.mpzp;
  if (!plans.length && !details) {
    drawnSymbol(document, container, data, false);
    // Przy komplecie odpowiedzi to samo mówi już zdanie nad rysunkiem.
    if (data?.municipalEmpty && data.incomplete) line(document, container, "", "Gminny WMS nie wskazał planu w klikniętym punkcie.", true);
    if (whole) wholeNotes(document, container, whole);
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
  for (const zone of pointZones) line(document, container, data.elsewhere ? "Oznaczenie w innej części działki" : "Oznaczenie w punkcie", zone);
  for (const zone of parcelZones) line(document, container, "Oznaczenie zwrócone dla działki", zone);
  const zoneKnown = pointZones.size || parcelZones.size;
  const typed = !zoneKnown || planSymbolText(data.parcelId) ? drawnSymbol(document, container, data, true) : null;
  if (!zoneKnown && !typed?.drawn) {
    line(document, container, "", "Dotychczasowe źródła nie zwróciły oznaczenia terenu.", true);
  }
  wrosipPlanDetails(document, container, data.countyInfoUrl);
  if (plans.length) {
    const list = document.createElement("div");
    list.className = "dzialki-mpzp-plans";
    if (data.elsewhere && !whole) line(document, list, "", "Plan odczytany w innej części działki niż kliknięty punkt.");
    planRows(document, list, plans);
    if (whole) wholeNotes(document, list, whole);
    container.append(list);
  }
  for (const plan of plans) {
    if (Array.isArray(plan.links)) links.push(...plan.links.map(item => ({ ...item, act: plan.uchwala || actFromTitle(plan.tytul) })));
  }
  if (details) {
    if (!plans.length) planName(document, container, details.nazwaAktu);
    line(document, container, "Uchwała nr", details.numerUchwaly);
    line(document, container, "Data uchwały", details.dataUchwaly);
    for (const [key, label] of [["legenda", "Legenda"], ["uchwala", "Uchwała"], ["rysunek", "Rysunek"], ["gml", "GML"]]) {
      links.push({ label, href: details.linki?.[key], act: details.numerUchwaly || actFromTitle(details.nazwaAktu) });
    }
  }
  // Uchwała stoi przy polu na opis, bo z niej pochodzi znaczenie oznaczenia.
  // „Dokument planu” bywa stroną gminy, dlatego zachowuje nazwę ze źródła.
  const names = { "Uchwała": "Otwórz uchwałę", "Dokument planu": "Dokument planu" };
  const acts = typed && !typed.form.hidden ? links.filter(item => names[item.label] && safePlanningHref(item.href)) : [];
  const opened = new Map();
  for (const item of acts) {
    const href = safePlanningHref(item.href);
    if (!opened.has(href) || item.label === "Uchwała") opened.set(href, item);
  }
  if (opened.size) {
    const row = document.createElement("div");
    for (const [href, { label, act }] of opened) {
      const name = opened.size > 1 && act ? act.replace(/^uchwała\s+(?:nr\s+)?/i, "") : "";
      link(document, row, names[label] + (name && (/\s/.test(name) ? " – " : " ") + name), href);
    }
    typed.form.append(row);
  }
  for (const item of links) if (!acts.includes(item)) link(document, container, item.label, item.href);
  return true;
}

// Drugie wywołanie, z polem „wholeParcel”, pokazuje wszystkie strefy na działce zamiast jednej z klikniętego punktu.
export function renderAdoptedPog(document, container, data) {
  const whole = data?.wholeParcel;
  if (whole !== undefined) container.replaceChildren();
  const zones = (data?.zones ?? []).filter(zone => !whole || !isEdge(zone));
  const cancelled = data?.plan?.uniewaznienie;
  if (cancelled) {
    line(document, container, "Uwaga", cancelledText(cancelled));
    link(document, container, "Dokument o nieważności uchwały", cancelled.legalUrl);
  }
  for (const zone of zones) {
    line(document, container, "POG – strefa", zone.oznaczenie);
    line(document, container, "", lowered(zone.nazwa));
    if (whole) line(document, container, "Udział", zoneShare(zone, zones) + (zone.atPoint && (isFragment(zone) || zones.filter(item => !isFragment(item)).length > 1) ? ", razem z klikniętym punktem" : ""));
    for (const [key, label] of [["maksWysokoscZabudowy", "Maks. wysokość zabudowy"], ["maksNadziemnaIntensywnoscZabudowy", "Maks. intensywność zabudowy"],
      ["maksUdzialPowierzchniZabudowy", "Maks. udział powierzchni zabudowy"], ["minUdzialPowierzchniBiologicznieCzynnej", "Min. udział powierzchni biologicznie czynnej"]]) line(document, container, label, limitText(key, zone[key]));
    if (!whole || !isFragment(zone)) for (const [key, label] of [["profilPodstawowy", "Profil podstawowy"], ["profilDodatkowy", "Profil dodatkowy"]]) line(document, container, label, lowered(zone[key])?.replace(/,(?=\S)/g, ", "));
  }
  if (whole === false && zones.length) line(document, container, "", "Odczyt tylko w klikniętym punkcie.");
  if (whole) for (const note of zoneNotes(data.zones)) line(document, container, "", note);
  if (whole && data.wholeInfill) for (const note of infillLines(data)) line(document, container, "", note);
  else if (data?.infill?.length) line(document, container, "Obszar uzupełnienia zabudowy", data.infill.join(", "));
  else if (data?.infill && data.zones?.length) line(document, container, "Obszar uzupełnienia zabudowy", "źródło nie wskazało takiego obszaru w tym punkcie");
  if (data?.plan) {
    line(document, container, "", titleText(data.plan.tytul) || "Plan ogólny");
    line(document, container, cancelled ? "Wejście w życie wg uchwały" : "Wejście w życie", data.plan.wejscieWZycie);
    line(document, container, "", data.plan.uwagaDaty);
    line(document, container, "Uchwała", data.plan.nrUchwaly);
    line(document, container, "Data uchwały", data.plan.dataUchwaly);
    line(document, container, "Data publikacji", data.plan.dataPublikacji);
    if (!data.plan.wejscieWZycie) line(document, container, "Wersja danych od", data.plan.wersjaOd ?? data.plan.obowiazujeOd);
    line(document, container, "Status", lowered(data.plan.status));
    line(document, container, "", data.plan.uwagaStatusu);
    link(document, container, "Rejestr Urbanistyczny", data.plan.href);
    link(document, container, "Uchwała w Dzienniku Urzędowym", data.plan.legalUrl);
    link(document, container, "Dane planu w BIP", data.plan.sourceUrl);
  }
  line(document, container, "Źródło", data?.source);
  if (data?.niewaznoscNieznana) line(document, container, "", "Czy uchwały nie unieważniono, sprawdź w dzienniku urzędowym.", true);
  return Boolean(data?.zones?.length || data?.plan);
}

export function renderDraftPog(document, container, records) {
  for (const record of records ?? []) {
    line(document, container, "Projektowany POG – strefa", [record.Oznaczenie || record.Symbol || "strefa", record.Nazwa].filter(Boolean).join(" – "));
    for (const label of ["Symbol", "Status", "Profil podstawowy", "Profil dodatkowy", "Maksymalna wysokość zabudowy", "Minimalny udział powierzchni biologicznie czynnej", "Obowiązuje od"]) line(document, container, label === "Obowiązuje od" ? "Wersja danych od" : label, record[label]);
  }
  return Boolean(records?.length);
}

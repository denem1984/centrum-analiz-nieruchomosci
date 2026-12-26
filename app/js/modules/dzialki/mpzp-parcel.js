// Wszystkie plany miejscowe na działce i ich udział w jej powierzchni. Granice pochodzą na żywo z usługi gminy albo z Rejestru Urbanistycznego.
import { registryUrl } from "./mpzp-municipal.js";
import { citySource, planningCommune } from "./mpzp-local-sources.js";
import { loadCityPlans } from "./mpzp-city.js";
import { addPlanActs, planActId } from "./mpzp-acts.js";
import { GENERIC_TITLE, plainText } from "./mpzp-point-info.js";
import { MPZP_RU_WFS, mpzpStage, planningRequest } from "./planning-services.js";
import { lowered, polishToday, readRuPages, titleText } from "./pog-acts.js";
import { pogStatusLayer } from "./planning-pog.js";
import { interiorPoint } from "./egib.js";
import { EDGE, isFragment, isShown, parcelFrame, percent, posRings, ringsContain, RU_CRS, squareMetres } from "./pog-parcel.js";

// iGeoMap też ma granice planów, ale po przekroczeniu limitu zapytań blokuje łącze na długo, dlatego nie jest tu używany (D163).
const GISON = /^https:\/\/administracja\.gison\.pl\/zasiegi_mpzp_wfs_nazwa\/[\w-]+$/;

export function planAreaEndpoint(registry, code) {
  if (!Array.isArray(registry?.data)) throw new Error("Nieprawidłowa odpowiedź spisu usług.");
  const addresses = registry.data.filter(row => row.teryt?.split("_")[0] === code && /MPZP/i.test(row.zbior ?? "")).flatMap(row => row.uslugi?.pobierania ?? [])
    .map(address => String(address).trim().replace(/^WFS\s*=\s*/i, "").replace(/^http:/i, "https:").replace(/\/?(?:\?.*)?$/, ""));
  return addresses.find(address => GISON.test(address)) ?? null;
}

// Bez podanej usługi gminy adres prowadzi do Rejestru.
export function buildPlanAreaUrl([west, south, east, north], endpoint) {
  if (![west, south, east, north].every(Number.isFinite)) throw new TypeError("Nieprawidłowy zasięg działki.");
  if (endpoint && !GISON.test(endpoint)) throw new TypeError("Nieznana usługa planów gminy.");
  const crs = endpoint ? "urn:ogc:def:crs:EPSG::2180" : RU_CRS;
  return (endpoint ?? MPZP_RU_WFS) + "?" + new URLSearchParams({ SERVICE: "WFS", VERSION: "2.0.0", REQUEST: "GetFeature",
    TYPENAMES: endpoint ? "ms:app.AktPlanowaniaPrzestrzennego.MPZP" : "app-mpzp:AktPlanowaniaPrzestrzennego", SRSNAME: crs,
    BBOX: [south, west, north, east].map(value => value.toFixed(2)).join(",") + "," + crs });
}

const DATE = /^\d{4}-\d\d-\d\d/;
export function parsePlanAreas(xml, today = polishToday()) {
  return [...xml.matchAll(/<wfs:member\b[^>]*>([\s\S]*?)<\/wfs:member>/g)].map(([, member]) => {
    // Podkład mapowy ma własną datę, która nie jest datą uchwały.
    const item = member.replace(/<([\w-]+:mapaPodkladowa)\b[^>]*>[\s\S]*?<\/\1>/g, "");
    // Niektóre gminy kodują znaki w tytule dwukrotnie.
    const get = name => plainText(plainText(item.match(new RegExp("<[\\w-]+:" + name + "(?:\\s[^>]*)?>([^<]*)<", "i"))?.[1] ?? "")).replace(/\s+/g, " ") || undefined;
    const date = name => get(name)?.match(DATE)?.[0];
    const status = get("status") ?? item.match(/<[\w-]+:status\s[^>]*xlink:title="([^"]*)"/i)?.[1];
    const link = item.match(/<[\w-]+:status\s[^>]*xlink:href="([^"]*)"/i)?.[1];
    const layer = pogStatusLayer(link) ?? pogStatusLayer(status);
    const etap = mpzpStage(layer === "pogDraftRu" ? "w opracowaniu" : layer === "pogPending" ? "w trakcie przyjmowania" : status);
    const from = date("obowiazujeOd"), end = date("obowiazujeDo");
    const ruId = item.match(/<app-mpzp:AktPlanowaniaPrzestrzennego\b[^>]*gml:id="([^"]+)"/)?.[1], dokument = ruId && planActId(item);
    return { tytul: get("tytul"), uchwala: get("numeruchwaly"), data: date("data"), status, ...(etap ? { etap } : {}), ...(ruId ? { ruId } : {}), ...(dokument ? { dokument } : {}),
      // Rejestr podaje w tym polu datę wersji danych, a nie wejścia planu w życie.
      ...(etap || /<app-mpzp:/.test(item) ? { wersjaOd: from } : { obowiazujeOd: from }),
      commune: item.match(/gml:id="[^"]*_(\d{6})-MPZP_/)?.[1], rings: posRings(item),
      ended: Boolean(date("koniecWersjiObiektu") || end && end < today || /\/obsolete$/.test(link ?? "") || /nieobowi|uchylon|archiw|nieaktual/i.test(status ?? "")) };
  });
}

// Jeden uszkodzony wpis sprawia, że Rejestr odrzuca całe zapytanie (Kobierzyce). Pozostałe plany wydaje pojedynczo.
const MAX_SINGLE = 10;
export async function readRegister(url, options) {
  try { return { pages: await readRuPages(url, options), skipped: 0 }; } catch (error) {
    options.signal?.throwIfAborted();
    if (error.status !== 400) throw error;
    const count = Number(/\bnumberMatched="(\d+)"/.exec(await planningRequest(url + "&RESULTTYPE=hits", { ...options, format: "text" }))?.[1]);
    if (!(count > 1 && count <= MAX_SINGLE)) throw error;
    const pages = [];
    let skipped = 0;
    for (let i = 0; i < count; i++) {
      try { pages.push(await planningRequest(url + "&COUNT=1&STARTINDEX=" + i, { ...options, format: "text" })); }
      catch (single) { options.signal?.throwIfAborted(); if (single.status !== 400) throw single; skipped++; }
    }
    return { pages, skipped };
  }
}

// Plan obowiązujący na całej działce. Inne źródła i punkty niczego już nie dodadzą.
export const coversParcel = plans => plans.some(plan => !plan.etap && plan.udzial > 0.995);

// Zwraca null, gdy działki nie da się sprawdzić w całości. „complete” znaczy, że odpowiedziała usługa gminy.
export async function loadParcelMpzp({ geometry, point, parcelId, signal, fetchImpl, retryDelay = 3000, loadProjection }) {
  const code = planningCommune(parcelId.slice(0, 6)), options = { signal, fetchImpl, retryDelay };
  const { box, share, project } = await parcelFrame(geometry, loadProjection);
  signal?.throwIfAborted();
  const place = point && project([point.lng, point.lat]);
  let skipped = 0;
  const read = async endpoint => {
    const url = buildPlanAreaUrl(box, endpoint);
    const found = endpoint ? { pages: await readRuPages(url, options), skipped: 0 } : await readRegister(url, options);
    skipped = found.skipped;
    // Na granicy gmin Rejestr zwraca też plany sąsiedniej gminy.
    return measured(found.pages.flatMap(xml => parsePlanAreas(xml)).filter(({ ended, commune }) => !ended && (endpoint || !commune || commune === code)));
  };
  const measured = items => {
    const groups = new Map();
    for (const { rings, ended: _ended, commune: _commune, ruId, ...plan } of items) {
      // W Rejestrze różne plany jednej gminy miewają ten sam tytuł, np. w Skierniewicach. Rozróżnia je dokument.
      const key = JSON.stringify([plan.tytul, plan.uchwala, plan.data, plan.obowiazujeOd, plan.etap, plan.dokument]);
      if (!groups.has(key)) groups.set(key, { plan: ruId ? { ...plan, ruIds: [] } : plan, parts: [] });
      groups.get(key).parts.push(rings);
      if (ruId) groups.get(key).plan.ruIds.push(ruId);
    }
    return [...groups.values()].map(({ plan, parts }) => ({ ...plan, parts, ...share.measure(...parts), atPoint: Boolean(place && parts.some(rings => ringsContain(rings, place))) })).filter(isShown);
  };
  let local = null, failed = false, onlyRegister = false;
  const city = citySource(code)?.server ? citySource(code) : null;
  if (city) {
    try { local = measured(await loadCityPlans(city, box, url => planningRequest(url, options))); } catch { signal?.throwIfAborted(); failed = true; }
  } else try {
    const endpoint = planAreaEndpoint(await planningRequest(registryUrl(code, "MPZP", "pobierania"), options), code);
    if (endpoint) local = await read(endpoint);
  } catch (error) { signal?.throwIfAborted(); if (error.status !== 404) failed = true; }
  let plans = local ?? [];
  // Rejestr uzupełnia projekty oraz gminy bez własnej usługi z granicami. Nie zna wszystkich planów, więc sam nie rozstrzyga o ich braku.
  // Miasto z własnym serwerem podało już także projekty.
  if (!(city && local) && !plans.some(plan => !plan.etap && plan.udzial >= EDGE)) {
    try { plans = [...plans, ...(await read()).filter(plan => !plans.some(other => samePlan(other, plan)))]; } catch { signal?.throwIfAborted(); skipped = 1; }
  }
  if (skipped && !coversParcel(plans)) { onlyRegister = !failed; failed = true; }
  plans.sort((a, b) => Boolean(a.etap) - Boolean(b.etap) || (Math.abs(b.udzial - a.udzial) > 0.005 ? b.udzial - a.udzial : (b.obowiazujeOd ?? "").localeCompare(a.obowiazujeOd ?? "")));
  const main = plans.filter(plan => !plan.etap);
  const rest = local && main.some(plan => plan.udzial >= EDGE) ? 1 - share(...main.flatMap(plan => plan.parts)) : 0;
  return { plans: await addPlanActs(plans.map(({ parts, ...plan }) => plan), options), rest, complete: Boolean(local), failed, ...(onlyRegister ? { onlyRegister } : {}) };
}

const flat = value => String(value ?? "").trim().replace(/\s+/g, " ").toLocaleLowerCase("pl");
// „XXVIII/173/01”, „173/XXVIII/2001” i „XXVIII.173.2001” to ta sama uchwała.
export function resolutionKey(text) {
  for (const [number] of String(text ?? "").toUpperCase().matchAll(/(?<![\p{L}\d])(?:[IVXLCDM]+|\d+)(?:\s?[/.]\s?(?:[IVXLCDM]+|\d+)){1,3}(?![\p{L}\d])/gu)) {
    const parts = number.split(/\s?[/.]\s?/), roman = parts.find(part => /\D/.test(part));
    let digits = parts.filter(part => /^\d+$/.test(part) && !/^(?:19|20)\d\d$/.test(part));
    if (digits.length > 1 && /^\d\d$/.test(parts.at(-1))) digits = digits.slice(0, -1);
    if (roman && digits.length) return roman + "/" + digits.map(Number).join("/");
  }
  return "";
}
const resolution = plan => resolutionKey(plan.uchwala) || resolutionKey(plan.tytul);
const differs = (a, b) => Boolean(a && b && a !== b);
const contradicts = (a, b) => Boolean(a.etap) !== Boolean(b.etap) || differs(resolution(a), resolution(b)) || differs(a.data?.match(DATE)?.[0], b.data?.match(DATE)?.[0]);
export function samePlan(a, b) {
  if (Boolean(a.etap) !== Boolean(b.etap)) return false;
  if (resolution(a) && resolution(a) === resolution(b)) return true;
  return Boolean(a.tytul) && flat(a.tytul) !== flat(GENERIC_TITLE) && flat(a.tytul) === flat(b.tytul) && !contradicts(a, b);
}

// Uchwała z Rejestru uzupełnia opis planu. Gdy inne źródło podało inny numer, zostaje przy nim samo.
export function withAct(plan, akt) {
  if (!akt || differs(resolutionKey(plan.uchwala), resolutionKey(akt.nr))) return plan;
  // Dokument bez numeru w tytule dostaje w opisie numer podany przez gminę.
  const opis = !akt.nr && plan.uchwala ? "Treść uchwały " + plan.uchwala : akt.opis;
  return { ...plan, uchwala: plan.uchwala || akt.nr, akt: { ...akt, opis } };
}

// Odczyt w punkcie podaje przeznaczenie terenu, a granice podają udział. Ten sam plan z obu źródeł daje jeden wpis.
export function mergeParcelPlans(allPlans, areas) {
  const pointPlans = allPlans.filter(plan => !plan.innaCzesc);
  const plans = areas.plans.map(plan => ({ ...plan, zones: [] })), alone = [];
  const join = (plan, other) => { plan.read ??= other; plan.uchwala ||= other.uchwala; plan.data ||= other.data; plan.obowiazujeOd ||= other.obowiazujeOd; if (other.zmiany) plan.zmiany ??= other.zmiany; if (other.zone && !plan.zones.includes(other.zone)) plan.zones.push(other.zone); addZones(plan, other); };
  const addZones = (plan, other) => { if (other.inneStrefy) plan.inneStrefy = [...new Set([...(plan.inneStrefy ?? []), ...other.inneStrefy])]; };
  // Numer uchwały z Rejestru łączy wpisy tego samego planu, choć gmina i Rejestr podają różne tytuły.
  const byRegister = other => {
    const number = other.etap ? "" : resolution(other), byAct = item => number && resolutionKey(item.akt?.nr) === number;
    return plans.find(item => other.ruId && item.ruIds?.includes(other.ruId)) ?? plans.find(item => item.atPoint && byAct(item)) ?? plans.find(byAct);
  };
  for (const other of pointPlans) {
    const plan = byRegister(other) ?? plans.find(item => item.atPoint && samePlan(item, other)) ?? plans.find(item => samePlan(item, other));
    if (plan) join(plan, other); else alone.push(other);
  }
  // Gdy po obu stronach zostaje w punkcie jeden plan i nic się nie różni, to ten sam plan pod inną nazwą.
  const free = plans.filter(plan => plan.atPoint && !plan.read);
  const single = alone.length === 1 && free.length === 1 && !contradicts(free[0], alone[0]);
  if (single) join(free[0], alone[0]);
  const others = single ? [] : alone;
  // Plan z dodatkowego punktu działki dochodzi osobno, chyba że podały go już granice.
  for (const other of allPlans) {
    if (!other.innaCzesc) continue;
    const plan = byRegister(other) ?? plans.find(item => samePlan(item, other) || item.read && samePlan(item.read, other));
    if (plan) addZones(plan, other); else others.push(other);
  }
  return { plans: plans.map(({ atPoint, zones, akt, ...plan }) => ({ ...withAct(plan, akt), zone: zones.join("; ") })), alone: others };
}

// Tylko do wyświetlania. Porównywanie planów korzysta z tytułu dokładnie takiego, jaki podało źródło.
export function planTitle(value) {
  const title = titleText(String(value ?? "").replace(/\s+/g, " "));
  return /^m\.?p\.?z\.?p/.test(title) ? title : title.replace(/^\p{Ll}/u, letter => letter.toLocaleUpperCase("pl"));
}

// Niektóre gminy podają w usłudze planów także mapę sieci. Bez uchwały i dokumentu nie jest pokazywana obok planu.
const networkMap = plan => /^\s*wod[\s._-]*kan/i.test(plan.tytul ?? "") && !plan.uchwala && !plan.links?.some(item => item?.href);
export const shownPlans = plans => plans.some(plan => !plan.etap && !networkMap(plan)) ? plans.filter(plan => !networkMap(plan)) : plans;

// Najpierw plany obowiązujące, potem projekty.
export const inForceFirst = plans => [...plans.filter(plan => !plan.etap), ...plans.filter(plan => plan.etap)];

export function parcelPlanNotes({ plans, rest }) {
  const lines = [];
  if (rest >= EDGE) lines.push("Pozostała część (" + percent(rest) + "): źródło gminy nie wskazuje planu miejscowego");
  for (const plan of plans) {
    if (!(plan.udzial < EDGE)) continue;
    const fragment = isFragment(plan);
    lines.push((fragment ? "Mały fragment działki w planie: " : "Styk z planem: ") + [plan.etap, planTitle(plan.tytul) || "plan miejscowy", plan.uchwala, plan.obszar && squareMetres(plan.obszar)].filter(Boolean).join(" · ")
      + (fragment ? " (poniżej 1% działki)" : " (poniżej 1% działki, może wynikać z niedokładności granic)"));
  }
  return lines;
}

export const readScope = plan => plan.punkty ? "wskazany w " + plan.punkty + " z " + plan.punktow + " sprawdzonych punktów działki" : "odczyt w jednym punkcie działki";
export const otherZones = plan => plan.inneStrefy?.length ? "w innej części działki: " + plan.inneStrefy.join("; ") : "";

export const changesText = plan => (plan.zmiany ?? []).map(({ nazwa, akty }) => nazwa.replace(/^\p{Lu}/u, letter => letter.toLocaleLowerCase("pl")) + " " + akty.map(act => act.nr).join(", ")).join(" · ");

export function parcelPlanLines({ plans, alone, rest }) {
  const line = plan => [plan.etap ? plan.etap + ": " + (planTitle(plan.tytul) || "plan miejscowy") : planTitle(plan.tytul) || "Plan miejscowy",
    plan.uchwala && !(plan.tytul ?? "").includes(plan.uchwala) && "uchwała " + plan.uchwala.replace(/^uchwała\s+(?:nr\s+)?/i, ""),
    !plan.etap && lowered(plan.status), changesText(plan), plan.obowiazujeOd ? "obowiązuje od " + plan.obowiazujeOd : plan.data ? "z dnia " + plan.data : plan.wersjaOd && "wersja danych od " + plan.wersjaOd,
    plan.udzial === undefined ? readScope(plan) : percent(plan.udzial), plan.zone && "W punkcie: " + plan.zone, otherZones(plan)].filter(Boolean).join(" · ");
  return [...inForceFirst(shownPlans([...plans.filter(plan => plan.udzial >= EDGE), ...alone])).flatMap(plan => plan.akt?.href ? [line(plan), plan.akt.opis] : [line(plan)]), ...parcelPlanNotes({ plans, rest })];
}

const planInForce = plans => plans.some(plan => !plan.etap);
// Granice planów nie są znane dla każdej gminy, więc bez planu w klikniętym punkcie okienko pyta też o ten sam punkt co raport.
export async function readParcelPoint(point, geometry, read) {
  const result = await read(point);
  const inside = geometry && !planInForce(result.plans) ? interiorPoint(geometry) : null;
  if (!inside) return { ...result, point };
  const other = { lng: inside[0], lat: inside[1] }, found = await read(other);
  if (!planInForce(found.plans)) return { ...result, point };
  return { ...found, point: other, elsewhere: true, plans: [...found.plans, ...result.plans.filter(plan => !found.plans.some(item => samePlan(item, plan)))] };
}

// Dokłada do odczytu z punktu plany z całej działki. Zwraca null, gdy granice niczego nie zmieniają.
export async function addParcelPlans(read, { readPoints, loadAreas = loadParcelMpzp, ...request }) {
  const areas = await loadAreas({ ...request, point: read.point }).catch(() => { request.signal?.throwIfAborted(); return { plans: [], failed: true }; });
  const points = await readPoints?.({ ...request, point: read.point, plans: read.plans, detailsFailed: read.detailsFailed, areas });
  const result = points ? { ...read, plans: points.plans } : read;
  const covering = areas.plans.filter(plan => plan.udzial >= EDGE), known = planInForce(result.plans) || result.mpzp;
  // Usługa gminy sprawdziła całą działkę, więc awaria odczytu krajowego w punkcie nie podważa wyniku.
  const checked = areas.complete && !areas.failed;
  const incomplete = planInForce(covering) || checked ? Boolean(result.detailsFailed) : result.incomplete;
  if (covering.length || !result.plans.length && !result.mpzp && areas.plans.some(isFragment)) {
    const none = checked && !incomplete && !known && !planInForce(areas.plans.filter(plan => plan.udzial >= EDGE || isFragment(plan)));
    return { ...result, whole: { ...mergeParcelPlans(result.plans, areas), rest: areas.rest, none }, incomplete };
  }
  // Komplet punktów zastępuje granice, których nie udało się odczytać.
  if (points && !points.full && areas.failed && !known) return { ...result, incomplete: true };
  if (points && planInForce(result.plans)) return { ...result, whole: { plans: [], alone: result.plans, rest: 0 } };
  if (points) return { ...result, emptyText: "Źródła nie podały planu miejscowego w " + points.count + " sprawdzonych punktach działki, ale może go pokazywać rysunek na mapie." };
  if (checked && !incomplete && !known) return { ...result, incomplete, emptyText: "Sprawdzone źródła nie wskazały obowiązującego planu miejscowego na działce." };
  if (result.incomplete && !incomplete) return { ...result, incomplete };
  return areas.failed && !known && !result.incomplete ? { ...result, incomplete: true } : null;
}

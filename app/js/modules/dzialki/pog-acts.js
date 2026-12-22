// Uchwały o planach ogólnych: wykaz przygotowany z dzienników wojewódzkich i Rejestru Urbanistycznego,
// a dla planów spoza wykazu dokumenty podane przez sam Rejestr.
import { planningRequest, POG_RU_WFS } from "./planning-services.js";

const ACTS = new URL("../../../data/pog/", import.meta.url);
const DATE = /^\d{4}-\d\d-\d\d$/;

export function polishToday() {
  const parts = new Intl.DateTimeFormat("en", {
    timeZone: "Europe/Warsaw", year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(new Date());
  const get = type => parts.find(part => part.type === type).value;
  return [get("year"), get("month"), get("day")].join("-");
}

export const cancelledText = ({ tytul, zakres, opis }) => "stwierdzono nieważność uchwały o planie ogólnym "
  + (zakres === "całość" ? "w całości" : zakres === "część" ? opis ? "w części (" + opis + ")" : "w części – zakres sprawdź w dokumencie" : "– zakres sprawdź w dokumencie") + ": " + tytul;

const files = new Map();
function actsFile(region, fetchImpl) {
  // Plik jest wspólny dla województwa, więc przerwanie jednego zapytania nie może przerwać pozostałych.
  if (fetchImpl !== globalThis.fetch) return planningRequest(new URL("uchwaly-" + region + ".json", ACTS).href, { fetchImpl });
  if (!files.has(region)) {
    const job = planningRequest(new URL("uchwaly-" + region + ".json", ACTS).href);
    files.set(region, job);
    job.catch(() => files.delete(region));
  }
  return files.get(region);
}

// Zwraca { act, igeomap, zones }: act to null, gdy wykaz nie zna uchwały. Nie oznacza to, że gmina nie ma planu.
// zones oznacza, że aplikacja ma kopię stref z GML ogłoszonego razem z tą uchwałą.
export async function pogActs(teryt, { signal, fetchImpl = globalThis.fetch } = {}) {
  if (!/^\d{6}$/.test(teryt ?? "")) return { act: null, igeomap: false, zones: false };
  const data = await actsFile(teryt.slice(0, 2), fetchImpl);
  signal?.throwIfAborted();
  const row = data?.gminy?.[teryt];
  const act = row?.nr ? {
    tytul: row.t, nrUchwaly: row.nr, dataUchwaly: row.d, dataPublikacji: row.p, wejscieWZycie: row.w,
    uwagaDaty: row.uw, legalUrl: row.l, uniewaznienie: row.un ? { tytul: row.un.t, data: row.un.d, legalUrl: row.un.l, zakres: row.un.z,
      ...(row.un.o ? { opis: row.un.o, teryt } : {}) } : undefined,
  } : null;
  return { act, igeomap: Boolean(row?.g), zones: Boolean(row?.s) };
}

export const noZoneText = act => isCancelled(act) && act.uniewaznienie.zakres === "całość"
  ? "Strefy nie podano, bo unieważniono całą uchwałę." : null;

// Nieważność samej części uchwały nie usuwa planu w pozostałym zakresie.
export const isCancelled = act => Boolean(act?.uniewaznienie && act.uniewaznienie.zakres !== "część");
export const actLayer = (act, today = polishToday()) => !act ? null : isCancelled(act) ? "pogAdopted"
  : act.wejscieWZycie && act.wejscieWZycie > today ? "pogPending" : "pogAdopted";

const NAMESPACES = 'xmlns:fes="http://www.opengis.net/fes/2.0" xmlns:app-pog="https://www.gov.pl/static/zagospodarowanieprzestrzenne/schemas/app/3.0"';
export function buildRuActsUrl(planId) {
  // „PL.ZIPPZP.10610_286201-POG_1POG_…” należy do przestrzeni nazw „PL.ZIPPZP.10610/286201-POG”.
  const match = /^(PL\.ZIPPZP\.\d+)_(\d{6}-POG)_/.exec(planId ?? "");
  if (!match) return null;
  return POG_RU_WFS + "?" + new URLSearchParams({
    service: "WFS", version: "2.0.0", request: "GetFeature", typeNames: "app-pog:DokumentFormalny",
    filter: "<fes:Filter " + NAMESPACES + "><fes:PropertyIsEqualTo><fes:ValueReference>app-pog:idIIP/app-pog:Identyfikator/app-pog:przestrzenNazw</fes:ValueReference>"
      + "<fes:Literal>" + match[1] + "/" + match[2] + "</fes:Literal></fes:PropertyIsEqualTo></fes:Filter>",
  });
}

export function parseRuActs(xml) {
  if (!/<wfs:FeatureCollection\b/.test(xml)) throw new Error("Nieprawidłowa odpowiedź Rejestru Urbanistycznego.");
  const acts = [];
  for (const [, item] of xml.matchAll(/<app-pog:DokumentFormalny\b[^>]*>([\s\S]*?)<\/app-pog:DokumentFormalny>/g)) {
    const get = name => item.match(new RegExp("<app-pog:" + name + "\\b[^>]*>([^<]*)</app-pog:" + name + ">"))?.[1].trim();
    const title = get("tytul") ?? "", effective = get("dataWejsciaWZycie");
    // Uchwała o przystąpieniu do prac też ma datę wejścia w życie, ale nie jest planem.
    if (/<app-pog:(?:przystapienie|uniewaznia)\b/.test(item) || /prz[ey]st[ąa]pi|nieważno/i.test(title) || !DATE.test(effective ?? "")) continue;
    const published = /codeListValue="publication"/.test(item) ? item.match(/<gco:Date>(\d{4}-\d\d-\d\d)/)?.[1] : undefined;
    const link = get("lacze")?.replaceAll("&amp;", "&");
    acts.push({ wejscieWZycie: effective, dataPublikacji: published, legalUrl: link,
      ...(published && (effective < published || Date.parse(effective) - Date.parse(published) > 200 * 864e5)
        ? { uwagaDaty: "Data z Rejestru wygląda na pomyłkę. Sprawdź ją w uchwale." } : {}) });
  }
  return acts.sort((a, b) => b.wejscieWZycie.localeCompare(a.wejscieWZycie))[0] ?? null;
}

export async function ruAct(planId, options) {
  const url = buildRuActsUrl(planId);
  return url ? parseRuActs(await planningRequest(url, { ...options, format: "text", timeout: 8500 })) : null;
}

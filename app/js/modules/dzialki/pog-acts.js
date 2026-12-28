// Uchwała o planie ogólnym, jej daty i rozstrzygnięcie o nieważności z dokumentów Rejestru Urbanistycznego.
import { planningRequest, POG_RU_WFS } from "./planning-services.js";

const DATE = /^\d{4}-\d\d-\d\d$/;

export function polishToday() {
  const parts = new Intl.DateTimeFormat("en", {
    timeZone: "Europe/Warsaw", year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(new Date());
  const get = type => parts.find(part => part.type === type).value;
  return [get("year"), get("month"), get("day")].join("-");
}

// Rejestr podaje tytuł w punkcie samymi wielkimi literami. Małą literą idą tylko znane słowa. Każde inne uchodzi za nazwę własną,
// więc nazwa gminy nigdy nie traci wielkiej litery.
const TITLE_WORDS = new Set(("plan planu ogólny ogólnego projekt projektu zmiana zmiany zmianie gmina gminy miasto miasta miejskiej wiejskiej miejsko stołecznego m st "
  + "uchwała uchwały uchwalenie uchwalenia uchwalony sprawie rada rady dnia roku r nr część części obszar obszaru granicach administracyjnych województwo województwa "
  + "powiat powiatu miejscowy miejscowego terenu terenów położony położona położone położonych położonego położonej pomiędzy między rejonie rejonu dzielnicy osiedla ulicy ulic ul al os działki działek obręb obrębu obrębie sołectwa miejscowości "
  + "zagospodarowania przestrzennego dla do i na nad o od oraz po pod przy w we z ze").split(" "));
// Skrót bez samogłosek, np. PKP, zostaje wielkimi literami.
const KEPT = /^(?:POG|MPZP|[IVXLCDM]{2,})$/, SHORT = /^[^AEIOUYĄĘÓ]{2,}$/;
export function titleText(value) {
  const title = String(value ?? "").trim();
  if (!title || title !== title.toLocaleUpperCase("pl") || KEPT.test(title)) return title;
  let named = false;
  const written = title.replace(/[^\s-]+/g, (token, at) => {
    if (/\d/.test(token)) { named = false; return token; }
    return token.replace(/\p{L}+/gu, word => {
      const small = word.toLocaleLowerCase("pl");
      if (KEPT.test(word) || SHORT.test(word) && !TITLE_WORDS.has(small)) return word;
      // „Wola Batorska I” kończy się liczbą, a nie spójnikiem.
      if (word === "I" && at + token.length === title.length) return word;
      // „Miasto” po nazwie do niej należy: Nowe Miasto Lubawskie.
      const common = TITLE_WORDS.has(small) && !(named && /^miast[oa]$/.test(small));
      named = !common;
      return common ? small : word[0] + small.slice(1);
    });
  });
  return written.replace(/\p{L}/u, letter => letter.toLocaleUpperCase("pl"));
}

// Rejestr podaje statusy, nazwy stref i profile samymi wielkimi literami.
export const lowered = value => value && value === value.toLocaleUpperCase("pl") ? value.toLocaleLowerCase("pl") : value;

export const cancelledText =({ tytul, zakres }) => "stwierdzono nieważność uchwały o planie ogólnym "
  + (zakres === "całość" ? "w całości" : zakres === "część" ? "w części – zakres sprawdź w dokumencie" : "– zakres sprawdź w dokumencie") + ": " + tytul;

// Nieważność samej części uchwały nie usuwa planu w pozostałym zakresie.
export const isCancelled = plan => Boolean(plan?.uniewaznienie && plan.uniewaznienie.zakres !== "część");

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

// „PL.ZIPPZP.10_998877-POG_2POG_20260924T081834” to wersja planu „2POG” ze zbioru „PL.ZIPPZP.10/998877-POG”.
export const planKey = planId => /_(\d{6}-POG)_(.+)_\d{8}T\d+$/.exec(planId ?? "")?.slice(1).join("/");

// Zbiór gminy może zawierać dokumenty kilku planów, więc odnośnik do innego planu wyklucza dokument.
export function parseRuActs(xml, planId) {
  if (!/<wfs:FeatureCollection\b/.test(xml)) throw new Error("Nieprawidłowa odpowiedź Rejestru Urbanistycznego.");
  const key = planKey(planId), acts = [], cancelled = [];
  for (const [, item] of xml.matchAll(/<app-pog:DokumentFormalny\b[^>]*>([\s\S]*?)<\/app-pog:DokumentFormalny>/g)) {
    const get = name => item.match(new RegExp("<app-pog:" + name + "\\b[^>]*>([^<]*)</app-pog:" + name + ">"))?.[1].trim() || undefined;
    const relation = name => {
      const targets = [...item.matchAll(new RegExp("<app-pog:" + name + "\\b([^>]*)>", "g"))].map(match => match[1]);
      return targets.length > 0 && (!key || targets.some(target => !target.includes("/AktPlanowaniaPrzestrzennego/")
        || new RegExp("/" + key.replace(/[^\w/-]/g, "\\$&") + "(?:/[^\"/]*)?\"").test(target)));
    };
    const title = (get("tytul") ?? "").replace(/\s+/g, " ");
    const links = [...item.matchAll(/<app-pog:lacze>([^<]*)</g)].map(match => match[1].trim().replaceAll("&amp;", "&")).filter(link => link.startsWith("https://"));
    const legalUrl = links.find(link => /legalact|dziennik/i.test(link)) ?? links[0];
    if (/<app-pog:uniewaznia\b/.test(item)) {
      if (relation("uniewaznia")) cancelled.push({ tytul: title || "dokument w Rejestrze Urbanistycznym", legalUrl,
        ...(/w całości/i.test(title) ? { zakres: "całość" } : /w części/i.test(title) ? { zakres: "część" } : {}) });
      continue;
    }
    const adopts = /<app-pog:uchwala\b/.test(item), effective = get("dataWejsciaWZycie");
    if (adopts ? !relation("uchwala")
      // Uchwała o przystąpieniu do prac też ma datę wejścia w życie, ale nie jest planem.
      : /<app-pog:przystapienie\b/.test(item) || /prz[ey]st[ąa]pi|nieważno/i.test(title) || !DATE.test(effective ?? "")) continue;
    const date = type => new RegExp("<gco:Date>(\\d{4}-\\d\\d-\\d\\d)</gco:Date>(?:(?!<gco:Date>)[\\s\\S])*?codeListValue=\"" + type + "\"").exec(item)?.[1];
    const published = date("publication");
    acts.push({ wejscieWZycie: DATE.test(effective ?? "") ? effective : undefined, dataPublikacji: published, dataUchwaly: date("creation"),
      nrUchwaly: title.match(/uchwał\S*\s+nr\s+([^\s,;]+)/i)?.[1], legalUrl,
      ...(published && effective && (effective < published || Date.parse(effective) - Date.parse(published) > 200 * 864e5)
        ? { uwagaDaty: "Data z Rejestru wygląda na pomyłkę. Sprawdź ją w uchwale." } : {}) });
  }
  const act = acts.sort((a, b) => (b.wejscieWZycie ?? "").localeCompare(a.wejscieWZycie ?? ""))[0];
  if (!act && !cancelled.length) return null;
  return { ...Object.fromEntries(Object.entries(act ?? {}).filter(([, value]) => value)), ...(cancelled.length ? { uniewaznienie: cancelled.at(-1) } : {}) };
}

// Rejestr oddaje najwyżej 10 obiektów naraz. Bez kompletu można by przeoczyć rozstrzygnięcie o nieważności.
export async function readRuPages(url, options, maxPages = 8) {
  const pages = [];
  for (let read = 0; pages.length < maxPages;) {
    const xml = await planningRequest(url + (read ? "&STARTINDEX=" + read : ""), { ...options, format: "text" });
    const head = /<wfs:FeatureCollection\b[^>]*>/.exec(xml)?.[0];
    if (!head) throw new Error("Nieprawidłowa odpowiedź usługi WFS.");
    const count = name => Number(new RegExp("\\b" + name + '="(\\d+)"').exec(head)?.[1]);
    pages.push(xml);
    read += count("numberReturned");
    if (!Number.isFinite(read)) throw new Error("Usługa WFS nie podała liczby obiektów.");
    if (read >= count("numberMatched")) return pages;
    // Gdy porcji byłoby za dużo, nie pobieramy na próżno.
    if (count("numberMatched") > count("numberReturned") * maxPages) break;
  }
  throw Object.assign(new Error("Nie pobrano wszystkich obiektów z usługi WFS."), { tooMany: true });
}

export async function ruAct(planId, options) {
  const url = buildRuActsUrl(planId);
  return url ? parseRuActs((await readRuPages(url, options)).join("\n"), planId) : null;
}

// Uchwały o planach miejscowych z Rejestru Urbanistycznego. Plan w Rejestrze wskazuje dokument, a dopiero dokument ma numer uchwały i link do jej treści.
import { MPZP_RU_WFS, planningRequest } from "./planning-services.js";
import { plainText } from "./mpzp-point-info.js";

// Rejestr oddaje najwyżej 10 obiektów naraz.
const MAX = 10;
const NUMBER = "[IVXLCDM\\d]+(?:(?:\\s?/\\s?|\\.)[\\p{L}\\d]+)+";

export function planActId(item) {
  const [, space, name] = /<app-mpzp:dokumentUchwalajacy\s[^>]*xlink:href="[^"]*\/DokumentFormalny\/(PL\.ZIPPZP\.\d+\/\d{6}-MPZP)\/([^",\s]+)"/.exec(item) ?? [];
  return space && space.replace("/", "_") + "_" + plainText(name);
}

export function buildPlanActsUrl(ids) {
  if (!ids.length || ids.length > MAX || !ids.every(id => /^PL\.ZIPPZP\.\d+_\d{6}-MPZP_[^,\s]+$/.test(id))) throw new TypeError("Nieprawidłowy identyfikator uchwały.");
  return MPZP_RU_WFS + "?" + new URLSearchParams({ SERVICE: "WFS", VERSION: "2.0.0", REQUEST: "GetFeature", TYPENAMES: "app-mpzp:DokumentFormalny", RESOURCEID: ids.join(",") });
}

// Liczy się tylko numer stojący zaraz po pierwszym słowie „uchwała”. Dalszy może należeć do uchwały zmienianej.
export function actNumber(title, identifier = "") {
  const first = /uchwał\p{L}*\s*(.*)/isu.exec(title)?.[1] ?? "";
  const number = new RegExp("^(?:nr\\.?\\s*)?(" + NUMBER + ")", "iu").exec(first)?.[1]
    ?? /^\s*([IVXLCDM]+(?:\/[\p{L}\d]+)+)\s*$/u.exec(identifier)?.[1];
  return number?.replace(/\s+/g, "");
}

export function parsePlanActs(xml) {
  if (!/<wfs:FeatureCollection\b/.test(xml)) throw new Error("Nieprawidłowa odpowiedź Rejestru Urbanistycznego.");
  return new Map([...xml.matchAll(/<app-mpzp:DokumentFormalny\b[^>]*gml:id="([^"]+)"[^>]*>([\s\S]*?)<\/app-mpzp:DokumentFormalny>/g)].map(([, id, item]) => {
    const get = name => plainText(new RegExp("<app-mpzp:" + name + "\\b[^>]*>([^<]*)<").exec(item)?.[1] ?? "").trim();
    const links = [...item.matchAll(/<app-mpzp:lacze>([^<]*)</g)].map(match => plainText(match[1]).trim()).filter(link => link.startsWith("https://"));
    return [plainText(id), { nr: actNumber(get("tytul"), get("numerIdentyfikacyjny")), href: links.find(link => /legalact|dziennik/i.test(link)) ?? links[0] }];
  }));
}

// Dopisuje uchwałę do planów, które mają „dokument”. Awaria tego odczytu nie zmienia listy planów.
export async function addPlanActs(plans, { signal, fetchImpl }) {
  const ids = [...new Set(plans.filter(plan => !plan.etap && plan.dokument).map(plan => plan.dokument))].slice(0, MAX);
  let acts = new Map();
  if (ids.length) try {
    acts = parsePlanActs(await planningRequest(buildPlanActsUrl(ids), { signal, fetchImpl, format: "text", timeout: 8000 }));
  } catch { signal?.throwIfAborted(); }
  const used = new Map();
  return plans.map(({ dokument, ...plan }) => {
    const act = plan.etap ? null : acts.get(dokument);
    if (!act?.nr && !act?.href) return plan;
    if (!used.has(dokument)) {
      const name = "Treść uchwały" + (act.nr ? " " + act.nr : ""), same = [...used.values()].filter(item => item.name === name).length;
      used.set(dokument, { name, opis: name + (same ? " (" + (same + 1) + ")" : "") });
    }
    return { ...plan, akt: { ...act, opis: used.get(dokument).opis } };
  });
}

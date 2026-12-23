import { interiorPoint } from "../dzialki/egib.js";
import { planningCommune } from "../dzialki/mpzp-local-sources.js";
import { isCancelled, polishToday, ruAct } from "../dzialki/pog-acts.js";
import { loadRuPlanInfo } from "../dzialki/planning-services.js";
import { parcelPolygons } from "./plot-size.js";
import { planLabel } from "./records.js";

// Strefa obowiązującego planu ogólnego dla działek, przy których rejestr cen nie podaje przeznaczenia.
const ZONES = Object.freeze({
  SW: "zabudowa wielorodzinna", SJ: "zabudowa jednorodzinna", SZ: "zabudowa zagrodowa", SU: "usługi", SH: "handel wielkopowierzchniowy",
  SP: "gospodarcza", SR: "produkcja rolnicza", SI: "infrastruktura", SN: "zieleń i rekreacja", SC: "cmentarze", SG: "górnictwo", SO: "otwarta", SK: "komunikacja",
});

// Filtr łączy wpis z rejestru z odpowiadającą mu strefą.
export const PLAN_GROUPS = Object.freeze({
  single: { label: "zabudowa jednorodzinna", codes: ["budownictwoMieszkanioweJednorodzinne"], zones: ["SJ"] },
  multi: { label: "zabudowa wielorodzinna", codes: ["budownictwoMieszkanioweWielorodzinne"], zones: ["SW"] },
  farmstead: { label: "zabudowa zagrodowa", codes: ["terenZabudowyZagrodowejGospodarstwRolnych"], zones: ["SZ"] },
  services: { label: "usługi i handel", codes: ["terenZabudowyUslugowej", "terenRozmieszczeniaDuzychObiektowHandlowych"], zones: ["SU", "SH"] },
  industry: { label: "produkcja, składy, magazyny", codes: ["terenObiektowProdukcyjnychSkladowIMagazynow"], zones: ["SP"] },
  open: { label: "tereny rolne i leśne", codes: ["terenRolniczy", "las"], zones: ["SO", "SR"] },
  green: { label: "zieleń i rekreacja", codes: ["terenZieleniUrzadzonej", "terenSportuIRekreacji"], zones: ["SN"] },
});

const GROUP_PREFIX = "group:";
export const planGroupOf = value => value?.startsWith(GROUP_PREFIX) ? value.slice(GROUP_PREFIX.length) : "";

const UNKNOWN = new Set(["innyNiewymieniony", "brakMPZPLubWZ"]);
const listed = value => String(value ?? "").split(";").map(code => code.trim()).filter(Boolean);

export const needsPlanZone = row => listed(row.plan_use).every(code => UNKNOWN.has(code));
export const zoneLabel = value => listed(value).map(code => ZONES[code] + " (" + code + ")").join(", ");

// Wpis z rejestru i strefa obok siebie, każde podpisane osobno.
export const planText = row => [planLabel(row?.plan_use), row?.plan_zone && "strefa: " + zoneLabel(row.plan_zone)].filter(Boolean).join(" · ");

export function inPlanGroup(row, group) {
  const { codes, zones } = PLAN_GROUPS[group];
  return needsPlanZone(row) ? listed(row.plan_zone).some(code => zones.includes(code)) : listed(row.plan_use).some(code => codes.includes(code));
}

// Punkt wewnątrz każdej działki z aktu. Bez obrysów wszystkich działek nie ustalamy strefy całej transakcji.
export function parcelPoints(row) {
  const { parcel_count: count, lat, lon } = row, polygons = parcelPolygons(row);
  if (!polygons.length) return (Number(count) || 1) === 1 && lat != null && lon != null ? [{ lat: Number(lat), lng: Number(lon) }] : [];
  const points = polygons.map(coordinates => interiorPoint({ type: "Polygon", coordinates }));
  return points.every(Boolean) ? points.map(([lng, lat]) => ({ lat, lng })) : [];
}

// Plan ogólny obejmuje całą gminę, więc po kilku pustych odpowiedziach nie pytamy o jej kolejne działki.
const EMPTY_LIMIT = 3;

export function createPlanZones({ signal, fetchImpl = globalThis.fetch, today = polishToday() } = {}) {
  const communes = new Map(), acts = new Map();
  const options = { signal, fetchImpl };

  // Rejestr oznacza plan jako wiążący także przed datą wejścia w życie albo po stwierdzeniu nieważności.
  function inForce(plan) {
    if (!plan?.id) return true;
    if (!acts.has(plan.id)) acts.set(plan.id, ruAct(plan.id, options).then(act => !isCancelled(act) && !(act?.wejscieWZycie > today), () => {
      acts.delete(plan.id);
      return true;
    }));
    return acts.get(plan.id);
  }

  // Zwraca kody stref, np. „SJ;SO”, albo pusty tekst, gdy rejestr nie podaje strefy. Błąd usługi zgłasza wyjątkiem.
  return async row => {
    const code = planningCommune(String(row.local_id ?? "").slice(0, 6));
    if (!communes.has(code)) communes.set(code, { covered: false, empty: 0 });
    const commune = communes.get(code), found = new Set();
    for (const point of parcelPoints(row)) {
      if (!commune.covered && commune.empty >= EMPTY_LIMIT) return "";
      const { plan, zones } = await loadRuPlanInfo("pog", point, { ...options, layerId: "pogAdopted" });
      if (!plan && !zones.length) { commune.empty++; continue; }
      commune.covered = true;
      if (!await inForce(plan)) return "";
      for (const { oznaczenie } of zones) {
        const zone = /^\d*([A-Z]{2})/.exec(oznaczenie)?.[1];
        if (Object.hasOwn(ZONES, zone ?? "")) found.add(zone);
      }
    }
    return [...found].join(";");
  };
}

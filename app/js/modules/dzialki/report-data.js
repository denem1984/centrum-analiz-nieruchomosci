import { parcelParts } from "../../location/shared.js";
import { buildMapClickFeatureInfoUrl } from "./egib-layers.js";
import { MPZP_LEGEND } from "./report-pdf.js";
import { areaInMetres, parseKiegFeatureInfo, readKiegParcelId, interiorPoint, parcelContainsPoint } from "./egib.js";
import { buildingAddress, CLIMATE_HAZARDS, CLIMATE_SCOPE, climateRows, energyRows } from "../../location/property-verification.js";
import { createSearchApi, resolveParcelAdministrativeNames } from "./search.js";
import { loadMpzp, planningRequest, PLANNING_LAYERS } from "./planning-services.js";
import { loadPogReport, pogReport } from "./pog-info.js";
import { changesText, inForceFirst, loadParcelMpzp, mergeParcelPlans, otherZones, parcelPlanLines, planTitle, readScope, samePlan, shownPlans } from "./mpzp-parcel.js";
import { loadParcelPoints } from "./mpzp-points.js";
import { EDGE, isFragment } from "./pog-parcel.js";
import { lowered } from "./pog-acts.js";
import { MPZP_FIELD, NO_ZONE_NOTICE } from "./mpzp-symbol.js";
import { BASE_LAYER_OPTIONS } from "./layers-base.js";
import { withBialystokGroup } from "./bialystok-group.js";
import { cityOwnership } from "./city-ownership.js";
import { KIUT_LEGEND, RWDZ_LEGEND, OWNERSHIP_LEGEND, THEMATIC_LAYERS } from "./thematic-services.js";
import { measureGeometry } from "./map-tools.js";
import { SLOPE_CLASSES, SLOPE_LABEL } from "./terrain-data.js";

export const EGiB_LABELS = { numbers: "Numery działek (EGiB)", parcels: "Kontury działek (EGiB)", buildings: "Kontury budynków (EGiB)" };
const POG_SYMBOLS = [
  ["SW", "wielofunkcyjna z zabudową mieszkaniową wielorodzinną"],
  ["SJ", "wielofunkcyjna z zabudową mieszkaniową jednorodzinną"],
  ["SZ", "wielofunkcyjna z zabudową zagrodową"],
  ["SU", "usługowa"],
  ["SH", "handlu wielkopowierzchniowego"],
  ["SP", "gospodarcza"],
  ["SR", "produkcji rolniczej"],
  ["SI", "infrastrukturalna"],
  ["SN", "zieleni i rekreacji"],
  ["SC", "cmentarzy"],
  ["SG", "górnictwa"],
  ["SO", "otwarta"],
  ["SK", "komunikacyjna"],
];

export async function collectReportParcel({ selection, point, addressPoint, signal, onEgib, fetchImpl = globalThis.fetch, readPog = loadPogReport, loadProjection }) {
  const api = createSearchApi({ fetchImpl, timeoutMs: 20000, retries: 0 });
  let id = selection?.parcel?.id;
  let xml;
  if (!id) {
    xml = await planningRequest(buildMapClickFeatureInfoUrl(point), { signal, fetchImpl, format: "text" });
    id = readKiegParcelId(xml);
    if (!id) return null;
  }
  const parts = parcelParts(id);
  if (!parts) throw new Error("Nieprawidłowy identyfikator działki.");

  // Działka zaznaczona na mapie ma obrys bez nazw powiatu, gminy i obrębu.
  const named = selection?.countyName && selection.communeName && selection.region?.name;
  const request = selection?.geometry && named ? null : api.parcel(parts.districtId, parts.number, { signal })
    .then(record => record?.id === id ? record : null, () => null);
  const geometry = selection?.geometry ?? (await request)?.geometry;
  signal?.throwIfAborted();
  const center = geometry ? interiorPoint(geometry) : null;
  const position = point ?? (center ? { lat: center[1], lng: center[0] } : null);
  const [egib, planning, general, areas] = await Promise.all([
    selection?.egib ?? (xml ? withBialystokGroup(parseKiegFeatureInfo(xml, id), id, geometry, { signal, fetchImpl })
      : api.egib(id, { signal, mapGeometry: geometry }).catch(() => null)),
    position ? loadMpzp(position, id, { signal, fetchImpl }).catch(() => ({ incomplete: true }))
      : { incomplete: true },
    position ? readPog(position, id, { signal, fetchImpl, geometry }).then(pogReport).catch(() => null) : null,
    geometry ? loadParcelMpzp({ geometry, point: position, parcelId: id, signal, fetchImpl, loadProjection }).catch(() => ({ plans: [], failed: true })) : null,
  ]);
  const record = await request;
  const names = resolveParcelAdministrativeNames(record ?? { id }, {});
  signal?.throwIfAborted();
  onEgib?.(egib);
  const inPoint = (planning.plans ?? []).filter(Boolean);
  const points = planning.plans && await loadParcelPoints({ geometry, point: position, parcelId: id, plans: inPoint, detailsFailed: planning.detailsFailed, areas, signal, fetchImpl });
  signal?.throwIfAborted();
  const known = points?.plans ?? inPoint;
  // Bez granic planów zostaje opis z jednego punktu.
  const whole = areas?.plans.length ? mergeParcelPlans(known, areas) : null;
  const plan = whole ? parcelPlanLines({ ...whole, rest: areas.rest }) : inForceFirst(shownPlans(known)).map(item => item.etap
    ? [item.etap + ": " + (planTitle(item.tytul) || "plan miejscowy"), item.wersjaOd && "wersja danych od " + item.wersjaOd].filter(Boolean).join(" · ")
    : [planTitle(item.tytul), item.uchwala, lowered(item.status), changesText(item),
    item.obowiazujeOd ? "obowiązuje od " + item.obowiazujeOd : item.data && "uchwała z dnia " + item.data,
    item.punkty && readScope(item), item.zone && "W punkcie: " + item.zone, otherZones(item)].filter(Boolean).join(" · "));
  if (planning.mpzp?.nazwaAktu && ![...known, ...(whole?.plans ?? [])].some(item => item.tytul?.trim() === planning.mpzp.nazwaAktu.trim() || samePlan(item, { tytul: planning.mpzp.nazwaAktu }))) {
    plan.push(planTitle(planning.mpzp.nazwaAktu));
  }
  const zones = planning.mpzp?.strefy;
  for (const zone of Array.isArray(zones) ? zones : []) {
    if (!zone) continue;
    const description = [zone.etykieta, zone.opis].filter(Boolean).join(" - ");
    if (description) plan.push(description);
  }
  const areaInForce = Boolean(whole?.plans.some(item => !item.etap && item.udzial >= EDGE));
  const inForce = Boolean(planning.mpzp) || areaInForce || (whole?.alone ?? known).some(item => !item.etap);
  // Awaria odczytu w punkcie nie ma znaczenia, gdy plan podała usługa z granicami albo usługa gminy sprawdziła całą działkę.
  const incomplete = Boolean(areas?.failed && !points?.full || ((areaInForce || areas?.complete) && planning.plans ? planning.detailsFailed : planning.incomplete));
  // Tylko komplet odpowiedzi pozwala napisać, że źródła nie wskazały planu.
  const fragment = Boolean(whole?.plans.some(item => !item.etap && isFragment(item)));
  if (!inForce && !incomplete && (areas?.complete || !planning.drawingOnly)) plan[fragment ? "push" : "unshift"]("Sprawdzone źródła nie wskazały " + (plan.length ? "obowiązującego " : "")
    + "planu miejscowego " + (areas?.complete ? fragment ? "na pozostałej części działki" : "na działce" : points ? "w " + points.count + " punktach działki" : "w tym miejscu (odczyt w jednym punkcie działki)"));
  // Sam projekt w raporcie nie może wyglądać jak odpowiedź, że planu obowiązującego nie ma.
  if (!inForce && incomplete && plan.length) plan[fragment ? "push" : "unshift"]("Nie udało się sprawdzić, czy " + (fragment ? "na pozostałej części działki" : "na działce") + " obowiązuje plan miejscowy");
  const notices = [];
  if (!egib) notices.push("Nie udało się odczytać danych ewidencyjnych działki.");
  if (incomplete) notices.push("Część informacji o planie miejscowym jest niedostępna.");
  else if (!inForce) { if (planning.drawingOnly && !areas?.complete) notices.push("Źródła nie zwróciły szczegółów planu miejscowego. Sprawdź jego rysunek na mapie."); }
  else if (!known.some(item => item.zone || item.inneStrefy?.length) && !zones?.length) notices.push(NO_ZONE_NOTICE);
  notices.push(...(general?.notices ?? ["Nie udało się sprawdzić planu ogólnego."]));
  const polygons = geometry?.type === "Polygon" ? [geometry.coordinates] : geometry?.coordinates ?? [];
  const recordedArea = egib?.area && egib.area !== "brak danych" ? egib.area : "";
  const approximateArea = recordedArea ? 0 : polygons.reduce((total, polygon) => total + polygon.reduce((area, ring, i) => {
    const ringArea = measureGeometry(ring.map(([lng, lat]) => ({ lat, lng }))).area;
    return area + (i === 0 ? ringArea : -ringArea);
  }, 0), 0);
  const area = recordedArea || (approximateArea > 0 ? areaInMetres(approximateArea) + " (z geometrii)" : "");
  return {
    id,
    notices,
    missing: [!egib && "egib", incomplete && "mpzp", (!general || general.incomplete) && "pog",
      // Bez obrysu albo nazw z ULDK opis planu obejmuje tylko jeden punkt, a w raporcie brakuje gminy i obrębu.
      request && !record && "uldk"].filter(Boolean),
    matchesAddress: Boolean(addressPoint && parcelContainsPoint(geometry, addressPoint)),
    fields: [
      ["Województwo", selection?.voivodeshipName || names.voivodeshipName],
      ["Powiat", selection?.countyName || names.countyName],
      ["Gmina", selection?.communeName || names.communeName],
      ["Obręb", selection?.region?.name || names.regionName],
      ["Numer działki", selection?.parcel.number || parts.number],
      ["Powierzchnia", area],
      ["Grupa rejestrowa", [egib?.group, egib?.groupDescription].filter(Boolean).join(" - ")],
      ["Klasoużytki", egib?.classUse?.map(item => [item.code, item.description].filter(Boolean).join(" - ")).join("; ")],
      [MPZP_FIELD, plan.filter(Boolean).join("\n")],
      ["Plan ogólny gminy (POG)", general?.text],
    ],
    // Wiersz opisu, który w PDF otwiera treść uchwały.
    links: Object.fromEntries((whole?.plans ?? []).filter(item => item.akt?.href).map(({ akt }) => [akt.opis, akt.href])),
  };
}

export function parcelUnitReport(location, verification) {
  const address = location?.kind === "adres" ? buildingAddress(location) : "";
  if (!address || !verification) return null;
  const { climate, energy, unitNumber, demo } = verification;
  const differentUnit = unitNumber && energy?.scope === "unit"
    && energy.unitNumber.toLocaleLowerCase("pl") !== unitNumber.toLocaleLowerCase("pl");
  const gmina = location.canonicalGmina ?? location.gmina;
  const notices = climate
    ? climateRows(climate).slice(1, -1).filter((_, index) => climate.hazards[index].level === null)
    : ["Dane Klimada 2.0 nie są jeszcze dostępne."];
  if (differentUnit) notices.push("Zapisane świadectwo energetyczne dotyczy innego lokalu.");
  return {
    address: address + (unitNumber ? " · lokal " + unitNumber : ""),
    climateTitle: "Klimada 2.0 · " + CLIMATE_SCOPE + (demo ? " · dane przykładowe" : ""),
    climate: climate ? climateRows(climate, { includeReasons: false }) : [
      gmina.name + " · TERYT " + gmina.terc7,
      ...CLIMATE_HAZARDS.map(({ label }) => label + " · Brak danych"),
    ],
    energy: differentUnit
      ? ["Świadectwo energetyczne · brak danych"]
      : energyRows(energy),
    notices,
  };
}

export function reportMapLayers(state, { visiblePlanningLayers = [], missingLayers = [] } = {}) {
  const base = BASE_LAYER_OPTIONS[state.baseLayer].label;
  const comparison = state.archiveComparison;
  const archive = comparison?.enabled
    ? base + " (po lewej " + comparison.leftYear + " r., po prawej " + comparison.rightYear + " r.)"
    : base + " (stan na " + state.year + " r.)";
  return [
    state.baseLayer === "archive" ? archive : base,
    ...Object.keys(EGiB_LABELS).filter(id => state.egibLayers[id]).map(id => EGiB_LABELS[id]),
    ...Object.entries(PLANNING_LAYERS).filter(([id]) => state.planningLayers[id]).map(([, item]) => item.label),
    ...Object.entries(THEMATIC_LAYERS).filter(([id]) => state.thematicLayers[id] && !missingLayers.includes(id)).map(([, item]) => item.label),
    ...(state.thematicLayers.ownership && visiblePlanningLayers.includes("ownership") ? ["Mapa własności"] : []),
    ...(state.terrainSlope ? [SLOPE_LABEL] : []),
  ];
}

export function reportMapLegends(state, planningHelp, visiblePlanningLayers = [], slopeStep = null, ownership = null) {
  const legends = [];
  if (state.terrainSlope && visiblePlanningLayers.includes("slope")) {
    legends.push({
      label: SLOPE_LABEL,
      rows: SLOPE_CLASSES.map(({ rgb, label }) => ["#" + rgb.map(value => value.toString(16).padStart(2, "0")).join(""), label]),
      columns: 2,
      notes: Number.isFinite(slopeStep) && slopeStep > 0 ? ["Odstęp punktów siatki wynosi " + slopeStep + " m."] : [],
    });
  }
  const ownershipVisible = state.thematicLayers.ownership && visiblePlanningLayers.includes("ownership");
  const city = ownershipVisible ? cityOwnership(ownership?.city) : null;
  if (city) legends.push({ label: "Mapa własności - " + city.name, rows: city.legend, columns: 2, notes: city.legendNote ? [city.legendNote] : [] });
  if (ownershipVisible && (!city || ownership.parcels)) legends.push({
    label: "Mapa własności - grupy rejestrowe",
    rows: OWNERSHIP_LEGEND,
    columns: 2,
  });
  if (state.thematicLayers.rwdz && visiblePlanningLayers.includes("rwdz")) legends.push({ label: THEMATIC_LAYERS.rwdz.label, rows: RWDZ_LEGEND, columns: 2 });
  if (state.thematicLayers.kiut) legends.push({ label: "Sieci uzbrojenia terenu (KIUT)", rows: KIUT_LEGEND });
  if (state.planningLayers.mpzp && visiblePlanningLayers.includes("mpzp")) {
    legends.push({ label: MPZP_LEGEND, rows: planningHelp.split("\n").map(text => [null, text]) });
  }
  const pog = ["pogAdopted", "pogPending", "pogDraftRu", "pogDraftGugik"]
    .filter(id => state.planningLayers[id] && visiblePlanningLayers.includes(id)).map(id => PLANNING_LAYERS[id].label);
  if (pog.length) {
    legends.push({
      label: "Oznaczenia stref planu ogólnego (POG)",
      rows: [[null, "Włączone warstwy POG: " + pog.join(", ")],
        ...POG_SYMBOLS.map(([code, description]) => [null, code + " - strefa " + description])],
    });
  }
  return legends;
}

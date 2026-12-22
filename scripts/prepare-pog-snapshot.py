"""Convert official GML plan zones into the compact gzipped copy read by planning-pog.js (requires pyproj).

Format: {"v": 1, "q": units per degree, "p": [zone profiles], "f": [[properties, polygons]], "i": [[infill name, polygons]]}.
Rings are flat lists of integer steps; the first pair is the absolute position."""
import argparse
import gzip
import json
import re
from functools import lru_cache
from pathlib import Path
import xml.etree.ElementTree as ET

from pyproj import CRS, Transformer

GML = "{http://www.opengis.net/gml/3.2}"
XLINK = "{http://www.w3.org/1999/xlink}"
FIELDS = ("oznaczenie", "symbol", "maksNadziemnaIntensywnoscZabudowy", "maksUdzialPowierzchniZabudowy",
          "maksWysokoscZabudowy", "minUdzialPowierzchniBiologicznieCzynnej")


@lru_cache
def source_crs(name):
    match = re.search(r"(?:/|:)(\d+)$", name)
    if not match:
        raise ValueError(f"Unrecognized GML coordinate system: {name}")
    code = int(match[1])
    crs = CRS.from_epsg(code)
    return Transformer.from_crs(crs, 4326, always_xy=True), crs.axis_info[0].direction == "north"


def polygon_geometry(element, srs):
    transformer, north_first = source_crs(element.get("srsName", srs))
    exterior = element.find(f".//{GML}exterior//{GML}posList")
    if exterior is None:
        raise ValueError("GML surface is missing exterior coordinates")
    rings = [exterior, *element.findall(f".//{GML}interior//{GML}posList")]
    result = []
    for ring in rings:
        if ring.get("srsDimension", "2") != "2":
            raise ValueError("Only two-dimensional plan geometries are supported")
        data = list(map(float, ring.text.split()))
        if len(data) < 8 or len(data) % 2:
            raise ValueError("Invalid GML polygon ring")
        x, y = data[::2], data[1::2]
        lng, lat = transformer.transform(y, x) if north_first else transformer.transform(x, y)
        result.append([[round(a, 7), round(b, 7)] for a, b in zip(lng, lat)])
    return result


def feature_for(zone, ns):
    values = {field: zone.findtext(ns + field) for field in FIELDS}
    for key in ("profilPodstawowy", "profilDodatkowy"):
        profiles = [node.get(XLINK + "title", "") for node in zone.findall(ns + key)]
        values[key] = ", ".join(filter(None, profiles))
    polygons, bbox = shape_of(zone, ns, values["oznaczenie"])
    return dict(type="Feature", properties={key: item for key, item in values.items() if item not in (None, "")},
                bbox=bbox, geometry={"type": "MultiPolygon", "coordinates": polygons})


def shape_of(zone, ns, name):
    geometry = zone.find(ns + "geometria")
    if geometry is None:
        raise ValueError(f"Zone {name} is missing geometry")
    container = next(iter(geometry))
    polygons = [polygon_geometry(p, container.get("srsName", "")) for p in container.iter(GML + "Polygon")]
    if not name or not polygons:
        raise ValueError(f"Unrecognized zone: {zone.get(GML + 'id')}")
    points = [point for polygon in polygons for ring in polygon for point in ring]
    x, y = zip(*points)
    return polygons, [min(x), min(y), max(x), max(y)]


def infill_for(area, ns):
    name = area.findtext(ns + "oznaczenie")
    polygons, bbox = shape_of(area, ns, name)
    return dict(oznaczenie=name, bbox=bbox, geometry={"type": "MultiPolygon", "coordinates": polygons})


def build(source, teryt):
    root = ET.parse(source).getroot()
    act = next(node for node in root.iter() if node.tag.endswith("}AktPlanowaniaPrzestrzennego"))
    ns = act.tag.removesuffix("AktPlanowaniaPrzestrzennego")
    if not re.search(rf"/{teryt}-POG/", act.findtext(GML + "identifier", "")):
        raise ValueError("Plan identifier does not match the municipality")
    features = [feature_for(zone, ns) for zone in root.iter(ns + "StrefaPlanistyczna")
                if zone.find(ns + "koniecWersjiObiektu") is None]
    if not features:
        raise ValueError("No current planning zones in official GML")
    infill = [infill_for(area, ns) for area in root.iter(ns + "ObszarUzupelnieniaZabudowy")
              if area.find(ns + "koniecWersjiObiektu") is None]
    return {"type": "FeatureCollection", "features": features, "infill": infill}


def compact(data, scale=1_000_000):
    profiles = {}

    def steps(ring):
        flat, last = [], (0, 0)
        for index, (lng, lat) in enumerate(ring):
            point = (round(lng * scale), round(lat * scale))
            if index and point == last:
                continue
            flat += [point[0] - last[0], point[1] - last[1]]
            last = point
        return flat

    def shape(item):
        polygons = [[steps(ring) for ring in polygon] for polygon in item["geometry"]["coordinates"]]
        # A ring needs four points; slivers below the coordinate precision disappear.
        polygons = [[ring for ring in polygon if len(ring) >= 8] for polygon in polygons if len(polygon[0]) >= 8]
        return polygons

    def properties(item):
        result = dict(item["properties"])
        for key in ("profilPodstawowy", "profilDodatkowy"):
            if key in result:
                result[key] = profiles.setdefault(result[key], len(profiles))
        return result

    zones = [[properties(item), shape(item)] for item in data["features"]]
    result = {"v": 1, "q": scale, "p": list(profiles), "f": [zone for zone in zones if zone[1]]}
    if "infill" in data:
        result["i"] = [[item["oznaczenie"], shape(item)] for item in data["infill"]]
    return result


def write(data, output):
    raw = json.dumps(compact(data), ensure_ascii=False, separators=(",", ":"), allow_nan=False).encode("utf-8")
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_bytes(gzip.compress(raw, compresslevel=9, mtime=0))
    return output.stat().st_size


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("gml", type=Path)
    parser.add_argument("teryt")
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    if not re.fullmatch(r"\d{6}", args.teryt):
        parser.error("Expected the six-digit municipality code")
    data = build(args.gml, args.teryt)
    size = write(data, args.output)
    print(f"{len(data['features'])} zones, {len(data['infill'])} infill areas, {size} bytes")


if __name__ == "__main__":
    main()

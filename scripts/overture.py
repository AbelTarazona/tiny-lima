"""Huellas de edificios que OSM no tiene, desde Overture Maps: se corre una vez y deja
data/overture_buildings.json.

Overture junta OSM con huellas detectadas en imagenes satelitales (Google Open Buildings y
Microsoft). Aqui se baja el tema buildings dentro del recuadro del mapa y se guardan solo las
que no vienen de OSM y pasan estos filtros:

- de Google Open Buildings con confianza >= MIN_CONF (las de Microsoft no traen confianza);
- de MIN_AREA m2 o mas;
- que no se pisen con un edificio de OSM (menos de MAX_OSM de su area);
- que no caigan sobre la calzada (MAX_ROAD; en el aeropuerto, tambien las pistas y el rodaje)
  ni dentro de parques, playas, canchas, estacionamientos, obras, el sitio de la Huaca Pucllana
  o las plataformas del aeropuerto (MAX_LAND, sumados);
- con el centroide dentro del recuadro.
Si dos huellas de Overture se pisan mas de MAX_SELF, queda la mas grande.

El filtro compara con los datos de OSM que hay en data/: si se bajan datos nuevos de OSM o
cambia el recuadro de la zona en zonas.py, hay que volver a correr este script y despues gem15.py.

Uso:  python overture.py [data/osm_miraflores.json] [--release 2026-10-21.0]
Hace falta duckdb y shapely (pip install duckdb shapely), solo para bajar; render.py y gem15.py
leen el JSON con load(), sin esas dependencias.

Datos: Overture Maps Foundation, tema buildings, ODbL. Las huellas de Google Open Buildings
estan bajo CC BY 4.0 / ODbL. Atribucion: "© OpenStreetMap contributors, Overture Maps Foundation".
"""
import json
import os

RELEASE = "2026-10-21.0"  # Overture borra las releases viejas a los meses: si ya no esta, usar la ultima
MIN_CONF = 0.75
MIN_AREA = 30.0   # m2: lo mas chico suele ser un toldo, un tanque o ruido
MAX_OSM = 0.02    # fraccion del area que puede pisar un edificio de OSM
MAX_ROAD = 0.15   # fraccion sobre la calzada (calles con un ancho estimado por tipo)
MAX_LAND = 0.5    # fraccion dentro de parques, playas, canchas, estacionamientos u obras (sumados)
MAX_SELF = 0.2    # entre dos huellas de Overture que se pisan, queda la mas grande
ATTRIBUTION = "© OpenStreetMap contributors, Overture Maps Foundation"
DATASETS = {"Google Open Buildings": "google", "Microsoft ML Buildings": "microsoft"}


def load(path):
    """Las huellas de path como elementos con la forma de un way de edificio:
    {"type": "overture", "id": "<id GERS>", "tags": {"building": "yes"}, "geometry": [...], "src": ..., "conf": ...}.
    Si el archivo no esta, []."""
    if not os.path.exists(path):
        return []
    with open(path, encoding="utf-8") as f:
        return json.load(f)["elements"]


def main():
    import argparse
    import datetime
    import math
    import sys
    import time

    _raiz = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    for _p in (_raiz, os.path.join(_raiz, "core")):
        if _p not in sys.path:
            sys.path.insert(0, _p)

    import duckdb
    from shapely import wkt
    from shapely.geometry import LineString, Polygon
    from shapely.strtree import STRtree

    import osm_rel
    import zones as zonas

    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    ap.add_argument("src", nargs="?", default="data/miraflores/osm.json")
    ap.add_argument("--release", default=RELEASE)
    args = ap.parse_args()
    out_path = os.path.join(os.path.dirname(args.src), "overture_buildings.json")

    # el recuadro sale de zonas.py, el mismo que usa render.py para este archivo de datos
    S, W, N, E = zonas.por_src(args.src)[1]["bbox"]
    MX, MY = 111320 * math.cos(math.radians((S + N) / 2)), 110574  # metros por grado, locales
    to_m = lambda g: Polygon([((x - W) * MX, (y - S) * MY) for x, y, *_ in g.exterior.coords])  # noqa: E731
    xy = lambda g: [((q["lon"] - W) * MX, (q["lat"] - S) * MY) for q in g]  # noqa: E731
    inside_bbox = lambda p: S <= p.y <= N and W <= p.x <= E  # noqa: E731

    t0 = time.time()
    con = duckdb.connect()
    con.execute("INSTALL httpfs; LOAD httpfs; INSTALL spatial; LOAD spatial; SET s3_region='us-west-2';")
    src = f"s3://overturemaps-us-west-2/release/{args.release}/theme=buildings/type=building/*"
    rows = con.execute(f"""SELECT id, sources[1].dataset, sources[1].confidence, ST_AsText(geometry)
        FROM read_parquet('{src}', hive_partitioning=1)
        WHERE bbox.xmin < {E} AND bbox.xmax > {W} AND bbox.ymin < {N} AND bbox.ymax > {S}""").fetchall()
    print(f"Overture {args.release}: {len(rows)} huellas tocan el recuadro ({time.time() - t0:.0f} s)")

    # lo que ya hay en OSM: edificios, calzada y areas donde no deberia haber un edificio
    with open(args.src, encoding="utf-8") as f:
        els = json.load(f)["elements"]
    rels, _ = osm_rel.load(os.path.join(os.path.dirname(args.src), "osm_relations.json"))
    parts_path = os.path.join(os.path.dirname(args.src), "osm_parts.json")
    parts = json.load(open(parts_path, encoding="utf-8"))["elements"] if os.path.exists(parts_path) else []
    ROAD_HALF = {"motorway": 9, "trunk": 8, "primary": 7, "secondary": 6, "tertiary": 5}
    build, road, land = [], [], []
    for e in els + rels + parts:
        g, t = e.get("geometry") or [], e.get("tags", {})
        if e["type"] not in ("way", "relation") or len(g) < 2:
            continue
        if ("building" in t or "building:part" in t) and len(g) >= 4:
            build.append(Polygon(xy(g)).buffer(0))
        elif "highway" in t and e["type"] == "way" and t.get("area") != "yes":
            hw = t["highway"]
            half = ROAD_HALF.get(hw, 1.5 if hw in ("footway", "path", "steps", "cycleway", "pedestrian") else 3.5)
            road.append(LineString(xy(g)).buffer(half))
        elif t.get("aeroway") in ("runway", "taxiway", "stopway") and e["type"] == "way":  # el aeropuerto: pistas y rodaje
            try:
                half = float(t.get("width", "")) / 2
            except ValueError:
                half = 22.5 if t["aeroway"] == "runway" else 11.5
            road.append(LineString(xy(g)).buffer(half))
        elif len(g) >= 4 and t.get("aeroway") == "apron":  # las plataformas, donde se estacionan los aviones
            land.append(Polygon(xy(g)).buffer(0))
        elif len(g) >= 4 and (t.get("leisure") in ("park", "garden", "pitch", "playground") or t.get("natural") == "beach"
                              or t.get("amenity") == "parking" or t.get("landuse") in ("construction", "grass")
                              or t.get("historic") == "archaeological_site"):  # la Huaca: OSM ya mapea lo que hay
            land.append(Polygon(xy(g)).buffer(0))
    tb, tr, tl = STRtree(build), STRtree(road), STRtree(land)

    def frac(g, tree, polys, total=False):
        a = [g.intersection(polys[i]).area for i in tree.query(g)]
        return (sum(a) if total else max(a, default=0)) / g.area

    count = {"no_osm": 0, "fuera": 0, "microsoft": 0, "conf": 0, "area": 0, "osm": 0, "calzada": 0, "parque": 0, "solape": 0}
    cand = []
    for gid, ds, conf, w in rows:
        if ds == "OpenStreetMap":
            continue
        count["no_osm"] += 1
        g = wkt.loads(w)
        if g.geom_type == "MultiPolygon":
            g = max(g.geoms, key=lambda p: p.area)
        if g.geom_type != "Polygon" or not inside_bbox(g.centroid):
            count["fuera"] += 1
            continue
        if ds != "Google Open Buildings":
            count["microsoft"] += 1
            continue
        if (conf or 0) < MIN_CONF:
            count["conf"] += 1
            continue
        gm = to_m(g).buffer(0)
        if gm.area < MIN_AREA:
            count["area"] += 1
            continue
        if frac(gm, tb, build) >= MAX_OSM:
            count["osm"] += 1
            continue
        if min(1, frac(gm, tr, road, total=True)) >= MAX_ROAD:
            count["calzada"] += 1
            continue
        if min(1, frac(gm, tl, land, total=True)) >= MAX_LAND:  # sumadas: tres canchas juntas cuentan como una
            count["parque"] += 1
            continue
        cand.append((gm.area, gid, ds, conf, g, gm))
    cand.sort(key=lambda c: -c[0])
    kept, kept_m = [], []
    for c in cand:
        gm = c[5]
        if any(gm.intersection(k).area > MAX_SELF * gm.area for k in kept_m if k.intersects(gm)):
            count["solape"] += 1
            continue
        kept.append(c)
        kept_m.append(gm)

    elements = []
    for area, gid, ds, conf, g, _ in sorted(kept, key=lambda c: c[1]):  # orden fijo: diffs chicos al rehacerlo
        ring = [{"lat": round(y, 7), "lon": round(x, 7)} for x, y in g.exterior.coords]
        elements.append({"type": "overture", "id": gid, "tags": {"building": "yes"},
                         "src": DATASETS.get(ds, ds), "conf": round(conf, 3), "geometry": ring})
    ha = sum(c[0] for c in kept) / 1e4
    print(f"{count['no_osm']} no vienen de OSM; descartadas: {count['fuera']} fuera del recuadro, "
          f"{count['microsoft']} de Microsoft (sin confianza), {count['conf']} con confianza < {MIN_CONF}, "
          f"{count['area']} de menos de {MIN_AREA:.0f} m2, {count['osm']} sobre un edificio de OSM, "
          f"{count['calzada']} sobre la calzada, {count['parque']} en parque/playa/cancha/estacionamiento/obra/huaca, "
          f"{count['solape']} que pisan a otra mas grande")
    print(f"quedan {len(elements)} huellas ({ha:.1f} ha)")
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump({"source": f"Overture Maps {args.release}, theme=buildings/type=building", "attribution": ATTRIBUTION,
                   "license": "ODbL-1.0 (Google Open Buildings: CC-BY-4.0 / ODbL)", "osm": args.src,
                   "generated": datetime.date.today().isoformat(),
                   "filter": {"dataset": "Google Open Buildings", "min_conf": MIN_CONF, "min_area_m2": MIN_AREA,
                              "max_osm": MAX_OSM, "max_road": MAX_ROAD, "max_land": MAX_LAND, "max_self": MAX_SELF},
                   "discarded": count, "elements": elements}, f, ensure_ascii=False, separators=(",", ":"))
    print("guardado", out_path, f"({os.path.getsize(out_path) / 1024:.0f} KB)")


if __name__ == "__main__":
    main()

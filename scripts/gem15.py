"""Alturas de edificios desde GEM-15 de Google: se corre una vez y deja data/gem15_heights.json.

GEM-15 trae dos modelos de elevacion con pixeles de 15 m: la superficie con todo lo que hay
encima (DSM) y el terreno pelado (DTM). La resta DSM - DTM da la altura de lo que esta parado
sobre el suelo. Por cada edificio de OSM se toma el maximo de esa resta en los pixeles cuyo
centro cae dentro de su planta; si la planta es tan chica que no contiene ningun centro, se
interpola en su centroide. render.py usa este valor solo cuando OSM no trae height ni
building:levels (ver docs/datos-osm.md).

Los edificios que OSM guarda como relacion multipoligono (data/osm_relations.json, ver osm_rel.py)
entran igual, con su anillo exterior, y se guardan con la clave "r<id>": los ids de way y de
relacion numeran aparte y podrian coincidir. Las huellas de Overture que OSM no tiene
(data/overture_buildings.json, ver overture.py) van con la clave "o<id GERS>".

Lee del archivo publico de Google (COG en Cloud Storage) solo la ventana que cubre el mapa,
unos 200 x 180 pixeles: no hace falta cuenta ni clave. Si el mapa cruza el borde de una celda
de 1 grado, lee el pedazo de cada celda y los junta en una sola ventana.

Uso:  python gem15.py [data/osm_miraflores.json]
Hace falta rasterio (pip install rasterio), solo para este script; render.py no lo usa.

Datos: GEM-15 v1, CC-BY 4.0. "This dataset is produced by Google".
"""
import datetime
import json
import math
import os
import sys

_RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
for _p in (_RAIZ, os.path.join(_RAIZ, "core"), os.path.join(_RAIZ, "scripts")):
    if _p not in sys.path:
        sys.path.insert(0, _p)

import numpy as np

os.environ.setdefault("GDAL_DISABLE_READDIR_ON_OPEN", "EMPTY_DIR")  # no listar el bucket al abrir
import rasterio  # noqa: E402
from rasterio.warp import transform  # noqa: E402
from rasterio.windows import Window, from_bounds  # noqa: E402
from scipy.ndimage import map_coordinates  # noqa: E402

import osm_rel  # noqa: E402
import zones as zonas  # noqa: E402
import overture  # noqa: E402

SRC = sys.argv[1] if len(sys.argv) > 1 else "data/miraflores/osm.json"
OUT = os.path.join(os.path.dirname(SRC), "gem15_heights.json")  # render.py lo busca junto a los datos de OSM
ROOT = "https://storage.googleapis.com/climate-and-sustainability/gem-15"
MARGIN = 0.002  # grados (~200 m) alrededor del mapa, para los edificios del borde
ATTRIBUTION = "This dataset is produced by Google"

# el recuadro sale de zonas.py, el mismo que usa render.py para este archivo de datos
S, W, N, E = zonas.por_src(SRC)[1]["bbox"]

# GEM-15 esta cortado en celdas de 1 grado, agrupadas de a 10: m20_m80/wm78sm13 es
# lat -13..-12, lon -78..-77. El nombre solo se comprobo para el hemisferio sur y oeste.
# Se leen todas las celdas que toca el mapa (con su margen). Las de Lima comparten la proyeccion
# (UTM 18S) y la grilla de 15 m, y cada una trae unos 7 km de mas por lado: donde dos se pisan
# no dan lo mismo (medio metro de diferencia en la altura, y cada una da algo mas en su propio
# grado), asi que cada pixel sale de la celda en cuyo grado cae su centro, y las otras solo
# llenan lo que esa no tenga.
LATS = range(math.floor(S - MARGIN), math.floor(N + MARGIN) + 1)
LONS = range(math.floor(W - MARGIN), math.floor(E + MARGIN) + 1)
if LATS[-1] >= 0 or LONS[-1] >= 0:
    sys.exit("el nombre de la celda solo se comprobo al sur del ecuador y al oeste de Greenwich")
CELLS = {(la, lo): f"m{-(la // 10 * 10)}_m{-(lo // 10 * 10)}/wm{-lo}sm{-la}" for la in LATS for lo in LONS}


def read(model):
    """Banda 1 de dsm (superficie media del pixel) o dtm, en la ventana del mapa, en la grilla de la primera celda."""
    pieces, tr, crs = {}, None, None
    for key, cell in CELLS.items():
        with rasterio.open(f"/vsicurl/{ROOT}/{cell}/{model}/zall/mosaic.tif") as ds:
            if tr is None:
                crs = ds.crs
                xs, ys = transform("EPSG:4326", crs, [W - MARGIN, E + MARGIN] * 2,
                                   [S - MARGIN] * 2 + [N + MARGIN] * 2)
                win = from_bounds(min(xs), min(ys), max(xs), max(ys), ds.transform).round_offsets().round_lengths()
                tr, shape = ds.window_transform(win), (int(win.height), int(win.width))
            # donde empieza esta celda, en pixeles de la ventana
            c0, r0 = (ds.transform.c - tr.c) / tr.a, (ds.transform.f - tr.f) / tr.e
            assert (ds.crs == crs and ds.transform[:2] == tr[:2] and ds.transform[3:5] == tr[3:5]
                    and c0 == round(c0) and r0 == round(r0)), f"{cell} no comparte la grilla de la primera celda"
            c0, r0 = round(c0), round(r0)
            ca, cb = max(0, c0), min(shape[1], c0 + ds.width)
            ra, rb = max(0, r0), min(shape[0], r0 + ds.height)
            a = pieces[key] = np.full(shape, np.nan, "float32")
            if ca < cb and ra < rb:
                a[ra:rb, ca:cb] = ds.read(1, window=Window(ca - c0, ra - r0, cb - ca, rb - ra))
    if len(pieces) == 1:
        return a, tr, crs
    # el grado (lat, lon) del centro de cada pixel
    rows, cols = np.indices(shape) + 0.5
    lon, lat = transform(crs, "EPSG:4326", (tr.c + cols * tr.a).ravel(), (tr.f + rows * tr.e).ravel())
    deg_lat, deg_lon = np.floor(lat).reshape(shape), np.floor(lon).reshape(shape)
    out = np.full(shape, np.nan, "float32")
    for (la, lo), a in pieces.items():
        np.copyto(out, a, where=(deg_lat == la) & (deg_lon == lo))
    for a in pieces.values():
        np.copyto(out, a, where=np.isnan(out))
    return out, tr, crs


dsm, tr, crs = read("dsm")
dtm, tr2, _ = read("dtm")
assert tr == tr2 and dsm.shape == dtm.shape, "dsm y dtm no comparten la grilla"
H = dsm - dtm  # NaN sobre el mar
A, C, Ey, F = tr.a, tr.c, tr.e, tr.f  # sin rotacion: x = C + col*A, y = F + row*Ey (Ey < 0)
print(f"GEM-15 {' + '.join(CELLS.values())}: ventana {H.shape[1]}x{H.shape[0]} px, {np.isnan(H).mean() * 100:.0f}% sin dato (mar)")

with open(SRC, encoding="utf-8") as f:
    ELEMENTS = json.load(f)["elements"]
RELS, _ = osm_rel.load(os.path.join(os.path.dirname(SRC), "osm_relations.json"))
OV = overture.load(os.path.join(os.path.dirname(SRC), "overture_buildings.json"))
ELEMENTS = [e for e in ELEMENTS if e["type"] == "way"] + RELS + OV
PREFIX = {"relation": "r", "overture": "o"}  # los mismos que usa render.py
ways = []
for e in ELEMENTS:
    g = e.get("geometry", [])
    if "building" not in e.get("tags", {}) or len(g) < 4 or g[0] != g[-1]:
        continue
    lat = sum(p["lat"] for p in g[:-1]) / (len(g) - 1)
    lon = sum(p["lon"] for p in g[:-1]) / (len(g) - 1)
    if S - MARGIN / 2 <= lat <= N + MARGIN / 2 and W - MARGIN / 2 <= lon <= E + MARGIN / 2:
        ways.append(e)

# todos los vertices a UTM de una vez (una llamada por edificio seria lenta)
lons = [p["lon"] for e in ways for p in e["geometry"]]
lats = [p["lat"] for e in ways for p in e["geometry"]]
UX, UY = (np.array(v) for v in transform("EPSG:4326", crs, lons, lats))


def inside(px, py, poly):
    """Que puntos (px, py) caen dentro del poligono cerrado poly (n x 2), por paridad de cruces."""
    x1, y1 = poly[:-1, 0], poly[:-1, 1]
    x2, y2 = poly[1:, 0], poly[1:, 1]
    px, py = px[:, None], py[:, None]
    cross = (y1 > py) != (y2 > py)
    dy = np.where(y2 == y1, 1e-9, y2 - y1)
    return np.sum(cross & (px < (x2 - x1) * (py - y1) / dy + x1), axis=1) % 2 == 1


heights = {}
n_centroid = 0
k = 0
for e in ways:
    n = len(e["geometry"])
    poly = np.column_stack([UX[k:k + n], UY[k:k + n]])
    k += n
    # columnas y filas cuyos centros de pixel pueden caer dentro de la planta
    c0 = max(0, math.ceil((poly[:, 0].min() - C) / A - 0.5))
    c1 = min(H.shape[1] - 1, math.floor((poly[:, 0].max() - C) / A - 0.5))
    r0 = max(0, math.ceil((poly[:, 1].max() - F) / Ey - 0.5))
    r1 = min(H.shape[0] - 1, math.floor((poly[:, 1].min() - F) / Ey - 0.5))
    h = np.nan
    if c0 <= c1 and r0 <= r1:
        cc, rr = np.meshgrid(np.arange(c0, c1 + 1), np.arange(r0, r1 + 1))
        cc, rr = cc.ravel(), rr.ravel()
        ins = inside(C + (cc + 0.5) * A, F + (rr + 0.5) * Ey, poly)
        vals = H[rr[ins], cc[ins]]
        vals = vals[~np.isnan(vals)]
        if len(vals):
            h = float(vals.max())
    if np.isnan(h):  # planta chica: interpolar en el centroide
        cx, cy = poly[:-1].mean(axis=0)
        h = float(map_coordinates(H, [[(cy - F) / Ey - 0.5], [(cx - C) / A - 0.5]], order=1, cval=np.nan)[0])
        n_centroid += not np.isnan(h)
    if not np.isnan(h):
        heights[PREFIX.get(e["type"], "") + str(e["id"])] = round(h * 2) / 2  # a medio metro: el pixel de 15 m no da para mas

vals = np.array(list(heights.values()))
print(f"{len(heights)} de {len(ways)} edificios con altura ({len(RELS)} son relaciones y {len(OV)} huellas de Overture; {n_centroid} por el centroide); "
      f"mediana {np.median(vals):.1f} m, {np.mean(vals < 3) * 100:.0f}% bajo 3 m")
with open(OUT, "w", encoding="utf-8") as f:
    json.dump({"source": "GEM-15 v1, " + ", ".join(f"{ROOT}/{c}" for c in CELLS.values()), "attribution": ATTRIBUTION, "license": "CC-BY-4.0",
               "method": "max(dsm - dtm) en los pixeles cuyo centro cae en la planta; si no hay, bilineal en el centroide",
               "osm": SRC, "generated": datetime.date.today().isoformat(), "heights": heights},
              f, ensure_ascii=False, separators=(",", ":"))
print("guardado", OUT)

"""Los datos de la maqueta: toda Lima Metropolitana en grueso, para el fondo que va debajo de las zonas.

Se corre una vez y deja en data/maqueta/ (fuera de git, pesa ~100 MB):
  gem15_dsm.npy, gem15_dtm.npy   la superficie y el terreno de GEM-15 (15 m), recortados a LIMA_BBOX
  gem15.json                     la grilla de esos dos (UTM 18S) y las celdas que se leyeron
  osm.json                       de Overpass solo las capas gruesas: rios, agua, parques y avenidas

Uso:  python maqueta_datos.py [gem15|osm]     (sin nada, los dos)
Hace falta rasterio (pip install rasterio), como para gem15.py. maqueta.py no lo usa.

Datos: GEM-15 v1, CC-BY 4.0, "This dataset is produced by Google". OSM, ODbL (c) OpenStreetMap contributors.
"""
import json
import math
import os
import sys
import time
import urllib.parse
import urllib.request

import numpy as np

# sur, oeste, norte, este: de Pucusana a Ancon y del mar (con la isla San Lorenzo) a Chosica
LIMA_BBOX = (-12.52, -77.25, -11.57, -76.62)
DIR = "data/maqueta"
ROOT = "https://storage.googleapis.com/climate-and-sustainability/gem-15"
OVERPASS = "https://overpass-api.de/api/interpreter"


def gem15():
    os.environ.setdefault("GDAL_DISABLE_READDIR_ON_OPEN", "EMPTY_DIR")
    import rasterio
    from rasterio.warp import transform
    from rasterio.windows import Window, from_bounds

    S, W, N, E = LIMA_BBOX
    cells = [f"m{-(la // 10 * 10)}_m{-(lo // 10 * 10)}/wm{-lo}sm{-la}"
             for la in range(math.floor(S), math.floor(N) + 1) for lo in range(math.floor(W), math.floor(E) + 1)]
    out = {}
    for model in ("dsm", "dtm"):
        acc, tr, crs = None, None, None
        for cell in cells:  # como gem15.py, pero llenando con cada celda lo que las anteriores no tengan
            t0 = time.time()
            with rasterio.open(f"/vsicurl/{ROOT}/{cell}/{model}/zall/mosaic.tif") as ds:
                if tr is None:
                    crs = ds.crs
                    xs, ys = transform("EPSG:4326", crs, [W, E, W, E], [S, S, N, N])
                    win = from_bounds(min(xs), min(ys), max(xs), max(ys), ds.transform).round_offsets().round_lengths()
                    tr, shape = ds.window_transform(win), (int(win.height), int(win.width))
                    acc = np.full(shape, np.nan, "float32")
                c0, r0 = (ds.transform.c - tr.c) / tr.a, (ds.transform.f - tr.f) / tr.e
                assert ds.crs == crs and ds.transform[:2] == tr[:2] and c0 == round(c0) and r0 == round(r0), cell
                c0, r0 = round(c0), round(r0)
                ca, cb = max(0, c0), min(shape[1], c0 + ds.width)
                ra, rb = max(0, r0), min(shape[0], r0 + ds.height)
                if ca < cb and ra < rb:
                    a = ds.read(1, window=Window(ca - c0, ra - r0, cb - ca, rb - ra)).astype("float32")
                    if ds.nodata is not None:
                        a[a == ds.nodata] = np.nan
                    part = acc[ra:rb, ca:cb]
                    np.copyto(part, a, where=np.isnan(part))
            print(f"{model} {cell}: {time.time() - t0:.0f} s", flush=True)
        np.save(f"{DIR}/gem15_{model}.npy", acc)
        out = {"transform": list(tr)[:6], "crs": str(crs), "shape": list(acc.shape), "cells": cells,
               "bbox": LIMA_BBOX, "fecha": time.strftime("%Y-%m-%d")}
        print(f"{model}: {acc.shape[1]}x{acc.shape[0]} px, {np.isnan(acc).mean() * 100:.0f}% sin dato", flush=True)
    with open(f"{DIR}/gem15.json", "w") as f:
        json.dump(out, f, indent=1)


# solo lo grueso: con esto se pintan rios, agua, parques y avenidas encima de las manzanas de GEM-15.
# Va en partes (una consulta grande de toda Lima da 504 en el servidor publico) y con reintentos
PARTES = {
    "agua": """way["waterway"~"^(river|canal)$"]({b}); way["natural"="water"]({b}); relation["natural"="water"]({b});""",
    "verde": """way["leisure"~"^(park|golf_course|pitch|garden)$"]({b}); relation["leisure"~"^(park|golf_course)$"]({b});
      way["landuse"~"^(grass|recreation_ground|cemetery|farmland|orchard|meadow)$"]({b});
      relation["landuse"~"^(grass|recreation_ground|cemetery|farmland)$"]({b});""",
    "pistas": """way["highway"~"^(motorway|trunk|primary|secondary|motorway_link|trunk_link)$"]({b});
      way["aeroway"~"^(runway|taxiway|apron)$"]({b});""",
}
ENDPOINTS = [OVERPASS, "https://overpass.kumi.systems/api/interpreter"]


def _overpass(q):
    data = urllib.parse.urlencode({"data": q}).encode()
    for i in range(8):
        url = ENDPOINTS[i % len(ENDPOINTS)]
        try:
            req = urllib.request.Request(url, data=data, headers={"User-Agent": "tiny-lima-maqueta/1.0"})
            with urllib.request.urlopen(req, timeout=900) as r:
                return r.read()
        except OSError as e:
            print(f"  {url}: {e}; reintento", flush=True)
            time.sleep(15 * (i + 1))
    raise SystemExit("Overpass no respondio")


def osm(nx=3, ny=4):
    """Cada parte en nx * ny pedazos del recuadro (una consulta de toda Lima da 504); cada pedazo se guarda
    aparte en data/maqueta/osm_part/ y no se vuelve a pedir si ya esta."""
    S, W, N, E = LIMA_BBOX
    part = f"{DIR}/osm_part"
    os.makedirs(part, exist_ok=True)
    els, seen = [], set()
    for name, body in PARTES.items():
        for j in range(ny):
            for i in range(nx):
                f = f"{part}/{name}_{j}_{i}.json"
                if not os.path.exists(f):
                    t0 = time.time()
                    s_, n_ = S + (N - S) * j / ny, S + (N - S) * (j + 1) / ny
                    w_, e_ = W + (E - W) * i / nx, W + (E - W) * (i + 1) / nx
                    q = "[out:json][timeout:300];(" + body.replace("{b}", f"{s_},{w_},{n_},{e_}") + ");out tags geom qt;"
                    raw = _overpass(q)
                    json.loads(raw)
                    with open(f, "wb") as fh:
                        fh.write(raw)
                    print(f"osm {name} {j},{i}: {len(raw) / 1e6:.1f} MB, {time.time() - t0:.0f} s", flush=True)
                    time.sleep(5)
                with open(f, encoding="utf-8") as fh:
                    for e in json.load(fh)["elements"]:
                        if (e["type"], e["id"]) not in seen:
                            seen.add((e["type"], e["id"]))
                            els.append(e)
    with open(f"{DIR}/osm.json", "w", encoding="utf-8") as f:
        json.dump({"elements": els, "fecha": time.strftime("%Y-%m-%d")}, f)
    print(f"osm: {len(els)} elementos")


if __name__ == "__main__":
    os.makedirs(DIR, exist_ok=True)
    what = sys.argv[1:] or ["gem15", "osm"]
    if "gem15" in what:
        gem15()
    if "osm" in what:
        osm()

"""El contorno de cada zona en cada cuadro: lo dibujado, sin el fondo negro que lo rodea.

(No son las siluetas de visor/siluetas.js, que borran lo que queda detras de un edificio.)

Los cuadros de las zonas son RGB sin transparencia: fuera de la zona (las esquinas del recuadro y el cielo
sobre el borde de atras) traen el color de fondo BG de motor.py. Con la maqueta debajo (maqueta.py), ese
negro la taparia; el visor recorta cada zona con su contorno y asi la maqueta se ve alrededor.

El contorno sale de las imagenes ya dibujadas, columna por columna: del primer pixel que no es BG al
ultimo. Dentro de ese sobre todo es dibujo (el suelo, el canto y los edificios que se paran en el), salvo
unos pocos pixeles sueltos entre copas de arbol y antenas. El poligono se agranda un poco antes de
simplificarlo, para que no corte nunca un edificio: alrededor queda un borde de 1 a 3 px de fondo (en los
cuadros de giro, mas grueso: hasta ~8 px de la imagen chica).

- vistas fijas: de sus cuadros sin perdida, en px ya ampliados (los de view.json)
- cuadros de giro: de la imagen chica (con perdida: se toma "casi BG"), en px de esa imagen; la version
  nitida (hi) usa el mismo poligono escalado por hi.width / width

Deja tiles/contornos.json y le pone al manifiesto {"contornos": {"file": "contornos.json", "build": ...}}. Lo
llama render.py al rehacer el manifiesto principal; a mano: python contornos.py. Una zona cuyo build no cambio
reusa lo que ya habia. El visor la pide recien cuando hace falta la maqueta; una zona sin contorno (o
con otro build) se dibuja sin recortar, como antes.
"""
import hashlib
import json
import os
import sys
import time

import numpy as np
from PIL import Image
from shapely.geometry import MultiPolygon, Polygon, box
from shapely.ops import unary_union

BG = (14, 13, 19)  # motor.BG
TILES = "tiles"
FILE = "contornos.json"


def _envelope(mask, block, scale):
    """Poligono (shapely) que cubre, por bloques de `block` columnas, del primer al ultimo pixel True."""
    H, W = mask.shape
    nb = -(-W // block)
    pad = np.zeros((H, nb * block), bool)
    pad[:, :W] = mask
    m = pad.reshape(H, nb, block).any(2)
    has = m.any(0)
    top = m.argmax(0)
    bot = H - m[::-1].argmax(0)  # exclusivo
    parts = []
    i = 0
    while i < nb:
        if not has[i]:
            i += 1
            continue
        j = i
        while j < nb and has[j]:
            j += 1
        pts = []
        for c in range(i, j):
            pts += [(c * block, top[c]), ((c + 1) * block, top[c])]
        for c in range(j - 1, i - 1, -1):
            pts += [((c + 1) * block, bot[c]), (c * block, bot[c])]
        parts.append(Polygon([(x * scale, y * scale) for x, y in pts]).buffer(0))
        i = j
    return unary_union(parts) if parts else None


def _flat(geom, tol, W, H, pad=0.5):
    """El poligono agrandado `tol` y simplificado (queda por fuera del original), recortado al cuadro,
    como listas planas de enteros [x0, y0, x1, y1, ...]."""
    g = geom.buffer(tol, join_style=2, mitre_limit=2).simplify(tol * 0.9, preserve_topology=True)
    if pad:
        g = g.buffer(pad, join_style=2, mitre_limit=2)
    g = g.intersection(box(0, 0, W, H))
    polys = list(g.geoms) if isinstance(g, MultiPolygon) else [g]
    out = []
    for p in polys:
        if p.is_empty or p.area < 4:
            continue
        xy = np.round(np.asarray(p.exterior.coords)[:-1]).astype(int)
        out.append(xy.ravel().tolist())
    return out


def vista(dirpath, v):
    """Contorno de una vista fija, de sus cuadros sin perdida (dibujo base), en px ya ampliados."""
    U = v["scale"]
    tw, th = v["tile_w"] // U, v["tile_h"] // U
    W, H = v["width"] // U, v["height"] // U
    mask = np.zeros((H, W), bool)
    for t in v["tiles"]:
        a = np.asarray(Image.open(os.path.join(dirpath, t["file"])).convert("RGB"))
        m = (a[..., 0] != BG[0]) | (a[..., 1] != BG[1]) | (a[..., 2] != BG[2])
        y0, x0 = t["row"] * th, t["col"] * tw
        hh, ww = min(m.shape[0], H - y0), min(m.shape[1], W - x0)
        mask[y0:y0 + hh, x0:x0 + ww] |= m[:hh, :ww]
    env = _envelope(mask, 1, U)
    return _flat(env, U, v["width"], v["height"], pad=0) if env is not None else []


def giro(dirpath, f):
    """Contorno de un cuadro de giro, de su imagen chica (webp con perdida), en px de esa imagen."""
    a = np.asarray(Image.open(os.path.join(dirpath, f["file"])).convert("RGB")).astype(np.int16)
    d = np.abs(a - np.array(BG, np.int16)).max(2)
    # mas grueso que el de las vistas fijas: un cuadro de giro se ve ~1/3 s y con 64 por zona eran el 96% del
    # archivo (1.4 MB). Con bloques de 6 px y 8 px de holgura queda ~7 veces mas chico y un borde de fondo
    # de unos pocos px de pantalla mientras gira
    env = _envelope(d > 10, 6, 1)
    return _flat(env, 8, f["width"], f["height"]) if env is not None else []


def zona(root, views, motion):
    vs = {str(v["heading"]): vista(os.path.join(root, v["dir"]), v) for v in views}
    ms = {str(f["heading"]): giro(os.path.join(root, "motion"), f) for f in motion}
    return {"views": vs, "motion": ms}


def main(tiles=TILES, quiet=False):
    mpath = os.path.join(tiles, "manifest.json")
    with open(mpath, encoding="utf-8") as fh:
        mm = json.load(fh)
    old = {}
    if os.path.exists(os.path.join(tiles, FILE)):
        try:
            with open(os.path.join(tiles, FILE), encoding="utf-8") as fh:
                old = json.load(fh)
        except (OSError, ValueError):
            old = {}
    out, t0 = {}, time.time()
    for slug, root, z in [("miraflores", tiles, mm)] + [(z["slug"], os.path.join(tiles, z["dir"]), z)
                                                       for z in mm.get("zones", [])]:
        if old.get(slug, {}).get("build") == z["build"]:
            out[slug] = old[slug]
            continue
        t1 = time.time()
        out[slug] = {"build": z["build"], **zona(root, z["views"], z.get("motion", []))}
        if not quiet:
            n = sum(len(p) for fr in (out[slug]["views"], out[slug]["motion"]) for ps in fr.values() for p in ps) // 2
            print(f"contorno {slug}: {n} puntos, {time.time() - t1:.0f} s")
    data = json.dumps(out, separators=(",", ":"))
    with open(os.path.join(tiles, FILE), "w", encoding="utf-8") as fh:
        fh.write(data)
    # el build va en el ?b= con que lo pide el visor: cambia si cambia cualquier zona
    mm["contornos"] = {"file": FILE, "build": int(hashlib.md5(data.encode()).hexdigest()[:8], 16)}
    with open(mpath, "w", encoding="utf-8") as fh:
        json.dump(mm, fh, indent=1)
    if not quiet:
        print(f"{FILE}: {len(out)} zona(s), {os.path.getsize(os.path.join(tiles, FILE)) / 1024:.0f} KB, {time.time() - t0:.0f} s")
    return out


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else TILES)

"""La maqueta: toda Lima Metropolitana en grueso, debajo de las zonas, para que el mapa nunca se vea negro.

Lleva solo lo grande: el mar y la costa, los rios, los cerros (con el relieve del terreno de GEM-15), los
parques, las avenidas principales y las manzanas como bloques, con la altura de cada celda tomada directo de
la grilla de GEM-15 (superficie menos terreno). Se dibuja con la misma proyeccion que render.py (el mismo
origen, zonas.ORIGEN_BBOX, y los mismos rumbos) pero a 1/DEN de la densidad, con colores apagados para que no
se confunda con una zona terminada. El visor la pone debajo de todo y solo se ve donde no hay zona.

El suelo de la maqueta esta a la altura del fondo de las zonas (BASE_Z de motor.py, la "mesa" de la malla): las
zonas quedan como piezas sobre ella. Dentro del recuadro de cada zona ya dibujada se aplana (sin relieve ni
bloques), para que nada asome por encima de la zona.

Datos (fuera de git, en data/maqueta/; se bajan con python maqueta_datos.py):
  gem15_dsm.npy, gem15_dtm.npy, gem15.json   superficie y terreno de GEM-15 (15 m, UTM 18S)
  osm.json                                   rios, agua, parques y avenidas de OSM (si falta, sin ellos)

Salida: tiles/maqueta/maqueta.json (el indice, unos KB: por fila de cada vista, de que columna a cual hay
cuadros) y tiles/maqueta/h{rumbo}/{fila}_{col}.webp. Al manifiesto principal se le cuelga
{"maqueta": {"file": "maqueta/maqueta.json", "build": ...}} (lo vuelve a poner render.py cuando rehace el
manifiesto). Una zona nueva (o un recuadro que cambia) pide volver a correrla, para aplanar debajo.

Uso:  python maqueta.py                 las 8 vistas a 1/8
      python maqueta.py --rumbos 0 --den 16 --prueba DIR   una vista en DIR, para medir (no toca tiles/)
Necesita numba y scipy (como el resto del render). Ver docs/visor.md, «Maqueta de fondo».
"""
import argparse
import hashlib
import json
import math
import os
import sys
import time

import numba as nb
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as ndi

import zones as zonas
from basemap_data import DIR, LIMA_BBOX

# ---- proyeccion: la de motor.py ----------------------------------------------------------
LAT0 = (zonas.ORIGEN_BBOX[0] + zonas.ORIGEN_BBOX[2]) / 2
LON0 = (zonas.ORIGEN_BBOX[1] + zonas.ORIGEN_BBOX[3]) / 2
MX = 111320 * math.cos(math.radians(LAT0))
MY = 110574
S, SZ, U = 1.5, 1.25, 2          # motor.S, motor.SZ, motor.UPSCALE
BASE_Z = -66.0                   # motor.BASE_Z: el fondo de las zonas, aqui el suelo
SEA_Z = -2.0                     # el mar, un poco mas abajo que el suelo de la maqueta
HEADINGS = [0, 45, 90, 135, 180, 225, 270, 315]
TILE = 512
TILES = "tiles"

# ---- relieve: los cerros sobre el llano, no la altura sobre el mar ------------------------
# Lima sube de 0 m en la costa a ~800 m en Chosica y las zonas se dibujan planas: con la altura de verdad Ate
# quedaria 300 m sobre la maqueta. Se usa lo que el terreno sube sobre el fondo de su entorno (minimo en 3 km,
# suavizado), con un umbral suave (lo que sube menos de ~25 m no se nota) y las alturas grandes comprimidas
# (los Andes del borde subirian 2000 m y taparian todo)
REL_WIN = 3000.0   # m: ventana del minimo
REL_SMOOTH = 900.0  # m: suavizado de ese fondo
REL_KNEE = 25.0    # m: umbral suave
REL_COMP = 160.0   # m: desde aqui la altura crece como un logaritmo
REL_COMP_K = 70.0
BLOCK_MIN = 2.5    # m de superficie sobre el terreno desde los que una celda es manzana
BLOCK_STEP = 3.0   # las alturas de las manzanas van en escalones (se lee como bloques, no como ruido)
FLAT_FEATHER = 400.0  # m alrededor del recuadro de cada zona en que el relieve vuelve de a poco


def to_w(lat, lon):
    return (lon - LON0) * MX, (lat - LAT0) * MY


def from_w(x, y):
    return y / MY + LAT0, x / MX + LON0


# ---- UTM 18S (la grilla de GEM-15), en numpy: serie de Krueger, error de milimetros -----------------
def utm18s(lat, lon):
    a, f, k0, lon0 = 6378137.0, 1 / 298.257223563, 0.9996, -75.0
    n = f / (2 - f)
    A = a / (1 + n) * (1 + n * n / 4 + n ** 4 / 64)
    al = [n / 2 - 2 * n * n / 3 + 5 * n ** 3 / 16, 13 * n * n / 48 - 3 * n ** 3 / 5, 61 * n ** 3 / 240]
    phi, lam = np.radians(lat), np.radians(lon - lon0)
    c = 2 * math.sqrt(n) / (1 + n)
    t = np.sinh(np.arctanh(np.sin(phi)) - c * np.arctanh(c * np.sin(phi)))
    xi, eta = np.arctan2(t, np.cos(lam)), np.arctanh(np.sin(lam) / np.sqrt(1 + t * t))
    E, N = eta.copy(), xi.copy()
    for j, aj in enumerate(al, 1):
        E += aj * np.cos(2 * j * xi) * np.sinh(2 * j * eta)
        N += aj * np.sin(2 * j * xi) * np.cosh(2 * j * eta)
    return 500000 + k0 * A * E, 10000000 + k0 * A * N


# ---- la grilla del mundo ----------------------------------------------------------------------
class Grilla:
    """Celdas de g metros sobre el mundo sin girar; fila 0 al norte. x de la columna i: X0 + (i + .5) g."""

    def __init__(self, g):
        S_, W_, N_, E_ = LIMA_BBOX
        self.g = g
        self.X0, self.Y0 = to_w(S_, W_)
        X1, Y1 = to_w(N_, E_)
        self.nx, self.ny = int(math.ceil((X1 - self.X0) / g)), int(math.ceil((Y1 - self.Y0) / g))
        self.Y1 = self.Y0 + self.ny * g

    def xs(self):
        return self.X0 + (np.arange(self.nx) + 0.5) * self.g

    def ys(self):
        return self.Y1 - (np.arange(self.ny) + 0.5) * self.g


def gem15_nativo():
    """Relieve (m sobre el llano, ya comprimido), altura de manzana y mar en la grilla de GEM-15."""
    t0 = time.time()
    dtm = np.load(f"{DIR}/gem15_dtm.npy")
    dsm = np.load(f"{DIR}/gem15_dsm.npy")
    with open(f"{DIR}/gem15.json") as fh:
        meta = json.load(fh)
    px = meta["transform"][0]
    nan = np.isnan(dtm)
    # el mar: lo sin dato que toca el borde oeste o sur. Lo demas sin dato (nubes, huecos) se llena con el vecino
    lab, n = ndi.label(nan)
    edge = set(np.unique(lab[:, 0])) | set(np.unique(lab[-1, :])) | set(np.unique(lab[0, :int(lab.shape[1] * .3)]))
    edge.discard(0)
    sea = np.isin(lab, list(edge))
    hole = nan & ~sea
    if hole.any():
        idx = ndi.distance_transform_edt(np.isnan(np.where(sea, 0, dtm)), return_distances=False, return_indices=True)
        dtm = np.where(sea, 0, dtm)[tuple(idx)]
        dsm = np.where(sea, 0, np.where(np.isnan(dsm), dtm, dsm))[tuple(idx)]
    dtm = np.where(sea, 0, dtm).astype(np.float32)
    dsm = np.where(sea, 0, np.where(np.isnan(dsm), dtm, dsm)).astype(np.float32)
    # relieve sobre el fondo del entorno
    w = int(REL_WIN / px)
    base = ndi.minimum_filter(dtm, size=w, mode="nearest")
    base = ndi.gaussian_filter(base, REL_SMOOTH / px, mode="nearest")
    rel = np.maximum(dtm - base, 0)
    rel = rel - REL_KNEE + REL_KNEE * np.exp(-rel / REL_KNEE)  # umbral suave: 0 en 0, pendiente 1 lejos
    big = rel > REL_COMP
    rel[big] = REL_COMP + REL_COMP_K * np.log1p((rel[big] - REL_COMP) / REL_COMP_K)
    rel = ndi.gaussian_filter(rel, 1.0).astype(np.float32)  # sin el ruido de 15 m del terreno
    blk = dsm - dtm
    blk = ndi.median_filter(blk, size=3)
    blk = np.where(blk >= BLOCK_MIN, blk, 0).astype(np.float32)
    rel[sea] = 0
    print(f"gem15: {dtm.shape[1]}x{dtm.shape[0]}, mar {sea.mean() * 100:.0f}%, huecos {hole.sum()}, "
          f"relieve max {rel.max():.0f} m, {time.time() - t0:.0f} s", flush=True)
    return meta, rel, blk, sea


def remuestrear(G, meta, rel, blk, sea):
    """De la grilla UTM de GEM-15 a la del mundo: relieve bilineal, manzanas y mar al vecino."""
    t0 = time.time()
    a, _, c, _, e, f = meta["transform"]
    # la proyeccion es suave: se calcula exacta cada ~1 km y se interpola
    xs, ys = G.xs(), G.ys()
    step = max(1, int(1000 / G.g))
    xc, yc = xs[::step], ys[::step]
    if xc[-1] != xs[-1]:
        xc = np.append(xc, xs[-1])
    if yc[-1] != ys[-1]:
        yc = np.append(yc, ys[-1])
    XX, YY = np.meshgrid(xc, yc)
    la, lo = from_w(XX, YY)
    E, N = utm18s(la, lo)
    cc, rr = (E - c) / a, (N - f) / e  # columna y fila (continuas) de GEM-15
    R = np.empty((G.ny, G.nx), np.float32)
    B = np.empty((G.ny, G.nx), np.float32)
    SEA = np.empty((G.ny, G.nx), bool)
    # por franjas de filas, para no tener todas las coordenadas en memoria
    from scipy.interpolate import RegularGridInterpolator as RGI
    ic = RGI((-yc, xc), cc)  # -y: creciente
    ir = RGI((-yc, xc), rr)
    for j0 in range(0, G.ny, 512):
        yy = ys[j0:j0 + 512]
        P = np.stack(np.meshgrid(-yy, xs, indexing="ij"), -1)
        C, Rr = ic(P), ir(P)
        R[j0:j0 + 512] = ndi.map_coordinates(rel, [Rr, C], order=1, mode="nearest")
        ci, ri = np.clip(np.rint(C).astype(int), 0, rel.shape[1] - 1), np.clip(np.rint(Rr).astype(int), 0, rel.shape[0] - 1)
        B[j0:j0 + 512] = blk[ri, ci]
        SEA[j0:j0 + 512] = sea[ri, ci]
    print(f"grilla {G.nx}x{G.ny} de {G.g} m: {time.time() - t0:.0f} s", flush=True)
    return R, B, SEA


# ---- clases y colores --------------------------------------------------------------------------
SEA, WATER, CERRO, URB, BLOCK, PARK, ROAD, FARM, PISTA, ARENA = range(1, 11)


def apagado(c, sat=0.42, k=0.86, gris=(120, 120, 126)):
    """El color de la zona, desaturado y algo hundido hacia un gris frio: se lee como boceto, no como zona."""
    m = sum(c) / 3
    c = [m + (v - m) * sat for v in c]
    return tuple(int(round(v * k + g * (1 - k) * 0.55)) for v, g in zip(c, gris))


# tope, cara izquierda y cara derecha de cada clase (de la paleta de motor.py, apagados)
PALETA = {
    SEA: (44, 96, 128), WATER: (78, 150, 196), CERRO: (170, 152, 124), URB: (200, 188, 165),
    BLOCK: (186, 180, 170), PARK: (104, 156, 76), ROAD: (92, 92, 104), FARM: (128, 150, 92),
    PISTA: (128, 126, 132), ARENA: (196, 190, 180),
}
FACHADA = (214, 200, 176)


def paletas():
    top = np.zeros((16, 3), np.float32)
    left = np.zeros((16, 3), np.float32)
    right = np.zeros((16, 3), np.float32)
    for k, c in PALETA.items():
        a = apagado(c)
        top[k] = a
        f = apagado(FACHADA) if k == BLOCK else a
        left[k] = [v * 0.86 for v in f]
        right[k] = [v * 0.68 for v in f]
    return top, left, right


# ---- OSM: rios, agua, parques, avenidas ---------------------------------------------------------
ANCHO = {  # m de ancho de cada linea
    ("highway", "motorway"): 34, ("highway", "trunk"): 30, ("highway", "primary"): 22, ("highway", "secondary"): 15,
    ("highway", "motorway_link"): 10, ("highway", "trunk_link"): 10,
    ("waterway", "river"): 36, ("waterway", "canal"): 8,
    ("aeroway", "runway"): 45, ("aeroway", "taxiway"): 20,
}
AREA = [  # (clave, valores, clase); en este orden, lo de despues pisa a lo de antes
    ("landuse", {"farmland", "orchard", "meadow"}, FARM),
    ("landuse", {"grass", "recreation_ground", "cemetery"}, PARK),
    ("leisure", {"park", "golf_course", "pitch", "garden"}, PARK),
    ("aeroway", {"apron"}, PISTA),
    ("natural", {"water"}, WATER),
]


def _anillos(members):
    """Une los trozos de los miembros 'outer' de una relacion en anillos cerrados (los 'inner' no se usan)."""
    segs = [[(p["lat"], p["lon"]) for p in m["geometry"]] for m in members
            if m.get("type") == "way" and m.get("role", "outer") in ("outer", "") and m.get("geometry")]
    rings = []
    while segs:
        r = segs.pop()
        for _ in range(len(segs) + 1):
            if r[0] == r[-1]:
                break
            for i, s in enumerate(segs):
                if s[0] == r[-1]:
                    r += s[1:]
                elif s[-1] == r[-1]:
                    r += s[::-1][1:]
                elif s[-1] == r[0]:
                    r = s + r[1:]
                elif s[0] == r[0]:
                    r = s[::-1] + r[1:]
                else:
                    continue
                segs.pop(i)
                break
            else:
                break
        if len(r) >= 4 and r[0] == r[-1]:
            rings.append(r)
    return rings


def osm(G, K):
    path = f"{DIR}/osm.json"
    if not os.path.exists(path):
        print("sin data/maqueta/osm.json: la maqueta sale sin rios, parques ni avenidas (python maqueta_datos.py osm)")
        return
    t0 = time.time()
    with open(path, encoding="utf-8") as fh:
        els = json.load(fh)["elements"]

    def px(pts):
        out = []
        for la, lo in pts:
            x, y = to_w(la, lo)
            out.append(((x - G.X0) / G.g, (G.Y1 - y) / G.g))
        return out

    im = Image.fromarray(K)
    dr = ImageDraw.Draw(im)
    for key, vals, cls in AREA:
        for e in els:
            t = e.get("tags", {})
            if t.get(key) not in vals:
                continue
            if e["type"] == "way" and e.get("geometry") and len(e["geometry"]) >= 4 \
                    and e["geometry"][0] == e["geometry"][-1]:
                rings = [[(p["lat"], p["lon"]) for p in e["geometry"]]]
            elif e["type"] == "relation":
                rings = _anillos(e.get("members", []))
            else:
                continue
            for r in rings:
                dr.polygon(px(r), fill=cls)
    n = 0
    for (key, val), w in sorted(ANCHO.items(), key=lambda kv: kv[0][0] != "highway"):  # el agua y las pistas encima
        cls = WATER if key == "waterway" else PISTA if key == "aeroway" else ROAD
        lw = max(1, int(round(w / G.g)))
        for e in els:
            if e["type"] != "way" or e.get("tags", {}).get(key) != val or not e.get("geometry"):
                continue
            if key == "highway" and e["tags"].get("tunnel") in ("yes", "building_passage"):
                continue
            pts = px([(p["lat"], p["lon"]) for p in e["geometry"]])
            dr.line(pts, fill=cls, width=lw, joint="curve" if lw > 2 else None)
            n += 1
    K[:] = np.asarray(im)
    print(f"osm: {len(els)} elementos, {n} lineas, {time.time() - t0:.0f} s", flush=True)


# ---- todo junto en la grilla ------------------------------------------------------------------
def zonas_hechas(tiles=TILES):
    """Los recuadros (sur, oeste, norte, este) de Miraflores y de las zonas que ya estan en el manifiesto."""
    try:
        with open(os.path.join(tiles, "manifest.json"), encoding="utf-8") as fh:
            mm = json.load(fh)
    except OSError:
        return []
    out = [mm["views"][0]["bbox"]]
    out += [z["views"][0]["bbox"] for z in mm.get("zones", [])]
    return out


def mundo(g, tiles=TILES):
    G = Grilla(g)
    meta, rel, blk, sea = gem15_nativo()
    R, B, SEAm = remuestrear(G, meta, rel, blk, sea)
    del rel, blk, sea
    t0 = time.time()
    K = np.full((G.ny, G.nx), CERRO, np.uint8)
    # la ciudad: donde hay muchas manzanas alrededor (en un radio de ~150 m) el suelo es vereda, no cerro
    dens = ndi.uniform_filter((B > 0).astype(np.float32), size=max(3, int(300 / g)))
    K[dens > 0.18] = URB
    K[B > 0] = BLOCK
    osm(G, K)
    K[SEAm & (K != WATER)] = SEA
    # sobre el agua, los parques y las pistas no hay manzanas: lo que GEM-15 ve ahi son arboles y puentes
    B[(K == WATER) | (K == SEA) | (K == ROAD) | (K == PISTA)] = 0
    park = (K == PARK) | (K == FARM)
    B[park] = np.where(B[park] > 4, 2.0, 0)  # los arboles de un parque, como un bulto bajo
    K[(K == BLOCK) & (B == 0)] = URB
    B = np.where(B > 0, np.maximum(BLOCK_STEP, np.round(B / BLOCK_STEP) * BLOCK_STEP), 0)
    B = np.minimum(B, 150).astype(np.float32)
    # la arena: tierra junto al mar que esta casi al nivel del mar
    near = ndi.binary_dilation(SEAm, iterations=max(1, int(40 / g)))
    K[near & ~SEAm & (R < 3) & (K == CERRO)] = ARENA
    R[SEAm] = SEA_Z
    # aplanar dentro de las zonas ya dibujadas
    xs, ys = G.xs(), G.ys()
    for s_, w_, n_, e_ in zonas_hechas(tiles):
        x0, y0 = to_w(s_, w_)
        x1, y1 = to_w(n_, e_)
        m = FLAT_FEATHER
        i0, i1 = np.searchsorted(xs, [x0 - m, x1 + m])
        j0, j1 = np.searchsorted(-ys, [-(y1 + m), -(y0 - m)])
        if i0 >= i1 or j0 >= j1:
            continue
        dx = np.maximum(np.maximum(x0 - xs[i0:i1], xs[i0:i1] - x1), 0)
        dy = np.maximum(np.maximum(y0 - ys[j0:j1], ys[j0:j1] - y1), 0)
        wgt = np.clip(np.hypot(dy[:, None], dx[None, :]) / m, 0, 1).astype(np.float32)
        sub = R[j0:j1, i0:i1]
        land = sub > 0
        sub[land] = sub[land] * wgt[land]
        inside = wgt == 0
        B[j0:j1, i0:i1][inside] = 0
        Ks = K[j0:j1, i0:i1]
        Ks[inside & (Ks == BLOCK)] = URB
    print(f"clases y aplanado: {time.time() - t0:.0f} s", flush=True)
    return G, R, B, K


# ---- el dibujo: voxel-space por columna de pantalla, de adelante hacia atras ----------------------
@nb.njit(parallel=True, cache=True, fastmath=True)
def _columnas(R, B, K, X0, Y1, g, CO, SI, Sm, SZm, OXm, OYm, c0, out, top, left, right, tmin, tmax, dt):
    ny, nx = R.shape
    H, ncol = out.shape[0], out.shape[1]
    for ci in nb.prange(ncol):
        u = (c0 + ci + 0.5 - OXm) / Sm  # x' - y'
        ymin = -1.0  # sin nada todavia: la primera muestra llena solo su propio alto, sin faldon
        foot = g * Sm + 1.0
        t = tmin
        bprev = 0.0
        while t < tmax:
            xr, yr = (t + u) * 0.5, (t - u) * 0.5
            x, y = CO * xr + SI * yr, -SI * xr + CO * yr
            fi, fj = (x - X0) / g - 0.5, (Y1 - y) / g - 0.5
            if fi < 0 or fj < 0 or fi >= nx - 1 or fj >= ny - 1:
                t += dt
                bprev = 0.0
                continue
            i, j = int(fi), int(fj)
            ax, ay = fi - i, fj - j
            r = (R[j, i] * (1 - ax) + R[j, i + 1] * ax) * (1 - ay) + (R[j + 1, i] * (1 - ax) + R[j + 1, i + 1] * ax) * ay
            ii, jj = int(fi + 0.5), int(fj + 0.5)
            b = B[jj, ii]
            z = r + b
            sy = -t * Sm * 0.5 - z * SZm + OYm
            if ymin < 0:
                ymin = sy + foot
            if sy < ymin:
                k = K[jj, ii]
                p0 = int(math.ceil(sy - 0.5))
                if p0 < 0:
                    p0 = 0
                p1 = int(math.ceil(ymin - 0.5))
                if p1 > H:
                    p1 = H
                wall = b - bprev > 1.5
                if wall:
                    # la cara que se ve: la que da al vecino mas bajo, hacia -x' (izquierda) o -y' (derecha)
                    xa, ya = CO * (xr - g) + SI * yr, -SI * (xr - g) + CO * yr
                    xb, yb = CO * xr + SI * (yr - g), -SI * xr + CO * (yr - g)
                    ia = min(max(int((xa - X0) / g), 0), nx - 1)
                    ja = min(max(int((Y1 - ya) / g), 0), ny - 1)
                    ib = min(max(int((xb - X0) / g), 0), nx - 1)
                    jb = min(max(int((Y1 - yb) / g), 0), ny - 1)
                    pal = left if B[ja, ia] <= B[jb, ib] else right
                    cr, cg, cb = pal[k, 0], pal[k, 1], pal[k, 2]
                else:
                    # tope: luz desde la izquierda de la pantalla (-x', +y'), segun la pendiente del relieve
                    i0, i1 = max(i - 1, 0), min(i + 2, nx - 1)
                    j0, j1 = max(j - 1, 0), min(j + 2, ny - 1)
                    gx = (R[j, i1] - R[j, i0]) / ((i1 - i0) * g)
                    gy = (R[j0, i] - R[j1, i]) / ((j1 - j0) * g)
                    gxr, gyr = CO * gx - SI * gy, SI * gx + CO * gy
                    sh = 1.0 + 0.9 * (gxr - gyr)
                    if b > 0:
                        sh += 0.04 * (((ii * 73856093) ^ (jj * 19349663)) % 5 - 2)  # techos de a poco distintos
                    sh = min(max(sh, 0.55), 1.3)
                    sh = round(sh * 16) / 16  # pocos tonos: comprime mejor y se ve como pixel art
                    cr, cg, cb = top[k, 0] * sh, top[k, 1] * sh, top[k, 2] * sh
                for p in range(p0, p1):
                    out[p, ci, 0] = min(cr, 255.0)
                    out[p, ci, 1] = min(cg, 255.0)
                    out[p, ci, 2] = min(cb, 255.0)
                    out[p, ci, 3] = 255
                ymin = sy
            bprev = b
            t += dt
    return out


def vista(G, R, B, K, heading, den, outdir, rel, fmt):
    """Dibuja un rumbo en cuadros de TILE px; deja los no vacios en outdir y devuelve su entrada del indice."""
    t0 = time.time()
    CO, SI = math.cos(math.radians(heading)), math.sin(math.radians(heading))
    if heading == 0:
        CO, SI = 1.0, 0.0
    Sm, SZm = S / den, SZ / den
    corners = []
    for x in (G.X0, G.X0 + G.nx * G.g):
        for y in (G.Y0, G.Y1):
            corners.append((CO * x - SI * y, SI * x + CO * y))
    us = [a - b for a, b in corners]
    ts = [a + b for a, b in corners]
    zmax = float(R.max() + B.max())
    minx, maxx = min(us) * Sm, max(us) * Sm
    miny = min(-t * Sm / 2 for t in ts) - zmax * SZm
    maxy = max(-t * Sm / 2 for t in ts) - SEA_Z * SZm
    OXm, OYm = -minx + 2, -miny + 2
    W, H = int(math.ceil(maxx - minx)) + 4, int(math.ceil(maxy - miny)) + 4
    top, left, right = paletas()
    dt = G.g * 0.5
    os.makedirs(outdir, exist_ok=True)
    ncols, nrows = -(-W // TILE), -(-H // TILE)
    tiles, size = [], 0
    for c in range(ncols):
        c0 = c * TILE
        w = min(TILE, W - c0)
        strip = np.zeros((H, w, 4), np.uint8)
        _columnas(R, B, K, G.X0, G.Y1, G.g, CO, SI, Sm, SZm, OXm, OYm, c0, strip, top, left, right,
                  min(ts) - 2 * G.g, max(ts) + 2 * G.g, dt)
        for r in range(nrows):
            part = strip[r * TILE:(r + 1) * TILE]
            if not part[..., 3].any():
                continue
            name = f"{r}_{c}.webp"
            im = Image.fromarray(part, "RGBA")
            if part[..., 3].all():
                im = im.convert("RGB")
            if fmt == "lossless":
                im.save(os.path.join(outdir, name), lossless=True, quality=60, method=4)
            else:
                im.save(os.path.join(outdir, name), quality=int(fmt), method=4)
            size += os.path.getsize(os.path.join(outdir, name))
            tiles.append((r, c))
    # el indice no lista los cuadros (serian ~8000 en las 8 vistas): por fila, de que columna a cual hay. Los
    # pocos vacios entre medio se guardan transparentes, asi el visor arma el nombre ({fila}_{col}.webp) solo
    spans = [None] * nrows
    for r, c in tiles:
        spans[r] = [min(c, spans[r][0]), max(c, spans[r][1])] if spans[r] else [c, c]
    have = set(tiles)
    for r, sp in enumerate(spans):
        for c in range(sp[0], sp[1] + 1) if sp else ():
            if (r, c) not in have:
                name = f"{r}_{c}.webp"
                h_, w_ = min(TILE, H - r * TILE), min(TILE, W - c * TILE)
                Image.new("RGBA", (w_, h_)).save(os.path.join(outdir, name), lossless=True)
                size += os.path.getsize(os.path.join(outdir, name))
    # de metros del mundo (sin girar) a px de la maqueta, en el plano de su suelo (z = BASE_Z): el visor corre
    # la imagen -BASE_Z * SZ hacia abajo despues de girarla, como la malla
    affine = [Sm * (CO - SI), -Sm / 2 * (CO + SI), Sm * (-SI - CO), -Sm / 2 * (CO - SI), OXm, OYm]
    n = sum(sp[1] - sp[0] + 1 for sp in spans if sp)
    print(f"h{heading}: {W}x{H} px, {n} cuadros de {ncols * nrows}, {size / 1e6:.1f} MB, "
          f"{time.time() - t0:.0f} s", flush=True)
    return {"heading": heading, "dir": rel, "width": W, "height": H, "tile_w": TILE, "tile_h": TILE,
            "affine": [round(x, 9) for x in affine], "spans": spans, "n": n, "bytes": size}


def main():
    ap = argparse.ArgumentParser(description="La maqueta de fondo: toda Lima en grueso")
    ap.add_argument("--den", type=int, default=8, help="1/den de la densidad de las zonas (8)")
    ap.add_argument("--rumbos", default=",".join(map(str, HEADINGS)))
    ap.add_argument("--fmt", default="lossless", help="lossless o la calidad webp con perdida (p. ej. 80)")
    ap.add_argument("--prueba", help="carpeta para una prueba: no toca tiles/ ni el manifiesto")
    ap.add_argument("--tiles", default=TILES)
    a = ap.parse_args()
    t0 = time.time()
    g = 7.5 * a.den / 8  # 7.5 m a 1/8 (la mitad de la celda de GEM-15, ~1.4 px de la maqueta), 15 m a 1/16
    G, R, B, K = mundo(g, a.tiles)
    root = a.prueba or os.path.join(a.tiles, "maqueta")
    hs = [int(h) for h in a.rumbos.split(",")]
    views = [vista(G, R, B, K, h, a.den, os.path.join(root, f"h{h}"), f"h{h}", a.fmt) for h in hs]
    src = {k: os.path.getmtime(f"{DIR}/{k}") for k in ("gem15_dsm.npy", "osm.json") if os.path.exists(f"{DIR}/{k}")}
    with open(__file__, "rb") as fh:  # el build cambia si cambian los datos, la densidad, las zonas o el codigo
        code = hashlib.md5(fh.read()).hexdigest()
    build = int(hashlib.md5(json.dumps([src, a.den, a.fmt, zonas_hechas(a.tiles), code]).encode()).hexdigest()[:8], 16)
    # zmax: lo mas alto (m sobre el suelo de la maqueta), para que el visor pida tambien los cuadros de abajo
    # de la pantalla cuyos cerros suben hasta ella
    idx = {"build": build, "den": a.den, "z": BASE_Z, "zmax": round(float(R.max() + B.max()), 1), "views": views,
           "bytes": sum(v["bytes"] for v in views), "fecha": time.strftime("%Y-%m-%d")}
    with open(os.path.join(root, "maqueta.json"), "w") as fh:
        json.dump(idx, fh, separators=(",", ":"))
    if not a.prueba:
        colgar(a.tiles)
    print(f"maqueta: {len(views)} vista(s), {idx['bytes'] / 1e6:.0f} MB, {time.time() - t0:.0f} s")


def colgar(tiles=TILES, mm=None):
    """Le pone al manifiesto principal el puntero a la maqueta (si esta dibujada). Lo usa tambien render.py."""
    path = os.path.join(tiles, "maqueta", "maqueta.json")
    own = mm is None
    if own:
        with open(os.path.join(tiles, "manifest.json"), encoding="utf-8") as fh:
            mm = json.load(fh)
    if os.path.exists(path):
        with open(path, encoding="utf-8") as fh:
            mm["maqueta"] = {"file": "maqueta/maqueta.json", "build": json.load(fh)["build"]}
    else:
        mm.pop("maqueta", None)
    if own:
        with open(os.path.join(tiles, "manifest.json"), "w", encoding="utf-8") as fh:
            json.dump(mm, fh, indent=1)
    return mm


if __name__ == "__main__":
    sys.exit(main())

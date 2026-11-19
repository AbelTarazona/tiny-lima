"""Tiny Lima: dibuja Miraflores como pixel art isometrico a partir de OpenStreetMap.

Uso:  python render.py [data/osm_miraflores.json] --all        (las 8 vistas + manifiesto)
      python render.py [data/osm_miraflores.json] --heading 90 (una sola vista)
      python render.py --preview 384435929 [--heading 90]   (solo un recorte alrededor de ese way, en out/)
Sale: tiles/h<rumbo>/<fila>_<col>.webp + view.json por vista, tiles/motion/m<rumbo>.webp (giro cada 5°),
      tiles/manifest.json con todas,
      out/full.png (la vista de rumbo 0 entera, a media escala) y out/preview_h<rumbo>.png (chica)

Todo es procedural: cada edificio es un prisma con su planta real, la altura sale de
OSM (height / building:levels), si no de GEM-15 (data/gem15_heights.json, ver gem15.py)
y si tampoco esta ahi se estima de forma deterministica a partir de su id.
El relieve tambien: la meseta a z = 0, el acantilado de la Costa Verde (natural=cliff de OSM)
y abajo la playa y el mar a z = LOW_Z.

Rotar la camara = rotar el mundo: to_m devuelve coordenadas ya giradas, asi todo lo demas
(orden de dibujo, paredes visibles) sigue funcionando igual en el marco de la camara.
"""
import argparse
import functools
import hashlib
import json
import math
import os
import subprocess
import sys
import time

import numpy as np
from PIL import Image, ImageChops, ImageColor, ImageDraw

import osm_rel
import overture
import zonas

ap = argparse.ArgumentParser()
ap.add_argument("src", nargs="?", default="data/osm_miraflores.json")
ap.add_argument("--heading", type=int, default=0, help="rumbo en grados; al subirlo el mapa gira en sentido antihorario en pantalla")
ap.add_argument("--all", action="store_true", help="renderiza las 8 vistas y el manifiesto comun")
ap.add_argument("--motion", action="store_true", help="cuadro de giro: una sola imagen liviana, sin cuadros")
ap.add_argument("--preview", metavar="ID", help="solo un recorte alrededor del way, relacion o huella de Overture ID en out/; no toca tiles/")
ap.add_argument("--radius", type=float, default=100, help="con --preview: medio ancho del recorte, en metros")
ARGS = ap.parse_args()
if ARGS.preview and (ARGS.all or ARGS.motion):
    ap.error("--preview va solo, con --heading si hace falta")
SRC = ARGS.src
ZONA, Z = zonas.por_src(SRC)  # cada zona tiene su recuadro y su carpeta de salida (ver zonas.py)
OUT = Z["out"]
HEADINGS = list(range(0, 360, 45))
MOTION_HEADINGS = [h for h in range(0, 360, 5) if h % 45]  # cuadros intermedios para girar fluido

if ARGS.all:
    # cada vista en su propio proceso, varias a la vez; luego los cuadros de giro cada 5 grados
    jobs = [(hd, []) for hd in HEADINGS] + [(hd, ["--motion"]) for hd in MOTION_HEADINGS]
    results, running = {}, []
    PAR = max(2, min(8, (os.cpu_count() or 4) - 2))  # cada vista usa ~1.5 GB de memoria
    while jobs or running:
        while jobs and len(running) < PAR:
            hd, extra = jobs.pop(0)
            running.append((hd, extra, subprocess.Popen([sys.executable, __file__, SRC, "--heading", str(hd), *extra],
                                                        stdout=subprocess.PIPE, text=True)))
        hd, extra, p = running.pop(0)
        out, _ = p.communicate()
        if p.returncode:
            sys.exit(f"fallo la vista {hd}")
        if not extra:
            print(f"rumbo {hd:3d}: {out.strip()}")
        results[(hd, bool(extra))] = out.strip().split(";")[0]
    print(f"{len(MOTION_HEADINGS)} cuadros de giro")
    if len(set(results.values())) != 1:
        sys.exit("las vistas no tienen los mismos objetos: " + repr(results))
    views = []
    for hd in HEADINGS:
        with open(f"{OUT}/h{hd}/view.json") as f:
            views.append(json.load(f))
    for v in views:  # el mismo punto del mundo debe caer donde cada vista dice
        a, b, c, d_, e_, f_ = v["affine"]
        wx, wy = views[0]["start_world"]
        px, py = a * wx + c * wy + e_, b * wx + d_ * wy + f_
        assert math.hypot(px - v["start"][0], py - v["start"][1]) < 3, (v["heading"], px, py, v["start"])
    for name in os.listdir(OUT):  # cuadros sueltos de la version sin rotacion
        if name.endswith(".png"):
            os.remove(os.path.join(OUT, name))
    motion = []
    for hd in MOTION_HEADINGS:
        with open(f"{OUT}/motion/m{hd}.json") as f:
            motion.append(json.load(f))
    with open(f"{OUT}/manifest.json", "w") as f:
        json.dump({"build": int(time.time()), "views": views, "motion": motion,
                   "start": views[0]["start_world"]}, f, indent=1)
    print(f"{len(views)} vistas listas")
    # el manifiesto principal (tiles/) lleva ademas las otras zonas ya dibujadas, para que el visor las ponga
    # en su lugar. Se rehace al terminar cualquier zona: asi da igual en que orden se dibujen
    main = os.path.join(zonas.ZONAS["miraflores"]["out"], "manifest.json")
    if os.path.exists(main):
        with open(main) as f:
            mm = json.load(f)
        mm["zones"] = []
        for slug, z in zonas.ZONAS.items():
            zm = os.path.join(z["out"], "manifest.json")
            if slug == "miraflores" or not os.path.exists(zm):
                continue
            with open(zm) as f:
                zd = json.load(f)
            rel = os.path.relpath(z["out"], zonas.ZONAS["miraflores"]["out"]).replace(os.sep, "/") + "/"
            mm["zones"].append({"slug": slug, "nombre": z["nombre"], "dir": rel, "build": zd["build"], "start": zd["start"],
                                "views": zd["views"], "motion": zd["motion"]})
        with open(main, "w") as f:
            json.dump(mm, f, indent=1)
        print(f"manifiesto principal: {len(mm['zones'])} zona(s) mas: {[z['slug'] for z in mm['zones']]}")
    sys.exit(0)

# ---- area y proyeccion -------------------------------------------------------------------
BBOX = Z["bbox"]  # sur, oeste, norte, este (ver zonas.py)
# el origen es el mismo para todas las zonas, el centro de Miraflores: asi comparten los metros del mundo
LAT0 = (zonas.ORIGEN_BBOX[0] + zonas.ORIGEN_BBOX[2]) / 2
LON0 = (zonas.ORIGEN_BBOX[1] + zonas.ORIGEN_BBOX[3]) / 2
MX = 111320 * math.cos(math.radians(LAT0))  # metros por grado de longitud
MY = 110574                                  # metros por grado de latitud

S = 1.5      # px por metro en el dibujo base (antes de agrandar)
SZ = 1.25    # px por metro de altura
UPSCALE = 2  # cada pixel del dibujo base se ve como 2x2: el look de pixel art
GRID = 6     # 6x6 cuadros
MOTION_Q = 75  # calidad webp de los cuadros de giro
MOTION_K = 0.5  # escala de los cuadros de giro respecto al dibujo base

# relieve: la Costa Verde esta unos 55 m mas abajo que Miraflores
LOW_Z = -55.0     # altura de la playa y el mar
SLOPE_W = 22.0    # ancho en planta de la cara del acantilado
QUEBRADA_ZONE = 15.0  # m desde el eje de la pista de una quebrada: las sendas mas cerca bajan con ella
QUEBRADA_BERM = 2.5   # m de fondo plano (vereda) a cada lado de la pista de la quebrada
QUEBRADA_SLOPE = 1.0  # talud de la quebrada: metros que sube por cada metro que se aleja del fondo
QUEBRADA_WALL = 3.0   # ...y junto a lo que se queda arriba (edificios, calles) hace de muro, mas empinado
QUEBRADA_GAP = 7.0    # medio ancho de los huecos entre cosas de arriba que no se tallan
QUEBRADA_MARGIN = 70  # m alrededor de la pista que cubre la grilla de la quebrada
# zanja: una pista cutting=yes que no sale de la meseta (la Via Expresa) va a una profundidad fija
ZANJA_Z = -7.0     # altura de su fondo (los puentes que la cruzan quedan a ~6 m sobre la pista)
ZANJA_BERM = 2.0   # m de fondo plano a cada lado de sus pistas
ZANJA_NEAR = 22.0  # m: lo que tiene una calzada de la zanja a cada lado a menos de esto va por el fondo
BASE_Z = LOW_Z - 11  # fondo de la maqueta
PROF_S = [0.0, 0.06, 0.2, 0.45, 1.0]   # perfil del acantilado: fraccion del ancho...
PROF_Z = [0.0, 0.3, 0.65, 0.88, 1.0]   # ...y fraccion de la caida (casi vertical arriba, talud abajo)
CLIFF_IDS = [396108935, 1037768403, 170301918, 396108933, 396109499, 394438697]  # natural=cliff, de NO a SE
COAST_ID = 298011453  # natural=coastline: el mar queda a su derecha

HEADING = ARGS.heading % 360
CO, SI = math.cos(math.radians(HEADING)), math.sin(math.radians(HEADING))
if HEADING == 0:
    CO, SI = 1.0, 0.0  # exacto: la vista 0 sale identica a la de antes


def to_w(lat, lon):
    """Metros del mundo, sin girar: +x este, +y norte."""
    return (lon - LON0) * MX, (lat - LAT0) * MY


def rot(x, y):
    return CO * x - SI * y, SI * x + CO * y


def unrot(x, y):
    return CO * x + SI * y, -SI * x + CO * y


def to_m(lat, lon):
    return rot(*to_w(lat, lon))


# Con rumbo 0 la camara esta al suroeste mirando al noreste (el mar de Lima queda al frente):
# +X va arriba a la derecha, +Y arriba a la izquierda.
def iso(x, y, z=0.0):
    return (x - y) * S, -(x + y) * S / 2 - z * SZ


X0, Y0 = to_w(BBOX[0], BBOX[1])
X1, Y1 = to_w(BBOX[2], BBOX[3])
GEO = [rot(X0, Y0), rot(X1, Y0), rot(X1, Y1), rot(X0, Y1)]  # las 4 esquinas, antihorario
CORNERS = [iso(*p) for p in GEO]
PAD_TOP = 140
minx = min(p[0] for p in CORNERS)
maxx = max(p[0] for p in CORNERS)
miny = min(p[1] for p in CORNERS) - PAD_TOP
maxy = max(iso(*p, BASE_Z)[1] for p in GEO) + 4  # el canto baja hasta el fondo de la maqueta
W = int(math.ceil(maxx - minx)) + 8
H = int(math.ceil(maxy - miny))
OX, OY = -minx + 4, -miny


ZOFF = 0.0  # altura del suelo que se esta dibujando: 0 en la meseta, LOW_Z abajo


def P(x, y, z=0.0):
    sx, sy = iso(x, y, z + ZOFF)
    return (round(sx + OX), round(sy + OY))


def inside(x, y, margin=0.0):
    x, y = unrot(x, y)
    return X0 - margin <= x <= X1 + margin and Y0 - margin <= y <= Y1 + margin


def rnd(key, salt=""):
    """Numero 0..1 estable por objeto: el mismo edificio sale igual en cada corrida."""
    h = hashlib.md5(f"{key}{salt}".encode()).digest()
    return int.from_bytes(h[:4], "little") / 2**32


# ---- paleta ------------------------------------------------------------------------------
BG = (14, 13, 19)
GROUND = (200, 188, 165)        # vereda / concreto limeño
GROUND_DARK = (178, 166, 146)
ASPHALT = (74, 74, 86)
ASPHALT_LIGHT = (92, 92, 104)
MARK = (232, 226, 200)
FOOT = (214, 205, 186)
PLAZA = (206, 194, 170)
CYCLE = (176, 92, 80)
BUS_LANE = (112, 72, 72)       # carril exclusivo de buses: asfalto tenido de rojo
GRASS = (104, 156, 76)
GRASS_DARK = (84, 134, 64)
GRASS_LIGHT = (128, 176, 90)
PITCH = (70, 140, 92)
PARKING = (128, 126, 132)
WATER = (78, 150, 196)
SLAB_L = (120, 98, 78)
SLAB_R = (96, 78, 62)
LOW_GROUND = (184, 172, 150)    # Circuito de Playas: tierra y concreto
BEACH = (168, 160, 150)         # las playas de Miraflores son de canto rodado gris
BEACH_DARK = (146, 138, 130)
BEACH_LIGHT = (196, 190, 180)
SCREE = (150, 140, 128)
PIER = (150, 112, 80)
HUACA_GROUND = (190, 168, 134)  # la tierra apisonada del sitio arqueologico
HUACA_ADOBE = (176, 138, 98)   # los muros de adobitos de la piramide
HUACA_TERRACE = (216, 192, 150)
CLIFF_ROCK = (170, 152, 124)
CLIFF_SCREE = (158, 146, 128)
CLIFF_VEG = (96, 128, 72)
SEA_SHALLOW = (82, 150, 160)
SEA_DEEP = (44, 96, 128)
SEA_FOAM = (236, 240, 236)
SEA_FOAM2 = (176, 210, 210)
SEA_SPARK = (214, 236, 240)
SEA_CUT = (40, 84, 118)
WALL = (170, 166, 160)
ZANJA_FLOOR = (142, 141, 140)  # concreto gris del fondo de la Via Expresa
ZANJA_WALL = (128, 126, 122)   # sus muros, mas oscuros que la meseta para que se lea el hundimiento
RAIL = (238, 234, 224)
SHADOW_K = 0.72

FACADES = [
    (238, 232, 218),  # blanco hueso
    (232, 220, 190),  # crema
    (226, 202, 150),  # amarillo ocre, el de las casonas
    (214, 176, 134),  # arena tostada
    (198, 136, 106),  # terracota
    (178, 192, 200),  # gris azulado
    (228, 228, 224),  # blanco frio
    (170, 172, 176),  # concreto
    (206, 188, 162),  # beige
    (196, 206, 182),  # verde agua palido
]


def vivid(c, sat=1.14, con=1.06, mid=150):
    """Un poco mas de saturacion y de contraste: las fachadas se leian algo deslavadas."""
    m = sum(c) / 3
    return tuple(max(0, min(255, round(mid + (m + (v - m) * sat - mid) * con))) for v in c)


FACADES = [vivid(c) for c in FACADES]
GLASS = (110, 150, 176)
ROOFS = [(170, 164, 156), (186, 180, 170), (156, 150, 146), (176, 128, 104), (150, 144, 140)]
WIN_DAY = (60, 78, 96)
SHOPFRONT = (72, 96, 112)
AWNINGS = [(196, 64, 58), (44, 108, 140), (58, 128, 88), (214, 158, 58), (120, 70, 120)]
CAR_COLORS = [(236, 236, 236), (236, 236, 236), (190, 194, 200), (190, 194, 200), (70, 72, 80),
              (40, 42, 48), (176, 48, 44), (44, 82, 150), (226, 186, 52), (226, 186, 52), (120, 130, 90)]
CHURCH_ID = 245447349  # Iglesia Matriz Virgen Milagrosa
CLOTHES = [(240, 240, 236), (196, 64, 58), (58, 108, 170), (226, 186, 52), (120, 176, 120), (232, 150, 170)]
PALM = (64, 120, 58)


def save(im, path, **kw):
    """Image.save con reintentos: en Windows, si otro proceso (git, el indexador, el antivirus)
    tiene el archivo abierto un instante, reescribirlo falla con Errno 22 y se perderia la vista."""
    for i in range(6):
        try:
            return im.save(path, **kw)
        except OSError:
            if i == 5:
                raise
            time.sleep(0.5 * (i + 1))


def deep(c):
    """El contorno de la silueta: el mismo tono muy oscurecido y algo azulado, nunca negro."""
    return (int(c[0] * 0.36 + 10), int(c[1] * 0.36 + 10), int(c[2] * 0.36 + 22))


def shade(c, k):
    return tuple(max(0, min(255, int(v * k))) for v in c)


# ---- datos -------------------------------------------------------------------------------
with open(SRC, encoding="utf-8") as f:
    ELEMENTS = json.load(f)["elements"]
# alturas estimadas desde el aire con GEM-15 (las genera gem15.py); si el archivo no esta, se estiman
GEM15_SRC = os.path.join(os.path.dirname(SRC), "gem15_heights.json")
GEM15 = {}
if os.path.exists(GEM15_SRC):
    with open(GEM15_SRC, encoding="utf-8") as f:
        GEM15 = json.load(f)["heights"]
GEM15_USED = set()  # ids cuya altura salio de GEM-15
# edificios que OSM guarda como relacion multipoligono (contorno + patios): vienen en un archivo aparte y
# solo entran al bucle de edificios, no a los de areas (varios llevan amenity o shop y se pintarian de suelo)
RELS, _notes = osm_rel.load(os.path.join(os.path.dirname(SRC), "osm_relations.json"))
for _n in _notes:
    print("aviso:", _n)
_clash = {e["id"] for e in RELS} & {e["id"] for e in ELEMENTS if e["type"] == "way"}
if _clash:  # way y relacion numeran aparte; todo lo de abajo guarda por id a secas
    sys.exit(f"relaciones con el mismo id que un way del mapa: {sorted(_clash)}")
# huellas que OSM no tiene, de Overture Maps (Google Open Buildings; las genera overture.py): edificios
# genericos, sin tags. Su id es un texto (id GERS), asi que no choca con los numeros de OSM
OV = overture.load(os.path.join(os.path.dirname(SRC), "overture_buildings.json"))
GEM15_PREFIX = {"relation": "r", "overture": "o"}  # claves de gem15_heights.json para lo que no es un way


def geom(e):
    return [to_m(p["lat"], p["lon"]) for p in e.get("geometry", [])]


def closed(pts):
    return len(pts) >= 4 and pts[0] == pts[-1]


def signed_area(pts):
    a = 0.0
    for (x1, y1), (x2, y2) in zip(pts, pts[1:]):
        a += x1 * y2 - x2 * y1
    return a / 2


def centroid(pts):
    xs = [p[0] for p in pts[:-1]] or [p[0] for p in pts]
    ys = [p[1] for p in pts[:-1]] or [p[1] for p in pts]
    return sum(xs) / len(xs), sum(ys) / len(ys)


kennedy = next((geom(e) for e in ELEMENTS if e.get("tags", {}).get("name") == "Parque John F. Kennedy"), None)
KENNEDY_C = centroid(kennedy) if kennedy else to_m(-12.1219, -77.0302)
START_C = to_m(*Z["inicio"]) if "inicio" in Z else KENNEDY_C  # donde abre el visor (en Miraflores, el Kennedy)
CHURCH_NAVE_H, CHURCH_TOWER_H = 14.0, 42.0


def box_pts(cx, cy, ux, uy, l, w):
    """Planta rectangular antihoraria centrada en (cx, cy), largo l a lo largo de (ux, uy)."""
    vx, vy = -uy, ux
    return [(cx + sx * ux * l / 2 + sy * vx * w / 2, cy + sx * uy * l / 2 + sy * vy * w / 2)
            for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1))]


def church_tower(pts):
    """Centro y orientacion del campanario: en la esquina mas cercana al Parque Kennedy."""
    cx, cy = centroid(pts)
    kx, ky = KENNEDY_C
    vx, vy = min(pts[:-1], key=lambda p: math.hypot(p[0] - kx, p[1] - ky))
    ux, uy = cx - vx, cy - vy
    n = math.hypot(ux, uy)
    tx, ty = vx + ux / n * 4.5, vy + uy / n * 4.5  # metido hacia la nave
    (ax, ay), (bx, by) = max(zip(pts, pts[1:]), key=lambda s: math.hypot(s[1][0] - s[0][0], s[1][1] - s[0][1]))
    L = math.hypot(bx - ax, by - ay)
    return tx, ty, (bx - ax) / L, (by - ay) / L, vx, vy


# ---- edificios iconicos hechos a mano ("fichas") -----------------------------------------
# Cada ficha tiene un cuerpo base (la planta entera, de 0 a "base"), la altura total "top" y sus
# partes: prismas ya girados {p: planta antihoraria sin repetir el primer punto, z0, z1, apex?, w?}
# ("apex": termina en punta, "w": el visor le pone ventanas de noche). Las partes se arman desde el
# centro de la planta con ejes y offsets que pasan por rot(), asi que son las mismas en todas las vistas.
MARRIOTT_ID, ROSA_ID = 28993400, 384435929
MARRIOTT_U = (0.522, -0.853)  # eje largo de la medialuna, sin girar: va de noroeste a sureste
MARRIOTT_PODIUM, MARRIOTT_ROOF, MARRIOTT_TOP = 14.0, 89.5, 92.0
ROSA_EAVE, ROSA_ROOF = 8.5, 12.0  # alero y techo plano de la mansarda
ROSA_PAVILION, ROSA_TURRET = (-10.0, 10.0), (5.0, -8.0)  # centros, en metros desde el centro sin girar


def clip_half(poly, ox, oy, ax, ay, lo):
    """Sutherland-Hodgman: la parte del poligono abierto poly donde (p - o)·a >= lo."""
    out = []
    for i, (x2, y2) in enumerate(poly):
        x1, y1 = poly[i - 1]
        s1 = (x1 - ox) * ax + (y1 - oy) * ay - lo
        s2 = (x2 - ox) * ax + (y2 - oy) * ay - lo
        if (s1 >= 0) != (s2 >= 0):
            t = s1 / (s1 - s2)
            out.append((x1 + (x2 - x1) * t, y1 + (y2 - y1) * t))
        if s2 >= 0:
            out.append((x2, y2))
    return out


def clip_band(pts, u, lo, hi):
    """La franja lo <= s <= hi de una planta cerrada, con s medido a lo largo de u (sin girar) desde su
    centro. Girar no cambia los productos punto, asi que la franja es la misma en todas las vistas."""
    cx, cy = centroid(pts)
    ax, ay = rot(*u)
    return clip_half(clip_half(pts[:-1], cx, cy, ax, ay, lo), cx, cy, -ax, -ay, -hi)


def ngon(cx, cy, r, n, a0=0.0):
    """Poligono regular antihorario de n lados alrededor de (cx, cy), girado con el mundo."""
    return [(cx + ox, cy + oy) for ox, oy in
            (rot(r * math.cos(a0 + 2 * math.pi * i / n), r * math.sin(a0 + 2 * math.pi * i / n)) for i in range(n))]


def at_local(pts, lx, ly):
    """Un punto dado en metros desde el centro de la planta (sin girar), en coordenadas giradas."""
    cx, cy = centroid(pts)
    ox, oy = rot(lx, ly)
    return cx + ox, cy + oy


def marriott_tower(pts):
    return clip_band(pts, MARRIOTT_U, -38, 22)  # la torre de vidrio; el resto de la medialuna es el podio


def marriott_parts(pts):
    t = marriott_tower(pts)
    tx, ty = centroid(t + t[:1])
    ux, uy = rot(*MARRIOTT_U)
    return [{"p": t, "z0": MARRIOTT_PODIUM, "z1": MARRIOTT_ROOF, "w": 1},
            {"p": box_pts(tx, ty, ux, uy, 22, 7), "z0": MARRIOTT_ROOF, "z1": MARRIOTT_TOP}]  # cuarto de maquinas


def rosa_parts(pts):
    px, py = at_local(pts, *ROSA_PAVILION)
    tx, ty = at_local(pts, *ROSA_TURRET)
    return [{"p": ngon(px, py, 4.0, 12), "z0": ROSA_EAVE, "z1": 12.5},  # el pabellon redondo
            {"p": ngon(px, py, 4.6, 12), "z0": 12.5, "z1": 16.5, "apex": 1},
            {"p": ngon(tx, ty, 2.2, 8, math.pi / 8), "z0": ROSA_ROOF, "z1": 14.0},  # el torreon octogonal
            {"p": ngon(tx, ty, 2.6, 8, math.pi / 8), "z0": 14.0, "z1": 17.5, "apex": 1}]


# Huaca Pucllana: la gran piramide escalonada de adobitos (cultura Lima, ~200-700 d.C.). En OSM solo esta el
# sitio entero (historic=archaeological_site), asi que la piramide se arma a mano: siete plataformas apiladas,
# cada una metida HUACA_STEP metros adentro de la de abajo. La planta sale de un perfil a lo largo del eje
# largo (s, de sur-suroeste a nor-noreste) con el centro t y el ancho de la base en cada estacion, ajustado al
# modelo de terreno GEM-15 (que incluye la piramide): ~22 m arriba en s -70..-25, la cola norte baja hasta
# ~10 m y el lobulo sur se corre al oeste (+t). Metros desde el centro (promedio de vertices) del sitio.
HUACA_ID = 496000353
HUACA_U = (0.3350, 0.9422)
HUACA_TOP, HUACA_LEVELS, HUACA_STEP = 22.0, 7, 3.5
HUACA_PROFILE = [(-185, 44, 24), (-170, 44, 32), (-140, 40, 48), (-110, 30, 52), (-80, 10, 58), (-50, -5, 60),
                 (-25, -5, 58), (0, -5, 52), (20, -4, 46), (50, 4, 40), (80, 8, 34), (110, 10, 28),
                 (135, 10, 22), (145, 10, 16)]


def huaca_rings(at):
    """Plantas antihorarias (sin repetir el primer punto) de las plataformas, de abajo hacia arriba.
    at(lx, ly) lleva un offset sin girar desde el centro del sitio al sistema de coordenadas que se quiera."""
    n = math.hypot(*HUACA_U)
    ux, uy = HUACA_U[0] / n, HUACA_U[1] / n
    vx, vy = -uy, ux
    prof = HUACA_PROFILE

    def at_s(s):
        for (sa, ca, wa), (sb, cb, wb) in zip(prof, prof[1:]):
            if s <= sb:
                k = (s - sa) / (sb - sa)
                return ca + (cb - ca) * k, wa + (wb - wa) * k
        return prof[-1][1], prof[-1][2]

    rings = []
    for i in range(HUACA_LEVELS):
        a, b = prof[0][0] + i * HUACA_STEP, prof[-1][0] - i * HUACA_STEP
        k = max(1, round((b - a) / 4))
        side = []
        for j in range(k + 1):
            s = a + (b - a) * j / k
            c, w = at_s(s)
            if w / 2 - i * HUACA_STEP >= 1.5:
                side.append((s, c, w / 2 - i * HUACA_STEP))
        if len(side) < 2:
            break
        loc = [(s, c - hw) for s, c, hw in side] + [(s, c + hw) for s, c, hw in side[::-1]]
        ring = [at(s * ux + t * vx, s * uy + t * vy) for s, t in loc]
        if signed_area(ring + ring[:1]) < 0:
            ring = ring[::-1]
        rings.append(ring)
    return rings


def huaca_parts(pts):
    rings = huaca_rings(lambda lx, ly: at_local(pts, lx, ly))
    dz = HUACA_TOP / HUACA_LEVELS
    return [{"p": r, "z0": i * dz, "z1": (i + 1) * dz} for i, r in enumerate(rings)]


LANDMARKS = {
    MARRIOTT_ID: {"base": MARRIOTT_PODIUM, "top": MARRIOTT_TOP, "parts": marriott_parts},
    ROSA_ID: {"base": ROSA_ROOF, "top": 17.5, "parts": rosa_parts},
    HUACA_ID: {"base": 0.0, "top": HUACA_TOP, "parts": huaca_parts},
}


# ---- el Estadio Nacional (zona estadio, ver zonas.py) ----
# En OSM es una relacion multipoligono building=grandstand con height 50 y min_height 5: un anillo de
# tribunas con el hueco de la cancha. Se dibuja como un tazon de gradas (draw_estadio), no como un bloque.
ESTADIO_ID = 6560466  # la relacion (los ids de relacion y de way numeran aparte: se mira tambien el tipo)
ESTADIO_PITCH = 291070363  # la cancha (leisure=pitch, sport=soccer)
ESTADIO_NAME_WAY = 568381963  # el leisure=sports_centre que trae el nombre del estadio
# El borde de las tribunas: GEM-15 (superficie menos terreno) da 32-36 m en todo el anillo; el height 50
# de OSM no se ve en ningun pixel salvo en la torre Miguel Dasso (47 m), que es otro edificio.
ESTADIO_TOP = 34.0
# Como en las fotos (Wikimedia Commons, la remodelacion de 2011): una tribuna baja de gradas grises con
# pasillos amarillos que sube de la cancha hasta ~19 m, un pasillo, y detras un bloque de palcos de vidrio
# celeste con una faja roja abajo, todo alrededor y bajo el techo.
ESTADIO_STEPS = 12  # escalones de la tribuna baja (cada uno es un grupo de filas)
ESTADIO_WALL = 2.5  # el muro que separa la pista de la primera fila
ESTADIO_LOW = 19.0  # lo alto de la tribuna baja, al pie de los palcos
ESTADIO_PALCO_D = 14.0  # de la fachada a la pared de vidrio de los palcos
ESTADIO_RED_H = 2.5  # la faja roja al pie de los palcos
# La fachada: una piel de chapa gris oscura, abombada, con cuadros rojos en escalera, sobre un zocalo claro;
# arriba una faja de concreto con aberturas. El techo: un anillo de membrana blanca con mastiles, que vuela
# ESTADIO_ROOF_OUT por fuera de la fachada y entra ESTADIO_ROOF_W hacia la cancha (tapa los palcos).
ESTADIO_SKIN = 26.0  # hasta donde llega la chapa; de ahi a ESTADIO_TOP, la faja de concreto
ESTADIO_ROOF_W = 21.0
ESTADIO_ROOF_OUT = 3.5
ESTADIO_ROOF_Z = ESTADIO_TOP + 1.5
ESTADIO_TORRE = 437218037  # la torre Miguel Dasso, en la cabecera norte: un fuste rojo con bandera
ESTADIO_TORRE_Z = 44.0  # donde el fuste se angosta (sigue la parte de OSM de 55 m y el remate de 60)
# La Antorcha (relacion 6560468), en la cabecera sur: un tambor de concreto claro con un balcon de vidrio,
# una columna mas angosta y una corona de seis petalos de metal (sus partes de OSM, de 50 a 57 m).
ESTADIO_ANTORCHA = 6560468
ESTADIO_SKIP = set()  # (tipo, id) de lo que no se dibuja
EST_SKIN, EST_SKIN_RED, EST_BASE = (112, 114, 122), (156, 40, 46), (206, 204, 198)
EST_CONC, EST_HOLE, EST_GATE = (186, 182, 174), (58, 60, 66), (62, 64, 70)
EST_TREAD, EST_SEAT, EST_RISER = (150, 152, 158), (128, 130, 136), (112, 114, 120)
EST_MAROON, EST_PALE, EST_AISLE = (132, 44, 62), (214, 210, 212), (204, 168, 72)
EST_TOPC, EST_GLASS, EST_RED = (150, 148, 144), (110, 160, 190), (176, 40, 44)
EST_ROOF, EST_APRON, EST_TRACK = (240, 240, 236), (78, 106, 150), (56, 92, 156)
EST_TORRE, EST_LINE, EST_ANT, EST_BRONZE = (184, 46, 42), (238, 238, 228), (204, 198, 186), (150, 132, 104)


def is_estadio(e):
    return e["type"] == "relation" and e["id"] == ESTADIO_ID


def osm_colour(v):
    """Un color de OSM (nombre CSS o #hex) llevado al rango de la paleta: ni blanco puro (el canto claro
    se quemaria) ni casi negro (las ventanas desaparecerian). None si no se entiende."""
    try:
        c = ImageColor.getrgb(v.strip())[:3]
    except (ValueError, AttributeError):
        return None
    return tuple(int(40 + x * 200 / 255) for x in c)


def base_z(e, h):
    """Altura a la que empieza un edificio: el min_height de OSM, solo si la altura tambien viene de OSM
    (con una altura estimada no se sabe si la base quedaria por encima del techo)."""
    t = e["tags"]
    if e["id"] == CHURCH_ID or e["id"] in LANDMARKS or "height" not in t or is_estadio(e):
        return 0.0
    try:
        z = float(t.get("min_height", "0").split()[0].replace(",", "."))
    except (ValueError, IndexError):
        return 0.0
    return z if 0 < z <= h - 1 else 0.0


def building_height(e):
    if e["id"] == CHURCH_ID:
        return CHURCH_NAVE_H
    if is_estadio(e):
        GEM15_USED.add(e["id"])
        return ESTADIO_TOP
    t = e["tags"]
    try:
        if "height" in t:
            return max(3.0, float(t["height"].split()[0].replace(",", ".")))
        if "building:levels" in t:
            return float(t["building:levels"]) * 3.0 + 1.0
    except ValueError:
        pass
    g = GEM15.get(GEM15_PREFIX.get(e["type"], "") + str(e["id"]))  # relaciones y Overture, con prefijo
    if g is not None:
        GEM15_USED.add(e["id"])
        return max(4.0, g)  # bajo 4 m suele ser una casa de 1-2 pisos que el pixel de 15 m mezclo con la calle
    kind = t.get("building")
    r = rnd(e["id"], "h")
    if kind == "roof":
        return 3.5
    if kind in ("house", "church"):
        return 7 + r * 6
    if kind in ("apartments", "hotel", "residential"):
        return 3.0 * (6 + int(r * 10)) + 1
    if kind in ("commercial", "retail", "office"):
        return 3.5 * (2 + int(r * 6))
    # "yes": mezcla tipica de Miraflores: casas, edificios medianos y alguna torre
    floors = [2, 2, 3, 3, 4, 5, 6, 7, 8, 10, 12, 15][int(r * 12)]
    return floors * 3.0 + 1


ROAD_W = {
    "motorway": 16, "motorway_link": 7, "trunk": 14, "primary": 13, "primary_link": 7,
    "secondary": 11, "secondary_link": 6, "tertiary": 9, "busway": 7,
    "residential": 7, "unclassified": 6, "service": 4.5, "living_street": 5,
}
BUS_LANE_W = 3.5  # el carril exclusivo de buses, pegado al borde derecho


def bus_lane(t):
    """Si la calle (de un solo sentido) tiene carril exclusivo de buses a la derecha: busway:right=lane
    o el ultimo carril de bus:lanes (que van de izquierda a derecha) en yes o designated."""
    if t.get("oneway") not in ("yes", "1", "true"):
        return False
    if t.get("busway:right") == "lane" or t.get("busway") == "lane":
        return True
    bl = t.get("bus:lanes") or t.get("psv:lanes")
    return bool(bl) and bl.split("|")[-1] in ("yes", "designated")


PATH_W = {"footway": 2.2, "pedestrian": 5, "cycleway": 2, "steps": 2, "path": 1.8, "corridor": 1.5}

# ---- relieve: la meseta de Miraflores, el acantilado de la Costa Verde y el mar -----------
# Todo en metros del mundo sin girar (como to_w); se gira recien al dibujar. Asi el relieve
# sale identico en las 8 vistas.
WAYS = {e["id"]: e for e in ELEMENTS if e["type"] == "way"}


def wpts(e):
    return [to_w(p["lat"], p["lon"]) for p in e.get("geometry", [])]


def inb(x, y, m=0.0):
    return X0 - m <= x <= X1 + m and Y0 - m <= y <= Y1 + m


def pip(x, y, pts):
    """Punto dentro del poligono (ray casting); pts puede venir cerrado o no."""
    c = False
    for (x1, y1), (x2, y2) in zip(pts, pts[1:] + pts[:1]):
        if (y1 > y) != (y2 > y) and x < (x2 - x1) * (y - y1) / (y2 - y1) + x1:
            c = not c
    return c


GEO_W = [(X0, Y0), (X1, Y0), (X1, Y1), (X0, Y1)]  # las esquinas en el mundo, antihorario


def _resample(pts, step):
    out = [pts[0]]
    for p in pts[1:]:
        if math.hypot(p[0] - out[-1][0], p[1] - out[-1][1]) > 0.01:
            out.append(p)
    a = np.array(out)
    s = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(a, axis=0).T))])
    t = np.append(np.arange(0, s[-1], step), s[-1])
    return list(zip(np.interp(t, s, a[:, 0]), np.interp(t, s, a[:, 1])))


def _cliff_chain():
    """El borde del acantilado (natural=cliff de OSM), unido en una sola linea de noroeste a sureste."""
    out = []
    for i in CLIFF_IDS:
        pts = wpts(WAYS[i])
        if (pts[-1][0] - pts[0][0]) - (pts[-1][1] - pts[0][1]) < 0:
            pts = pts[::-1]
        out += pts
    return _resample(out, 6.0)


def _far_line(off):
    """Una linea recta de noroeste a sureste, `off` metros al suroeste de la esquina suroeste del recuadro:
    en una zona sin costa hace de acantilado y de orilla, y todo el recuadro queda arriba, en la meseta."""
    k = X0 + Y0 - off  # la recta x + y = k deja el recuadro entero del lado de la meseta (x + y mayor)
    L = (X1 - X0) + (Y1 - Y0) + 1000
    return _resample([(k / 2 - L, k / 2 + L), (k / 2 + L, k / 2 - L)], 6.0)


CHAIN = _cliff_chain() if Z["costa"] else _far_line(400)
NORMALS = []  # hacia el mar
for i in range(len(CHAIN)):
    (ax, ay), (bx, by) = CHAIN[max(0, i - 3)], CHAIN[min(len(CHAIN) - 1, i + 3)]
    n = math.hypot(bx - ax, by - ay) or 1.0
    NORMALS.append(((by - ay) / n, -(bx - ax) / n))
COAST = wpts(WAYS[COAST_ID]) if Z["costa"] else _far_line(700)
if (COAST[-1][0] - COAST[0][0]) - (COAST[-1][1] - COAST[0][1]) < 0:
    COAST = COAST[::-1]
_F = 3000.0
PLAT_FULL = CHAIN + [(X1 + _F, CHAIN[-1][1]), (X1 + _F, Y1 + _F), (CHAIN[0][0], Y1 + _F)]
LOW_FULL = CHAIN + [(CHAIN[-1][0], Y0 - _F), (X0 - _F, Y0 - _F), (X0 - _F, CHAIN[0][1])]
SEA_FULL = COAST + [(COAST[-1][0], Y0 - _F), (X0 - _F, Y0 - _F), (X0 - _F, COAST[0][1])]


def _cut(a, b, axis, lim):
    t = (lim - a[axis]) / (b[axis] - a[axis])
    return tuple(av + (bv - av) * t for av, bv in zip(a, b))


def clip_poly(poly):
    """Recorta un poligono (tuplas de 2 o 3 valores; z se interpola) al rectangulo del mapa."""
    for axis, lim, keep_hi in ((0, X0, True), (0, X1, False), (1, Y0, True), (1, Y1, False)):
        out = []
        for i in range(len(poly)):
            a, b = poly[i - 1], poly[i]
            ina = a[axis] >= lim if keep_hi else a[axis] <= lim
            inb_ = b[axis] >= lim if keep_hi else b[axis] <= lim
            if inb_:
                if not ina:
                    out.append(_cut(a, b, axis, lim))
                out.append(b)
            elif ina:
                out.append(_cut(a, b, axis, lim))
        poly = out
        if not poly:
            break
    return poly


def clip_line(pts):
    """Recorta una linea (tuplas de 2 o 3 valores) al rectangulo del mapa: lista de tramos."""
    runs, cur = [], []
    for a, b in zip(pts, pts[1:]):
        dx, dy = b[0] - a[0], b[1] - a[1]
        t0, t1, ok = 0.0, 1.0, True
        for p, q in ((-dx, a[0] - X0), (dx, X1 - a[0]), (-dy, a[1] - Y0), (dy, Y1 - a[1])):
            if p == 0:
                if q < 0:
                    ok = False
                    break
            elif p < 0:
                t0 = max(t0, q / p)
            else:
                t1 = min(t1, q / p)
        if not ok or t0 > t1:
            if len(cur) >= 2:
                runs.append(cur)
            cur = []
            continue
        pa = tuple(av + (bv - av) * t0 for av, bv in zip(a, b))
        pb = tuple(av + (bv - av) * t1 for av, bv in zip(a, b))
        if t0 > 0 or not cur:
            if len(cur) >= 2:
                runs.append(cur)
            cur = [pa]
        cur.append(pb)
        if t1 < 1:
            runs.append(cur)
            cur = []
    if len(cur) >= 2:
        runs.append(cur)
    return runs


PLAT = clip_poly(PLAT_FULL)
LOWPOLY = clip_poly(LOW_FULL)
SEA = clip_poly(SEA_FULL)
_PX, _PY = np.array([p[0] for p in PLAT_FULL]), np.array([p[1] for p in PLAT_FULL])
_PX2, _PY2 = np.roll(_PX, -1), np.roll(_PY, -1)


def on_plateau(x, y):
    """Punto del mundo (sin girar) arriba, en la meseta. Acepta numeros o arreglos."""
    xs, ys = np.asarray(x, float)[..., None], np.asarray(y, float)[..., None]
    cond = (_PY > ys) != (_PY2 > ys)
    dy = np.where(_PY2 == _PY, 1.0, _PY2 - _PY)
    c = np.sum(cond & (xs < (_PX2 - _PX) * (ys - _PY) / dy + _PX), axis=-1) % 2 == 1
    return bool(c) if c.ndim == 0 else c


_CA, _CB = np.array(CHAIN[:-1]), np.array(CHAIN[1:])
_AB = _CB - _CA
_L2 = np.maximum((_AB ** 2).sum(-1), 1e-9)


def chain_dist(x, y):
    """Distancia (m) al borde del acantilado."""
    p = np.stack([np.asarray(x, float), np.asarray(y, float)], -1)[..., None, :]
    t = np.clip(((p - _CA) * _AB).sum(-1) / _L2, 0, 1)
    q = _CA + t[..., None] * _AB
    return np.sqrt(((p - q) ** 2).sum(-1)).min(-1)


QB = None  # la quebrada: (x0, y1, campo de alturas en grilla de 1 m); se arma mas abajo


def quebrada_z(x, y):
    """Altura del suelo dentro de la quebrada (0 fuera de ella), bilineal sobre su grilla."""
    if QB is None:
        return 0.0 if np.ndim(x) == 0 else np.zeros(np.shape(x))
    x0, y1, f = QB
    fx, fy = np.asarray(x, float) - x0, y1 - np.asarray(y, float)
    ok = (fx >= 0) & (fx <= f.shape[1] - 1) & (fy >= 0) & (fy <= f.shape[0] - 1)
    i = np.clip(np.floor(fx).astype(int), 0, f.shape[1] - 2)
    j = np.clip(np.floor(fy).astype(int), 0, f.shape[0] - 2)
    u, v = np.clip(fx - i, 0, 1), np.clip(fy - j, 0, 1)
    z = (f[j, i] * (1 - u) + f[j, i + 1] * u) * (1 - v) + (f[j + 1, i] * (1 - u) + f[j + 1, i + 1] * u) * v
    z = np.where(ok, z, 0.0)
    return float(z) if np.ndim(z) == 0 else z


def terrain_z(x, y):
    """Altura del suelo: 0 en la meseta (menos en la quebrada); bajando por el acantilado hasta LOW_Z."""
    xa, ya = np.asarray(x, float), np.asarray(y, float)
    z = np.array(quebrada_z(xa, ya), float, ndmin=1)
    down = ~np.atleast_1d(on_plateau(xa, ya))  # la distancia al borde (cara) solo se mide fuera de la meseta
    if down.any():
        xd, yd = np.atleast_1d(xa)[down], np.atleast_1d(ya)[down]
        z[down] += (LOW_Z - z[down]) * np.interp(np.minimum(1.0, chain_dist(xd, yd) / SLOPE_W), PROF_S, PROF_Z)
    return float(z[0]) if np.ndim(x) == 0 and np.ndim(y) == 0 else z.reshape(np.broadcast(xa, ya).shape)


# el mar como raster de 1 m: distancia a la orilla, para el color, las olas y la espuma
from scipy.ndimage import distance_transform_edt  # noqa: E402

GX0, GY1 = X0 - 30, Y1 + 30
_sea = Image.new("L", (int(X1 - X0 + 60) + 1, int(Y1 - Y0 + 60) + 1), 0)
_sd = ImageDraw.Draw(_sea)
_sd.polygon([(x - GX0, GY1 - y) for x, y in SEA_FULL], fill=255)
for e in ELEMENTS:  # los muelles (y la Rosa Nautica encima) son tierra
    if e["type"] == "way" and e.get("tags", {}).get("man_made") in ("pier", "breakwater", "groyne"):
        pts = [(x - GX0, GY1 - y) for x, y in wpts(e)]
        if len(pts) >= 4 and pts[0] == pts[-1]:
            _sd.polygon(pts, fill=0)
        elif len(pts) >= 2:
            _sd.line(pts, fill=0, width=3)
SEA_M = np.array(_sea) > 0
SEA_D = distance_transform_edt(SEA_M).astype(np.float32)
del _sea, _sd


# altura de cada nodo de las calles: arriba 0, abajo LOW_Z, y las bajadas (Bajada Balta, escaleras)
# repartidas entre sus extremos fijos como una pendiente pareja (interpolacion armonica por largo)
def _solve_way_z():
    ways = [e for e in ELEMENTS if e["type"] == "way" and "highway" in e.get("tags", {})
            and len(e.get("geometry", [])) >= 2]
    info = {}
    for e in ways:
        pts = wpts(e)
        up = np.atleast_1d(on_plateau([p[0] for p in pts], [p[1] for p in pts]))
        info[e["id"]] = (pts, up)
    key = lambda p: (round(p[0], 1), round(p[1], 1))  # noqa: E731
    ramp = {e["id"] for e in ways if "incline" in e["tags"] or (info[e["id"]][1].any() and not info[e["id"]][1].all())}
    # quebradas: pistas con cutting=yes, unidas entre si, que salen de la meseta por el acantilado (la
    # Bajada Balta). Van por el fondo de un tajo, asi que bajan desde su cabecera aunque esten dentro
    # de la meseta. Las que no llegan al acantilado (la Via Expresa) son una zanja de fondo fijo, ZANJA_Z.
    cut = [e for e in ways if e["tags"].get("cutting") == "yes" and e["tags"]["highway"] in ROAD_W]
    owner = {}
    for e in cut:
        for p in info[e["id"]][0]:
            owner.setdefault(key(p), []).append(e["id"])
    trench, sunk, seen = set(), set(), set()
    for e in cut:
        if e["id"] in seen:
            continue
        comp, stack = [], [e["id"]]
        seen.add(e["id"])
        while stack:
            c = stack.pop()
            comp.append(c)
            for p in info[c][0]:
                for o in owner[key(p)]:
                    if o not in seen:
                        seen.add(o)
                        stack.append(o)
        if any(not info[c][1].all() for c in comp):
            trench |= set(comp)
        else:
            sunk |= set(comp)
    owner = {k: v for k, v in owner.items() if v[0] in trench}  # solo los nodos de la quebrada
    links, snodes = set(), set()
    if sunk:  # la zanja: lo que va entre sus dos calzadas (el Metropolitano y sus veredas) baja con ella...
        _zanja_axes([info[i][0] for i in sorted(sunk)])
        for e in ways:
            t = e["tags"]
            if (e["id"] in sunk or not (t["highway"] in ROAD_W or t["highway"] in PATH_W) or t.get("area") == "yes"
                    or t.get("bridge", "no") != "no" or "tunnel" in t):
                continue
            samp = [q for q in sample_line(info[e["id"]][0], 4.0) if inb(*q)]
            if samp and sum(zanja_between(*q) for q in samp) >= 0.7 * len(samp):
                sunk.add(e["id"])
        snodes = {key(p) for i in sunk for p in info[i][0]}
        for e in ways:  # ...y sus entradas y salidas (los ramales) son rampas hasta la calle de arriba
            t = e["tags"]
            if (e["id"] not in sunk and t["highway"] in ROAD_W and t.get("bridge", "no") == "no"
                    and any(key(p) in snodes for p in info[e["id"]][0])):
                links.add(e["id"])
        ramp |= links
    for e in ways:  # los enlaces entre sus dos calzadas (retornos) van por el fondo aunque no digan cutting
        pts = info[e["id"]][0]
        if e["id"] not in trench and e["tags"]["highway"] in ROAD_W and key(pts[0]) in owner and key(pts[-1]) in owner:
            trench.add(e["id"])
            for p in pts:
                owner.setdefault(key(p), []).append(e["id"])
    ramp |= trench
    tline = [info[i][0] for i in sorted(trench)]
    hw_of = {e["id"]: ROAD_W[e["tags"]["highway"]] / 2 + QUEBRADA_BERM for e in ways if e["id"] in trench}
    tW = np.array([hw_of[i] for i in sorted(trench) for _ in info[i][0][:-1]])  # medio ancho del fondo, por tramo
    tA = np.array([a for pts in tline for a in pts[:-1]]).reshape(-1, 2)
    tB = np.array([b for pts in tline for b in pts[1:]]).reshape(-1, 2)

    def near_trench(p):
        """Distancia al eje de la quebrada, y el tramo y la fraccion donde cae el punto mas cercano."""
        if not len(tA):
            return 1e9, 0, 0.0
        ab = tB - tA
        t = np.clip(((np.array(p) - tA) * ab).sum(-1) / np.maximum((ab ** 2).sum(-1), 1e-9), 0, 1)
        dd = np.hypot(*(tA + t[:, None] * ab - np.array(p)).T)
        i = int(dd.argmin())
        return float(dd[i]), i, float(t[i])

    # las sendas pegadas a esa pista (su vereda, las escaleras que llegan a ella) bajan con ella
    zone = {}  # nodo de senda a menos de QUEBRADA_ZONE del eje -> (tramo, fraccion, distancia)
    for e in ways:
        if e["id"] in trench or e["tags"]["highway"] not in PATH_W:
            continue
        pts = info[e["id"]][0]
        # un puente apoya arriba, salvo el que nace y muere pegado a la pista (una pasarela del fondo)
        if "bridge" in e["tags"] and max(near_trench(pts[0])[0], near_trench(pts[-1])[0]) >= QUEBRADA_ZONE:
            continue
        hit = False
        for p in pts:
            dist, i, t = near_trench(p)
            if dist < QUEBRADA_ZONE and key(p) not in owner:
                zone[key(p)] = (i, t, dist)
                hit = True
            hit = hit or key(p) in owner
        if hit:
            ramp.add(e["id"])
    fixed = {}
    for e in ways:
        if e["id"] in ramp:
            continue
        pts, up = info[e["id"]]
        z = 0.0 if up.all() else LOW_Z
        for p in pts:
            fixed[key(p)] = z
    for k in fixed:  # un nodo de calle normal manda sobre la zona (un puente que apoya cerca del eje)
        zone.pop(k, None)
    for e in ways:  # la cabecera: donde la pista de la quebrada se une a otra pista sobre la meseta, esta arriba
        if e["id"] in trench or e["tags"]["highway"] not in ROAD_W:
            continue
        for p, u in zip(*info[e["id"]]):
            if u and key(p) in owner:
                fixed[key(p)] = 0.0
    for e in ways:
        pts, up = info[e["id"]]
        if e["id"] not in ramp or "incline" in e["tags"] or e["id"] in trench or e["id"] in links:
            continue
        dd = chain_dist([p[0] for p in pts], [p[1] for p in pts])
        for p, u, dist in zip(pts, up, np.atleast_1d(dd)):
            k = key(p)
            if k not in fixed and k not in zone and k not in owner:
                if u:
                    fixed[k] = 0.0
                elif dist >= SLOPE_W:
                    fixed[k] = LOW_Z
    for k in snodes:  # el fondo de la zanja manda sobre todo lo demas (los ramales llegan a el)
        fixed[k] = ZANJA_Z
    adj, pos = {}, {}
    for i in ramp:
        pts = info[i][0]
        for a, b in zip(pts, pts[1:]):
            ka, kb = key(a), key(b)
            if ka == kb:
                continue
            w = 1.0 / max(0.5, math.hypot(b[0] - a[0], b[1] - a[1]))
            adj.setdefault(ka, []).append((kb, w))
            adj.setdefault(kb, []).append((ka, w))
            pos[ka], pos[kb] = a, b
    if trench:  # la pista de la quebrada baja parejo: su altura va con el camino andado desde la cabecera
        import heapq
        g = {}
        for e in ways:
            if e["id"] in ramp and e["tags"]["highway"] in ROAD_W:
                pts = info[e["id"]][0]
                for a, b in zip(pts, pts[1:]):
                    seg = float(np.hypot(a[0] - b[0], a[1] - b[1]))
                    g.setdefault(key(a), []).append((key(b), seg))
                    g.setdefault(key(b), []).append((key(a), seg))

        def reach(src):
            dist = {k: 0.0 for k in src}
            heap = [(0.0, k) for k in src]
            while heap:
                d, k = heapq.heappop(heap)
                if d > dist[k]:
                    continue
                for nb, seg in g.get(k, ()):
                    if d + seg < dist.get(nb, 1e18):
                        dist[nb] = d + seg
                        heapq.heappush(heap, (d + seg, nb))
            return dist

        d0 = reach([k for k in owner if fixed.get(k) == 0.0])
        dl = reach([k for k in g if fixed.get(k) == LOW_Z])
        for k in owner:
            if k not in fixed and k in d0 and k in dl:
                fixed[k] = LOW_Z * d0[k] / max(d0[k] + dl[k], 1e-6)

    def solve():
        free = [k for k in adj if k not in fixed]
        seen = set()
        for k in free:  # grupos de nodos sueltos sin ningun extremo fijo: siguen el terreno
            if k in seen:
                continue
            comp, stack, anchored = [], [k], False
            seen.add(k)
            while stack:
                c = stack.pop()
                comp.append(c)
                for nb, _ in adj[c]:
                    if nb in fixed:
                        anchored = True
                    elif nb not in seen:
                        seen.add(nb)
                        stack.append(nb)
            if not anchored:
                for c in comp:
                    fixed[c] = terrain_z(*pos[c])
        free = [k for k in adj if k not in fixed]
        zval = dict(fixed)
        if free:
            idx = {k: i for i, k in enumerate(free)}
            A = np.zeros((len(free), len(free)))
            b = np.zeros(len(free))
            for k, i in idx.items():
                for nb, w in adj[k]:
                    A[i, i] += w
                    if nb in idx:
                        A[i, idx[nb]] -= w
                    else:
                        b[i] += w * fixed[nb]
            for k, z in zip(free, np.linalg.solve(A, b)):
                zval[k] = float(z)
        return zval

    zval = solve()
    if zone:  # segunda pasada: las sendas de la quebrada toman la altura de la pista que tienen al lado
        zA = np.array([zval[key(a)] for pts in tline for a in pts[:-1]])
        zB = np.array([zval[key(b)] for pts in tline for b in pts[1:]])
        for k, (i, t, dist) in zone.items():  # el fondo es plano hasta tW y de ahi sube el talud
            fixed[k] = min(0.0, float(zA[i] + (zB[i] - zA[i]) * t) + QUEBRADA_SLOPE * max(0.0, dist - tW[i]))
        zval = solve()
    way_z, way_lvl = {}, {}
    for e in ways:
        pts, up = info[e["id"]]
        zs = [zval.get(key(p), 0.0 if u else LOW_Z) for p, u in zip(pts, up)]
        way_z[e["id"]] = zs
        way_lvl[e["id"]] = "U" if all(z > -0.3 for z in zs) else "L" if all(z < LOW_Z + 0.3 for z in zs) else "R"
    return way_z, way_lvl, trench | sunk, sunk, links


ZANJA_AB = None  # los tramos del eje de la zanja (inicio, fin), para saber que queda entre sus calzadas


def sample_line(pts, step):
    """Puntos cada ~step metros a lo largo de una linea quebrada (con sus vertices)."""
    out = []
    for a, b in zip(pts, pts[1:]):
        n = max(1, int(math.hypot(b[0] - a[0], b[1] - a[1]) / step))
        out += [(a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n) for k in range(n)]
    return out + pts[-1:]


def _zanja_axes(lines):
    global ZANJA_AB, ZANJA_BB
    a = np.array([p for pts in lines for p in pts[:-1]], float).reshape(-1, 2)
    b = np.array([p for pts in lines for p in pts[1:]], float).reshape(-1, 2)
    ZANJA_AB = (a, b)
    ZANJA_BB = (min(a[:, 0].min(), b[:, 0].min()) - ZANJA_NEAR, min(a[:, 1].min(), b[:, 1].min()) - ZANJA_NEAR,
                max(a[:, 0].max(), b[:, 0].max()) + ZANJA_NEAR, max(a[:, 1].max(), b[:, 1].max()) + ZANJA_NEAR)


def zanja_between(x, y):
    """Si el punto tiene un tramo de la zanja a cada lado (a menos de ZANJA_NEAR): va entre sus calzadas."""
    if ZANJA_AB is None:
        return False
    a, b = ZANJA_AB
    bx0, by0, bx1, by1 = ZANJA_BB
    if not (bx0 <= x <= bx1 and by0 <= y <= by1):  # lejos de todo el eje: ni cerca de una calzada
        return False
    ab = b - a
    p = np.array([x, y], float)
    t = ((p - a) * ab).sum(-1) / np.maximum((ab ** 2).sum(-1), 1e-9)
    v = a + np.clip(t, 0, 1)[:, None] * ab - p
    dd = np.hypot(v[:, 0], v[:, 1])
    if (dd < 0.5).any():
        return True
    # solo los pies de perpendicular: el punto mas cercano de un tramo que queda antes o despues
    # apuntaria a lo largo de la calzada y pareceria del otro lado
    m = (dd < ZANJA_NEAR) & (t >= 0) & (t <= 1)
    if m.sum() < 2:
        return False
    u = v[m] / dd[m, None]
    return bool((u @ u.T).min() < -0.5)  # hay calzadas hacia lados opuestos


WAY_Z, WAY_LVL, QUEBRADA_WAYS, ZANJA_WAYS, ZANJA_LINKS = _solve_way_z()
# los edificios entre las calzadas de la zanja (las estaciones del Metropolitano) se apoyan en su fondo
ZANJA_BLDS = set()
for _e in ELEMENTS + RELS:
    if "building" in _e.get("tags", {}) and len(_e.get("geometry", [])) >= 4 and ZANJA_AB is not None:
        _p = wpts(_e)
        if zanja_between(sum(q[0] for q in _p) / len(_p), sum(q[1] for q in _p) / len(_p)):
            ZANJA_BLDS.add(_e["id"])


# ---- la quebrada: el tajo por donde la Bajada Balta baja al mar, y los puentes que la cruzan ----
# Campo de alturas en una grilla de 1 m alrededor de la pista: plano en el fondo (la pista y su vereda),
# sube con un talud parejo y vuelve a 0 antes de tocar lo que se queda arriba (edificios, canchas y las
# demas calles). GEM-15 confirma el tajo pero su pixel de 15 m no alcanza para darle forma.
def _chunked(fn, x, y, n=4000):
    return np.concatenate([np.atleast_1d(fn(x[k:k + n], y[k:k + n])) for k in range(0, len(x), n)]) if len(x) else np.zeros(0)


def _seg_dist(px, py, pts):
    """Distancia de un punto a una linea quebrada."""
    best = 1e9
    for (ax, ay), (bx, by) in zip(pts, pts[1:]):
        dx, dy = bx - ax, by - ay
        t = max(0.0, min(1.0, ((px - ax) * dx + (py - ay) * dy) / max(dx * dx + dy * dy, 1e-9)))
        best = min(best, math.hypot(px - ax - t * dx, py - ay - t * dy))
    return best


def _quebrada_field():
    zanja = ZANJA_WAYS | ZANJA_LINKS
    lines = [(wpts(WAYS[i]), WAY_Z[i], ROAD_W[WAYS[i]["tags"]["highway"]] / 2, i in zanja)
             for i in sorted(QUEBRADA_WAYS | ZANJA_LINKS) if WAYS[i]["tags"]["highway"] in ROAD_W]
    if not lines:
        return None
    xs = [q[0] for pts, _, _, _ in lines for q in pts]
    ys = [q[1] for pts, _, _, _ in lines for q in pts]
    m = QUEBRADA_MARGIN  # la grilla no pasa del borde del mapa (la Via Expresa sale por el)
    x0, x1 = max(math.floor(min(xs)) - m, math.floor(X0) - 2), min(math.ceil(max(xs)) + m, math.ceil(X1) + 2)
    y0, y1 = max(math.floor(min(ys)) - m, math.floor(Y0) - 2), min(math.ceil(max(ys)) + m, math.ceil(Y1) + 2)
    nx, ny = int(x1 - x0) + 1, int(y1 - y0) + 1
    zras = np.full((ny, nx), np.nan, np.float32)
    wras = np.zeros((ny, nx), np.float32)
    kras = np.zeros((ny, nx), bool)
    for pts, zs, hw, zj in lines:  # el eje de la pista, con su altura, su medio ancho y si es de la zanja
        for a, za, b, zb in zip(pts, zs, pts[1:], zs[1:]):
            n = max(1, int(math.hypot(b[0] - a[0], b[1] - a[1]) / 0.5))
            for k in range(n + 1):
                t = k / n
                j, i = int(round(y1 - (a[1] + (b[1] - a[1]) * t))), int(round(a[0] + (b[0] - a[0]) * t - x0))
                if 0 <= j < ny and 0 <= i < nx:
                    zras[j, i], wras[j, i], kras[j, i] = za + (zb - za) * t, hw, zj
    d, (jj, ii) = distance_transform_edt(np.isnan(zras), return_indices=True)
    zr, hw, kz = zras[jj, ii], wras[jj, ii], kras[jj, ii]
    del jj, ii
    fw = hw + np.where(kz, ZANJA_BERM, QUEBRADA_BERM).astype(np.float32)
    ob = Image.new("L", (nx, ny), 0)  # lo que se queda arriba
    od = ImageDraw.Draw(ob)
    for e in ELEMENTS + RELS:
        t = e.get("tags", {})
        if len(e.get("geometry", [])) < 2:
            continue
        pts = wpts(e)
        px = [(x - x0, y1 - y) for x, y in pts]
        if "building" in t or t.get("leisure") in ("pitch", "swimming_pool"):
            if e["id"] in ZANJA_BLDS:  # las estaciones del Metropolitano estan en el fondo de la zanja
                continue
            if len(pts) >= 4 and on_plateau(sum(q[0] for q in pts) / len(pts), sum(q[1] for q in pts) / len(pts)):
                od.polygon(px, fill=255)
        elif (e["type"] == "way" and "highway" in t and WAY_LVL.get(e["id"]) == "U" and t.get("area") != "yes"
              and t.get("bridge", "no") == "no" and "tunnel" not in t):
            w = ROAD_W.get(t["highway"]) or PATH_W.get(t["highway"])
            if w:
                od.line(px, fill=255, width=max(1, int(round(w))))
    dob = distance_transform_edt(np.array(ob) == 0)
    # los huecos angostos entre cosas que se quedan arriba (entre dos canchas, entre un edificio y su calle)
    # tampoco bajan: se cierran antes de medir la distancia
    dob = distance_transform_edt(distance_transform_edt(dob <= QUEBRADA_GAP) <= QUEBRADA_GAP)
    slope = zr + QUEBRADA_SLOPE * np.maximum(0, d - fw)
    f = np.maximum(slope, -QUEBRADA_WALL * np.maximum(0, dob - 1.0))
    # en la quebrada el fondo le gana a lo de arriba; en la zanja, apretada entre las calzadas laterales,
    # gana lo de arriba y el fondo llega hasta un muro vertical (se dibuja aparte, en QWALLS)
    f = np.where(kz, np.where(dob >= 1.0, slope, 0.0), np.where(d <= fw, zr, f))
    f = np.minimum(0.0, f)
    for e in ELEMENTS:  # las sendas que bajan por el talud no quedan enterradas: se les abre paso
        t = e.get("tags", {})
        if e["type"] != "way" or t.get("highway") not in PATH_W or WAY_LVL.get(e["id"]) != "R":
            continue
        pts, zs = wpts(e), WAY_Z[e["id"]]
        for a, za, b, zb in zip(pts, zs, pts[1:], zs[1:]):
            n = max(1, int(math.hypot(b[0] - a[0], b[1] - a[1]) / 0.5))
            for k in range(n + 1):
                t2 = k / n
                x, y, z = a[0] + (b[0] - a[0]) * t2, a[1] + (b[1] - a[1]) * t2, za + (zb - za) * t2
                j, i = int(round(y1 - y)), int(round(x - x0))
                if 1 <= j < ny - 1 and 1 <= i < nx - 1 and z < -0.2 and on_plateau(x, y):
                    f[j - 1:j + 2, i - 1:i + 2] = np.minimum(f[j - 1:j + 2, i - 1:i + 2], z)
    return x0, y1, f.astype(np.float32), d, hw, fw, kz


_qf = _quebrada_field()
QB = _qf[:3] if _qf else None

# los puentes: ways con bridge que cruzan por encima de la quebrada o de la zanja de la Via Expresa.
# De cada uno, el tramo que queda en el aire.
BRIDGES = []  # {"id", "hw", "w" (ancho de la calzada), "pts" (tramo, en el mundo), "road"}
if QB:
    for e in ELEMENTS:
        t = e.get("tags", {})
        hw = t.get("highway")
        if (e["type"] != "way" or t.get("bridge", "no") == "no" or WAY_LVL.get(e["id"]) != "U"
                or t.get("area") == "yes" or not (hw in ROAD_W or hw in PATH_W)):
            continue
        samp = []
        pts = wpts(e)
        for a, b in zip(pts, pts[1:]):
            n = max(1, int(math.hypot(b[0] - a[0], b[1] - a[1]) / 0.5))
            samp += [(a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n) for k in range(n)]
        samp.append(pts[-1])
        zq = quebrada_z(np.array([q[0] for q in samp]), np.array([q[1] for q in samp]))
        k = 0
        while k < len(samp):
            if zq[k] >= -1.0:
                k += 1
                continue
            k2 = k
            while k2 + 1 < len(samp) and zq[k2 + 1] < -1.0:
                k2 += 1
            if zq[k:k2 + 1].min() < -2.0:
                a, b = max(0, k - 5), min(len(samp) - 1, k2 + 5)  # 2.5 m de apoyo en cada orilla
                BRIDGES.append({"id": e["id"], "hw": hw, "w": ROAD_W.get(hw) or max(PATH_W[hw], 2.5),
                                "pts": samp[a:b + 1:4] + ([samp[b]] if (b - a) % 4 else []), "road": hw in ROAD_W})
            k = k2 + 1


def _quebrada_cells():
    """Las celdas abiertas de la meseta (donde el suelo baja) con su color, y el contorno del hueco."""
    x0, y1, f, d, hw, fw, kz = _qf
    ny, nx = f.shape
    cmin = np.minimum(np.minimum(f[:-1, :-1], f[1:, :-1]), np.minimum(f[:-1, 1:], f[1:, 1:]))
    jj, ii = np.nonzero(cmin < -0.4)
    cx, cy = x0 + ii + 0.5, y1 - jj - 0.5
    keep = (cx >= X0) & (cx <= X1) & (cy >= Y0) & (cy <= Y1)  # la zanja sale del mapa: no dibujar fuera
    jj, ii, cx, cy = jj[keep], ii[keep], cx[keep], cy[keep]
    zj = kz[jj, ii]  # celdas de la zanja: lejos del acantilado, no hace falta medir contra el
    keep = zj.copy()
    up = _chunked(on_plateau, cx[~zj], cy[~zj]).astype(bool)  # fuera de la meseta, solo la orilla de la cara
    up[~up] = _chunked(chain_dist, cx[~zj][~up], cy[~zj][~up]) < 1.5
    keep[~zj] = up
    jj, ii, cx, cy, zj = jj[keep], ii[keep], cx[keep], cy[keep], zj[keep]
    opened = np.zeros((ny - 1, nx - 1), bool)
    opened[jj, ii] = True
    # color: pista, cuneta y vereda en el fondo; pasto en las terrazas; talud verde con roca; muro si es muy empinado
    z00, z01, z10, z11 = f[jj, ii], f[jj, ii + 1], f[jj + 1, ii], f[jj + 1, ii + 1]
    q = ~zj
    if q.any():  # en la boca, las esquinas que ya caen fuera de la meseta siguen la cara del acantilado
        bx, by = x0 + ii[q].astype(float), y1 - jj[q].astype(float)
        z00[q] = np.minimum(z00[q], _chunked(terrain_z, bx, by))
        z01[q] = np.minimum(z01[q], _chunked(terrain_z, bx + 1, by))
        z10[q] = np.minimum(z10[q], _chunked(terrain_z, bx, by - 1))
        z11[q] = np.minimum(z11[q], _chunked(terrain_z, bx + 1, by - 1))
    if zj.any():  # en la zanja el borde cae a plomo: las esquinas que quedan arriba bajan al fondo de la celda
        lo = np.minimum(np.minimum(z00, z01), np.minimum(z10, z11))
        for zc in (z00, z01, z10, z11):
            up = zj & (zc > -0.4)
            zc[up] = lo[up]
    gx, gy = (z01 + z11 - z00 - z10) / 2, (z00 + z01 - z10 - z11) / 2
    g = np.hypot(gx, gy)
    dc = (d[jj, ii] + d[jj, ii + 1] + d[jj + 1, ii] + d[jj + 1, ii + 1]) / 4
    hwc, fwc = hw[jj, ii], fw[jj, ii]
    lam = (0.35 * gx - 0.55 * gy + 1) / np.sqrt(gx * gx + gy * gy + 1)  # luz desde el noroeste, como las sombras
    sf = np.clip(0.42 + 0.66 * lam, 0.72, 1.14)
    rs = np.random.RandomState(7)
    h3, h2 = rs.rand(ny // 3 + 2, nx // 3 + 2), rs.rand(ny // 2 + 2, nx // 2 + 2)
    deck = Image.new("L", (nx, ny), 0)
    dd = ImageDraw.Draw(deck)
    for b in BRIDGES:
        dd.line([(x - x0, y1 - y) for x, y in b["pts"]], fill=255, width=int(round(b["w"] + 1.4)))
    deck = np.array(deck) > 0
    zc = (z00 + z01 + z10 + z11) / 4
    sj = np.clip(np.round(y1 - (cy + (-0.55) * zc)).astype(int), 0, ny - 1)  # de donde viene la sombra: p + SUN * z
    si = np.clip(np.round(cx + 0.35 * zc - x0).astype(int), 0, nx - 1)
    dark = deck[sj, si]
    dark |= zj & (f[sj, si] > zc + 2.0)  # el muro de la zanja hace sombra sobre su fondo
    cells = []
    for n in range(len(jj)):
        j, i = int(jj[n]), int(ii[n])
        if dc[n] < hwc[n] - 0.3:
            col = ASPHALT
        elif zj[n]:  # el fondo de la zanja fuera de las pistas: bermas y separadores de concreto
            col = ZANJA_FLOOR
        elif dc[n] < hwc[n] + 0.6:
            col = GROUND_DARK
        elif dc[n] <= fwc[n] + 0.3:
            col = GROUND
        elif g[n] > 1.6:
            col = shade(WALL, sf[n] * 0.92)
        elif g[n] < 0.25:
            col = GRASS_DARK
        elif h3[j // 3, i // 3] < 0.2:
            col = shade(CLIFF_ROCK, sf[n])
        else:
            col = shade(CLIFF_VEG, sf[n] * (0.92 + 0.16 * h2[j // 2, i // 2]))
        if dark[n]:
            col = shade(col, SHADOW_K)
        x, y = x0 + i, y1 - j
        cells.append(((x + 0.5, y - 0.5), [(x, y - 1, float(z10[n])), (x + 1, y - 1, float(z11[n])),
                                           (x + 1, y, float(z01[n])), (x, y, float(z00[n]))], col, float(gx[n]), float(gy[n]),
                      bool(zj[n])))
    # contorno: los lados entre una celda abierta y una cerrada, con la abierta a la izquierda
    nxt = {}
    pad = np.pad(opened, 1)
    walls = []  # en la zanja, los muros: (medio, a, b, arriba en a, arriba en b, abajo en a, abajo en b, normal hacia el hueco)
    zjl = zj.tolist()
    jl, il = jj.tolist(), ii.tolist()
    l00, l01, l10, l11 = z00.tolist(), z01.tolist(), z10.tolist(), z11.tolist()
    idx = {(i, j): n for n, (j, i) in enumerate(zip(jl, il))}

    def corner(m, gi, gj):  # la altura de la celda m en el punto de la grilla (gi, gj)
        i, j = il[m], jl[m]
        return (l00, l01, l10, l11)[(gj - j) * 2 + (gi - i)][m]

    for n, (j, i) in enumerate(zip(jl, il)):
        sides = []
        if not pad[j + 2, i + 1]:
            nxt.setdefault((i, j + 1), []).append((i + 1, j + 1))
        if not pad[j + 1, i + 2]:
            nxt.setdefault((i + 1, j + 1), []).append((i + 1, j))
        if not pad[j, i + 1]:
            nxt.setdefault((i + 1, j), []).append((i, j))
        if not pad[j + 1, i]:
            nxt.setdefault((i, j), []).append((i, j + 1))
        if not zjl[n]:
            continue
        for (ia, ja), (ib, jb), nrm, nb in (((i, j + 1), (i + 1, j + 1), (0, 1), (i, j + 1)),
                                            ((i + 1, j + 1), (i + 1, j), (-1, 0), (i + 1, j)),
                                            ((i + 1, j), (i, j), (0, -1), (i, j - 1)),
                                            ((i, j), (i, j + 1), (1, 0), (i - 1, j))):
            za, zb = corner(n, ia, ja), corner(n, ib, jb)
            m = idx.get(nb)
            if m is None:  # al lado esta cerrado: el muro sube hasta la meseta (en el borde del mapa tapa el fin de la zanja)
                ta = tb = 0.0
            else:  # al lado esta abierto pero mas alto: el escalon entre las dos celdas
                ta, tb = corner(m, ia, ja), corner(m, ib, jb)
            if max(ta - za, tb - zb) < 0.4:  # sin caida
                continue
            a, b = (x0 + ia, y1 - ja), (x0 + ib, y1 - jb)
            walls.append((((a[0] + b[0]) / 2, (a[1] + b[1]) / 2), a, b, float(ta), float(tb), float(za), float(zb), nrm))
    loops = []
    while nxt:
        start = next(iter(nxt))
        loop, cur = [start], start
        while True:
            ends = nxt[cur]
            e2 = ends.pop()
            if not ends:
                del nxt[cur]
            if e2 == start:
                break
            loop.append(e2)
            cur = e2
        slim = [q for k, q in enumerate(loop)  # sin los puntos intermedios de los tramos rectos
                if (q[0] - loop[k - 1][0]) * (loop[(k + 1) % len(loop)][1] - q[1])
                != (q[1] - loop[k - 1][1]) * (loop[(k + 1) % len(loop)][0] - q[0])]
        loops.append([(x0 + i, y1 - j) for i, j in slim])
    return cells, loops, walls


QCELLS, QLOOPS, QWALLS = _quebrada_cells() if QB else ([], [], [])
_QXYZ = np.array([q for _, q, *_ in QCELLS], float).reshape(-1, 4, 3)


def qcell_px(z0=None):
    """Los vertices de todas las celdas en pixeles de la vista, de una vez (lo mismo que P(*rot(x, y), z)).
    Con z0, todas a esa altura. Devuelve un arreglo (n, 4, 2) de enteros."""
    x, y, z = _QXYZ[..., 0], _QXYZ[..., 1], _QXYZ[..., 2]
    if z0 is not None:
        z = np.full_like(x, z0)
    rx, ry = CO * x - SI * y, SI * x + CO * y
    sx, sy = (rx - ry) * S, -(rx + ry) * S / 2 - (z + ZOFF) * SZ
    return np.stack([np.rint(sx + OX), np.rint(sy + OY)], -1).astype(np.int64)
BRIDGE_T = 2.5  # canto del tablero de un puente (m), para que se lea a esta escala


def bridge_half(b):
    """Medio ancho del tablero: la calzada y un borde."""
    return b["w"] / 2 + (0.7 if b["road"] else 0.0)


_BRIDGE_BB = []  # cada puente con su recuadro (ya con el medio ancho), para descartar rapido
for _b in BRIDGES:
    _r = bridge_half(_b)
    _BRIDGE_BB.append((_b, (min(p[0] for p in _b["pts"]) - _r, min(p[1] for p in _b["pts"]) - _r),
                       max(p[0] for p in _b["pts"]) + _r, max(p[1] for p in _b["pts"]) + _r))


def under_bridge(x, y, z=0.0, skip=None):
    """Si a un punto (a la altura z) le cae encima la sombra de un tablero; con z = 0, si esta en el."""
    x, y = x + 0.35 * z, y - 0.55 * z
    return any(b is not skip and bb[0] <= x <= bb2 and bb[1] <= y <= bb3 and _seg_dist(x, y, b["pts"]) <= bridge_half(b)
               for b, bb, bb2, bb3 in _BRIDGE_BB)


def _bridge_piers():
    """Pilares bajo los puentes de pista: uno cada ~22 m donde el suelo queda bien abajo."""
    out = []
    for b in BRIDGES:
        if not b["road"]:
            continue
        run = 11.0
        for a, c in zip(b["pts"], b["pts"][1:]):
            L = math.hypot(c[0] - a[0], c[1] - a[1])
            while run <= L:
                x, y = a[0] + (c[0] - a[0]) * run / L, a[1] + (c[1] - a[1]) * run / L
                g = quebrada_z(x, y)
                near_road = min(_seg_dist(x, y, wpts(WAYS[i])) for i in QUEBRADA_WAYS)
                if g < -6 and near_road > 8:  # no en medio de la pista de abajo
                    out.append((x, y, g))
                run += 22.0
            run -= L
    return out


PIERS = _bridge_piers()
if QB:
    print(f"quebrada: {len(QUEBRADA_WAYS - ZANJA_WAYS)} ways, {len(QCELLS)} m2 abiertos, fondo hasta {QB[2].min():.0f} m; "
          f"puentes sobre ella: {sorted({b['id'] for b in BRIDGES})}")
    print(f"zanja: {len(ZANJA_WAYS)} ways, {len(ZANJA_LINKS)} rampas, {len(ZANJA_BLDS)} "
          f"edificios en el medio, {len(PIERS)} pilares")
del _qf

# los tramos en pendiente (rampas) se dibujan como objetos, con sus muros de contencion
RAMP_SEGS = []  # (ancho, puntos (x, y, z) del mundo, tipo)
for e in ELEMENTS:
    t = e.get("tags", {})
    hw = t.get("highway")
    if e["type"] != "way" or WAY_LVL.get(e["id"]) != "R" or t.get("area") == "yes" or (e["id"] in ZANJA_WAYS and hw in ROAD_W):
        continue  # las pistas del fondo de la zanja ya van pintadas en sus celdas (asi no tapan el muro de atras)
    w = ROAD_W.get(hw) or PATH_W.get(hw)
    if not w:
        continue
    for run in clip_line([(x, y, z) for (x, y), z in zip(wpts(e), WAY_Z[e["id"]])]):
        RAMP_SEGS.append((w, run, hw))

# la cara del acantilado: franjas a lo largo del borde, bajando por el perfil hacia el mar
CLIFF_QUADS = []  # (cuadrilatero (x, y, z) del mundo, fila desde arriba, indice, normal)
for i in range(len(CHAIN) - 1):
    (ax, ay), (bx, by) = CHAIN[i], CHAIN[i + 1]
    if not (inb(ax, ay, SLOPE_W + 10) or inb(bx, by, SLOPE_W + 10)):
        continue
    (nax, nay), (nbx, nby) = NORMALS[i], NORMALS[i + 1]
    for k in range(len(PROF_S) - 1):
        s0, s1 = PROF_S[k] * SLOPE_W, PROF_S[k + 1] * SLOPE_W
        za, zb = quebrada_z(ax, ay), quebrada_z(bx, by)  # en la boca de la quebrada el borde ya esta bajo
        q = clip_poly([(ax + nax * s0, ay + nay * s0, za + (LOW_Z - za) * PROF_Z[k]),
                       (bx + nbx * s0, by + nby * s0, zb + (LOW_Z - zb) * PROF_Z[k]),
                       (bx + nbx * s1, by + nby * s1, zb + (LOW_Z - zb) * PROF_Z[k + 1]),
                       (ax + nax * s1, ay + nay * s1, za + (LOW_Z - za) * PROF_Z[k + 1])])
        if len(q) >= 3:
            CLIFF_QUADS.append((q, k, i, ((nax + nbx) / 2, (nay + nby) / 2)))

# ---- capa de suelo -----------------------------------------------------------------------
# Hay dos suelos: la meseta (z = 0) y la franja baja de la Costa Verde (z = LOW_Z). Cada uno se
# dibuja en su propia imagen con ZOFF puesto a su altura y luego se pega con su mascara.
# ---- vista previa: el mismo dibujo pero en un lienzo chico alrededor de un edificio ------
# Todo usa P() con OX/OY, asi que basta mover el origen; FX0/FY0 es donde cae el lienzo dentro
# de la vista entera (el tramado del suelo se calcula con esos px para que salga igual).
FX0 = FY0 = 0
if ARGS.preview:
    pe = next((e for e in ELEMENTS + RELS + OV if str(e["id"]) == ARGS.preview and e.get("geometry")), None)
    if pe is None:
        sys.exit(f"no encuentro el way, la relacion ni la huella de Overture {ARGS.preview} en {SRC}")
    pcx, pcy = centroid(geom(pe))
    pwx, pwy = centroid([to_w(q["lat"], q["lon"]) for q in pe["geometry"]])
    psx, psy = iso(pcx, pcy, 0.0 if on_plateau(pwx, pwy) else LOW_Z)
    half = ARGS.radius * S
    FX0, FY0 = int(psx + OX - half), int(psy + OY - half - 120 * SZ)  # mas alto arriba: las torres suben
    W, H = int(2 * half), int(2 * half + 120 * SZ)
    OX, OY = OX - FX0, OY - FY0

img = Image.new("RGB", (W, H), BG)
gd = None  # el ImageDraw del suelo que se esta pintando


def poly_ground(pts, color, d=None, z=0.0):
    d = gd if d is None else d
    if len(pts) >= 3:
        d.polygon([P(x, y, z) for x, y in pts], fill=color)


def thick_line(pts, width, color, d=None, caps=True):
    d = gd if d is None else d
    hw = width / 2
    for (x1, y1), (x2, y2) in zip(pts, pts[1:]):
        dx, dy = x2 - x1, y2 - y1
        n = math.hypot(dx, dy)
        if n == 0:
            continue
        nx, ny = -dy / n * hw, dx / n * hw
        d.polygon([P(x1 + nx, y1 + ny), P(x2 + nx, y2 + ny), P(x2 - nx, y2 - ny), P(x1 - nx, y1 - ny)], fill=color)
    if caps:
        for x, y in pts:
            d.polygon([P(x + hw * math.cos(a), y + hw * math.sin(a)) for a in np.linspace(0, 2 * math.pi, 12, endpoint=False)], fill=color)


def dashed(pts, color, dash=4.0, gap=4.0, d=None):
    d = gd if d is None else d
    on, left = True, dash
    for (x1, y1), (x2, y2) in zip(pts, pts[1:]):
        seg = math.hypot(x2 - x1, y2 - y1)
        pos = 0.0
        while pos < seg:
            step = min(left, seg - pos)
            if on:
                a, b = pos / seg, (pos + step) / seg
                d.line([P(x1 + (x2 - x1) * a, y1 + (y2 - y1) * a), P(x1 + (x2 - x1) * b, y1 + (y2 - y1) * b)], fill=color, width=1)
            pos += step
            left -= step
            if left <= 0:
                on = not on
                left = dash if on else gap


def shift_line(pts, d):
    """La linea corrida d metros a su derecha (a la izquierda si d < 0), con las esquinas en inglete."""
    segs = []
    for (x1, y1), (x2, y2) in zip(pts, pts[1:]):
        n = math.hypot(x2 - x1, y2 - y1)
        segs.append(((y2 - y1) / n, (x1 - x2) / n) if n else None)
    out = []
    for i, (x, y) in enumerate(pts):
        a = next((segs[j] for j in range(i - 1, -1, -1) if segs[j]), None)
        b = next((segs[j] for j in range(i, len(segs)) if segs[j]), None)
        a, b = a or b, b or a
        if a is None:
            return list(pts)
        mx, my = a[0] + b[0], a[1] + b[1]
        k = max(0.5, mx * a[0] + my * a[1])  # el inglete, como mucho al doble
        out.append((x + mx / k * d, y + my / k * d))
    return out


def level_of(x, y):
    """'U' si el punto (ya girado) esta sobre la meseta, 'L' si esta abajo, en la Costa Verde."""
    return "U" if on_plateau(*unrot(x, y)) else "L"


areas = []
for e in ELEMENTS:
    t = e.get("tags", {})
    pts = geom(e)
    if e["type"] != "way" or not closed(pts) or "building" in t:
        continue
    lu, le, am, hw, nat = t.get("landuse"), t.get("leisure"), t.get("amenity"), t.get("highway"), t.get("natural")
    if lu in ("grass", "recreation_ground", "village_green") or le in ("park", "garden"):
        prio, color = 1, GRASS
    elif le == "pitch":
        prio, color = 3, PITCH
    elif am == "parking" and (t.get("level", "0").startswith("-") or t.get("layer", "0").startswith("-")
                              or t.get("parking") == "underground"):
        continue  # estacionamiento subterraneo (el del Kennedy): no se ve desde arriba
    elif am == "parking" or lu == "garages":
        prio, color = 0, PARKING
    elif hw == "pedestrian" or t.get("area") == "yes" and hw:
        prio, color = 2, PLAZA
    elif am == "fountain" or le == "swimming_pool":
        prio, color = 4, WATER
    elif nat in ("beach", "sand"):
        prio, color = 0, BEACH
    elif nat in ("scree", "bare_rock", "shingle"):
        prio, color = 0, SCREE
    elif t.get("man_made") == "pier":
        prio, color = 5, PIER
    elif t.get("historic") == "archaeological_site":
        prio, color = 0, HUACA_GROUND
    else:
        continue
    areas.append((prio, pts, color, e, level_of(*centroid(pts))))
pier_lines = [geom(e) for e in ELEMENTS if e["type"] == "way" and e.get("tags", {}).get("man_made") == "pier"
              and not closed(geom(e))]

roads = []  # (ancho, puntos girados, tipo, nivel, id)
for e in ELEMENTS:
    t = e.get("tags", {})
    hw = t.get("highway")
    if e["type"] != "way" or not hw or (t.get("area") == "yes"):
        continue
    pts = geom(e)
    if len(pts) < 2:
        continue
    lvl = WAY_LVL.get(e["id"], "U")
    if hw in ROAD_W:
        roads.append((ROAD_W[hw], pts, hw, lvl, e["id"]))
    elif hw in PATH_W:
        roads.append((PATH_W[hw] * 0.5, pts, hw, lvl, e["id"]))  # dibujadas primero, bajo las pistas

# Tramos que OSM no marca pero que unen un carril marcado con el cruce siguiente: el ultimo
# trozo de Benavides (hacia el este) antes de Larco, entre 406007411 y el cruce.
BUS_LANE_EXTRA = {406007422}
BUS_LANE_IDS = {e["id"] for e in ELEMENTS if e["type"] == "way" and e.get("tags", {}).get("highway") in ROAD_W
                and (bus_lane(e["tags"]) or e["id"] in BUS_LANE_EXTRA)}

# trafico: ya no se dibuja en la imagen; el visor lo anima encima (ver scene.json)
LANE_ROADS = {"motorway", "trunk", "primary", "secondary", "tertiary", "residential", "unclassified",
              "living_street", "primary_link", "secondary_link", "tertiary_link", "motorway_link", "busway"}

# sombras: el sol de Lima esta al norte; las sombras caen al sur-sureste
SUN = rot(0.35, -0.55)  # metros de sombra por metro de altura (en el mundo: hacia el sureste)
_sl = math.hypot(*SUN)
LIGHT = (-SUN[0] / _sl, -SUN[1] / _sl)  # hacia el sol, en el marco de la camara


def sunlit(nx, ny):
    """0..1: cuanto mira una pared hacia el sol (las del noroeste claras, las del sur en sombra)."""
    n = math.hypot(nx, ny) or 1.0
    return min(1.0, max(0.0, (nx * LIGHT[0] + ny * LIGHT[1]) / n / 0.45))


def face(nx, ny):
    """0..1 para sombrear una pared: sobre todo el sol, y un poco el lado de la camara para que
    las dos caras visibles nunca salgan del mismo tono (en rumbo 0: izquierda 1, derecha 0)."""
    return 0.6 * sunlit(nx, ny) + 0.4 * (1.0 if nx < ny else 0.0)


sd = None  # el ImageDraw de la capa de sombras del suelo que se esta pintando
sd_img = None  # y su imagen


def cast(pts, h, z0=0.0):
    """Proyecta en la capa de sombras un prisma de planta cerrada pts que va de z0 a h."""
    dx, dy = SUN[0] * h, SUN[1] * h
    ex, ey = SUN[0] * z0, SUN[1] * z0
    sd.polygon([P(x + dx, y + dy) for x, y in pts], fill=255)
    if z0:
        sd.polygon([P(x + ex, y + ey) for x, y in pts], fill=255)
    for (x1, y1), (x2, y2) in zip(pts, pts[1:]):
        sd.polygon([P(x1 + ex, y1 + ey), P(x2 + ex, y2 + ey), P(x2 + dx, y2 + dy), P(x1 + dx, y1 + dy)], fill=255)


HOLES = {}  # id -> patios del edificio (anillos cerrados, horarios, en metros girados)


def holes_of(e):
    """Los patios de un edificio-relacion. Van en sentido horario: asi visible_walls() da las paredes
    del patio que miran a la camara (las del fondo), con la normal hacia dentro del patio."""
    if not e.get("inner"):
        return ()
    if e["id"] not in HOLES:
        hs = []
        for ring in e["inner"]:
            pts = [to_m(q["lat"], q["lon"]) for q in ring]
            if closed(pts) and abs(signed_area(pts)) >= 4:
                hs.append(pts[::-1] if signed_area(pts) > 0 else pts)
        HOLES[e["id"]] = hs
    return HOLES[e["id"]]


def _bbox(pp, pad=2):
    xs, ys = [p[0] for p in pp], [p[1] for p in pp]
    return (max(0, int(min(xs)) - pad), max(0, int(min(ys)) - pad), min(W, int(max(xs)) + pad + 1), min(H, int(max(ys)) + pad + 1))


def cast_building(e, pts, h):
    """La sombra de un edificio. Con patios: el prisma macizo taparia el patio entero, asi que se devuelve
    a como estaba la parte del piso del patio a la que si le llega el sol (el patio y el mismo patio
    corrido lo que mide la sombra: exacto si el patio es convexo, que es lo usual)."""
    if is_estadio(e):
        return cast_estadio(e, pts, h)
    z0 = base_z(e, h)
    keep = []
    for hp in ([] if z0 else holes_of(e)):
        a = [P(x, y) for x, y in hp]
        b = [P(x + SUN[0] * h, y + SUN[1] * h) for x, y in hp]
        box = _bbox(a)
        if box[2] <= box[0] or box[3] <= box[1]:
            continue
        m = Image.new("L", (box[2] - box[0], box[3] - box[1]), 0)
        m2 = m.copy()
        ImageDraw.Draw(m).polygon([(x - box[0], y - box[1]) for x, y in a], fill=255)
        ImageDraw.Draw(m2).polygon([(x - box[0], y - box[1]) for x, y in b], fill=255)
        keep.append((box, sd_img.crop(box), ImageChops.darker(m, m2)))
    cast(pts, h, z0)
    for box, was, m in keep:
        sd_img.paste(was, box[:2], m)


def cast_part(q):
    """Sombra de una parte de una ficha: un prisma flotando de z0 a z1, o una punta (apex)."""
    pts = q["p"] + q["p"][:1]
    if not q.get("apex"):
        return cast(pts, q["z1"], q["z0"])
    ex, ey = SUN[0] * q["z0"], SUN[1] * q["z0"]
    cx, cy = centroid(pts)
    ax, ay = cx + SUN[0] * q["z1"], cy + SUN[1] * q["z1"]
    sd.polygon([P(x + ex, y + ey) for x, y in pts], fill=255)
    for (x1, y1), (x2, y2) in zip(pts, pts[1:]):
        sd.polygon([P(x1 + ex, y1 + ey), P(x2 + ex, y2 + ey), P(ax, ay)], fill=255)


buildings = []  # (elemento, planta, altura sobre su base, cx, cy, nivel)
BLD_Z = {}  # edificios de la meseta que estan en el fondo de la zanja -> altura de su suelo
PSEUDO = set()  # restaurantes de la playa mapeados sin "building" (la Rosa Nautica): se dibujan como edificio
for e in ELEMENTS + RELS + OV:
    t = e.get("tags", {})
    if e["type"] not in ("way", "overture") and not (e["type"] == "relation" and "inner" in e):  # solo las de RELS
        continue
    pseudo = "building" not in t and t.get("amenity") in ("restaurant", "cafe")
    huaca = e["id"] == HUACA_ID
    if "building" not in t and not pseudo and not huaca:
        continue
    pts = geom(e)
    if not closed(pts):
        continue
    cx, cy = centroid(pts)
    wx, wy = centroid([to_w(q["lat"], q["lon"]) for q in e["geometry"]])  # sin girar: igual en todas las vistas
    if not inb(wx, wy):
        continue
    lvl = "U" if on_plateau(wx, wy) else "L"
    if e["id"] in ZANJA_BLDS and quebrada_z(wx, wy) < -1.0:
        BLD_Z[e["id"]] = float(quebrada_z(wx, wy))
    if pseudo:
        if lvl != "L":
            continue
        PSEUDO.add(e["id"])
        e = dict(e, tags=dict(t, building="restaurant"))
    if signed_area(pts) < 0:
        pts = pts[::-1]  # antihorario: la normal exterior de (dx, dy) es (dy, -dx)
    if huaca:  # el sitio entero se puede elegir, pero se ordena por donde esta la piramide, no el sitio
        e = dict(e, tags=dict(t, building="huaca"))
        r0 = huaca_rings(lambda lx, ly: at_local(pts, lx, ly))[0]
        cx, cy = centroid(r0 + r0[:1])
    if is_estadio(e):  # la ficha: el nombre esta en el sports_centre; la altura (34 m) sale de GEM-15, no del height
        nw = WAYS.get(ESTADIO_NAME_WAY, {}).get("tags", {})
        tt = {k: v for k, v in t.items() if k not in ("height", "min_height")}
        tt.update({k: nw[k] for k in ("name", "name:es", "website") if k in nw}, building="stadium")
        e = dict(e, tags=tt)
    h =LANDMARKS[e["id"]]["base"] if e["id"] in LANDMARKS else 8.0 if pseudo else building_height(e)
    buildings.append((e, pts, h, cx, cy, lvl))



# ---- partes de edificio ------------------------------------------------------------------
# OSM describe algunos edificios por partes (building:part): podio y torre, volumenes de distinta altura.
# Vienen en un archivo aparte (ver docs/datos-osm.md). Cada parte se cuelga del edificio que la contiene.
PARTS_SRC = os.path.join(os.path.dirname(SRC), "osm_parts.json")
PARTS = {}  # id del edificio -> [{"e", "p" (planta antihoraria, sin repetir el primero), "z0", "z1"}]
PARTS_ONLY = set()  # edificios cuyas partes cubren casi toda la huella: el contorno no se dibuja


def _num(t, k):
    try:
        return float(t[k].split()[0].replace(",", "."))
    except (KeyError, ValueError, IndexError):
        return None


def _load_parts():
    if not os.path.exists(PARTS_SRC):
        return
    with open(PARTS_SRC, encoding="utf-8") as f:
        els = [e for e in json.load(f)["elements"] if e["type"] == "way" and "building:part" in e.get("tags", {})]
    clash = {e["id"] for e in RELS} & {e["id"] for e in els}
    if clash:
        sys.exit(f"relaciones con el mismo id que una parte de edificio: {sorted(clash)}")
    hand = set(LANDMARKS) | {CHURCH_ID}  # los dibujados a mano ya tienen su silueta
    world = [(i, wpts(b[0]), abs(signed_area(b[1]))) for i, b in enumerate(buildings) if b[0]["id"] not in hand | PSEUDO]
    covered = {}
    for pe in els:
        pts = geom(pe)
        if not closed(pts):
            continue
        a = abs(signed_area(pts))
        wx, wy = centroid(wpts(pe))
        inside_of = sorted((ar, i) for i, w, ar in world if pip(wx, wy, w))
        if not inside_of:
            continue  # su edificio no esta en el mapa (o es uno dibujado a mano)
        # el mas chico que la contiene; si la parte es bastante mas grande que el, el siguiente
        i = next((i for ar, i in inside_of if ar >= 0.8 * a), inside_of[-1][1])
        e, bp, h = buildings[i][:3]
        t = pe["tags"]
        z0 = _num(t, "min_height")
        if z0 is None:
            z0 = (_num(t, "building:min_level") or 0.0) * 3.0
        top = _num(t, "height")
        if top is not None and top <= z0:  # hay quien pone en height el grosor y no la cota del techo
            top += z0
        if top is None and _num(t, "building:levels"):
            top = z0 + _num(t, "building:levels") * 3.0 + 1.0
        own = top is not None
        if top is None:
            top = h  # sin altura propia: la del edificio (se ajusta abajo si esa es estimada)
        if top - z0 < 1:
            continue
        if signed_area(pts) < 0:
            pts = pts[::-1]
        # lo que la parte no dice lo hereda de su edificio
        tags = dict({k: v for k, v in e["tags"].items() if k in ("building", "building:colour", "building:material", "roof:colour")}, **t)
        PARTS.setdefault(e["id"], []).append({"e": dict(pe, tags=tags), "p": pts[:-1], "z0": z0, "z1": top, "own": own})
        covered[i] = covered.get(i, 0.0) + (a if z0 < 1 else 0.0)
    for i, a in covered.items():
        e, bp, h, cx, cy, lvl = buildings[i]
        known = [q["z1"] for q in PARTS[e["id"]] if q["own"]]
        if known and not ("height" in e["tags"] or "building:levels" in e["tags"]):
            for q in PARTS[e["id"]]:  # parte sin altura en un edificio de altura estimada: como sus hermanas
                if not q["own"]:
                    q["z1"] = max(q["z0"] + 3.0, min(q["z1"], max(known)))
        if a >= 0.8 * abs(signed_area(bp)):
            PARTS_ONLY.add(e["id"])
            if all(q["own"] for q in PARTS[e["id"]]):
                GEM15_USED.discard(e["id"])  # la altura ya no sale de GEM-15 sino de las partes
            buildings[i] = (e, bp, 0.0, cx, cy, lvl)
        else:  # el contorno se dibuja: sobran las partes que quedarian dentro de el
            PARTS[e["id"]] = [q for q in PARTS[e["id"]] if q["z1"] > h + 0.5]
            if not PARTS[e["id"]]:
                del PARTS[e["id"]]
    for qs in PARTS.values():  # de atras hacia adelante; una parte en el aire va despues de la que tiene debajo
        def depth(q, qs=qs):
            cx, cy = centroid(q["p"] + q["p"][:1])
            d0 = cx + cy
            if q["z0"] >= 1:
                under = [centroid(o["p"] + o["p"][:1]) for o in qs if o is not q and o["z1"] <= q["z0"] + 0.5 and pip(cx, cy, o["p"])]
                d0 = max([d0] + [x + y + 0.01 for x, y in under])
            return d0, q["z0"]
        qs.sort(key=depth)


_load_parts()
buildings = [b for b in buildings if (b[0]["type"], b[0]["id"]) not in ESTADIO_SKIP]
for _t, _i in ESTADIO_SKIP:
    PARTS.pop(_i, None)


def parts_of(e, pts):
    """Las partes extra de un edificio para sombras y scene.json: las de una ficha a mano o las de OSM."""
    if e["id"] in LANDMARKS:
        return LANDMARKS[e["id"]]["parts"](pts)
    return [{"p": q["p"], "z0": q["z0"], "z1": q["z1"], "w": 1} for q in PARTS.get(e["id"], ())]


# el estadio y lo que esta parado encima de sus tribunas (la torre Miguel Dasso): eso se dibuja despues del
# estadio y desde el borde de arriba; los arboles y autos que caen dentro del anillo no se dibujan
EST = next(((e, pts) for e, pts, *_ in buildings if is_estadio(e)), None)
# Las dos torres (Dasso y la Antorcha) estan en muescas de la fachada: van en su orden de siempre, y si les toca
# antes que el estadio se dibuja otra vez despues lo que sobresale del techo (ver EST_TALL_TOP)
EST_TALL = {ESTADIO_TORRE, ESTADIO_ANTORCHA}
ON_ESTADIO = {e["id"] for e, pts, h, cx, cy, lvl in buildings
              if EST and not is_estadio(e) and e["id"] not in EST_TALL and pip(cx, cy, EST[1])}
_EST_GEO = {}


def estadio_torre_h(e, h):
    """La punta de la torre de Dasso: lo mas alto entre su altura y la de sus partes de OSM."""
    return max([h] + [q["z1"] for q in PARTS.get(e["id"], ())])


def _ray(cx, cy, ux, uy, ring):
    """Distancias desde (cx, cy) en la direccion (ux, uy) a las que el rayo cruza el anillo."""
    ts = []
    for (x1, y1), (x2, y2) in zip(ring, ring[1:] + ring[:1]):
        ex, ey = x2 - x1, y2 - y1
        den = ux * ey - uy * ex
        if abs(den) < 1e-12:
            continue
        t = ((x1 - cx) * ey - (y1 - cy) * ex) / den
        s = ((x1 - cx) * uy - (y1 - cy) * ux) / den
        if t > 0 and 0 <= s <= 1:
            ts.append(t)
    return ts


def estadio_pitch():
    """La cancha: centro, eje largo y eje corto (unitarios), y medio largo y medio ancho, en metros girados."""
    pp = geom(WAYS[ESTADIO_PITCH])[:4]
    cx, cy = sum(p[0] for p in pp) / 4, sum(p[1] for p in pp) / 4
    (x0, y0), (x1, y1), (x2, y2) = pp[:3]
    la, lb = math.hypot(x1 - x0, y1 - y0), math.hypot(x2 - x1, y2 - y1)
    (ax, ay), L, Wd = ((((x1 - x0) / la, (y1 - y0) / la), la, lb) if la >= lb else
                       (((x2 - x1) / lb, (y2 - y1) / lb), lb, la))
    return cx, cy, ax, ay, -ay, ax, L / 2, Wd / 2


def estadio_geo(e, pts):
    """Los anillos de las gradas: rayos desde el centro de la cancha cada 2.5 grados del mundo (iguales en
    todas las vistas). Los anillos 0..K-1 son la tribuna baja, del borde del hueco de OSM hasta 2 m antes de
    los palcos, con alturas parejas de ESTADIO_WALL a ESTADIO_LOW; el anillo K es la pared de los palcos, a
    ESTADIO_PALCO_D de la fachada, que sube hasta ESTADIO_TOP (entre K-1 y K queda el pasillo de arriba).
    Devuelve (anillos antihorarios, alturas de cada anillo); el escalon del pasillo es K-1."""
    if e["id"] not in _EST_GEO:
        cx, cy = estadio_pitch()[:2]
        hole, out = holes_of(e)[0], pts[:-1]
        K = ESTADIO_STEPS + 1
        rings = [[] for _ in range(K + 1)]
        dirs, ros = [], []
        for i in range(144):
            a = 2 * math.pi * i / 144
            ux, uy = rot(math.cos(a), math.sin(a))
            ti, to = _ray(cx, cy, ux, uy, hole), _ray(cx, cy, ux, uy, out)
            if not ti or not to:
                continue
            r0, ro = min(ti), max(to)
            rp = max(ro - ESTADIO_PALCO_D, r0 + K + 2)
            for j in range(K):
                r = r0 + (rp - 2 - r0) * j / (K - 1)
                rings[j].append((cx + ux * r, cy + uy * r))
            rings[K].append((cx + ux * rp, cy + uy * rp))
            dirs.append((ux, uy, r0))
            ros.append(ro)
        # el techo: del vuelo afuera de la fachada hasta ESTADIO_ROOF_W adentro. Sigue el contorno sin sus muescas
        # (las de las torres): el mayor radio de los rayos vecinos
        roof_in, roof_out = [], []
        m = len(ros)
        for i, (ux, uy, r0) in enumerate(dirs):
            ro = max(ros[(i + k) % m] for k in range(-3, 4))
            ri = max(ro - ESTADIO_ROOF_W, r0 + 4)
            roof_in.append((cx + ux * ri, cy + uy * ri))
            roof_out.append((cx + ux * (ro + ESTADIO_ROOF_OUT), cy + uy * (ro + ESTADIO_ROOF_OUT)))
        zs = [ESTADIO_WALL + (ESTADIO_LOW - ESTADIO_WALL) * j / (K - 1) for j in range(K)] + [ESTADIO_TOP]
        _EST_GEO[e["id"]] = (rings, zs, roof_in, roof_out)
    return _EST_GEO[e["id"]][:2]


def estadio_roof_rings(e, pts):
    """El borde de adentro y el de afuera del techo (antihorarios, un punto por rayo, en el mismo orden)."""
    estadio_geo(e, pts)
    return _EST_GEO[e["id"]][2:]


def estadio_floor(gimg):
    """El fondo del tazon en el suelo (antes de las sombras): la pista atletica azul de ocho carriles (como
    en las fotos), el pasto adentro y la cancha rayada a lo reglamentario, todo recortado al hueco de las
    tribunas."""
    e, pts = EST
    hole = holes_of(e)[0]
    cx, cy, ax, ay, bx, by, hl, hw = estadio_pitch()
    Q = lambda u, v: (cx + ax * u + bx * v, cy + ay * u + by * v)  # noqa: E731

    def oval(r, st=42.195):  # una linea de la pista: dos rectas de 84.39 m y dos curvas de radio r
        uv = [(st + r * math.cos(t), r * math.sin(t)) for t in np.linspace(-math.pi / 2, math.pi / 2, 17)]
        uv += [(-st + r * math.cos(t), r * math.sin(t)) for t in np.linspace(math.pi / 2, 3 * math.pi / 2, 17)]
        return [Q(u, v) for u, v in uv]

    lay = gimg.copy()
    ld = ImageDraw.Draw(lay)
    poly_ground(hole, EST_APRON, d=ld)
    r_in, lane = 36.5, 1.22
    poly_ground(oval(r_in + 8 * lane + 1.5), EST_TRACK, d=ld)
    for k in range(1, 8):  # las rayas entre carriles
        ld.line([P(*p) for p in oval(r_in + k * lane) + oval(r_in + k * lane)[:1]], fill=shade(EST_TRACK, 1.3), width=1)
    for r in (r_in, r_in + 8 * lane):
        ld.line([P(*p) for p in oval(r) + oval(r)[:1]], fill=EST_LINE, width=1)
    poly_ground(oval(r_in - 0.3), shade(PITCH, 0.97), d=ld)
    for k in range(10):  # el pasto cortado en franjas a lo ancho
        u0, u1 = -hl + 2 * hl * k / 10, -hl + 2 * hl * (k + 1) / 10
        poly_ground([Q(u0, -hw), Q(u1, -hw), Q(u1, hw), Q(u0, hw)], shade(PITCH, 1.08 if k % 2 else 0.97), d=ld)

    def ln(*uv):
        ld.line([P(*Q(u, v)) for u, v in uv], fill=EST_LINE, width=1)

    ln((-hl, -hw), (hl, -hw), (hl, hw), (-hl, hw), (-hl, -hw))
    ln((0, -hw), (0, hw))
    c = [(9.15 * math.cos(t), 9.15 * math.sin(t)) for t in np.linspace(0, 2 * math.pi, 25)]
    ln(*c)
    for s in (-1, 1):
        g = s * hl
        ln((g, -20.16), (g - s * 16.5, -20.16), (g - s * 16.5, 20.16), (g, 20.16))  # el area grande
        ln((g, -9.16), (g - s * 5.5, -9.16), (g - s * 5.5, 9.16), (g, 9.16))  # el area chica
        ln((g, -3.66), (g + s * 1.5, -3.66), (g + s * 1.5, 3.66), (g, 3.66))  # el arco
    m = Image.new("L", gimg.size, 0)
    ImageDraw.Draw(m).polygon([P(*p) for p in hole], fill=255)
    gimg.paste(lay, (0, 0), m)
    return gimg


def cast_estadio(e, pts, h):
    """La sombra del estadio: el anillo entero, menos el piso del hueco al que le llega el sol por encima
    de todas las gradas (el punto queda al sol si, subiendo hacia el sol, pasa por dentro de cada anillo)."""
    rings, zs = estadio_geo(e, pts)
    hole = holes_of(e)[0]
    box = _bbox([P(x, y) for x, y in hole])
    m = Image.new("L", (box[2] - box[0], box[3] - box[1]), 0)
    ImageDraw.Draw(m).polygon([(x - box[0], y - box[1]) for x, y in (P(*p) for p in hole)], fill=255)
    for ring, z in list(zip(rings, zs)) + [(estadio_roof_rings(e, pts)[0], ESTADIO_ROOF_Z)]:
        m2 = Image.new("L", m.size, 0)
        ImageDraw.Draw(m2).polygon([(x - box[0], y - box[1]) for x, y in
                                    (P(px + SUN[0] * z, py + SUN[1] * z) for px, py in ring)], fill=255)
        m = ImageChops.darker(m, m2)
    was = sd_img.crop(box)
    cast(estadio_roof_rings(e, pts)[1] + estadio_roof_rings(e, pts)[1][:1], ESTADIO_ROOF_Z)
    sd_img.paste(was, box[:2], m)


# los filtros se hacen en el mundo sin girar: asi el redondeo del giro no cambia que arboles entran
trees_w = []  # (x, y, id, nivel) sin girar
TREE_KIND = {}  # id -> palma / pino / calle / ficus / copa (lo que no esta, copa)
for e in ELEMENTS:
    if e["type"] == "node" and e.get("tags", {}).get("natural") == "tree":
        x, y = to_w(e["lat"], e["lon"])
        if inb(x, y):
            trees_w.append((x, y, e["id"], "U" if on_plateau(x, y) else "L"))
            t = e["tags"]
            if (t.get("leaf_type") == "palm" or t.get("taxon:family") == "Arecaceae"
                    or t.get("species", "").split(" ")[0] in ("Phoenix", "Washingtonia", "Cocos", "Roystonea")):
                TREE_KIND[e["id"]] = "palma"
            elif t.get("leaf_type") == "needleleaved":
                TREE_KIND[e["id"]] = "pino"
            elif t.get("denotation") in ("urban", "avenue"):
                TREE_KIND[e["id"]] = "calle"
            elif "leaf_type" not in t and on_plateau(x, y) and chain_dist(x, y) < 35 and rnd(e["id"], "k") < 0.45:
                TREE_KIND[e["id"]] = "palma"  # el malecon: sin especie en OSM, la mitad van como palmeras
            elif rnd(e["id"], "k") < 0.15:
                TREE_KIND[e["id"]] = "ficus"
# los parques sin arboles mapeados reciben algunos, en lugares estables
# (se eligen en el mundo sin girar, para que sean los mismos arboles en todas las vistas)
for _, _, color, ae, lvl in areas:
    if color != GRASS:
        continue
    pts = [to_w(p["lat"], p["lon"]) for p in ae["geometry"]]
    xs, ys = [p[0] for p in pts], [p[1] for p in pts]
    area = abs(signed_area(pts))
    for i in range(int(area / 140)):
        x = min(xs) + rnd(f"{xs[0]}{i}", "tx") * (max(xs) - min(xs))
        y = min(ys) + rnd(f"{ys[0]}{i}", "ty") * (max(ys) - min(ys))
        if not pip(x, y, pts) or on_plateau(x, y) != (lvl == "U"):
            continue
        if inb(x, y) and all(math.hypot(x - tx, y - ty) > 4 for tx, ty, _, _ in trees_w[-40:]):
            tid = f"p{i}{xs[0]}"
            # en el malecon, palmeras; tierra adentro, alguno grande y oscuro o un pino
            u = rnd(tid, "k")
            kind = ("palma" if lvl == "U" and chain_dist(x, y) < 35 and u < 0.5
                    else "ficus" if u < 0.12 else "pino" if u < 0.2 else "copa")
            trees_w.append((x, y, tid, lvl))
            TREE_KIND[tid] = kind
            # y de a dos o tres: un arbol suelto en el pasto se ve plantado a mano
            for j in range(int(rnd(tid, "g") * 3)):
                a = rnd(tid, f"ga{j}") * 2 * math.pi
                dist = 3.2 + rnd(tid, f"gd{j}") * 1.6
                qx, qy = x + dist * math.cos(a), y + dist * math.sin(a)
                if (inb(qx, qy) and pip(qx, qy, pts) and on_plateau(qx, qy) == (lvl == "U")
                        and all(math.hypot(qx - tx, qy - ty) > 2.8 for tx, ty, _, _ in trees_w[-40:])):
                    trees_w.append((qx, qy, f"{tid}g{j}", lvl))
                    TREE_KIND[f"{tid}g{j}"] = "copa" if kind == "ficus" else kind
# ni sobre la piramide de la Huaca (en OSM hay arboles mapeados en su contorno)
_he = next((e for e in ELEMENTS if e["id"] == HUACA_ID and e["type"] == "way"), None)
if _he:
    _hc = centroid([to_w(q["lat"], q["lon"]) for q in _he["geometry"]])
    HUACA_BASE_W = huaca_rings(lambda lx, ly: (_hc[0] + lx, _hc[1] + ly))[0]
    HUACA_BASE_W = HUACA_BASE_W + HUACA_BASE_W[:1]
    trees_w = [tr for tr in trees_w if not pip(tr[0], tr[1], HUACA_BASE_W)]
else:
    HUACA_BASE_W = None
TREE_Z = {}  # arboles de la meseta que quedaron dentro de la quebrada -> altura de su suelo
for x, y, tid, lvl in trees_w:
    if lvl == "U" and quebrada_z(x, y) < -0.4:
        TREE_Z[tid] = quebrada_z(x, y)
trees_w = [tr for tr in trees_w if tr[2] not in TREE_Z or not under_bridge(tr[0], tr[1])]
trees = [(*rot(x, y), tid, lvl) for x, y, tid, lvl in trees_w]  # (x, y, id, nivel) ya girados


def tree_dims(tid):
    """Radio de copa y alto (m) y tipo: lo mismo para dibujarlo, para su sombra y para el visor."""
    k = TREE_KIND.get(tid, "copa")
    u, v = rnd(tid, "r"), rnd(tid, "h")
    if k == "palma":
        return 2.6 + u * 0.8, 8 + v * 4, k
    if k == "pino":
        return 2.3 + u * 0.8, 7 + v * 3, k
    if k == "calle":
        return 2.4 + u * 1.3, 4.5 + v * 2.5, k
    if k == "ficus":
        return 4.2 + u * 1.2, 6.5 + v * 2.5, k
    return 2.9 + u * 1.9, 5 + v * 3, k


def _parked_cars():
    """Autos estacionados en las calles chicas de un solo sentido, a un costado o a los dos.
    Solo en esas: el visor hace circular el trafico por el centro de la calle (laneFor), asi los
    autos que pasan no se montan sobre los estacionados. Fuera de las esquinas y de los cruces.
    Se eligen en el mundo sin girar y con sorteo por id de la calle: son los mismos en las 8 vistas."""
    others, cross = [], []
    for e in WAYS.values():
        t = e.get("tags", {})
        if t.get("highway") in ROAD_W and t.get("area") != "yes":
            others.append((e["id"], wpts(e), ROAD_W[t["highway"]] / 2))
        elif t.get("footway") == "crossing" or t.get("highway") in ("pedestrian",):
            cross.append(wpts(e))
    CELL = 25.0
    grid = {}
    for i, (_, pts, _) in enumerate(others):
        for x, y in pts:
            grid.setdefault((int(x // CELL), int(y // CELL)), set()).add(i)
    cgrid = {}
    for i, pts in enumerate(cross):
        for x, y in pts:
            cgrid.setdefault((int(x // CELL), int(y // CELL)), set()).add(i)

    def near(g, x, y):
        cx, cy = int(x // CELL), int(y // CELL)
        return {i for a in (-1, 0, 1) for b in (-1, 0, 1) for i in g.get((cx + a, cy + b), ())}

    cars = []
    for e in WAYS.values():
        t = e.get("tags", {})
        hw = t.get("highway")
        if (hw not in ("residential", "unclassified") or t.get("oneway") not in ("yes", "1", "true", "-1")
                or WAY_LVL.get(e["id"]) != "U" or e["id"] in ZANJA_WAYS or e["id"] not in WAY_Z
                or t.get("bridge", "no") != "no" or "tunnel" in t or t.get("parking:both") == "no"
                or any(abs(z) > 0.01 for z in WAY_Z[e["id"]])):
            continue
        pts, half = wpts(e), ROAD_W[hw] / 2
        side = rnd(e["id"], "lado")  # un costado (cual) o los dos
        sides = (1, -1) if side < 0.45 else (1,) if side < 0.75 else (-1,)
        k = 0
        for (ax, ay), (bx, by) in zip(pts, pts[1:]):
            L = math.hypot(bx - ax, by - ay)
            if L < 1:
                continue
            ux, uy = (bx - ax) / L, (by - ay) / L
            s0 = 3.0
            while s0 + 2.5 < L:
                k += 1
                mx, my = ax + ux * (s0 + 1.2), ay + uy * (s0 + 1.2)
                s0 += 5.6
                if any(i_ != e["id"] and _seg_dist(mx, my, op) < oh + 7
                       for i_, op, oh in (others[i] for i in near(grid, mx, my))):
                    continue  # la esquina (o una entrada de servicio)
                if any(_seg_dist(mx, my, cross[i]) < 5 for i in near(cgrid, mx, my)):
                    continue
                for sg in sides:
                    if rnd(e["id"], f"c{k}{sg}") > 0.5:
                        continue
                    off = (half - 1.15) * sg
                    px, py = mx - uy * off, my + ux * off
                    if not inb(px, py, -3) or under_bridge(px, py):  # entero adentro del mapa
                        continue
                    col = CAR_COLORS[int(rnd(e["id"], f"k{k}{sg}") * len(CAR_COLORS))]
                    cars.append((px, py, ux, uy, col))
    return cars


def _hull(ps):
    """Envolvente convexa (cadena monotona), antihoraria."""
    ps = sorted(set(ps))

    def half(seq):
        out = []
        for p in seq:
            while len(out) > 1 and ((out[-1][0] - out[-2][0]) * (p[1] - out[-2][1])
                                    - (out[-1][1] - out[-2][1]) * (p[0] - out[-2][0])) <= 0:
                out.pop()
            out.append(p)
        return out[:-1]
    return half(ps) + half(ps[::-1])


def _poly_hit(a, b):
    """Dos poligonos (abiertos) se tocan: un vertice adentro del otro o dos lados que se cruzan."""
    if any(pip(x, y, b) for x, y in a) or any(pip(x, y, a) for x, y in b):
        return True

    def o(p, q, r):
        return (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0])
    for p1, p2 in zip(a, a[1:] + a[:1]):
        for q1, q2 in zip(b, b[1:] + b[:1]):
            if o(p1, p2, q1) * o(p1, p2, q2) < 0 and o(q1, q2, p1) * o(q1, q2, p2) < 0:
                return True
    return False


def _misordered(cars):
    """Los autos que el orden por profundidad (x+y del centro) dibujaria mal contra un edificio en
    alguna de las 8 vistas: uno grande cuyo centro queda detras del auto pero que igual lo tapa, o
    uno de adelante que se le pintaria encima. Se sacan de todas las vistas, asi ninguno aparece y
    desaparece al girar."""
    k = SZ / S
    bw = []  # (planta, altura, centro) en el mundo sin girar
    for e, pts, h, cx, cy, lvl in buildings:
        if lvl == "U" and e["id"] not in BLD_Z:
            wp = [unrot(x, y) for x, y in pts]
            xs, ys = [p[0] for p in wp], [p[1] for p in wp]
            bw.append((wp, h, unrot(cx, cy), (min(xs), min(ys), max(xs), max(ys))))
    CELL = 40.0
    grid = {}
    for i, (_, _, _, (x0, y0, x1, y1)) in enumerate(bw):
        for gx in range(int(x0 // CELL), int(x1 // CELL) + 1):
            for gy in range(int(y0 // CELL), int(y1 // CELL) + 1):
                grid.setdefault((gx, gy), []).append(i)
    reach = max((b[1] for b in bw), default=0.0) * k + 4
    views = [(math.cos(math.radians(a)), math.sin(math.radians(a))) for a in HEADINGS]
    bad = set()
    for ci, (px, py, ux, uy, _) in enumerate(cars):
        car = box_pts(px, py, ux, uy, 4.2, 1.8)
        cand = set()
        for gx in range(int((px - reach) // CELL), int((px + reach) // CELL) + 1):
            for gy in range(int((py - reach) // CELL), int((py + reach) // CELL) + 1):
                cand.update(grid.get((gx, gy), ()))
        # solo los que llegan a tocar el auto en alguna vista: a menos de su barrido (h*k) en caja
        cand = [i for i in cand if max(bw[i][3][0] - px, px - bw[i][3][2], bw[i][3][1] - py, py - bw[i][3][3])
                < bw[i][1] * k + 3]
        for co, si in views:
            fx, fy = -(co + si), si - co  # la direccion (-1, -1) de esa vista, en el mundo
            key = (co * px - si * py) + (si * px + co * py)
            for i in cand:
                wp, h, (bx, by), _ = bw[i]
                bk = (co * bx - si * by) + (si * bx + co * by)
                d = h * k if bk > key else -1.4 * k  # el que deberia tapar al otro, segun el orden
                hull = _hull(car + [(x + fx * d, y + fy * d) for x, y in car])
                if not _poly_hit(hull, wp):
                    continue
                d2 = -1.4 * k if bk > key else h * k
                if not _poly_hit(_hull(car + [(x + fx * d2, y + fy * d2) for x, y in car]), wp):
                    bad.add(ci)
                    break
            if ci in bad:
                break
    return bad


_cars = _parked_cars()
_bad = _misordered(_cars)
PARKED_W = [c for i, c in enumerate(_cars) if i not in _bad]  # (x, y, ux, uy, color) en el mundo sin girar
print(f"autos estacionados: {len(PARKED_W)} (sin {len(_bad)} que quedarian mal ordenados)", file=sys.stderr)


def rgb_key(a):
    """Cada pixel RGB como un solo entero (r<<16 | g<<8 | b): comparar contra un color es una sola operacion."""
    return (a[..., 0].astype(np.int32) << 16) | (a[..., 1].astype(np.int32) << 8) | a[..., 2]


def ckey(c):
    return (c[0] << 16) | (c[1] << 8) | c[2]


def texture(gimg, base, dark):
    """Tramado estable segun la posicion, sin antialias; por franjas para no gastar memoria.
    El ruido es un entero 0..999 (ruido/1000 < 0.10 es lo mismo que ruido < 100) y las manchas
    (sin/cos) solo se calculan en los pixeles del color que las usa."""
    g = np.array(gimg)
    pal = ((GRASS, GRASS_DARK, GRASS_LIGHT, True), (base, dark, base, True),
           (BEACH, BEACH_DARK, BEACH_LIGHT, False), (SCREE, shade(SCREE, 0.88), shade(SCREE, 1.1), False),
           (HUACA_GROUND, shade(HUACA_GROUND, 0.9), shade(HUACA_GROUND, 1.07), False))
    # los colores se buscan una vez por franja y no despues de cada pintada: vale si ningun color
    # pintado es uno de los que se buscan despues (asi era el orden de antes)
    for i, (_, dk, lt, _) in enumerate(pal):
        assert all(c not in (dk, lt) for c, _, _, _ in pal[i + 1:]), "texture: un color pintado se busca despues"
    xh = np.arange(FX0, FX0 + W, dtype=np.int64) * 73856093
    for r0 in range(0, H, 256):
        r1 = min(H, r0 + 256)
        noise = (xh[None, :] ^ (np.arange(FY0 + r0, FY0 + r1, dtype=np.int64) * 19349663)[:, None]) % 1000
        sub = g[r0:r1]
        key = rgb_key(sub)
        for b, dk, lt, bl in pal:
            m = key == ckey(b)
            if not m.any():
                continue
            dark_m = m & (noise < (100 if bl else 160))
            if bl:  # manchas: solo donde todavia no toco oscuro
                ys, xs = np.nonzero(m & ~dark_m)
                xx, yy = xs.astype(np.int64) + FX0, ys.astype(np.int64) + (FY0 + r0)
                blob = (np.sin(xx * 0.09) + np.cos(yy * 0.13 + xx * 0.05)) * 0.5
                k = blob > 0.55
                dark_m[ys[k], xs[k]] = True
            sub[dark_m] = dk
            if lt != b:
                sub[m & (noise > (940 if bl else 880))] = lt
    return Image.fromarray(g)


def paint_sea(gimg):
    """El mar: color por distancia a la orilla (campo SEA_D en metros del mundo), espuma en la
    orilla, olas paralelas a la costa y algunos brillos. Todo anclado al mundo: gira con el mapa."""
    m = Image.new("L", (W, H), 0)
    if len(SEA) >= 3:  # una zona sin costa no tiene mar
        ImageDraw.Draw(m).polygon([P(*rot(x, y)) for x, y in SEA], fill=255)
    ys, xs = np.nonzero(np.array(m))
    if not len(xs):
        return gimg
    a = (xs - OX).astype(np.float32) / S                             # x - y
    b = -2 * ((ys - OY).astype(np.float32) + ZOFF * SZ) / S         # x + y
    xr, yr = (a + b) / 2, (b - a) / 2
    xw, yw = CO * xr + SI * yr, -SI * xr + CO * yr
    gi = np.clip((xw - GX0).astype(np.int64), 0, SEA_D.shape[1] - 1)
    gj = np.clip((GY1 - yw).astype(np.int64), 0, SEA_D.shape[0] - 1)
    dd = SEA_D[gj, gi]
    t = np.clip(dd / 260.0, 0, 1)[:, None]
    col = np.array(SEA_SHALLOW, np.float32) * (1 - t) + np.array(SEA_DEEP, np.float32) * t
    wave = (dd + 5 * np.sin(xw * 0.011 + yw * 0.017) + 3 * np.sin(xw * 0.031 - yw * 0.023)) % 26
    col[(wave < np.where(dd < 60, 2.2, 1.2)) & (dd < 220)] *= 1.14
    ix, iy = np.round(xw * 1.3).astype(np.int64), np.round(yw * 1.3).astype(np.int64)
    hsh = ((ix * 73856093) ^ (iy * 19349663)) % 1000 / 1000.0
    col[(hsh > 0.996) & (dd > 8)] = SEA_SPARK
    col[(dd < 5) & (hsh > 0.5)] = SEA_FOAM2
    col[dd < 2.2] = SEA_FOAM
    g = np.array(gimg)
    g[ys, xs] = np.clip(col, 0, 255).astype(np.uint8)
    return Image.fromarray(g)


def paint_ground(lvl):
    """Pinta el suelo de un nivel ('U' meseta, 'L' Costa Verde) con sus calles, texturas y sombras."""
    global gd, sd, sd_img, ZOFF
    ZOFF = 0.0 if lvl == "U" else LOW_Z
    base, dark = (GROUND, GROUND_DARK) if lvl == "U" else (LOW_GROUND, shade(LOW_GROUND, 0.92))
    gimg = Image.new("RGB", (W, H), base)
    gd = ImageDraw.Draw(gimg)
    mine = [a for a in areas if a[4] == lvl]
    for _, pts, color, _, _ in sorted(mine, key=lambda a: a[0]):
        if color != PIER:
            poly_ground(pts, color)
    if lvl == "U" and EST and ESTADIO_PITCH in WAYS:
        gimg = estadio_floor(gimg)
        gd = ImageDraw.Draw(gimg)
    if lvl == "L":
        gimg = paint_sea(gimg)
        gd = ImageDraw.Draw(gimg)
        for _, pts, color, _, _ in mine:
            if color == PIER:
                poly_ground(pts, PIER)
        for pts in pier_lines:
            thick_line(pts, 3.0, PIER)
    # las bajadas ('R') tambien se pintan planas en la meseta: la mascara de la meseta recorta lo que baja
    # (menos las pistas del fondo de la zanja: donde se meten bajo una calzada lateral no deben asomar arriba)
    rds = sorted([r for r in roads if r[3] == lvl or (lvl == "U" and r[3] == "R" and r[4] not in ZANJA_WAYS)],
                 key=lambda r: r[0])
    # primero sendas, luego calles de menor a mayor; los bordes (cuneta) antes que el asfalto
    for w, pts, hw, _, _ in rds:
        if hw in PATH_W:
            thick_line(pts, PATH_W[hw], CYCLE if hw == "cycleway" else FOOT)
    for w, pts, hw, _, _ in rds:
        if hw in ROAD_W:
            thick_line(pts, w + 1.6, GROUND_DARK if lvl == "U" else dark)
    for w, pts, hw, _, _ in rds:
        if hw in ROAD_W:
            thick_line(pts, w, ASPHALT if w >= 6 else ASPHALT_LIGHT)
    # carril exclusivo de buses: tenido y con linea continua; la discontinua va entre los carriles de autos
    for w, pts, hw, _, wid in rds:
        if hw in ROAD_W and wid in BUS_LANE_IDS:
            thick_line(shift_line(pts, (w - BUS_LANE_W) / 2), BUS_LANE_W, BUS_LANE)
    for w, pts, hw, _, wid in rds:
        if hw in ROAD_W and wid in BUS_LANE_IDS:
            gd.line([P(*q) for q in shift_line(pts, w / 2 - BUS_LANE_W)], fill=MARK, width=1)
            if w >= 9:
                dashed(shift_line(pts, -BUS_LANE_W / 2), MARK)
        elif hw in ROAD_W and w >= 9:
            dashed(pts, MARK)
    # cruces peatonales en cebra: rayas cada 1.6 m, pintadas solo donde hay pista
    zebra = Image.new("L", (W, H), 0)
    zd = ImageDraw.Draw(zebra)
    for e in ELEMENTS:
        if e["type"] != "way" or e.get("tags", {}).get("footway") != "crossing" or WAY_LVL.get(e["id"]) != lvl:
            continue
        pts = geom(e)
        for (x1, y1), (x2, y2) in zip(pts, pts[1:]):
            L = math.hypot(x2 - x1, y2 - y1)
            if L == 0:
                continue
            ux, uy = (x2 - x1) / L, (y2 - y1) / L
            k = 0.5
            while k < L:
                mx, my = x1 + ux * k, y1 + uy * k
                thick_line([(mx - uy * 1.6, my + ux * 1.6), (mx + uy * 1.6, my - ux * 1.6)], 0.8, 255, d=zd, caps=False)
                k += 1.6
    ga = np.array(gimg)
    gk = rgb_key(ga)
    on_road = (gk == ckey(ASPHALT)) | (gk == ckey(ASPHALT_LIGHT)) | (gk == ckey(MARK)) | (gk == ckey(BUS_LANE))
    del gk
    ga[(np.array(zebra) > 0) & on_road] = MARK
    del zebra, on_road
    gimg = texture(Image.fromarray(ga), base, dark)
    del ga
    shadow = Image.new("L", (W, H), 0)
    sd = ImageDraw.Draw(shadow)
    sd_img = shadow
    for e, pts, h, cx, cy, bl in buildings:
        if bl != lvl or e["id"] in BLD_Z:
            continue
        if h:  # la Huaca no tiene cuerpo base (h 0): con h 0 se pintaria todo el sitio de sombra
            cast_building(e, pts, h)
        for q in parts_of(e, pts):
            cast_part(q)
        if e["id"] == CHURCH_ID:
            tx, ty, ddx, ddy, _, _ = church_tower(pts)
            tp = box_pts(tx, ty, ddx, ddy, 6, 6)
            cast(tp + tp[:1], CHURCH_TOWER_H - 4)
    for x, y, tid, tl in trees:
        if tl != lvl:
            continue
        r, h, k = tree_dims(tid)
        r *= 0.7 if k in ("palma", "pino") else 1.0
        sx, sy = x + SUN[0] * h * 0.9, y + SUN[1] * h * 0.9
        sd.polygon([P(sx + r * math.cos(a), sy + r * math.sin(a)) for a in np.linspace(0, 2 * math.pi, 10, endpoint=False)], fill=255)
    g = np.array(gimg)
    m = np.array(shadow) > 0
    g[m] = (g[m].astype(np.float32) * SHADOW_K).astype(np.uint8)
    ZOFF = 0.0
    return Image.fromarray(g)


def is_sea(x, y):
    """Punto del mundo (sin girar) en el mar."""
    i, j = int(x - GX0), int(GY1 - y)
    return 0 <= j < SEA_M.shape[0] and 0 <= i < SEA_M.shape[1] and bool(SEA_M[j, i])


def slab_sides():
    """El canto de la maqueta en los lados que miran a la camara: sigue el relieve (meseta, acantilado,
    playa) hasta BASE_Z, con estratos de tierra y el corte del mar."""
    d = ImageDraw.Draw(img)
    for (x1w, y1w), (x2w, y2w) in zip(GEO_W, GEO_W[1:] + GEO_W[:1]):
        (x1, y1), (x2, y2) = rot(x1w, y1w), rot(x2w, y2w)
        if (y2 - y1) + -(x2 - x1) >= -1e-9:  # el canto solo se ve en los lados que miran a la camara
            continue
        col = SLAB_L if (y2 - y1) < -(x2 - x1) else SLAB_R
        n = max(2, int(math.hypot(x2w - x1w, y2w - y1w) / 4))
        samp = [(x1w + (x2w - x1w) * i / n, y1w + (y2w - y1w) * i / n) for i in range(n + 1)]
        zs = [terrain_z(x, y) for x, y in samp]
        sp = [rot(x, y) for x, y in samp]
        d.polygon([P(x, y, z) for (x, y), z in zip(sp, zs)] + [P(*sp[-1], BASE_Z), P(*sp[0], BASE_Z)], fill=col)
        for j, zl in enumerate(np.arange(BASE_Z + 2.4, 0, 3.2)):
            c = shade(col, 0.86 if j % 2 else 0.93)
            for i in range(n):
                if zs[i] > zl + 0.4 and zs[i + 1] > zl + 0.4:
                    d.line([P(*sp[i], zl), P(*sp[i + 1], zl)], fill=c)
        for i in range(n):
            if is_sea(*samp[i]) and is_sea(*samp[i + 1]):
                d.polygon([P(*sp[i], LOW_Z), P(*sp[i + 1], LOW_Z), P(*sp[i + 1], LOW_Z - 7), P(*sp[i], LOW_Z - 7)], fill=SEA_CUT)
                d.line([P(*sp[i], LOW_Z), P(*sp[i + 1], LOW_Z)], fill=SEA_FOAM2)


slab_sides()
ground_L = paint_ground("L")
ground_U = paint_ground("U")
mask_L = Image.new("L", (W, H), 0)
if len(LOWPOLY) >= 3:  # una zona sin costa no tiene parte baja
    ImageDraw.Draw(mask_L).polygon([P(*rot(x, y), LOW_Z) for x, y in LOWPOLY], fill=255)
mask_U = Image.new("L", (W, H), 0)
_md = ImageDraw.Draw(mask_U)
_md.polygon([P(*rot(x, y)) for x, y in PLAT], fill=255)
for _q in qcell_px(0.0).reshape(-1, 8).tolist():  # la quebrada queda abierta: por ahi se ve el fondo
    _md.polygon(_q, fill=0)


def bridge_quads(b):
    """Los tramos del tablero como cuadrilateros del mundo: (izq a, izq b, der b, der a)."""
    hw = bridge_half(b)
    out = []
    for (xa, ya), (xb, yb) in zip(b["pts"], b["pts"][1:]):
        L = math.hypot(xb - xa, yb - ya)
        if L < 0.05:
            continue
        px, py = -(yb - ya) / L * hw, (xb - xa) / L * hw
        out.append(((xa + px, ya + py), (xb + px, yb + py), (xb - px, yb - py), (xa - px, ya - py)))
    return out


for _b in BRIDGES:  # ...menos donde pasa un puente: ahi sigue el suelo de arriba, que es su tablero
    for _q in bridge_quads(_b):
        _md.polygon([P(*rot(x, y)) for x, y in _q], fill=255)
    _r = bridge_half(_b) * S
    for x, y in _b["pts"][1:-1]:
        _cx, _cy = P(*rot(x, y))
        _md.ellipse([_cx - _r, _cy - _r / 2, _cx + _r, _cy + _r / 2], fill=255)
img.paste(ground_L, (0, 0), mask_L)
del ground_L, mask_L


# ---- edificios y arboles, de atras hacia adelante ---------------------------------------
d = ImageDraw.Draw(img)


def draw_palm(x, y, tid, r, h):
    base, top = P(x, y), P(x, y, h)
    lean = (rnd(tid, "l") - 0.5) * 3
    mid = ((base[0] + top[0]) / 2 + lean * 0.4, (base[1] + top[1]) / 2)
    cx, cy = top[0] + lean, top[1]
    d.line([base, mid, (cx, cy)], fill=(140, 118, 90), width=1)
    rx, ry = r * S, r * S * 0.85
    n, a0 = 7, rnd(tid, "a") * math.pi
    fr = sorted(((a0 + i * 2 * math.pi / n) for i in range(n)), key=lambda a: math.sin(a))  # las de atras primero
    for a in fr:
        ca, sa = math.cos(a), math.sin(a)
        col = shade(PALM, 0.75 if sa < 0 else 1.3 if ca < 0 else 1.05)
        m = (cx + ca * rx * 0.55, cy + sa * ry * 0.3 - 1)
        e = (cx + ca * rx, cy + sa * ry * 0.5 + abs(ca) * ry * 0.45)  # la punta cae
        # cada penca con su sombra debajo: de 1 px sola se perdia contra el pasto
        d.line([(cx, cy + 1), (m[0], m[1] + 1), (e[0], e[1] + 1)], fill=shade(PALM, 0.55), width=1)
        d.line([(cx, cy), m, e], fill=col, width=1)
    d.rectangle([cx - 1, cy - 1, cx, cy], fill=shade(PALM, 0.6))


def draw_tree(x, y, tid):
    r, h, k = tree_dims(tid)
    if k == "palma":
        return draw_palm(x, y, tid, r, h)
    base = P(x, y)
    top = P(x, y, h)
    d.line([base, (top[0], top[1] + 2)], fill=(92, 64, 44), width=1)
    rx, ry = r * S, r * S * 0.85
    cx, cy = top
    if k == "pino":  # mas angosto, del mismo alto de copa: entra en la elipse que usa el visor
        rx = r * S * 0.62
        green = [(52, 96, 66), (60, 104, 70)][int(rnd(tid, "c") * 2)]
    elif k == "ficus":
        green = [(58, 104, 56), (64, 110, 62)][int(rnd(tid, "c") * 2)]
    else:
        green = [GRASS_DARK, (74, 120, 60), (96, 150, 70), (66, 112, 70)][int(rnd(tid, "c") * 4)]
    # copa en tres tonos: base oscura, cuerpo y un par de matas iluminadas arriba a la izquierda
    d.ellipse([cx - rx, cy - ry, cx + rx, cy + ry], fill=shade(green, 0.78), outline=shade(green, 0.6))
    d.ellipse([cx - rx * 0.9, cy - ry * 1.0, cx + rx * 0.8, cy + ry * 0.55], fill=green)
    d.ellipse([cx - rx * 0.7, cy - ry * 0.9, cx - rx * 0.05, cy - ry * 0.2], fill=shade(green, 1.22))
    if r > 3:
        d.ellipse([cx + rx * 0.05, cy - ry * 0.75, cx + rx * 0.5, cy - ry * 0.3], fill=shade(green, 1.12))


def draw_church(e, pts):
    """Iglesia Virgen Milagrosa: nave crema con techo de teja y su campanario frente al parque."""
    nave_h = CHURCH_NAVE_H
    cream, tile, white = (236, 222, 180), (178, 98, 70), (246, 240, 222)
    cx, cy = centroid(pts)
    tx, ty, dx, dy, vx, vy = church_tower(pts)

    def tower():
        # la torre esta dentro de la planta de la nave: basta dibujarla desde el techo hacia arriba
        draw_prism(box_pts(tx, ty, dx, dy, 6, 6), nave_h, 30, white, top=shade(white, 0.9), outline=True)
        for x1, y1, x2, y2, nx, ny, WL in visible_walls(box_pts(tx, ty, dx, dy, 6, 6)):
            d.line([P(x1, y1, nave_h), P(x2, y2, nave_h)], fill=shade(white, 0.6), width=1)
            for zz in (17, 22.5):  # ventanitas y la cornisa de cada cuerpo
                mx, my = (x1 + x2) / 2, (y1 + y2) / 2
                d.line([P(mx, my, zz), P(mx, my, zz + 1.8)], fill=WIN_DAY, width=1)
            d.line([P(x1, y1, 26), P(x2, y2, 26)], fill=shade(white, 0.8), width=1)
        draw_prism(box_pts(tx, ty, dx, dy, 4.6, 4.6), 30, 35, white, outline=True)  # campanario
        for x1, y1, x2, y2, nx, ny, WL in visible_walls(box_pts(tx, ty, dx, dy, 4.6, 4.6)):
            mx, my = (x1 + x2) / 2, (y1 + y2) / 2
            d.polygon([P(mx - (x2 - x1) * 0.18, my - (y2 - y1) * 0.18, 31), P(mx + (x2 - x1) * 0.18, my + (y2 - y1) * 0.18, 31),
                       P(mx + (x2 - x1) * 0.18, my + (y2 - y1) * 0.18, 34), P(mx - (x2 - x1) * 0.18, my - (y2 - y1) * 0.18, 34)],
                      fill=(54, 46, 44))  # vano de las campanas
        # chapitel de cuatro caras y la cruz
        base = box_pts(tx, ty, dx, dy, 4.8, 4.8)
        apex = P(tx, ty, CHURCH_TOWER_H)
        faces = sorted(zip(base, base[1:] + base[:1]), key=lambda s: -(s[0][0] + s[1][0] + s[0][1] + s[1][1]))
        for (x1, y1), (x2, y2) in faces:
            nx, ny = y2 - y1, -(x2 - x1)
            k = 0.72 + 0.23 * face(nx, ny)
            d.polygon([P(x1, y1, 35), P(x2, y2, 35), apex], fill=shade(tile, k))
        d.line([apex, (apex[0], apex[1] - 5)], fill=(60, 56, 52), width=1)
        d.line([(apex[0] - 1, apex[1] - 4), (apex[0] + 1, apex[1] - 4)], fill=(60, 56, 52), width=1)

    draw_building(e, pts, nave_h, facade=cream, roof=tile, plain=True)
    # ventanales altos de la nave
    for x1, y1, x2, y2, nx, ny, WL in visible_walls(pts):
        for i in range(int(WL / 5)):
            t = (i + 0.5) / int(WL / 5)
            wx, wy = x1 + (x2 - x1) * t, y1 + (y2 - y1) * t
            d.line([P(wx, wy, 4), P(wx, wy, 10)], fill=shade(WIN_DAY, 0.75 + 0.15 * face(nx, ny)), width=1)
    tower()


def visible_walls(pts):
    """Paredes de un poligono antihorario que miran a la camara, de atras hacia adelante."""
    walls = []
    for (x1, y1), (x2, y2) in zip(pts, pts[1:] + pts[:1]):
        dx, dy = x2 - x1, y2 - y1
        L = math.hypot(dx, dy)
        if L < 0.3:
            continue
        nx, ny = dy / L, -dx / L
        if nx + ny >= 0:
            continue
        walls.append(((x1 + x2) + (y1 + y2), x1, y1, x2, y2, nx, ny, L))
    walls.sort(key=lambda w: -w[0])
    return [w[1:] for w in walls]


def flip_set(pts):
    """Las esquinas donde una pared mira a la camara y la vecina no: ahi baja la arista de la silueta."""
    ring = []
    for p in pts:
        if not ring or math.hypot(p[0] - ring[-1][0], p[1] - ring[-1][1]) >= 0.3:
            ring.append(p)
    while len(ring) > 2 and math.hypot(ring[0][0] - ring[-1][0], ring[0][1] - ring[-1][1]) < 0.3:
        ring.pop()
    n = len(ring)
    if n < 3:
        return set()
    vis = [(ring[(i + 1) % n][1] - ring[i][1]) - (ring[(i + 1) % n][0] - ring[i][0]) < 0 for i in range(n)]
    return {ring[i] for i in range(n) if vis[i] != vis[i - 1]}


def back_edges(pts, z, color):
    """El borde de atras de una azotea (las aristas que no miran a la camara): parte de la silueta."""
    for (ax, ay), (bx, by) in zip(pts, pts[1:] + pts[:1]):
        if (by - ay) - (bx - ax) >= 0 and math.hypot(bx - ax, by - ay) >= 0.3:
            d.line([P(ax, ay, z), P(bx, by, z)], fill=color, width=1)


def draw_prism(pts, z0, z1, color, top=None, edge=True, outline=False):
    """Un prisma (planta antihoraria, sin repetir el primer punto) de z0 a z1.
    outline: contorno oscuro de la silueta, como en los edificios."""
    flips, ol = (flip_set(pts), deep(color)) if outline else (set(), None)
    for x1, y1, x2, y2, nx, ny, L in visible_walls(pts):
        col = shade(color, 0.74 + 0.18 * face(nx, ny))
        d.polygon([P(x1, y1, z0), P(x2, y2, z0), P(x2, y2, z1), P(x1, y1, z1)], fill=col)
        for vx, vy in ((x1, y1), (x2, y2)):
            if (vx, vy) in flips:
                d.line([P(vx, vy, z0), P(vx, vy, z1)], fill=ol, width=1)
    d.polygon([P(x, y, z1) for x, y in pts], fill=top or color, outline=shade(color, 0.66) if edge else None)
    if outline:
        back_edges(pts, z1, ol)


def draw_parked(x, y, ux, uy, color):
    """Un auto estacionado: carroceria baja y la cabina con vidrios, en el mundo ya girado."""
    draw_prism(box_pts(x, y, ux, uy, 4.2, 1.8), 0, 0.75, color, outline=True)
    draw_prism(box_pts(x - ux * 0.25, y - uy * 0.25, ux, uy, 2.2, 1.6), 0.75, 1.4, (64, 76, 92), top=color)


def draw_box(x, y, s, z, h, color):
    """Una caja cuadrada pequena (tanque de agua, caseta) sobre una azotea, alineada con el mundo."""
    draw_prism(box_pts(x, y, CO, SI, s, s), z, z + h, color)


def draw_building(e, pts, h, z0=0.0, facade=None, roof=None, plain=False, inner=False):
    """inner: pts es un patio (anillo horario) y solo se pintan sus paredes, sin tiendas ni azotea."""
    key = e["id"]
    t = e["tags"]
    kind = t.get("building")
    tall = h > 30
    glass = False
    if facade is None:  # lo que diga OSM manda; si no dice nada, sale de la paleta por sorteo
        mat = t.get("building:material")
        facade = osm_colour(t.get("building:colour"))
        glass = mat == "glass" or (mat is None and facade is None and tall and rnd(key, "g") < 0.35)
        if facade is None:
            facade = GLASS if glass else FACADES[int(rnd(key, "f") * len(FACADES))]
    if roof is None:
        roof = osm_colour(t.get("roof:colour")) or (ROOFS[int(rnd(key, "r") * len(ROOFS))] if h - z0 < 12 else shade(facade, 0.86))
    dark = sum(facade) < 300  # fachada oscura: las ventanas van claras para que se vean
    floor_h = 3.0
    # primer piso con tiendas: lo comercial siempre, lo demas a veces (Larco, Diagonal...)
    shops = not plain and not inner and h >= 6 and not z0 and not glass and (
        kind in ("commercial", "retail") or (kind == "yes" and rnd(key, "s") < 0.45))
    awning = AWNINGS[int(rnd(key, "a") * len(AWNINGS))]
    ledges = not plain and not glass and h - z0 >= 12 and rnd(key, "l") < 0.6
    # contorno oscuro de la silueta en un tono hondo de la fachada (en los patios no: quedan adentro)
    flips, ol = (set(), None) if inner else (flip_set(pts), deep(facade))
    for x1, y1, x2, y2, nx, ny, L in visible_walls(pts):
        # luz del noroeste: las caras al oeste mas claras, las al sur en sombra
        sun = face(nx, ny)
        k = 0.78 + 0.22 * sun
        col = shade(facade, k)
        quad = [P(x1, y1, z0), P(x2, y2, z0), P(x2, y2, h), P(x1, y1, h)]
        d.polygon(quad, fill=col)
        floors = int((h - z0 - 1) / floor_h)
        first = 0
        if shops and L > 3:
            first = 1
            d.polygon([P(x1, y1, z0), P(x2, y2, z0), P(x2, y2, z0 + 2.6), P(x1, y1, z0 + 2.6)], fill=shade(SHOPFRONT, k))
            d.line([P(x1, y1, z0 + 2.9), P(x2, y2, z0 + 2.9)], fill=shade(awning, k), width=2)
        elif not z0:  # zocalo: la base un poco mas oscura asienta el edificio en el suelo
            d.polygon([P(x1, y1, z0), P(x2, y2, z0), P(x2, y2, z0 + 0.8), P(x1, y1, z0 + 0.8)], fill=shade(col, 0.86))
        if plain:
            floors = 0
        # ventanas: una fila por piso, una cada ~3 m
        win = shade((150, 168, 184) if dark else (70, 100, 124) if glass else WIN_DAY, 0.85 + 0.15 * sun)
        lit = shade(win, 1.6)
        n = int(L / 3.2)
        if ledges:  # losas/balcones corridos: las rayas horizontales tipicas de los edificios miraflorinos
            for f_ in range(max(first, 1), floors + 1):
                d.line([P(x1, y1, z0 + f_ * floor_h), P(x2, y2, z0 + f_ * floor_h)], fill=shade(col, 1.1), width=1)
        if n >= 1 and floors >= 1 and h - z0 > 4:
            for f_ in range(first, floors):
                z = z0 + f_ * floor_h + 1.4
                for i in range(n):
                    t = (i + 0.5) / n
                    wx, wy = x1 + (x2 - x1) * t, y1 + (y2 - y1) * t
                    p0 = P(wx, wy, z)
                    p1 = P(wx, wy, z + 1.2)
                    c = lit if rnd(f"{key}{f_}{i}", "w") < 0.08 else win
                    d.line([p0, p1], fill=c, width=1)
                    p0b = P(wx + (x2 - x1) / L * 0.7, wy + (y2 - y1) / L * 0.7, z)
                    p1b = P(wx + (x2 - x1) / L * 0.7, wy + (y2 - y1) / L * 0.7, z + 1.2)
                    d.line([p0b, p1b], fill=c, width=1)
        if glass:  # bandas de losa en las torres de vidrio
            for f_ in range(1, floors + 1, 1):
                d.line([P(x1, y1, z0 + f_ * floor_h), P(x2, y2, z0 + f_ * floor_h)], fill=shade(col, 1.12), width=1)
        d.line([quad[0], quad[3]], fill=shade(col, 0.72), width=1)  # arista
        d.line([quad[3], quad[2]], fill=shade(col, 1.14), width=1)  # canto superior que agarra la luz
        if z0 == 0:
            d.line([quad[0], quad[1]], fill=ol or shade(col, 0.55), width=1)  # contacto con el suelo
        for vx, vy in ((x1, y1), (x2, y2)):
            if (vx, vy) in flips:  # aqui, y no al final: las paredes de mas adelante la tapan si toca
                d.line([P(vx, vy, z0), P(vx, vy, h)], fill=ol, width=1)
    if inner:
        return shade(roof, 1.12)
    # azotea con parapeto: relleno un poco mas oscuro y borde claro
    d.polygon([P(x, y, h) for x, y in pts], fill=shade(roof, 0.92), outline=shade(roof, 1.12))
    back_edges(pts, h, ol)
    if plain or holes_of(e):  # con patio, el centro de la azotea suele caer en el hueco: sin caseta ni tanques
        return
    # casas a medio construir con los fierros esperando el siguiente piso: muy limeño
    if h < 14 and not z0 and kind == "yes" and rnd(key, "fi") < 0.22:
        for x, y in pts[:-1][:6]:
            d.line([P(x, y, h), P(x, y, h + 1.6)], fill=(96, 84, 76), width=1)
    # parapeto y tanques de agua: el skyline de azoteas limeñas
    area = abs(signed_area(pts))
    cx, cy = centroid(pts)
    items = []  # (x, y, que, sal): se dibujan de atras hacia adelante
    if h - z0 >= 9 and area > 60:
        for j in range(1 + int(rnd(key, "n") * 2)):
            ox, oy = rot((rnd(key, f"x{j}") - 0.5) * 6, (rnd(key, f"y{j}") - 0.5) * 6)
            items.append((cx + ox, cy + oy, "stair" if j == 0 else "tank", j))
        # aire acondicionado: mas en lo comercial y en lo alto
        busy = kind in ("commercial", "retail", "office", "hotel") or tall
        spread = min(math.sqrt(area) * 0.8, 18)
        for j in range(int(rnd(key, "ac") * (5 if busy else 3))):
            p = roof_spot(pts, cx, cy, key, f"ac{j}", spread)
            if p:
                items.append((*p, "ac", j))
        if h - z0 >= 15 and rnd(key, "ant") < 0.4:
            p = roof_spot(pts, cx, cy, key, "ant", spread)
            if p:
                items.append((*p, "ant", 0))
    elif h - z0 >= 3 and area > 30 and not shops:
        # casas: tanque negro casi siempre, y a veces terraza con toldo o tendedero
        spread = min(math.sqrt(area) * 0.7, 10)
        if rnd(key, "tk") < 0.55:
            p = roof_spot(pts, cx, cy, key, "tk", spread, 1.0)
            if p:
                items.append((*p, "tank", 9))
        home = kind in ("yes", "house", "residential", "apartments", "detached", "terrace") and "amenity" not in e["tags"]
        # toldo y tendedero solo en viviendas, no en iglesias, colegios ni galpones
        if home and area > 55 and rnd(key, "tl") < 0.2:
            p = roof_spot(pts, cx, cy, key, "tl", spread, 1.9)
            if p:
                items.append((*p, "toldo", 0))
        elif home and area > 45 and rnd(key, "ro") < 0.25:
            p = roof_spot(pts, cx, cy, key, "ro", spread, 2.1)
            if p:
                items.append((*p, "ropa", 0))
    for x, y, what, j in sorted(items, key=lambda it: -(it[0] + it[1])):
        roof_item(x, y, h, what, f"{key}{what}{j}")


def roof_spot(pts, cx, cy, key, salt, spread, m=0.9):
    """Un lugar estable (el mismo en todas las vistas) sobre la azotea, a m metros del borde."""
    for k in range(6):
        ox, oy = rot((rnd(key, f"{salt}x{k}") - 0.5) * spread, (rnd(key, f"{salt}y{k}") - 0.5) * spread)
        x, y = cx + ox, cy + oy
        if all(pip(x + a, y + b, pts) for a, b in ((m, 0), (-m, 0), (0, m), (0, -m))):
            return x, y
    return None


def roof_item(x, y, h, what, k):
    if what == "stair":
        draw_box(x, y, 3, h, 3.2, (226, 222, 214))  # caseta de escalera
    elif what == "tank":
        draw_box(x, y, 1.6 if k.endswith("9") else 1.8, h, 1.6, (60, 64, 70))  # tanque negro
    elif what == "ac":
        draw_box(x, y, 1.3, h, 0.9, (212, 214, 212))  # aire acondicionado
        d.point(P(x, y, h + 0.9), fill=(120, 124, 128))
    elif what == "ant":
        a, b = P(x, y, h), P(x, y, h + 4 + rnd(k, "h") * 3)
        d.line([a, b], fill=(84, 86, 94), width=1)
        d.line([(b[0] - 1, b[1] + 2), (b[0] + 1, b[1] + 2)], fill=(84, 86, 94), width=1)
    elif what == "toldo":
        col = AWNINGS[int(rnd(k, "c") * len(AWNINGS))]
        top = box_pts(x, y, CO, SI, 3.4, 2.6)
        for px, py in sorted(top, key=lambda p: p[0] + p[1])[:2]:  # los dos parantes de adelante
            d.line([P(px, py, h), P(px, py, h + 2.2)], fill=(92, 86, 82), width=1)
        d.polygon([P(px, py, h + 2.2) for px, py in top], fill=col, outline=deep(col))
        d.line([P(*top[0], h + 2.2), P(*top[2], h + 2.2)], fill=shade(col, 1.25), width=1)
    elif what == "ropa":
        ax, ay = x - CO * 1.8, y - SI * 1.8
        bx, by = x + CO * 1.8, y + SI * 1.8
        for px, py in ((ax, ay), (bx, by)):
            d.line([P(px, py, h), P(px, py, h + 1.7)], fill=(110, 104, 98), width=1)
        d.line([P(ax, ay, h + 1.6), P(bx, by, h + 1.6)], fill=(214, 212, 206), width=1)
        for i, t in enumerate((0.22, 0.5, 0.78)):
            if rnd(k, f"p{i}") < 0.85:
                mx, my = ax + (bx - ax) * t, ay + (by - ay) * t
                d.line([P(mx, my, h + 1.5), P(mx, my, h + 0.9)], fill=CLOTHES[int(rnd(k, f"c{i}") * len(CLOTHES))], width=1)


def quad(x1, y1, x2, y2, za, zb, color):
    d.polygon([P(x1, y1, za), P(x2, y2, za), P(x2, y2, zb), P(x1, y1, zb)], fill=color)


def along(x1, y1, x2, y2, L, step):
    """Puntos repartidos cada ~step metros sobre una pared (sin las puntas)."""
    n = int(L / step)
    return [(x1 + (x2 - x1) * (i + 0.5) / n, y1 + (y2 - y1) * (i + 0.5) / n) for i in range(n)]


def draw_spire(pts, z0, z1, color):
    """Techo en punta sobre una planta (cono o chapitel): todas las caras de atras hacia adelante."""
    cx, cy = centroid(pts + pts[:1])
    apex = P(cx, cy, z1)
    faces = sorted(zip(pts, pts[1:] + pts[:1]), key=lambda s: -(s[0][0] + s[1][0] + s[0][1] + s[1][1]))
    for (x1, y1), (x2, y2) in faces:
        nx, ny = y2 - y1, -(x2 - x1)
        d.polygon([P(x1, y1, z0), P(x2, y2, z0), apex], fill=shade(color, 0.7 + 0.32 * face(nx, ny)))
    base = [P(x, y, z0) for x, y in pts]  # los dos costados de la punta, parte de la silueta
    for q in (min(base), max(base)):
        d.line([q, apex], fill=deep(color), width=1)
    d.line([apex, (apex[0], apex[1] - 3)], fill=(60, 60, 64), width=1)  # remate


def draw_marriott(e, pts, h):
    """JW Marriott: podio de vidrio claro con fajas blancas y la torre de vidrio verde azulado en
    medialuna, con una faja clara cada tres pisos (Arquitectonica, ~25 pisos, 92 m)."""
    pod, white, teal, top = (150, 178, 192), (236, 240, 240), (115, 168, 176), (196, 202, 204)
    zp = MARRIOTT_PODIUM
    walls = visible_walls(pts[:-1])
    door = max(walls, key=lambda w: w[6]) if walls else None  # la entrada, en la pared mas larga
    flips, ol = flip_set(pts[:-1]), deep(pod)
    for w in walls:
        x1, y1, x2, y2, nx, ny, L = w
        sun = face(nx, ny)
        k = 0.78 + 0.22 * sun
        quad(x1, y1, x2, y2, 0, zp, shade(pod, k))
        for wx, wy in along(x1, y1, x2, y2, L, 2.6):  # parantes del vidrio
            d.line([P(wx, wy, 0.6), P(wx, wy, 4)], fill=shade(pod, k * 0.86), width=1)
            d.line([P(wx, wy, 5.6), P(wx, wy, 12.6)], fill=shade(pod, k * 0.86), width=1)
        for za, zb in ((4, 5.6), (12.6, zp)):  # las fajas blancas del casino
            quad(x1, y1, x2, y2, za, zb, shade(white, 0.86 + 0.14 * sun))
        if w is door and L > 10:
            ax, ay = x1 + (x2 - x1) * 0.35, y1 + (y2 - y1) * 0.35
            bx, by = x1 + (x2 - x1) * 0.65, y1 + (y2 - y1) * 0.65
            quad(ax, ay, bx, by, 0, 3.2, shade((54, 66, 78), k))
        d.line([P(x1, y1, 0), P(x1, y1, zp)], fill=shade(pod, k * 0.74), width=1)
        d.line([P(x1, y1, 0), P(x2, y2, 0)], fill=ol, width=1)
        for vx, vy in ((x1, y1), (x2, y2)):
            if (vx, vy) in flips:
                d.line([P(vx, vy, 0), P(vx, vy, zp)], fill=ol, width=1)
    d.polygon([P(x, y, zp) for x, y in pts], fill=top, outline=shade(top, 1.1))
    back_edges(pts[:-1], zp, ol)
    # las torres de enfriamiento sobre el podio, al sureste; de la torre, solo las que quedan delante
    tower = marriott_tower(pts)
    tip = clip_band(pts, MARRIOTT_U, 18, 22)
    ex, ey = centroid(tip + tip[:1])  # el extremo sureste de la torre
    cooling = []
    for s in (28, 33, 38, 43):
        b = clip_band(pts, MARRIOTT_U, s - 1, s + 1)
        if len(b) >= 3:
            cooling.append(centroid(b + b[:1]))
    cooling.sort(key=lambda c: -(c[0] + c[1]))

    def coolers(front):
        for x, y in cooling:
            if (x + y < ex + ey) == front:
                draw_prism(ngon(x, y, 1.6, 10), zp, zp + 3, (214, 216, 216), top=(96, 102, 108))
                d.ellipse([*(v - 1 for v in P(x, y, zp + 3)), *(v + 1 for v in P(x, y, zp + 3))], fill=(70, 74, 80))

    coolers(False)
    tflips, tol = flip_set(tower), deep(teal)
    for x1, y1, x2, y2, nx, ny, L in visible_walls(tower):
        sun = face(nx, ny)
        col = shade(teal, 0.72 + 0.28 * sun)
        quad(x1, y1, x2, y2, zp, MARRIOTT_ROOF, col)
        for wx, wy in along(x1, y1, x2, y2, L, 3.2):  # juntas del muro cortina
            d.line([P(wx, wy, zp), P(wx, wy, MARRIOTT_ROOF - 3)], fill=shade(col, 0.9), width=1)
        z = zp + 3.1 * 3
        while z < MARRIOTT_ROOF - 4:  # una faja gris clara cada tres pisos
            quad(x1, y1, x2, y2, z, z + 0.9, shade((214, 222, 222), 0.82 + 0.18 * sun))
            z += 3.1 * 3
        quad(x1, y1, x2, y2, MARRIOTT_ROOF - 3, MARRIOTT_ROOF, shade(white, 0.84 + 0.16 * sun))  # coronamiento
        d.line([P(x1, y1, zp), P(x1, y1, MARRIOTT_ROOF)], fill=shade(col, 0.8), width=1)
        for vx, vy in ((x1, y1), (x2, y2)):
            if (vx, vy) in tflips:
                d.line([P(vx, vy, zp), P(vx, vy, MARRIOTT_ROOF)], fill=tol, width=1)
    d.polygon([P(x, y, MARRIOTT_ROOF) for x, y in tower], fill=top, outline=shade(white, 1.0))
    back_edges(tower, MARRIOTT_ROOF, tol)
    mech = marriott_parts(pts)[1]
    draw_prism(mech["p"], mech["z0"], mech["z1"], (190, 194, 196), outline=True)
    coolers(True)


def draw_rosa(e, pts, h):
    """La Rosa Nautica: casona victoriana blanca de dos pisos sobre pilotes, con techos de mansarda
    azules, un pabellon redondo de techo conico y un torreon octogonal."""
    white, blue, pile, win = (246, 244, 238), (66, 120, 200), (74, 60, 50), (64, 80, 102)
    zb, ze, zr = 1.6, ROSA_EAVE, ROSA_ROOF
    ring = pts[:-1]
    flips, ol = flip_set(ring), deep(white)
    for x1, y1, x2, y2, nx, ny, L in visible_walls(ring):
        sun = face(nx, ny)
        k = 0.8 + 0.2 * sun
        quad(x1, y1, x2, y2, 0, zb, shade(pile, 0.8 + 0.2 * sun))  # pilotes sobre el agua
        for px, py in along(x1, y1, x2, y2, L, 1.6):
            d.line([P(px, py, 0), P(px, py, zb)], fill=shade(pile, 0.55), width=1)
        quad(x1, y1, x2, y2, zb, ze, shade(white, k))
        for wx, wy in along(x1, y1, x2, y2, L, 2.4):  # ventanales altos en los dos pisos
            for z in (2.3, 5.7):
                d.line([P(wx, wy, z), P(wx, wy, z + 2.0)], fill=shade(win, 0.85 + 0.15 * sun), width=1)
        d.line([P(x1, y1, 5.2), P(x2, y2, 5.2)], fill=shade(white, k * 0.72), width=1)  # baranda del balcon
        d.line([P(x1, y1, zb), P(x2, y2, zb)], fill=shade(white, k * 0.6), width=1)
        d.line([P(x1, y1, zb), P(x1, y1, ze)], fill=shade(white, k * 0.8), width=1)
        d.line([P(x1, y1, 0), P(x2, y2, 0)], fill=deep(pile), width=1)  # donde los pilotes tocan el agua
        for vx, vy in ((x1, y1), (x2, y2)):
            if (vx, vy) in flips:
                d.line([P(vx, vy, 0), P(vx, vy, ze)], fill=ol, width=1)
    back_edges(ring, ze, deep(blue))  # el alero de atras: lo que no tape la mansarda queda como silueta
    # mansarda: del alero sube hacia adentro hasta el techo plano; todas las caras de atras hacia adelante
    cx, cy = centroid(pts)
    inner = [(cx + (x - cx) * 0.6, cy + (y - cy) * 0.6) for x, y in ring]
    sides = sorted(range(len(ring)), key=lambda i: -(ring[i][0] + ring[i - 1][0] + ring[i][1] + ring[i - 1][1]))
    for i in sides:
        (x1, y1), (x2, y2) = ring[i - 1], ring[i]
        nx, ny = y2 - y1, -(x2 - x1)
        if math.hypot(nx, ny) < 0.3:
            continue
        d.polygon([P(x1, y1, ze), P(x2, y2, ze), P(*inner[i], zr), P(*inner[i - 1], zr)],
                  fill=shade(blue, 0.7 + 0.32 * face(nx, ny)))
    d.polygon([P(x, y, zr) for x, y in inner], fill=(206, 210, 214), outline=shade(blue, 0.85))
    back_edges(inner, zr, deep(blue))
    for i, v in enumerate(ring):  # las limatesas de los costados, donde la mansarda deja de verse
        if v in flips:
            d.line([P(*v, ze), P(*inner[i], zr)], fill=deep(blue), width=1)
    d.polygon([P(x, y, ze) for x, y in ring], outline=shade(white, 0.95))  # el alero
    # el pabellon y el torreon, el de mas atras primero
    parts = rosa_parts(pts)
    for body, spire in sorted([(parts[0], parts[1]), (parts[2], parts[3])],
                              key=lambda bs: -sum(x + y for x, y in bs[0]["p"]) / len(bs[0]["p"])):
        bflips = flip_set(body["p"])
        for x1, y1, x2, y2, nx, ny, L in visible_walls(body["p"]):
            sun = face(nx, ny)
            quad(x1, y1, x2, y2, body["z0"], body["z1"], shade(white, 0.8 + 0.2 * sun))
            mx, my = (x1 + x2) / 2, (y1 + y2) / 2
            d.line([P(mx, my, body["z0"] + 0.5), P(mx, my, body["z1"] - 0.5)], fill=shade(win, 0.9), width=1)
            for vx, vy in ((x1, y1), (x2, y2)):
                if (vx, vy) in bflips:
                    d.line([P(vx, vy, body["z0"]), P(vx, vy, body["z1"])], fill=ol, width=1)
        draw_spire(spire["p"], spire["z0"], spire["z1"], blue)


def draw_huaca(e, pts, h):
    """Huaca Pucllana: siete plataformas de muros de adobitos puestos de canto, como libros en un estante
    (la tecnica del librero), con los pisos de tierra apisonada. Se dibuja de abajo hacia arriba: cada
    plataforma esta metida dentro de la de abajo, asi que la de arriba nunca queda tapada por una de abajo."""
    ol = deep(HUACA_ADOBE)
    for i, q in enumerate(huaca_parts(pts)):
        z0, z1 = q["z0"], q["z1"]
        zm = (z0 + z1) / 2
        edge = i in (0, HUACA_LEVELS - 1)  # contorno solo en la base y la cima: los escalones juntos haran una franja
        flips = flip_set(q["p"]) if i == 0 else set()
        for x1, y1, x2, y2, nx, ny, L in visible_walls(q["p"]):
            sun = face(nx, ny)
            col = shade(HUACA_ADOBE, 0.66 + 0.3 * sun)
            quad(x1, y1, x2, y2, z0, z1, col)
            joint = shade(col, 0.84)
            d.line([P(x1, y1, zm), P(x2, y2, zm)], fill=joint, width=1)  # la junta entre las dos hiladas
            for j, (wx, wy) in enumerate(along(x1, y1, x2, y2, L, 1.4)):  # los adobitos de canto
                za, zb = (z0 + 0.3, zm - 0.3) if j % 2 else (zm + 0.3, z1 - 0.3)
                d.line([P(wx, wy, za), P(wx, wy, zb)], fill=joint, width=1)
            d.line([P(x1, y1, z1), P(x2, y2, z1)], fill=shade(col, 1.16), width=1)  # el canto que agarra la luz
            if i == 0:
                d.line([P(x1, y1, 0), P(x2, y2, 0)], fill=ol, width=1)
            for vx, vy in ((x1, y1), (x2, y2)):
                if (vx, vy) in flips:
                    d.line([P(vx, vy, z0), P(vx, vy, z1)], fill=ol, width=1)
        top = HUACA_TERRACE if i < HUACA_LEVELS - 1 else shade(HUACA_TERRACE, 1.04)
        d.polygon([P(x, y, z1) for x, y in q["p"]], fill=top, outline=shade(top, 0.86))
        if edge:
            back_edges(q["p"], z1, ol)


LANDMARK_DRAW = {MARRIOTT_ID: draw_marriott, ROSA_ID: draw_rosa, HUACA_ID: draw_huaca}


def draw_patios(e, pts, h, z0):
    """Un edificio con patios: se dibuja macizo y luego, por la boca de cada patio (su anillo a la altura
    de la azotea), se devuelve lo que habia antes -el suelo- con las paredes del fondo del patio encima."""
    hs = holes_of(e)
    boxes = [_bbox([P(x, y, z) for x, y in hp for z in (z0, h)]) for hp in hs]
    before = [img.crop(b) if b[2] > b[0] and b[3] > b[1] else None for b in boxes]
    draw_building(e, pts, h, z0)
    for hp, box, was in zip(hs, boxes, before):
        if was is None:
            continue
        solid = img.crop(box)
        img.paste(was, box[:2])
        edge = draw_building(e, hp, h, z0, inner=True)
        patio = img.crop(box)
        img.paste(solid, box[:2])
        m = Image.new("L", patio.size, 0)
        ImageDraw.Draw(m).polygon([(x - box[0], y - box[1]) for x, y in (P(x, y, h) for x, y in hp)], fill=255)
        img.paste(patio, box[:2], m)
        d.line([P(x, y, h) for x, y in hp], fill=edge)  # el parapeto de la azotea hacia el patio


# ---- las estaciones del Metropolitano: anden con techo sobre pilares, abiertas a los lados ----
STATION_PLAT = 1.0  # el anden: una losa de 1 m sobre el fondo de la zanja, a la altura de la puerta del bus
STATION_ROOF = 0.5  # el espesor del techo
STATION_EAVE = 0.6  # lo que vuela el techo fuera del anden
STATION_CONC, STATION_FLOOR, STATION_EDGE = (170, 168, 162), (198, 196, 190), (236, 198, 52)
STATION_POST, STATION_GLASS = (78, 88, 102), (150, 196, 222, 96)
STATION_TOP, STATION_FASCIA = (222, 224, 228), (52, 92, 152)
# Nombres de las estaciones cuyos modulos no traen name en data/: salen de los nodos
# public_transport=station de OSM (consulta a Overpass del 2026-11-18), no de la memoria.
STATION_NAMES = {
    1409596918: "Domingo Orué",  # nodo 14152588720
    1555355017: "Angamos",       # nodo 4437312807
}


def offset_poly(pts, dist):
    """La planta (sin repetir el primer punto) corrida dist metros hacia afuera (o hacia adentro si es
    negativo), con las esquinas a inglete; el inglete se corta en 2 veces la distancia."""
    n = len(pts)
    sg = 1 if signed_area(pts + pts[:1]) > 0 else -1
    nrm = []
    for i in range(n):
        (x1, y1), (x2, y2) = pts[i], pts[(i + 1) % n]
        L = math.hypot(x2 - x1, y2 - y1) or 1.0
        nrm.append((sg * (y2 - y1) / L, -sg * (x2 - x1) / L))
    out = []
    for i in range(n):
        ax, ay = nrm[i - 1]
        bx, by = nrm[i]
        mx, my = ax + bx, ay + by
        m = math.hypot(mx, my)
        if m < 1e-6:
            mx, my, k = bx, by, 1.0
        else:
            mx, my = mx / m, my / m
            k = min(2.0, 1.0 / max(0.5, mx * bx + my * by))
        out.append((pts[i][0] + mx * dist * k, pts[i][1] + my * dist * k))
    return out


def station_roof(pts):
    return offset_poly(pts[:-1] if pts[0] == pts[-1] else pts, STATION_EAVE)


def draw_station(e, pts, h):
    """Un modulo de estacion del Metropolitano: el anden con su borde amarillo, pilares, mamparas de
    vidrio a la altura de las puertas y el techo volado con su faja azul. Debajo del techo se ve el anden."""
    base = pts[:-1] if pts[0] == pts[-1] else pts
    zr = h - STATION_ROOF
    draw_prism(base, 0, STATION_PLAT, STATION_CONC, top=STATION_FLOOR, edge=False)
    top = [P(x, y, STATION_PLAT) for x, y in base]
    d.line(top + top[:1], fill=STATION_EDGE, width=1)  # la franja podotactil del borde
    posts = []  # pilares en las esquinas, sin amontonarlos
    for x, y in offset_poly(base, -0.4):
        if all(math.hypot(x - a, y - b) > 2.5 for a, b in posts):
            posts.append((x, y))
    walls = visible_walls(base)
    for x, y in sorted(posts, key=lambda q: -(q[0] + q[1])):
        d.line([P(x, y, STATION_PLAT), P(x, y, zr)], fill=STATION_POST, width=1)
    glass = ImageDraw.Draw(img, "RGBA")  # mamparas: se ve el anden detras
    for x1, y1, x2, y2, nx, ny, L in walls:
        za, zb = STATION_PLAT, STATION_PLAT + 1.9
        glass.polygon([P(x1, y1, za), P(x2, y2, za), P(x2, y2, zb), P(x1, y1, zb)], fill=STATION_GLASS)
        d.line([P(x1, y1, zb), P(x2, y2, zb)], fill=shade(STATION_POST, 1.3), width=1)
    roof = station_roof(pts)
    draw_prism(roof, zr, h, STATION_FASCIA, top=STATION_TOP)
    rp = [P(x, y, h) for x, y in roof]
    d.line(rp + rp[:1], fill=shade(STATION_TOP, 1.06), width=1)


def _est_hash(a, b):
    """Un numero de 0 a 1 fijo para cada (a, b): que cuadro de la fachada es rojo."""
    return (((a * 73856093) ^ (b * 19349663)) & 0xFFFF) / 0xFFFF


def estadio_facade(base, h):
    """La fachada del estadio como en las fotos: un zocalo claro con una puerta cada 32 m; encima, hasta
    ESTADIO_SKIN, la piel de chapa gris oscura, abombada (mas clara a media altura) y con costuras cada 30 m,
    salpicada de cuadros rojos de 2 x 0.9 m que bajan en escalera; arriba, la faja de concreto de los palcos
    con sus aberturas oscuras cada 6 m. Todo medido a lo largo del contorno, asi no depende de como OSM corto
    los tramos."""
    flips = flip_set(base)
    n = len(base)
    s, at = 0.0, {}
    for i in range(n):  # el largo recorrido hasta cada vertice
        at[base[i]] = s
        s += math.hypot(base[(i + 1) % n][0] - base[i][0], base[(i + 1) % n][1] - base[i][1])
    TW, TH, ZB = 2.0, 0.9, 3.0
    rows = int((ESTADIO_SKIN - ZB - 1.0) / TH)
    for x1, y1, x2, y2, nx, ny, L in visible_walls(base):
        f = 0.8 + 0.24 * face(nx, ny)
        s0 = at.get((x1, y1), 0.0)
        ux, uy = (x2 - x1) / L, (y2 - y1) / L

        def pt(t):
            return x1 + ux * t, y1 + uy * t

        def every(step, fn):  # fn(t) en cada multiplo de step del contorno que cae en este tramo
            k = math.floor(s0 / step) + 1
            while k * step < s0 + L:
                fn(k * step - s0)
                k += 1

        quad(x1, y1, x2, y2, 0, ZB, shade(EST_BASE, f))
        every(32.0, lambda t: 2.5 < t < L - 2.5 and quad(*pt(t - 2), *pt(t + 2), 0, 2.6, EST_GATE))
        for b in range(int(ESTADIO_SKIN - ZB)):  # la chapa en fajas de 1 m: abombada
            m = (b + 0.5) / (ESTADIO_SKIN - ZB)
            quad(x1, y1, x2, y2, ZB + b, ZB + b + 1, shade(EST_SKIN, f * (0.8 + 0.26 * math.sin(math.pi * m))))
        for c in range(math.floor(s0 / TW), math.ceil((s0 + L) / TW)):
            ta, tb = max(0.0, c * TW - s0), min(L, (c + 1) * TW - s0)
            if tb - ta < 0.4:
                continue
            for r in range(rows):  # los rojos: en chorros que corren una columna cada tres filas
                if (c + r // 3) % 19 < 3 and _est_hash(c, r) < 0.55:
                    za = ZB + 1.0 + r * TH
                    m = (za - ZB) / (ESTADIO_SKIN - ZB)
                    quad(*pt(ta), *pt(tb), za, za + TH * 0.8, shade(EST_SKIN_RED, f * (0.84 + 0.2 * math.sin(math.pi * m))))
        every(30.0, lambda t: d.line([P(*pt(t), ZB), P(*pt(t), ESTADIO_SKIN)], fill=shade(EST_SKIN, f * 0.62), width=1))
        quad(x1, y1, x2, y2, ESTADIO_SKIN, h, shade(EST_CONC, f))
        every(6.0, lambda t: 2.4 < t < L - 2.4 and quad(*pt(t - 2.1), *pt(t + 2.1), ESTADIO_SKIN + 1.5, ESTADIO_SKIN + 5.0, EST_HOLE))
        d.line([P(x1, y1, ESTADIO_SKIN), P(x2, y2, ESTADIO_SKIN)], fill=shade(EST_SKIN, f * 0.6), width=1)
        for vx, vy in ((x1, y1), (x2, y2)):
            if (vx, vy) in flips:
                d.line([P(vx, vy, 0), P(vx, vy, h)], fill=deep(EST_SKIN), width=1)


def estadio_roof(e, pts):
    """El techo: un anillo de paños de membrana blanca, uno por rayo, alternando dos blancos (las costillas
    entre paño y paño), con su canto afuera (vuela sobre la fachada) y adentro (el borde que se ve desde el
    lado de la camara, de cara a la cancha), y encima una fila de mastiles con sus tensores. Lo que hay debajo
    del borde de adentro sigue a la vista."""
    rin, rout = estadio_roof_rings(e, pts)
    z = ESTADIO_ROOF_Z
    n = len(rin)
    box = _bbox([P(x, y, zz) for x, y in rout for zz in (0, z + 5)])
    below = img.crop(box)
    for x1, y1, x2, y2, nx, ny, L in visible_walls(rout):  # el canto de afuera, desde la fachada
        quad(x1, y1, x2, y2, z - 1.6, z, shade(EST_ROOF, 0.8 + 0.2 * face(nx, ny)))
    for i in range(n):
        a, b2, c, dd = rout[i], rout[(i + 1) % n], rin[(i + 1) % n], rin[i]
        col = shade(EST_ROOF, 1.0 if i % 2 else 0.93)
        d.polygon([P(x, y, z) for x, y in (a, b2, c, dd)], fill=col)
        d.line([P(*a, z), P(*dd, z)], fill=shade(EST_ROOF, 0.82), width=1)  # la costilla
    mouth = Image.new("L", below.size, 0)
    ImageDraw.Draw(mouth).polygon([(x - box[0], y - box[1]) for x, y in (P(px, py, z) for px, py in rin)], fill=255)
    img.paste(below, box[:2], mouth)
    for x1, y1, x2, y2, nx, ny, L in visible_walls(rin[::-1]):  # el canto de adentro, del lado del fondo
        quad(x1, y1, x2, y2, z - 1.2, z, shade(EST_ROOF, 0.78 + 0.2 * face(nx, ny)))
    rp = [P(x, y, z) for x, y in rin]
    d.line(rp + rp[:1], fill=shade(EST_ROOF, 0.7), width=1)
    mast = shade(EST_ROOF, 0.72)
    for i in range(0, n, 3):  # los mastiles, cerca del borde de afuera, con un tensor a cada lado
        (ox, oy), (ix, iy) = rout[i], rin[i]
        mx, my = ox + (ix - ox) * 0.3, oy + (iy - oy) * 0.3
        d.line([P(mx, my, z), P(mx, my, z + 4.5)], fill=mast, width=1)
        d.line([P(ox, oy, z), P(mx, my, z + 4.5), P(ox + (ix - ox) * 0.75, oy + (iy - oy) * 0.75, z)], fill=mast, width=1)


def _lerp(a, b, t):
    return a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t


def draw_estadio(e, pts, h):
    """El Estadio Nacional como un tazon de gradas. Primero el anillo macizo (fachada y pasillo de arriba);
    despues, como un patio dentro de otro (ver draw_patios), cada escalon de afuera hacia adentro: por la
    boca del anillo j a su altura se ve el piso del escalon de abajo, sus filas de asientos y las contrahuellas
    del fondo, que miran a la camara. Al llegar a la cancha se devuelve el suelo que habia (pasto, pista y
    sombras, pintados en el suelo por estadio_floor).
    Como en las fotos: las gradas grises con un pasillo amarillo cada 6 rayos y vomitorios oscuros con marco
    rojo; en la cabecera norte (del lado de la torre) asientos en bloques granate y blancos. El ultimo
    escalon es el pasillo de arriba, y su contrahuella la pared de los palcos: una faja roja y vidrio celeste."""
    rings, zs = estadio_geo(e, pts)
    K = len(rings) - 1
    n = len(rings[0])
    cx, cy = estadio_pitch()[:2]
    tw = next((centroid(p) for b, p, *_ in buildings if b["id"] == ESTADIO_TORRE), None)
    north = [False] * n
    if tw:
        tx, ty = tw[0] - cx, tw[1] - cy
        for i, (x, y) in enumerate(rings[0]):
            north[i] = ((x - cx) * tx + (y - cy) * ty) > 0.6 * math.hypot(x - cx, y - cy) * math.hypot(tx, ty)
    base = pts[:-1]
    box = _bbox([P(x, y, z) for x, y in base for z in (0, h)])
    before = img.crop(box)
    estadio_facade(base, h)
    d.polygon([P(x, y, h) for x, y in base], fill=EST_TOPC)
    cum = None
    for j in range(K, -1, -1):
        ring = rings[j][::-1]  # horario: visible_walls da las contrahuellas del fondo
        mouth = Image.new("L", before.size, 0)
        ImageDraw.Draw(mouth).polygon([(x - box[0], y - box[1]) for x, y in (P(px, py, zs[j]) for px, py in ring)], fill=255)
        if cum is not None:
            mouth = ImageChops.darker(mouth, cum)
        solid = img.crop(box)
        if j == 0:
            img.paste(before, box[:2])
            zf = 0.0
        else:
            zf = zs[j - 1]
            out, inn = rings[j], rings[j - 1]
            for i in range(n):
                i2 = (i + 1) % n
                if j == K:
                    col = EST_TOPC
                elif north[i]:
                    col = EST_MAROON if (i // 3) % 2 else EST_PALE
                else:
                    col = EST_TREAD
                d.polygon([P(x, y, zf) for x, y in (out[i], out[i2], inn[i2], inn[i])], fill=col)
                if j < K:  # una fila de asientos
                    d.line([P(*_lerp(inn[i], out[i], 0.5), zf), P(*_lerp(inn[i2], out[i2], 0.5), zf)], fill=shade(col, 0.86), width=1)
            if j < K:
                for i in range(0, n, 6):  # los pasillos amarillos que bajan
                    d.line([P(*inn[i], zf), P(*out[i], zf)], fill=EST_AISLE, width=1)
                if j in (4, 8):  # los vomitorios
                    for i in range(3, n, 12):
                        i2 = (i + 1) % n
                        q = [P(*_lerp(inn[k], out[k], t), zf) for k, t in ((i, 0.15), (i2, 0.15), (i2, 0.9), (i, 0.9))]
                        d.polygon(q, fill=EST_HOLE, outline=EST_RED)
        for x1, y1, x2, y2, nx, ny, L in visible_walls(ring):
            f = face(nx, ny)
            if j == K:  # la pared de los palcos
                zr = zf + ESTADIO_RED_H
                quad(x1, y1, x2, y2, zf, zr, shade(EST_RED, 0.82 + 0.22 * f))
                quad(x1, y1, x2, y2, zr, zs[j], shade(EST_GLASS, 0.78 + 0.3 * f))
                zz = zr + 3.0
                while zz < zs[j] - 0.5:  # las losas de cada piso de palcos
                    d.line([P(x1, y1, zz), P(x2, y2, zz)], fill=EST_LINE, width=1)
                    zz += 3.0
            else:
                quad(x1, y1, x2, y2, zf, zs[j], shade(EST_RISER, 0.85 + 0.2 * f))
        well = img.crop(box)
        img.paste(solid, box[:2])
        img.paste(well, box[:2], mouth)
        cum = mouth
    estadio_roof(e, pts)


def _prism_from(zmin, p, z0, z1, col):
    """draw_prism solo de lo que queda por encima de zmin."""
    if z1 > zmin:
        draw_prism(p, max(z0, zmin), z1, col)


def draw_estadio_torre(e, pts, h, zmin=0.0):
    """La torre Miguel Dasso, en la muesca de la cabecera norte: el fuste rojo de toda la planta hasta
    ESTADIO_TORRE_Z, despues la parte mas angosta de OSM, un mirador de vidrio y un remate rojo, y arriba
    el asta con la bandera del Peru."""
    p = pts[:-1]
    qs = sorted(PARTS.get(e["id"], ()), key=lambda q: -abs(signed_area(q["p"] + q["p"][:1])))
    draw_prism = functools.partial(_prism_from, zmin)  # noqa: F811
    draw_prism(p, 0.0, min(h, ESTADIO_TORRE_Z), EST_TORRE)
    top, tp = min(h, ESTADIO_TORRE_Z), p
    if qs:
        z1 = qs[0]["z1"]
        draw_prism(qs[0]["p"], top, z1, EST_TORRE)
        top, tp = z1, qs[0]["p"]
    if len(qs) > 1:
        zg = qs[1]["z0"] if qs[1]["z0"] > top else top + 2.5
        draw_prism(qs[1]["p"], top, zg, EST_GLASS)
        draw_prism(qs[1]["p"], zg, max(qs[1]["z1"], zg + 1), EST_TORRE)
        top, tp = max(qs[1]["z1"], zg + 1), qs[1]["p"]
    fx, fy = centroid(tp + tp[:1])
    zf = top + 6.0
    d.line([P(fx, fy, top), P(fx, fy, zf)], fill=(220, 220, 220), width=1)
    for k, col in enumerate((EST_TORRE, (240, 240, 240), EST_TORRE)):  # la bandera, rojo-blanco-rojo
        a, b = 0.8 * k, 0.8 * (k + 1)
        d.polygon([P(fx + a, fy, zf), P(fx + b, fy, zf), P(fx + b, fy, zf - 1.6), P(fx + a, fy, zf - 1.6)], fill=col)


def draw_antorcha(e, pts, h, zmin=0.0):
    """La Antorcha de la cabecera sur: un tambor de concreto claro con un balcon de vidrio arriba, una
    columna mas angosta (su parte de OSM) y la corona de petalos de metal (las otras partes, de punta)."""
    p = pts[:-1]
    draw_prism = functools.partial(_prism_from, zmin)  # noqa: F811
    draw_prism(p, 0.0, max(h - 3.0, 1.0), EST_ANT)
    draw_prism(p, max(h - 3.0, 1.0), h, EST_GLASS)
    qs = PARTS.get(e["id"], ())
    for q in sorted((q for q in qs if q["z0"] < h + 1), key=lambda q: q["z0"]):  # la columna
        draw_prism(q["p"], max(h, q["z0"]), q["z1"], EST_ANT)
    for q in sorted((q for q in qs if q["z0"] >= h + 1), key=lambda q: -sum(centroid(q["p"] + q["p"][:1]))):
        if q["z1"] > zmin:
            draw_spire(q["p"], q["z0"], q["z1"], EST_BRONZE)  # los petalos, de atras hacia adelante


def draw_any(e, pts, h):
    if e["id"] == CHURCH_ID:
        draw_church(e, pts)
    elif e["id"] in LANDMARK_DRAW:
        LANDMARK_DRAW[e["id"]](e, pts, h)
    elif e["id"] in ZANJA_BLDS:
        draw_station(e, pts, h)
    elif is_estadio(e):
        draw_estadio(e, pts, h)
        for q in PARTS.get(e["id"], ()):
            draw_building(q["e"], q["p"] + q["p"][:1], q["z1"], max(q["z0"], h))
    elif e["id"] == ESTADIO_TORRE and EST:
        draw_estadio_torre(e, pts, estadio_torre_h(e, h))
    elif e["type"] == "relation" and e["id"] == ESTADIO_ANTORCHA and EST:
        draw_antorcha(e, pts, h)
    else:
        zt = ESTADIO_TOP if e["id"] in ON_ESTADIO else 0.0  # sobre las tribunas: desde el borde de arriba
        if h > zt:  # con h 0 el edificio es solo sus partes
            z0 = max(zt, base_z(e, h)) if zt else base_z(e, h)
            draw_patios(e, pts, h, z0) if holes_of(e) else draw_building(e, pts, h, z0)
        for q in PARTS.get(e["id"], ()):
            if q["z1"] > zt:
                draw_building(q["e"], q["p"] + q["p"][:1], q["z1"], max(zt, q["z0"]) if zt else q["z0"])


def draw_cliff(q, k, i, nrm):
    """Un trozo de la cara del acantilado: roca arriba, talud de piedras abajo, con matas verdes."""
    pts = [P(*rot(x, y), z) for x, y, z in q]
    if sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(pts, pts[1:] + pts[:1])) <= 0:
        return  # mira hacia el otro lado
    nx, ny = rot(*nrm)
    base = CLIFF_ROCK if k < 2 else CLIFF_SCREE
    col = shade(base, (0.7 + 0.32 * face(nx, ny)) * (0.94 + 0.12 * rnd(i, f"c{k}")))
    d.polygon(pts, fill=col)
    if k < 2 and len(pts) == 4:  # estratos del conglomerado
        d.line([((pts[0][0] + pts[3][0]) / 2, (pts[0][1] + pts[3][1]) / 2),
                ((pts[1][0] + pts[2][0]) / 2, (pts[1][1] + pts[2][1]) / 2)], fill=shade(col, 0.86))
    if k >= 1 and rnd(i, f"v{k}") < 0.35:
        cx = sum(p[0] for p in pts) / len(pts) + (rnd(i, f"vx{k}") - 0.5) * 4
        cy = sum(p[1] for p in pts) / len(pts)
        r = 1.5 + rnd(i, f"vr{k}") * 2.5
        green = shade(CLIFF_VEG, 0.85 + 0.3 * rnd(i, f"vg{k}"))
        d.ellipse([cx - r, cy - r * 0.7, cx + r, cy + r * 0.7], fill=green)


def draw_ramp(a, b, w, hw, dark=False):
    """Un tramo de una bajada: la pista en pendiente y, donde va por encima del suelo, su muro."""
    (xa, ya, za), (xb, yb, zb) = a, b
    L = math.hypot(xb - xa, yb - ya)
    if L < 0.05:
        return
    ux, uy = (xb - xa) / L, (yb - ya) / L
    ext = min(w / 4, 1.0)  # un poco de solape para que no queden rendijas en las curvas
    xa, ya, xb, yb = xa - ux * ext, ya - uy * ext, xb + ux * ext, yb + uy * ext
    px, py = -uy * w / 2, ux * w / 2
    la, lb, rb, ra = (xa + px, ya + py), (xb + px, yb + py), (xb - px, yb - py), (xa - px, ya - py)
    for p1, p2, (nx, ny) in ((la, lb, (px, py)), (rb, ra, (-px, -py))):
        nx, ny = rot(nx, ny)
        if nx + ny >= 0:
            continue
        z1, z2 = (za, zb) if p1 is la else (zb, za)
        t1, t2 = terrain_z(*p1), terrain_z(*p2)
        if z1 > t1 + 0.3 or z2 > t2 + 0.3:
            d.polygon([P(*rot(*p1), z1), P(*rot(*p2), z2), P(*rot(*p2), min(z2, t2)), P(*rot(*p1), min(z1, t1))],
                      fill=shade(WALL, 0.72 + 0.22 * face(nx, ny)))
    deck = ASPHALT if hw in ROAD_W else (CYCLE if hw == "cycleway" else FOOT)
    if dark:  # bajo la sombra de un puente
        deck = shade(deck, SHADOW_K)
    d.polygon([P(*rot(*la), za), P(*rot(*lb), zb), P(*rot(*rb), zb), P(*rot(*ra), za)], fill=deck)


def rdepth(x, y):
    """Profundidad en el marco de la camara de un punto del mundo (mas grande = mas lejos)."""
    rx, ry = rot(x, y)
    return rx + ry


def draw_qcell(pts, col):
    """Una celda del suelo de la quebrada, ya proyectada (pts: x, y de sus 4 vertices, en plano)."""
    d.polygon(pts, fill=col)


def draw_qwall(a, b, ta, tb, za, zb, nrm):
    """Un trozo del muro de la zanja (solo si mira a la camara): de arriba (la meseta o una celda mas alta) al fondo."""
    nx, ny = rot(*nrm)
    if nx + ny >= 0:
        return
    ra, rb = rot(*a), rot(*b)
    d.polygon([P(*ra, ta), P(*rb, tb), P(*rb, zb), P(*ra, za)], fill=shade(ZANJA_WALL, 0.8 + 0.25 * face(nx, ny)))
    if ta == tb == 0.0:
        d.line([P(*ra, 0.0), P(*rb, 0.0)], fill=shade(RAIL, 0.92))  # el parapeto del borde


def draw_pier(x, y, g):
    rx, ry = rot(x, y)
    draw_box(rx, ry, 2.4, g, -BRIDGE_T - g, shade(WALL, 0.9))


def draw_bridges():
    """Lo que hace puente a un puente: el canto del tablero hacia la camara y las barandas."""
    faces = []
    for b in BRIDGES:
        for la, lb, rb, ra in bridge_quads(b):
            for p1, p2 in ((la, lb), (rb, ra)):
                nx, ny = rot(p2[1] - p1[1], p1[0] - p2[0]) if p1 is la else rot(p1[1] - p2[1], p2[0] - p1[0])
                mx, my = (p1[0] + p2[0]) / 2, (p1[1] + p2[1]) / 2
                free = not under_bridge(mx + (p1[0] - (la if p1 is rb else ra)[0]) * 0.08,
                                        my + (p1[1] - (la if p1 is rb else ra)[1]) * 0.08, skip=b)
                faces.append((rdepth(mx, my), p1, p2, nx, ny, free, b))
    for _, p1, p2, nx, ny, free, b in sorted(faces, key=lambda f: -f[0]):
        a, c = rot(*p1), rot(*p2)
        if nx + ny < 0 and free and quebrada_z((p1[0] + p2[0]) / 2, (p1[1] + p2[1]) / 2) < -1.0:
            d.polygon([P(*a, 0.0), P(*c, 0.0), P(*c, -BRIDGE_T), P(*a, -BRIDGE_T)],
                      fill=shade(WALL, 0.62 + 0.26 * face(nx, ny)))
    for _, p1, p2, nx, ny, free, b in sorted(faces, key=lambda f: -f[0]):
        if free:
            a, c = rot(*p1), rot(*p2)
            d.line([P(*a, 0.0), P(*c, 0.0)], fill=shade(RAIL, 0.8))
            d.line([P(*a, 1.0), P(*c, 1.0)], fill=RAIL)


# 1) abajo: la cara del acantilado, las bajadas y lo que hay en la Costa Verde, de atras hacia adelante
low = []
if QCELLS:  # solo las celdas que miran a la camara; el fondo de la zanja va primero: nunca tapa sus muros
    _qp = qcell_px()
    _qn = np.roll(_qp, -1, axis=1)
    _front = ((_qp[..., 0] * _qn[..., 1] - _qn[..., 0] * _qp[..., 1]).sum(-1) < 0).tolist()
    for ((cx, cy), _, col, _, _, zj), pts, ok in zip(QCELLS, _qp.reshape(-1, 8).tolist(), _front):
        if ok:
            low.append((rdepth(cx, cy) + (1e7 if zj else 0.0), "q", (pts, col)))
for (mx, my), *wall in QWALLS:
    low.append((rdepth(mx, my), "w", wall))
for x, y, g in PIERS:
    low.append((rdepth(x, y), "p", (x, y, g)))
for q, k, i, nrm in CLIFF_QUADS:
    low.append((rdepth(sum(p[0] for p in q) / len(q), sum(p[1] for p in q) / len(q)), "c", (q, k, i, nrm)))
for w, run, hw in RAMP_SEGS:
    for a, b in zip(run, run[1:]):
        n = max(1, int(math.ceil(math.hypot(b[0] - a[0], b[1] - a[1]) / 4.0)))  # en trozos cortos: se ordenan mejor
        for k in range(n):
            a2 = tuple(a[j] + (b[j] - a[j]) * k / n for j in range(3))
            b2 = tuple(a[j] + (b[j] - a[j]) * (k + 1) / n for j in range(3))
            mx, my, mz = (a2[0] + b2[0]) / 2, (a2[1] + b2[1]) / 2, (a2[2] + b2[2]) / 2
            dark = mz < -1.0 and under_bridge(mx, my, mz)
            low.append((rdepth(mx, my) - 8, "r", (a2, b2, w, hw, dark)))
low += [(cx + cy, "b", (e, pts, h)) for e, pts, h, cx, cy, lvl in buildings if lvl == "L" or e["id"] in BLD_Z]
low += [(x + y, "t", (x, y, tid, TREE_Z.get(tid, LOW_Z))) for x, y, tid, lvl in trees if lvl == "L" or tid in TREE_Z]
for _, kind, data in sorted(low, key=lambda o: -o[0]):
    if kind == "c":
        draw_cliff(*data)
    elif kind == "r":
        draw_ramp(*data)
    elif kind == "q":
        draw_qcell(*data)
    elif kind == "w":
        draw_qwall(*data)
    elif kind == "p":
        draw_pier(*data)
    elif kind == "b":
        ZOFF = BLD_Z.get(data[0]["id"], LOW_Z)
        draw_any(*data)
        ZOFF = 0.0
    else:
        ZOFF = data[3]
        draw_tree(*data[:3])
        ZOFF = 0.0

# 2) arriba: el suelo de la meseta tapa todo lo de abajo que quede detras del borde
img.paste(ground_U, (0, 0), mask_U)
del ground_U, mask_U
d = ImageDraw.Draw(img)
for (x1, y1), (x2, y2) in zip(CHAIN, CHAIN[1:]):  # la baranda del malecon (no cruza la boca de la quebrada)
    if inb(x1, y1) and inb(x2, y2) and min(quebrada_z(x1, y1), quebrada_z(x2, y2)) > -1.0:
        a, b = rot(x1, y1), rot(x2, y2)
        d.line([P(*a, 0.0), P(*b, 0.0)], fill=shade(RAIL, 0.8))
        d.line([P(*a, 1.0), P(*b, 1.0)], fill=RAIL)

draw_bridges()

objects = [(cx + cy, "b", (e, pts, h)) for e, pts, h, cx, cy, lvl in buildings if lvl == "U" and e["id"] not in BLD_Z]
objects += [(x + y, "t", (x, y, tid)) for x, y, tid, lvl in trees if lvl == "U" and tid not in TREE_Z]
for px, py, ux, uy, col in PARKED_W:
    (x, y), (vx, vy) = rot(px, py), rot(ux, uy)
    objects.append((x + y, "c", (x, y, vx, vy, col)))
if EST:  # lo que esta sobre las tribunas va justo despues del estadio; arboles y autos dentro del anillo, fuera
    _ek = next(o[0] for o in objects if o[1] == "b" and is_estadio(o[2][0]))
    objects = [(_ek - 0.01, k, dt) if k == "b" and dt[0]["id"] in ON_ESTADIO else (dk, k, dt) for dk, k, dt in objects
               if k == "b" or not pip(dt[0], dt[1], EST[1])]
    objects += [(_ek - 0.02, "top", dt) for dk, k, dt in objects if k == "b" and dt[0]["id"] in EST_TALL and dk > _ek]
for _, kind, data in sorted(objects, key=lambda o: -o[0]):
    if kind == "b":
        draw_any(*data)
    elif kind == "top":  # lo de una torre del estadio que asoma sobre el techo, que se dibujo despues que ella
        e, pts, h = data
        if e["id"] == ESTADIO_TORRE:
            draw_estadio_torre(e, pts, estadio_torre_h(e, h), zmin=ESTADIO_ROOF_Z)
        else:
            draw_antorcha(e, pts, h, zmin=ESTADIO_ROOF_Z)
    elif kind == "c":
        draw_parked(*data)
    else:
        draw_tree(*data)

# ---- salida ------------------------------------------------------------------------------
VDIR = f"{OUT}/h{HEADING}"
ODIR = "out" if ZONA == "miraflores" else f"out/{ZONA}"  # out/full.png es el de Miraflores (lo usa marca.py)
if ARGS.preview:
    os.makedirs(ODIR, exist_ok=True)
    name = f"{ODIR}/preview_{ARGS.preview}_h{HEADING}.png"
    save(img.resize((W * UPSCALE, H * UPSCALE), Image.NEAREST), name, compress_level=1)
    print(f"{name} ({W * UPSCALE}x{H * UPSCALE}; en la vista entera empieza en {FX0 * UPSCALE},{FY0 * UPSCALE})")
    sys.exit(0)
if ARGS.motion:
    # cuadro intermedio para el giro: una imagen chica con perdida (alejado o mientras baja la nitida)
    os.makedirs(f"{OUT}/motion", exist_ok=True)
    name = f"m{HEADING}.webp"
    K = MOTION_K
    small = img.convert("RGB").resize((round(W * K), round(H * K)), Image.LANCZOS)
    save(small, f"{OUT}/motion/{name}", quality=MOTION_Q, method=6)
    affine = [K * S * (CO - SI), K * -S / 2 * (CO + SI), K * S * (-SI - CO), K * -S / 2 * (CO - SI),
              K * OX, K * OY]
    # version nitida: el dibujo base sin perdida (webp lossless pesa poco en pixel art), en cuadros
    # para que el visor baje solo los que se ven cuando esta acercado
    full = img.convert("RGB")
    tw, th = math.ceil(W / GRID), math.ceil(H / GRID)
    hi = {"affine": [S * (CO - SI), -S / 2 * (CO + SI), S * (-SI - CO), -S / 2 * (CO - SI), OX, OY],
          "width": W, "height": H, "tile_w": tw, "tile_h": th, "tiles": []}
    for r in range(GRID):
        for c in range(GRID):
            tname = f"m{HEADING}_{r}_{c}.webp"
            save(full.crop((c * tw, r * th, min((c + 1) * tw + 2, W), min((r + 1) * th + 2, H))),
                 f"{OUT}/motion/{tname}", lossless=True, quality=50, method=1)  # sin perdida igual; ~6x mas rapido que method=4 y pesa lo mismo
            hi["tiles"].append({"row": r, "col": c, "file": tname})
    with open(f"{OUT}/motion/m{HEADING}.json", "w") as f:
        json.dump({"heading": HEADING, "file": name, "width": small.width, "height": small.height,
                   "affine": affine, "hi": hi}, f)
    print(f"{len(buildings)} edificios, {len(trees)} arboles; giro {small.width}x{small.height}")
    sys.exit(0)
os.makedirs(ODIR, exist_ok=True)
os.makedirs(VDIR, exist_ok=True)
if HEADING == 0:
    save(img.resize((W // 2, H // 2), Image.LANCZOS), f"{ODIR}/full.png", optimize=True)
save(img.resize((1600, round(1600 * H / W)), Image.LANCZOS), f"{ODIR}/preview_h{HEADING}.png")
U = UPSCALE
# Los cuadros se guardan con el dibujo base (webp sin perdida) y el visor los amplia x UPSCALE sin
# suavizar: se ve igual que guardarlos ya ampliados, pesa ~1/3 y ocupa 1/4 de memoria al decodificar.
# Las medidas de view.json (width, tile_w, affine, bleed, start) siguen en px ya ampliados.
tw, th = math.ceil(W / GRID), math.ceil(H / GRID)
BW, BH, TW, TH = W * U, H * U, tw * U, th * U
BLEED = 2
# de metros del mundo (sin girar, z=0) a px de esta vista: px = a*x + c*y + e, py = b*x + d*y + f
affine = [U * S * (CO - SI), U * -S / 2 * (CO + SI),
          U * S * (-SI - CO), U * -S / 2 * (CO - SI),
          U * OX, U * OY]
view = {"heading": HEADING, "dir": f"h{HEADING}", "grid": GRID, "tile_w": TW, "tile_h": TH,
        "width": BW, "height": BH, "scale": U, "bbox": BBOX, "affine": affine, "bleed": BLEED, "tiles": []}
for name in os.listdir(VDIR):  # cuadros de la version anterior (png ya ampliados)
    if name.endswith(".png"):
        os.remove(os.path.join(VDIR, name))
for r in range(GRID):
    for c in range(GRID):
        name = f"{r}_{c}.webp"
        # cada cuadro trae BLEED px extra (ya ampliados) a la derecha y abajo: al girar el visor los
        # dibuja deformados y ese borde de mas tapa la raya que aparece entre vecinos
        save(img.crop((c * tw, r * th, min((c + 1) * tw + BLEED // U, W), min((r + 1) * th + BLEED // U, H))),
             f"{VDIR}/{name}", lossless=True, quality=50, method=4)
        view["tiles"].append({"row": r, "col": c, "file": name})
# donde cae el Parque Kennedy (el centro de su poligono en OSM), para que el visor abra ahi
kx, ky = P(*START_C)
view["start"] = [kx * U, ky * U]
view["start_world"] = list(unrot(*START_C))
with open(f"{VDIR}/view.json", "w") as f:
    json.dump(view, f, indent=1)

def sea_live():
    """El mar para la capa viva del visor (olas que llegan a la orilla, brillos y surfistas).

    tracks: [x, y, nx, ny, run] cada ~8 m de la orilla; (nx, ny) apunta mar adentro y run es cuanto se
    puede avanzar por esa normal sin topar un muelle, un espigon ni el borde del mapa, ni pasar la linea
    media con otra orilla (tope 90 m); es 0 en los costados de muelles y espigones, que no miran al mar abierto.
    glint: puntos fijos de mar abierto (30 a 300 m de la orilla) donde destella el sol."""
    def sea_d(x, y):
        c, r = int(round(x - GX0)), int(round(GY1 - y))
        if not (X0 <= x <= X1 and Y0 <= y <= Y1) or not (0 <= r < SEA_D.shape[0] and 0 <= c < SEA_D.shape[1]):
            return -1.0
        return float(SEA_D[r, c])

    pts = [p for p in _resample(COAST, 8.0) if X0 - 1 <= p[0] <= X1 + 1 and Y0 - 1 <= p[1] <= Y1 + 1]
    if len(pts) < 3:  # una zona sin costa: no hay olas ni brillos
        return {"tracks": [], "glint": []}
    a = np.array(pts)
    tan = np.roll(a, -2, 0) - np.roll(a, 2, 0)
    tan[:2], tan[-2:] = a[2] - a[0], a[-1] - a[-3]
    nrm = np.stack([tan[:, 1], -tan[:, 0]], 1)
    for _ in range(3):  # normales suaves: las olas no se cruzan en las curvas cerradas
        nrm[1:-1] = (nrm[:-2] + 2 * nrm[1:-1] + nrm[2:]) / 4
    nrm /= np.maximum(np.hypot(nrm[:, 0], nrm[:, 1]), 1e-9)[:, None]
    # el lado del mar es donde crece la distancia a la orilla
    side = sum(sea_d(x + 25 * nx, y + 25 * ny) - sea_d(x - 25 * nx, y - 25 * ny) for (x, y), (nx, ny) in zip(a, nrm))
    if side < 0:
        nrm = -nrm
    # el oleaje viene de mar abierto: los costados de muelles y espigones (normal a mas de 60 grados de la
    # direccion media del mar) no tienen frente propio, o sus olas cruzarian la bahia a lo largo de la playa
    mean = nrm.sum(0) / max(float(np.hypot(*nrm.sum(0))), 1e-9)
    tracks = []
    for (x, y), (nx, ny) in zip(a, nrm):
        run = 0
        for d in range(2, 91) if nx * mean[0] + ny * mean[1] >= 0.5 else ():  # lejos de un muelle la distancia a tierra crece como d; cerca de uno, no
            sd = sea_d(x + d * nx, y + d * ny)
            # se corta pasada la linea media con otra orilla (un espigon, el otro lado de la bahia): ahi
            # manda la ola de esa orilla y los dos frentes no se cruzan
            if sd < 0.75 * d - 1.0:
                break
            run = d
        tracks += [round(x, 1), round(y, 1), round(float(nx), 3), round(float(ny), 3), run]
    rng = np.random.default_rng(7)
    glint = []
    while len(glint) < 300:
        x, y = rng.uniform(X0, X1), rng.uniform(Y0, Y1)
        if 30 <= sea_d(x, y) <= 300:
            glint += [round(x, 1), round(y, 1)]
    return {"tracks": tracks, "glint": glint}


if HEADING == 0:
    # la escena en metros del mundo (con rumbo 0 no hay giro): el visor la usa para saber que
    # edificio se clickeo, dibujar el resaltado y animar autos y gente encima de las imagenes
    def flat(pts):
        return [round(v, 2) for p in pts for v in p]

    def quebrada_live():
        """La quebrada para el visor. holes: contornos de donde la meseta esta abierta (los de afuera
        giran al reves que plateau; las islas que quedan arriba adentro, igual que plateau); decks: los
        tableros de los puentes que la cruzan, que siguen siendo meseta (cuadrilateros, igual que plateau)."""
        if not QLOOPS:
            return {}
        sa = lambda q: signed_area(list(q) + [q[0]])  # noqa: E731
        ps = sa(PLAT) > 0
        loops = [lp for lp in QLOOPS if len(lp) >= 3]
        big = max(loops, key=lambda lp: abs(sa(lp)))
        if (sa(big) > 0) == ps:  # el contorno de afuera tiene que girar al reves que la meseta
            loops = [lp[::-1] for lp in loops]
        decks = []
        for b in BRIDGES:
            for q in bridge_quads(b):
                decks.append(flat(q if (sa(q) > 0) == ps else q[::-1]))
        return {"holes": [flat(lp) for lp in loops], "decks": decks}

    KEEP = ("name", "addr:street", "addr:housenumber", "building", "building:levels", "height", "amenity",
            "shop", "tourism", "office", "cuisine", "brand", "website", "opening_hours", "stars", "leisure",
            "natural", "man_made", "sport", "surface")

    def tagged_height(t):
        try:
            if "height" in t:
                float(t["height"].split()[0].replace(",", "."))
                return True
            if "building:levels" in t:
                float(t["building:levels"])
                return True
        except ValueError:
            pass
        return False

    scene = {"S": S, "SZ": SZ, "sun": list(SUN), "bbox": [X0, Y0, X1, Y1],
             "terrain": {"z": LOW_Z, "plateau": flat(PLAT), **quebrada_live()},
             "buildings": [], "parks": [], "roads": [], "walks": [], "trees": []}
    LZ = {"U": 0.0, "L": LOW_Z}
    for e, pts, h, cx, cy, lvl in buildings:
        t = e["tags"]
        b = {"id": e["id"], "p": flat(pts[:-1]), "h": round(h, 1), "est": e["id"] in PSEUDO or not tagged_height(t),
             "t": {k: t[k] for k in KEEP if k in t}}
        if e["type"] == "relation":
            b["rel"] = 1  # el id es de una relacion de OSM, no de un way
        elif e["type"] == "overture":
            b["ov"] = e.get("src", "google")[0]  # huella de Overture, no de OSM: "g" = Google Open Buildings
        if e["id"] in GEM15_USED:
            b["src"] = "gem15"
        if lvl == "L":
            b["z"] = LOW_Z
        if e["id"] in BLD_Z:
            b["z"] = round(BLD_Z[e["id"]], 1)
        if base_z(e, h):
            b["b"] = round(base_z(e, h), 1)  # empieza en el aire (min_height de OSM)
        if e["id"] in ZANJA_BLDS:  # estacion: tapan el anden y el techo; entre los dos se ve lo de atras
            b["nave"] = STATION_PLAT
            b["x"] = [{"p": flat(station_roof(pts)), "z0": round(h - STATION_ROOF, 1), "z1": round(h, 1)}]
        if e["id"] == CHURCH_ID:
            tx, ty, ddx, ddy, _, _ = church_tower(pts)
            b["h"] = CHURCH_TOWER_H
            b["est"] = True
            b["x"] = [{"p": flat(box_pts(tx, ty, ddx, ddy, 6, 6)), "z0": 0, "z1": 30},
                      {"p": flat(box_pts(tx, ty, ddx, ddy, 4.8, 4.8)), "z0": 30, "z1": 35},
                      {"p": flat(box_pts(tx, ty, ddx, ddy, 4.8, 4.8)), "z0": 35, "z1": CHURCH_TOWER_H, "apex": 1}]
            b["nave"] = CHURCH_NAVE_H
        if e["id"] in PARTS:  # edificio por partes de OSM: el cuerpo (si lo hay) mas cada parte
            qs = parts_of(e, pts)
            b["nave"] = round(h, 1)
            b["h"] = round(max([h] + [q["z1"] for q in qs]), 1)
            b["x"] = [dict(q, p=flat(q["p"])) for q in qs]
            if b["h"] > h and max((q["z1"] for q in PARTS[e["id"]] if q["own"]), default=0) >= b["h"]:
                b["est"] = False  # la parte mas alta trae su altura de OSM
                b.pop("src", None)
        if e["id"] == ESTADIO_TORRE and EST:  # el fuste y lo de arriba, sin ventanas de noche
            th = estadio_torre_h(e, h)
            b["h"], b["nave"] = round(th, 1), ESTADIO_TORRE_Z
            b["x"] = [{"p": flat(pts[:-1]), "z0": 0, "z1": ESTADIO_TORRE_Z}] + [
                dict(q, p=flat(q["p"]), z0=max(q["z0"], ESTADIO_TORRE_Z)) for q in parts_of(e, pts)]
        if e["id"] in LANDMARKS:
            lm = LANDMARKS[e["id"]]
            b["h"], b["nave"] = lm["top"], lm["base"]
            b["x"] = [dict(q, p=flat(q["p"])) for q in lm["parts"](pts)]
        scene["buildings"].append(b)
    def pier_name(ae, pts):
        # los muelles no tienen nombre en OSM: se nombran por el local que tienen encima
        # (comparten algun vertice) o, si no hay ninguno, por su material
        vs = set(pts)
        for e, bp, *_ in buildings:
            t = e["tags"]
            if t.get("name") and vs & set(bp):
                n = t.get("name:es") or t["name"]
                for art, de in (("La ", "de la "), ("Las ", "de las "), ("Los ", "de los "), ("El ", "del ")):
                    if n.startswith(art):
                        return "Muelle " + de + n[len(art):]
                return "Muelle de " + n
        return "Muelle de madera" if ae["tags"].get("surface") == "wood" else "Muelle"

    def line_band(pts, hw):
        # contorno de una linea con ancho 2*hw (como thick_line): lado izquierdo de ida, derecho de vuelta,
        # alargado hw en las puntas
        left, right = [], []
        last = len(pts) - 1
        for i, (x, y) in enumerate(pts):
            (ax, ay), (bx, by) = pts[max(i - 1, 0)], pts[min(i + 1, last)]
            dx, dy = bx - ax, by - ay
            n = math.hypot(dx, dy) or 1.0
            ux, uy = dx / n * hw, dy / n * hw
            s = -1 if i == 0 else 1 if i == last else 0
            left.append((x - uy + s * ux, y + ux + s * uy))
            right.append((x + uy + s * ux, y - ux + s * uy))
        return left + right[::-1] + [left[0]]

    walkable = []  # pasto y plazas: donde la gente pasea
    for _, pts, color, ae, lvl in areas:
        if color in (GRASS, PLAZA, BEACH):
            walkable.append(pts)
        name = ae.get("tags", {}).get("name")
        if not name and color == PIER:
            name = pier_name(ae, pts)
        if name and color in (GRASS, PLAZA, PITCH, WATER, BEACH, PIER):
            pk = {"id": ae["id"], "name": name, "p": flat(pts[:-1]),
                  "t": {k: ae["tags"][k] for k in KEEP if k in ae["tags"]}}
            if lvl == "L":
                pk["z"] = LOW_Z
            scene["parks"].append(pk)
    # las piletas: el visor les pone chorros animados encima del agua que dibuja este script
    scene["fountains"] = []
    for _, pts, color, ae, lvl in areas:
        if ae.get("tags", {}).get("amenity") == "fountain":
            fo = {"id": ae["id"], "p": flat(pts[:-1])}
            if lvl == "L":
                fo["z"] = LOW_Z
            scene["fountains"].append(fo)
    # las estaciones del Metropolitano: los modulos (edificios entre las calzadas de la zanja) agrupados
    # en estaciones; el visor hace parar ahi a los articulados
    mods = []
    for b in scene["buildings"]:
        if b["id"] in ZANJA_BLDS:
            n = len(b["p"]) // 2
            mods.append([b["id"], round(sum(b["p"][0::2]) / n, 1), round(sum(b["p"][1::2]) / n, 1),
                         (b.get("t") or {}).get("name", "")])
    groups = []
    for m in mods:  # junta los modulos a menos de 150 m de alguno del grupo
        near = [g for g in groups if any(math.hypot(m[1] - o[1], m[2] - o[2]) < 150 for o in g)]
        for g in near:
            groups.remove(g)
        groups.append(sum(near, []) + [m])
    scene["metro"] = []
    for g in sorted(groups, key=lambda g: -min(o[2] for o in g)):  # de norte a sur
        name = next((o[3].replace("Estación ", "") for o in g if o[3]), "") or next(
            (STATION_NAMES[o[0]] for o in g if o[0] in STATION_NAMES), "")
        scene["metro"].append({"name": name, "mods": [o[:3] for o in sorted(g, key=lambda o: -o[2])]})
    if EST and ESTADIO_PITCH in WAYS:
        # el estadio para el visor, que anima un partido en la cancha: la cancha (centro, eje largo, medio largo
        # y medio ancho), los anillos de las gradas con su altura y el techo. Con esto prueba que tapa a cada
        # jugador; el estadio de scene["buildings"] es un bloque macizo de 34 m y los esconderia a todos
        pcx, pcy, pax, pay, _, _, phl, phw = estadio_pitch()
        rings, zs = estadio_geo(*EST)
        roof_in, roof_out = estadio_roof_rings(*EST)
        scene["estadio"] = {"id": EST[0]["id"], "pitch": [round(pcx, 2), round(pcy, 2), round(pax, 5), round(pay, 5),
                                                          round(phl, 2), round(phw, 2)],
                            "rings": [flat(r) for r in rings], "zs": [round(z, 2) for z in zs],
                            "roof": [flat(roof_in), flat(roof_out)], "roof_z": ESTADIO_ROOF_Z,
                            "palco": len(rings) - 2}  # el escalon del pasillo de arriba: ahi no se sienta nadie
    for ae in ELEMENTS:  # muelles que en OSM son una linea: la misma franja de 3 m que dibuja thick_line
        t = ae.get("tags", {})
        if ae["type"] != "way" or t.get("man_made") != "pier" or closed(geom(ae)) or len(geom(ae)) < 2:
            continue
        band = line_band(geom(ae), 1.5)
        pk = {"id": ae["id"], "name": t.get("name") or pier_name(ae, geom(ae)), "p": flat(band[:-1]),
              "t": {k: t[k] for k in KEEP if k in t}}
        if level_of(*centroid(band)) == "L":
            pk["z"] = LOW_Z
        scene["parks"].append(pk)
    for e in ELEMENTS:
        t = e.get("tags", {})
        hw = t.get("highway")
        if e["type"] != "way" or not hw or t.get("area") == "yes":
            continue
        pts = geom(e)
        if len(pts) < 2 or e["id"] not in WAY_Z:
            continue
        # solo lo que cae dentro del mapa, con la altura de cada punto (las bajadas van en pendiente)
        for run in clip_line([(x, y, z) for (x, y), z in zip(pts, WAY_Z[e["id"]])]):
            p2 = [(x, y) for x, y, _ in run]
            item = {"p": flat(p2)}
            if any(abs(z) > 0.01 for _, _, z in run):
                item["z"] = [round(z, 1) for _, _, z in run]
            if hw in LANE_ROADS:
                ow = t.get("oneway")
                ow = -1 if ow == "-1" else 1 if ow in ("yes", "1", "true") or hw.startswith("motorway") \
                    or t.get("junction") in ("roundabout", "circular") else 0
                item.update({"w": ROAD_W.get(hw, 6), "hw": hw, "ow": ow, "n": t.get("name", "")})
                if e["id"] in BUS_LANE_IDS:
                    item["bl"] = BUS_LANE_W  # carril exclusivo de buses a la derecha
                scene["roads"].append(item)
            elif hw in PATH_W and hw not in ("cycleway", "corridor"):
                if HUACA_BASE_W and any(pip(x, y, HUACA_BASE_W) for x, y in p2):
                    print("senda sobre la Huaca, fuera:", e["id"], len(p2), file=sys.stderr)
                    continue  # los caminos de la visita guiada: no hay peatones caminando dentro de la piramide
                item["pk"] = any(pip(x, y, a) for x, y in p2 for a in walkable)
                scene["walks"].append(item)
    for x, y, tid, lvl in trees:
        r, h, _ = tree_dims(tid)
        scene["trees"].append([round(x, 2), round(y, 2), round(r, 2), round(h, 2), round(TREE_Z.get(tid, LZ[lvl]), 1)])
    scene["terrain"]["sea"] = sea_live()
    with open(f"{OUT}/scene.json", "w", encoding="utf-8") as f:
        json.dump(scene, f, ensure_ascii=False, separators=(",", ":"))
print(f"{len(buildings)} edificios, {len(trees)} arboles; mapa {BW}x{BH}, cuadros {TW}x{TH}")

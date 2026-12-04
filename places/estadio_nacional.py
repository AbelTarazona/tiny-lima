"""El Estadio Nacional (zona cercado, ver zonas.py): el tazon de tribunas, su fachada y techo, la torre Miguel
Dasso y la Antorcha, su sombra y su piso, y lo que el visor necesita para el partido.

No es una ficha de lugares/ (es una relacion, usa partes de OSM y cambia el orden de dibujo): motor.py lo
llama por nombre (est.X) en cada punto donde hace falta, y todo es un no-op si el estadio no esta en el mapa.
"""
import functools
import math

import engine as motor


# ---- el Estadio Nacional (zona cercado, ver zonas.py) ----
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
EST_SKIN, EST_SKIN_RED, EST_BASE = (112, 114, 122), (156, 40, 46), (206, 204, 198)
EST_CONC, EST_HOLE, EST_GATE = (186, 182, 174), (58, 60, 66), (62, 64, 70)
EST_TREAD, EST_SEAT, EST_RISER = (150, 152, 158), (128, 130, 136), (112, 114, 120)
EST_MAROON, EST_PALE, EST_AISLE = (132, 44, 62), (214, 210, 212), (204, 168, 72)
EST_TOPC, EST_GLASS, EST_RED = (150, 148, 144), (110, 160, 190), (176, 40, 44)
EST_ROOF, EST_APRON, EST_TRACK = (240, 240, 236), (78, 106, 150), (56, 92, 156)
EST_TORRE, EST_LINE, EST_ANT, EST_BRONZE = (184, 46, 42), (238, 238, 228), (204, 198, 186), (150, 132, 104)


def is_estadio(e):
    return e["type"] == "relation" and e["id"] == ESTADIO_ID


# el estadio y lo que esta parado encima de sus tribunas (la torre Miguel Dasso): eso se dibuja despues del
# estadio y desde el borde de arriba; los arboles y autos que caen dentro del anillo no se dibujan
_EST_GEO = {}


def estadio_iniciar(buildings):
    """EST (el estadio y su planta, o None si no esta en el mapa), las dos torres y lo que esta sobre las tribunas."""
    EST = next(((e, pts) for e, pts, *_ in buildings if is_estadio(e)), None)
    # Las dos torres (Dasso y la Antorcha) estan en muescas de la fachada: van en su orden de siempre, y si les
    # toca antes que el estadio se dibuja otra vez despues lo que sobresale del techo (ver estadio_top)
    EST_TALL = {ESTADIO_TORRE, ESTADIO_ANTORCHA}
    ON_ESTADIO = {e["id"] for e, pts, h, cx, cy, lvl in buildings
                  if EST and not is_estadio(e) and e["id"] not in EST_TALL and motor.pip(cx, cy, EST[1])}
    return EST, EST_TALL, ON_ESTADIO


def estadio_preparar(e, t):
    """Las etiquetas del estadio: el nombre esta en el sports_centre; la altura (34 m) sale de GEM-15, no del height."""
    nw = motor.WAYS.get(ESTADIO_NAME_WAY, {}).get("tags", {})
    tt = {k: v for k, v in t.items() if k not in ("height", "min_height")}
    tt.update({k: nw[k] for k in ("name", "name:es", "website") if k in nw}, building="stadium")
    return dict(e, tags=tt)


def estadio_ordenar(objects):
    """Lo que esta sobre las tribunas va justo despues del estadio; arboles y autos dentro del anillo, fuera."""
    _ek = next(o[0] for o in objects if o[1] == "b" and is_estadio(o[2][0]))
    objects = [(_ek - 0.01, k, dt) if k == "b" and dt[0]["id"] in motor.ON_ESTADIO else (dk, k, dt) for dk, k, dt in objects
               if k == "b" or not motor.pip(dt[0], dt[1], motor.EST[1])]
    objects += [(_ek - 0.02, "top", dt) for dk, k, dt in objects if k == "b" and dt[0]["id"] in motor.EST_TALL and dk > _ek]
    return objects


def estadio_top(e, pts, h):
    """Lo de una torre del estadio que asoma sobre el techo, que se dibujo despues que ella."""
    if e["id"] == ESTADIO_TORRE:
        draw_estadio_torre(e, pts, estadio_torre_h(e, h), zmin=ESTADIO_ROOF_Z)
    else:
        draw_antorcha(e, pts, h, zmin=ESTADIO_ROOF_Z)


def estadio_escena_torre(b, e, pts, h):
    """La torre de Dasso en scene.json: el fuste y lo de arriba, sin ventanas de noche."""
    th = estadio_torre_h(e, h)
    b["h"], b["nave"] = round(th, 1), ESTADIO_TORRE_Z
    b["x"] = [{"p": motor.flat(pts[:-1]), "z0": 0, "z1": ESTADIO_TORRE_Z}] + [
        dict(q, p=motor.flat(q["p"]), z0=max(q["z0"], ESTADIO_TORRE_Z)) for q in motor.parts_of(e, pts)]


def estadio_escena(scene):
    """El estadio para el visor, que anima un partido en la cancha: la cancha (centro, eje largo, medio largo
    y medio ancho), los anillos de las gradas con su altura y el techo. Con esto prueba que tapa a cada
    jugador; el estadio de scene["buildings"] es un bloque macizo de 34 m y los esconderia a todos."""
    pcx, pcy, pax, pay, _, _, phl, phw = estadio_pitch()
    rings, zs = estadio_geo(*motor.EST)
    roof_in, roof_out = estadio_roof_rings(*motor.EST)
    scene["estadio"] = {"id": motor.EST[0]["id"], "pitch": [round(pcx, 2), round(pcy, 2), round(pax, 5), round(pay, 5),
                                                      round(phl, 2), round(phw, 2)],
                        "rings": [motor.flat(r) for r in rings], "zs": [round(z, 2) for z in zs],
                        "roof": [motor.flat(roof_in), motor.flat(roof_out)], "roof_z": ESTADIO_ROOF_Z,
                        "palco": len(rings) - 2}  # el escalon del pasillo de arriba: ahi no se sienta nadie


def estadio_torre_h(e, h):
    """La punta de la torre de Dasso: lo mas alto entre su altura y la de sus partes de OSM."""
    return max([h] + [q["z1"] for q in motor.PARTS.get(e["id"], ())])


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
    pp = motor.geom(motor.WAYS[ESTADIO_PITCH])[:4]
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
        hole, out = motor.holes_of(e)[0], pts[:-1]
        K = ESTADIO_STEPS + 1
        rings = [[] for _ in range(K + 1)]
        dirs, ros = [], []
        for i in range(144):
            a = 2 * math.pi * i / 144
            ux, uy = motor.rot(math.cos(a), math.sin(a))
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
    e, pts = motor.EST
    hole = motor.holes_of(e)[0]
    cx, cy, ax, ay, bx, by, hl, hw = estadio_pitch()
    Q = lambda u, v: (cx + ax * u + bx * v, cy + ay * u + by * v)  # noqa: E731

    def oval(r, st=42.195):  # una linea de la pista: dos rectas de 84.39 m y dos curvas de radio r
        uv = [(st + r * math.cos(t), r * math.sin(t)) for t in motor.np.linspace(-math.pi / 2, math.pi / 2, 17)]
        uv += [(-st + r * math.cos(t), r * math.sin(t)) for t in motor.np.linspace(math.pi / 2, 3 * math.pi / 2, 17)]
        return [Q(u, v) for u, v in uv]

    lay = gimg.copy()
    ld = motor.ImageDraw.Draw(lay)
    motor.poly_ground(hole, EST_APRON, d=ld)
    r_in, lane = 36.5, 1.22
    motor.poly_ground(oval(r_in + 8 * lane + 1.5), EST_TRACK, d=ld)
    for k in range(1, 8):  # las rayas entre carriles
        ld.line([motor.P(*p) for p in oval(r_in + k * lane) + oval(r_in + k * lane)[:1]], fill=motor.shade(EST_TRACK, 1.3), width=1)
    for r in (r_in, r_in + 8 * lane):
        ld.line([motor.P(*p) for p in oval(r) + oval(r)[:1]], fill=EST_LINE, width=1)
    motor.poly_ground(oval(r_in - 0.3), motor.shade(motor.PITCH, 0.97), d=ld)
    for k in range(10):  # el pasto cortado en franjas a lo ancho
        u0, u1 = -hl + 2 * hl * k / 10, -hl + 2 * hl * (k + 1) / 10
        motor.poly_ground([Q(u0, -hw), Q(u1, -hw), Q(u1, hw), Q(u0, hw)], motor.shade(motor.PITCH, 1.08 if k % 2 else 0.97), d=ld)

    def ln(*uv):
        ld.line([motor.P(*Q(u, v)) for u, v in uv], fill=EST_LINE, width=1)

    ln((-hl, -hw), (hl, -hw), (hl, hw), (-hl, hw), (-hl, -hw))
    ln((0, -hw), (0, hw))
    c = [(9.15 * math.cos(t), 9.15 * math.sin(t)) for t in motor.np.linspace(0, 2 * math.pi, 25)]
    ln(*c)
    for s in (-1, 1):
        g = s * hl
        ln((g, -20.16), (g - s * 16.5, -20.16), (g - s * 16.5, 20.16), (g, 20.16))  # el area grande
        ln((g, -9.16), (g - s * 5.5, -9.16), (g - s * 5.5, 9.16), (g, 9.16))  # el area chica
        ln((g, -3.66), (g + s * 1.5, -3.66), (g + s * 1.5, 3.66), (g, 3.66))  # el arco
    m = motor.Image.new("L", gimg.size, 0)
    motor.ImageDraw.Draw(m).polygon([motor.P(*p) for p in hole], fill=255)
    gimg.paste(lay, (0, 0), m)
    return gimg


def cast_estadio(e, pts, h):
    """La sombra del estadio: el anillo entero, menos el piso del hueco al que le llega el sol por encima
    de todas las gradas (el punto queda al sol si, subiendo hacia el sol, pasa por dentro de cada anillo)."""
    rings, zs = estadio_geo(e, pts)
    hole = motor.holes_of(e)[0]
    box = motor._bbox([motor.P(x, y) for x, y in hole])
    if box[2] <= box[0] or box[3] <= box[1]:  # el hueco cae fuera de la imagen (un --preview lejos del estadio)
        motor.cast(estadio_roof_rings(e, pts)[1] + estadio_roof_rings(e, pts)[1][:1], ESTADIO_ROOF_Z)
        return
    m = motor.Image.new("L", (box[2] - box[0], box[3] - box[1]), 0)
    motor.ImageDraw.Draw(m).polygon([(x - box[0], y - box[1]) for x, y in (motor.P(*p) for p in hole)], fill=255)
    for ring, z in list(zip(rings, zs)) + [(estadio_roof_rings(e, pts)[0], ESTADIO_ROOF_Z)]:
        m2 = motor.Image.new("L", m.size, 0)
        motor.ImageDraw.Draw(m2).polygon([(x - box[0], y - box[1]) for x, y in
                                    (motor.P(px + motor.SUN[0] * z, py + motor.SUN[1] * z) for px, py in ring)], fill=255)
        m = motor.ImageChops.darker(m, m2)
    was = motor.sd_img.crop(box)
    motor.cast(estadio_roof_rings(e, pts)[1] + estadio_roof_rings(e, pts)[1][:1], ESTADIO_ROOF_Z)
    motor.sd_img.paste(was, box[:2], m)


def estadio_facade(base, h):
    """La fachada del estadio como en las fotos: un zocalo claro con una puerta cada 32 m; encima, hasta
    ESTADIO_SKIN, la piel de chapa gris oscura, abombada (mas clara a media altura) y con costuras cada 30 m,
    salpicada de cuadros rojos de 2 x 0.9 m que bajan en escalera; arriba, la faja de concreto de los palcos
    con sus aberturas oscuras cada 6 m. Todo medido a lo largo del contorno, asi no depende de como OSM corto
    los tramos."""
    flips = motor.flip_set(base)
    n = len(base)
    s, at = 0.0, {}
    for i in range(n):  # el largo recorrido hasta cada vertice
        at[base[i]] = s
        s += math.hypot(base[(i + 1) % n][0] - base[i][0], base[(i + 1) % n][1] - base[i][1])
    TW, TH, ZB = 2.0, 0.9, 3.0
    rows = int((ESTADIO_SKIN - ZB - 1.0) / TH)
    for x1, y1, x2, y2, nx, ny, L in motor.visible_walls(base):
        f = 0.8 + 0.24 * motor.face(nx, ny)
        s0 = at.get((x1, y1), 0.0)
        ux, uy = (x2 - x1) / L, (y2 - y1) / L

        def pt(t):
            return x1 + ux * t, y1 + uy * t

        def every(step, fn):  # fn(t) en cada multiplo de step del contorno que cae en este tramo
            k = math.floor(s0 / step) + 1
            while k * step < s0 + L:
                fn(k * step - s0)
                k += 1

        motor.quad(x1, y1, x2, y2, 0, ZB, motor.shade(EST_BASE, f))
        every(32.0, lambda t: 2.5 < t < L - 2.5 and motor.quad(*pt(t - 2), *pt(t + 2), 0, 2.6, EST_GATE))
        for b in range(int(ESTADIO_SKIN - ZB)):  # la chapa en fajas de 1 m: abombada
            m = (b + 0.5) / (ESTADIO_SKIN - ZB)
            motor.quad(x1, y1, x2, y2, ZB + b, ZB + b + 1, motor.shade(EST_SKIN, f * (0.8 + 0.26 * math.sin(math.pi * m))))
        for c in range(math.floor(s0 / TW), math.ceil((s0 + L) / TW)):
            ta, tb = max(0.0, c * TW - s0), min(L, (c + 1) * TW - s0)
            if tb - ta < 0.4:
                continue
            for r in range(rows):  # los rojos: en chorros que corren una columna cada tres filas
                if (c + r // 3) % 19 < 3 and motor._est_hash(c, r) < 0.55:
                    za = ZB + 1.0 + r * TH
                    m = (za - ZB) / (ESTADIO_SKIN - ZB)
                    motor.quad(*pt(ta), *pt(tb), za, za + TH * 0.8, motor.shade(EST_SKIN_RED, f * (0.84 + 0.2 * math.sin(math.pi * m))))
        every(30.0, lambda t: motor.d.line([motor.P(*pt(t), ZB), motor.P(*pt(t), ESTADIO_SKIN)], fill=motor.shade(EST_SKIN, f * 0.62), width=1))
        motor.quad(x1, y1, x2, y2, ESTADIO_SKIN, h, motor.shade(EST_CONC, f))
        every(6.0, lambda t: 2.4 < t < L - 2.4 and motor.quad(*pt(t - 2.1), *pt(t + 2.1), ESTADIO_SKIN + 1.5, ESTADIO_SKIN + 5.0, EST_HOLE))
        motor.d.line([motor.P(x1, y1, ESTADIO_SKIN), motor.P(x2, y2, ESTADIO_SKIN)], fill=motor.shade(EST_SKIN, f * 0.6), width=1)
        for vx, vy in ((x1, y1), (x2, y2)):
            if (vx, vy) in flips:
                motor.d.line([motor.P(vx, vy, 0), motor.P(vx, vy, h)], fill=motor.deep(EST_SKIN), width=1)


def estadio_roof(e, pts):
    """El techo: un anillo de paños de membrana blanca, uno por rayo, alternando dos blancos (las costillas
    entre paño y paño), con su canto afuera (vuela sobre la fachada) y adentro (el borde que se ve desde el
    lado de la camara, de cara a la cancha), y encima una fila de mastiles con sus tensores. Lo que hay debajo
    del borde de adentro sigue a la vista."""
    rin, rout = estadio_roof_rings(e, pts)
    z = ESTADIO_ROOF_Z
    n = len(rin)
    box = motor._bbox([motor.P(x, y, zz) for x, y in rout for zz in (0, z + 5)])
    below = motor.img.crop(box)
    for x1, y1, x2, y2, nx, ny, L in motor.visible_walls(rout):  # el canto de afuera, desde la fachada
        motor.quad(x1, y1, x2, y2, z - 1.6, z, motor.shade(EST_ROOF, 0.8 + 0.2 * motor.face(nx, ny)))
    for i in range(n):
        a, b2, c, dd = rout[i], rout[(i + 1) % n], rin[(i + 1) % n], rin[i]
        col = motor.shade(EST_ROOF, 1.0 if i % 2 else 0.93)
        motor.d.polygon([motor.P(x, y, z) for x, y in (a, b2, c, dd)], fill=col)
        motor.d.line([motor.P(*a, z), motor.P(*dd, z)], fill=motor.shade(EST_ROOF, 0.82), width=1)  # la costilla
    mouth = motor.Image.new("L", below.size, 0)
    motor.ImageDraw.Draw(mouth).polygon([(x - box[0], y - box[1]) for x, y in (motor.P(px, py, z) for px, py in rin)], fill=255)
    motor.img.paste(below, box[:2], mouth)
    for x1, y1, x2, y2, nx, ny, L in motor.visible_walls(rin[::-1]):  # el canto de adentro, del lado del fondo
        motor.quad(x1, y1, x2, y2, z - 1.2, z, motor.shade(EST_ROOF, 0.78 + 0.2 * motor.face(nx, ny)))
    rp = [motor.P(x, y, z) for x, y in rin]
    motor.d.line(rp + rp[:1], fill=motor.shade(EST_ROOF, 0.7), width=1)
    mast = motor.shade(EST_ROOF, 0.72)
    for i in range(0, n, 3):  # los mastiles, cerca del borde de afuera, con un tensor a cada lado
        (ox, oy), (ix, iy) = rout[i], rin[i]
        mx, my = ox + (ix - ox) * 0.3, oy + (iy - oy) * 0.3
        motor.d.line([motor.P(mx, my, z), motor.P(mx, my, z + 4.5)], fill=mast, width=1)
        motor.d.line([motor.P(ox, oy, z), motor.P(mx, my, z + 4.5), motor.P(ox + (ix - ox) * 0.75, oy + (iy - oy) * 0.75, z)], fill=mast, width=1)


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
    tw = next((motor.centroid(p) for b, p, *_ in motor.buildings if b["id"] == ESTADIO_TORRE), None)
    north = [False] * n
    if tw:
        tx, ty = tw[0] - cx, tw[1] - cy
        for i, (x, y) in enumerate(rings[0]):
            north[i] = ((x - cx) * tx + (y - cy) * ty) > 0.6 * math.hypot(x - cx, y - cy) * math.hypot(tx, ty)
    base = pts[:-1]
    box = motor._bbox([motor.P(x, y, z) for x, y in base for z in (0, h)])
    if box[2] <= box[0] or box[3] <= box[1]:  # fuera de la imagen (un --preview lejos del estadio)
        return
    before = motor.img.crop(box)
    estadio_facade(base, h)
    motor.d.polygon([motor.P(x, y, h) for x, y in base], fill=EST_TOPC)
    cum = None
    for j in range(K, -1, -1):
        ring = rings[j][::-1]  # horario: visible_walls da las contrahuellas del fondo
        mouth = motor.Image.new("L", before.size, 0)
        motor.ImageDraw.Draw(mouth).polygon([(x - box[0], y - box[1]) for x, y in (motor.P(px, py, zs[j]) for px, py in ring)], fill=255)
        if cum is not None:
            mouth = motor.ImageChops.darker(mouth, cum)
        solid = motor.img.crop(box)
        if j == 0:
            motor.img.paste(before, box[:2])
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
                motor.d.polygon([motor.P(x, y, zf) for x, y in (out[i], out[i2], inn[i2], inn[i])], fill=col)
                if j < K:  # una fila de asientos
                    motor.d.line([motor.P(*_lerp(inn[i], out[i], 0.5), zf), motor.P(*_lerp(inn[i2], out[i2], 0.5), zf)], fill=motor.shade(col, 0.86), width=1)
            if j < K:
                for i in range(0, n, 6):  # los pasillos amarillos que bajan
                    motor.d.line([motor.P(*inn[i], zf), motor.P(*out[i], zf)], fill=EST_AISLE, width=1)
                if j in (4, 8):  # los vomitorios
                    for i in range(3, n, 12):
                        i2 = (i + 1) % n
                        q = [motor.P(*_lerp(inn[k], out[k], t), zf) for k, t in ((i, 0.15), (i2, 0.15), (i2, 0.9), (i, 0.9))]
                        motor.d.polygon(q, fill=EST_HOLE, outline=EST_RED)
        for x1, y1, x2, y2, nx, ny, L in motor.visible_walls(ring):
            f = motor.face(nx, ny)
            if j == K:  # la pared de los palcos
                zr = zf + ESTADIO_RED_H
                motor.quad(x1, y1, x2, y2, zf, zr, motor.shade(EST_RED, 0.82 + 0.22 * f))
                motor.quad(x1, y1, x2, y2, zr, zs[j], motor.shade(EST_GLASS, 0.78 + 0.3 * f))
                zz = zr + 3.0
                while zz < zs[j] - 0.5:  # las losas de cada piso de palcos
                    motor.d.line([motor.P(x1, y1, zz), motor.P(x2, y2, zz)], fill=EST_LINE, width=1)
                    zz += 3.0
            else:
                motor.quad(x1, y1, x2, y2, zf, zs[j], motor.shade(EST_RISER, 0.85 + 0.2 * f))
        well = motor.img.crop(box)
        motor.img.paste(solid, box[:2])
        motor.img.paste(well, box[:2], mouth)
        cum = mouth
    estadio_roof(e, pts)


def _prism_from(zmin, p, z0, z1, col):
    """draw_prism solo de lo que queda por encima de zmin."""
    if z1 > zmin:
        motor.draw_prism(p, max(z0, zmin), z1, col)


def draw_estadio_torre(e, pts, h, zmin=0.0):
    """La torre Miguel Dasso, en la muesca de la cabecera norte: el fuste rojo de toda la planta hasta
    ESTADIO_TORRE_Z, despues la parte mas angosta de OSM, un mirador de vidrio y un remate rojo, y arriba
    el asta con la bandera del Peru."""
    p = pts[:-1]
    qs = sorted(motor.PARTS.get(e["id"], ()), key=lambda q: -abs(motor.signed_area(q["p"] + q["p"][:1])))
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
    fx, fy = motor.centroid(tp + tp[:1])
    zf = top + 6.0
    motor.d.line([motor.P(fx, fy, top), motor.P(fx, fy, zf)], fill=(220, 220, 220), width=1)
    for k, col in enumerate((EST_TORRE, (240, 240, 240), EST_TORRE)):  # la bandera, rojo-blanco-rojo
        a, b = 0.8 * k, 0.8 * (k + 1)
        motor.d.polygon([motor.P(fx + a, fy, zf), motor.P(fx + b, fy, zf), motor.P(fx + b, fy, zf - 1.6), motor.P(fx + a, fy, zf - 1.6)], fill=col)


def draw_antorcha(e, pts, h, zmin=0.0):
    """La Antorcha de la cabecera sur: un tambor de concreto claro con un balcon de vidrio arriba, una
    columna mas angosta (su parte de OSM) y la corona de petalos de metal (las otras partes, de punta)."""
    p = pts[:-1]
    draw_prism = functools.partial(_prism_from, zmin)  # noqa: F811
    draw_prism(p, 0.0, max(h - 3.0, 1.0), EST_ANT)
    draw_prism(p, max(h - 3.0, 1.0), h, EST_GLASS)
    qs = motor.PARTS.get(e["id"], ())
    for q in sorted((q for q in qs if q["z0"] < h + 1), key=lambda q: q["z0"]):  # la columna
        draw_prism(q["p"], max(h, q["z0"]), q["z1"], EST_ANT)
    for q in sorted((q for q in qs if q["z0"] >= h + 1), key=lambda q: -sum(motor.centroid(q["p"] + q["p"][:1]))):
        if q["z1"] > zmin:
            motor.draw_spire(q["p"], q["z0"], q["z1"], EST_BRONZE)  # los petalos, de atras hacia adelante

"""La Plaza de Armas de Lima y lo que la rodea, dibujado a mano: la Catedral con sus dos torres, el
Palacio de Gobierno con su reja y su bandera, el Palacio Arzobispal y la Municipalidad y el Club de la Union
con sus balcones de cajon. La pileta y los jardines de la plaza salen de OSM (el agua la pinta el suelo y
los chorros los anima el visor): una pileta de bronce dibujada aqui seria un edificio en scene.json y
taparia los chorros.

Las plantas son las de OSM; donde va lo que se dibuja encima (torres, portada, cupulas, balcones) se da en
metros desde el centro de la pileta (x este, y norte, sin girar), sacado de esas plantas y de las de sus
partes de OSM (las torres, las cupulas, las alas del Palacio). Las alturas son a ojo, por la proporcion en
las fotos: las partes de OSM dejan las torres de la Catedral en 26 m y GEM-15 da 22 m en su planta (sus
pixeles de 15 m mezclan las torres con la nave), pero en las fotos las torres doblan la nave; el Palacio
(GEM-15: 18 m) y las casonas si siguen a OSM y GEM-15."""
import math

import engine as motor


CATEDRAL, PALACIO, MUNICIPALIDAD = "r8531715", "r8052132", "r6024025"
ARZOBISPAL, CLUB_UNION = 435559310, 298367742

PLAZA = (-12.045960705, -77.03056206)  # el centro de la pileta

# colores
OCRE = (226, 200, 140)  # la Catedral
PIEDRA = (214, 204, 182)  # la portada y los cuerpos de las torres
PIZARRA = (92, 100, 112)  # chapiteles y mansardas
AMARILLO = (232, 208, 106)  # la Municipalidad y el Club de la Union
CREMA = (240, 228, 200)  # el Arzobispal
GRIS_PALACIO = (222, 218, 206)
MADERA = (92, 58, 36)  # los balcones de cajon
OSCURO = (52, 44, 40)  # vanos: puertas, arcos, campanas
AZOTEA = (182, 174, 160)  # los techos planos de barro y caña
AZOTEA_CATEDRAL = (200, 190, 166)
REJA = (40, 42, 46)

# la Catedral
NAVE_H = 15.0
TORRE_CUERPO, TORRE_CAMPANAS, TORRE_PUNTA = 18.5, 25.5, 33.5
PORTADA_H = 21.0
TORRE_N = [(65.9, -44.9), (71.6, -35.8), (82.4, -42.3), (76.6, -52.1)]
TORRE_S = [(38.3, -85.2), (48.9, -92.5), (56.7, -81.9), (45.7, -74.4)]
PORTADA = [(45.7, -74.4), (65.9, -44.9)]  # la fachada entre las torres, de sur a norte
CUPULAS = [(66, -68, 4.5), (75, -73, 5), (84, -79, 5), (66, -56, 3.5), (60, -78, 4.5), (52, -73, 3.5), (68, -84, 3.5),
           (78, -89, 4), (94, -85, 5.5), (75, -60, 3.5), (60, -65, 4.5), (93, -70, 3.5), (84, -64, 3.5), (100, -75, 3.5),
           (113, -83, 3.5), (101, -106, 3.5), (118, -103, 3.5), (126, -107, 3.5), (133, -112, 3.5), (111, -113, 4),
           (119, -118, 4), (125, -90, 4), (134, -96, 4), (141, -101, 4)]

# el Palacio de Gobierno
PALACIO_H, ATICO_H = 17.5, 21.5
ATICO = (68.3, 104.3, 22.0, 7.0)  # centro, largo (a lo largo de la fachada) y ancho
FACHADA_U = (0.816, -0.577)  # la fachada principal, de oeste a este
MANSARDAS = [(0.0, 89.0), (84.0, 38.0)]  # las cupulas de las puntas de las alas
REJA_A, REJA_B = (3.0, 86.0), (81.0, 41.5)  # la reja del Patio de Honor, de ala a ala

MUNI_H, CLUB_H, ARZ_H = 18.0, 18.0, 12.0


def M(x, y):
    """Un punto en metros desde el centro de la pileta (sin girar) en las coordenadas giradas de la vista."""
    wx, wy = motor.to_w(*PLAZA)
    return motor.rot(wx + x, wy + y)


def V(x, y):
    """Una direccion del mundo (sin girar), unitaria y girada."""
    n = math.hypot(x, y)
    return motor.rot(x / n, y / n)


def ccw(ps):
    """Planta antihoraria sin repetir el primer punto, en coordenadas giradas."""
    q = [M(x, y) for x, y in ps]
    return q if motor.signed_area(q + q[:1]) > 0 else q[::-1]


def toward_plaza(x1, y1, x2, y2, nx, ny):
    """La pared mira a la plaza: su normal apunta hacia la pileta (a menos de ~55 grados)."""
    px, py = M(0, 0)
    mx, my = (x1 + x2) / 2 - px, (y1 + y2) / 2 - py
    dist = math.hypot(mx, my) or 1
    return -(mx * nx + my * ny) / dist > 0.55


def body(e, pts, h, facade, roof):
    """El cuerpo de la planta entera, sin ventanas sorteadas (las pone cada ficha)."""
    if motor.holes_of(e):
        motor.draw_patios(e, pts, h, 0.0, facade=facade, roof=roof, plain=True)
    else:
        motor.draw_building(e, pts, h, facade=facade, roof=roof, plain=True)


def cornisa(pts, z, color):
    """Una linea de cornisa sobre las paredes visibles."""
    for x1, y1, x2, y2, nx, ny, L in motor.visible_walls(pts):
        motor.d.line([motor.P(x1, y1, z), motor.P(x2, y2, z)], fill=motor.shade(color, 0.6 + 0.15 * motor.face(nx, ny)), width=1)


def ventanas(x1, y1, x2, y2, nx, ny, L, zs, step=4.0, skip=()):
    """Ventanas altas (rayas verticales) cada step metros, en cada piso de zs = [(z0, z1)].
    skip: tramos (a, b) de la pared, en fraccion de su largo, donde no van (balcones, portadas)."""
    col = motor.shade(motor.WIN_DAY, 0.75 + 0.15 * motor.face(nx, ny))
    n = int(L / step)
    for i in range(n):
        t = (i + 0.5) / n
        if any(a - 0.02 <= t <= b + 0.02 for a, b in skip):
            continue
        wx, wy = x1 + (x2 - x1) * t, y1 + (y2 - y1) * t
        for z0, z1 in zs:
            motor.d.line([motor.P(wx, wy, z0), motor.P(wx, wy, z1)], fill=col, width=1)


def balcon(x1, y1, x2, y2, nx, ny, a, b, z0, z1, depth=1.2):
    """Un balcon de cajon: una caja de madera oscura colgada de la pared entre las fracciones a y b de su
    largo, de z0 a z1, con el panel de abajo mas oscuro, la celosia en rayas claras y su tejadillo."""
    ax, ay = x1 + (x2 - x1) * a, y1 + (y2 - y1) * a
    bx, by = x1 + (x2 - x1) * b, y1 + (y2 - y1) * b
    dx, dy = nx * depth, ny * depth
    box = [(ax, ay), (ax + dx, ay + dy), (bx + dx, by + dy), (bx, by)]
    motor.draw_prism(box, z0, z1, MADERA, top=motor.shade(MADERA, 0.8), outline=True)
    zp = z0 + (z1 - z0) * 0.35
    for wx1, wy1, wx2, wy2, wnx, wny, WL in motor.visible_walls(box):
        k = 0.74 + 0.18 * motor.face(wnx, wny)
        motor.quad(wx1, wy1, wx2, wy2, z0, zp, motor.shade(MADERA, k * 0.72))  # el panel tallado de abajo
        motor.d.line([motor.P(wx1, wy1, zp), motor.P(wx2, wy2, zp)], fill=motor.shade(MADERA, k * 1.35), width=1)
        for px, py in motor.along(wx1, wy1, wx2, wy2, WL, 1.0):  # la celosia
            motor.d.line([motor.P(px, py, zp + 0.5), motor.P(px, py, z1 - 0.4)], fill=motor.shade(MADERA, k * 1.5), width=1)
    # el tejadillo, un poco mas ancho
    ex, ey = (bx - ax), (by - ay)
    el = math.hypot(ex, ey) or 1
    ox, oy = ex / el * 0.3, ey / el * 0.3
    roof = [(ax - ox, ay - oy), (ax - ox + dx * 1.25, ay - oy + dy * 1.25), (bx + ox + dx * 1.25, by + oy + dy * 1.25), (bx + ox, by + oy)]
    motor.draw_prism(roof, z1, z1 + 0.35, motor.shade(MADERA, 0.7), outline=True)


def arcos(x1, y1, x2, y2, nx, ny, L, z1, step=4.5, a=0.0, b=1.0):
    """Los portales de la planta baja: arcos oscuros cada step metros entre las fracciones a y b."""
    col = motor.shade(OSCURO, 0.9 + 0.2 * motor.face(nx, ny))
    n = int(L * (b - a) / step)
    for i in range(n):
        t0, t1 = a + (b - a) * (i + 0.2) / n, a + (b - a) * (i + 0.8) / n
        ux, uy = x1 + (x2 - x1) * t0, y1 + (y2 - y1) * t0
        vx, vy = x1 + (x2 - x1) * t1, y1 + (y2 - y1) * t1
        mx, my = (ux + vx) / 2, (uy + vy) / 2
        motor.d.polygon([motor.P(ux, uy, 0), motor.P(vx, vy, 0), motor.P(vx, vy, z1 * 0.75), motor.P(mx, my, z1), motor.P(ux, uy, z1 * 0.75)], fill=col)


def dome(cx, cy, r, z, color, lantern=True):
    """Una cupula: un tambor bajo y la media naranja dibujada en la pantalla (la base en elipse y la
    curva de arriba), con su lado al sol mas claro, y la linterna."""
    motor.draw_prism(motor.ngon(cx, cy, r, 12), z, z + 1.0, motor.shade(color, 1.04), outline=True)
    bx, by = motor.P(cx, cy, z + 1.0)
    a = r * motor.S * math.sqrt(2)  # semiejes de la base en la pantalla
    b = a / 2
    hz = r * motor.SZ * 0.95
    n = 18
    low = [(bx + a * math.cos(math.pi * i / n), by + b * math.sin(math.pi * i / n)) for i in range(n + 1)]
    up = [(bx - a * math.cos(math.pi * i / n), by - (hz + b * 0.2) * math.sin(math.pi * i / n)) for i in range(n + 1)]
    motor.d.polygon(low + up, fill=motor.shade(color, 0.8), outline=motor.deep(color))
    sx, sy = motor.SUN[0], motor.SUN[1]  # el lado al sol: contra la sombra
    hx, hy = (-sx + sy) * motor.S, (sx + sy) * motor.S / 2
    hn = math.hypot(hx, hy) or 1
    ox, oy = hx / hn * a * 0.25, hy / hn * b * 0.3 - hz * 0.25
    motor.d.ellipse([bx + ox - a * 0.62, by + oy - hz * 0.62, bx + ox + a * 0.62, by + oy + hz * 0.45], fill=motor.shade(color, 0.98))
    motor.d.ellipse([bx + ox * 1.6 - a * 0.25, by + oy * 1.4 - hz * 0.3, bx + ox * 1.6 + a * 0.25, by + oy * 1.4 + hz * 0.15], fill=motor.shade(color, 1.06))
    top = z + 1.0 + (hz + b * 0.2) / motor.SZ
    if lantern:
        motor.draw_prism(motor.ngon(cx, cy, max(r * 0.22, 0.6), 6), top - 0.3, top + 1.2, PIEDRA, outline=True)
        p = motor.P(cx, cy, top + 1.2)
        motor.d.line([p, (p[0], p[1] - 3)], fill=(60, 60, 64), width=1)


def shrink(ps, k):
    cx, cy = motor.centroid(ps + ps[:1])
    return [(cx + (x - cx) * k, cy + (y - cy) * k) for x, y in ps]


# ---------------------------------------------------------------- la Catedral

def catedral_piezas():
    """Torres (cuerpo, campanario y chapitel) y la portada entre ellas, en coordenadas giradas."""
    torres = [ccw(TORRE_N), ccw(TORRE_S)]
    campanarios = [shrink(t, 0.82) for t in torres]
    chapiteles = []
    for t in torres:
        cx, cy = motor.centroid(t + t[:1])
        chapiteles.append(motor.ngon(cx, cy, 3.9, 8, math.pi / 8))
    (sx, sy), (nx_, ny_) = PORTADA
    ux, uy = nx_ - sx, ny_ - sy
    L = math.hypot(ux, uy)
    inx, iny = uy / L * 3.5, -ux / L * 3.5  # hacia adentro de la nave (la normal de afuera es (-uy, ux))
    portada = ccw([(sx, sy), (nx_, ny_), (nx_ + inx, ny_ + iny), (sx + inx, sy + iny)])
    return torres, campanarios, chapiteles, portada


def draw_torre(t, c, s):
    motor.draw_prism(t, 0.0, TORRE_CUERPO, OCRE, top=motor.shade(PIEDRA, 0.9), outline=True)
    for x1, y1, x2, y2, nx, ny, L in motor.visible_walls(t):
        ventanas(x1, y1, x2, y2, nx, ny, L, [(7.5, 10.0), (13.0, 15.5)], step=5.5)
        for z in (6.0, 11.5, TORRE_CUERPO - 0.6):
            motor.d.line([motor.P(x1, y1, z), motor.P(x2, y2, z)], fill=motor.shade(PIEDRA, 0.75 + 0.15 * motor.face(nx, ny)), width=1)
    motor.draw_prism(c, TORRE_CUERPO, TORRE_CAMPANAS, PIEDRA, outline=True)
    for x1, y1, x2, y2, nx, ny, L in motor.visible_walls(c):  # los vanos de las campanas
        for a, b in ((0.14, 0.42), (0.58, 0.86)):
            ux, uy = x1 + (x2 - x1) * a, y1 + (y2 - y1) * a
            vx, vy = x1 + (x2 - x1) * b, y1 + (y2 - y1) * b
            mx, my = (ux + vx) / 2, (uy + vy) / 2
            z0, z1 = TORRE_CUERPO + 0.8, TORRE_CAMPANAS - 0.8
            motor.d.polygon([motor.P(ux, uy, z0), motor.P(vx, vy, z0), motor.P(vx, vy, z1 - 1.0), motor.P(mx, my, z1), motor.P(ux, uy, z1 - 1.0)], fill=OSCURO)
    motor.draw_prism(shrink(c, 1.06), TORRE_CAMPANAS, TORRE_CAMPANAS + 0.5, PIEDRA, outline=True)  # la cornisa
    motor.draw_spire(s, TORRE_CAMPANAS + 0.5, TORRE_PUNTA, PIZARRA)


def draw_portada(p):
    motor.draw_prism(p, 0.0, PORTADA_H, PIEDRA, top=motor.shade(PIEDRA, 0.9), outline=True)
    for x1, y1, x2, y2, nx, ny, L in motor.visible_walls(p):
        if L < 10:
            continue
        k = 0.74 + 0.18 * motor.face(nx, ny)
        for z in (8.5, 15.0):  # los cuerpos del retablo de piedra
            motor.d.line([motor.P(x1, y1, z), motor.P(x2, y2, z)], fill=motor.shade(PIEDRA, k * 0.8), width=1)
        for a, b, z1 in ((0.42, 0.58, 7.0), (0.13, 0.22, 5.0), (0.78, 0.87, 5.0)):  # la puerta del Perdon y las de los lados
            ux, uy = x1 + (x2 - x1) * a, y1 + (y2 - y1) * a
            vx, vy = x1 + (x2 - x1) * b, y1 + (y2 - y1) * b
            mx, my = (ux + vx) / 2, (uy + vy) / 2
            motor.d.polygon([motor.P(ux, uy, 0), motor.P(vx, vy, 0), motor.P(vx, vy, z1 - 1.2), motor.P(mx, my, z1), motor.P(ux, uy, z1 - 1.2)], fill=OSCURO)
        for t in (0.3, 0.38, 0.62, 0.7):  # columnas
            cx, cy = x1 + (x2 - x1) * t, y1 + (y2 - y1) * t
            motor.d.line([motor.P(cx, cy, 0.5), motor.P(cx, cy, 14.5)], fill=motor.shade(PIEDRA, k * 1.12), width=1)
        mx, my = (x1 + x2) / 2, (y1 + y2) / 2  # la ventana del coro
        motor.d.line([motor.P(mx, my, 10.0), motor.P(mx, my, 13.5)], fill=OSCURO, width=2)
    # el remate: un frontis escalonado al medio
    (sx, sy), (nx_, ny_) = p[0], p[1]
    for k, (a, b, z1) in enumerate(((0.3, 0.7, PORTADA_H + 1.5), (0.42, 0.58, PORTADA_H + 3.0))):
        q = [(sx + (nx_ - sx) * a, sy + (ny_ - sy) * a), (sx + (nx_ - sx) * b, sy + (ny_ - sy) * b)]
        cx, cy = motor.centroid(p + p[:1])
        q += [(x + (cx - x) * 0.5, y + (cy - y) * 0.5) for x, y in q[::-1]]
        q = q if motor.signed_area(q + q[:1]) > 0 else q[::-1]
        motor.draw_prism(q, PORTADA_H + 1.5 * k, z1, PIEDRA, outline=True)


def draw_catedral(e, pts, h):
    """La Catedral: la nave ocre con sus cupulas, la portada de piedra y las dos torres con chapitel."""
    body(e, pts, NAVE_H, OCRE, AZOTEA_CATEDRAL)
    for x1, y1, x2, y2, nx, ny, L in motor.visible_walls(pts):
        ventanas(x1, y1, x2, y2, nx, ny, L, [(7.0, 12.0)], step=6.5)
    cornisa(pts, NAVE_H - 0.8, OCRE)
    torres, campanarios, chapiteles, portada = catedral_piezas()
    items = []
    for x, y, r in CUPULAS:
        cx, cy = M(x, y)
        items.append((cx + cy, lambda cx=cx, cy=cy, r=r: dome(cx, cy, r, NAVE_H, (204, 196, 172))))
    for t, c, s in zip(torres, campanarios, chapiteles):
        cx, cy = motor.centroid(t + t[:1])
        items.append((cx + cy, lambda t=t, c=c, s=s: draw_torre(t, c, s)))
    cx, cy = motor.centroid(portada + portada[:1])
    items.append((cx + cy, lambda: draw_portada(portada)))
    for _, f in sorted(items, key=lambda it: -it[0]):
        f()


def sombra_catedral(pts):
    torres, campanarios, chapiteles, portada = catedral_piezas()
    for t, s in zip(torres, chapiteles):
        motor.cast(t + t[:1], TORRE_CAMPANAS)
        motor.cast(s + s[:1], TORRE_PUNTA - 4, TORRE_CAMPANAS)
    motor.cast(portada + portada[:1], PORTADA_H)


def escena_catedral(b, pts):
    torres, campanarios, chapiteles, portada = catedral_piezas()
    b["h"], b["nave"], b["est"] = TORRE_PUNTA, NAVE_H, True
    b["x"] = [{"p": motor.flat(portada), "z0": 0, "z1": PORTADA_H}]
    for t, c, s in zip(torres, campanarios, chapiteles):
        b["x"] += [{"p": motor.flat(t), "z0": 0, "z1": TORRE_CUERPO, "w": 1},
                   {"p": motor.flat(c), "z0": TORRE_CUERPO, "z1": TORRE_CAMPANAS},
                   {"p": motor.flat(s), "z0": TORRE_CAMPANAS, "z1": TORRE_PUNTA, "apex": 1}]


# ---------------------------------------------------------------- el Palacio de Gobierno

def atico():
    x, y, L, W = ATICO
    cx, cy = M(x, y)
    return motor.box_pts(cx, cy, *V(*FACHADA_U), L, W)


def draw_reja():
    """La reja negra del Patio de Honor con sus pilares de piedra y la puerta al medio."""
    (ax, ay), (bx, by) = M(*REJA_A), M(*REJA_B)
    ux, uy = V(REJA_B[0] - REJA_A[0], REJA_B[1] - REJA_A[1])
    L = math.hypot(bx - ax, by - ay)
    n = int(L / 7.5)
    pilares = [(ax + (bx - ax) * i / n, ay + (by - ay) * i / n) for i in range(n + 1)]
    # de atras hacia adelante: si la reja va hacia el fondo de la vista, empezar por la otra punta
    if (bx + by) > (ax + ay):
        pilares = pilares[::-1]
    for i, (px, py) in enumerate(pilares):
        if i:
            qx, qy = pilares[i - 1]
            motor.d.line([motor.P(qx, qy, 2.6), motor.P(px, py, 2.6)], fill=REJA, width=1)
            motor.d.line([motor.P(qx, qy, 0.4), motor.P(px, py, 0.4)], fill=REJA, width=1)
            seg = math.hypot(px - qx, py - qy)
            for rx, ry in motor.along(qx, qy, px, py, seg, 1.6):
                motor.d.line([motor.P(rx, ry, 0.4), motor.P(rx, ry, 2.9)], fill=REJA, width=1)
        alto = 4.2 if abs(i - n / 2) <= 0.5 else 3.2  # los de la puerta, mas altos
        motor.draw_prism(motor.box_pts(px, py, ux, uy, 0.9, 0.9), 0.0, alto, GRIS_PALACIO, outline=True)
        if alto > 4:
            p = motor.P(px, py, alto)
            motor.d.rectangle([p[0] - 1, p[1] - 3, p[0], p[1] - 1], fill=(236, 220, 150))  # el farol


def draw_palacio(e, pts, h):
    """El Palacio de Gobierno: tres pisos de ventanas altas, el atico al medio de la fachada con la
    bandera, las mansardas de pizarra en las puntas de las alas y la reja del Patio de Honor."""
    body(e, pts, PALACIO_H, GRIS_PALACIO, AZOTEA)
    for x1, y1, x2, y2, nx, ny, L in motor.visible_walls(pts):
        if L >= 3:
            ventanas(x1, y1, x2, y2, nx, ny, L, [(1.5, 4.5), (7.0, 10.0), (12.0, 15.0)], step=3.6)
    cornisa(pts, 5.8, GRIS_PALACIO)
    cornisa(pts, PALACIO_H - 0.8, GRIS_PALACIO)
    items = []
    for x, y in MANSARDAS:
        cx, cy = M(x, y)
        items.append((cx + cy, lambda cx=cx, cy=cy: dome(cx, cy, 4.2, PALACIO_H, PIZARRA)))
    a = atico()
    cx, cy = motor.centroid(a + a[:1])

    def draw_atico():
        motor.draw_prism(a, PALACIO_H, ATICO_H, GRIS_PALACIO, top=motor.shade(PIZARRA, 1.1), outline=True)
        for x1, y1, x2, y2, nx, ny, L in motor.visible_walls(a):
            ventanas(x1, y1, x2, y2, nx, ny, L, [(PALACIO_H + 0.8, ATICO_H - 1.0)], step=2.6)
        fx, fy = cx, cy  # el asta y la bandera del Peru, rojo-blanco-rojo
        zf = ATICO_H + 7.0
        motor.d.line([motor.P(fx, fy, ATICO_H), motor.P(fx, fy, zf)], fill=(220, 220, 220), width=1)
        for k, col in enumerate(((200, 30, 40), (244, 244, 244), (200, 30, 40))):
            a0, b0 = 0.9 * k, 0.9 * (k + 1)
            motor.d.polygon([motor.P(fx + a0, fy, zf), motor.P(fx + b0, fy, zf), motor.P(fx + b0, fy, zf - 1.8), motor.P(fx + a0, fy, zf - 1.8)], fill=col)
    items.append((cx + cy, draw_atico))
    for _, f in sorted(items, key=lambda it: -it[0]):
        f()
    draw_reja()


def sombra_palacio(pts):
    a = atico()
    motor.cast(a + a[:1], ATICO_H, PALACIO_H)


def escena_palacio(b, pts):
    b["h"], b["nave"], b["est"] = ATICO_H, PALACIO_H, True
    b["x"] = [{"p": motor.flat(atico()), "z0": PALACIO_H, "z1": ATICO_H, "w": 1}]
    for x, y in MANSARDAS:
        cx, cy = M(x, y)
        b["x"].append({"p": motor.flat(motor.ngon(cx, cy, 4.2, 12)), "z0": PALACIO_H, "z1": PALACIO_H + 4.5, "apex": 1})


# ---------------------------------------------------------------- casonas con balcones

def casona(facade, h, portada=False):
    """Una casona de la plaza: amarilla o crema, con portales y balcones largos en la pared que da a la
    plaza y balcones mas cortos en las otras paredes que se ven."""
    def dibujar(e, pts, _h):
        body(e, pts, h, facade, AZOTEA)
        z_b0, z_b1 = (4.8, 9.2) if h <= 13 else (6.0, 10.5)
        for x1, y1, x2, y2, nx, ny, L in motor.visible_walls(pts):
            if L < 6:
                ventanas(x1, y1, x2, y2, nx, ny, L, [(1.0, 3.5), (z_b0 + 1, z_b1 - 0.5)], step=3.0)
                continue
            plaza = toward_plaza(x1, y1, x2, y2, nx, ny)
            if plaza and portada:  # el Arzobispal: portada de piedra al medio y dos balcones grandes
                tramos = [(0.07, 0.38), (0.62, 0.93)]
            elif plaza:
                tramos = [(0.05, 0.47), (0.53, 0.95)]
            else:
                tramos = [(0.12, 0.3), (0.7, 0.88)] if L > 20 else [(0.35, 0.65)]
            pisos = [(z_b0 + 1.0, z_b1 - 0.6)] + ([(z_b1 + 1.6, h - 2.2)] if h - z_b1 > 5 else [])
            ventanas(x1, y1, x2, y2, nx, ny, L, pisos[:1], step=3.2, skip=tramos + ([(0.42, 0.58)] if plaza and portada else []))
            if len(pisos) > 1:
                ventanas(x1, y1, x2, y2, nx, ny, L, pisos[1:], step=3.2)
            if plaza and not portada:
                arcos(x1, y1, x2, y2, nx, ny, L, z_b0 - 1.0)
            else:
                ventanas(x1, y1, x2, y2, nx, ny, L, [(1.0, 3.6)], step=4.5, skip=[(0.42, 0.58)] if plaza and portada else ())
            motor.d.line([motor.P(x1, y1, z_b0 - 0.4), motor.P(x2, y2, z_b0 - 0.4)], fill=motor.shade(facade, 0.62 + 0.15 * motor.face(nx, ny)), width=1)
            if plaza and portada:
                ux, uy = x1 + (x2 - x1) * 0.42, y1 + (y2 - y1) * 0.42
                vx, vy = x1 + (x2 - x1) * 0.58, y1 + (y2 - y1) * 0.58
                k = 0.74 + 0.18 * motor.face(nx, ny)
                motor.d.polygon([motor.P(ux, uy, 0), motor.P(vx, vy, 0), motor.P(vx, vy, h + 2.5), motor.P(ux, uy, h + 2.5)], fill=motor.shade(PIEDRA, k))
                mx, my = (ux + vx) / 2, (uy + vy) / 2
                motor.d.polygon([motor.P(ux + (mx - ux) * 0.4, uy + (my - uy) * 0.4, 0), motor.P(vx + (mx - vx) * 0.4, vy + (my - vy) * 0.4, 0),
                                 motor.P(vx + (mx - vx) * 0.4, vy + (my - vy) * 0.4, 3.8), motor.P(mx, my, 5.0),
                                 motor.P(ux + (mx - ux) * 0.4, uy + (my - uy) * 0.4, 3.8)], fill=OSCURO)
                motor.d.line([motor.P(mx, my, 6.5), motor.P(mx, my, 9.5)], fill=OSCURO, width=2)
                motor.d.polygon([motor.P(ux, uy, h + 2.5), motor.P(vx, vy, h + 2.5), motor.P(mx, my, h + 4.2)], fill=motor.shade(PIEDRA, k * 0.95))
            for a, b in tramos:
                balcon(x1, y1, x2, y2, nx, ny, a, b, z_b0, z_b1)
        cornisa(pts, h - 0.7, facade)
    return dibujar


def escena_casona(h):
    def escena(b, pts):  # el remate de la portada del Arzobispal no cuenta: es una franja delgada
        b["h"], b["nave"] = h, h
    return escena


FICHAS = {
    CATEDRAL: {"base": NAVE_H, "dibujar": draw_catedral, "sombra": sombra_catedral, "escena": escena_catedral},
    PALACIO: {"base": PALACIO_H, "dibujar": draw_palacio, "sombra": sombra_palacio, "escena": escena_palacio},
    MUNICIPALIDAD: {"base": MUNI_H, "dibujar": casona(AMARILLO, MUNI_H), "escena": escena_casona(MUNI_H)},
    CLUB_UNION: {"base": CLUB_H, "dibujar": casona(AMARILLO, CLUB_H), "escena": escena_casona(CLUB_H)},
    ARZOBISPAL: {"base": ARZ_H, "dibujar": casona(CREMA, ARZ_H, portada=True), "escena": escena_casona(ARZ_H)},
}

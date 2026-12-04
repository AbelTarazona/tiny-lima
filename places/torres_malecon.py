"""Las torres de departamentos de la primera fila del malecon (de la Reserva y Cisneros): la cara al mar con
un balcon corrido en cada piso (losa blanca, baranda de vidrio y el vidrio oscuro de atras) y las otras caras
de muro claro con ventanas en franja. Varias no tienen nombre en OSM.

La altura no es de la ficha: sale de building_height(), como la de cualquier edificio (OSM si la trae, si no
GEM-15), asi que sigue a gem15.py y el edificio conserva "src": "gem15" en scene.json. La ficha solo cambia
como se dibuja y le pone la caja de maquinas arriba.

Las elegidas no tienen otro edificio entre ellas y el acantilado (la 459468686, la mas alta, asoma por encima
de la de adelante) ni partes de OSM, que la ficha taparia.
"""
import math

import engine as motor


TORRES = (
    515293334, 515293333, 515293335,  # junto al AC Hotel (Malecon de la Reserva)
    435360978,  # la de 13 pisos pegada al AC
    435324589,  # Design (17 pisos, 54 m)
    435714876, 435714875, 435714874,  # Castel Mare, Castel Mare Torre II y su gemela, frente al faro
    647869580, 435714868, 435699024, 459468686,  # Malecon Cisneros; la ultima, 66.5 m de GEM-15, es la mas alta
)
LOBBY, PRETIL, MAQ = 4.0, 1.2, 2.6  # primer piso, el muro sobre la azotea y la caja de maquinas
MAR = (-0.69, -0.72)  # sin girar: el mar queda al suroeste a lo largo de todo este malecon
MUROS = ((238, 236, 230), (232, 222, 200), (214, 216, 214), (226, 212, 186))
VIDRIO, BARANDA, LOSA = (62, 88, 106), (164, 200, 210), (244, 244, 240)
ALTO = {}  # id -> altura del techo, la de building_height(); la pone preparar


def _eje(ring):
    a, b = max(zip(ring, ring[1:] + ring[:1]), key=lambda s: math.hypot(s[1][0] - s[0][0], s[1][1] - s[0][1]))
    L = math.hypot(b[0] - a[0], b[1] - a[1])
    return (b[0] - a[0]) / L, (b[1] - a[1]) / L


def _maquinas(pts):
    cx, cy = motor.centroid(pts)
    return motor.box_pts(cx, cy, *_eje(pts[:-1]), 6, 4)


def _pisos(e, h):
    """Cuantos pisos sobre el primero: los de OSM si los trae, si no de a 3 m."""
    try:
        n = int(float(e["tags"]["building:levels"])) - 1
    except (KeyError, ValueError):
        n = round((h - LOBBY) / 3.0)
    return max(1, n)


def _tramo(x1, y1, x2, y2, t0, t1, za, zb, col):
    motor.quad(x1 + (x2 - x1) * t0, y1 + (y2 - y1) * t0, x1 + (x2 - x1) * t1, y1 + (y2 - y1) * t1, za, zb, col)


def draw_torre(e, pts, _h):
    h = ALTO[e["id"]]
    ring = pts[:-1]
    muro = MUROS[int(motor.rnd(e["id"], "muro") * len(MUROS))]
    n = _pisos(e, h)
    fh = (h - PRETIL - LOBBY) / n
    mx, my = motor.rot(*MAR)
    flips, ol = motor.flip_set(ring), motor.deep(muro)
    walls = motor.visible_walls(ring)
    for x1, y1, x2, y2, nx, ny, L in walls:
        sun = motor.face(nx, ny)
        k = 0.78 + 0.22 * sun
        col = motor.shade(muro, k)
        motor.quad(x1, y1, x2, y2, 0, h, col)
        motor.quad(x1, y1, x2, y2, 0, LOBBY - 0.8, motor.shade(VIDRIO, k * 1.15))  # el ingreso, vidriado
        if nx * mx + ny * my > 0.3:  # la cara al mar: un balcon corrido por piso
            motor.quad(x1, y1, x2, y2, LOBBY, h - PRETIL, motor.shade(VIDRIO, k))
            for i in range(n):
                z = LOBBY + i * fh
                motor.quad(x1, y1, x2, y2, z + 0.35, z + 1.25, motor.shade(BARANDA, 0.8 + 0.2 * sun))
                motor.quad(x1, y1, x2, y2, z, z + 0.35, motor.shade(LOSA, 0.84 + 0.16 * sun))
            if L > 8:  # los muros de las puntas, que enmarcan los balcones
                p = min(0.12, 1.2 / L)
                _tramo(x1, y1, x2, y2, 0, p, LOBBY, h, col)
                _tramo(x1, y1, x2, y2, 1 - p, 1, LOBBY, h, col)
        else:  # muro claro con una franja de ventanas por piso, cortada por pilares cada ~4 m
            m = max(1, round(L / 4.0))
            for i in range(n):
                z = LOBBY + i * fh
                for j in range(m):
                    _tramo(x1, y1, x2, y2, (j + 0.18) / m, (j + 0.82) / m, z + 1.1, z + fh - 0.8,
                           motor.shade(VIDRIO, k * 1.4))
        motor.quad(x1, y1, x2, y2, h - PRETIL, h, motor.shade(LOSA, 0.84 + 0.16 * sun))  # el pretil
        motor.d.line([motor.P(x1, y1, 0), motor.P(x1, y1, h)], fill=motor.shade(col, 0.72), width=1)
        motor.d.line([motor.P(x1, y1, 0), motor.P(x2, y2, 0)], fill=ol, width=1)
        for vx, vy in ((x1, y1), (x2, y2)):
            if (vx, vy) in flips:
                motor.d.line([motor.P(vx, vy, 0), motor.P(vx, vy, h)], fill=ol, width=1)
    motor.d.polygon([motor.P(x, y, h) for x, y in ring], fill=motor.shade(muro, 0.86), outline=motor.shade(LOSA, 1.02))
    motor.back_edges(ring, h, ol)
    motor.draw_prism(_maquinas(pts), h, h + MAQ, (186, 186, 182), outline=True)


def _ficha(i):
    f = {"base": LOBBY, "top": LOBBY, "dibujar": draw_torre}

    def preparar(e, pts):
        """La altura de siempre (y si sale de GEM-15, queda anotado): la ficha la toma de aqui."""
        ALTO[i] = h = motor.building_height(e)
        f["top"] = round(h + MAQ, 1)
        return (e, *motor.centroid(pts))

    def escena(b, pts):
        """En scene.json el cuerpo llega a la azotea y la caja de maquinas va aparte: asi la tarjeta da la
        altura del edificio (la de OSM o GEM-15) y los pisos de OSM tal cual, como antes de la ficha."""
        b["h"] = b["nave"] = round(ALTO[i], 1)
        b["x"] = [{"p": motor.flat(_maquinas(pts)), "z0": round(ALTO[i], 1), "z1": round(ALTO[i] + MAQ, 1)}]

    f["preparar"] = preparar
    f["escena"] = escena
    f["parts"] = lambda pts: [{"p": pts[:-1], "z0": LOBBY, "z1": ALTO[i], "w": 1},
                              {"p": _maquinas(pts), "z0": ALTO[i], "z1": ALTO[i] + MAQ}]
    return f


FICHAS = {i: _ficha(i) for i in TORRES}

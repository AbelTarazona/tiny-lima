"""El AC Hotel Lima, en el Malecon de la Reserva: losa de vidrio oscuro con una cara en mosaico y un remate claro."""
import engine as motor


# OSM: 17 pisos, height 60 (GEM-15 da 50.5). El lobby de vidrio claro, la losa y el remate de piedra clara.
AC_ID = 432964961
AC_LOBBY, AC_ROOF, AC_CROWN, AC_TOP = 4.5, 55.0, 58.0, 60.0  # AC_TOP: el cuarto de maquinas
AC_MOSAICO = (-0.71, 0.71)  # sin girar: la cara del mosaico mira al noroeste, hacia el Marriott y el malecon
AC_FLOOR = 3.1


def ac_mech(pts):
    cx, cy = motor.centroid(pts)
    return motor.box_pts(cx, cy, *motor.rot(0.71, 0.71), 7, 5)


def ac_parts(pts):
    return [{"p": pts[:-1], "z0": AC_LOBBY, "z1": AC_CROWN, "w": 1}, {"p": ac_mech(pts), "z0": AC_CROWN, "z1": AC_TOP}]


def _tramo(x1, y1, x2, y2, t0, t1, za, zb, col):
    motor.quad(x1 + (x2 - x1) * t0, y1 + (y2 - y1) * t0, x1 + (x2 - x1) * t1, y1 + (y2 - y1) * t1, za, zb, col)


def draw_ac(e, pts, h):
    """AC Hotel (17 pisos, 60 m): lobby de vidrio claro con alero blanco; la losa de vidrio gris oscuro con
    parantes finos y, en las caras noroeste y sureste, el mosaico de paneles blancos, grises y oscuros que
    la distingue desde el malecon; arriba un remate macizo de piedra clara."""
    dark, white, grey, stone = (56, 66, 80), (232, 234, 230), (146, 160, 178), (212, 204, 188)
    lobby = (150, 172, 186)
    ring = pts[:-1]
    flips, ol = motor.flip_set(ring), motor.deep(dark)
    mx, my = motor.rot(*AC_MOSAICO)
    walls = motor.visible_walls(ring)
    door = max(walls, key=lambda w: w[6]) if walls else None
    for w in walls:
        x1, y1, x2, y2, nx, ny, L = w
        sun = motor.face(nx, ny)
        k = 0.76 + 0.24 * sun
        # el lobby
        motor.quad(x1, y1, x2, y2, 0, AC_LOBBY, motor.shade(lobby, k))
        for wx, wy in motor.along(x1, y1, x2, y2, L, 2.4):
            motor.d.line([motor.P(wx, wy, 0.4), motor.P(wx, wy, AC_LOBBY - 0.6)], fill=motor.shade(lobby, k * 0.8), width=1)
        motor.quad(x1, y1, x2, y2, AC_LOBBY - 0.6, AC_LOBBY, motor.shade(white, 0.86 + 0.14 * sun))  # alero
        if w is door:
            _tramo(x1, y1, x2, y2, 0.4, 0.6, 0, 2.8, motor.shade((44, 52, 62), k))
        # la losa
        col = motor.shade(dark, k)
        motor.quad(x1, y1, x2, y2, AC_LOBBY, AC_ROOF, col)
        if nx * mx + ny * my > 0.6 or -(nx * mx + ny * my) > 0.6:  # las dos caras del mosaico
            pal = (white, grey, dark, white, grey)
            n = max(2, int(L / 2.6))
            f = 0
            z = AC_LOBBY + 0.6
            while z + AC_FLOOR <= AC_ROOF + 0.01:
                for i in range(n):
                    c = pal[int(motor.rnd(f"{AC_ID}m{f}_{i}") * len(pal))]
                    _tramo(x1, y1, x2, y2, (i + 0.08) / n, (i + 0.92) / n, z, z + AC_FLOOR - 0.5,
                           motor.shade(c, 0.8 + 0.2 * sun))
                z += AC_FLOOR
                f += 1
        else:  # vidrio oscuro con parantes y la linea de cada losa apenas marcada
            for wx, wy in motor.along(x1, y1, x2, y2, L, 1.7):
                motor.d.line([motor.P(wx, wy, AC_LOBBY), motor.P(wx, wy, AC_ROOF)], fill=motor.shade(col, 1.25), width=1)
            z = AC_LOBBY + AC_FLOOR
            while z < AC_ROOF:
                motor.d.line([motor.P(x1, y1, z), motor.P(x2, y2, z)], fill=motor.shade(col, 0.82), width=1)
                z += AC_FLOOR
        motor.quad(x1, y1, x2, y2, AC_ROOF, AC_CROWN, motor.shade(stone, 0.8 + 0.2 * sun))  # el remate
        for t in (0.25, 0.5, 0.75):  # sus ranuras
            _tramo(x1, y1, x2, y2, t - 0.02, t + 0.02, AC_ROOF + 0.6, AC_CROWN - 0.6, motor.shade(stone, 0.62))
        motor.d.line([motor.P(x1, y1, 0), motor.P(x1, y1, AC_CROWN)], fill=motor.shade(col, 0.7), width=1)
        motor.d.line([motor.P(x1, y1, 0), motor.P(x2, y2, 0)], fill=ol, width=1)
        for vx, vy in ((x1, y1), (x2, y2)):
            if (vx, vy) in flips:
                motor.d.line([motor.P(vx, vy, 0), motor.P(vx, vy, AC_CROWN)], fill=ol, width=1)
    motor.d.polygon([motor.P(x, y, AC_CROWN) for x, y in ring], fill=motor.shade(stone, 0.9), outline=motor.shade(stone, 1.08))
    motor.back_edges(ring, AC_CROWN, motor.deep(stone))
    motor.draw_prism(ac_mech(pts), AC_CROWN, AC_TOP, (176, 178, 176), outline=True)


def escena(b, pts):
    """En scene.json un solo cuerpo hasta los 60 m de OSM (el cuarto de maquinas son 2 m): asi la tarjeta da
    los 17 pisos de OSM tal cual, como antes de la ficha."""
    b["h"] = b["nave"] = AC_TOP
    b.pop("x", None)


FICHAS = {AC_ID: {"base": AC_LOBBY, "top": AC_TOP, "parts": ac_parts, "dibujar": draw_ac, "escena": escena}}

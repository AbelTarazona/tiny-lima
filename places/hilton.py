"""El Hilton Lima Miraflores (Av. La Paz y Manco Capac): muro cortina azul, marco claro y azotea verde."""
import math

import engine as motor


# OSM: height 34 (GEM-15 da 45, con la azotea y lo que tiene al lado); ~10 pisos sobre el lobby.
HILTON_ID = 181027854
HILTON_LOBBY, HILTON_ROOF, HILTON_TOP = 4.5, 34.0, 38.0
HILTON_FLOOR = 3.0


def hilton_axis(pts):
    """La direccion de la pared mas larga (ya girada): ahi va la caja de la azotea."""
    ring = pts[:-1]
    a, b = max(zip(ring, ring[1:] + ring[:1]), key=lambda s: math.hypot(s[1][0] - s[0][0], s[1][1] - s[0][1]))
    L = math.hypot(b[0] - a[0], b[1] - a[1])
    return (b[0] - a[0]) / L, (b[1] - a[1]) / L


def hilton_roof(pts):
    cx, cy = motor.centroid(pts)
    return motor.box_pts(cx, cy, *hilton_axis(pts), 16, 9)


def hilton_parts(pts):
    return [{"p": pts[:-1], "z0": HILTON_LOBBY, "z1": HILTON_ROOF, "w": 1},
            {"p": hilton_roof(pts), "z0": HILTON_ROOF, "z1": HILTON_TOP}]


def _tramo(x1, y1, x2, y2, t0, t1, za, zb, col):
    motor.quad(x1 + (x2 - x1) * t0, y1 + (y2 - y1) * t0, x1 + (x2 - x1) * t1, y1 + (y2 - y1) * t1, za, zb, col)


def draw_hilton(e, pts, h):
    """Hilton (~10 pisos, 34 m): lobby de vidrio oscuro con alero, muro cortina azul con la losa de cada piso
    marcada, pilastras y cornisa de piedra clara; en la azotea la caja de maquinas forrada de verde con el
    letrero blanco."""
    glass, stone, lobby = (96, 140, 172), (222, 222, 216), (62, 78, 94)
    ring = pts[:-1]
    flips, ol = motor.flip_set(ring), motor.deep(glass)
    walls = motor.visible_walls(ring)
    door = max(walls, key=lambda w: w[6]) if walls else None
    for w in walls:
        x1, y1, x2, y2, nx, ny, L = w
        sun = motor.face(nx, ny)
        k = 0.76 + 0.24 * sun
        sk = 0.82 + 0.18 * sun
        motor.quad(x1, y1, x2, y2, 0, HILTON_LOBBY, motor.shade(lobby, k))
        for wx, wy in motor.along(x1, y1, x2, y2, L, 2.2):
            motor.d.line([motor.P(wx, wy, 0.4), motor.P(wx, wy, HILTON_LOBBY - 0.8)], fill=motor.shade(lobby, k * 1.3), width=1)
        col = motor.shade(glass, k)
        motor.quad(x1, y1, x2, y2, HILTON_LOBBY, HILTON_ROOF - 2.5, col)
        for wx, wy in motor.along(x1, y1, x2, y2, L, 1.5):  # parantes
            motor.d.line([motor.P(wx, wy, HILTON_LOBBY), motor.P(wx, wy, HILTON_ROOF - 2.5)], fill=motor.shade(col, 0.9), width=1)
        z = HILTON_LOBBY + HILTON_FLOOR
        while z < HILTON_ROOF - 3:  # el canto de cada losa, claro
            motor.d.line([motor.P(x1, y1, z), motor.P(x2, y2, z)], fill=motor.shade(col, 1.22), width=1)
            z += HILTON_FLOOR
        if L > 6:  # pilastras de piedra en las puntas de cada pared
            p = min(0.18, 1.6 / L)
            _tramo(x1, y1, x2, y2, 0, p, HILTON_LOBBY, HILTON_ROOF, motor.shade(stone, sk))
            _tramo(x1, y1, x2, y2, 1 - p, 1, HILTON_LOBBY, HILTON_ROOF, motor.shade(stone, sk))
        motor.quad(x1, y1, x2, y2, HILTON_ROOF - 2.5, HILTON_ROOF, motor.shade(stone, sk))  # cornisa
        motor.quad(x1, y1, x2, y2, HILTON_LOBBY - 0.7, HILTON_LOBBY, motor.shade(stone, sk))  # alero corrido
        if w is door and L > 12:
            _tramo(x1, y1, x2, y2, 0.4, 0.6, 2.6, 3.2, motor.shade((236, 236, 232), sk))  # marquesina de la entrada
        motor.d.line([motor.P(x1, y1, 0), motor.P(x1, y1, HILTON_ROOF)], fill=motor.shade(col, 0.72), width=1)
        motor.d.line([motor.P(x1, y1, 0), motor.P(x2, y2, 0)], fill=ol, width=1)
        for vx, vy in ((x1, y1), (x2, y2)):
            if (vx, vy) in flips:
                motor.d.line([motor.P(vx, vy, 0), motor.P(vx, vy, HILTON_ROOF)], fill=ol, width=1)
    roof = (190, 192, 188)
    motor.d.polygon([motor.P(x, y, HILTON_ROOF) for x, y in ring], fill=roof, outline=motor.shade(stone, 1.04))
    motor.back_edges(ring, HILTON_ROOF, motor.deep(stone))
    # la caja de la azotea: muro verde con su letrero blanco en la cara mas larga que se ve
    box = hilton_roof(pts)
    green = (92, 132, 72)
    bwalls = motor.visible_walls(box)
    sign = max(bwalls, key=lambda w: w[6]) if bwalls else None
    for w in bwalls:
        x1, y1, x2, y2, nx, ny, L = w
        sun = motor.face(nx, ny)
        col = motor.shade(green, 0.74 + 0.26 * sun)
        motor.quad(x1, y1, x2, y2, HILTON_ROOF, HILTON_TOP, col)
        for wx, wy in motor.along(x1, y1, x2, y2, L, 1.2):  # la textura de la enredadera
            zz = HILTON_ROOF + 0.6 + motor.rnd(f"{HILTON_ID}{wx:.1f}{wy:.1f}") * 2.2
            motor.d.line([motor.P(wx, wy, HILTON_ROOF), motor.P(wx, wy, zz)], fill=motor.shade(col, 0.82), width=1)
        if w is sign:
            _tramo(x1, y1, x2, y2, 0.3, 0.7, HILTON_TOP - 2.0, HILTON_TOP - 0.4, (240, 242, 240))
            _tramo(x1, y1, x2, y2, 0.36, 0.64, HILTON_TOP - 1.4, HILTON_TOP - 1.0, (38, 62, 120))  # las letras
    motor.d.polygon([motor.P(x, y, HILTON_TOP) for x, y in box], fill=(176, 178, 174), outline=motor.shade(green, 0.7))
    motor.back_edges(box, HILTON_TOP, motor.deep(green))


FICHAS = {HILTON_ID: {"base": HILTON_LOBBY, "top": HILTON_TOP, "parts": hilton_parts, "dibujar": draw_hilton}}

"""La Rosa Nautica (Costa Verde de Miraflores): la casona victoriana sobre el muelle."""
import math

import engine as motor


ROSA_ID = 384435929
ROSA_EAVE, ROSA_ROOF = 8.5, 12.0  # alero y techo plano de la mansarda
ROSA_PAVILION, ROSA_TURRET = (-10.0, 10.0), (5.0, -8.0)  # centros, en metros desde el centro sin girar


def rosa_parts(pts):
    px, py = motor.at_local(pts, *ROSA_PAVILION)
    tx, ty = motor.at_local(pts, *ROSA_TURRET)
    return [{"p": motor.ngon(px, py, 4.0, 12), "z0": ROSA_EAVE, "z1": 12.5},  # el pabellon redondo
            {"p": motor.ngon(px, py, 4.6, 12), "z0": 12.5, "z1": 16.5, "apex": 1},
            {"p": motor.ngon(tx, ty, 2.2, 8, math.pi / 8), "z0": ROSA_ROOF, "z1": 14.0},  # el torreon octogonal
            {"p": motor.ngon(tx, ty, 2.6, 8, math.pi / 8), "z0": 14.0, "z1": 17.5, "apex": 1}]


def draw_rosa(e, pts, h):
    """La Rosa Nautica: casona victoriana blanca de dos pisos sobre pilotes, con techos de mansarda
    azules, un pabellon redondo de techo conico y un torreon octogonal."""
    white, blue, pile, win = (246, 244, 238), (66, 120, 200), (74, 60, 50), (64, 80, 102)
    zb, ze, zr = 1.6, ROSA_EAVE, ROSA_ROOF
    ring = pts[:-1]
    flips, ol = motor.flip_set(ring), motor.deep(white)
    for x1, y1, x2, y2, nx, ny, L in motor.visible_walls(ring):
        sun = motor.face(nx, ny)
        k = 0.8 + 0.2 * sun
        motor.quad(x1, y1, x2, y2, 0, zb, motor.shade(pile, 0.8 + 0.2 * sun))  # pilotes sobre el agua
        for px, py in motor.along(x1, y1, x2, y2, L, 1.6):
            motor.d.line([motor.P(px, py, 0), motor.P(px, py, zb)], fill=motor.shade(pile, 0.55), width=1)
        motor.quad(x1, y1, x2, y2, zb, ze, motor.shade(white, k))
        for wx, wy in motor.along(x1, y1, x2, y2, L, 2.4):  # ventanales altos en los dos pisos
            for z in (2.3, 5.7):
                motor.d.line([motor.P(wx, wy, z), motor.P(wx, wy, z + 2.0)], fill=motor.shade(win, 0.85 + 0.15 * sun), width=1)
        motor.d.line([motor.P(x1, y1, 5.2), motor.P(x2, y2, 5.2)], fill=motor.shade(white, k * 0.72), width=1)  # baranda del balcon
        motor.d.line([motor.P(x1, y1, zb), motor.P(x2, y2, zb)], fill=motor.shade(white, k * 0.6), width=1)
        motor.d.line([motor.P(x1, y1, zb), motor.P(x1, y1, ze)], fill=motor.shade(white, k * 0.8), width=1)
        motor.d.line([motor.P(x1, y1, 0), motor.P(x2, y2, 0)], fill=motor.deep(pile), width=1)  # donde los pilotes tocan el agua
        for vx, vy in ((x1, y1), (x2, y2)):
            if (vx, vy) in flips:
                motor.d.line([motor.P(vx, vy, 0), motor.P(vx, vy, ze)], fill=ol, width=1)
    motor.back_edges(ring, ze, motor.deep(blue))  # el alero de atras: lo que no tape la mansarda queda como silueta
    # mansarda: del alero sube hacia adentro hasta el techo plano; todas las caras de atras hacia adelante
    cx, cy = motor.centroid(pts)
    inner = [(cx + (x - cx) * 0.6, cy + (y - cy) * 0.6) for x, y in ring]
    sides = sorted(range(len(ring)), key=lambda i: -(ring[i][0] + ring[i - 1][0] + ring[i][1] + ring[i - 1][1]))
    for i in sides:
        (x1, y1), (x2, y2) = ring[i - 1], ring[i]
        nx, ny = y2 - y1, -(x2 - x1)
        if math.hypot(nx, ny) < 0.3:
            continue
        motor.d.polygon([motor.P(x1, y1, ze), motor.P(x2, y2, ze), motor.P(*inner[i], zr), motor.P(*inner[i - 1], zr)],
                  fill=motor.shade(blue, 0.7 + 0.32 * motor.face(nx, ny)))
    motor.d.polygon([motor.P(x, y, zr) for x, y in inner], fill=(206, 210, 214), outline=motor.shade(blue, 0.85))
    motor.back_edges(inner, zr, motor.deep(blue))
    for i, v in enumerate(ring):  # las limatesas de los costados, donde la mansarda deja de verse
        if v in flips:
            motor.d.line([motor.P(*v, ze), motor.P(*inner[i], zr)], fill=motor.deep(blue), width=1)
    motor.d.polygon([motor.P(x, y, ze) for x, y in ring], outline=motor.shade(white, 0.95))  # el alero
    # el pabellon y el torreon, el de mas atras primero
    parts = rosa_parts(pts)
    for body, spire in sorted([(parts[0], parts[1]), (parts[2], parts[3])],
                              key=lambda bs: -sum(x + y for x, y in bs[0]["p"]) / len(bs[0]["p"])):
        bflips = motor.flip_set(body["p"])
        for x1, y1, x2, y2, nx, ny, L in motor.visible_walls(body["p"]):
            sun = motor.face(nx, ny)
            motor.quad(x1, y1, x2, y2, body["z0"], body["z1"], motor.shade(white, 0.8 + 0.2 * sun))
            mx, my = (x1 + x2) / 2, (y1 + y2) / 2
            motor.d.line([motor.P(mx, my, body["z0"] + 0.5), motor.P(mx, my, body["z1"] - 0.5)], fill=motor.shade(win, 0.9), width=1)
            for vx, vy in ((x1, y1), (x2, y2)):
                if (vx, vy) in bflips:
                    motor.d.line([motor.P(vx, vy, body["z0"]), motor.P(vx, vy, body["z1"])], fill=ol, width=1)
        motor.draw_spire(spire["p"], spire["z0"], spire["z1"], blue)


FICHAS = {ROSA_ID: {"base": ROSA_ROOF, "top": 17.5, "parts": rosa_parts, "dibujar": draw_rosa}}

"""La Iglesia Matriz Virgen Milagrosa, frente al Parque Kennedy: nave de teja y campanario."""
import math

import engine as motor


CHURCH_ID = 245447349  # Iglesia Matriz Virgen Milagrosa
CHURCH_NAVE_H, CHURCH_TOWER_H = 14.0, 42.0


def church_tower(pts):
    """Centro y orientacion del campanario: en la esquina mas cercana al Parque Kennedy."""
    cx, cy = motor.centroid(pts)
    kx, ky = motor.KENNEDY_C
    vx, vy = min(pts[:-1], key=lambda p: math.hypot(p[0] - kx, p[1] - ky))
    ux, uy = cx - vx, cy - vy
    n = math.hypot(ux, uy)
    tx, ty = vx + ux / n * 4.5, vy + uy / n * 4.5  # metido hacia la nave
    (ax, ay), (bx, by) = max(zip(pts, pts[1:]), key=lambda s: math.hypot(s[1][0] - s[0][0], s[1][1] - s[0][1]))
    L = math.hypot(bx - ax, by - ay)
    return tx, ty, (bx - ax) / L, (by - ay) / L, vx, vy


def draw_church(e, pts):
    """Iglesia Virgen Milagrosa: nave crema con techo de teja y su campanario frente al parque."""
    nave_h = CHURCH_NAVE_H
    cream, tile, white = (236, 222, 180), (178, 98, 70), (246, 240, 222)
    cx, cy = motor.centroid(pts)
    tx, ty, dx, dy, vx, vy = church_tower(pts)

    def tower():
        # la torre esta dentro de la planta de la nave: basta dibujarla desde el techo hacia arriba
        motor.draw_prism(motor.box_pts(tx, ty, dx, dy, 6, 6), nave_h, 30, white, top=motor.shade(white, 0.9), outline=True)
        for x1, y1, x2, y2, nx, ny, WL in motor.visible_walls(motor.box_pts(tx, ty, dx, dy, 6, 6)):
            motor.d.line([motor.P(x1, y1, nave_h), motor.P(x2, y2, nave_h)], fill=motor.shade(white, 0.6), width=1)
            for zz in (17, 22.5):  # ventanitas y la cornisa de cada cuerpo
                mx, my = (x1 + x2) / 2, (y1 + y2) / 2
                motor.d.line([motor.P(mx, my, zz), motor.P(mx, my, zz + 1.8)], fill=motor.WIN_DAY, width=1)
            motor.d.line([motor.P(x1, y1, 26), motor.P(x2, y2, 26)], fill=motor.shade(white, 0.8), width=1)
        motor.draw_prism(motor.box_pts(tx, ty, dx, dy, 4.6, 4.6), 30, 35, white, outline=True)  # campanario
        for x1, y1, x2, y2, nx, ny, WL in motor.visible_walls(motor.box_pts(tx, ty, dx, dy, 4.6, 4.6)):
            mx, my = (x1 + x2) / 2, (y1 + y2) / 2
            motor.d.polygon([motor.P(mx - (x2 - x1) * 0.18, my - (y2 - y1) * 0.18, 31), motor.P(mx + (x2 - x1) * 0.18, my + (y2 - y1) * 0.18, 31),
                       motor.P(mx + (x2 - x1) * 0.18, my + (y2 - y1) * 0.18, 34), motor.P(mx - (x2 - x1) * 0.18, my - (y2 - y1) * 0.18, 34)],
                      fill=(54, 46, 44))  # vano de las campanas
        # chapitel de cuatro caras y la cruz
        base = motor.box_pts(tx, ty, dx, dy, 4.8, 4.8)
        apex = motor.P(tx, ty, CHURCH_TOWER_H)
        faces = sorted(zip(base, base[1:] + base[:1]), key=lambda s: -(s[0][0] + s[1][0] + s[0][1] + s[1][1]))
        for (x1, y1), (x2, y2) in faces:
            nx, ny = y2 - y1, -(x2 - x1)
            k = 0.72 + 0.23 * motor.face(nx, ny)
            motor.d.polygon([motor.P(x1, y1, 35), motor.P(x2, y2, 35), apex], fill=motor.shade(tile, k))
        motor.d.line([apex, (apex[0], apex[1] - 5)], fill=(60, 56, 52), width=1)
        motor.d.line([(apex[0] - 1, apex[1] - 4), (apex[0] + 1, apex[1] - 4)], fill=(60, 56, 52), width=1)

    motor.draw_building(e, pts, nave_h, facade=cream, roof=tile, plain=True)
    # ventanales altos de la nave
    for x1, y1, x2, y2, nx, ny, WL in motor.visible_walls(pts):
        for i in range(int(WL / 5)):
            t = (i + 0.5) / int(WL / 5)
            wx, wy = x1 + (x2 - x1) * t, y1 + (y2 - y1) * t
            motor.d.line([motor.P(wx, wy, 4), motor.P(wx, wy, 10)], fill=motor.shade(motor.WIN_DAY, 0.75 + 0.15 * motor.face(nx, ny)), width=1)
    tower()


def sombra(pts):
    """La del campanario, que sale por encima de la nave."""
    tx, ty, ddx, ddy, _, _ = church_tower(pts)
    tp = motor.box_pts(tx, ty, ddx, ddy, 6, 6)
    motor.cast(tp + tp[:1], CHURCH_TOWER_H - 4)


def escena(b, pts):
    """En scene.json: la nave es el cuerpo y el campanario va en tres piezas (fuste, campanas y la punta)."""
    tx, ty, ddx, ddy, _, _ = church_tower(pts)
    b["h"] = CHURCH_TOWER_H
    b["est"] = True
    b["x"] = [{"p": motor.flat(motor.box_pts(tx, ty, ddx, ddy, 6, 6)), "z0": 0, "z1": 30},
              {"p": motor.flat(motor.box_pts(tx, ty, ddx, ddy, 4.8, 4.8)), "z0": 30, "z1": 35},
              {"p": motor.flat(motor.box_pts(tx, ty, ddx, ddy, 4.8, 4.8)), "z0": 35, "z1": CHURCH_TOWER_H, "apex": 1}]
    b["nave"] = CHURCH_NAVE_H


FICHAS = {CHURCH_ID: {"base": CHURCH_NAVE_H, "dibujar": lambda e, pts, h: draw_church(e, pts), "sombra": sombra,
                      "escena": escena}}

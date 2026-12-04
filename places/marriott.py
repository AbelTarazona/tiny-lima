"""El JW Marriott de Miraflores: podio de vidrio y torre en medialuna."""
import engine as motor


# Las partes se arman desde el centro de la planta con ejes y offsets que pasan por rot(), asi que son las
# mismas en todas las vistas.
MARRIOTT_ID = 28993400
MARRIOTT_U = (0.522, -0.853)  # eje largo de la medialuna, sin girar: va de noroeste a sureste
MARRIOTT_PODIUM, MARRIOTT_ROOF, MARRIOTT_TOP = 14.0, 89.5, 92.0


def marriott_tower(pts):
    return motor.clip_band(pts, MARRIOTT_U, -38, 22)  # la torre de vidrio; el resto de la medialuna es el podio


def marriott_parts(pts):
    t = marriott_tower(pts)
    tx, ty = motor.centroid(t + t[:1])
    ux, uy = motor.rot(*MARRIOTT_U)
    return [{"p": t, "z0": MARRIOTT_PODIUM, "z1": MARRIOTT_ROOF, "w": 1},
            {"p": motor.box_pts(tx, ty, ux, uy, 22, 7), "z0": MARRIOTT_ROOF, "z1": MARRIOTT_TOP}]  # cuarto de maquinas


def draw_marriott(e, pts, h):
    """JW Marriott: podio de vidrio claro con fajas blancas y la torre de vidrio verde azulado en
    medialuna, con una faja clara cada tres pisos (Arquitectonica, ~25 pisos, 92 m)."""
    pod, white, teal, top = (150, 178, 192), (236, 240, 240), (115, 168, 176), (196, 202, 204)
    zp = MARRIOTT_PODIUM
    walls = motor.visible_walls(pts[:-1])
    door = max(walls, key=lambda w: w[6]) if walls else None  # la entrada, en la pared mas larga
    flips, ol = motor.flip_set(pts[:-1]), motor.deep(pod)
    for w in walls:
        x1, y1, x2, y2, nx, ny, L = w
        sun = motor.face(nx, ny)
        k = 0.78 + 0.22 * sun
        motor.quad(x1, y1, x2, y2, 0, zp, motor.shade(pod, k))
        for wx, wy in motor.along(x1, y1, x2, y2, L, 2.6):  # parantes del vidrio
            motor.d.line([motor.P(wx, wy, 0.6), motor.P(wx, wy, 4)], fill=motor.shade(pod, k * 0.86), width=1)
            motor.d.line([motor.P(wx, wy, 5.6), motor.P(wx, wy, 12.6)], fill=motor.shade(pod, k * 0.86), width=1)
        for za, zb in ((4, 5.6), (12.6, zp)):  # las fajas blancas del casino
            motor.quad(x1, y1, x2, y2, za, zb, motor.shade(white, 0.86 + 0.14 * sun))
        if w is door and L > 10:
            ax, ay = x1 + (x2 - x1) * 0.35, y1 + (y2 - y1) * 0.35
            bx, by = x1 + (x2 - x1) * 0.65, y1 + (y2 - y1) * 0.65
            motor.quad(ax, ay, bx, by, 0, 3.2, motor.shade((54, 66, 78), k))
        motor.d.line([motor.P(x1, y1, 0), motor.P(x1, y1, zp)], fill=motor.shade(pod, k * 0.74), width=1)
        motor.d.line([motor.P(x1, y1, 0), motor.P(x2, y2, 0)], fill=ol, width=1)
        for vx, vy in ((x1, y1), (x2, y2)):
            if (vx, vy) in flips:
                motor.d.line([motor.P(vx, vy, 0), motor.P(vx, vy, zp)], fill=ol, width=1)
    motor.d.polygon([motor.P(x, y, zp) for x, y in pts], fill=top, outline=motor.shade(top, 1.1))
    motor.back_edges(pts[:-1], zp, ol)
    # las torres de enfriamiento sobre el podio, al sureste; de la torre, solo las que quedan delante
    tower = marriott_tower(pts)
    tip = motor.clip_band(pts, MARRIOTT_U, 18, 22)
    ex, ey = motor.centroid(tip + tip[:1])  # el extremo sureste de la torre
    cooling = []
    for s in (28, 33, 38, 43):
        b = motor.clip_band(pts, MARRIOTT_U, s - 1, s + 1)
        if len(b) >= 3:
            cooling.append(motor.centroid(b + b[:1]))
    cooling.sort(key=lambda c: -(c[0] + c[1]))

    def coolers(front):
        for x, y in cooling:
            if (x + y < ex + ey) == front:
                motor.draw_prism(motor.ngon(x, y, 1.6, 10), zp, zp + 3, (214, 216, 216), top=(96, 102, 108))
                motor.d.ellipse([*(v - 1 for v in motor.P(x, y, zp + 3)), *(v + 1 for v in motor.P(x, y, zp + 3))], fill=(70, 74, 80))

    coolers(False)
    tflips, tol = motor.flip_set(tower), motor.deep(teal)
    for x1, y1, x2, y2, nx, ny, L in motor.visible_walls(tower):
        sun = motor.face(nx, ny)
        col = motor.shade(teal, 0.72 + 0.28 * sun)
        motor.quad(x1, y1, x2, y2, zp, MARRIOTT_ROOF, col)
        for wx, wy in motor.along(x1, y1, x2, y2, L, 3.2):  # juntas del muro cortina
            motor.d.line([motor.P(wx, wy, zp), motor.P(wx, wy, MARRIOTT_ROOF - 3)], fill=motor.shade(col, 0.9), width=1)
        z = zp + 3.1 * 3
        while z < MARRIOTT_ROOF - 4:  # una faja gris clara cada tres pisos
            motor.quad(x1, y1, x2, y2, z, z + 0.9, motor.shade((214, 222, 222), 0.82 + 0.18 * sun))
            z += 3.1 * 3
        motor.quad(x1, y1, x2, y2, MARRIOTT_ROOF - 3, MARRIOTT_ROOF, motor.shade(white, 0.84 + 0.16 * sun))  # coronamiento
        motor.d.line([motor.P(x1, y1, zp), motor.P(x1, y1, MARRIOTT_ROOF)], fill=motor.shade(col, 0.8), width=1)
        for vx, vy in ((x1, y1), (x2, y2)):
            if (vx, vy) in tflips:
                motor.d.line([motor.P(vx, vy, zp), motor.P(vx, vy, MARRIOTT_ROOF)], fill=tol, width=1)
    motor.d.polygon([motor.P(x, y, MARRIOTT_ROOF) for x, y in tower], fill=top, outline=motor.shade(white, 1.0))
    motor.back_edges(tower, MARRIOTT_ROOF, tol)
    mech = marriott_parts(pts)[1]
    motor.draw_prism(mech["p"], mech["z0"], mech["z1"], (190, 194, 196), outline=True)
    coolers(True)


FICHAS = {MARRIOTT_ID: {"base": MARRIOTT_PODIUM, "top": MARRIOTT_TOP, "parts": marriott_parts,
                        "dibujar": draw_marriott}}

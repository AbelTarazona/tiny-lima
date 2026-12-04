"""La Huaca Pucllana (Miraflores): la piramide escalonada de adobitos, armada a mano sobre el sitio de OSM."""
import math

import engine as motor


HUACA_ADOBE = (176, 138, 98)   # los muros de adobitos de la piramide
HUACA_TERRACE = (216, 192, 150)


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
        if motor.signed_area(ring + ring[:1]) < 0:
            ring = ring[::-1]
        rings.append(ring)
    return rings


def huaca_parts(pts):
    rings = huaca_rings(lambda lx, ly: motor.at_local(pts, lx, ly))
    dz = HUACA_TOP / HUACA_LEVELS
    return [{"p": r, "z0": i * dz, "z1": (i + 1) * dz} for i, r in enumerate(rings)]


def draw_huaca(e, pts, h):
    """Huaca Pucllana: siete plataformas de muros de adobitos puestos de canto, como libros en un estante
    (la tecnica del librero), con los pisos de tierra apisonada. Se dibuja de abajo hacia arriba: cada
    plataforma esta metida dentro de la de abajo, asi que la de arriba nunca queda tapada por una de abajo."""
    ol = motor.deep(HUACA_ADOBE)
    for i, q in enumerate(huaca_parts(pts)):
        z0, z1 = q["z0"], q["z1"]
        zm = (z0 + z1) / 2
        edge = i in (0, HUACA_LEVELS - 1)  # contorno solo en la base y la cima: los escalones juntos haran una franja
        flips = motor.flip_set(q["p"]) if i == 0 else set()
        for x1, y1, x2, y2, nx, ny, L in motor.visible_walls(q["p"]):
            sun = motor.face(nx, ny)
            col = motor.shade(HUACA_ADOBE, 0.66 + 0.3 * sun)
            motor.quad(x1, y1, x2, y2, z0, z1, col)
            joint = motor.shade(col, 0.84)
            motor.d.line([motor.P(x1, y1, zm), motor.P(x2, y2, zm)], fill=joint, width=1)  # la junta entre las dos hiladas
            for j, (wx, wy) in enumerate(motor.along(x1, y1, x2, y2, L, 1.4)):  # los adobitos de canto
                za, zb = (z0 + 0.3, zm - 0.3) if j % 2 else (zm + 0.3, z1 - 0.3)
                motor.d.line([motor.P(wx, wy, za), motor.P(wx, wy, zb)], fill=joint, width=1)
            motor.d.line([motor.P(x1, y1, z1), motor.P(x2, y2, z1)], fill=motor.shade(col, 1.16), width=1)  # el canto que agarra la luz
            if i == 0:
                motor.d.line([motor.P(x1, y1, 0), motor.P(x2, y2, 0)], fill=ol, width=1)
            for vx, vy in ((x1, y1), (x2, y2)):
                if (vx, vy) in flips:
                    motor.d.line([motor.P(vx, vy, z0), motor.P(vx, vy, z1)], fill=ol, width=1)
        top = HUACA_TERRACE if i < HUACA_LEVELS - 1 else motor.shade(HUACA_TERRACE, 1.04)
        motor.d.polygon([motor.P(x, y, z1) for x, y in q["p"]], fill=top, outline=motor.shade(top, 0.86))
        if edge:
            motor.back_edges(q["p"], z1, ol)


def preparar(e, pts):
    """El sitio entero se puede elegir, pero se ordena por donde esta la piramide, no el sitio."""
    e = dict(e, tags=dict(e.get("tags", {}), building="huaca"))
    r0 = huaca_rings(lambda lx, ly: motor.at_local(pts, lx, ly))[0]
    cx, cy = motor.centroid(r0 + r0[:1])
    return e, cx, cy


def fuera(e):
    """La base de la piramide en el mundo: en OSM hay arboles mapeados en su contorno y los caminos de la
    visita guiada pasan por encima, pero no hay arboles ni peatones dentro de la piramide."""
    hc = motor.centroid([motor.to_w(q["lat"], q["lon"]) for q in e["geometry"]])
    base = huaca_rings(lambda lx, ly: (hc[0] + lx, hc[1] + ly))[0]
    return base + base[:1]


# el sitio no tiene building en OSM y no tiene cuerpo base: es solo sus plataformas
FICHAS = {HUACA_ID: {"base": 0.0, "top": HUACA_TOP, "parts": huaca_parts, "dibujar": draw_huaca,
                     "sitio": True, "preparar": preparar, "fuera": fuera}}

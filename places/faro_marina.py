"""El Faro de la Marina, en el parque Antonio Raimondi: torre de hierro azul marino con dos bandas blancas.

OSM no tiene el faro (ni nodo man_made=lighthouse ni edificio): lo que si esta es la plazuela redonda de
adoquines que lo rodea, un footway cerrado de ~23 m de diametro cuyo centro cae a pocos metros de las
coordenadas del faro en Wikipedia (12.1237 S, 77.0401 O). La ficha cuelga de ese anillo como sitio, igual
que la Huaca de su recinto, y la torre se para en su centro.
"""
import math

import engine as motor


FARO_ID = 67701616  # el anillo de la plazuela (highway=footway); el camino se sigue dibujando como siempre
# Wikipedia: torre cilindrica de hierro de 22 m sobre base de concreto, galeria y linterna; azul marino con
# dos bandas blancas, linterna azul. Llego de Punta Coles (Ilo), donde se armo en 1900; aqui desde 1972-73.
FARO_PLINTO, FARO_FUSTE, FARO_GALERIA, FARO_LINTERNA, FARO_TOP = 1.0, 17.6, 18.2, 20.4, 22.0
FARO_R0, FARO_R1 = 1.9, 1.25  # el fuste se angosta hacia arriba
NAVY, WHITE = (36, 50, 96), (236, 238, 234)
BANDAS = ((6.6, 8.6), (12.0, 14.0))


def faro_centro(pts):
    return motor.centroid(pts)


def faro_parts(pts):
    cx, cy = faro_centro(pts)
    return [{"p": motor.ngon(cx, cy, 2.8, 8, math.pi / 8), "z0": 0.0, "z1": FARO_PLINTO},
            {"p": motor.ngon(cx, cy, (FARO_R0 + FARO_R1) / 2, 12), "z0": FARO_PLINTO, "z1": FARO_GALERIA},
            {"p": motor.ngon(cx, cy, 1.0, 12), "z0": FARO_GALERIA, "z1": FARO_LINTERNA},
            {"p": motor.ngon(cx, cy, 1.15, 12), "z0": FARO_LINTERNA, "z1": FARO_TOP, "apex": 1}]


def _cono(cx, cy, r0, r1, z0, z1, color, n=16):
    """Tronco de cono: las caras que miran a la camara, de atras hacia adelante."""
    a, b = motor.ngon(cx, cy, r0, n), motor.ngon(cx, cy, r1, n)
    caras = []
    for i in range(n):
        j = (i + 1) % n
        dx, dy = a[j][0] - a[i][0], a[j][1] - a[i][1]
        L = math.hypot(dx, dy)
        nx, ny = dy / L, -dx / L
        if nx + ny >= 0:
            continue
        caras.append((-(a[i][0] + a[j][0] + a[i][1] + a[j][1]), i, j, nx, ny))
    for _, i, j, nx, ny in sorted(caras):
        motor.d.polygon([motor.P(*a[i], z0), motor.P(*a[j], z0), motor.P(*b[j], z1), motor.P(*b[i], z1)],
                        fill=motor.shade(color, 0.66 + 0.4 * motor.face(nx, ny)))


def draw_faro(e, pts, h):
    """Plinto de concreto, fuste azul marino que se angosta con sus dos bandas blancas, la galeria con
    baranda, la linterna de vidrio y su cupula azul con la veleta."""
    cx, cy = faro_centro(pts)
    concreto = (196, 192, 182)
    motor.draw_prism(motor.ngon(cx, cy, 2.8, 8, math.pi / 8), 0.0, FARO_PLINTO, concreto, outline=True)
    r = lambda z: FARO_R0 + (FARO_R1 - FARO_R0) * (z - FARO_PLINTO) / (FARO_FUSTE - FARO_PLINTO)
    cortes = sorted({FARO_PLINTO, FARO_FUSTE, *(z for b in BANDAS for z in b)})
    for z0, z1 in zip(cortes, cortes[1:]):
        blanca = any(a <= z0 and z1 <= b for a, b in BANDAS)
        _cono(cx, cy, r(z0), r(z1), z0, z1, WHITE if blanca else NAVY)
    for k in (0.35, 0.7):  # dos ventanitas de la escalera, en la cara que se ve
        x, y = cx - 0.7 * FARO_R0, cy - 0.7 * FARO_R0
        z = FARO_PLINTO + k * (FARO_FUSTE - FARO_PLINTO)
        motor.d.line([motor.P(x, y, z), motor.P(x, y, z + 0.9)], fill=(150, 170, 196), width=1)
    # la galeria: un disco volado y su baranda
    gal = motor.ngon(cx, cy, 2.0, 16)
    motor.draw_prism(gal, FARO_FUSTE, FARO_GALERIA, NAVY)
    for x, y in gal:
        if (x - cx) + (y - cy) < 0.5:  # solo los parantes de adelante; los de atras quedan tapados
            motor.d.line([motor.P(x, y, FARO_GALERIA), motor.P(x, y, FARO_GALERIA + 1.0)], fill=motor.shade(NAVY, 1.4), width=1)
    motor.d.polygon([motor.P(x, y, FARO_GALERIA + 1.0) for x, y in gal], outline=motor.shade(NAVY, 1.5))
    # la linterna: vidrio claro con montantes oscuros
    lin = motor.ngon(cx, cy, 1.0, 12)
    motor.draw_prism(lin, FARO_GALERIA, FARO_LINTERNA, (206, 222, 228), edge=False)
    for x, y in lin:
        if (x - cx) + (y - cy) < 0:
            motor.d.line([motor.P(x, y, FARO_GALERIA), motor.P(x, y, FARO_LINTERNA)], fill=NAVY, width=1)
    motor.d.ellipse([*(v - 1 for v in motor.P(cx, cy, FARO_GALERIA + 1.2)), *(v + 1 for v in motor.P(cx, cy, FARO_GALERIA + 1.2))],
                    fill=(255, 244, 196))  # la lampara
    motor.draw_spire(motor.ngon(cx, cy, 1.15, 12), FARO_LINTERNA, FARO_TOP, NAVY)


def preparar(e, pts):
    """Entra como el faro, no como camino: sin las etiquetas del footway (surface pasaria a scene.json)."""
    return dict(e, tags={"building": "lighthouse", "man_made": "lighthouse", "name": "Faro de la Marina",
                         "height": str(FARO_TOP)}), *faro_centro(pts)


def fuera(e):
    """La plazuela en el mundo, encogida un poco: sin arboles adentro, pero el anillo y los caminos que
    llegan a el (sus vertices caen justo en el borde) siguen siendo sendas para los peatones."""
    w = [motor.to_w(q["lat"], q["lon"]) for q in e["geometry"]]
    cx, cy = motor.centroid(w)
    return [(cx + 0.85 * (x - cx), cy + 0.85 * (y - cy)) for x, y in w]


FICHAS = {FARO_ID: {"base": 0.0, "top": FARO_TOP, "parts": faro_parts, "dibujar": draw_faro, "sitio": True,
                    "preparar": preparar, "fuera": fuera}}

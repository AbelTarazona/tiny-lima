"""Post para X: la marca nueva («Testigo»). 1600 x 900, con las letras, el color y el símbolo de marca.py.

Uso: python social/make_post_marca.py [salida.png]   (por defecto social/post_x_marca.png)

No redibuja la marca: toma de marca.py la ficha de la ciudad, las fuentes ya con el ancho de su cota y el
testigo hecho del render. Se dibuja al doble y se reduce, como la portada.
"""
import json
import sys
from pathlib import Path

from PIL import Image, ImageDraw

RAIZ = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(RAIZ))
import marca  # noqa: E402

OUT = Path(sys.argv[1]) if len(sys.argv) > 1 else RAIZ / "social" / "post_x_marca.png"
S, W, H, MARGEN, PIE = 2, 1600, 900, 96, 92
DIM = "#a7a3b3"  # = --dim del visor

datos = json.loads((marca.MARCA / "ciudades.json").read_text(encoding="utf-8"))
slug = datos["visor"]
c = datos["ciudades"][slug]
m = marca.marca_de(slug, c)
L = marca.letras(m)
if not L:
    sys.exit("hace falta fonttools y brotli (pip install fonttools brotli)")
crop = marca.recorte(marca.RAIZ / c["render"])

im = Image.new("RGB", (W * S, H * S), marca.NOCHE)
d = ImageDraw.Draw(im)


def escribe(letra, glifos, x0, y, cuerpo, color):
    f = letra.pil(round(cuerpo * S))
    for ch, _, x in glifos:
        d.text((round((x0 + x) * S), round(y * S)), ch, font=f, fill=color, anchor="ls")


def linea(letra, texto, x, y, cuerpo, color, apretado=0):
    """Un renglón con su línea de base en y. Devuelve su ancho."""
    glifos, ancho = letra.avances(texto, cuerpo, apretado)
    escribe(letra, glifos, x, y, cuerpo, color)
    return ancho


def pega(sim, e, x, y):
    """El símbolo a e aumentos, sin suavizar y en píxeles enteros del resultado."""
    g = sim.resize((sim.width * e * S, sim.height * e * S), Image.NEAREST)
    im.paste(g, (round(x) * S, round(y) * S), g)


# el testigo, grande a la derecha, apoyado sobre la etiqueta
sim = marca.testigo(marca.tapa(crop, 64), m["cota"], m["vertiente"], 100, 4)
e = 9
xs = W - 80 - sim.width * e
pega(sim, e, xs, H - PIE - 70 - sim.height * e)

# arriba: de qué trata
mono = L["mono"]
linea(mono, "NUEVA MARCA", MARGEN, 76, 26, m["acento"], 0.08)

# el nombre, como en el visor (el testigo va más abajo, así que no compiten por el ancho)
n = marca.nombre_compuesto(L, m, 150, 116, tope=W - 2 * MARGEN)
for clave, letra, color in (("i", L["px"], m["acento"]), ("b", L["marca"], marca.CLARO)):
    cuerpo, x, y, glifos = n[clave]
    escribe(letra, glifos, MARGEN + x, 128 + y, cuerpo, color)

ui = L["ui"]
y = 128 + n["alto"] + 78
linea(ui, marca.LEMA, MARGEN, y, 44, marca.CLARO)

# las tres reglas: cada dato de la ciudad y lo que decide
y += 104
linea(ui, "No se dibuja a mano: sale de tres datos de la ciudad.", MARGEN, y, 32, DIM)
col = MARGEN + 300
filas = [
    (f"{m['cota']} M", None, "la forma del nombre"),
    (m["piso"].upper(), m["acento"], "el color"),
    ("EL MAPA", "simbolo", "el símbolo"),
]
for dato, extra, que in filas:
    y += 76
    x = MARGEN
    if extra == "simbolo":
        chico = marca.testigo(marca.tapa(crop, 16), m["cota"], m["vertiente"], 800, 1)
        pega(chico, 3, x, y - chico.height * 3 + 4)
        x += chico.width * 3 + 16
    elif extra:
        d.rectangle((x * S, (y - 30) * S, (x + 30) * S, y * S), fill=extra)
        x += 46
    linea(mono, dato, x, y, 34, m["acento"], 0.04)
    linea(ui, "→  " + que, col, y, 38, marca.CLARO)

# la etiqueta: el dominio y la muestra, en tinta sobre papel
d.rectangle((0, (H - PIE) * S, W * S, H * S), fill=marca.PAPEL)
cuerpo = 28
yb = H - PIE / 2 + mono.caja / mono.upm * cuerpo / 2
linea(mono, c["dominio"].upper(), MARGEN, yb, cuerpo, marca.TINTA, 0.05)
der, ancho = mono.avances(m["subtitulo"].upper(), cuerpo, 0.05)
escribe(mono, der, W - MARGEN - ancho + 0.05 * cuerpo, yb, cuerpo, marca.TINTA)

im.reduce(S).save(OUT, optimize=True)
print(OUT)

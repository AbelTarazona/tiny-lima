"""Portada del proyecto (2400×1350, 16:9): composición centrada en el estilo de los posts.

Noche azul con la cuadrícula isométrica, el título arriba al centro y Miraflores entero debajo,
con el mar saliendo por el borde inferior.

Uso: python social/make_portada.py <raíz del proyecto> <salida.png>
"""
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = Path(sys.argv[1])
OUT = Path(sys.argv[2])
W, H = 2400, 1350
F = "C:/Windows/Fonts/"

BG_TOP, BG_BOT = np.array((8, 12, 28)), np.array((8, 28, 52))
BLUE = (88, 185, 240)
YELLOW = (250, 200, 70)
CREAM = (245, 242, 235)
MUTED = (160, 180, 205)
RENDER_BG = np.array((14, 13, 19))  # fondo de los renders de out/


def font(name, size):
    return ImageFont.truetype(F + name, size)


# --- el mapa, recortado sobre su fondo ---
full = Image.open(ROOT / "docs/muestras/full.png").convert("RGB")
MAP_W = 2060
scale = MAP_W / full.width
MAP_H = round(full.height * scale)
MX, MY = (W - MAP_W) // 2, 455

arr = np.asarray(full).astype(np.int16)
alpha = (np.abs(arr - RENDER_BG).max(axis=2) > 8).astype(np.uint8) * 255
rgba = np.dstack([arr.astype(np.uint8), alpha])
city = Image.fromarray(rgba, "RGBA").resize((MAP_W, MAP_H), Image.LANCZOS)

# ejes isométricos del mapa (esquinas del suelo en full.png): para alinear la cuadrícula
LEFT, TOP, BOT = np.array((6.0, 904.0)), np.array((1556.0, 68.0)), np.array((1494.0, 1685.0))
u = (TOP - LEFT) * scale  # hacia el este
v = (BOT - LEFT) * scale  # hacia el sur
O = LEFT * scale + (MX, MY)


def at(x, y):
    """Punto de full.png llevado al lienzo."""
    return (MX + x * scale, MY + y * scale)


# --- fondo ---
yy = np.linspace(0, 1, H)[:, None, None]
img = Image.fromarray((BG_TOP * (1 - yy) + BG_BOT * yy).repeat(W, axis=1).astype(np.uint8), "RGB").convert("RGBA")

grid = Image.new("RGBA", (W, H), (0, 0, 0, 0))
gd = ImageDraw.Draw(grid)
for k in range(-30, 31):
    for a, b in ((u, v), (v, u)):
        p0, p1 = O + k * a / 4 - 6 * b, O + k * a / 4 + 6 * b
        gd.line([tuple(p0), tuple(p1)], fill=BLUE + (18,), width=2)
# la cuadrícula se apaga hacia arriba para no ensuciar el título
fade = np.clip((np.linspace(0, 1, H) - 0.15) / 0.45, 0, 1)
ga = np.asarray(grid).copy()
ga[..., 3] = (ga[..., 3] * fade[:, None]).astype(np.uint8)
img = Image.alpha_composite(img, Image.fromarray(ga, "RGBA"))

# halo detrás del mapa
halo = Image.new("RGBA", (W, H), (0, 0, 0, 0))
ImageDraw.Draw(halo).ellipse((W / 2 - 900, 620, W / 2 + 900, 1300), fill=(60, 140, 220, 70))
img = Image.alpha_composite(img, halo.filter(ImageFilter.GaussianBlur(140)))

# sombra del mapa
sh = Image.new("RGBA", (W, H), (0, 0, 0, 0))
sa = city.split()[3].point(lambda a: int(a * 0.7))
sh.paste(Image.new("RGBA", city.size, (0, 4, 12, 255)), (MX + 10, MY + 34), sa)
img = Image.alpha_composite(img, sh.filter(ImageFilter.GaussianBlur(26)))
img.alpha_composite(city, (MX, MY))

d = ImageDraw.Draw(img)


def center_text(y, parts):
    """parts: [(texto, fuente, color)] en una línea centrada; y es la parte de arriba del texto."""
    total = sum(d.textlength(t, font=f) for t, f, _ in parts)
    x = (W - total) / 2
    for t, f, c in parts:
        d.text((x, y), t, font=f, fill=c, anchor="ls" if False else None)
        x += d.textlength(t, font=f)


def spaced(txt, f, sp):
    return sum(d.textlength(ch, font=f) for ch in txt) + sp * (len(txt) - 1)


def draw_spaced(x, y, txt, f, fill, sp):
    for ch in txt:
        d.text((x, y), ch, font=f, fill=fill)
        x += d.textlength(ch, font=f) + sp
    return x


# --- encabezado centrado ---
kf, kf01 = font("consolab.ttf", 32), font("consolab.ttf", 44)
pre, num, post = "DISTRITO ", "01", " / 43"
sp = 4
wk = spaced(pre, kf, sp) + sp + spaced(num, kf01, sp) + sp + spaced(post, kf, sp)
x = (W - wk) / 2
x = draw_spaced(x, 104, pre, kf, MUTED, sp) + sp
x = draw_spaced(x, 92, num, kf01, YELLOW, sp) + sp
draw_spaced(x, 104, post, kf, MUTED, sp)

title_f = font("segoeuib.ttf", 168)
tw = d.textlength("Tiny Lima", font=title_f)
d.text(((W - tw) / 2, 128), "Tiny Lima", font=title_f, fill=CREAM)

sub_f = font("segoeuisl.ttf", 42)
for i, line in enumerate(("Lima en miniatura, dibujada por código.",)):
    lw = d.textlength(line, font=sub_f)
    d.text(((W - lw) / 2, 352 + i * 54), line, font=sub_f, fill=(205, 218, 235))


# --- marcadores sobre el mapa ---
def pin(px, py, label, sub=None, up=120, accent=YELLOW, dark=False):
    lf, sf = font("consolab.ttf", 30), font("consola.ttf", 22)
    lw = d.textlength(label, font=lf)
    sw = d.textlength(sub, font=sf) if sub else 0
    bw = max(lw, sw) + 40
    bh = 54 + (30 if sub else 0)
    bx, by = px - bw / 2, py - up - bh
    d.line([(px, by + bh), (px, py)], fill=accent, width=4)
    d.ellipse((px - 9, py - 9, px + 9, py + 9), fill=accent)
    if dark:
        d.rounded_rectangle((bx, by, bx + bw, by + bh), radius=10, fill=(10, 20, 40, 235), outline=accent, width=3)
        fg = CREAM
    else:
        d.rounded_rectangle((bx, by, bx + bw, by + bh), radius=10, fill=accent)
        fg = (20, 20, 30)
    d.text((px - lw / 2, by + 10), label, font=lf, fill=fg)
    if sub:
        d.text((px - sw / 2, by + 48), sub, font=sf, fill=accent if dark else (60, 50, 20))


pin(*at(1611, 452), "PARQUE KENNEDY", up=150)
pin(*at(1925, 1192), "ROSA NÁUTICA", up=100, accent=BLUE, dark=True)
pin(*at(900, 1128), "COSTA VERDE", up=300, accent=BLUE, dark=True)

foot = font("segoeui.ttf", 24)
txt = "Datos © colaboradores de OpenStreetMap (ODbL)"
d.text((W - 36 - d.textlength(txt, font=foot), H - 48), txt, font=foot, fill=(150, 170, 195))
url = font("consolab.ttf", 28)
d.text((36, H - 52), "tinylima.com", font=url, fill=CREAM)

img.convert("RGB").save(OUT, optimize=True)
print(OUT, img.size)

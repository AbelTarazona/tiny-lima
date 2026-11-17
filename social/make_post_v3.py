"""Post para X, diseño 3: Miraflores como la primera pieza de un tablero de distritos.

Uso: python social/make_post_v3.py <raíz del proyecto> <salida.png>
"""
import random
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = Path(sys.argv[1])
OUT = Path(sys.argv[2])
W, H = 1600, 900
F = "C:/Windows/Fonts/"
SS = 2  # supersampling para líneas suaves


def font(name, size):
    return ImageFont.truetype(F + name, size)


BG_TOP, BG_BOT = np.array((10, 14, 30)), np.array((6, 22, 40))
BLUE = (88, 185, 240)
YELLOW = (250, 200, 70)
CREAM = (245, 242, 235)
SEA = (34, 104, 150)

# --- geometría del mapa en preview_h0 (esquinas del suelo, sin el espesor del borde) ---
S = 0.58
L0 = np.array((0.0, 452.0))
R0 = np.array((1598.0, 411.0))
B0 = np.array((753.0, 838.0))
T0 = L0 + R0 - B0
u = (T0 - L0) * S  # hacia el este (arriba a la derecha)
v = (B0 - L0) * S  # hacia el sur (abajo a la derecha)
CENTER = np.array((1030.0, 430.0))
L = CENTER - (u + v) / 2  # esquina izquierda de Miraflores en el lienzo

# norte = -v, este = +u, sur = +v, oeste (mar) = -u
DISTRICTS = {
    (0, -1): "SAN ISIDRO",
    (1, 0): "SURQUILLO",
    (0, 1): "BARRANCO",
    (1, -1): "SAN BORJA",
    (1, 1): "SURCO",
    (0, -2): "LINCE",
    (0, 2): "CHORRILLOS",
    (2, 0): "LA MOLINA",
    (-1, -2): "MAGDALENA",
}
OCEAN = {(-1, 0), (-1, 1), (-1, -1), (-2, 0), (-2, 1), (-2, -1), (-2, 2), (-1, 2), (0, 3), (-2, -2), (-2, 3), (-1, 3)}


def corners(i, j, scale=1.0):
    o = L + i * u + j * v
    pts = [o, o + u, o + u + v, o + v]
    return [tuple(p * scale) for p in pts]


# --- fondo ---
yy = np.linspace(0, 1, H)[:, None, None]
bg = (BG_TOP * (1 - yy) + BG_BOT * yy).repeat(W, axis=1).astype(np.uint8)
img = Image.fromarray(bg, "RGB").convert("RGBA")

# cuadrícula isométrica tenue en todo el lienzo (supersampleada)
grid = Image.new("RGBA", (W * SS, H * SS), (0, 0, 0, 0))
gd = ImageDraw.Draw(grid)
for k in range(-12, 13):
    for a, b in ((u, v), (v, u)):
        p0 = (L + k * a / 4 - 12 * b) * SS
        p1 = (L + k * a / 4 + 12 * b) * SS
        gd.line([tuple(p0), tuple(p1)], fill=(88, 185, 240, 16), width=SS)
img = Image.alpha_composite(img, grid.resize((W, H), Image.LANCZOS))

# --- mar ---
sea = Image.new("RGBA", (W * SS, H * SS), (0, 0, 0, 0))
sd = ImageDraw.Draw(sea)
for (i, j) in OCEAN:
    sd.polygon(corners(i, j, SS), fill=SEA + (255,))
sea = sea.resize((W, H), Image.LANCZOS)
# se desvanece hacia la izquierda y hacia abajo
xx = np.linspace(0, 1, W)[None, :]
yy2 = np.linspace(0, 1, H)[:, None]
fade = np.clip(0.25 + 0.55 * xx + 0.15 * (1 - yy2), 0, 0.85)
a = np.array(sea.split()[3]).astype(float) * fade
sea.putalpha(Image.fromarray(a.astype(np.uint8)))
img = Image.alpha_composite(img, sea)
# olas
rnd = random.Random(7)
wv = Image.new("RGBA", (W, H), (0, 0, 0, 0))
wd = ImageDraw.Draw(wv)
for _ in range(140):
    x, y = rnd.uniform(0, W), rnd.uniform(0, H)
    if sea.getpixel((int(x), int(y)))[3] > 40 and not (x < 720 and y > 480):
        wd.line((x, y, x + 14, y - 7), fill=(170, 220, 245, 55), width=2)
img = Image.alpha_composite(img, wv)

# --- distritos fantasma (estilo plano) ---
ghost = Image.new("RGBA", (W * SS, H * SS), (0, 0, 0, 0))
gh = ImageDraw.Draw(ghost)


def dashed(draw, p, q, color, width, dash=14, gap=10):
    p, q = np.array(p), np.array(q)
    d = q - p
    n = np.linalg.norm(d)
    t = 0.0
    while t < n:
        a_ = p + d * (t / n)
        b_ = p + d * (min(t + dash, n) / n)
        draw.line([tuple(a_), tuple(b_)], fill=color, width=width)
        t += dash + gap


for (i, j), name in DISTRICTS.items():
    ring = max(abs(i), abs(j))
    alpha = 200 if ring == 1 else 90
    c = corners(i, j, SS)
    gh.polygon(c, fill=(88, 185, 240, 14 if ring == 1 else 7))
    # edificios en alambre
    r = random.Random(hash(name) & 0xFFFF)
    boxes = []
    for _ in range(34 if ring == 1 else 18):
        aa, bb = r.uniform(0.1, 0.85), r.uniform(0.1, 0.85)
        fw, fd = r.uniform(0.03, 0.07), r.uniform(0.03, 0.07)
        h = r.uniform(12, 55) * S * 2
        boxes.append((aa + bb, aa, bb, fw, fd, h))
    for _, aa, bb, fw, fd, h in sorted(boxes):
        o = L + (i + aa) * u + (j + bb) * v
        base = [o, o + fw * u, o + fw * u + fd * v, o + fd * v]
        top = [p - np.array((0, h)) for p in base]
        col = (88, 185, 240, int(alpha * 0.45))
        gh.polygon([tuple(p * SS) for p in top], fill=(14, 30, 52, int(alpha * 0.6)), outline=col)
        for k in (0, 2, 3):
            gh.line([tuple(base[k] * SS), tuple(top[k] * SS)], fill=col, width=SS)
        gh.line([tuple(base[3] * SS), tuple(base[2] * SS), tuple(base[1] * SS)], fill=col, width=SS)
    for k in range(4):
        dashed(gh, c[k], c[(k + 1) % 4], (88, 185, 240, alpha), 2 * SS)
ghost = ghost.resize((W, H), Image.LANCZOS)
img = Image.alpha_composite(img, ghost)

# --- Miraflores (render real) ---
m = Image.open(ROOT / "out/preview_h0.png").convert("RGBA")
lum = np.array(m.convert("L"))
m.putalpha(Image.fromarray(np.where(lum < 26, 0, 255).astype(np.uint8)))
m = m.resize((int(m.width * S), int(m.height * S)), Image.LANCZOS)
off = (L - L0 * S).round().astype(int)
sh = Image.new("RGBA", (W, H), (0, 0, 0, 0))
shm = Image.new("RGBA", m.size, (0, 0, 0, 255))
shm.putalpha(m.split()[3].point(lambda x: 170 if x else 0))
sh.paste(shm, (int(off[0]) + 8, int(off[1]) + 22), shm)
img = Image.alpha_composite(img, sh.filter(ImageFilter.GaussianBlur(16)))
# halo amarillo alrededor de la pieza activa
halo = Image.new("RGBA", (W * SS, H * SS), (0, 0, 0, 0))
ImageDraw.Draw(halo).polygon(corners(0, 0, SS), outline=YELLOW + (255,), width=4 * SS)
halo = halo.resize((W, H), Image.LANCZOS)
glow = halo.filter(ImageFilter.GaussianBlur(10))
img = Image.alpha_composite(img, glow)
img.alpha_composite(m, (int(off[0]), int(off[1])))

d = ImageDraw.Draw(img)

# --- etiquetas de distritos ---
lab = font("consolab.ttf", 19)
lab2 = font("consola.ttf", 14)
for (i, j), name in DISTRICTS.items():
    ring = max(abs(i), abs(j))
    cpt = L + (i + 0.5) * u + (j + 0.5) * v
    x, y = cpt
    if not (40 < x < W - 40 and 40 < y < H - 40):
        continue
    a_ = 255 if ring == 1 else 120
    tw = max(d.textlength(name, font=lab), d.textlength("proximamente", font=lab2))
    ov = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    od = ImageDraw.Draw(ov)
    od.rounded_rectangle((x - tw / 2 - 12, y - 22, x + tw / 2 + 12, y + 26), radius=6,
                         fill=(8, 16, 32, int(a_ * 0.85)), outline=(88, 185, 240, a_), width=1)
    od.text((x, y - 9), name, font=lab, fill=(225, 238, 250, a_), anchor="mm")
    od.text((x, y + 13), "próximamente", font=lab2, fill=(88, 185, 240, a_), anchor="mm")
    img = Image.alpha_composite(img, ov)
d = ImageDraw.Draw(img)

# pin de Miraflores en la esquina superior de su pieza
top = L + u
px, py = top[0], top[1] - 6
tag = "MIRAFLORES"
tf = font("consolab.ttf", 22)
tw = d.textlength(tag, font=tf)
d.line((px, py, px, py - 46), fill=YELLOW, width=3)
d.ellipse((px - 6, py - 6, px + 6, py + 6), fill=YELLOW)
d.rounded_rectangle((px - tw / 2 - 16, py - 88, px + tw / 2 + 16, py - 46), radius=8, fill=YELLOW)
d.text((px, py - 67), tag, font=tf, fill=(14, 13, 30), anchor="mm")

# --- textos (sobre el mar, abajo a la izquierda) ---
k_f = font("consolab.ttf", 22)
title_f = font("segoeuib.ttf", 104)
sub_f = font("segoeuisl.ttf", 27)
chip_f = font("consolab.ttf", 18)

X0, Y0 = 70, 500
d.text((X0 + 4, Y0), "DISTRITO", font=k_f, fill=(170, 210, 235))
d.text((X0 + 4 + d.textlength("DISTRITO ", font=k_f), Y0 - 6), "01", font=font("consolab.ttf", 30), fill=YELLOW)
d.text((X0 + 4 + d.textlength("DISTRITO ", font=k_f) + 44, Y0), "/ 43", font=k_f, fill=(170, 210, 235))
d.text((X0, Y0 + 24), "Tiny Lima", font=title_f, fill=CREAM)
d.text((X0 + 4, Y0 + 166), "La ciudad en pixel art isométrico. Empecé por\nMiraflores; ahora toca unir los demás.",
       font=sub_f, fill=(215, 225, 238), spacing=8)

ov = Image.new("RGBA", (W, H), (0, 0, 0, 0))
od = ImageDraw.Draw(ov)
cx, cy = X0 + 4, Y0 + 262
for txt, col in (("+ distritos", YELLOW), ("+ detalle en edificios", YELLOW), ("OpenStreetMap", BLUE)):
    tw = d.textlength(txt, font=chip_f)
    od.rounded_rectangle((cx, cy, cx + tw + 24, cy + 34), radius=17, fill=col + (38,), outline=col + (255,), width=2)
    od.text((cx + 12, cy + 7), txt, font=chip_f, fill=(235, 240, 248))
    cx += tw + 36
img = Image.alpha_composite(img, ov)
d = ImageDraw.Draw(img)

d.text((W - 24, H - 18), "Datos © colaboradores de OpenStreetMap (ODbL)", font=font("segoeui.ttf", 15),
       fill=(140, 160, 185), anchor="rs")

img.convert("RGB").save(OUT, optimize=True)
print("ok", OUT)

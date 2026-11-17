"""Historia de Instagram (1080×1920) con el diseño del tablero de distritos.

Uso: python social/make_story.py <raíz del proyecto> <salida.png>
Deja libres ~250 px arriba y ~300 px abajo, donde Instagram pone su interfaz.
"""
import random
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = Path(sys.argv[1])
OUT = Path(sys.argv[2])
W, H = 1080, 1920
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
S = 0.64
L0 = np.array((0.0, 452.0))
R0 = np.array((1598.0, 411.0))
B0 = np.array((753.0, 838.0))
T0 = L0 + R0 - B0
u = (T0 - L0) * S  # hacia el este (arriba a la derecha)
v = (B0 - L0) * S  # hacia el sur (abajo a la derecha)
CENTER = np.array((540.0, 1095.0))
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
OCEAN = {(-1, 0), (-1, 1), (-1, -1), (-2, 0), (-2, 1), (-2, -1), (-2, 2), (-1, 2), (0, 3), (-2, -2), (-2, 3),
         (-1, 3), (0, 4), (-1, 4), (-2, 4), (1, 4), (1, 5), (0, 5), (-3, 2), (-3, 3)}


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
for k in range(-24, 25):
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
fade = np.clip(0.45 + 0.35 * xx, 0, 0.85) + 0 * yy2
a = np.array(sea.split()[3]).astype(float) * fade
sea.putalpha(Image.fromarray(a.astype(np.uint8)))
img = Image.alpha_composite(img, sea)
# olas
rnd = random.Random(7)
wv = Image.new("RGBA", (W, H), (0, 0, 0, 0))
wd = ImageDraw.Draw(wv)
for _ in range(220):
    x, y = rnd.uniform(0, W), rnd.uniform(0, H)
    if sea.getpixel((int(x), int(y)))[3] > 40 and not (1380 < y < 1640):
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

# velos oscuros arriba y abajo para que se lea el texto
veil = np.zeros((H, W, 4), np.uint8)
veil[..., :3] = (8, 12, 26)
ys = np.arange(H, dtype=float)
top_a = np.clip((700 - ys) / 260, 0, 1) * 235
bot_a = np.clip((ys - 1330) / 160, 0, 1) * 225
veil[..., 3] = np.maximum(top_a, bot_a)[:, None].astype(np.uint8)
img = Image.alpha_composite(img, Image.fromarray(veil, "RGBA"))

d = ImageDraw.Draw(img)

# --- etiquetas de distritos ---
lab = font("consolab.ttf", 27)
lab2 = font("consola.ttf", 19)
for (i, j), name in DISTRICTS.items():
    ring = max(abs(i), abs(j))
    if abs(i) + abs(j) != 1:
        continue
    cpt = L + (i + 0.5) * u + (j + 0.5) * v
    x, y = cpt
    if not (700 < y < 1400):
        continue
    a_ = 255
    tw = max(d.textlength(name, font=lab), d.textlength("proximamente", font=lab2))
    x = min(max(x, 36 + tw / 2 + 16), W - 36 - tw / 2 - 16)
    ov = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    od = ImageDraw.Draw(ov)
    od.rounded_rectangle((x - tw / 2 - 16, y - 30, x + tw / 2 + 16, y + 34), radius=8,
                         fill=(8, 16, 32, int(a_ * 0.85)), outline=(88, 185, 240, a_), width=2)
    od.text((x, y - 12), name, font=lab, fill=(225, 238, 250, a_), anchor="mm")
    od.text((x, y + 17), "próximamente", font=lab2, fill=(88, 185, 240, a_), anchor="mm")
    img = Image.alpha_composite(img, ov)
d = ImageDraw.Draw(img)

# pin de Miraflores en la esquina superior de su pieza
top = L + u
px, py = top[0], top[1] - 6
tag = "MIRAFLORES"
tf = font("consolab.ttf", 30)
tw = d.textlength(tag, font=tf)
d.line((px, py, px, py - 56), fill=YELLOW, width=4)
d.ellipse((px - 8, py - 8, px + 8, py + 8), fill=YELLOW)
d.rounded_rectangle((px - tw / 2 - 20, py - 112, px + tw / 2 + 20, py - 56), radius=10, fill=YELLOW)
d.text((px, py - 84), tag, font=tf, fill=(14, 13, 30), anchor="mm")

# --- textos (sobre el mar, abajo a la izquierda) ---
k_f = font("consolab.ttf", 34)
num_f = font("consolab.ttf", 46)
title_f = font("segoeuib.ttf", 158)
sub_f = font("segoeuisl.ttf", 36)
chip_f = font("consolab.ttf", 27)
CX = W / 2

# contador «DISTRITO 01 / 43» centrado
parts = [("DISTRITO ", k_f, (170, 210, 235)), ("01", num_f, YELLOW), (" / 43", k_f, (170, 210, 235))]
total = sum(d.textlength(t, font=f) for t, f, _ in parts)
x = CX - total / 2
for t, f, c in parts:
    d.text((x, 300), t, font=f, fill=c, anchor="ls")
    x += d.textlength(t, font=f)
d.text((CX, 318), "Tiny Lima", font=title_f, fill=CREAM, anchor="ma")
d.text((CX, 535), "La ciudad en pixel art isométrico.\nEmpecé por Miraflores; vienen los demás.",
       font=sub_f, fill=(215, 225, 238), spacing=10, anchor="ma", align="center")

# chips
ov = Image.new("RGBA", (W, H), (0, 0, 0, 0))
od = ImageDraw.Draw(ov)
chips = [("+ distritos", YELLOW), ("+ detalle en edificios", YELLOW)]
gap = 18
ws = [d.textlength(t, font=chip_f) + 36 for t, _ in chips]
cx = CX - (sum(ws) + gap * (len(ws) - 1)) / 2
cy = 1430
for (txt, col), w_ in zip(chips, ws):
    od.rounded_rectangle((cx, cy, cx + w_, cy + 52), radius=26, fill=col + (40,), outline=col + (255,), width=3)
    od.text((cx + w_ / 2, cy + 26), txt, font=chip_f, fill=(240, 242, 248), anchor="mm")
    cx += w_ + gap
# web
url_f = font("segoeuib.ttf", 46)
url = "tinylima.com"
uw = d.textlength(url, font=url_f)
od.rounded_rectangle((CX - uw / 2 - 40, 1515, CX + uw / 2 + 40, 1595), radius=40, fill=CREAM + (255,))
od.text((CX, 1555), url, font=url_f, fill=(14, 20, 40), anchor="mm")
img = Image.alpha_composite(img, ov)
d = ImageDraw.Draw(img)

d.text((CX, 1640), "Datos © colaboradores de OpenStreetMap (ODbL)", font=font("segoeui.ttf", 20),
       fill=(140, 160, 185), anchor="ma")

img.convert("RGB").save(OUT, optimize=True)
print("ok", OUT)

"""Historias extra para Instagram (1080x1920): el aviso (1) y el cierre con la web de proyectos (4).

Uso: python social/make_story_extra.py <raíz del proyecto> <carpeta de salida>
Sale: story_1_teaser.png y story_4_proyectos.png
"""
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

sys.path.insert(0, str(Path(__file__).parent))
from tiles_util import region, view  # noqa: E402

ROOT = Path(sys.argv[1])
OUTDIR = Path(sys.argv[2])
W, H = 1080, 1920
SS = 2
F = "C:/Windows/Fonts/"
BLUE = (88, 185, 240)
YELLOW = (250, 200, 70)
CREAM = (245, 242, 235)
# esquinas del suelo en preview_h0 (ver make_post_v3.py)
L0 = np.array((0.0, 452.0))
R0 = np.array((1598.0, 411.0))
B0 = np.array((753.0, 838.0))
T0 = L0 + R0 - B0


def font(name, size):
    return ImageFont.truetype(F + name, size)


def lattice(S, center):
    u, v = (T0 - L0) * S, (B0 - L0) * S
    L = np.array(center) - (u + v) / 2
    return u, v, L


def corners(u, v, L, i, j, scale=1.0):
    o = L + i * u + j * v
    return [tuple(p * scale) for p in (o, o + u, o + u + v, o + v)]


def background(u, v, L):
    yy = np.linspace(0, 1, H)[:, None, None]
    bg = (np.array((10, 14, 30)) * (1 - yy) + np.array((6, 22, 40)) * yy).repeat(W, axis=1)
    img = Image.fromarray(bg.astype(np.uint8), "RGB").convert("RGBA")
    grid = Image.new("RGBA", (W * SS, H * SS), (0, 0, 0, 0))
    gd = ImageDraw.Draw(grid)
    for k in range(-24, 25):
        for a, b in ((u, v), (v, u)):
            gd.line([tuple((L + k * a / 4 - 12 * b) * SS), tuple((L + k * a / 4 + 12 * b) * SS)],
                    fill=BLUE + (16,), width=SS)
    return Image.alpha_composite(img, grid.resize((W, H), Image.LANCZOS))


def dashed(draw, p, q, color, width, dash=16, gap=11):
    p, q = np.array(p), np.array(q)
    n = np.linalg.norm(q - p)
    t = 0.0
    while t < n:
        draw.line([tuple(p + (q - p) * t / n), tuple(p + (q - p) * min(t + dash, n) / n)], fill=color, width=width)
        t += dash + gap


def ghosts(img, u, v, L, alpha=150):
    lay = Image.new("RGBA", (W * SS, H * SS), (0, 0, 0, 0))
    ld = ImageDraw.Draw(lay)
    for i in (-1, 0, 1):
        for j in (-1, 0, 1):
            if i == j == 0:
                continue
            c = corners(u, v, L, i, j, SS)
            ld.polygon(c, fill=BLUE + (8,))
            for k in range(4):
                dashed(ld, c[k], c[(k + 1) % 4], BLUE + (alpha,), 2 * SS)
    return Image.alpha_composite(img, lay.resize((W, H), Image.LANCZOS))


def veil(img, end=690, span=260):
    """Atenua la reticula detras del titulo."""
    a = (np.clip((end - np.arange(H, dtype=float)) / span, 0, 1) * 215).astype(np.uint8)
    lay = np.zeros((H, W, 4), np.uint8)
    lay[..., :3] = (10, 14, 30)
    lay[..., 3] = a[:, None]
    return Image.alpha_composite(img, Image.fromarray(lay, "RGBA"))


def halo(img, u, v, L):
    h = Image.new("RGBA", (W * SS, H * SS), (0, 0, 0, 0))
    ImageDraw.Draw(h).polygon(corners(u, v, L, 0, 0, SS), outline=YELLOW + (255,), width=4 * SS)
    h = h.resize((W, H), Image.LANCZOS)
    img = Image.alpha_composite(img, h.filter(ImageFilter.GaussianBlur(12)))
    return Image.alpha_composite(img, h)


def centered(d, y, text, f, fill, **kw):
    d.text((W / 2, y), text, font=f, fill=fill, anchor="ma", align="center", **kw)


def pill(img, cy, text, f, fill, color, pad=44, h=84):
    d = ImageDraw.Draw(img)
    tw = d.textlength(text, font=f)
    ov = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    od = ImageDraw.Draw(ov)
    od.rounded_rectangle((W / 2 - tw / 2 - pad, cy - h / 2, W / 2 + tw / 2 + pad, cy + h / 2), radius=h / 2, fill=fill)
    od.text((W / 2, cy), text, font=f, fill=color, anchor="mm")
    return Image.alpha_composite(img, ov)


# ---------------------------------------------------------------- 1) aviso
u, v, L = lattice(0.62, (540, 1010))
img = veil(ghosts(background(u, v, L), u, v, L))
# ventana con forma de pieza que deja ver el pixel art a escala real alrededor del Parque Kennedy
c = corners(u, v, L, 0, 0)
xs, ys = [p[0] for p in c], [p[1] for p in c]
bx0, by0, bx1, by1 = int(min(xs)), int(min(ys)), int(max(xs)) + 1, int(max(ys)) + 1
v0 = view(ROOT, 0)
kx, ky = v0["start"]
crop = region(ROOT, v0, kx - (bx1 - bx0) / 2 + 60, ky - (by1 - by0) / 2 + 40,
              kx + (bx1 - bx0) / 2 + 60, ky + (by1 - by0) / 2 + 40).convert("RGBA")
mask = Image.new("L", (W * SS, H * SS), 0)
ImageDraw.Draw(mask).polygon(corners(u, v, L, 0, 0, SS), fill=255)
mask = mask.resize((W, H), Image.LANCZOS).crop((bx0, by0, bx1, by1))
sh = Image.new("RGBA", (W, H), (0, 0, 0, 0))
sh.paste(Image.new("RGBA", mask.size, (0, 0, 0, 190)), (bx0 + 10, by0 + 26), mask)
img = Image.alpha_composite(img, sh.filter(ImageFilter.GaussianBlur(18)))
img.paste(crop, (bx0, by0), mask)
img = halo(img, u, v, L)

d = ImageDraw.Draw(img)
centered(d, 300, "PRÓXIMAMENTE", font("consolab.ttf", 36), YELLOW)
centered(d, 350, "Algo pequeño\nse viene", font("segoeuib.ttf", 128), CREAM, spacing=0)
centered(d, 1330, "Lima, pieza por pieza.", font("segoeuisl.ttf", 46), (215, 225, 238))
# 1450-1620 queda libre para el sticker de cuenta regresiva
img.convert("RGB").save(OUTDIR / "story_1_teaser.png", optimize=True)
print("ok", OUTDIR / "story_1_teaser.png")

# ---------------------------------------------------------------- 4) cierre
u, v, L = lattice(0.52, (540, 1000))
img = veil(ghosts(background(u, v, L), u, v, L, alpha=110), end=720)
m = Image.open(ROOT / "out/preview_h0.png").convert("RGBA")
lum = np.array(m.convert("L"))
m.putalpha(Image.fromarray(np.where(lum < 26, 0, 255).astype(np.uint8)))
S = 0.52
m = m.resize((int(m.width * S), int(m.height * S)), Image.LANCZOS)
off = (L - L0 * S).round().astype(int)
sh = Image.new("RGBA", (W, H), (0, 0, 0, 0))
shm = Image.new("RGBA", m.size, (0, 0, 0, 255))
shm.putalpha(m.split()[3].point(lambda x: 170 if x else 0))
sh.paste(shm, (int(off[0]) + 8, int(off[1]) + 22), shm)
img = Image.alpha_composite(img, sh.filter(ImageFilter.GaussianBlur(16)))
img = halo(img, u, v, L)
img.alpha_composite(m, (int(off[0]), int(off[1])))

d = ImageDraw.Draw(img)
centered(d, 300, "TINY LIMA · TINYLIMA.COM", font("consolab.ttf", 32), (170, 210, 235))
centered(d, 345, "¿Te gustó?", font("segoeuib.ttf", 140), CREAM)
centered(d, 548, "Tengo más proyectos así.", font("segoeuisl.ttf", 46), (215, 225, 238))
centered(d, 1385, "Míralos en", font("segoeuisl.ttf", 38), (215, 225, 238))
img = pill(img, 1490, "abeltarazona.com/projects", font("segoeuib.ttf", 50), CREAM + (255,), (14, 20, 40), h=96)
img.convert("RGB").save(OUTDIR / "story_4_proyectos.png", optimize=True)
print("ok", OUTDIR / "story_4_proyectos.png")

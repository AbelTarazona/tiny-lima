import sys
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont, ImageFilter

ROOT = Path(sys.argv[1])
OUT = Path(sys.argv[2])
W, H = 1600, 900
F = "C:/Windows/Fonts/"

def font(name, size):
    return ImageFont.truetype(F + name, size)

# --- fondo: degradado azul noche ---
bg = Image.new("RGB", (W, H))
top, bot = (14, 13, 30), (8, 18, 34)
px = bg.load()
for y in range(H):
    t = y / (H - 1)
    c = tuple(int(top[i] * (1 - t) + bot[i] * t) for i in range(3))
    for x in range(W):
        px[x, y] = c
img = bg.convert("RGBA")

# brillo suave detrás del mapa
glow = Image.new("RGBA", (W, H), (0, 0, 0, 0))
gd = ImageDraw.Draw(glow)
gd.ellipse((620, 120, 1640, 900), fill=(40, 110, 170, 70))
glow = glow.filter(ImageFilter.GaussianBlur(120))
img = Image.alpha_composite(img, glow)

# --- mapa: quitar fondo oscuro del render ---
m = Image.open(ROOT / "out/preview_h0.png").convert("RGBA")
r, g, b, a = m.split()
mask = Image.eval(Image.merge("RGB", (r, g, b)).convert("L"), lambda v: 0 if v < 26 else 255)
m.putalpha(mask)
scale = 0.80
m = m.resize((int(m.width * scale), int(m.height * scale)), Image.LANCZOS)
mx, my = 575, 150
shadow = Image.new("RGBA", (W, H), (0, 0, 0, 0))
sh = Image.new("RGBA", m.size, (0, 0, 0, 150))
sh.putalpha(m.split()[3].point(lambda v: 150 if v else 0))
shadow.paste(sh, (mx + 10, my + 30), sh)
shadow = shadow.filter(ImageFilter.GaussianBlur(22))
img = Image.alpha_composite(img, shadow)
img.alpha_composite(m, (mx, my))

d = ImageDraw.Draw(img)

# --- textos ---
kicker = font("consolab.ttf", 26)
title = font("segoeuib.ttf", 132)
sub = font("segoeuisl.ttf", 32)
small = font("segoeui.ttf", 24)
chipf = font("consolab.ttf", 21)

d.text((72, 168), "EMPEZANDO POR MIRAFLORES", font=kicker, fill=(250, 200, 70))
d.text((64, 196), "Tiny", font=title, fill=(245, 242, 235))
d.text((64, 330), "Lima", font=title, fill=(88, 185, 240))
d.text((74, 500), "La ciudad en pixel art isométrico,\ndel Parque Kennedy a la Costa Verde.", font=sub,
       fill=(205, 210, 225), spacing=10)
d.text((74, 612), "Lo que viene: más distritos\ny edificios con más detalle.", font=font("segoeuib.ttf", 30),
       fill=(250, 200, 70), spacing=8)
chips = ["100% código", "OpenStreetMap", "8 vistas"]
ov = Image.new("RGBA", (W, H), (0, 0, 0, 0)); od = ImageDraw.Draw(ov)
cx, cy = 74, 730
for c in chips:
    w = d.textlength(c, font=chipf)
    if cx + w + 28 > 600:
        cx, cy = 74, cy + 52
    od.rounded_rectangle((cx, cy, cx + w + 28, cy + 40), radius=8, fill=(88, 185, 240, 40),
                         outline=(88, 185, 240), width=2)
    od.text((cx + 14, cy + 8), c, font=chipf, fill=(225, 235, 245))
    cx += w + 40
img = Image.alpha_composite(img, ov); d = ImageDraw.Draw(img)

# --- recuadro zoom Parque Kennedy ---
z = Image.open(ROOT / "out/crop_kennedy.png").convert("RGBA")
z = z.crop((420, 40, 1240, 640)).resize((410, 300), Image.LANCZOS)
zx, zy = 1150, 560
rm = Image.new("L", z.size, 0)
ImageDraw.Draw(rm).rounded_rectangle((0, 0, z.width - 1, z.height - 1), radius=14, fill=255)
zs = Image.new("RGBA", (W, H), (0, 0, 0, 0))
ImageDraw.Draw(zs).rounded_rectangle((zx + 6, zy + 14, zx + z.width + 6, zy + z.height + 14), radius=16,
                                     fill=(0, 0, 0, 170))
zs = zs.filter(ImageFilter.GaussianBlur(14))
img = Image.alpha_composite(img, zs)
img.paste(z, (zx, zy), rm)
d = ImageDraw.Draw(img)
d.rounded_rectangle((zx, zy, zx + z.width, zy + z.height), radius=14, outline=(245, 242, 235), width=3)
lbl = "Parque Kennedy"
lw = d.textlength(lbl, font=chipf)
d.rounded_rectangle((zx + 12, zy + 12, zx + 12 + lw + 22, zy + 46), radius=7, fill=(14, 13, 30))
d.text((zx + 23, zy + 17), lbl, font=chipf, fill=(250, 200, 70))

# créditos
d.text((74, H - 52), "Datos © colaboradores de OpenStreetMap (ODbL)", font=font("segoeui.ttf", 18),
       fill=(130, 140, 160))

img.convert("RGB").save(OUT, optimize=True)
print("ok", OUT)

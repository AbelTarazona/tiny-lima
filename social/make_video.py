"""Video vertical para historias y Reels (1080x1920, 30 fps, ~23 s, sin audio).

Partes: título -> giro de 360° -> zoom al Parque Kennedy -> tablero de distritos -> cierre con la web de proyectos.
Usa los cuadros de tiles/ (vistas y giro), social/story_ig.png y social/story_4_proyectos.png.

Uso: python social/make_video.py <raíz del proyecto> <salida.mp4> [--stills carpeta]
Con --stills no codifica: guarda unos cuadros sueltos en esa carpeta para revisar.
"""
import json
import math
import subprocess
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont

sys.path.insert(0, str(Path(__file__).parent))
from tiles_util import BG, manifest, whole  # noqa: E402

ROOT = Path(sys.argv[1])
OUT = Path(sys.argv[2])
STILLS = Path(sys.argv[sys.argv.index("--stills") + 1]) if "--stills" in sys.argv else None
W, H, FPS = 1080, 1920, 30
F = "C:/Windows/Fonts/"
YELLOW = (250, 200, 70)
CREAM = (245, 242, 235)
BLUE = (88, 185, 240)

K = 0.32  # px de video por px de los cuadros chicos del giro (1/4 de la resolución completa)
S0 = np.array((540.0, 1130.0))  # donde cae el origen del mundo (el centro del mapa) en pantalla

# tiempos en segundos
T_SPIN0, T_SPIN1 = 2.6, 7.4
T_ZOOM1, T_HOLD1 = 12.0, 14.0
T_BOARD1 = 18.6
T_END = 23.0
XF = 0.5  # fundido entre partes


def font(name, size):
    return ImageFont.truetype(F + name, size)


def ease(t):
    t = min(max(t, 0.0), 1.0)
    return t * t * (3 - 2 * t)


def ramp(t, a, b):
    """0 antes de a, 1 después de b, suave en medio."""
    return ease((t - a) / (b - a))


# ---- fondo ----
yy = np.linspace(0, 1, H)[:, None, None]
BGARR = (np.array((10, 14, 30)) * (1 - yy) + np.array((6, 22, 40)) * yy).repeat(W, axis=1).astype(np.float32)


def keyed(rgb):
    """RGB con el fondo del render -> (rgb float, alpha float) para poner sobre nuestro fondo."""
    a = np.asarray(rgb, dtype=np.float32)
    dist = np.abs(a - np.array(BG, np.float32)).max(axis=2)
    alpha = np.clip((dist - 6) / 10, 0, 1)[..., None]
    return a, alpha


def over(base, rgb, alpha, x=0, y=0):
    """Pega rgb/alpha sobre base (float HxWx3) en (x, y), recortando lo que sale de pantalla."""
    h, w = rgb.shape[:2]
    x0, y0 = max(x, 0), max(y, 0)
    x1, y1 = min(x + w, W), min(y + h, H)
    if x1 <= x0 or y1 <= y0:
        return
    s = (slice(y0 - y, y1 - y), slice(x0 - x, x1 - x))
    a = alpha[s]
    base[y0:y1, x0:x1] = base[y0:y1, x0:x1] * (1 - a) + rgb[s] * a


# ---- cuadros del giro: 72 rumbos a la misma escala, anclados por su affine ----
man = manifest(ROOT)
spin = {}
print("preparando el giro...", flush=True)
for v in man["views"]:
    big = whole(ROOT, v)
    s = K / 4
    im = big.resize((round(big.width * s), round(big.height * s)), Image.LANCZOS)
    if v["heading"] == 0:
        H0_FULL = big
        H0_VIEW = v
    del big
    spin[v["heading"]] = (*keyed(im), (v["affine"][4] * s, v["affine"][5] * s))
for m in man["motion"]:
    im = Image.open(ROOT / "tiles/motion" / m["file"]).convert("RGB")
    im = im.resize((round(im.width * K), round(im.height * K)), Image.LANCZOS)
    spin[m["heading"]] = (*keyed(im), (m["affine"][4] * K, m["affine"][5] * K))
assert len(spin) == 72, sorted(spin)

# ---- pirámide para el zoom (vista 0) ----
print("preparando el zoom...", flush=True)
PYR = [H0_FULL]
for _ in range(3):
    PYR.append(PYR[-1].reduce(2))
E = np.array(H0_VIEW["affine"][4:6])  # origen del mundo en px de resolución completa
KEN = np.array(H0_VIEW["start"], dtype=float)  # Parque Kennedy
Z0, Z1 = K / 4, 1.0
KEN_FROM = S0 + (KEN - E) * Z0
KEN_TO = np.array((540.0, 1010.0))


def zoom_frame(z, ken_screen):
    """Vista 0 a escala z (px de video por px completo) con el Parque Kennedy en ken_screen."""
    n = 0
    while n < 3 and 2.0 ** -(n + 1) >= z:
        n += 1
    lvl, ls = PYR[n], 2.0 ** -n
    p0 = KEN - ken_screen / z  # px completo que cae en la esquina (0, 0) de la pantalla
    # la parte de pantalla que cubre la imagen, en px enteros, y su caja exacta en la imagen del nivel
    dx0 = max(0, math.ceil(-p0[0] * z))
    dy0 = max(0, math.ceil(-p0[1] * z))
    dx1 = min(W, math.floor((lvl.width / ls - p0[0]) * z))
    dy1 = min(H, math.floor((lvl.height / ls - p0[1]) * z))
    base = BGARR.copy()
    if dx1 > dx0 and dy1 > dy0:
        box = tuple(float(t) for t in ((p0[0] + dx0 / z) * ls, (p0[1] + dy0 / z) * ls,
                                       (p0[0] + dx1 / z) * ls, (p0[1] + dy1 / z) * ls))
        rs = Image.NEAREST if z / ls > 1.001 else Image.LANCZOS
        im = lvl.resize((dx1 - dx0, dy1 - dy0), rs, box=box)
        over(base, *keyed(im), dx0, dy0)
    return base


def spin_frame(heading):
    base = BGARR.copy()
    rgb, alpha, (ax, ay) = spin[heading]
    over(base, rgb, alpha, int(round(S0[0] - ax)), int(round(S0[1] - ay)))
    return base


# ---- capas de texto (RGBA en numpy, se funden con un factor) ----
def layer(draw_fn):
    im = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    draw_fn(im, ImageDraw.Draw(im))
    a = np.asarray(im, dtype=np.float32)
    return a[..., :3], a[..., 3:] / 255.0


def put(base, lay, f):
    if f > 0:
        base[:] = base * (1 - lay[1] * f) + lay[0] * (lay[1] * f)


def pill(im, cx, cy, text, f, fill, color, pad=34, h=70, outline=None):
    ov = Image.new("RGBA", im.size, (0, 0, 0, 0))
    od = ImageDraw.Draw(ov)
    tw = od.textlength(text, font=f)
    od.rounded_rectangle((cx - tw / 2 - pad, cy - h / 2, cx + tw / 2 + pad, cy + h / 2), radius=h / 2, fill=fill,
                         outline=outline, width=3 if outline else 0)
    od.text((cx, cy), text, font=f, fill=color, anchor="mm")
    im.alpha_composite(ov)


def title_layer(im, d):
    veil = np.zeros((H, W, 4), np.uint8)
    veil[..., :3] = (8, 12, 26)
    veil[..., 3] = (np.clip((760 - np.arange(H)) / 260, 0, 1) * 200).astype(np.uint8)[:, None]
    im.alpha_composite(Image.fromarray(veil, "RGBA"))
    d.text((W / 2, 300), "ME SUMO AL TREND DE LOS TINY", font=font("consolab.ttf", 34), fill=YELLOW, anchor="ma")
    d.text((W / 2, 345), "Tiny Lima", font=font("segoeuib.ttf", 158), fill=CREAM, anchor="ma")
    d.text((W / 2, 560), "Miraflores en pixel art isométrico", font=font("segoeuisl.ttf", 40),
           fill=(215, 225, 238), anchor="ma")


def chips_layer(im, d):
    f = font("consolab.ttf", 28)
    chips = [("100% código", YELLOW), ("OpenStreetMap", BLUE), ("gira 360°", YELLOW)]
    ws = [d.textlength(t, font=f) + 40 for t, _ in chips]
    x = W / 2 - (sum(ws) + 18 * (len(ws) - 1)) / 2
    for (t, c), w in zip(chips, ws):
        pill(im, x + w / 2, 1520, t, f, c + (45,), (240, 242, 248), pad=20, h=56, outline=c + (255,))
        x += w + 18


def caption_layer(text, y, size=40):
    def fn(im, d):
        pill(im, W / 2, y, text, font("segoeuib.ttf", size), (8, 14, 30, 225), CREAM, pad=36, h=size * 2)
    return fn


def tag_layer(im, d):
    # justo debajo del parque, con una punta hacia arriba
    cy = 1300
    d.polygon([(W / 2 - 20, cy - 38), (W / 2 + 20, cy - 38), (W / 2, cy - 64)], fill=YELLOW + (255,))
    pill(im, W / 2, cy, "PARQUE KENNEDY", font("consolab.ttf", 40), YELLOW + (255,), (14, 13, 30), pad=34, h=78)


L_TITLE = layer(title_layer)
L_CHIPS = layer(chips_layer)
L_CAP = layer(caption_layer("Cada edificio sale de OpenStreetMap", 330))
L_TAG = layer(tag_layer)


def still(path):
    a = np.asarray(Image.open(path).convert("RGB"), dtype=np.float32)
    return a


BOARD = still(ROOT / "social/story_ig.png")
OUTRO = still(ROOT / "social/story_4_proyectos.png")


def scaled(a, s):
    """Imagen a pantalla completa con un leve acercamiento s >= 1 desde el centro."""
    if s <= 1.0001:
        return a.copy()
    im = Image.fromarray(a.astype(np.uint8))
    w, h = W / s, H / s
    box = ((W - w) / 2, (H - h) / 2, (W + w) / 2, (H + h) / 2)
    return np.asarray(im.resize((W, H), Image.LANCZOS, box=box), dtype=np.float32)


# ---- la línea de tiempo ----
def frame(i):
    t = i / FPS
    if t < T_SPIN1:
        p = ease((t - T_SPIN0) / (T_SPIN1 - T_SPIN0))
        heading = int(round(p * 72)) % 72 * 5
        base = spin_frame(heading)
        put(base, L_TITLE, ramp(t, 0.2, 1.0))
        put(base, L_CHIPS, ramp(t, 1.4, 2.0))
    elif t < T_HOLD1:
        p = ease((t - T_SPIN1) / (T_ZOOM1 - T_SPIN1))
        z = Z0 * (Z1 / Z0) ** p
        base = zoom_frame(z, KEN_FROM + (KEN_TO - KEN_FROM) * p)
        put(base, L_TITLE, 1 - ramp(t, T_SPIN1, T_SPIN1 + 0.6))
        put(base, L_CHIPS, 1 - ramp(t, T_SPIN1, T_SPIN1 + 0.6))
        put(base, L_CAP, ramp(t, T_SPIN1 + 0.8, T_SPIN1 + 1.3))
        put(base, L_TAG, ramp(t, T_ZOOM1 - 0.4, T_ZOOM1 + 0.1))
    elif t < T_BOARD1:
        base = scaled(BOARD, 1 + 0.03 * (t - T_HOLD1) / (T_BOARD1 - T_HOLD1))
    else:
        base = OUTRO.copy()
    # fundidos entre partes
    for tb, prev in ((T_HOLD1, "zoom"), (T_BOARD1, "board")):
        if tb <= t < tb + XF:
            f = ramp(t, tb, tb + XF)
            if prev == "zoom":
                old = zoom_frame(Z1, KEN_TO)
                put(old, L_CAP, 1)
                put(old, L_TAG, 1)
            else:
                old = scaled(BOARD, 1.03)
            base = old * (1 - f) + base * f
    return np.clip(base, 0, 255).astype(np.uint8)


N = int(T_END * FPS)
if STILLS:
    STILLS.mkdir(parents=True, exist_ok=True)
    for t in (1.2, 3.5, 4.4, 5.0, 6.6, 8.0, 9.5, 11.0, 13.0, 14.25, 16.0, 18.85, 21.0):
        Image.fromarray(frame(int(t * FPS))).save(STILLS / f"t{t:05.2f}.png")
        print("cuadro", t, flush=True)
    sys.exit(0)

cmd = ["ffmpeg", "-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}",
       "-r", str(FPS), "-i", "-", "-c:v", "libx264", "-preset", "slow", "-crf", "18", "-pix_fmt", "yuv420p",
       "-movflags", "+faststart", str(OUT)]
proc = subprocess.Popen(cmd, stdin=subprocess.PIPE)
for i in range(N):
    proc.stdin.write(frame(i).tobytes())
    if i % 60 == 0:
        print(f"{i}/{N}", flush=True)
proc.stdin.close()
proc.wait()
print("ok", OUT)

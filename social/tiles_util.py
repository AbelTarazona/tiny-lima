"""Ayudas para leer los renders de tiles/ desde los scripts de social/."""
import json
from pathlib import Path

from PIL import Image

BG = (14, 13, 19)  # el fondo de los renders


def manifest(root):
    with open(Path(root) / "tiles/manifest.json") as f:
        return json.load(f)


def view(root, heading):
    return next(v for v in manifest(root)["views"] if v["heading"] == heading)


def region(root, v, x0, y0, x1, y1):
    """Recorte (x0, y0)-(x1, y1) de la vista entera a resolución completa, armado con sus cuadros.

    Lo que cae fuera del mapa queda con el color de fondo.
    """
    x0, y0, x1, y1 = (int(round(t)) for t in (x0, y0, x1, y1))
    out = Image.new("RGB", (x1 - x0, y1 - y0), BG)
    tw, th = v["tile_w"], v["tile_h"]
    for t in v["tiles"]:
        tx, ty = t["col"] * tw, t["row"] * th
        if tx > x1 or ty > y1 or tx + tw + 2 < x0 or ty + th + 2 < y0:
            continue
        im = Image.open(Path(root) / "tiles" / v["dir"] / t["file"]).convert("RGB")
        k = v.get("scale", 1)  # los cuadros traen el dibujo base; las medidas de la vista ya van ampliadas
        if k != 1:
            im = im.resize((im.width * k, im.height * k), Image.NEAREST)
        out.paste(im, (tx - x0, ty - y0))
    return out


def whole(root, v):
    """La vista entera a resolución completa (pesa ~260 MB en memoria para las vistas de 12682 px)."""
    return region(root, v, 0, 0, v["width"], v["height"])

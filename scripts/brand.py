#!/usr/bin/env python
"""Marca «Testigo»: de la ficha de una ciudad saca todo lo que la marca necesita.

    python marca.py                    escribe marca/<ciudad>/ y los bloques marcados de index.html
    python marca.py --check            no escribe nada; termina con 1 si index.html no está al día
    python marca.py --fuentes CARPETA  antes, rehace marca/fonts/ desde los TTF variables de esa carpeta

La ficha de cada ciudad está en marca/ciudades.json (nombre, cota, vertiente y su render). De ahí salen,
con las tres reglas de la marca (docs/design-system.md):

  cota -> forma    t = min(cota, 4000) / 4000; ancho de letra wdth = 150 - 100 t; cuerpo = u (1 + 1.5 t)
  piso -> color    el piso altitudinal de esa cota (Pulgar Vidal) da el acento
  mapa -> símbolo  el render reducido es la tapa de un testigo; la columna lleva una franja por piso

Necesita Pillow y numpy. Con fonttools y brotli además dibuja el nombre con las letras de marca/fonts/
(logotipo.svg y portada.png); sin ellos avisa y sigue con lo demás. No importa render.py (carga todo OSM al
importarse): lo único que comparten es el negro del fondo, que se repite aquí como NOCHE.
"""
import argparse
import base64
import hashlib
from html import escape
import io
import json
import re
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont

RAIZ = Path(__file__).resolve().parent.parent
MARCA = RAIZ / "brand"
NOCHE = (14, 13, 19)  # = BG de render.py: el negro que traen pintado los cuadros
LEMA = "Ciudades enteras, tamaño muestra."

# Los ocho pisos de Pulgar Vidal. El color de cada uno es fijo para todas las ciudades.
PISOS = {
    "janca":   ("Janca",     "#f1f5f8"),
    "puna":    ("Puna",      "#d9c56a"),
    "suni":    ("Suni",      "#d96aa0"),
    "quechua": ("Quechua",   "#e8704c"),
    "yunga":   ("Yunga",     "#e9a13b"),
    "rupa":    ("Rupa-Rupa", "#9bd04e"),
    "omagua":  ("Omagua",    "#1fae8f"),
    "chala":   ("Chala",     "#8ec5d6"),
}
# Qué piso toca a cada cota, de abajo hacia arriba, según de qué lado de los Andes está la ciudad.
PILA = {
    "pacifico": [(500, "chala"), (2300, "yunga"), (3500, "quechua"), (4000, "suni"), (4800, "puna"), (1e9, "janca")],
    "amazonia": [(400, "omagua"), (1000, "rupa"), (2300, "yunga"), (3500, "quechua"), (4000, "suni"),
                 (4800, "puna"), (1e9, "janca")],
}
MONO_WDTH = 87.5         # ancho al que se fija Martian Mono (de fábrica viene en 112.5, el máximo)
BASAMENTO = "#4a3427"  # la roca de abajo del testigo, igual en todas
PANEL = "#17161f"      # = --panel-solid del visor, para comprobar que el acento se lee encima
CLARO = "#ece8de"      # = --ink del visor: el nombre sobre el negro
PAPEL, TINTA = "#ebe5d4", "#16141b"  # = --papel y --tinta: la etiqueta de vitrina
# Así compone el visor el nombre (.wm en index.html): interlínea de «tiny» y de la ciudad, cuánto sube «tiny»,
# el hueco entre los dos (en cuerpos de «tiny») y el apretado de las letras de la ciudad.
WM = {"alto_i": 0.8, "alto_b": 0.74, "sube_i": 1 / 24, "hueco": 0.25, "apretado": -0.005}


def rgb(h):
    h = h.lstrip("#")
    return tuple(int(h[i:i + 2], 16) for i in (0, 2, 4))


def piso_de(alt, vertiente):
    return next(p for tope, p in PILA[vertiente] if alt < tope)


def t_de(alt):
    return min(alt, 4000) / 4000


def miles(n):
    """3399 -> «3 399» (espacio fino de miles, como se escribe en español)."""
    return re.sub(r"\B(?=(\d{3})+$)", " ", str(round(n)))


def redondeo(x):
    return int(x + 0.5)  # como Math.round: round() de Python manda los .5 al par


def contraste(a, b):
    def lum(c):
        f = [v / 255 / 12.92 if v / 255 <= 0.03928 else ((v / 255 + 0.055) / 1.055) ** 2.4 for v in c]
        return 0.2126 * f[0] + 0.7152 * f[1] + 0.0722 * f[2]
    la, lb = lum(rgb(a)), lum(rgb(b))
    return (max(la, lb) + 0.05) / (min(la, lb) + 0.05)


# ---------- mapa -> símbolo ----------

def recorte(render):
    """El render sin su fondo: RGBA recortado a lo dibujado."""
    im = Image.open(render).convert("RGB")
    a = np.asarray(im).astype(np.int32)
    mask = np.abs(a - np.array(NOCHE)).sum(axis=2) > 24
    ys, xs = np.where(mask)
    rgba = np.dstack([np.asarray(im), (mask * 255).astype(np.uint8)])
    return Image.fromarray(rgba, "RGBA").crop((xs.min(), ys.min(), xs.max() + 1, ys.max() + 1))


def tapa(crop, w):
    """El render reducido a w px de ancho: promedio por bloques, sin halo del fondo y con borde duro."""
    h = max(1, round(crop.height * w / crop.width))
    arr = np.asarray(crop).astype(np.float64)
    arr[..., :3] *= arr[..., 3:4] / 255  # premultiplicado: lo transparente no oscurece el borde
    o = np.asarray(Image.fromarray(arr.round().astype(np.uint8), "RGBA").resize((w, h), Image.BOX)).astype(np.float64)
    al = o[..., 3:4]
    o[..., :3] = np.where(al > 0, o[..., :3] * 255 / np.maximum(al, 1), 0)
    o[..., 3] = np.where(o[..., 3] >= 128, 255, 0)
    return Image.fromarray(o.clip(0, 255).round().astype(np.uint8), "RGBA")


def testigo(tp, alt, vertiente, mpp, bas, min_h=1):
    """El símbolo: la tapa encima de su columna. Cada fila de la columna son mpp metros, pintados con el
    color del piso de esa cota; debajo van `bas` filas de basamento. La mitad izquierda recibe más luz."""
    a = np.asarray(tp)
    h, w = a.shape[:2]
    H = max(min_h, redondeo(alt / mpp))
    out = np.zeros((h + H + bas, w, 4), np.uint8)
    for x in range(w):
        llenos = np.where(a[:, x, 3] > 127)[0]
        if not len(llenos):
            continue
        yb, luz = llenos[-1], (0.86 if x < w / 2 else 0.6)
        for r in range(1, H + bas + 1):
            col = BASAMENTO if r > H else PISOS[piso_de(max(0, alt - (r - 0.5) * mpp), vertiente)][1]
            out[yb + r, x] = [int(k * luz) for k in rgb(col)] + [255]
    lleno = a[..., 3] > 127
    out[:h][lleno] = a[lleno]
    return Image.fromarray(out, "RGBA")


def lienzo(sim, lado, escala, fondo=None):
    """El símbolo centrado en un cuadrado, ampliado sin suavizar (es pixel art)."""
    g = sim.resize((sim.width * escala, sim.height * escala), Image.NEAREST)
    im = Image.new("RGBA", (lado, lado), (*fondo, 255) if fondo else (0, 0, 0, 0))
    im.alpha_composite(g, ((lado - g.width) // 2, (lado - g.height) // 2))
    return im


def png(im):
    buf = io.BytesIO()
    im.save(buf, "PNG", optimize=True)
    return buf.getvalue()


# ---------- la ciudad entera ----------

def marca_de(slug, c):
    """Todo lo que se deduce de la ficha de una ciudad."""
    alt, v = c["cota"], c["vertiente"]
    piso = piso_de(alt, v)
    nombre_piso, acento = PISOS[piso]
    t = t_de(alt)
    m = {
        "slug": slug, "nombre": c["nombre"], "cota": alt, "vertiente": v,
        "piso": nombre_piso, "acento": acento, "acento_rgb": rgb(acento),
        "t": round(t, 4), "wdth": round(150 - 100 * t, 1), "k": round(1 + 1.5 * t, 3),
        "subtitulo": f"Muestra {c['muestra']} · {c['lugar']} · {miles(alt)} m",
    }
    # las otras zonas del visor (zonas.py), por su slug: el letrero cambia de subtítulo cuando se mira una de ellas
    if c.get("zonas"):
        m["zonas"] = {z: f"Muestra {d['muestra']} · {d['lugar']} · {miles(d['cota'])} m" for z, d in c["zonas"].items()}
    if contraste(acento, PANEL) < 4.5:
        sys.exit(f"{slug}: el acento {acento} no llega a 4.5:1 sobre el panel {PANEL}")
    return m


def imagenes(c, m):
    """Las imágenes de la marca: {nombre de archivo: bytes}. Sin render no hay tapa, y sin tapa no hay símbolo."""
    out = {}
    L = letras(m)
    if L:
        out["logotipo.svg"] = logotipo(L, m)
    render = RAIZ / c["render"] if c.get("render") else None
    if not render or not render.exists():
        print(f"  {m['slug']}: no está el render ({c.get('render')}); se saltan el símbolo y la portada")
        return out
    crop = recorte(render)
    alt, v = m["cota"], m["vertiente"]
    fav = testigo(tapa(crop, 16), alt, v, 800, 1)   # en 16 px cada fila son 800 m: Cusco sube 4, Lima 1
    sim = testigo(tapa(crop, 32), alt, v, 100, 3)   # el símbolo de trabajo: 100 m por fila
    out.update({
        "favicon-16.png": png(lienzo(fav, 16, 1)),
        "favicon-32.png": png(lienzo(fav, 32, 2)),
        "icono-180.png": png(lienzo(sim, 180, 4, NOCHE)),
        "icono-192.png": png(lienzo(sim, 192, 4, NOCHE)),   # los dos tamaños que pide el manifiesto
        "icono-512.png": png(lienzo(sim, 512, 12, NOCHE)),
        "simbolo.png": png(sim),
    })
    if L:
        out["portada.png"] = png(portada(c, m, L, testigo(tapa(crop, 64), alt, v, 100, 4)))
    return out


# ---------- el nombre en trazos: logotipo y portada ----------

SUPLENTES = {0x2009: 0x20, 0x2032: 0x27}  # lo que a alguna de las cuatro le falta, y con qué se dibuja


class Letra:
    """Una fuente ya sin ejes: dice dónde va cada letra y da su contorno. Pillow sin raqm no aplica el kerning
    de GPOS, así que las letras se ponen una por una con el avance y el ajuste de pares leídos de la fuente."""

    def __init__(self, datos):
        from fontTools.ttLib import TTFont
        self.datos = datos
        self.f = TTFont(io.BytesIO(datos))
        self.upm = self.f["head"].unitsPerEm
        self.cmap = self.f.getBestCmap()
        self.sube, self.baja = self.f["hhea"].ascent, -self.f["hhea"].descent
        self.caja = self.f["OS/2"].sCapHeight
        self._pil = {}
        # el kerning: de cada lookup de «kern», sus subtablas de pares (sueltos o por clases)
        self.pares = []
        if "GPOS" in self.f:
            t = self.f["GPOS"].table
            for i in sorted({i for r in t.FeatureList.FeatureRecord if r.FeatureTag == "kern" for i in r.Feature.LookupListIndex}):
                subs = [getattr(st, "ExtSubTable", st) for st in t.LookupList.Lookup[i].SubTable]
                self.pares.append([st for st in subs if st.LookupType == 2])

    def ajuste(self, a, b):
        """Lo que se acerca o aleja el glifo b del a. De cada lookup vale la primera subtabla que cubre a."""
        dx = 0
        for lookup in self.pares:
            for st in lookup:
                if a not in st.Coverage.glyphs:
                    continue
                if st.Format == 1:
                    par = next((r for r in st.PairSet[st.Coverage.glyphs.index(a)].PairValueRecord if r.SecondGlyph == b), None)
                    if par is None:
                        continue
                    v = par.Value1
                else:
                    v = st.Class1Record[st.ClassDef1.classDefs.get(a, 0)].Class2Record[st.ClassDef2.classDefs.get(b, 0)].Value1
                dx += getattr(v, "XAdvance", 0) or 0
                break
        return dx

    def glifos(self, s):
        cods = [o if o in self.cmap else SUPLENTES.get(o, o) for o in map(ord, s)]
        falta = sorted({o for o in cods if o not in self.cmap})
        if falta:
            sys.exit(f"a {self.f['name'].getDebugName(1)} le faltan letras: {' '.join(f'U+{o:04X}' for o in falta)}")
        return [(chr(o), self.cmap[o]) for o in cods]

    def avances(self, s, cuerpo, apretado=0):
        """[(letra, glifo, x)] y el ancho total, como lo mide el navegador: el apretado va detrás de cada letra."""
        x, out, antes = 0.0, [], None
        for ch, g in self.glifos(s):
            if antes:
                x += self.ajuste(antes, g) / self.upm * cuerpo
            out.append((ch, g, x))
            x += (self.f["hmtx"][g][0] / self.upm + apretado) * cuerpo
            antes = g
        return out, x

    def base(self, cuerpo, interlinea):
        """A cuánto del borde de arriba de su renglón queda la línea de base, con la interlínea del CSS."""
        return cuerpo * (interlinea / 2 + (self.sube - self.baja) / (2 * self.upm))

    def pil(self, cuerpo):
        if cuerpo not in self._pil:
            self._pil[cuerpo] = ImageFont.truetype(io.BytesIO(self.datos), cuerpo, layout_engine=ImageFont.Layout.BASIC)
        return self._pil[cuerpo]


def letras(m):
    """Las cuatro fuentes de marca/fonts/ listas para dibujar esta ciudad, Anybody ya con el ancho de su cota.
    None (y lo dice) si falta fonttools, brotli o algún archivo: sin ellas no hay logotipo ni portada."""
    try:
        import brotli  # noqa: F401  (fonttools lo pide para abrir un woff2)
        from fontTools.ttLib import TTFont
        from fontTools.varLib import instancer
    except ImportError as e:
        print(f"  falta {e.name}: no se hacen el logotipo ni la portada (pip install fonttools brotli)")
        return None
    falta = [a for _, a, _, _ in FUENTES if not hay(a)]
    if falta:
        print(f"  faltan en marca/fonts/: {', '.join(falta)}; no se hacen el logotipo ni la portada")
        return None

    def fija(arch, **ejes):
        f = TTFont(MARCA / "fonts" / arch, recalcTimestamp=False)
        if ejes:
            f = instancer.instantiateVariableFont(f, ejes)
        f.flavor = None
        buf = io.BytesIO()
        f.save(buf)
        return Letra(buf.getvalue())

    return {"marca": fija("anybody.woff2", wdth=m["wdth"]), "px": fija("tiny5.woff2"),
            "mono": fija("martian-mono.woff2", wght=600), "ui": fija("geist.woff2", wght=500)}


def nombre_compuesto(L, m, u, tiny, tope=None):
    """«tiny» y la ciudad puestos como en el visor. Si se da un tope de ancho y no caben, se achica u: la forma
    (ancho de letra y proporción del cuerpo) es de la cota, lo libre es la unidad. Devuelve dónde va cada cosa,
    {"i" o "b": (cuerpo, x, línea de base, [(letra, glifo, x)])}, y el ancho y el alto del conjunto."""
    li, xb = L["px"].avances("tiny", tiny)
    xb += WM["hueco"] * tiny
    lb, ab = L["marca"].avances(m["nombre"].upper(), u * m["k"], WM["apretado"])
    if tope and xb + ab > tope:
        u *= (tope - xb) / ab
        lb, ab = L["marca"].avances(m["nombre"].upper(), u * m["k"], WM["apretado"])
    cb = u * m["k"]
    return {"i": (tiny, 0, L["px"].base(tiny, WM["alto_i"]) - WM["sube_i"] * tiny, li),
            "b": (cb, xb, L["marca"].base(cb, WM["alto_b"]), lb),
            "ancho": xb + ab, "alto": max(tiny * (WM["alto_i"] - WM["sube_i"]), cb * WM["alto_b"])}


def logotipo(L, m):
    """El nombre en curvas, para donde no hay fuentes: un SVG ajustado a la tinta, «tiny» del color del piso
    y la ciudad en claro (va sobre el negro)."""
    from fontTools.pens.boundsPen import BoundsPen
    from fontTools.pens.svgPathPen import SVGPathPen
    from fontTools.pens.transformPen import TransformPen

    def num(v):
        return f"{v:.2f}".rstrip("0").rstrip(".")

    n = nombre_compuesto(L, m, 96, 96)
    trazos, caja = [], None
    for clave, letra, color in (("i", L["px"], m["acento"]), ("b", L["marca"], CLARO)):
        cuerpo, x0, y0, glifos = n[clave]
        gs, e = letra.f.getGlyphSet(), cuerpo / letra.upm
        svg, lim = SVGPathPen(gs, ntos=num), BoundsPen(gs)
        for _, g, x in glifos:
            for pluma in (svg, lim):
                gs[g].draw(TransformPen(pluma, (e, 0, 0, -e, x0 + x, y0)))
        trazos.append(f'<path fill="{color}" d="{svg.getCommands()}"/>')
        b = lim.bounds
        caja = b if caja is None else (min(caja[0], b[0]), min(caja[1], b[1]), max(caja[2], b[2]), max(caja[3], b[3]))
    x, y, w, h = caja[0], caja[1], caja[2] - caja[0], caja[3] - caja[1]
    titulo = f"Tiny {m['nombre']}"
    return "\n".join([
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{num(x)} {num(y)} {num(w)} {num(h)}" width="{num(w)}" height="{num(h)}" role="img" aria-label="{titulo}">',
        f"<title>{titulo}</title>", *trazos, "</svg>", ""]).encode("utf-8")


def portada(c, m, L, sim):
    """La imagen de 1200 x 630 que sale al compartir el enlace: el nombre, el lema, el testigo de la ciudad y,
    abajo, la etiqueta de papel. Se dibuja al doble y se reduce a la mitad, así las letras quedan limpias y
    lo que es de píxeles («tiny», el testigo) cae en píxeles enteros."""
    S, W, H, MARGEN, PIE = 2, 1200, 630, 72, 66
    im = Image.new("RGB", (W * S, H * S), NOCHE)
    d = ImageDraw.Draw(im)

    def escribe(letra, glifos, x0, y, cuerpo, color):
        f = letra.pil(round(cuerpo * S))
        for ch, _, x in glifos:
            d.text((round((x0 + x) * S), round(y * S)), ch, font=f, fill=color, anchor="ls")

    # el testigo, a la derecha y apoyado un poco encima de la etiqueta
    e = 5
    g = sim.resize((sim.width * e * S, sim.height * e * S), Image.NEAREST)
    xs = W - 84 - sim.width * e
    im.paste(g, (xs * S, (H - PIE - 54 - sim.height * e) * S), g)

    # el nombre, arriba a la izquierda; cede ante el testigo
    n = nombre_compuesto(L, m, 112, 88, tope=xs - 56 - MARGEN)
    for clave, letra, color in (("i", L["px"], m["acento"]), ("b", L["marca"], CLARO)):
        cuerpo, x, y, glifos = n[clave]
        escribe(letra, glifos, MARGEN + x, 104 + y, cuerpo, color)

    # el lema, en dos renglones si hace falta, encima de la etiqueta
    cuerpo, alto, renglones = 38, 44, [""]
    for palabra in LEMA.split():
        junto = (renglones[-1] + " " + palabra).strip()
        if renglones[-1] and L["ui"].avances(junto, cuerpo)[1] > xs - 56 - MARGEN:
            renglones.append(palabra)
        else:
            renglones[-1] = junto
    y = H - PIE - 72 - alto * len(renglones)
    for r in renglones:
        escribe(L["ui"], L["ui"].avances(r, cuerpo)[0], MARGEN, y + L["ui"].base(cuerpo, alto / cuerpo), cuerpo, CLARO)
        y += alto

    # la etiqueta: el dominio y, a la derecha, el pie de la ciudad («pie» en ciudades.json; si no hay, la muestra),
    # en tinta sobre papel. La portada es de todo el sitio, así que no nombra una zona cuando hay varias
    d.rectangle((0, (H - PIE) * S, W * S, H * S), fill=PAPEL)
    cuerpo, mono = 21, L["mono"]
    y = H - PIE / 2 + mono.caja / mono.upm * cuerpo / 2
    izq, _ = mono.avances(c["dominio"].upper(), cuerpo, 0.05)
    der, ancho = mono.avances(c.get("pie", m["subtitulo"]).upper(), cuerpo, 0.05)
    escribe(mono, izq, MARGEN, y, cuerpo, TINTA)
    escribe(mono, der, W - MARGEN - ancho + 0.05 * cuerpo, y, cuerpo, TINTA)
    return im.reduce(S)


# ---------- bloques de index.html ----------

def nombre_html(m):
    """El nombre, compuesto con las letras del sistema. Lo que se ve lo fija el bloque marca:ciudad del CSS."""
    return f"<i>tiny</i><b>{m['nombre']}</b>"


def sitio_de(c):
    """La dirección con que la ciudad se publica: `sitio` si el dominio redirige a otra (tinylima.com -> www)."""
    return (c.get("sitio") or f"https://{c['dominio']}").rstrip("/") + "/"


def manifiesto(c, m):
    """app.webmanifest: lo que el navegador necesita para instalar el visor. Las rutas son relativas al
    archivo, que vive en marca/<ciudad>/: por eso el visor queda dos carpetas arriba."""
    noche = "#%02x%02x%02x" % NOCHE
    datos = {
        "name": f"Tiny {m['nombre']}", "short_name": f"Tiny {m['nombre']}", "description": c["descripcion"],
        "lang": "es", "start_url": "../../", "scope": "../../", "display": "standalone",
        "background_color": noche, "theme_color": noche,
        "icons": [{"src": f"icono-{n}.png", "sizes": f"{n}x{n}", "type": "image/png"} for n in (192, 512)],
    }
    return (json.dumps(datos, ensure_ascii=False, indent=2) + "\n").encode("utf-8")


def bloques(c, m, img):
    r, g, b = m["acento_rgb"]
    # mientras Anybody no llegue, una letra del sistema que se parezca: ancha en la costa, angosta en la sierra
    reserva = '"Arial Black", "Segoe UI Black"' if m["t"] < 0.34 else '"Arial Narrow", "Roboto Condensed"'
    titulo = f"Tiny {m['nombre']}"
    base = f"brand/{m['slug']}/"
    url = sitio_de(c)
    # el título largo es el de la pestaña y el de la vista previa; el corto queda para el nombre del sitio
    titulo_largo = f"{titulo} · {c['nombre']} en pixel art isométrico"
    head = [
        f"<title>{titulo_largo}</title>",
        f'<meta name="description" content="{c["descripcion"]}">',
        f'<link rel="canonical" href="{url}">',
        f'<meta name="theme-color" content="#{"%02x%02x%02x" % NOCHE}">',
    ]
    if "simbolo.png" in img:
        head += [
            f'<link rel="icon" type="image/png" sizes="32x32" href="{base}favicon-32.png">',
            f'<link rel="icon" type="image/png" sizes="16x16" href="{base}favicon-16.png">',
            f'<link rel="apple-touch-icon" href="{base}icono-180.png">',
        ]
    if "app.webmanifest" in img:
        head += [f'<link rel="manifest" href="{base}app.webmanifest">']
    head += [f'<link rel="preload" as="font" type="font/woff2" crossorigin href="{url_fuente(a)}">' for a in PRECARGA if hay(a)]
    head += [
        '<meta property="og:type" content="website">',
        f'<meta property="og:site_name" content="{titulo}">',
        '<meta property="og:locale" content="es_PE">',
        f'<meta property="og:title" content="{titulo_largo}">',
        f'<meta property="og:description" content="{c["descripcion"]}">',
        f'<meta property="og:url" content="{url}">',
    ]
    if (MARCA / m["slug"] / "portada.png").exists():
        pw, ph = Image.open(MARCA / m["slug"] / "portada.png").size
        imagen = f"{url}{base}portada.png"
        alt = f"{titulo}: {c['nombre']} en pixel art isométrico. {LEMA}"
        head += [f'<meta property="og:image" content="{imagen}">',
                 '<meta property="og:image:type" content="image/png">',
                 f'<meta property="og:image:width" content="{pw}">',
                 f'<meta property="og:image:height" content="{ph}">',
                 f'<meta property="og:image:alt" content="{alt}">',
                 '<meta name="twitter:card" content="summary_large_image">',
                 f'<meta name="twitter:title" content="{titulo_largo}">',
                 f'<meta name="twitter:description" content="{c["descripcion"]}">',
                 f'<meta name="twitter:image" content="{imagen}">',
                 f'<meta name="twitter:image:alt" content="{alt}">']
    # lo mismo, dicho para los buscadores (schema.org); "<" escapado para que nada cierre el <script>
    ld = {"@context": "https://schema.org", "@type": "WebSite", "name": titulo, "url": url,
          "description": c["descripcion"], "inLanguage": "es"}
    head += ['<script type="application/ld+json">' + json.dumps(ld, ensure_ascii=False).replace("<", "\\u003c") + "</script>"]

    css = [
        f"  /* {m['nombre']} · {miles(m['cota'])} m · piso {m['piso']}. Lo escribe marca.py desde marca/ciudades.json: no editar a mano */",
        f"  :root {{ --accent: {m['acento']}; --accent-rgb: {r}, {g}, {b}; --press: rgba({r}, {g}, {b}, .2);",
        f"    --wm-wdth: {m['wdth']}; --wm-k: {m['k']}; --f-marca: Anybody, {reserva}, system-ui, sans-serif; }}",
    ]

    sim = ""
    if "simbolo.png" in img:
        s = Image.open(io.BytesIO(img["simbolo.png"]))
        dato = base64.b64encode(img["simbolo.png"]).decode()
        sim = f'  <img class="sim" alt="" width="{s.width * 3}" height="{s.height * 3}" src="data:image/png;base64,{dato}">'
    arranque = [
        f'<div class="arranque" id="arranque" role="status" data-cota="{m["cota"]}">',
        *([sim] if sim else []),
        f'  <div class="wm" aria-hidden="true">{nombre_html(m)}</div>',
        f"  <p>{LEMA}</p>",
        '  <div class="barra" role="img" aria-label="Cargando el mapa"><i id="arrb"></i></div>',
        f'  <p class="cnt" aria-hidden="true">Extrayendo el testigo · <b id="arrn">0</b> de {miles(m["cota"])} m</p>',
        "</div>",
    ]
    # el subtítulo de cada zona va en data-zonas; el visor lo cambia según lo que se mira (rotulo() en index.html)
    zonas = f" data-zonas='{escape(json.dumps(m['zonas'], ensure_ascii=False), quote=False).replace(chr(39), '&#39;')}'" if m.get("zonas") else ""
    letrero = [
        '<div class="ui panel sign">',
        f'  <h1 class="wm" aria-label="{titulo}">{nombre_html(m)}</h1>',
        f'  <span class="tag"{zonas}>{m["subtitulo"]}</span>',
        "</div>",
    ]
    return {"head": head, "fuentes": fuentes(), "ciudad": css, "arranque": arranque, "letrero": letrero}


# Las cuatro letras de la marca (todas OFL, de github.com/google/fonts). Cada una se guarda en marca/fonts/
# reducida a lo que el visor usa: solo latín, y de cada eje un valor fijo o el tramo (mín, máx) que hace falta.
# La última columna son los descriptores de @font-face, que tienen que decir lo mismo que quedó en el archivo.
FUENTES = [
    ("Anybody", "anybody.woff2", {"wght": 800, "wdth": (50, 150)}, "font-weight: 800; font-stretch: 50% 150%"),
    ("Tiny5", "tiny5.woff2", {"wght": 400, "wdth": 100, "ROND": 0, "BLED": 0, "JITT": 0}, "font-weight: 400"),
    ("Martian Mono", "martian-mono.woff2", {"wght": (400, 800), "wdth": MONO_WDTH}, "font-weight: 400 800"),
    ("Geist", "geist.woff2", {"wght": (400, 700)}, "font-weight: 400 700"),
]
# Lo que se conserva de cada fuente: latín básico, Latin-1 y Extendido-A (los nombres de OSM de una ciudad
# peruana caben ahí) y la puntuación que usa la interfaz.
LATIN = [*range(0x20, 0x7F), *range(0xA0, 0x180), 0x2009, *range(0x2010, 0x2016), *range(0x2018, 0x201F),
         0x2022, 0x2026, 0x2032, 0x2033, 0x2039, 0x203A, 0x20AC, *range(0x2190, 0x2194), 0x2212, 0x2248]
PRECARGA = ("anybody.woff2", "tiny5.woff2")  # las del nombre, que ya se ve en la pantalla de arranque


def hay(arch):
    return (MARCA / "fonts" / arch).exists()


def url_fuente(arch):
    """La dirección lleva un resumen del contenido: si el archivo cambia, el navegador no usa el que guardó."""
    return f"brand/fonts/{arch}?v={hashlib.sha1((MARCA / 'fonts' / arch).read_bytes()).hexdigest()[:8]}"


def fuentes():
    """Solo se declaran las que estén en marca/fonts/: mientras falte un archivo, el visor usa las letras del
    sistema y no pide nada que dé 404."""
    return [f'  @font-face {{ font-family: "{fam}"; src: url({url_fuente(arch)}) format("woff2"); {css}; font-display: swap; }}'
            for fam, arch, _, css in FUENTES if hay(arch)]


def convertir(carpeta):
    """De los TTF variables de google/fonts a los woff2 de marca/fonts/. Busca cada TTF por el nombre de la
    familia sin espacios (Anybody[wdth,wght].ttf, MartianMono[...].ttf) o por el del woff2 (anybody.ttf).
    Necesita fonttools y brotli."""
    from fontTools.subset import Options, Subsetter
    from fontTools.ttLib import TTFont
    from fontTools.varLib import instancer

    ttfs = [p for p in Path(carpeta).rglob("*.ttf")]
    (MARCA / "fonts").mkdir(exist_ok=True)
    for fam, arch, ejes, _ in FUENTES:
        claves = (fam.replace(" ", "").lower(), arch[:-6])
        de = next((p for p in ttfs if p.name.lower().split("[")[0].removesuffix(".ttf") in claves), None)
        if not de:
            print(f"  {fam}: no hay TTF en {carpeta}; se salta")
            continue
        tmp = io.BytesIO()
        instancer.instantiateVariableFont(TTFont(de, recalcTimestamp=False), ejes).save(tmp)  # sin fecha nueva: del mismo TTF sale el mismo woff2
        f = TTFont(io.BytesIO(tmp.getvalue()), recalcTimestamp=False)  # releída: recién instanciada, a gvar le faltan glifos y el recorte falla
        op = Options()
        op.layout_features = ["*"]            # kerning y demás
        op.name_IDs = ["*"]                   # el aviso de copyright y la licencia viajan dentro del archivo
        op.name_languages = ["*"]
        op.notdef_outline = True
        sub = Subsetter(op)
        sub.populate(unicodes=LATIN)
        sub.subset(f)
        f.flavor = "woff2"
        f.save(MARCA / "fonts" / arch)
        print(f"  marca/fonts/{arch}: {(MARCA / 'fonts' / arch).stat().st_size / 1024:.0f} KB (de {de.stat().st_size / 1024:.0f} KB)")


def poner(html, nombre, lineas, nl):
    """Cambia lo que hay entre las dos marcas de un bloque. En el CSS las marcas son comentarios /* */."""
    for abre, cierra in ((f"<!-- marca:{nombre} -->", f"<!-- /marca:{nombre} -->"),
                         (f"/* marca:{nombre} */", f"/* /marca:{nombre} */")):
        i, j = html.find(abre), html.find(cierra)
        if i < 0 or j < i:
            continue
        sangria = html[html.rfind("\n", 0, j) + 1:j]
        return html[:i + len(abre)] + nl + "".join(l + nl for l in lineas) + sangria + html[j:]
    sys.exit(f"index.html no tiene el bloque marca:{nombre}")


def escribir(ruta, datos):
    """Escribe solo lo que cambió. En Windows git deja los textos con CRLF: eso no es un cambio, y reescribirlos
    con LF los haría salir como modificados sin serlo."""
    if ruta.exists():
        antes = ruta.read_bytes()
        if antes == datos or (ruta.suffix != ".png" and antes.replace(b"\r\n", b"\n") == datos):
            return
    ruta.write_bytes(datos)


def main():
    ap = argparse.ArgumentParser(description="Genera la marca Testigo de cada ciudad de marca/ciudades.json")
    ap.add_argument("--check", action="store_true", help="no escribe: avisa si index.html no está al día")
    ap.add_argument("--fuentes", metavar="CARPETA", help="antes de todo, rehace marca/fonts/ desde los TTF de esa carpeta")
    arg = ap.parse_args()
    if arg.fuentes:
        convertir(arg.fuentes)

    fichas = json.loads((MARCA / "cities.json").read_text(encoding="utf-8"))
    idx = RAIZ / "index.html"
    html = viejo = idx.read_bytes().decode("utf-8")
    nl = "\r\n" if "\r\n" in html else "\n"

    for slug, c in fichas["ciudades"].items():
        m = marca_de(slug, c)
        img = imagenes(c, m)
        if "icono-512.png" in img:
            img["app.webmanifest"] = manifiesto(c, m)
        print(f"{m['nombre']}: {miles(m['cota'])} m · piso {m['piso']} {m['acento']} · wdth {m['wdth']} · cuerpo ×{m['k']}")
        if not arg.check:
            out = MARCA / slug
            out.mkdir(exist_ok=True)
            for nombre, datos in img.items():
                escribir(out / nombre, datos)
            (out / "marca.json").write_text(json.dumps(m, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
            print(f"  marca/{slug}/: marca.json" + "".join(f", {n}" for n in img))
        if slug == fichas["visor"]:
            for nombre, lineas in bloques(c, m, img).items():
                html = poner(html, nombre, lineas, nl)

    if html == viejo:
        print("index.html ya estaba al día")
    elif arg.check:
        sys.exit("index.html no está al día con brand/cities.json: corre python scripts/brand.py")
    else:
        idx.write_bytes(html.encode("utf-8"))
        print("index.html: bloques de marca actualizados")


if __name__ == "__main__":
    main()

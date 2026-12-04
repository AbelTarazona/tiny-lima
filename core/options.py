"""Los argumentos de render.py y lo que sale de ellos: la zona, su carpeta y los rumbos."""
import argparse

import zones as zonas

ap = argparse.ArgumentParser()
ap.add_argument("src", nargs="?", default="data/miraflores/osm.json")
ap.add_argument("--heading", type=int, default=0, help="rumbo en grados; al subirlo el mapa gira en sentido antihorario en pantalla")
ap.add_argument("--all", action="store_true", help="renderiza las 8 vistas y el manifiesto comun")
ap.add_argument("--par", type=int, metavar="N", help="con --all: vistas a la vez (cada una usa ~1.5 GB de RAM); "
                "si no se da, nucleos - 2, entre 2 y 8")
ap.add_argument("--preview", metavar="ID", help="solo un recorte alrededor del way, relacion o huella de Overture ID en out/; no toca tiles/")
ap.add_argument("--radius", type=float, default=100, help="con --preview: medio ancho del recorte, en metros")
ap.add_argument("--mesh", action="store_true", help="solo exporta la malla 3D (mesh.bin), sin dibujar cuadros WebP")
ARGS = ap.parse_args()
if ARGS.preview and (ARGS.all or ARGS.mesh):
    ap.error("--preview va solo, con --heading si hace falta")
if ARGS.mesh and (ARGS.all or ARGS.heading % 360 != 0):
    ap.error("--mesh va solo y con rumbo 0")
if ARGS.par is not None and (not ARGS.all or ARGS.par < 1):
    ap.error("--par va con --all y tiene que ser 1 o mas")
SRC = ARGS.src
ZONA, Z = zonas.por_src(SRC)  # cada zona tiene su recuadro y su carpeta de salida (ver zonas.py)
OUT = Z["out"]
HEADINGS = list(range(0, 360, 45))

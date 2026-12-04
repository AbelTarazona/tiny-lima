"""Tiny Lima: dibuja Miraflores como pixel art isometrico a partir de OpenStreetMap.

Uso:  python render.py [data/miraflores/osm.json] --all        (las 8 vistas + manifiesto)
      python render.py [data/miraflores/osm.json] --heading 90 (una sola vista)
      python render.py --preview 384435929 [--heading 90]   (solo un recorte alrededor de ese way, en out/)
Sale: tiles/h<rumbo>/<fila>_<col>.webp + view.json por vista, tiles/mesh.bin (malla 3D),
      tiles/manifest.json con todas,
      out/full.png (la vista de rumbo 0 entera, a media escala) y out/preview_h<rumbo>.png (chica)

Todo es procedural: cada edificio es un prisma con su planta real, la altura sale de
OSM (height / building:levels), si no de GEM-15 (data/miraflores/gem15_heights.json, ver scripts/gem15.py)
y si tampoco esta ahi se estima de forma deterministica a partir de su id.
El relieve tambien: la meseta a z = 0, el acantilado de la Costa Verde (natural=cliff de OSM)
y abajo la playa y el mar a z = LOW_Z.

Rotar la camara = rotar el mundo: to_m devuelve coordenadas ya giradas, asi todo lo demas
(orden de dibujo, paredes visibles) sigue funcionando igual en el marco de la camara.
"""
import json
import math
import os
import subprocess
import sys
import time

_RAIZ = os.path.dirname(os.path.abspath(__file__))
for _sub in ("core", "scripts"):
    _p = os.path.join(_RAIZ, _sub)
    if _p not in sys.path:
        sys.path.insert(0, _p)

import zones as zonas
import mesh3d as malla3d
from options import ARGS, HEADINGS, OUT, SRC


def _colgar_zonas():
    """Actualiza el manifiesto principal (tiles/manifest.json) con las zonas ya dibujadas."""
    main = os.path.join(zonas.ZONAS["miraflores"]["out"], "manifest.json")
    if not os.path.exists(main):
        return None
    with open(main) as f:
        mm = json.load(f)
    mm["zones"] = []
    for slug, z in zonas.ZONAS.items():
        zm = os.path.join(z["out"], "manifest.json")
        if slug == "miraflores" or not os.path.exists(zm):
            continue
        with open(zm) as f:
            zd = json.load(f)
        rel = os.path.relpath(z["out"], zonas.ZONAS["miraflores"]["out"]).replace(os.sep, "/") + "/"
        entry = {"slug": slug, "nombre": z["nombre"], "dir": rel, "build": zd["build"], "start": zd["start"],
                 "views": zd["views"]}
        if "mesh" in zd:
            entry["mesh"] = zd["mesh"]
        mm["zones"].append(entry)
    with open(main, "w") as f:
        json.dump(mm, f, indent=1)
    return mm

if ARGS.all:
    # cada vista en su propio proceso, varias a la vez
    jobs = list(HEADINGS)
    results, running = {}, []
    # cada vista usa ~1.5 GB de memoria; en una maquina con muchos nucleos y RAM, subirlo con --par
    PAR = ARGS.par or max(2, min(8, (os.cpu_count() or 4) - 2))
    print(f"{len(jobs)} procesos, {PAR} a la vez", flush=True)
    while jobs or running:
        while jobs and len(running) < PAR:
            hd = jobs.pop(0)
            running.append((hd, subprocess.Popen([sys.executable, __file__, SRC, "--heading", str(hd)],
                                                 stdout=subprocess.PIPE, text=True)))
        # el primero que termine, no el mas viejo: asi ningun lugar queda libre esperando a uno lento
        done = next((r for r in running if r[1].poll() is not None), None)
        if done is None:
            time.sleep(0.1)
            continue
        running.remove(done)
        hd, p = done
        out, _ = p.communicate()
        if p.returncode:
            for _, q in running:
                q.kill()
            sys.exit(f"fallo la vista {hd}")
        print(f"rumbo {hd:3d}: {out.strip()}", flush=True)
        results[hd] = out.strip().split(";")[0]
    if len(set(results.values())) != 1:
        sys.exit("las vistas no tienen los mismos objetos: " + repr(results))
    views = []
    for hd in HEADINGS:
        with open(f"{OUT}/h{hd}/view.json") as f:
            views.append(json.load(f))
    for v in views:  # el mismo punto del mundo debe caer donde cada vista dice
        a, b, c, d_, e_, f_ = v["affine"]
        wx, wy = views[0]["start_world"]
        px, py = a * wx + c * wy + e_, b * wx + d_ * wy + f_
        assert math.hypot(px - v["start"][0], py - v["start"][1]) < 3, (v["heading"], px, py, v["start"])
    for name in os.listdir(OUT):  # cuadros sueltos de la version sin rotacion
        if name.endswith(".png"):
            os.remove(os.path.join(OUT, name))
    with open(f"{OUT}/manifest.json", "w") as f:
        manifest = {"build": int(time.time()), "views": views,
                    "start": views[0]["start_world"]}
        mm_meta = malla3d.mesh_meta(OUT)
        if mm_meta:
            manifest["mesh"] = mm_meta
        json.dump(manifest, f, indent=1)
    print(f"{len(views)} vistas listas")
    # la lista de todos los distritos del minimapa (va en el repo, no en tiles/): por si cambio un recuadro
    if zonas.escribir_distritos():
        print("viewer/distritos.json actualizado: va en el commit")
    # el manifiesto principal (tiles/) lleva ademas las otras zonas ya dibujadas, para que el visor las ponga
    # en su lugar. Se rehace al terminar cualquier zona: asi da igual en que orden se dibujen
    mm = _colgar_zonas()
    if mm is not None:
        print(f"manifiesto principal: {len(mm['zones'])} zona(s) mas: {[z['slug'] for z in mm['zones']]}")
        # la maqueta de fondo: el puntero a basemap.py y los contornos de cada zona (contours.py), que no salen
        # de este manifiesto y se perderian al rehacerlo. Una zona nueva necesita ademas rehacer la maqueta
        import contours as contornos
        import basemap as maqueta
        maqueta.colgar(zonas.ZONAS["miraflores"]["out"])
        contornos.main(zonas.ZONAS["miraflores"]["out"])
    sys.exit(0)

import engine  # noqa: E402,F401  una sola vista: todo el dibujo esta en core/engine.py
if ARGS.mesh:
    mpath = os.path.join(OUT, "manifest.json")
    mm_meta = malla3d.mesh_meta(OUT)
    if mm_meta and os.path.exists(mpath):
        with open(mpath) as f:
            zm = json.load(f)
        zm["mesh"] = mm_meta
        with open(mpath, "w") as f:
            json.dump(zm, f, indent=1)
        _colgar_zonas()

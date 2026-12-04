"""Prepara y genera varias zonas seguidas: bajar OSM, overture.py, gem15.py y render.py --all.

Uso:  python lote.py lince rimac sjl [--bajar] [--par 36]
      python lote.py --todas --bajar --par 36       (todas las zonas de zonas.py)
      python lote.py --todas --dry-run              (solo dice que le falta a cada una)
      python lote.py --todas --bajar --sin-render   (solo los datos: para generar despues, p. ej. de noche)

Cada zona sigue el orden del CLAUDE.md y salta lo que ya esta hecho:
  1. Datos de OSM (data/<zona>/osm.json, osm_parts.json, osm_relations.json): solo con --bajar y si faltan.
     No pisa datos que ya existen.
  2. overture.py, si falta su archivo, si se hizo con otro archivo de OSM o es mas viejo que los datos.
  3. gem15.py, igual, y siempre que se rehaga overture.py.
  4. render.py <src> --all, si la zona no tiene manifiesto, si algun dato es mas nuevo que su build o con --force.
  5. La cobertura de GEM-15 en su scene.json.

Las zonas van una por una: cada render.py reescribe tiles/manifest.json al terminar, y --par ya llena los
nucleos. Una zona que falla no detiene las demas. La salida de cada una queda en out/lote/<zona>.log y al
final hay un resumen; sale con error si alguna fallo.

Las zonas con mar salen con "costa": False (el agua como suelo, como Ancon): eso hay que revisarlo a mano.
"""
import argparse
import datetime
import http.client
import json
import os
import subprocess
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

AQUI = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if AQUI not in sys.path:
    sys.path.insert(0, AQUI)

import zones as zonas

LOGS = os.path.join("out", "lote")
SERVIDORES = ["https://overpass-api.de/api/interpreter", "https://overpass.kumi.systems/api/interpreter"]
# fraccion minima con altura de GEM-15 o de OSM, como pruebas/revisar_pr.py; las zonas que hay dan 99-100 %
MIN_GEM15 = 0.90

# las tres consultas de CONTRIBUTING.md, paso 2 ({B} = sur,oeste,norte,este)
CONSULTAS = {
    "osm.json": '[out:json][timeout:180];(way["building"]({B});way["highway"]({B});way["leisure"]({B});'
                'way["landuse"]({B});way["amenity"]({B});way["natural"]({B});way["man_made"]({B});'
                'way["historic"]({B});node["natural"="tree"]({B}););out geom tags;',
    "osm_parts.json": '[out:json][timeout:120];(way["building:part"]({B});relation["building"]({B});'
                      'relation["type"="building"]({B}););out geom tags;',
    "osm_relations.json": '[out:json][timeout:120];(relation["building"]({B});relation["type"="building"]({B}););out geom;',
}


def rutas(z):
    d = os.path.dirname(z["src"])
    return {"osm": z["src"], "overture": os.path.join(d, "overture_buildings.json"),
            "gem15": os.path.join(d, "gem15_heights.json"), "manifest": os.path.join(z["out"], "manifest.json"),
            "scene": os.path.join(z["out"], "scene.json")}


def leer(ruta):
    with open(ruta, encoding="utf-8") as f:
        return json.load(f)


def propia(z):
    """Si la zona tiene su carpeta data/<zona>/osm.json. Miraflores no: sus datos estan en data/ con otros archivos."""
    return os.path.basename(z["src"]) == "osm.json"


def bajar(slug, z, log):
    """Las tres consultas a Overpass, con reintentos. Escribe cada archivo solo si llego bien."""
    S, W, N, E = z["bbox"]
    B = f"{S},{W},{N},{E}"
    d = os.path.dirname(z["src"])
    os.makedirs(d, exist_ok=True)
    for nombre, q in CONSULTAS.items():
        destino = os.path.join(d, nombre)
        if os.path.exists(destino):
            continue
        cuerpo = urllib.parse.urlencode({"data": q.format(B=B)}).encode()
        for intento in range(6):
            url = SERVIDORES[intento % len(SERVIDORES)]
            try:
                req = urllib.request.Request(url, data=cuerpo, headers={"User-Agent": "tiny-lima"})
                with urllib.request.urlopen(req, timeout=300) as r:
                    datos = r.read()
                j = json.loads(datos)
                if j.get("remark"):
                    raise ValueError(f"aviso de Overpass: {j['remark'][:120]}")
                if nombre == "osm.json" and not j.get("elements"):
                    raise ValueError("no trae elementos")
            # JSONDecodeError es ValueError; IncompleteRead (conexion cortada a medias) es HTTPException
            except (urllib.error.URLError, http.client.HTTPException, TimeoutError, ValueError, OSError) as e:
                espera = 30 * (intento + 1)
                log(f"  {nombre}: {url.split('/')[2]} fallo ({e}); otra vez en {espera} s")
                time.sleep(espera)
                continue
            tmp = destino + ".tmp"
            with open(tmp, "wb") as f:
                f.write(datos)
            os.replace(tmp, destino)
            log(f"  {nombre}: {len(j.get('elements', []))} elementos ({len(datos) / 1e6:.1f} MB)")
            time.sleep(5)  # sin apurar a Overpass
            break
        else:
            raise RuntimeError(f"no se pudo bajar {nombre} de {slug}")


def desactualizado(ruta, osm_src, osm):
    """Por que hay que rehacer overture_buildings.json o gem15_heights.json (o None si esta bien)."""
    if not os.path.exists(ruta):
        return "falta"
    j = leer(ruta)
    if os.path.normcase(os.path.normpath(j.get("osm", osm_src))) != os.path.normcase(os.path.normpath(osm_src)):
        return f"se hizo con {j.get('osm')}"
    ts, g = osm.get("osm3s", {}).get("timestamp_osm_base", "")[:10], j.get("generated", "")
    if ts and g and datetime.date.fromisoformat(g) < datetime.date.fromisoformat(ts) - datetime.timedelta(days=1):
        return f"es del {g} y los datos de OSM del {ts}"
    return None


def por_rehacer_render(z, r):
    """Por que hay que generar la zona otra vez (o None)."""
    if not os.path.exists(r["manifest"]):
        return "no tiene manifiesto"
    build = leer(r["manifest"]).get("build", 0)
    d = os.path.dirname(z["src"])
    datos = [r["osm"], r["overture"], r["gem15"]] + [os.path.join(d, n) for n in CONSULTAS if n != "osm.json"]
    nuevos = [os.path.basename(p) for p in datos if os.path.exists(p) and os.path.getmtime(p) > build]
    return f"{', '.join(nuevos)} es mas nuevo que el build" if nuevos else None


def cobertura(r):
    """(con GEM-15, por la tabla, total) en scene.json. "est" marca las alturas que no son de OSM: GEM-15, la tabla
    o un dibujo a mano ("src": "mano", que no cuenta como tabla)."""
    b = leer(r["scene"])["buildings"]
    g = sum(x.get("src") == "gem15" for x in b)
    t = sum(bool(x.get("est")) and not x.get("src") for x in b)
    return g, t, len(b)


def correr(cmd, log_f):
    """Corre un script del proyecto con la salida al log de la zona."""
    env = dict(os.environ, PYTHONIOENCODING="utf-8")
    log_f.write(f"\n$ {' '.join(cmd)}\n")
    log_f.flush()
    p = subprocess.run([sys.executable, *cmd], cwd=AQUI, env=env, stdout=log_f, stderr=subprocess.STDOUT)
    if p.returncode:
        raise RuntimeError(f"{cmd[0]} salio con {p.returncode} (ver el log)")


def planear(slug, z, a):
    """Que le toca a la zona, sin correr nada. Devuelve (pasos, motivo para saltarla o None)."""
    r = rutas(z)
    pasos = []
    if not os.path.exists(r["osm"]):
        if not propia(z):
            return [], f"no estan sus datos ({r['osm']})"
        if not a.bajar:
            return [], "no tiene datos (usa --bajar)"
        pasos.append(("bajar", "faltan los datos de OSM"))
    else:
        d = os.path.dirname(r["osm"])
        faltan = [n for n in CONSULTAS if n != "osm.json" and not os.path.exists(os.path.join(d, n))]
        if faltan and propia(z):
            if not a.bajar:
                return [], f"le faltan {', '.join(faltan)} (usa --bajar)"
            pasos.append(("bajar", f"faltan {', '.join(faltan)}"))
    if pasos:  # datos nuevos: todo lo demas se rehace
        pasos += [("overture", "datos nuevos"), ("gem15", "datos nuevos")]
    else:
        osm = leer(r["osm"])
        ov = desactualizado(r["overture"], r["osm"], osm)
        if ov:
            pasos += [("overture", ov), ("gem15", "se rehace overture")]
        else:
            gm = desactualizado(r["gem15"], r["osm"], osm)
            if gm:
                pasos.append(("gem15", gm))
    if not a.sin_render:
        motivo = "--force" if a.force else ("datos nuevos" if pasos else por_rehacer_render(z, r))
        if motivo:
            pasos.append(("render", motivo))
    return pasos, None


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    ap.add_argument("zonas", nargs="*", help="slugs de zonas.py (p. ej. lince rimac)")
    ap.add_argument("--todas", action="store_true", help="todas las zonas de zonas.py, en su orden")
    ap.add_argument("--bajar", action="store_true", help="baja de Overpass los datos de OSM que falten (no pisa los que hay)")
    ap.add_argument("--par", type=int, metavar="N", help="se le pasa a render.py: vistas a la vez (~1.5-2.2 GB cada una)")
    ap.add_argument("--sin-render", action="store_true", help="solo prepara los datos")
    ap.add_argument("--force", action="store_true", help="genera las zonas aunque ya esten al dia")
    ap.add_argument("--dry-run", action="store_true", help="solo dice que haria con cada zona")
    a = ap.parse_args()
    os.chdir(AQUI)  # las rutas de zonas.py son relativas al repo

    if a.todas == bool(a.zonas):
        ap.error("da las zonas o --todas (una de las dos)")
    pedidas = list(zonas.ZONAS) if a.todas else a.zonas
    malas = [s for s in pedidas if s not in zonas.ZONAS]
    if malas:
        ap.error(f"no estan en zonas.py: {', '.join(malas)}")
    if a.par is not None and a.par < 1:
        ap.error("--par tiene que ser 1 o mas")

    # el visor arma la lista de zonas desde el manifiesto de Miraflores: sin el, render.py no las suma
    principal = rutas(zonas.ZONAS["miraflores"])["manifest"]
    if not a.sin_render and not os.path.exists(principal) and "miraflores" not in pedidas:
        print(f"No hay {principal}: se genera Miraflores primero, para que el visor liste las demas zonas.")
        pedidas = ["miraflores"] + pedidas
    if "miraflores" in pedidas:
        pedidas = ["miraflores"] + [s for s in pedidas if s != "miraflores"]

    plan = []
    for s in pedidas:
        try:
            plan.append((s, *planear(s, zonas.ZONAS[s], a)))
        except Exception as e:  # un JSON roto en data/ no debe frenar las demas zonas
            plan.append((s, [], f"fallo: no se pudo leer sus datos ({type(e).__name__}: {e})"))
    ancho = max(len(s) for s in pedidas)
    for s, pasos, salto in plan:
        if salto:
            print(f"{s:<{ancho}}  se salta: {salto}")
        elif not pasos:
            print(f"{s:<{ancho}}  al dia")
        else:
            print(f"{s:<{ancho}}  " + "; ".join(f"{p} ({m})" for p, m in pasos))
    if a.dry_run:
        return

    os.makedirs(LOGS, exist_ok=True)
    filas, t_lote = [], time.time()
    for s, pasos, salto in plan:
        z, r = zonas.ZONAS[s], rutas(zonas.ZONAS[s])
        if salto or not pasos:
            filas.append((s, (salto if salto.startswith("fallo") else "se salta") if salto else "al dia", 0, None))
            continue
        t0 = time.time()
        ruta_log = os.path.join(LOGS, f"{s}.log")
        print(f"\n== {s} ({z['nombre']}) -> {ruta_log}", flush=True)
        with open(ruta_log, "a", encoding="utf-8") as log_f:
            log_f.write(f"\n===== {datetime.datetime.now():%Y-%m-%d %H:%M:%S} =====\n")

            def log(msg):
                print(msg, flush=True)
                log_f.write(msg + "\n")
                log_f.flush()

            estado, cob = "ok", None
            try:
                for paso, motivo in pasos:
                    t = time.time()
                    log(f"  {paso}: {motivo}")
                    if paso == "bajar":
                        bajar(s, z, log)
                    elif paso == "overture":
                        correr(["scripts/overture.py", z["src"]], log_f)
                    elif paso == "gem15":
                        correr(["scripts/gem15.py", z["src"]], log_f)
                    elif paso == "render":
                        correr(["render.py", z["src"], "--all"] + (["--par", str(a.par)] if a.par else []), log_f)
                    log(f"  {paso} listo en {time.time() - t:.0f} s")
                if os.path.exists(r["scene"]) and not a.sin_render:
                    cob = cobertura(r)
            except Exception as e:  # una zona que falla no detiene el lote
                estado = f"fallo: {type(e).__name__}: {e}" if not isinstance(e, RuntimeError) else f"fallo: {e}"
                log(f"  {estado}")
        if cob and cob[2] and (cob[2] - cob[1]) / cob[2] < MIN_GEM15:
            estado = "revisar GEM-15"
        filas.append((s, estado, time.time() - t0, cob))

    print(f"\nResumen ({(time.time() - t_lote) / 60:.1f} min en total)")
    for s, estado, dt, cob in filas:
        g = f"{cob[0]} de {cob[2]} con GEM-15 ({cob[0] / cob[2]:.0%}), {cob[1]} por la tabla" if cob and cob[2] else ""
        print(f"  {s:<{ancho}}  {estado:<16} {dt / 60:5.1f} min  {g}")
    if any(e.startswith("fallo") for _, e, _, _ in filas):
        sys.exit(1)


if __name__ == "__main__":
    main()

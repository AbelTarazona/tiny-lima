"""Revisa un PR antes de que lo mire una persona: lo que se puede comprobar sin generar el mapa.

Uso:  python pruebas/revisar_pr.py [--base main] [--zona lince ...] [--todas]

Compara lo que hay en la carpeta (lo commiteado, lo que no, y los archivos nuevos) con el punto
donde la rama se separo de --base. Revisa:

- que no vayan tiles/, out/, publish.json ni ningun .env, ni claves en el codigo;
- que zonas.py se pueda importar (los recuadros no se pisan) y que ORIGEN_BBOX no cambie;
- por cada zona cuyos datos o entrada de zonas.py cambiaron: que esten los cinco archivos y se
  lean, que los datos de OSM no sean un error de Overpass, que overture.py y gem15.py se hayan
  vuelto a correr despues de cambiar el recuadro o los datos, y cuantos edificios tienen GEM-15;
- que una zona nueva este en docs/datos-osm.md.

Solo usa la biblioteca estandar (y zonas.py, osm_rel.py y overture.py, que tampoco piden mas), para
que corra igual en GitHub Actions y en cualquier maquina. Sale con 1 si algo falla.
En GitHub escribe el resumen en la pagina de la corrida ($GITHUB_STEP_SUMMARY).
"""
import argparse
import datetime
import json
import os
import re
import subprocess
import sys

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, RAIZ)
for _sub in ("core", "scripts"):
    sys.path.insert(0, os.path.join(RAIZ, _sub))
os.chdir(RAIZ)
if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8")  # la consola de Windows usa cp1252 y rompe las tildes

DATOS = ("osm_parts.json", "osm_relations.json", "overture_buildings.json", "gem15_heights.json")
MARGEN = 0.001  # el mismo que usa gem15.py (MARGIN / 2) para elegir los edificios del borde
MIN_GEM15 = 0.90  # fraccion minima con altura de GEM-15; las zonas que hay dan 99-100 % (ver docs/operacion.md)
NO_VAN = ("tiles/", "out/", "publish.json")
DEL_MANTENEDOR = {"docs/samples/full.png", "docs/samples/crop_kennedy.png"}  # las del README; solo las cambia quien publica
A_MANO = (".github/", "tests/check_pr.py", "scripts/publish.py")  # si cambian, que los mire una persona
CLAVES = [
    (re.compile(r"AIza[0-9A-Za-z_\-]{35}"), "clave de Google"),
    (re.compile(r"-----BEGIN [A-Z ]*PRIVATE KEY-----"), "clave privada"),
    (re.compile(r"(?i)(secret|access_key|api_key|token)\w*\s*[=:]\s*['\"][A-Za-z0-9/+_\-]{20,}['\"]"), "clave o token"),
]

errores, avisos, notas = [], [], []


def git(*args):
    return subprocess.run(["git", "-c", "core.quotepath=off", *args], capture_output=True, text=True, encoding="utf-8", check=True).stdout


def cambios(base):
    """{ruta: estado} de lo que cambio desde donde la rama salio de base: A, M, D o R (el nombre nuevo)."""
    mb = git("merge-base", base, "HEAD").strip()
    out = {}
    for linea in git("diff", "--name-status", "--no-renames", mb).splitlines():
        estado, ruta = linea.split("\t", 1)
        out[ruta] = estado[0]
    for ruta in git("ls-files", "--others", "--exclude-standard").splitlines():
        out[ruta] = "A"
    return mb, out


def leer_json(ruta):
    with open(ruta, encoding="utf-8") as f:
        return json.load(f)


def zonas_de(src):
    """Ejecuta un zonas.py (como texto) y devuelve su modulo como dict, sin el assert de solapes."""
    ns = {"__name__": "zonas_base", "__file__": "zonas.py"}
    exec(compile(src, "zonas.py (base)", "exec"), ns)
    return ns


def menciona(texto, *nombres):
    """Si texto nombra alguno, como palabra entera ("ate" no vale por "generated")."""
    return any(re.search(rf"(?<!\w){re.escape(n.lower())}(?!\w)", texto) for n in nombres)


def norm(p):
    return p.replace("\\", "/")


def revisar_archivos(ch):
    for ruta, estado in sorted(ch.items()):
        if estado == "D":
            continue
        base = os.path.basename(ruta)
        if base.startswith(".env"):
            errores.append(f"`{ruta}`: los .env no se suben nunca (ahi van las claves)")
        elif ruta in DEL_MANTENEDOR:
            avisos.append(f"`{ruta}`: la imagen del README la cambia quien publica; sacala del PR si no es a proposito")
        elif any(ruta == n or ruta.startswith(n) for n in NO_VAN):
            errores.append(f"`{ruta}`: no va en el PR (las imagenes y publish.json los genera quien publica al hacer merge)")
        if any(ruta == n or ruta.startswith(n) for n in A_MANO):
            avisos.append(f"`{ruta}`: toca la revision o la publicacion; que lo mire una persona antes del merge")
        if ruta.endswith(".py") and os.path.exists(ruta):
            try:
                with open(ruta, encoding="utf-8") as f:
                    compile(f.read(), ruta, "exec")
            except (SyntaxError, UnicodeDecodeError) as e:
                errores.append(f"`{ruta}` no compila: {e}")
        # claves: en todo menos los datos (JSON enormes en una linea, sin codigo)
        if not ruta.startswith("data/") and os.path.isfile(ruta) and os.path.getsize(ruta) < 2_000_000:
            try:
                with open(ruta, encoding="utf-8") as f:
                    texto = f.read()
            except UnicodeDecodeError:
                continue
            for patron, que in CLAVES:
                if patron.search(texto):
                    errores.append(f"`{ruta}`: parece tener una {que}; las claves van solo en `.env`")
        if os.path.isfile(ruta) and os.path.getsize(ruta) > 50_000_000:
            errores.append(f"`{ruta}` pesa {os.path.getsize(ruta) / 1e6:.0f} MB; GitHub corta a los 100 MB y el repo crece para siempre")


def revisar_zonas(mb, ch, pedidas):
    try:
        import zones as zonas
    except AssertionError as e:
        errores.append(f"`zones.py`: {e} (los recuadros no pueden pisarse)")
        return
    except Exception as e:  # noqa: BLE001
        errores.append(f"`zones.py` no se puede importar: {type(e).__name__}: {e}")
        return
    try:
        try:
            base = zonas_de(git("show", f"{mb}:zones.py"))
        except subprocess.CalledProcessError:
            base = zonas_de(git("show", f"{mb}:zonas.py"))
    except (subprocess.CalledProcessError, AssertionError):
        base = {"ZONAS": {}, "ORIGEN_BBOX": zonas.ORIGEN_BBOX}
    if tuple(base["ORIGEN_BBOX"]) != tuple(zonas.ORIGEN_BBOX):
        errores.append("`zonas.py`: cambio ORIGEN_BBOX; eso mueve todo el mapa y obliga a rehacer y volver a subir todas las imagenes")

    cambiadas = [s for s, z in zonas.ZONAS.items() if base["ZONAS"].get(s) != z]
    for s in base["ZONAS"]:
        if s not in zonas.ZONAS:
            avisos.append(f"`zonas.py`: se quito la zona `{s}`")
    if len(cambiadas) > 1:
        avisos.append(f"`zonas.py`: cambian {len(cambiadas)} zonas ({', '.join(cambiadas)}); lo normal es una por PR")

    # que zona usa cada archivo de datos
    archivos = {}
    for s, z in zonas.ZONAS.items():
        d = os.path.dirname(z["src"])
        for f in (z["src"], *(f"{d}/{n}" for n in DATOS)):
            archivos[norm(f)] = s
    for ruta, estado in ch.items():
        if ruta.startswith("data/") and ruta not in archivos and estado != "D":
            avisos.append(f"`{ruta}`: no es de ninguna zona (los datos van en la carpeta de `src` de su zona)")

    revisar = set(pedidas) | set(cambiadas) | {s for r, s in archivos.items() if r in ch}
    for s in sorted(revisar):
        if s not in zonas.ZONAS:
            errores.append(f"`--zona {s}`: no hay una zona con ese nombre en zonas.py")
            continue
        revisar_zona(s, zonas.ZONAS[s], base["ZONAS"].get(s), mb, ch, s in cambiadas)
    return sorted(revisar)


def revisar_zona(slug, z, z_base, mb, ch, entrada_cambio):
    src = norm(z["src"])
    d = os.path.dirname(src)
    rutas = [src, *(f"{d}/{n}" for n in DATOS)]
    hay = [r for r in rutas if os.path.exists(r)]
    pre = f"**{slug}**:"
    if not hay:
        if entrada_cambio:
            notas.append(f"{pre} cambio su entrada en zonas.py; todavia no tiene datos")
        else:
            notas.append(f"{pre} no tiene datos")
        return
    for r in rutas:
        if r not in hay:
            errores.append(f"{pre} falta `{r}` (ver CONTRIBUTING.md, pasos 2 y 3)")
    if src not in hay:
        return

    nueva = git("ls-tree", "--name-only", mb, "--", src).strip() == ""
    try:
        osm = leer_json(src)
        otros = {r: leer_json(r) for r in hay if r != src}
    except (json.JSONDecodeError, UnicodeDecodeError) as e:
        errores.append(f"{pre} un archivo de datos no es JSON valido: {e}")
        return
    if osm.get("remark"):
        errores.append(f"{pre} `{src}` trae un aviso de Overpass («{osm['remark'][:120]}»): la consulta no termino, bajala de nuevo")
    els = osm.get("elements") or []
    if not els:
        errores.append(f"{pre} `{src}` no tiene elementos: revisa el recuadro de la consulta")
        return
    for r, j in otros.items():
        if "elements" not in j and "heights" not in j:
            errores.append(f"{pre} `{r}` no tiene `elements` ni `heights`")

    S, W, N, E = z["bbox"]
    # los datos se bajaron con este recuadro: los ways que lo cruzan llegan hasta sus cuatro bordes
    pts = [p for e in els if e["type"] == "way" for p in e.get("geometry", [])]
    if pts:
        lat = [p["lat"] for p in pts]
        lon = [p["lon"] for p in pts]
        tol = 0.003  # ~330 m: lo que puede faltar en un borde con mar o cerro vacio
        faltan = [lado for lado, ok in (("sur", min(lat) <= S + tol), ("oeste", min(lon) <= W + tol),
                                        ("norte", max(lat) >= N - tol), ("este", max(lon) >= E - tol)) if not ok]
        if faltan:
            avisos.append(f"{pre} los datos de OSM no llegan al borde {', '.join(faltan)} del recuadro: ¿se bajaron con el `bbox` de zonas.py?")

    # el orden de CLAUDE.md: recuadro o datos de OSM -> overture.py -> gem15.py
    ov, gm = f"{d}/overture_buildings.json", f"{d}/gem15_heights.json"
    bbox_cambio = z_base is not None and tuple(z_base.get("bbox", ())) != tuple(z["bbox"])
    if (bbox_cambio or src in ch) and not nueva:
        por = "cambio el recuadro" if bbox_cambio else f"cambio `{src}`"
        for r, script in ((ov, "scripts/overture.py"), (gm, "scripts/gem15.py")):
            if r not in ch:
                errores.append(f"{pre} {por} pero `{r}` no: vuelve a correr `python {script} {src}`")
    elif ov in ch and gm not in ch and not nueva:
        errores.append(f"{pre} cambio `{ov}` pero `{gm}` no: corre `python scripts/gem15.py {src}` despues de overture.py")
    for r in (ov, gm):
        j = otros.get(r)
        if j and norm(j.get("osm", "")) != src:
            errores.append(f"{pre} `{r}` se hizo con `{j.get('osm')}`, no con `{src}`")
    ts = osm.get("osm3s", {}).get("timestamp_osm_base", "")[:10]
    if ts:
        bajado = datetime.date.fromisoformat(ts) - datetime.timedelta(days=1)  # la fecha de Overpass es UTC
        for r in (ov, gm):
            g = (otros.get(r) or {}).get("generated", "")
            if g and datetime.date.fromisoformat(g) < bajado:
                errores.append(f"{pre} `{r}` es del {g} y los datos de OSM del {ts}: vuelve a correrlo")

    # cobertura de GEM-15, con la misma seleccion de edificios que gem15.py
    gem = (otros.get(gm) or {}).get("heights")
    if gem is not None:
        import osm_rel
        import overture
        rels, _ = osm_rel.load(f"{d}/osm_relations.json")
        ovs = overture.load(ov)
        pref = {"relation": "r", "overture": "o"}
        total = con_gem = con_osm = ninguna = 0
        for e in [e for e in els if e["type"] == "way"] + rels + ovs:
            g, t = e.get("geometry", []), e.get("tags", {})
            if "building" not in t or len(g) < 4 or g[0] != g[-1]:
                continue
            la = sum(p["lat"] for p in g[:-1]) / (len(g) - 1)
            lo = sum(p["lon"] for p in g[:-1]) / (len(g) - 1)
            if not (S - MARGEN <= la <= N + MARGEN and W - MARGEN <= lo <= E + MARGEN):
                continue
            total += 1
            g15 = pref.get(e["type"], "") + str(e["id"]) in gem
            osm_h = "height" in t or "building:levels" in t
            con_gem += g15
            con_osm += osm_h
            ninguna += not (g15 or osm_h)
        if total:
            frac = con_gem / total
            notas.append(f"{pre} {con_gem} de {total} edificios con altura de GEM-15 ({frac:.0%}); "
                         f"{con_osm} con altura en OSM y {ninguna} sin ninguna de las dos (van por la tabla)"
                         + (" — zona nueva" if nueva else ""))
            if frac < MIN_GEM15:
                errores.append(f"{pre} solo {frac:.0%} de los edificios tiene altura de GEM-15 (mínimo {MIN_GEM15:.0%}): "
                               f"¿se corrió `python scripts/gem15.py {src}` con estos datos?")
        else:
            errores.append(f"{pre} no hay edificios dentro del recuadro")

    if nueva:
        doc = "docs/datos-osm.md"
        with open(doc, encoding="utf-8") as f:
            texto = f.read().lower()
        if doc not in ch or not menciona(texto, slug, z["nombre"]):
            errores.append(f"{pre} es una zona nueva y no está en `{doc}` (sección GEM-15: celdas y cuántos edificios toman cada altura)")
        with open("docs/arquitectura.md", encoding="utf-8") as f:
            arq = f.read().lower()
        if not menciona(arq, slug, z["nombre"]):
            avisos.append(f"{pre} súmala a la lista de zonas de `docs/arquitectura.md`")


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--base", default="main", help="la rama contra la que se compara (en GitHub, origin/main)")
    ap.add_argument("--zona", action="append", default=[], help="revisar los datos de esta zona aunque no cambien")
    ap.add_argument("--todas", action="store_true", help="revisar los datos de todas las zonas que tienen")
    a = ap.parse_args()

    mb, ch = cambios(a.base)
    revisar_archivos(ch)
    pedidas = list(a.zona)
    if a.todas:
        import zones as zonas
        pedidas += [s for s, z in zonas.ZONAS.items() if os.path.exists(z["src"])]
    revisadas = revisar_zonas(mb, ch, pedidas) or []

    lineas = [f"## Revisión del PR\n",
              f"{len(ch)} archivo(s) cambiados desde `{a.base[:20]}` ({mb[:7]}); "
              f"{len(revisadas)} zona(s) revisadas{': ' + ', '.join(revisadas) if revisadas else ''}.\n"]
    for titulo, lista, marca in (("Falla", errores, "✗"), ("Revisar a mano", avisos, "!"), ("Datos", notas, "·")):
        if lista:
            lineas.append(f"\n### {titulo}\n")
            lineas += [f"- {marca} {x}" for x in lista]
    lineas.append("\n" + ("**No pasa.** Corrige lo de arriba y vuelve a subir." if errores
                          else "**Pasa.** Falta lo que solo una persona puede ver: las capturas y el mapa en el visor."))
    texto = "\n".join(lineas)
    print(texto)
    if os.environ.get("GITHUB_STEP_SUMMARY"):
        with open(os.environ["GITHUB_STEP_SUMMARY"], "a", encoding="utf-8") as f:
            f.write(texto + "\n")
    return 1 if errores else 0


if __name__ == "__main__":
    sys.exit(main())

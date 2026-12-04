"""Las lineas de transporte para viajar entre zonas en el visor: su trazado y sus estaciones (visor/lineas.json).

Por ahora una: la troncal del Metropolitano, de Matellini a Ramon Castilla, que pasa por Miraflores y el Cercado.
Sale de la ruta "Regular C" de OSM (la que para en todas): el trazado, de la relacion hacia el norte; los nombres,
de los stop_area de sus paradas y de las de la relacion hacia el sur (una parada de un sentido puede no tener el suyo).

Lo bajado de la API de OSM queda en data/lineas/ (va en el repo, como los osm.json de las zonas): rehacer el JSON
no necesita red. Para bajarlo de nuevo:  python lineas.py --bajar

Uso:  python lineas.py [--bajar]

Datos: OSM, ODbL (c) OpenStreetMap contributors. No toca render.py ni las alturas: no hace falta rehacer GEM-15.
"""
import json
import math
import os
import sys
import time
import urllib.request
import xml.etree.ElementTree as ET

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if RAIZ not in sys.path:
    sys.path.insert(0, RAIZ)

from zones import a_metros

API = "https://api.openstreetmap.org/api/0.6"
DATOS = os.path.join(RAIZ, "data", "lineas")
SALIDA = os.path.join(RAIZ, "viewer", "lineas.json")

LINEAS = [
    {"slug": "metropolitano", "nombre": "Metropolitano", "ruta": "Regular C", "color": [34, 78, 150],
     "norte": 1963019, "sur": 9107684},  # Regular C Matellini - Castilla y Castilla - Matellini
]


def _get(path):
    req = urllib.request.Request(API + path, headers={"User-Agent": "tiny-lima-lineas/1.0"})
    for intento in range(4):
        try:
            with urllib.request.urlopen(req, timeout=90) as r:
                return ET.fromstring(r.read())
        except Exception as e:  # la API a veces corta: se reintenta con espera
            if intento == 3:
                raise
            print(f"  {path}: {type(e).__name__}, otra vez en {5 * 2 ** intento} s", flush=True)
            time.sleep(5 * 2 ** intento)


def _tags(e):
    return {t.get("k"): t.get("v") for t in e.findall("tag")}


def nombre_cerca(lat, lon, r=0.0009):
    """Una parada sin stop_area: el nombre de la estacion o el anden que este a unos 100 m (el mas cercano)."""
    root = _get(f"/map?bbox={lon - r},{lat - r},{lon + r},{lat + r}")
    nodos = {e.get("id"): (float(e.get("lat")), float(e.get("lon"))) for e in root if e.tag == "node"}
    cand = []
    for e in root:
        t = _tags(e)
        if not t.get("name") or not (t.get("public_transport") in ("station", "platform") or t.get("amenity") == "bus_station"):
            continue
        pts = [nodos[e.get("id")]] if e.tag == "node" else [nodos[n.get("ref")] for n in e.findall("nd") if n.get("ref") in nodos]
        if pts:
            cla, clo = sum(p[0] for p in pts) / len(pts), sum(p[1] for p in pts) / len(pts)
            cand.append((math.hypot(cla - lat, clo - lon), t["name"]))
    cand = [c for c in cand if "Embarque" not in c[1]]  # "Embarque Norte 1" es el anden, no la estacion
    return min(cand)[1] if cand else None


def bajar_ruta(rid):
    """Una relacion de ruta entera: sus vias en orden (con sus nodos) y sus paradas, con el nombre de su stop_area."""
    root = _get(f"/relation/{rid}/full")
    nodos = {e.get("id"): (float(e.get("lat")), float(e.get("lon")), _tags(e)) for e in root if e.tag == "node"}
    vias = {e.get("id"): [n.get("ref") for n in e.findall("nd")] for e in root if e.tag == "way"}
    rel = next(e for e in root if e.tag == "relation" and e.get("id") == str(rid))
    out = {"id": rid, "nombre": _tags(rel).get("name"), "vias": [], "paradas": []}
    for m in rel.findall("member"):
        ref, rol = m.get("ref"), m.get("role") or ""
        if m.get("type") == "way" and not rol.startswith("platform"):
            out["vias"].append([[round(nodos[n][0], 7), round(nodos[n][1], 7)] for n in vias[ref]])
        elif m.get("type") == "node" and rol.startswith("stop"):
            la, lo, t = nodos[ref]
            areas = [_tags(e).get("name") for e in _get(f"/node/{ref}/relations")
                     if e.tag == "relation" and _tags(e).get("public_transport") == "stop_area"]
            area = next((a for a in areas if a), None) or nombre_cerca(la, lo)
            out["paradas"].append({"id": int(ref), "lat": la, "lon": lo, "area": area})
    print(f"  relacion {rid}: {len(out['vias'])} vias, {len(out['paradas'])} paradas", flush=True)
    return out


def encadenar(vias):
    """Las vias de la relacion, unidas por sus puntas en un solo trazado (en la relacion pueden venir al reves)."""
    pts = []
    for i, v in enumerate(vias):
        if not pts:
            sig = vias[i + 1] if len(vias) > 1 else v
            v = v if v[-1] in (sig[0], sig[-1]) else v[::-1]
            pts = list(v)
            continue
        if v[0] == pts[-1]:
            pts += v[1:]
        elif v[-1] == pts[-1]:
            pts += v[::-1][1:]
        else:
            raise SystemExit(f"la via {i} no empalma con la anterior: el trazado tiene un hueco")
    return pts


def simplificar(p, tol=1.0):
    """Douglas-Peucker: los puntos que se apartan menos de tol metros de la recta se van."""
    if len(p) < 3:
        return p
    (ax, ay), (bx, by) = p[0], p[-1]
    L = math.hypot(bx - ax, by - ay) or 1e-9
    d = [abs((bx - ax) * (ay - y) - (ax - x) * (by - ay)) / L for x, y in p[1:-1]]
    i = max(range(len(d)), key=d.__getitem__)
    if d[i] <= tol:
        return [p[0], p[-1]]
    return simplificar(p[:i + 2], tol)[:-1] + simplificar(p[i + 1:], tol)


def proyectar(p, x, y):
    """La distancia a lo largo del trazado del punto mas cercano a (x, y), y a cuantos metros queda."""
    best, s = (math.inf, 0.0), 0.0
    for (ax, ay), (bx, by) in zip(p, p[1:]):
        L = math.hypot(bx - ax, by - ay)
        u = 0 if L == 0 else max(0, min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / L ** 2))
        d = math.hypot(ax + (bx - ax) * u - x, ay + (by - ay) * u - y)
        if d < best[0]:
            best = (d, s + u * L)
        s += L
    return best[1], best[0]


def nombre_corto(a):
    """'Estacion Aramburú', 'Gran Estación Central', 'Estación Tacna hacia el Norte' -> 'Aramburú', 'Central', 'Tacna'."""
    for pre in ("Gran Estación ", "Estación ", "Estacion ", "Terminal Sur ", "Terminal Norte ", "Terminal "):
        if a.startswith(pre):
            a = a[len(pre):]
            break
    for suf in (" hacia el Norte", " hacia el Sur"):
        a = a.removesuffix(suf)
    return a.strip()


def armar(linea, norte, sur):
    trazo = [a_metros(la, lo) for la, lo in encadenar(norte["vias"])]
    trazo = simplificar(trazo)
    # los nombres: el stop_area de cada parada; si no tiene, el de la parada del otro sentido mas cercana
    otras = [(a_metros(q["lat"], q["lon"]), q["area"]) for q in sur["paradas"] if q["area"]]
    est = []
    for q in norte["paradas"]:
        x, y = a_metros(q["lat"], q["lon"])
        area = q["area"]
        if not area:
            (ox, oy), area = min(otras, key=lambda o: math.hypot(o[0][0] - x, o[0][1] - y))
            if math.hypot(ox - x, oy - y) > 150:
                raise SystemExit(f"la parada {q['id']} no tiene stop_area ni una del otro sentido cerca")
        s, d = proyectar(trazo, x, y)
        if d > 60:
            raise SystemExit(f"la parada {q['id']} ({area}) queda a {d:.0f} m del trazado")
        est.append({"nombre": nombre_corto(area), "s": round(s, 1)})
    # el punto de cada estacion, sobre el trazado
    acum = [0.0]
    for (ax, ay), (bx, by) in zip(trazo, trazo[1:]):
        acum.append(acum[-1] + math.hypot(bx - ax, by - ay))
    for e in est:
        i = max(0, min(len(trazo) - 2, next((k for k in range(1, len(acum)) if acum[k] >= e["s"]), len(acum) - 1) - 1))
        u = (e["s"] - acum[i]) / max(1e-9, acum[i + 1] - acum[i])
        e["x"] = round(trazo[i][0] + (trazo[i + 1][0] - trazo[i][0]) * u, 1)
        e["y"] = round(trazo[i][1] + (trazo[i + 1][1] - trazo[i][1]) * u, 1)
    if [e["s"] for e in est] != sorted(e["s"] for e in est):
        raise SystemExit("las estaciones no van en orden a lo largo del trazado")
    return {"slug": linea["slug"], "nombre": linea["nombre"], "ruta": linea["ruta"], "color": linea["color"],
            "osm": [linea["norte"], linea["sur"]], "largo": round(acum[-1], 1),
            "trazo": [[round(x, 1), round(y, 1)] for x, y in trazo], "estaciones": est}


def comprobar(L):
    """Que el trazado caiga sobre el carril del Metropolitano que ya esta en el mapa (busway de tiles/scene.json y de
    las zonas): si el origen de los metros o la conversion estuvieran mal, aqui se nota. Sin tiles/ no se comprueba."""
    escenas = [os.path.join(RAIZ, "tiles", "scene.json")]
    zd = os.path.join(RAIZ, "tiles", "z")
    if os.path.isdir(zd):
        escenas += [os.path.join(zd, z, "scene.json") for z in sorted(os.listdir(zd))]
    dentro, lejos = 0, 0
    for f in escenas:
        if not os.path.exists(f):
            continue
        with open(f, encoding="utf-8") as fh:
            sc = json.load(fh)
        x0, y0, x1, y1 = sc["bbox"]
        # el carril y lo que se llame Metropolitano (los accesos de servicio de la Estacion Central)
        pts = [p for r in sc.get("roads", []) if r.get("hw") == "busway" or r.get("n") == "Metropolitano"
               for p in zip(r["p"][::2], r["p"][1::2])]
        for x, y in L["trazo"]:
            if x0 + 30 < x < x1 - 30 and y0 + 30 < y < y1 - 30:  # solo donde hay mapa dibujado
                dentro += 1
                lejos += not pts or min(math.hypot(px - x, py - y) for px, py in pts) > 40
    if not dentro:
        print("  (sin tiles/ o sin zonas en el camino: no se comprobo contra el carril del mapa)")
        return
    print(f"  {dentro} puntos del trazado dentro de zonas dibujadas, {lejos} a mas de 40 m del carril del mapa")
    if lejos > dentro * 0.25:  # unos pocos: el tramo bajo tierra de la Estacion Central, que el mapa no dibuja
        raise SystemExit("el trazado no cae sobre el carril del Metropolitano del mapa: revisar la conversion a metros")


def main():
    bajar = "--bajar" in sys.argv[1:]
    otras = [a for a in sys.argv[1:] if a != "--bajar"]
    if otras:
        raise SystemExit(f"opcion desconocida: {' '.join(otras)}\n\n{__doc__}")
    os.makedirs(DATOS, exist_ok=True)
    out = []
    for linea in LINEAS:
        cache = os.path.join(DATOS, f"{linea['slug']}.json")
        if bajar or not os.path.exists(cache):
            print(f"{linea['nombre']}: bajando de la API de OSM", flush=True)
            raw = {"fecha": time.strftime("%Y-%m-%d"), "norte": bajar_ruta(linea["norte"]), "sur": bajar_ruta(linea["sur"])}
            with open(cache, "w", encoding="utf-8", newline="\n") as f:
                json.dump(raw, f, ensure_ascii=False, separators=(",", ":"))
        with open(cache, encoding="utf-8") as f:
            raw = json.load(f)
        L = armar(linea, raw["norte"], raw["sur"])
        L["fecha"] = raw["fecha"]
        comprobar(L)
        print(f"{L['nombre']}: {L['largo'] / 1000:.1f} km, {len(L['trazo'])} puntos, {len(L['estaciones'])} estaciones")
        out.append(L)
    texto = json.dumps(out, ensure_ascii=False, separators=(",", ":")) + "\n"
    with open(SALIDA, "w", encoding="utf-8", newline="\n") as f:
        f.write(texto)
    print(f"visor/lineas.json: {len(texto) // 1024} KB")


if __name__ == "__main__":
    main()

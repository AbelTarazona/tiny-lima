"""Edificios que OSM guarda como relacion multipoligono (contorno + patios), no como un way.

data/osm_relations.json es la respuesta de Overpass con `out geom` (ver docs/datos-osm.md): cada
miembro trae su geometria. Aqui se arma, por relacion, un elemento con la misma forma que un way de
edificio, para que render.py y gem15.py lo traten igual:

    {"type": "relation", "id": ..., "tags": {...}, "geometry": anillo exterior cerrado,
     "inner": [anillos de patio cerrados]}

Los ids de relacion y de way son espacios distintos en OSM: quien guarde algo por id tiene que
distinguirlos (gem15_heights.json usa la clave "r<id>", scene.json marca "rel": 1).
"""
import json
import os


def _key(p):
    return (p["lat"], p["lon"])


def _rings(ways):
    """Une tramos (listas de {lat, lon}) por sus extremos hasta cerrar anillos. Devuelve (anillos, sobrantes)."""
    segs = [list(w) for w in ways if len(w) >= 2]
    rings, loose = [], 0
    while segs:
        cur = segs.pop(0)
        while _key(cur[0]) != _key(cur[-1]):
            for i, s in enumerate(segs):
                if _key(s[0]) == _key(cur[-1]):
                    cur += segs.pop(i)[1:]
                    break
                if _key(s[-1]) == _key(cur[-1]):
                    cur += segs.pop(i)[::-1][1:]
                    break
            else:
                break
        if _key(cur[0]) == _key(cur[-1]) and len(cur) >= 4:
            rings.append(cur)
        else:
            loose += 1
    return rings, loose


def _area(ring):
    """Area con signo en grados^2: solo sirve para comparar anillos vecinos entre si."""
    return sum(a["lon"] * b["lat"] - b["lon"] * a["lat"] for a, b in zip(ring, ring[1:])) / 2


def load(path):
    """Los edificios-relacion de path como elementos con geometry (exterior) e inner (patios).
    Devuelve (elementos, avisos). Si el archivo no esta, ([], [])."""
    if not os.path.exists(path):
        return [], []
    with open(path, encoding="utf-8") as f:
        els = json.load(f)["elements"]
    out, notes = [], []
    for r in els:
        t = r.get("tags", {})
        if r["type"] != "relation" or t.get("type") != "multipolygon" or "building" not in t:
            continue  # las type=building solo agrupan un contorno (que ya es un way) con sus partes
        mem = [m for m in r.get("members", []) if m["type"] == "way" and m.get("geometry")]
        outer, lo = _rings([m["geometry"] for m in mem if m.get("role") in ("outer", "")])
        inner, li = _rings([m["geometry"] for m in mem if m.get("role") == "inner"])
        if not outer:
            notes.append(f"relacion {r['id']}: el contorno no cierra, no se dibuja")
            continue
        if lo or li:
            notes.append(f"relacion {r['id']}: {lo + li} tramo(s) sueltos que no cierran anillo, se ignoran")
        outer.sort(key=lambda g: -abs(_area(g)))
        if len(outer) > 1:
            notes.append(f"relacion {r['id']}: {len(outer)} contornos, se dibuja solo el mayor")
        out.append({"type": "relation", "id": r["id"], "tags": {k: v for k, v in t.items() if k != "type"},
                    "geometry": outer[0], "inner": inner})
    return out, notes

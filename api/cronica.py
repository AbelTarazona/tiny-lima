"""Crónica urbana de Tiny Lima: función opcional de Vercel con caché en CDN.

Genera micro-narrativas contextuales para la vida urbana de Lima sin exponer claves en el
cliente y sin bloquear el visor:
- Si no hay `GEMINI_API_KEY` ni `OPENAI_API_KEY` en `os.environ`, responde de inmediato con
  `fuente: "local"` usando el catálogo estático `data/eventos_lima.json`.
- Si hay clave, consulta la API correspondiente con timeout corto (`ESPERA` s) y, ante
  cualquier error o respuesta inválida, cae con elegancia al pool local.
- Todas las respuestas devuelven HTTP 200 y `Cache-Control: public, s-maxage=900, stale-while-revalidate=1800`
  para compartir una sola generación entre todos los visitantes en la CDN de Vercel.

Solo usa la biblioteca estándar de Python.
"""
import json
import os
import random
import time
import urllib.error
import urllib.parse
import urllib.request
from http.server import BaseHTTPRequestHandler
from pathlib import Path

CACHE = 900
STALE = 1800
ESPERA = 4
CLIMAS = ("garua", "soleado")
FRANJAS = ("dia", "noche")
POOL_RUTA = Path(__file__).resolve().parent.parent / "data" / "eventos_lima.json"

FALLBACK_POOL = {
    "artista": [
        {"titulo": "Músico criollo", "subtitulo": "Guitarra y cajón", "detalle": "Toca valses limeños en la esquina"},
    ],
    "discusion": [
        {"titulo": "Discusión en el cruce", "subtitulo": "Cruce de palabras", "detalle": "Dos peatones gesticulan antes de seguir"},
    ],
    "charla": [
        {"titulo": "Charla de vecinos", "subtitulo": "Encuentro casual", "detalle": "Conversan animados un momento"},
    ],
    "ambulante": {
        "heladero": [{"detalle": "Hace sonar la corneta entre las bancas"}],
        "emolientero": [{"detalle": "Sirve emoliente tibio con cebada y linaza"}],
        "florista": [{"detalle": "Ordena ramos frescos junto al paseo"}],
    },
}

_cache_mem = {}  # (clima, franja) -> (hasta, cuerpo)


def _cargar_pool():
    try:
        with POOL_RUTA.open("r", encoding="utf-8") as f:
            data = json.load(f)
            if isinstance(data, dict):
                return data
    except Exception:
        pass
    return FALLBACK_POOL


def _filtrar(items, clima, franja):
    if not isinstance(items, list) or not items:
        return []
    exactos = [x for x in items if x.get("clima") == clima and x.get("franja") == franja]
    if exactos:
        return exactos
    parciales = [
        x for x in items
        if (x.get("clima") == clima and not x.get("franja"))
        or (x.get("franja") == franja and not x.get("clima"))
    ]
    if parciales:
        return parciales
    genericos = [x for x in items if not x.get("clima") and not x.get("franja")]
    return genericos or items


def _respuesta_local(clima, franja):
    pool = _cargar_pool()
    titulares = {}
    for cat in ("artista", "discusion", "charla"):
        elegidos = _filtrar(pool.get(cat, []), clima, franja)
        titulares[cat] = elegidos[:3]

    amb = {}
    amb_pool = pool.get("ambulante") or {}
    for tipo in ("heladero", "emolientero", "florista"):
        lista = _filtrar(amb_pool.get(tipo, []), clima, franja)
        amb[tipo] = [x["detalle"] for x in lista[:2] if isinstance(x, dict) and x.get("detalle")]
    titulares["ambulante"] = amb

    ambiente = "garúa húmeda" if clima == "garua" else "cielo abierto"
    momento = "la noche limeña" if franja == "noche" else "el día en Lima"
    muestra_art = titulares["artista"][0]["titulo"] if titulares["artista"] else "Músico callejero"
    cronica = f"Bajo {ambiente} en {momento}, destaca un {muestra_art.lower()} mientras la ciudad sigue su pulso."
    return {
        "t": int(time.time()),
        "fuente": "local",
        "clima": clima,
        "franja": franja,
        "cronica": cronica,
        "titulares": titulares,
    }


def _prompt_ai(clima, franja):
    ambiente = "garúa y neblina" if clima == "garua" else "sol limeño"
    momento = "noche" if franja == "noche" else "día"
    return (
        f"Eres cronista urbano de Lima, Perú (Miraflores, Barranco, Centro). Clima: {ambiente}. Momento: {momento}. "
        "Devuelve SOLO JSON válido con esta forma exacta: "
        '{"cronica":"frase breve limeña (max 140 chars)",'
        '"titulares":{"artista":[{"titulo":"...","subtitulo":"...","detalle":"..."}],'
        '"discusion":[{"titulo":"...","subtitulo":"...","detalle":"..."}],'
        '"charla":[{"titulo":"...","subtitulo":"...","detalle":"..."}],'
        '"ambulante":{"heladero":["detalle"],"emolientero":["detalle"],"florista":["detalle"]}}}. '
        "Textos cortos, naturales, en español peruano."
    )


def _extraer_json(texto):
    texto = (texto or "").strip()
    if texto.startswith("```"):
        texto = texto.strip("`")
        if texto.startswith("json"):
            texto = texto[4:].strip()
    inicio = texto.find("{")
    fin = texto.rfind("}")
    if inicio == -1 or fin <= inicio:
        return None
    data = json.loads(texto[inicio:fin + 1])
    if not isinstance(data, dict) or "titulares" not in data:
        return None
    return data


def _consultar_gemini(api_key, clima, franja):
    url = (
        "https://generativelanguage.googleapis.com/v1beta/models/"
        f"gemini-2.0-flash:generateContent?key={urllib.parse.quote(api_key)}"
    )
    payload = {
        "contents": [{"parts": [{"text": _prompt_ai(clima, franja)}]}],
        "generationConfig": {"temperature": 0.7, "maxOutputTokens": 450},
    }
    req = urllib.request.Request(
        url,
        data=json.dumps(payload).encode("utf-8"),
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=ESPERA) as r:
        resp = json.load(r)
    texto = resp["candidates"][0]["content"]["parts"][0]["text"]
    return _extraer_json(texto)


def _consultar_openai(api_key, clima, franja):
    url = "https://api.openai.com/v1/chat/completions"
    payload = {
        "model": "gpt-4o-mini",
        "temperature": 0.7,
        "max_tokens": 450,
        "messages": [{"role": "user", "content": _prompt_ai(clima, franja)}],
    }
    req = urllib.request.Request(
        url,
        data=json.dumps(payload).encode("utf-8"),
        headers={
            "Content-Type": "application/json",
            "Authorization": f"Bearer {api_key}",
        },
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=ESPERA) as r:
        resp = json.load(r)
    texto = resp["choices"][0]["message"]["content"]
    return _extraer_json(texto)


def consultar(clima="soleado", franja="dia"):
    """Devuelve (200, cuerpo_dict, cache_s) sin lanzar excepciones."""
    if clima not in CLIMAS:
        clima = "soleado"
    if franja not in FRANJAS:
        franja = "dia"

    ahora = time.time()
    clave = (clima, franja)
    hay = _cache_mem.get(clave)
    if hay and ahora < hay[0]:
        return 200, hay[1], CACHE

    gemini_key = os.environ.get("GEMINI_API_KEY", "").strip()
    openai_key = os.environ.get("OPENAI_API_KEY", "").strip()

    cuerpo = None
    fuente = "local"
    if gemini_key:
        try:
            ai = _consultar_gemini(gemini_key, clima, franja)
            if ai:
                cuerpo = {
                    "t": int(ahora),
                    "fuente": "gemini",
                    "clima": clima,
                    "franja": franja,
                    "cronica": ai.get("cronica") or "",
                    "titulares": ai.get("titulares") or {},
                }
                fuente = "gemini"
        except Exception:
            cuerpo = None

    if cuerpo is None and openai_key:
        try:
            ai = _consultar_openai(openai_key, clima, franja)
            if ai:
                cuerpo = {
                    "t": int(ahora),
                    "fuente": "openai",
                    "clima": clima,
                    "franja": franja,
                    "cronica": ai.get("cronica") or "",
                    "titulares": ai.get("titulares") or {},
                }
                fuente = "openai"
        except Exception:
            cuerpo = None

    if cuerpo is None:
        cuerpo = _respuesta_local(clima, franja)
        cuerpo["fuente"] = fuente if fuente == "local" else "local"

    if len(_cache_mem) > 16:
        _cache_mem.clear()
    _cache_mem[clave] = (ahora + CACHE, cuerpo)
    return 200, cuerpo, CACHE


def responder(path):
    """(estado, dict, segundos de CDN) de un pedido a /api/cronica."""
    q = urllib.parse.parse_qs(urllib.parse.urlsplit(path).query)
    clima = (q.get("clima") or ["soleado"])[0].strip().lower()
    franja = (q.get("franja") or ["dia"])[0].strip().lower()
    return consultar(clima=clima, franja=franja)


def cabeceras(cache=CACHE):
    return {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": f"public, s-maxage={cache}, stale-while-revalidate={STALE}",
    }


class handler(BaseHTTPRequestHandler):
    def do_GET(self):
        estado, cuerpo, cache = responder(self.path)
        datos = json.dumps(cuerpo, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
        self.send_response(estado)
        for k, v in cabeceras(cache).items():
            self.send_header(k, v)
        self.send_header("Content-Length", str(len(datos)))
        self.end_headers()
        self.wfile.write(datos)

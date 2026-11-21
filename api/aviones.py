"""Aviones sobre Lima: función de Vercel que consulta OpenSky y devuelve una lista corta.

OpenSky no responde a pedidos desde otro dominio (CORS), así que el visor no puede pedirle
directo. Esta función lo hace por él, en `/api/aviones`, y devuelve una forma propia
(ver `normalizar`) para poder cambiar de fuente sin tocar el visor.

- Sin variables de entorno consulta como anónimo (400 créditos al día por IP).
- Con OPENSKY_CLIENT_ID y OPENSKY_CLIENT_SECRET (cliente OAuth2 de una cuenta de OpenSky)
  pide un token y tiene 4 000 créditos al día. El token dura 30 min y se guarda mientras la
  función siga caliente.
- La respuesta se guarda en la CDN de Vercel CACHE s: todos los visitantes de una región
  comparten un pedido a OpenSky cada CACHE s como mucho. La CDN solo guarda respuestas 200
  (no 429 ni 502), así que un fallo vuelve como 200 con la lista vacía y `error`, guardado
  en la CDN FALLO s, para que los visitantes no lo repitan.
- Si OpenSky se queda sin créditos (429), la función no le vuelve a preguntar hasta que pase
  el tiempo que pide (mientras siga caliente) y mientras tanto usa adsb.lol.
- Mientras la función siga caliente, guarda la última respuesta buena el mismo tiempo que la
  CDN: varias regiones de la CDN que piden a la vez gastan un solo pedido.
- OpenSky ve pocos aviones sobre Lima (tiene pocos receptores aquí; en noviembre de 2026 solía
  devolver la lista vacía mientras adsb.lol veía 5). Si viene vacía o falla, se pregunta a
  adsb.lol (sin clave, 500 pedidos al día por IP), con CACHE_ADSB s de CDN para no pasarse.
  AVIONES_RESPALDO=no lo apaga.

Con `?ruta=VUELO` devuelve de dónde viene y a dónde va ese vuelo, de adsbdb.com (sin clave), con
CACHE_RUTA s de CDN (CACHE_SIN_RUTA si no se conoce). Está apagado salvo con RUTAS=adsbdb: la licencia
de adsbdb no deja publicar sus rutas sin permiso de su autor (ver docs/visor.md#aviones).

Solo usa la biblioteca estándar. `servidor.py` usa estas mismas funciones en local.
"""
import json
import os
import re
import time
import urllib.error
import urllib.parse
import urllib.request
from http.server import BaseHTTPRequestHandler

# recuadro de la consulta: Lima entera con el aeropuerto Jorge Chávez (-12.022, -77.114) y
# unos 40 km alrededor para ver llegar a los que bajan. 1.2 x 0.9 grados = 1 crédito.
BOX = {"lamin": -12.6, "lamax": -11.4, "lomin": -77.5, "lomax": -76.6}
API = "https://opensky-network.org/api/states/all"
TOKEN_URL = "https://auth.opensky-network.org/auth/realms/opensky-network/protocol/openid-connect/token"
CACHE = 30        # s en la CDN
ADSB = "https://api.adsb.lol/v2/point/-12.02/-77.11/60"   # 60 millas náuticas alrededor del aeropuerto
CACHE_ADSB = 180  # s en la CDN con adsb.lol: 480 pedidos al día por región, bajo su tope de 500
ESPERA = 5        # s de espera a OpenSky (desde IPs de nube puede no contestar)
ESPERA_ADSB = 8   # s de espera a adsb.lol
FALLO = 60        # s en la CDN de una respuesta sin datos por fallo
AGENTE = "tiny-lima/1 (+https://tinylima.com)"
RUTA_API = "https://api.adsbdb.com/v0/callsign/"
CACHE_RUTA = 12 * 3600      # s en la CDN de una ruta conocida: las rutas cambian poco
CACHE_SIN_RUTA = 6 * 3600   # s de un vuelo que adsbdb no conoce (o con las rutas apagadas)
FALLO_RUTA = 300            # s de un fallo de adsbdb
VUELO = re.compile(r"^[A-Z0-9]{3,8}$")

_token = {"valor": None, "vence": 0.0}
_pausa = {"opensky": 0.0}            # hora hasta la que no se pregunta a OpenSky (tras un 429)
_ultimo = {"hasta": 0.0, "resp": None}  # última respuesta buena, mientras la función siga caliente
_rutas = {}                          # vuelo -> (hasta, cuerpo), mientras la función siga caliente


def _pedir_token():
    cid, sec = os.environ.get("OPENSKY_CLIENT_ID"), os.environ.get("OPENSKY_CLIENT_SECRET")
    if not cid or not sec:
        return None
    if _token["valor"] and time.time() < _token["vence"] - 60:
        return _token["valor"]
    cuerpo = urllib.parse.urlencode({"grant_type": "client_credentials",
                                     "client_id": cid, "client_secret": sec}).encode()
    req = urllib.request.Request(TOKEN_URL, data=cuerpo, headers={
        "Content-Type": "application/x-www-form-urlencoded", "User-Agent": AGENTE})
    with urllib.request.urlopen(req, timeout=ESPERA) as r:
        d = json.load(r)
    _token["valor"] = d["access_token"]
    _token["vence"] = time.time() + float(d.get("expires_in", 1800))
    return _token["valor"]


def normalizar(d):
    """Respuesta de OpenSky {time, states:[[...], ...]} -> {t, fuente, aviones:[{...}]}.

    Cada avión: id (icao24), vuelo (indicativo), lat, lon, alt (m, geométrica o barométrica),
    vel (m/s sobre el suelo), rumbo (grados desde el norte, horario), vs (m/s, + sube),
    suelo (en tierra), tp (hora unix de la posición). Los que no traen posición se omiten.
    """
    aviones = []
    for s in d.get("states") or []:
        if s[5] is None or s[6] is None:
            continue
        alt = s[13] if s[13] is not None else s[7]
        aviones.append({
            "id": s[0], "vuelo": (s[1] or "").strip(),
            "lat": round(s[6], 5), "lon": round(s[5], 5),
            "alt": None if alt is None else round(alt),
            "vel": None if s[9] is None else round(s[9], 1),
            "rumbo": None if s[10] is None else round(s[10], 1),
            "vs": None if s[11] is None else round(s[11], 1),
            "suelo": bool(s[8]),
            "tp": s[3] if s[3] is not None else s[4],
        })
    return {"t": d.get("time") or int(time.time()), "fuente": "opensky", "aviones": aviones}


def normalizar_adsblol(d):
    """Respuesta de adsb.lol {now (ms), ac:[{hex, flight, lat, lon, alt_geom (ft), gs (nudos),
    track, geom_rate (ft/min), seen_pos (s)...}]} -> la misma forma que `normalizar`."""
    ahora = d.get("now", time.time() * 1000) / 1000
    aviones = []
    for a in d.get("ac") or []:
        if a.get("lat") is None or a.get("lon") is None:
            continue
        suelo = a.get("alt_baro") == "ground"
        alt = a.get("alt_geom")
        if alt is None and not suelo:
            alt = a.get("alt_baro")
        rate = a.get("geom_rate") if a.get("geom_rate") is not None else a.get("baro_rate")
        aviones.append({
            "id": a.get("hex"), "vuelo": (a.get("flight") or "").strip(),
            "lat": round(a["lat"], 5), "lon": round(a["lon"], 5),
            "alt": 0 if suelo else (None if alt is None else round(alt * 0.3048)),
            "vel": None if a.get("gs") is None else round(a["gs"] * 0.514444, 1),
            "rumbo": None if a.get("track") is None else round(a["track"], 1),
            "vs": None if rate is None else round(rate * 0.00508, 1),
            "suelo": suelo,
            "tp": round(ahora - (a.get("seen_pos") or 0)),
        })
    return {"t": int(ahora), "fuente": "adsb.lol", "aviones": aviones}


def _opensky():
    if time.time() < _pausa["opensky"]:
        espera = int(_pausa["opensky"] - time.time()) + 1
        return 429, {"error": "sin créditos", "reintentar": espera}, espera
    url = API + "?" + urllib.parse.urlencode(BOX)
    cab = {"User-Agent": AGENTE}
    try:
        tok = _pedir_token()
        if tok:
            cab["Authorization"] = "Bearer " + tok
    except Exception:
        pass  # sin token se consulta como anónimo
    try:
        with urllib.request.urlopen(urllib.request.Request(url, headers=cab), timeout=ESPERA) as r:
            return 200, normalizar(json.load(r)), CACHE
    except urllib.error.HTTPError as e:
        if e.code == 401:
            _token["valor"] = None  # token vencido: el próximo pedido pide otro
        if e.code == 429:
            espera = int(e.headers.get("X-Rate-Limit-Retry-After-Seconds") or 600)
            _pausa["opensky"] = time.time() + espera
            return 429, {"error": "sin créditos", "reintentar": espera}, min(max(espera, CACHE), 3600)
        return 502, {"error": f"opensky {e.code}"}, 15
    except Exception as e:
        return 502, {"error": type(e).__name__}, 15


def _adsblol():
    try:
        req = urllib.request.Request(ADSB, headers={"User-Agent": AGENTE})
        with urllib.request.urlopen(req, timeout=ESPERA_ADSB) as r:
            return 200, normalizar_adsblol(json.load(r)), CACHE_ADSB
    except urllib.error.HTTPError as e:
        return 502, {"error": f"adsb.lol {e.code}"}, 15
    except Exception as e:
        return 502, {"error": type(e).__name__}, 15


def _consultar():
    r = _opensky()
    if (r[0] != 200 or not r[1]["aviones"]) and os.environ.get("AVIONES_RESPALDO") != "no":
        r2 = _adsblol()
        if r2[0] == 200:
            return r2
    return r


def consultar():
    """(estado HTTP, dict, segundos de CDN). Nunca lanza y siempre da 200: un fallo vuelve con
    la lista vacía y `error`, porque la CDN de Vercel no guarda 429 ni 502."""
    if time.time() < _ultimo["hasta"]:
        estado, cuerpo, cache = _ultimo["resp"]
        return estado, cuerpo, max(1, int(_ultimo["hasta"] - time.time()))
    estado, cuerpo, cache = _consultar()
    if estado != 200:
        cuerpo = {"t": int(time.time()), "fuente": None, "aviones": [], "error": cuerpo.get("error")}
        cache = FALLO  # la pausa a OpenSky ya la lleva _pausa
    _ultimo["resp"] = (200, cuerpo, cache)
    _ultimo["hasta"] = time.time() + cache
    return 200, cuerpo, cache


def _lugar(a):
    return {"iata": a.get("iata_code"), "icao": a.get("icao_code"), "ciudad": a.get("municipality"),
            "nombre": a.get("name"), "pais": a.get("country_name")}


def ruta(vuelo):
    """(200, {vuelo, ruta: {origen, destino} | None, fuente}, segundos de CDN) de un indicativo. Nunca lanza.
    `ruta` es None si el vuelo no es válido, adsbdb no lo conoce, falla o las rutas están apagadas."""
    vuelo = (vuelo or "").strip().upper()
    if not VUELO.match(vuelo):
        return 200, {"vuelo": None, "ruta": None, "error": "vuelo"}, CACHE_SIN_RUTA
    if os.environ.get("RUTAS") != "adsbdb":
        return 200, {"vuelo": vuelo, "ruta": None, "error": "apagado"}, CACHE_SIN_RUTA
    hay = _rutas.get(vuelo)
    if hay and time.time() < hay[0]:
        return 200, hay[1], max(1, int(hay[0] - time.time()))
    cuerpo, cache = {"vuelo": vuelo, "ruta": None, "fuente": "adsbdb"}, CACHE_SIN_RUTA
    try:
        req = urllib.request.Request(RUTA_API + vuelo, headers={"User-Agent": AGENTE})
        with urllib.request.urlopen(req, timeout=ESPERA_ADSB) as r:
            fr = (json.load(r).get("response") or {})
        fr = fr.get("flightroute") if isinstance(fr, dict) else None
        if fr and fr.get("origin") and fr.get("destination"):
            cuerpo["ruta"] = {"origen": _lugar(fr["origin"]), "destino": _lugar(fr["destination"])}
            cache = CACHE_RUTA
    except urllib.error.HTTPError as e:
        if e.code != 404:  # 404 es «unknown callsign»
            cuerpo["error"], cache = f"adsbdb {e.code}", FALLO_RUTA
    except Exception as e:
        cuerpo["error"], cache = type(e).__name__, FALLO_RUTA
    if len(_rutas) > 500:
        _rutas.clear()
    _rutas[vuelo] = (time.time() + cache, cuerpo)
    return 200, cuerpo, cache


def responder(path):
    """(estado, dict, segundos de CDN) de un pedido a /api/aviones, con o sin ?ruta=."""
    q = urllib.parse.parse_qs(urllib.parse.urlsplit(path).query)
    if "ruta" in q:
        return ruta(q["ruta"][0])
    return consultar()


def cabeceras(cache):
    return {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": f"public, max-age=0, s-maxage={cache}, stale-while-revalidate={cache}",
    }


class handler(BaseHTTPRequestHandler):
    def do_GET(self):
        estado, cuerpo, cache = responder(self.path)
        datos = json.dumps(cuerpo, ensure_ascii=False, separators=(",", ":")).encode()
        self.send_response(estado)
        for k, v in cabeceras(cache).items():
            self.send_header(k, v)
        self.end_headers()
        self.wfile.write(datos)

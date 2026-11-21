"""Servidor local del visor: lo mismo que `python -m http.server`, más `/api/aviones`.

    python servidor.py 8642                 sirve la carpeta en http://127.0.0.1:8642/
    python servidor.py 8642 --muestra pruebas/aviones_muestra.json
                                            /api/aviones devuelve esa muestra con la hora de
                                            ahora, sin gastar créditos de OpenSky

`/api/aviones` usa el código de la función de Vercel (`api/aviones.py`) y guarda la
respuesta CACHE s, como la CDN, para no gastar más créditos que el sitio publicado.
"""
import argparse
import functools
import http.server
import importlib.util
import json
import threading
import time
from pathlib import Path

RAIZ = Path(__file__).resolve().parent
_spec = importlib.util.spec_from_file_location("api_aviones", RAIZ / "api" / "aviones.py")
aviones = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(aviones)

_guardado = {"hasta": 0.0, "resp": None}
_cerrojo = threading.Lock()


def de_muestra(ruta):
    d = json.loads(Path(ruta).read_text(encoding="utf-8"))
    ahora = int(time.time())
    corre = ahora - d["t"]
    for a in d["aviones"]:
        a["tp"] = (a["tp"] or d["t"]) + corre
    d["t"] = ahora
    return 200, d, aviones.CACHE


class Visor(http.server.SimpleHTTPRequestHandler):
    muestra = None

    def do_GET(self):
        if self.path.split("?")[0].rstrip("/") != "/api/aviones":
            return super().do_GET()
        with _cerrojo:
            if self.muestra:
                estado, cuerpo, cache = de_muestra(self.muestra)
            elif time.time() < _guardado["hasta"]:
                estado, cuerpo, cache = _guardado["resp"]
            else:
                estado, cuerpo, cache = aviones.consultar()
                _guardado["resp"] = (estado, cuerpo, cache)
                _guardado["hasta"] = time.time() + cache
        datos = json.dumps(cuerpo, ensure_ascii=False).encode()
        self.send_response(estado)
        for k, v in aviones.cabeceras(cache).items():
            self.send_header(k, v)
        self.send_header("Content-Length", str(len(datos)))
        self.end_headers()
        self.wfile.write(datos)


def main():
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("puerto", nargs="?", type=int, default=8642)
    ap.add_argument("--bind", default="127.0.0.1")
    ap.add_argument("--muestra", help="JSON con la forma de /api/aviones para no consultar OpenSky")
    a = ap.parse_args()
    Visor.muestra = a.muestra and str((RAIZ / a.muestra) if not Path(a.muestra).is_absolute() else a.muestra)
    srv = http.server.ThreadingHTTPServer((a.bind, a.puerto), functools.partial(Visor, directory=str(RAIZ)))
    print(f"http://{a.bind}:{a.puerto}/" + (f"  (aviones de {a.muestra})" if a.muestra else ""), flush=True)
    srv.serve_forever()


if __name__ == "__main__":
    main()

"""Corre las pruebas del visor (pruebas/index.html) en Chrome o Edge sin ventana y dice cuales pasan.

    python pruebas/correr.py                 # todas
    python pruebas/correr.py --solo giro     # solo esas (claves separadas por coma)
    python pruebas/correr.py --chrome RUTA   # otro navegador (Chromium, Edge...)

Solo usa la biblioteca de Python: levanta un servidor local en un puerto libre sobre la raiz del repo, abre la
pagina con --headless --dump-dom en un perfil nuevo (sin cache: si no, Chrome puede usar modulos viejos) y lee
el resultado que la pagina deja en <pre id="resultado">. Sale con 0 si todo pasa, 1 si algo falla y 2 si algo no
se pudo correr. Necesita los cuadros en tiles/ (python render.py --all). Ver docs/visor.md, «Pruebas automaticas».
"""
import argparse
import functools
import html
import http.server
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import threading
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
CANDIDATOS = [
    r"C:\Program Files\Google\Chrome\Application\chrome.exe",
    r"C:\Program Files (x86)\Google\Chrome\Application\chrome.exe",
    os.path.expandvars(r"%LOCALAPPDATA%\Google\Chrome\Application\chrome.exe"),
    r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
    r"C:\Program Files\Microsoft\Edge\Application\msedge.exe",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
]


def navegador(pedido):
    if pedido:
        return pedido
    for c in CANDIDATOS:
        if os.path.isfile(c):
            return c
    for n in ("google-chrome", "chromium", "chromium-browser", "chrome", "msedge"):
        if shutil.which(n):
            return shutil.which(n)
    sys.exit("No encontre Chrome ni Edge: pasale la ruta con --chrome")


class Callado(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    ap = argparse.ArgumentParser(description="Pruebas del visor en Chrome sin ventana")
    ap.add_argument("--solo", help="claves de las pruebas a correr, separadas por coma (carga, giro, ...)")
    ap.add_argument("--chrome", help="ruta del navegador")
    a = ap.parse_args()
    # la lista de distritos del minimapa va en el repo: que siga igual a zonas.py
    sys.path.insert(0, str(RAIZ))
    import zones as zonas
    with open(zonas.DISTRITOS_JSON, encoding="utf-8") as f:
        if json.load(f) != zonas.distritos():
            print("viewer/distritos.json no coincide con zones.py: corre python zones.py (y va en el commit)")
            return 1
    if not (RAIZ / "tiles" / "scene.json").exists():
        print("Falta tiles/scene.json: el visor lee los cuadros locales (python render.py --all)")
        return 2
    srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Callado, directory=str(RAIZ)))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    url = f"http://127.0.0.1:{srv.server_address[1]}/tests/" + (f"?solo={a.solo}" if a.solo else "")
    with tempfile.TemporaryDirectory(prefix="tiny-lima-pruebas-") as perfil:
        try:
            out = subprocess.run(
                [navegador(a.chrome), "--headless=new", "--disable-gpu", "--no-first-run", "--no-default-browser-check",
                 f"--user-data-dir={perfil}", "--window-size=1200,1400",
                 # tiempo virtual de sobra: la pagina termina sola (unos 15 s de verdad) y entonces se vuelca
                 "--virtual-time-budget=300000", "--dump-dom", url],
                capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=420).stdout
        except subprocess.TimeoutExpired:
            out = ""
    srv.shutdown()
    m = re.search(r'<pre id="resultado"[^>]*>(.*?)</pre>', out, re.S)
    if not m or not m.group(1).strip():
        est = re.search(r'<p id="estado">([^<]*)', out)
        print("Las pruebas no terminaron:", est.group(1) if est else "la pagina no respondio")
        return 2
    r = json.loads(html.unescape(m.group(1)))
    marca = {"pasa": "PASA ", "falla": "FALLA", "no se pudo correr": "NO CORRIO"}
    for p in r["pruebas"]:
        print(f"{marca.get(p['resultado'], p['resultado']):9} {p['clave']:11} {p['detalle']}")
    print(f"\n{r['pasan']} pasan, {r['fallan']} fallan, {r['noCorren']} no se pudieron correr")
    return 1 if r["fallan"] else 2 if r["noCorren"] else 0


if __name__ == "__main__":
    sys.exit(main())

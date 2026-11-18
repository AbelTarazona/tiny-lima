"""Sube tiles/ a un bucket de Cloudflare R2 y apunta el visor a esa copia.

Uso:  python publish.py            sube tiles/ a <bucket>/<build>/ y escribe publish.json
      python publish.py --dry-run  solo dice que subiria
      python publish.py --prune    ademas borra del bucket los builds viejos (deja el actual y el anterior)
      python publish.py --force    permite pisar archivos de un build que ya estaba en el bucket
      python publish.py --check    solo revisa tiles/ en local (no necesita .env ni red)

Antes de subir nada revisa tiles/: si falta un archivo, una imagen no se abre, mide mal o salio negra,
de un solo color o vacia en medio del mapa, se detiene sin tocar el bucket ni publish.json.
--dry-run tambien comprueba, solo leyendo, que la direccion publica responde con CORS y el build correcto.

Cada build va a su propia carpeta: el sitio cambia de version recien cuando se sube el publish.json
nuevo (commit + push). index.html lee de ahi la base. Si tiles/ se regenero sin --all el build es el
mismo, y el script se niega a pisar lo ya publicado salvo con --force. Antes de escribir publish.json
comprueba que la direccion publica responde como la necesita el visor.

Las credenciales van en .env (que no se versiona), nunca en el codigo:
    R2_ACCOUNT_ID=...
    R2_ACCESS_KEY_ID=...
    R2_SECRET_ACCESS_KEY=...
    R2_BUCKET=tiny-lima
    R2_PUBLIC_URL=https://pub-xxxx.r2.dev      (o un dominio propio conectado al bucket)

Necesita boto3 (pip install boto3). Ver docs/operacion.md.
"""
import hashlib
import json
import mimetypes
import os
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parent
TILES = ROOT / "tiles"
NEED = ("R2_ACCOUNT_ID", "R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY", "R2_BUCKET", "R2_PUBLIC_URL")
CACHE = "public, max-age=31536000, immutable"  # la carpeta de un build no cambia nunca
TYPES = {".webp": "image/webp", ".json": "application/json", ".png": "image/png"}


def env():
    cfg = {}
    f = ROOT / ".env"
    if f.exists():
        for line in f.read_text(encoding="utf-8").splitlines():
            line = line.strip()
            if line and not line.startswith("#") and "=" in line:
                k, v = line.split("=", 1)
                cfg[k.strip()] = v.strip().strip("\"'")
    cfg.update({k: os.environ[k] for k in NEED if os.environ.get(k)})
    missing = [k for k in NEED if not cfg.get(k)]
    if missing:
        sys.exit("Faltan en .env: " + ", ".join(missing))
    return cfg


def listing(s3, bucket, prefix):
    """{clave: (tamano, etag)} de lo que ya hay bajo ese prefijo."""
    out = {}
    for page in s3.get_paginator("list_objects_v2").paginate(Bucket=bucket, Prefix=prefix):
        for o in page.get("Contents", []):
            out[o["Key"]] = (o["Size"], o["ETag"].strip('"'))
    return out


def same(p, remote):
    """El archivo local es el mismo que el del bucket? El ETag de una subida simple es el MD5 del
    contenido; si fue por partes (trae un guion) solo se puede comparar el tamano."""
    if not remote or remote[0] != p.stat().st_size:
        return False
    return "-" in remote[1] or remote[1] == hashlib.md5(p.read_bytes()).hexdigest()


BG = (14, 13, 19)  # el fondo de render.py: las esquinas fuera del mapa son de este color


def look(job):
    """Abre una imagen entera y dice que tiene de raro. job = (ruta, ancho, alto, holgura, en_borde)."""
    import numpy as np
    from PIL import Image
    path, w, h, slack, edge = job
    try:
        with Image.open(path) as im:
            im.load()  # decodifica todo: un archivo cortado falla aqui y no en el navegador
            a = np.asarray(im.convert("RGB"))
    except Exception as e:
        return f"no se puede leer ({type(e).__name__}: {e})"
    if abs(a.shape[1] - w) > slack or abs(a.shape[0] - h) > slack:
        return f"mide {a.shape[1]}x{a.shape[0]}, se esperaba ~{w}x{h}"
    px = a.reshape(-1, 3).astype(np.int32)
    dark = float((px.sum(1) < 40).mean())  # el fondo suma 46: no cuenta como negro
    if dark > 0.10:
        return f"{dark:.0%} de pixeles negros"
    sub = px[:: max(1, len(px) // 50000)]
    vals, cnt = np.unique(sub[:, 0] << 16 | sub[:, 1] << 8 | sub[:, 2], return_counts=True)
    i = int(cnt.argmax())
    if cnt[i] / len(sub) > 0.99:  # un solo color
        c = (int(vals[i]) >> 16, int(vals[i]) >> 8 & 255, int(vals[i]) & 255)
        if max(abs(x - y) for x, y in zip(c, BG)) > 3:
            return f"es de un solo color {c}"
        if not edge:
            return "esta vacio (solo fondo) y no es de la orilla del mapa"
    return None


def check_local():
    """Revisa tiles/ antes de subir nada: que esten todos los archivos que pide el visor, que cada imagen
    se pueda abrir entera, que mida lo que dice el manifiesto y que no haya salido negra, de un color o
    vacia en medio del mapa. Devuelve la lista de problemas."""
    from concurrent.futures import ProcessPoolExecutor
    bad, jobs = [], []
    try:
        m = json.loads((TILES / "manifest.json").read_text(encoding="utf-8"))
        json.loads((TILES / "scene.json").read_text(encoding="utf-8"))
    except (OSError, ValueError) as e:
        return [f"manifest.json o scene.json no se pueden leer ({type(e).__name__}: {e})"]

    def grid(folder, tiles, tw, th, slack):
        last_r, last_c = max(t["row"] for t in tiles), max(t["col"] for t in tiles)
        for t in tiles:
            edge = t["row"] in (0, last_r) or t["col"] in (0, last_c)
            jobs.append((folder / t["file"], tw, th, slack, edge))

    for v in m["views"]:
        s, b = v.get("scale", 1), v.get("bleed", 0)
        grid(TILES / v["dir"], v["tiles"], round(v["tile_w"] / s), round(v["tile_h"] / s), 2 * b + 6)
    for mo in m["motion"]:
        jobs.append((TILES / "motion" / mo["file"], mo["width"], mo["height"], 2, True))
        if mo.get("hi"):
            grid(TILES / "motion", mo["hi"]["tiles"], mo["hi"]["tile_w"], mo["hi"]["tile_h"], 8)

    missing = [j for j in jobs if not j[0].is_file()]
    bad += [f"falta {j[0].relative_to(TILES).as_posix()}" for j in missing]
    jobs = [j for j in jobs if j not in missing]
    with ProcessPoolExecutor() as ex:
        for j, why in zip(jobs, ex.map(look, jobs, chunksize=16)):
            if why:
                bad.append(f"{j[0].relative_to(TILES).as_posix()}: {why}")
    print(f"revisadas {len(jobs)} imagenes de {len(m['views'])} vistas y {len(m['motion'])} cuadros de giro")
    return bad


def check_public(base, build):
    """Lee manifest.json por la direccion publica, como lo hara el visor. Devuelve la lista de problemas."""
    url = base + "manifest.json"
    try:
        with urlopen(Request(url, headers={"Origin": "https://example.com", "User-Agent": "tiny-lima-publish"}), timeout=30) as r:
            cors, cache = r.headers.get("Access-Control-Allow-Origin"), r.headers.get("Cache-Control") or ""
            got = str(json.load(r).get("build"))
    except Exception as e:
        return [f"{url} no responde bien ({type(e).__name__}: {e}). Revisa R2_PUBLIC_URL y el acceso publico del bucket."]
    bad = []
    if cors != "*":
        bad.append("falta CORS: el bucket no deja leer desde otro origen (panel de R2, Settings, CORS Policy: GET y HEAD desde cualquier origen)")
    if got != build:
        bad.append(f"el manifest.json publico dice build {got}, no {build}")
    if "immutable" not in cache:  # no rompe el visor, solo hace que se vuelva a bajar todo: se avisa y se sigue
        print(f"AVISO: la direccion publica responde con Cache-Control '{cache}', se esperaba '{CACHE}'")
    return bad


def main():
    dry, prune = "--dry-run" in sys.argv, "--prune" in sys.argv
    with open(TILES / "manifest.json", encoding="utf-8") as f:
        build = str(json.load(f)["build"])
    files = sorted(p for p in TILES.rglob("*") if p.is_file())
    total = sum(p.stat().st_size for p in files)
    print(f"build {build}: {len(files)} archivos, {total / 1048576:.1f} MB")

    # primero lo local: un cuadro roto no debe llegar al bucket ni al sitio
    bad = check_local()
    if bad:
        print(f"PROBLEMAS en tiles/ ({len(bad)}):\n  - " + "\n  - ".join(bad[:30])
              + (f"\n  ... y {len(bad) - 30} mas" if len(bad) > 30 else ""))
        sys.exit("No se subio nada. Revisa esos cuadros o vuelve a correr 'python render.py --all'.")
    print("cuadros: todos se abren, miden bien y tienen dibujo")
    if "--check" in sys.argv:
        return

    cfg = env()
    bucket = cfg["R2_BUCKET"]
    base = cfg["R2_PUBLIC_URL"].rstrip("/") + f"/{build}/"
    if not base.startswith("https://"):
        sys.exit("R2_PUBLIC_URL tiene que empezar con https://")

    import boto3
    s3 = boto3.client("s3", region_name="auto",
                      endpoint_url=f"https://{cfg['R2_ACCOUNT_ID']}.r2.cloudflarestorage.com",
                      aws_access_key_id=cfg["R2_ACCESS_KEY_ID"],
                      aws_secret_access_key=cfg["R2_SECRET_ACCESS_KEY"])

    have = listing(s3, bucket, build + "/")
    key = lambda p: f"{build}/{p.relative_to(TILES).as_posix()}"
    todo = [p for p in files if not same(p, have.get(key(p)))]
    print(f"ya estaban {len(files) - len(todo)}, faltan {len(todo)} ({sum(p.stat().st_size for p in todo) / 1048576:.1f} MB)")
    # La carpeta de un build se sirve como inmutable (el navegador la guarda un ano). Si un archivo que ya
    # estaba ahi cambio, es que se regenero sin --all (el build no cambia): subirlo dejaria a los visitantes
    # con una mezcla de lo viejo y lo nuevo.
    changed = [p for p in todo if key(p) in have]
    if changed:
        print(f"OJO: {len(changed)} archivos del build {build} ya estan en el bucket con otro contenido "
              f"(p. ej. {key(changed[0])}).\n     Corre 'python render.py --all' para sacar un build nuevo, "
              "o usa --force si de verdad quieres pisarlos.")
    if dry:
        if todo:
            print("la direccion publica se comprueba cuando el build este subido completo")
        else:
            bad = check_public(base, build)
            print("direccion publica: " + ("responde, con CORS y el build correcto" if not bad else "PROBLEMAS\n  - " + "\n  - ".join(bad)))
        try:
            now = json.loads((ROOT / "publish.json").read_text(encoding="utf-8"))
        except (OSError, ValueError):
            now = {}
        print("publish.json ya apunta a este build" if now.get("base") == base
              else f"publish.json apunta a {now.get('base', 'nada')}; al publicar pasaria a {base}")
        print("dry-run: no se subio nada ni se toco publish.json")
        return
    if changed and "--force" not in sys.argv:
        sys.exit("No se subio nada.")

    # el visor baja manifest.json y scene.json con fetch y lee el canvas: hace falta CORS de lectura
    try:
        s3.put_bucket_cors(Bucket=bucket, CORSConfiguration={"CORSRules": [
            {"AllowedMethods": ["GET", "HEAD"], "AllowedOrigins": ["*"], "AllowedHeaders": ["*"], "MaxAgeSeconds": 86400}]})
    except Exception as e:  # un token solo de objetos puede no tener permiso para esto
        print(f"AVISO: no se pudo fijar CORS en el bucket ({type(e).__name__}). "
              "Pon en el panel de R2 una regla que permita GET desde cualquier origen.")

    def put(p):
        ctype = TYPES.get(p.suffix) or mimetypes.guess_type(p.name)[0] or "application/octet-stream"
        s3.upload_file(str(p), bucket, key(p), ExtraArgs={"ContentType": ctype, "CacheControl": CACHE})

    done = 0
    with ThreadPoolExecutor(16) as ex:
        for _ in ex.map(put, todo):
            done += 1
            if done % 200 == 0 or done == len(todo):
                print(f"  {done}/{len(todo)}")

    have = listing(s3, bucket, build + "/")
    bad = [p for p in files if not same(p, have.get(key(p)))]
    if bad:
        sys.exit(f"Quedaron {len(bad)} archivos sin subir bien; publish.json no se toco. Vuelve a correr.")
    # antes de apuntar el sitio a este build, leerlo como lo leera el visor
    bad = check_public(base, build)
    if bad:
        sys.exit("La subida quedo completa, pero la direccion publica no sirve para el visor; publish.json no se toco:\n  - "
                 + "\n  - ".join(bad))

    with open(ROOT / "publish.json", "w", encoding="utf-8", newline="\n") as f:
        json.dump({"build": int(build), "base": base}, f)
        f.write("\n")
    print(f"listo: {base}\npublish.json actualizado; el sitio cambia cuando lo subas (commit + push)")

    if prune:
        builds = sorted({k.split("/", 1)[0] for k in listing(s3, bucket, "")})
        keep = set(builds[-2:]) | {build}
        for b in builds:
            if b in keep:
                continue
            keys = list(listing(s3, bucket, b + "/"))
            for i in range(0, len(keys), 1000):
                s3.delete_objects(Bucket=bucket, Delete={"Objects": [{"Key": k} for k in keys[i:i + 1000]]})
            print(f"borrado el build {b} ({len(keys)} archivos)")


if __name__ == "__main__":
    main()

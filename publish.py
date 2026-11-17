"""Sube tiles/ a un bucket de Cloudflare R2 y apunta el visor a esa copia.

Uso:  python publish.py            sube tiles/ a <bucket>/<build>/ y escribe publish.json
      python publish.py --dry-run  solo dice que subiria
      python publish.py --prune    ademas borra del bucket los builds viejos (deja el actual y el anterior)

Cada build va a su propia carpeta, asi que lo publicado nunca se pisa: el sitio cambia de version
recien cuando se sube el publish.json nuevo (commit + push). index.html lee de ahi la base.

Las credenciales van en .env (que no se versiona), nunca en el codigo:
    R2_ACCOUNT_ID=...
    R2_ACCESS_KEY_ID=...
    R2_SECRET_ACCESS_KEY=...
    R2_BUCKET=tiny-lima
    R2_PUBLIC_URL=https://pub-xxxx.r2.dev      (o un dominio propio conectado al bucket)

Necesita boto3 (pip install boto3). Ver docs/operacion.md.
"""
import json
import mimetypes
import os
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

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
    """{clave: tamano} de lo que ya hay bajo ese prefijo."""
    out = {}
    for page in s3.get_paginator("list_objects_v2").paginate(Bucket=bucket, Prefix=prefix):
        for o in page.get("Contents", []):
            out[o["Key"]] = o["Size"]
    return out


def main():
    dry, prune = "--dry-run" in sys.argv, "--prune" in sys.argv
    with open(TILES / "manifest.json", encoding="utf-8") as f:
        build = str(json.load(f)["build"])
    files = sorted(p for p in TILES.rglob("*") if p.is_file())
    total = sum(p.stat().st_size for p in files)
    print(f"build {build}: {len(files)} archivos, {total / 1048576:.1f} MB")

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
    todo = [p for p in files if have.get(key(p)) != p.stat().st_size]
    print(f"ya estaban {len(files) - len(todo)}, faltan {len(todo)} ({sum(p.stat().st_size for p in todo) / 1048576:.1f} MB)")
    if dry:
        print("dry-run: no se subio nada ni se toco publish.json")
        return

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
    bad = [p for p in files if have.get(key(p)) != p.stat().st_size]
    if bad:
        sys.exit(f"Quedaron {len(bad)} archivos sin subir bien; publish.json no se toco. Vuelve a correr.")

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

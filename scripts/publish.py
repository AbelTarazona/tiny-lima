"""Sube tiles/ a un bucket de Cloudflare R2 y apunta el visor a esa copia.

Uso:  python publish.py            sube las imagenes que falten y el build, y escribe publish.json
      python publish.py --dry-run  solo dice que subiria (con --prune, tambien que borraria)
      python publish.py --prune    ademas borra del bucket lo que ya no usa ningun build que se conserva
      python publish.py --force    permite pisar el manifest.json o scene.json de un build ya publicado
      python publish.py --check    solo revisa tiles/ en local (no necesita .env ni red)
      python publish.py --deploy   todo de una vez: sube, escribe publish.json, hace commit y push de
                                   publish.json (eso cambia el sitio) y borra lo viejo como --prune.
                                   --nota "texto" se agrega al mensaje del commit. Con --dry-run solo
                                   dice que haria.

Antes de subir nada revisa tiles/: si falta un archivo, una imagen no se abre, mide mal o salio negra,
de un solo color o vacia en medio del mapa, se detiene sin tocar el bucket ni publish.json.
--dry-run tambien comprueba, solo leyendo, que la direccion publica responde con CORS y el build correcto.

Publicacion por contenido. Cada imagen va una sola vez al bucket, como c/<sha256>.webp, compartida por
todos los builds, y se sube solo si no estaba. Por build se suben dos archivos: <build>/scene.json y
<build>/manifest.json. El manifiesto es el de tiles/ con un campo "blob" en cada imagen que dice que
archivo de c/ usar. "file" queda como esta, porque el visor lo usa de clave y en tiles/ sigue sirviendo.
Asi un build que solo cambio una zona sube solo los cuadros de esa zona. El manifiesto se sube al final,
cuando ya esta todo lo que nombra.

El sitio cambia de version recien cuando se sube el publish.json nuevo (commit + push); index.html lee de
ahi la base. El index.html que sabe leer "blob" tiene que estar publicado antes que el primer publish.json
que apunte a un build asi (ver docs/operacion.md). Si tiles/ se regenero sin --all el build es el mismo,
y el script se niega a pisar el manifiesto ya publicado salvo con --force. Antes de escribir publish.json
comprueba que la direccion publica responde como la necesita el visor.

--deploy revisa git antes de subir nada: hay que estar en main y al dia con origin/main, sin commits
sin subir (el push no debe llevarse otro trabajo). El commit lleva solo publish.json. El borrado va
despues del push, asi el build que estaba en el sitio queda entre los dos ultimos y se conserva.

--prune conserva los dos ultimos builds, el actual y el que publica origin/main (hace git fetch antes),
mas las imagenes de c/ que nombran sus manifiestos, y borra lo demas. Si no puede leer alguno de esos
manifiestos o el publish.json de origin/main, no borra nada.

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
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parent.parent
TILES = ROOT / "tiles"
NEED = ("R2_ACCOUNT_ID", "R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY", "R2_BUCKET", "R2_PUBLIC_URL")
CACHE = "public, max-age=31536000, immutable"  # ni c/<sha> ni la carpeta de un build cambian nunca
TYPES = {".webp": "image/webp", ".json": "application/json", ".png": "image/png", ".bin": "application/octet-stream"}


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


def same_bytes(data, remote):
    return bool(remote) and remote[0] == len(data) and remote[1] == hashlib.md5(data).hexdigest()


BG = (14, 13, 19)  # el fondo de render.py: las esquinas fuera del mapa son de este color
SEA = (44, 96, 128)  # SEA_DEEP de motor.py: mar adentro, lejos de la costa, el mar es de este solo color
LISO = "liso"  # lo que devuelve look() para un cuadro que es solo fondo


def look(job):
    """Abre una imagen entera y dice que tiene de raro. job = (ruta, ancho, alto, holgura). Si es solo fondo
    devuelve LISO: si eso esta bien lo decide check_local() mirando a sus vecinos. Solo mar profundo vale."""
    import numpy as np
    from PIL import Image
    path, w, h, slack = job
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
        if max(abs(x - y) for x, y in zip(c, SEA)) <= 3:
            return None  # mar abierto: alrededor el mar tiene un degradado leve, asi que no se pide orilla
        if max(abs(x - y) for x, y in zip(c, BG)) <= 3:
            return LISO
        return f"es de un solo color {c}"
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

    # Un cuadro liso (solo fondo) vale si llega a la orilla de su grilla pasando solo por cuadros lisos: las
    # esquinas fuera del mapa, que con un mapa alargado pueden entrar a la grilla. Uno liso encerrado por cuadros con
    # dibujo es un hueco en medio del mapa. Los cuadros de giro chicos (una imagen sola) son todos orilla.
    grids = []  # (carpeta, {(fila, col): job})

    def grid(folder, tiles, tw, th, slack):
        g = {}
        for t in tiles:
            j = (folder / t["file"], tw, th, slack)
            jobs.append(j); g[t["row"], t["col"]] = j
        grids.append(g)

    for v in m["views"]:
        s, b = v.get("scale", 1), v.get("bleed", 0)
        grid(TILES / v["dir"], v["tiles"], round(v["tile_w"] / s), round(v["tile_h"] / s), 2 * b + 6)
    for mo in m.get("motion", []):
        jobs.append((TILES / "motion" / mo["file"], mo["width"], mo["height"], 2))
        if mo.get("hi"):
            grid(TILES / "motion", mo["hi"]["tiles"], mo["hi"]["tile_w"], mo["hi"]["tile_h"], 8)

    missing = [j for j in jobs if not j[0].is_file()]
    bad += [f"falta {j[0].relative_to(TILES).as_posix()}" for j in missing]
    for z in [m] + m.get("zones", []):
        if z.get("mesh"):
            mp = TILES / z.get("dir", "") / z["mesh"]["file"]
            if not mp.is_file() or mp.stat().st_size < 16 or mp.read_bytes()[:4] != b"TL3M":
                bad.append(f"malla invalida o faltante: {mp.relative_to(TILES).as_posix()}")
    bad += check_fondo(m)
    jobs = [j for j in jobs if j not in missing]
    res = {}
    with ProcessPoolExecutor() as ex:
        for j, why in zip(jobs, ex.map(look, jobs, chunksize=16)):
            res[j] = why
    for g in grids:  # los lisos que llegan a la orilla, a lo ancho desde los de la orilla
        last_r, last_c = max(r for r, _ in g), max(c for _, c in g)
        liso = {k for k, j in g.items() if res.get(j) == LISO}
        vistos = [k for k in liso if k[0] in (0, last_r) or k[1] in (0, last_c)]
        ok = set(vistos)
        while vistos:
            r, c = vistos.pop()
            for k in ((r - 1, c), (r + 1, c), (r, c - 1), (r, c + 1)):
                if k in liso and k not in ok:
                    ok.add(k); vistos.append(k)
        for k in liso - ok:
            res[g[k]] = "es solo fondo y esta encerrado por cuadros con dibujo (un hueco en el mapa)"
    for j in jobs:
        if res[j] and res[j] != LISO:
            bad.append(f"{j[0].relative_to(TILES).as_posix()}: {res[j]}")
    print(f"revisadas {len(jobs)} imagenes de {len(m['views'])} vistas"
          + (f" y {len(m['motion'])} cuadros de giro" if m.get("motion") else ""))
    return bad


def maqueta_files(m, tiles=None):
    """Los archivos de la maqueta de fondo (maqueta.py) que nombra el manifiesto: {ruta dentro de maqueta/: ruta
    local}, con maqueta.json. Vacio si el manifiesto no la trae. Cada vista lista por fila de que columna a cual
    hay cuadros (spans), y el visor arma el nombre {fila}_{col}.webp."""
    tiles = tiles or TILES
    if not m.get("maqueta"):
        return {}
    d = tiles / "maqueta"
    idx = json.loads((d / "maqueta.json").read_text(encoding="utf-8"))
    out = {"maqueta.json": d / "maqueta.json"}
    for v in idx["views"]:
        for r, sp in enumerate(v["spans"]):
            for c in range(sp[0], sp[1] + 1) if sp else ():
                out[f"{v['dir']}/{r}_{c}.webp"] = d / v["dir"] / f"{r}_{c}.webp"
    return out


def check_fondo(m):
    """La maqueta de fondo y los contornos: que esten los archivos y que sean del build que dice el manifiesto.
    Sus imagenes no se abren una por una (son miles y la mayoria son mar o cerro de un color)."""
    bad = []
    if m.get("contornos") and not (TILES / m["contornos"]["file"]).is_file():
        bad.append(f"falta {m['contornos']['file']} (corre 'python contornos.py')")
    if m.get("maqueta"):
        try:
            idx = json.loads((TILES / "maqueta" / "maqueta.json").read_text(encoding="utf-8"))
            files = maqueta_files(m)
        except (OSError, ValueError, KeyError) as e:
            return bad + [f"maqueta/maqueta.json no se puede leer ({type(e).__name__}: {e})"]
        if idx["build"] != m["maqueta"]["build"]:
            bad.append(f"maqueta/maqueta.json es del build {idx['build']} y el manifiesto dice {m['maqueta']['build']}")
        lost = [k for k, p in files.items() if not p.is_file()]
        bad += [f"falta maqueta/{k}" for k in lost[:20]] + ([f"... y {len(lost) - 20} mas de la maqueta"] if len(lost) > 20 else [])
        if m.get("contornos") is None:
            bad.append("la maqueta esta pero no los contornos: el visor no la mostraria (corre 'python contornos.py')")
    return bad


def root_of(base):
    """https://pub-x.r2.dev/<build>/ -> https://pub-x.r2.dev/ (de ahi cuelga c/)."""
    return base.rstrip("/").rsplit("/", 1)[0] + "/"


def check_public(base, build, blob=None):
    """Lee manifest.json por la direccion publica, como lo hara el visor, y una imagen de c/ (que el visor
    pide desde la raiz del bucket). Devuelve la lista de problemas."""
    url = base + "manifest.json"
    hdr = {"Origin": "https://example.com", "User-Agent": "tiny-lima-publish"}
    try:
        with urlopen(Request(url, headers=hdr), timeout=30) as r:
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
    if blob:
        url = root_of(base) + blob
        try:
            with urlopen(Request(url, headers=hdr), timeout=30) as r:
                if r.headers.get("Access-Control-Allow-Origin") != "*":
                    bad.append(f"{url} responde sin CORS")
                r.read(64)
        except Exception as e:
            bad.append(f"{url} no responde bien ({type(e).__name__}: {e})")
    return bad


def by_content(m, tiles=None):
    """El manifiesto de tiles/ con "blob": "c/<sha256><ext>" en cada imagen: cuadros de las vistas, cuadros
    de giro y sus partes nitidas. Devuelve (manifiesto nuevo, {clave en c/: ruta local})."""
    tiles = tiles or TILES
    m = json.loads(json.dumps(m))
    blobs, memo = {}, {}

    def tag(folder, t):
        p = folder / t["file"]
        if p not in memo:
            memo[p] = f"c/{hashlib.sha256(p.read_bytes()).hexdigest()}{p.suffix}"
        t["blob"] = memo[p]
        blobs[memo[p]] = p

    for v in m["views"]:
        for t in v["tiles"]:
            tag(tiles / v["dir"], t)
    for mo in m.get("motion", []):
        tag(tiles / "motion", mo)
        for t in (mo.get("hi") or {}).get("tiles", []):
            tag(tiles / "motion", t)
    if m.get("mesh"):
        tag(tiles, m["mesh"])
    # las otras zonas (ver zonas.py): sus imagenes van al mismo c/ y el visor las pide por blob
    for z in m.get("zones", []):
        zd = tiles / z["dir"]
        for v in z["views"]:
            for t in v["tiles"]:
                tag(zd / v["dir"], t)
        for mo in z.get("motion", []):
            tag(zd / "motion", mo)
            for t in (mo.get("hi") or {}).get("tiles", []):
                tag(zd / "motion", t)
        if z.get("mesh"):
            tag(zd, z["mesh"])
        # su scene.json tambien va por contenido (c/<sha256>.json): el visor la junta con la de Miraflores
        if (zd / "scene.json").exists():
            z["scene"] = {"file": "scene.json"}
            tag(zd, z["scene"])
    # la maqueta de fondo: los contornos por contenido, como un scene.json; la maqueta entera en m/<su build>/
    # (son miles de cuadros que el visor nombra por fila y columna, y solo cambian al rehacerla)
    if m.get("contornos"):
        tag(tiles, m["contornos"])
    if m.get("maqueta"):
        mb = m["maqueta"]["build"]
        m["maqueta"]["root"] = f"m/{mb}/"
        for k, p in maqueta_files(m, tiles).items():
            blobs[f"m/{mb}/{k}"] = p
    return m, blobs


def refs(m):
    """Las claves de c/ que nombra un manifiesto. Uno de antes de la publicacion por contenido no nombra ninguna."""
    items = []
    for z in [m] + m.get("zones", []):
        items += [t for v in z.get("views", []) for t in v.get("tiles", [])]
        for mo in z.get("motion", []):
            items += [mo] + list((mo.get("hi") or {}).get("tiles", []))
        if z.get("scene"):
            items.append(z["scene"])
        if z.get("mesh"):
            items.append(z["mesh"])
    if m.get("contornos"):
        items.append(m["contornos"])
    return {t["blob"] for t in items if str(t.get("blob", "")).startswith("c/")}


def maqueta_of(k):
    """El build de la maqueta de una clave de m/ ("m/123/h0/0_1.webp" -> "123"), o None si no es de m/."""
    head, _, rest = k.partition("/")
    return rest.partition("/")[0] if head == "m" and rest else None


def build_of(k):
    """El build de una clave del bucket ("1794974204/h0/r0c0.webp" -> "1794974204"), o None si no es de
    una carpeta de build (c/ no lo es)."""
    head, sep, _ = k.partition("/")
    return head if sep and head.isdigit() else None


def prune_plan(keys, keep, manifests):
    """Que borrar. keys: todas las claves del bucket. keep: builds que se conservan. manifests: {build:
    manifiesto} de los builds conservados que tienen manifiesto. Se borran las carpetas de los builds que
    no se conservan, las imagenes de c/ que no nombra ninguno de esos manifiestos y las maquetas de fondo (m/)
    que no usa ninguno. Nada mas se toca."""
    used = set().union(*map(refs, manifests.values()))
    drop = [k for k in keys if build_of(k) and build_of(k) not in keep]
    drop += [k for k in keys if k.startswith("c/") and k not in used]
    # las maquetas de fondo que no usa ninguno de esos manifiestos
    maq = {str(mf["maqueta"]["build"]) for mf in manifests.values() if mf.get("maqueta")}
    drop += [k for k in keys if maqueta_of(k) and maqueta_of(k) not in maq]
    return sorted(drop)


def live_build():
    """El build al que apunta publish.json en origin/main (despues de un git fetch), o None si no se pudo saber."""
    try:
        subprocess.run(["git", "fetch", "-q", "origin", "main"], cwd=ROOT, check=True, timeout=120, capture_output=True)
        out = subprocess.run(["git", "show", "origin/main:publish.json"], cwd=ROOT, check=True, timeout=30,
                             capture_output=True).stdout
        return str(int(json.loads(out)["build"]))
    except Exception as e:
        print(f"no se pudo leer publish.json de origin/main ({type(e).__name__}: {e})")
        return None


def prune(s3, bucket, build, mine, run):
    """Calcula lo que borra --prune y, si run, lo borra. mine: el manifiesto por contenido del build actual.
    Ante cualquier duda (no se sabe que build esta en el sitio, no se lee un manifiesto) no borra nada."""
    allk = listing(s3, bucket, "")
    with_mf = [b for b in sorted({build_of(k) for k in allk if build_of(k)}, key=int) if f"{b}/manifest.json" in allk]
    live = live_build()
    if live is None:
        print("prune: no se borro nada (hace falta saber que build esta publicado en origin/main)")
        return
    # el build actual cuenta entre los ultimos aunque todavia no este subido (asi --dry-run da el mismo plan)
    keep = set(sorted(set(with_mf) | {build}, key=int)[-2:]) | {build, live}
    try:
        keep.add(str(int(json.loads((ROOT / "publish.json").read_text(encoding="utf-8"))["build"])))
    except (OSError, ValueError, KeyError):
        pass
    manifests = {build: mine}
    for b in sorted(keep - {build}, key=int):
        k = f"{b}/manifest.json"
        if k not in allk:
            if any(build_of(x) == b for x in allk):
                print(f"prune: el build {b} se conserva pero no tiene manifest.json; no se borro nada")
                return
            print(f"AVISO: el build {b}, que se conserva, no esta en el bucket")
            continue
        try:
            manifests[b] = json.loads(s3.get_object(Bucket=bucket, Key=k)["Body"].read())
        except Exception as e:
            print(f"prune: no se pudo leer {k} ({type(e).__name__}); no se borro nada")
            return
    drop = prune_plan(allk, keep, manifests)
    gone = sorted({build_of(k) for k in drop if build_of(k)}, key=int)
    print(f"prune: se conservan los builds {', '.join(sorted(keep, key=int))}; se borran {len(gone)} builds"
          f" ({', '.join(gone) or 'ninguno'}) y {sum(k.startswith('c/') for k in drop)} imagenes de c/:"
          f" {len(drop)} archivos, {sum(allk[k][0] for k in drop) / 1048576:.1f} MB")
    if not run:
        return
    errs = []
    for i in range(0, len(drop), 1000):  # S3 acepta hasta 1000 claves por llamada
        r = s3.delete_objects(Bucket=bucket, Delete={"Objects": [{"Key": k} for k in drop[i:i + 1000]]}) or {}
        errs += r.get("Errors", [])
    print(f"prune: borrados {len(drop) - len(errs)} archivos")
    if errs:
        sys.exit(f"prune: {len(errs)} no se pudieron borrar, p. ej. {errs[0].get('Key')} ({errs[0].get('Code')})")


def ctype(name):
    return TYPES.get(Path(name).suffix) or mimetypes.guess_type(name)[0] or "application/octet-stream"


def git(*args, check=True):
    return subprocess.run(["git", *args], cwd=ROOT, check=check, timeout=120, capture_output=True, text=True)


def git_ready():
    """Para --deploy: los problemas que impiden hacer commit y push solo de publish.json. Lista vacia si esta bien."""
    try:
        branch = git("rev-parse", "--abbrev-ref", "HEAD").stdout.strip()
        if branch != "main":
            return [f"estas en la rama '{branch}'; el sitio se publica desde main"]
        git("fetch", "-q", "origin", "main")
        ahead = int(git("rev-list", "--count", "origin/main..HEAD").stdout)
        behind = int(git("rev-list", "--count", "HEAD..origin/main").stdout)
    except Exception as e:
        return [f"no se pudo consultar git ({type(e).__name__}: {e})"]
    bad = []
    if ahead:
        bad.append(f"main tiene {ahead} commit(s) sin subir: haz push primero (o revisalos), el despliegue sube solo publish.json")
    if behind:
        bad.append(f"main esta {behind} commit(s) atras de origin/main: haz git pull primero")
    return bad


def git_publish(build, nota):
    """Commit y push de publish.json solo. Devuelve False si no habia nada que cambiar."""
    if not git("status", "--porcelain", "--", "publish.json").stdout.strip():
        print("publish.json ya estaba publicado con este build: no hay commit")
        return False
    msg = f"Publicar el build {build}" + (f" ({nota})" if nota else "")
    git("commit", "-q", "-m", msg, "--", "publish.json")
    r = git("push", "origin", "main", check=False)
    if r.returncode:
        sys.exit(f"El commit '{msg}' quedo hecho pero el push fallo; no se borro nada del bucket:\n{r.stderr.strip()}")
    print(f"commit y push: {msg}. El sitio cambia cuando Vercel termine de publicar (un minuto, mas o menos).")
    return True


OPCIONES = {"--dry-run", "--deploy", "--prune", "--force", "--check"}  # y --nota "texto"


def revisar_opciones(args):
    """Antes de tocar nada: --help (o -h) muestra el uso y sale; una opcion que no existe, o --nota sin texto,
    detiene el script. Sin esto, un error de tipeo (o un --help) se ignoraba y el script publicaba de verdad."""
    if "--help" in args or "-h" in args:
        print(__doc__)
        sys.exit(0)
    malas, i = [], 0
    while i < len(args):
        a = args[i]
        if a == "--nota":
            if i + 1 >= len(args) or args[i + 1].startswith("--"):
                malas.append('--nota va con un texto: --nota "texto"')
            i += 2
            continue
        if a not in OPCIONES:
            malas.append(f"{a} no existe")
        i += 1
    if malas:
        sys.exit("No se hizo nada:\n  - " + "\n  - ".join(malas)
                 + "\nOpciones: " + " ".join(sorted(OPCIONES)) + ' --nota "texto" (ver python publish.py --help)')


def main():
    revisar_opciones(sys.argv[1:])
    dry, deploy = "--dry-run" in sys.argv, "--deploy" in sys.argv
    do_prune = deploy or "--prune" in sys.argv
    nota = sys.argv[sys.argv.index("--nota") + 1] if "--nota" in sys.argv[:-1] else ""
    with open(TILES / "manifest.json", encoding="utf-8") as f:
        m = json.load(f)
    build = str(m["build"])

    # primero lo local: un cuadro roto no debe llegar al bucket ni al sitio
    bad = check_local()
    if bad:
        print(f"PROBLEMAS en tiles/ ({len(bad)}):\n  - " + "\n  - ".join(bad[:30])
              + (f"\n  ... y {len(bad) - 30} mas" if len(bad) > 30 else ""))
        sys.exit("No se subio nada. Revisa esos cuadros o vuelve a correr 'python render.py --all'.")
    print("cuadros: todos se abren, miden bien y tienen dibujo")
    if "--check" in sys.argv:
        return

    if deploy:  # antes de subir nada: que el commit y el push vayan a salir
        bad = git_ready()
        if bad:
            sys.exit("No se subio nada. Para --deploy:\n  - " + "\n  - ".join(bad))
        print("git: en main y al dia con origin/main")

    cfg = env()
    bucket = cfg["R2_BUCKET"]
    base = cfg["R2_PUBLIC_URL"].rstrip("/") + f"/{build}/"
    if not base.startswith("https://"):
        sys.exit("R2_PUBLIC_URL tiene que empezar con https://")

    mine, blobs = by_content(m)
    mf_bytes = (json.dumps(mine, ensure_ascii=False, separators=(",", ":")) + "\n").encode("utf-8")
    scene = TILES / "scene.json"
    total = sum(p.stat().st_size for p in blobs.values())
    nm = sum(k.startswith("m/") for k in blobs)
    print(f"build {build}: {len(blobs) - nm} imagenes distintas"
          + (f" y {nm} archivos de la maqueta de fondo" if nm else "")
          + f" ({total / 1048576:.1f} MB), mas scene.json y manifest.json")

    import boto3
    s3 = boto3.client("s3", region_name="auto",
                      endpoint_url=f"https://{cfg['R2_ACCOUNT_ID']}.r2.cloudflarestorage.com",
                      aws_access_key_id=cfg["R2_ACCESS_KEY_ID"],
                      aws_secret_access_key=cfg["R2_SECRET_ACCESS_KEY"])
    publish(s3, bucket, build, base, blobs, mine, mf_bytes, scene, dry, do_prune and (dry or not deploy),
            "--force" in sys.argv)
    if deploy and not dry:
        git_publish(build, nota)
        prune(s3, bucket, build, mine, run=True)  # despues del push: el build anterior queda entre los dos ultimos


def publish(s3, bucket, build, base, blobs, mine, mf_bytes, scene, dry, do_prune, force):
    def missing():  # en c/ el nombre es el contenido: si la clave esta y mide lo mismo, es la misma imagen
        have_c = listing(s3, bucket, "c/")  # y m/<build>/ (la maqueta de fondo) es de un solo build: igual
        if mine.get("maqueta"):
            have_c.update(listing(s3, bucket, mine["maqueta"]["root"]))
        return sorted(k for k, p in blobs.items() if have_c.get(k, (None,))[0] != p.stat().st_size)

    todo = missing()
    have_b = listing(s3, bucket, build + "/")
    k_scene, k_mf = f"{build}/scene.json", f"{build}/manifest.json"
    up_scene, up_mf = not same(scene, have_b.get(k_scene)), not same_bytes(mf_bytes, have_b.get(k_mf))
    size = sum(blobs[k].stat().st_size for k in todo) + up_scene * scene.stat().st_size + up_mf * len(mf_bytes)
    print(f"imagenes: ya estaban {len(blobs) - len(todo)}, faltan {len(todo)}; "
          f"a subir {len(todo) + up_scene + up_mf} archivos ({size / 1048576:.1f} MB)")
    # La carpeta de un build se sirve como inmutable (el navegador la guarda un ano). Si su manifiesto o su
    # scene.json ya estaban con otro contenido, es que se regenero sin --all (el build no cambia): pisarlos
    # dejaria a los visitantes con una mezcla de lo viejo y lo nuevo. Tambien pasa la primera vez que se
    # publica por contenido un build que ya estaba subido a la manera anterior.
    changed = [k for k, up in ((k_scene, up_scene), (k_mf, up_mf)) if up and k in have_b]
    if changed:
        print(f"OJO: {', '.join(changed)} ya esta en el bucket con otro contenido.\n"
              "     Corre 'python render.py --all' para sacar un build nuevo, o usa --force si de verdad quieres pisarlo.")
    if dry:
        if todo or up_scene or up_mf:
            print("la direccion publica se comprueba cuando el build este subido completo")
        else:
            bad = check_public(base, build, next(iter(blobs), None))
            print("direccion publica: " + ("responde, con CORS y el build correcto" if not bad else "PROBLEMAS\n  - " + "\n  - ".join(bad)))
        try:
            now = json.loads((ROOT / "publish.json").read_text(encoding="utf-8"))
        except (OSError, ValueError):
            now = {}
        print("publish.json ya apunta a este build" if now.get("base") == base
              else f"publish.json apunta a {now.get('base', 'nada')}; al publicar pasaria a {base}")
        if do_prune:
            prune(s3, bucket, build, mine, run=False)
        print("dry-run: no se subio ni se borro nada, ni se toco publish.json" + (", ni se hizo commit" if "--deploy" in sys.argv else ""))
        return
    if changed and not force:
        sys.exit("No se subio nada.")

    # el visor baja manifest.json y scene.json con fetch y lee el canvas: hace falta CORS de lectura
    try:
        s3.put_bucket_cors(Bucket=bucket, CORSConfiguration={"CORSRules": [
            {"AllowedMethods": ["GET", "HEAD"], "AllowedOrigins": ["*"], "AllowedHeaders": ["*"], "MaxAgeSeconds": 86400}]})
    except Exception as e:  # un token solo de objetos puede no tener permiso para esto
        print(f"AVISO: no se pudo fijar CORS en el bucket ({type(e).__name__}). "
              "Pon en el panel de R2 una regla que permita GET desde cualquier origen.")

    def put(k):
        s3.upload_file(str(blobs[k]), bucket, k, ExtraArgs={"ContentType": ctype(k), "CacheControl": CACHE})

    # primero las imagenes, despues scene.json y al final el manifiesto: si el manifiesto esta, el build esta completo
    done = 0
    with ThreadPoolExecutor(16) as ex:
        for _ in ex.map(put, todo):
            done += 1
            if done % 200 == 0 or done == len(todo):
                print(f"  {done}/{len(todo)}")
    bad = missing()
    if bad:
        sys.exit(f"Quedaron {len(bad)} imagenes sin subir bien; el manifiesto y publish.json no se tocaron. Vuelve a correr.")
    if up_scene:
        s3.upload_file(str(scene), bucket, k_scene, ExtraArgs={"ContentType": ctype(k_scene), "CacheControl": CACHE})
    if up_mf:
        s3.put_object(Bucket=bucket, Key=k_mf, Body=mf_bytes, ContentType=ctype(k_mf), CacheControl=CACHE)
    have_b = listing(s3, bucket, build + "/")
    if not same(scene, have_b.get(k_scene)) or not same_bytes(mf_bytes, have_b.get(k_mf)):
        sys.exit("scene.json o manifest.json no quedaron bien subidos; publish.json no se toco. Vuelve a correr.")

    # antes de apuntar el sitio a este build, leerlo como lo leera el visor
    bad = check_public(base, build, next(iter(blobs), None))
    if bad:
        sys.exit("La subida quedo completa, pero la direccion publica no sirve para el visor; publish.json no se toco:\n  - "
                 + "\n  - ".join(bad))

    with open(ROOT / "publish.json", "w", encoding="utf-8", newline="\n") as f:
        json.dump({"build": int(build), "base": base}, f)
        f.write("\n")
    print(f"listo: {base}\npublish.json actualizado; el sitio cambia cuando lo subas (commit + push)")

    if do_prune:
        prune(s3, bucket, build, mine, run=True)


if __name__ == "__main__":
    main()

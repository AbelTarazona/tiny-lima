# Operación del día a día

## Requisitos

Esto es lo que se usó para generar el mapa:

- Python 3.11 (probado con 3.11.3).
- Pillow 10.3, numpy 1.26 y scipy (para el terreno): `pip install pillow numpy scipy`.
- Solo para `gem15.py`: rasterio (`pip install rasterio`).
- Solo para `overture.py`: duckdb y shapely (`pip install duckdb shapely`).
- Para ver el mapa, cualquier navegador moderno.
- `render.py --all` usa hasta 8 procesos (núcleos − 2) y cada uno ocupa ~1 GB de memoria (pico medido en la vista 0 con el mapa hasta la Huaca Pucllana). Con el mapa ampliado al sur (20 nov 2026), la suma de todos los procesos de Python, muestreada cada 5 s, llegó a 8.8 GB en un `--all`: hacen falta unos 10 GB libres. Con menos RAM, baja los procesos con `--par` (por ejemplo `python render.py --all --par 4`). En una máquina con más núcleos y RAM, súbelos igual: con `--par 36` en 36 núcleos físicos y ~55 GB libres, los 72 procesos van en dos tandas (estimado, no medido). Conviene contar núcleos físicos, no hilos: con más procesos que núcleos cada uno se hace más lento (~2.2× con 8 en 6 núcleos).

## Comandos

| Comando | Qué hace | Tiempo |
|---|---|---|
| `python servidor.py 8642` | sirve el visor en http://127.0.0.1:8642, con `/api/aviones` (ver [visor.md](visor.md#aviones)). Con `--muestra pruebas/aviones_muestra.json` los aviones salen de ese archivo y no se consulta afuera | — |
| `python -m http.server 8642 --bind 127.0.0.1` | lo mismo, sin aviones (`/api/aviones` da 404 y el visor vuelve a preguntar cada 10 min) | — |
| `python render.py --all` | genera las 8 vistas, los 64 cuadros de giro, `scene.json` y `manifest.json` | ~49 min con `--par 4` y ~7 min más de contornos (medido el 1 dic 2026 con el mapa ampliado al noreste, 1376 ha, mientras corría otra descarga). Con 812 ha eran ~11 min con 8 procesos en 6 núcleos/12 hilos, y ~7 min antes de ampliar el mapa al sur |
| `python render.py --heading 90` | genera solo una vista fija | ~22 s |
| `python render.py --heading 15 --motion` | genera solo un cuadro de giro | ~22 s |
| `python render.py` | genera solo la vista 0 y `scene.json`, **sin** actualizar el manifiesto | ~18 s |
| `python render.py --preview 384435929 [--heading 90] [--radius 100]` | dibuja solo un recorte alrededor de ese way (radio en metros) en `out/preview_<id>_h<rumbo>.png`; no toca `tiles/`. Sirve para probar cambios en un edificio | ~10 s |
| `python render.py --all --par N` | igual que `--all`, con `N` procesos a la vez en vez de núcleos − 2 (tope 8). Cada uno ocupa ~1–1.5 GB (hasta 2.2 GB en zonas grandes) | según `N` y la máquina |
| `python render.py otra.json --all` | usa otro archivo de datos OSM (busca `gem15_heights.json` en la misma carpeta) | depende del área |
| `python overture.py` | rehace `data/overture_buildings.json` con las huellas de Overture que OSM no tiene; después hay que correr `gem15.py` | ~1 min (consulta el parquet público de Overture en S3, sin cuenta) |
| `python gem15.py` | rehace `data/gem15_heights.json` con las alturas de GEM-15; después hay que correr `render.py --all` | ~10 s (baja ~1 MB) |

| `python render.py data/cercado/osm.json --all` | dibuja la zona de Breña y Cercado de Lima (con el Estadio Nacional) en `tiles/z/cercado/` y la suma a `"zones"` del manifiesto principal (ver [arquitectura.md](arquitectura.md#zonas)). Antes van `python overture.py data/cercado/osm.json` y `python gem15.py data/cercado/osm.json`. Una vista sola tarda ~82 s y llega a 2.2 GB (14 784 edificios, 1.7 veces el recuadro de Miraflores): `render.py` corre `os.cpu_count() - 2` vistas a la vez (hasta 8), y en un equipo con 10 GB libres no alcanzaban, así que se corrió con 4, parcheando `os.cpu_count` a 6 sin tocar `render.py` (hoy se hace con `--par 4`) | ~27 min |

Si regeneras sin `--all`, el `build` del manifiesto no cambia y el navegador puede seguir mostrando lo que tiene en caché. En ese caso recarga con Ctrl+F5 o corre `--all`.

En el app de Claude, `.claude/launch.json` tiene la configuración `tiny-lima` que levanta `servidor.py`, y `tiny-lima-aviones` (puerto 8672) con la muestra de aviones.

### Varias zonas seguidas

`lote.py` hace, zona por zona, lo mismo que se haría a mano: bajar los tres archivos de Overpass (las consultas de [CONTRIBUTING.md](../CONTRIBUTING.md)), `overture.py`, `gem15.py` y `render.py --all`. Salta lo que ya está hecho, así que se puede cortar y volver a correr. Solo usa la biblioteca estándar (más lo que piden los otros scripts), y anda igual en Windows y en una VM con Linux.

| Comando | Qué hace |
|---|---|
| `python lote.py --todas --dry-run` | dice qué le falta a cada zona de `zonas.py`, sin correr nada |
| `python lote.py lince rimac --bajar` | baja los datos que falten de esas zonas y las prepara y genera |
| `python lote.py --todas --bajar --par 36` | todas las zonas, con 36 vistas a la vez en cada `render.py` |
| `python lote.py --todas --bajar --sin-render` | solo los datos (Overpass y Overture necesitan internet; el render no) |
| `python lote.py cercado --force` | genera la zona aunque esté al día |

- **Datos de OSM**: solo con `--bajar` y solo los archivos que faltan; nunca pisa uno que ya está. Reintenta hasta 6 veces, alternando `overpass-api.de` y `overpass.kumi.systems`, y descarta la respuesta si no es JSON, si trae `remark` (Overpass no terminó) o si `osm.json` viene sin elementos.
- **Overture y GEM-15**: se rehacen si falta su archivo, si se hizo con otro archivo de OSM o si es de más de un día antes que los datos (las mismas reglas que la [revisión de los PR](#revisión-de-los-pr)). GEM-15 va siempre después de Overture.
- **Render**: si la zona no tiene `manifest.json`, si se acaban de preparar sus datos o si algún archivo de datos es más nuevo que su `build` (por la fecha del archivo: algo que lo reescriba igual también la manda a generar, así que conviene mirar antes con `--dry-run`). En un clon nuevo no hay `tiles/`, así que se generan todas.
- **Una zona a la vez**: cada `render.py --all` reescribe `tiles/manifest.json` al terminar, y dos a la vez se pisarían. Para usar una máquina grande se sube `--par`, no se corren zonas en paralelo. Si falta el manifiesto de Miraflores, la genera primero: el visor arma la lista de zonas desde él.
- **Al terminar**: la salida de cada zona queda en `out/lote/<zona>.log`. El resumen da el tiempo y la cobertura de GEM-15 de cada zona según su `scene.json`: cuántos edificios tienen `"src": "gem15"` y cuántos van por la tabla (`"est"` sin GEM-15). Marca «revisar GEM-15» si menos del 90 % tiene altura de GEM-15 o de OSM. Una zona que falla (una descarga que no llega, un script que sale con error, un JSON que no se lee) no detiene las demás, pero el script sale con error.
- **Zonas con mar**: salen con `"costa": False`, como Ancón (el agua queda como suelo). Hay que mirarlas a mano.
- **Después**: cada zona nueva necesita su entrada en [datos-osm.md](datos-osm.md#gem-15) con sus cifras de GEM-15, como pide la [revisión de los PR](#revisión-de-los-pr), y va mejor en su propio PR: con varias zonas, el PR sale en «Revisar a mano».

## Pesos

| Carpeta | Tamaño |
|---|---|
| `tiles/` en total | ~457 MB (sin las otras zonas ni la maqueta) |
| `tiles/motion/` | ~416 MB: 64 cuadros chicos (~98 MB) y 2 304 partes nítidas (~318 MB) que casi nunca se bajan todas. Se midió quitarlas y no conviene (ver [visor.md](visor.md#por-qué-siguen-las-partes-nítidas)) |
| una vista fija (`tiles/h0`) | 4.3 a 5.1 MB en WebP sin pérdida con el dibujo base; las 8 suman ~38 MB (con 812 ha eran 2.3 a 3.0 MB y ~22 MB) (en PNG ya ampliado eran 5.3 a 6.9 MB y ~49 MB). El visor solo baja los cuadros en pantalla |
| `tiles/scene.json` | ~3.2 MB |
| `data/osm_miraflores.json` | ~7.4 MB |
| `data/gem15_heights.json` | ~300 KB |
| `data/osm_parts.json` | ~75 KB (partes de edificio, ver [datos-osm.md](datos-osm.md#partes-de-edificio)) |
| `data/osm_relations.json` | ~110 KB (edificios mapeados como relación, ver [datos-osm.md](datos-osm.md#edificios-mapeados-como-relación)) |
| `data/overture_buildings.json` | ~1.1 MB (huellas de Overture, ver [datos-osm.md](datos-osm.md#huellas-de-overture)) |
| `data/osm_malecon_raw.json` | ~11 MB (descarga cruda, antes del recorte) |

El usuario no baja todo esto: solo lo que ve. Al abrir baja los cuadros en pantalla, la escena y el manifiesto (~2.2 MB en una ventana de 1024 × 768, de los que 0.7 MB son 6 cuadros, que en PNG pesaban 2.3 MB, y el resto `scene.json` y el manifiesto), y cada giro de 45° con el zoom inicial suma ~2.3 MB (ver [visor.md](visor.md#giro-fluido)). En reposo, desde que abre, el visor adelanta los dos giros vecinos y las dos vistas vecinas (~8.4 MB al abrir, 2 a 3 MB tras cada giro; nada con ahorro de datos) y suelta de memoria lo que queda lejos (ver [visor.md](visor.md#memoria-y-precarga-en-reposo)).

## Publicar

Es un sitio estático, con una sola función: `api/aviones.py`, que Vercel publica en `/api/aviones` (ver [visor.md](visor.md#aviones)). El sitio (`index.html`) está en Vercel, que publica lo que hay en `main`.

La función funciona sin configurar nada (OpenSky como anónimo y adsb.lol de respaldo). En Vercel, Settings → Environment Variables, se le pueden poner:

- `OPENSKY_CLIENT_ID` y `OPENSKY_CLIENT_SECRET`: un cliente OAuth2 de una cuenta de OpenSky (se crea en la página de la cuenta). Sube el tope de 400 a 4 000 créditos al día.
- `AVIONES_RESPALDO=no`: no preguntar a adsb.lol cuando OpenSky viene vacío o falla.
- `RUTAS=adsbdb`: prende de dónde viene y a dónde va cada vuelo en su ficha, con las rutas de adsbdb. Solo con permiso escrito de su autor: su licencia no deja publicarlas sin él (ver [visor.md](visor.md#aviones)). Al prenderlo, las respuestas «apagado» ya guardadas siguen en la CDN hasta 6 h; para verlo antes, volver a publicar (un deploy nuevo vacía la CDN de Vercel).

Las imágenes pueden salir de dos lugares, y el visor elige solo:

- **Sin `publish.json`**: lee la carpeta `tiles/` que está junto a `index.html`.
- **Con `publish.json`**: lee la base que diga ese archivo, que es la carpeta de un `build` en un bucket de Cloudflare R2. De ahí saca `manifest.json` y `scene.json`; las imágenes las pide a `c/`, en la raíz del bucket (ver [más abajo](#publicación-por-contenido)). En `localhost` se sigue usando `tiles/` (lo recién generado); con `http://127.0.0.1:8642/?publicado` se prueba la copia del bucket desde local.

### Subir las imágenes a R2

Una sola vez, en el panel de Cloudflare: crear el bucket, activar su acceso público (la dirección `r2.dev` o un dominio propio) y crear un token de API de R2 con permiso de lectura y escritura de objetos sobre ese bucket. También hace falta una regla de CORS en el bucket (Settings → CORS Policy: `GET` y `HEAD` desde cualquier origen); sin ella el visor queda en negro porque el navegador bloquea `manifest.json`. `publish.py` intenta fijarla, pero un token solo de objetos no tiene permiso (da error y avisa), así que se pone a mano en el panel. En el bucket `tiny-lima` ya está puesta. Después, en un archivo `.env` en la raíz (está en `.gitignore`):

```
R2_ACCOUNT_ID=...
R2_ACCESS_KEY_ID=...
R2_SECRET_ACCESS_KEY=...
R2_BUCKET=tiny-lima
R2_PUBLIC_URL=https://tiles.tinylima.com
```

**Dominio propio y caché.** El bucket `tiny-lima` se sirve en `https://tiles.tinylima.com` en vez de la dirección `r2.dev`. Esa dirección tiene límite de peticiones y no pasa por la caché de Cloudflare. El dominio está registrado en Namecheap, pero sus DNS están en Cloudflare: en Namecheap, *Custom DNS* con `aisha.ns.cloudflare.com` y `felicity.ns.cloudflare.com`. En la zona `tinylima.com` de Cloudflare (plan Free):

- `@` (A `216.198.79.1`) y `www` (CNAME a Vercel) van en **DNS only** (nube gris), porque los sirve Vercel. Los registros MX y SPF son del reenvío de correo de Namecheap y se dejan como están.
- `tiles` lo creó solo R2 al conectar el dominio, en R2 → `tiny-lima` → Settings → Custom Domains.
- La Cache Rule «tiles: cache R2 (inmutable)», en Caching → Cache Rules, marca como *Eligible for cache* todo `https://tiles.tinylima.com/*`. Sin ella Cloudflare no guarda los `.json`. Respeta el `Cache-Control: public, max-age=31536000, immutable` que pone `publish.py`. No pasa nada por cachear tanto tiempo, porque cada build tiene su carpeta y cada imagen su hash.

Con `curl -sI https://tiles.tinylima.com/<build>/manifest.json`, la cabecera `cf-cache-status` dice `MISS` la primera vez y `HIT` después. La dirección `r2.dev` está apagada (Settings → Public Development URL), así que para volver a un `publish.json` anterior a este cambio hay que cambiarle la base a `tiles.tinylima.com`.

Cada vez que cambie el mapa:

| Paso | Comando |
|---|---|
| generar | `python render.py --all` |
| revisar los cuadros (solo local, sin `.env`) | `python publish.py --check` (~20 s) |
| ver qué se subiría | `python publish.py --dry-run` |
| subir las imágenes que falten a `c/`, el build a `<build>/` y escribir `publish.json` | `python publish.py` (necesita `pip install boto3`) |
| probar la copia del bucket | abrir `http://127.0.0.1:8642/?publicado` |
| publicar | commit y push de `publish.json` |
| o, después de generar: revisar, subir, publicar y borrar lo viejo | `python publish.py --deploy` |

Cada build tiene su carpeta, así que el sitio publicado no cambia hasta que se sube el `publish.json` nuevo, y volver atrás es restaurar el anterior. Si la subida se corta, se vuelve a correr y sigue donde quedó.

`python publish.py --help` muestra las opciones. Una opción que no existe (un error de tipeo como `--dry-rn`) o un `--nota` sin texto detiene el script antes de tocar nada; antes se ignoraban y el script subía de verdad.

**Todo de una vez.** Después de generar, `python publish.py --deploy` hace los pasos que siguen sin preguntar:

1. Revisa los cuadros, como `--check`.
2. Revisa git: hay que estar en `main` y al día con `origin/main`, sin commits sin subir. Si no, no sube nada.
3. Sube lo que falte y comprueba la dirección pública, como `python publish.py`.
4. Hace commit **solo** de `publish.json` (`Publicar el build <build>`, con `--nota "texto"` entre paréntesis) y push. Eso cambia el sitio en cuanto Vercel lo publica.
5. Borra lo viejo del bucket, como `--prune` (ver [más abajo](#borrar-lo-viejo-del-bucket)). Va después del push, así el build que estaba en el sitio queda entre los dos últimos y se conserva para volver atrás.

`python publish.py --deploy --dry-run` dice qué haría en cada paso, sin subir, borrar ni hacer commit. Si el push falla, el commit queda hecho en local y no se borra nada.

### Publicación por contenido

Cada imagen se guarda una sola vez en el bucket, con su contenido como nombre: `c/<sha256>.webp`. Todos los builds la comparten. La carpeta de un build tiene solo dos archivos, `scene.json` y `manifest.json`. El manifiesto es el de `tiles/` con un campo `blob` en cada imagen (cuadros de las vistas, cuadros de giro y sus partes nítidas) que dice qué archivo de `c/` usar. `file` queda igual porque el visor lo usa como clave del cuadro: hay cuadros idénticos dentro de una vista (las esquinas vacías de `h0`, `h90`, `h180` y `h270`) que comparten el mismo `blob`.

Como un render da los mismos bytes con los mismos datos, un build nuevo sube solo las imágenes que cambiaron, más esos dos archivos (~1.6 MB). Un cuadro de `c/` no cambia nunca: el visor lo pide sin `?b=` y el navegador lo reusa de un build a otro. Las imágenes de las zonas (`"zones"` del manifiesto) van igual a `c/`, y también su `scene.json`, como `c/<sha256>.json`. El manifiesto lo nombra en `"scene": {"file", "blob"}` de cada zona. `tiles/` en local no cambia de forma. Sigue teniendo una carpeta por vista; el visor usa `blob` solo cuando lee del bucket.

`publish.py` sube primero las imágenes que faltan en `c/` (las busca por nombre y tamaño), después `scene.json` y al final `manifest.json`: si el manifiesto de un build está en el bucket, está todo lo que nombra.

**Cambio desde las carpetas completas por build.** El `index.html` que sabe leer `blob` tiene que estar en producción (commit y push, y que Vercel lo haya publicado) **antes** que el primer `publish.json` que apunte a un build por contenido. Un visor viejo con ese manifiesto pediría `<build>/h0/r0c0.webp`, que ya no existe. Al revés no hay problema: el visor nuevo sigue leyendo los builds de antes, que no traen `blob`. La primera subida por contenido sube todas las imágenes otra vez (~204 MB, 2370 distintas de 2656); desde ahí, solo lo que cambia. Conviene hacerla con un build nuevo (`python render.py --all`): el build actual ya tiene su `manifest.json` en el bucket a la manera anterior y el script no lo pisa sin `--force`.

### Seguros

`publish.py` compara con lo que ya está en el bucket: las imágenes de `c/` por nombre y tamaño, y `manifest.json` y `scene.json` por tamaño y MD5. Tiene tres seguros:

- **Revisa `tiles/` antes de subir nada** (también con `--dry-run`, y solo eso con `--check`). Tienen que estar todos los archivos que pide `manifest.json` (los cuadros de las 8 vistas y los de giro) y `scene.json` tiene que leerse. Cada imagen tiene que abrirse entera y medir lo que dice el manifiesto (con unos píxeles de holgura por el sangrado). Además, ninguna puede tener más de un 10 % de píxeles negros ni ser de un solo color. Hay dos excepciones. Un cuadro solo de mar profundo (`SEA_DEEP`, `(44, 96, 128)`) vale siempre: es mar abierto, lejos de la costa. Un cuadro solo de fondo (`(14, 13, 19)`) vale si llega a la orilla de su grilla pasando solo por cuadros de fondo: son las esquinas fuera del mapa, que con el mapa alargado hasta Barranco entran también a cuadros que no son de la orilla. Uno de fondo encerrado por cuadros con dibujo es un hueco y frena la subida. Si algo falla, lista los problemas y no toca el bucket ni `publish.json`.

- **No pisa un build ya publicado.** Si `tiles/` se regeneró sin `--all`, el `build` es el mismo y el `manifest.json` o el `scene.json` nuevos caerían en una carpeta que los navegadores guardan un año como inmutable: los visitantes verían una mezcla. El script lo dice y no sube nada; lo normal es correr `python render.py --all`, y `--force` queda para cuando de verdad se quiera pisar.
- **Lee la dirección pública antes de escribir `publish.json`**: `manifest.json` tiene que responder, con CORS y con el build correcto (si la caché no es la esperada solo avisa), y una imagen de `c/` también, con CORS. Si no, la subida queda hecha pero `publish.json` no se toca. `--dry-run` hace la misma comprobación (solo lee) cuando el build ya está completo en el bucket, y dice a qué base apunta hoy `publish.json`.

Si la base publicada no responde, el visor reintenta y, si hay una carpeta `tiles/` junto a `index.html`, la usa; si no, muestra un aviso con **Reintentar** (ver [visor.md](visor.md#cuando-algo-no-carga)).

### Borrar lo viejo del bucket

`python publish.py --prune`, después de publicar, conserva:

- los dos últimos builds;
- el actual;
- el que apunta `publish.json` en local;
- el de `publish.json` en `origin/main`, que es el que está en el sitio (hace `git fetch` antes).

Borra las carpetas de los demás builds y las imágenes de `c/` que no nombra ningún manifiesto de los builds conservados. No toca nada que no sea una carpeta de build ni `c/`. Si no puede leer uno de esos manifiestos o el `publish.json` de `origin/main`, no borra nada.

`python publish.py --dry-run --prune` muestra qué se conservaría y qué se borraría, sin borrar. Conviene mirarlo antes del primer `--prune` real.

## Git

- `tiles/` ya **no** está en el repositorio (está en `.gitignore`): las imágenes viven en el bucket de R2 y en git solo va `publish.json`, que dice qué build mostrar. En un clon nuevo no hay `tiles/`: para ver el mapa en local hay que correr `python render.py --all`, o abrir `http://127.0.0.1:8642/?publicado` para leer la copia del bucket.
- El historial se reescribió el 2026-11-17 para quitar `tiles/` de todos los commits (`git filter-repo --path tiles/ --invert-paths`): `.git` pasó de ~841 MB a ~100 MB y los hashes de los commits cambiaron. Lo que queda son sobre todo las imágenes viejas de `out/` (~71 MB) y de `social/` (~27 MB). Un clon anterior a esa fecha hay que volver a clonarlo, no hacerle `pull`.
- Ampliar la zona agranda `tiles/` casi en proporción al área: al estirar el mapa al norte hasta la Huaca Pucllana (+45 % de área) pasó de ~158 MB a ~235 MB (con las vistas en PNG; con WebP eran ~202 MB). Al estirarlo al sur hasta Barranco (+24 % de área, casi todo mar y playa) pasó de ~202 MB a ~262 MB (+30 %). Eso ahora ocupa espacio en el bucket, no en `.git`.
- `out/` y `__pycache__/` están en `.gitignore` porque se regeneran. De `out/` solo se versionan `full.png` (lo usa el README) y `crop_kennedy.png` (lo usan los scripts de `social/`, que también leen `out/preview_h0.png`: sale de `python render.py`).
- **Nunca** subas claves de API. Si alguna vez se usa una clave de Google, va solo en `.env`.

## Revisión de los PR

Cada PR a `main` corre [.github/workflows/revisar-pr.yml](../.github/workflows/revisar-pr.yml), que llama a `python pruebas/revisar_pr.py --base origin/main`. El script solo usa la biblioteca estándar y no genera el mapa. Tarda unos segundos. Se corre igual en local con `--base main`, y con `--todas` revisa además los datos de todas las zonas que tienen.

Estas cosas hacen fallar el PR:

- llevar `tiles/`, `out/`, `publish.json`, un `.env` o algo que parezca una clave;
- un `.py` que no compila;
- un `zonas.py` que no importa (recuadros que se pisan) o que cambia `ORIGEN_BBOX`.

Para cada zona cuyos datos o entrada en `zonas.py` cambian, también falla:

- si le falta alguno de los cinco archivos o alguno no se lee;
- si `osm.json` está vacío o trae el aviso de error de Overpass;
- si cambió el recuadro o `osm.json` y no se rehicieron `overture_buildings.json` y `gem15_heights.json` (o si se rehizo Overture y no GEM-15);
- si alguno de los dos se hizo con otro archivo de OSM o es de antes de bajar los datos;
- si `gem15_heights.json` trae altura para menos del 90 % de los edificios, contados como los elige `gem15.py` y con los que ya tienen altura en OSM. No es la cifra de `scene.json` (`"src": "gem15"`), que deja fuera a esos y sale más baja: 81 % en Breña y Cercado;
- si es una zona nueva y no está en `docs/datos-osm.md`.

El 20 de noviembre de 2026 daban 99 % (Ancón, que tiene mar) y 100 % (Ate, Breña y Cercado de Lima, y Miraflores).

Lo que sale en «Revisar a mano» no bloquea: cambios en `.github/`, en el propio script o en `publish.py`, más de una zona en un PR, `out/full.png`, archivos en `data/` que no son de ninguna zona, datos que no llegan a un borde del recuadro y una zona nueva que falta en `docs/arquitectura.md`. El script del PR es el que corre, así que un PR que lo cambia puede saltarse la revisión: esos se leen enteros antes de unirlos.

Para que una falla **bloquee el merge** hace falta una regla en GitHub. Se configura en Settings → Rules → Rulesets → New branch ruleset:

- *Target*: `main`.
- *Require status checks to pass*, con el check `revisar`. Aparece en la lista después de que corra una vez.
- *Require a pull request before merging*.
- En *Bypass list*, el mantenedor. `python publish.py --deploy` hace push de `publish.json` directo a `main` y la regla lo rechazaría.

Las reglas solo se aplican en repos públicos, o en privados con un plan de pago. Los PR que vienen de un fork corren sin secretos y con permiso de solo lectura (`pull_request`, no `pull_request_target`): el script importa el `zonas.py` del PR, así que no debe correr con más permisos.

La primera vez que alguien manda un PR desde un fork, GitHub no corre el workflow hasta que el mantenedor aprieta **Approve and run** en el PR. Mientras tanto, el check obligatorio queda esperando.

## Problemas conocidos al trabajar en Windows

- La consola de Windows usa cp1252, así que un `print` de Python con tildes o símbolos puede fallar. Escribe la salida a un archivo con `encoding="utf-8"` o define `PYTHONIOENCODING=utf-8`.
- Si abres `index.html` con doble clic (`file://`), no carga nada. Hace falta el servidor.
- `gem15.py` necesita `affine` 2.x: con `affine` 3 la versión de rasterio que se usó falla. Si pasa, `pip install "affine<3"`.

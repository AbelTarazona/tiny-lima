# Del render a producción

Este documento cuenta cómo un cambio en el mapa llega a www.tinylima.com, desde los datos de OpenStreetMap hasta lo que baja el navegador. Junta en un solo lugar lo que está repartido en [arquitectura.md](arquitectura.md), [datos-osm.md](datos-osm.md), [operacion.md](operacion.md) y [visor.md](visor.md). Los detalles siguen allá.

Hay dos caminos a producción:

- **Vercel** publica lo que hay en `main`: `index.html`, `visor/` (con `visor/distritos.json` y `visor/lineas.json`), `api/aviones.py` y `publish.json`.
- **Cloudflare R2** (el bucket `tiny-lima`, servido en `tiles.tinylima.com`) guarda las imágenes y los dos JSON de cada build. `tiles/` no va en git.

`publish.json` une los dos caminos: está en git y dice qué build del bucket lee el visor.

## Resumen

```mermaid
flowchart LR
    A["1 · Datos<br/>Overpass, overture.py"] --> B["2 · Alturas<br/>gem15.py"]
    B --> C["3 · Render<br/>render.py --all"]
    C --> D["4 · Revisión<br/>revisar_pr.py, correr.py,<br/>publish.py --check"]
    D --> E["5 · Subida a R2<br/>publish.py"]
    E --> F["6 · Publicación<br/>push de publish.json"]
    F --> G["7 · Visor<br/>www.tinylima.com"]
```

| Etapa | Comando | Qué deja | Tiempo |
|---|---|---|---|
| 1. Datos | consultas de Overpass ([CONTRIBUTING.md](../CONTRIBUTING.md#2-baja-los-datos-de-openstreetmap)) o `python lote.py <zona> --bajar`; después `python overture.py` | `osm.json`, `osm_parts.json`, `osm_relations.json` y `overture_buildings.json` de la zona | ~1 min Overture, más la descarga |
| 2. Alturas | `python gem15.py` | `gem15_heights.json` de la zona | ~10 s |
| 3. Render | `python render.py --all [--par N]` | `tiles/` (o `tiles/z/<zona>/`): vistas, cuadros de giro, `scene.json`, `manifest.json`, `contornos.json`; también `visor/distritos.json` | ~49 min con `--par 4`, más ~7 min de contornos (Miraflores, 1376 ha) |
| 4. Revisión | `python pruebas/revisar_pr.py --base main`, `python pruebas/correr.py`, `python publish.py --check` | nada: pasa o falla | segundos; ~20 s las otras dos |
| 5. Subida | `python publish.py --dry-run` y `python publish.py` | `c/…`, `m/…` y `<build>/…` en el bucket, y `publish.json` en local | según lo que cambió |
| 6. Publicación | commit y push de `publish.json`, o `python publish.py --deploy` | `publish.json` en `main`; Vercel lo publica | lo que tarde Vercel |
| 7. Visor | abrir www.tinylima.com | — | — |

## Datos, alturas y render

```mermaid
flowchart TD
    Z["zonas.py<br/>bbox, costa, carpetas"] --> Q["Overpass: 3 consultas<br/>(a mano o lote.py --bajar)"]
    Q --> OSM[("data/&lt;zona&gt;/<br/>osm.json · osm_parts.json<br/>osm_relations.json")]
    OSM --> OV["python overture.py"]
    OV --> OVJ[("overture_buildings.json")]
    OSM --> GEM["python gem15.py"]
    OVJ --> GEM
    GEM --> GJ[("gem15_heights.json")]

    OSM --> R["python render.py --all --par N"]
    OVJ --> R
    GJ --> R
    R -->|"8 procesos"| MV["render.py datos --heading h<br/>h = 0, 45 … 315<br/>dibuja motor.py, con lugares/"]
    R -->|"64 procesos"| MM["render.py datos --heading h --motion<br/>cada 5°, sin los múltiplos de 45"]
    MV --> TV[("tiles/h&lt;rumbo&gt;/<br/>fila_col.webp + view.json")]
    MV -->|"solo h = 0"| TS[("tiles/scene.json")]
    MM --> TM[("tiles/motion/<br/>m&lt;h&gt;.webp · m&lt;h&gt;_f_c.webp · m&lt;h&gt;.json")]
    TV --> MF{"¿las vistas tienen<br/>los mismos objetos?"}
    TM --> MF
    MF -->|"no"| X["render.py se detiene<br/>sin manifiesto"]
    MF -->|"sí"| MAN[("tiles/manifest.json<br/>build nuevo + zones")]
    MAN --> CT["contornos.py y maqueta.colgar()"]
    CT --> CJ[("tiles/contornos.json")]
    R --> DJ[("visor/distritos.json<br/>va en git")]

    subgraph aparte["Aparte: no lo rehace render.py --all"]
        MD["python maqueta_datos.py"] --> MDD[("data/maqueta/")]
        MDD --> MQ["python maqueta.py"]
        MQ --> MQT[("tiles/maqueta/")]
        LD["python lineas.py"] --> LJ[("visor/lineas.json<br/>va en git")]
    end
    MQT -.->|"el manifiesto apunta a la que haya"| CT
```

### 1. Datos

- **El recuadro.** Cada zona tiene su entrada en `zonas.py`: el `bbox`, la costa, dónde abre el visor y sus carpetas (`data/` y `tiles/` para Miraflores; `data/<zona>/` y `tiles/z/<zona>/` para las demás). `zonas.py` comprueba al importarse que los recuadros no se pisen.
- **OpenStreetMap.** Son tres consultas a Overpass por zona: lo principal, las partes de edificio y los edificios mapeados como relación. Las consultas están en [CONTRIBUTING.md](../CONTRIBUTING.md#2-baja-los-datos-de-openstreetmap). Miraflores se baja con margen (`data/osm_malecon_raw.json`) y se recorta a `data/osm_miraflores.json` ([datos-osm.md](datos-osm.md#cómo-bajar-los-datos-de-nuevo)). `python lote.py <zona> --bajar` hace las tres descargas y no pisa un archivo que ya está.
- **Overture.** `python overture.py [datos]` suma las construcciones que OSM no tiene y deja `overture_buildings.json`. Filtra contra los datos de OSM que hay en la carpeta, así que va después de bajarlos.

### 2. Alturas

`python gem15.py [datos]` saca de GEM-15 la altura de cada edificio de OSM y de cada huella de Overture, y deja `gem15_heights.json`. Va después de `overture.py`. La primera línea que imprime dice qué celdas de GEM-15 usó.

**Aquí se decide algo:** si cambió el `bbox`, los datos de OSM o `building_height()`, hay que rehacer Overture y GEM-15 antes del render. Si no, los edificios nuevos pasan sin aviso a la tabla de estimación, con un error de ~13.5 m en vez de ~8 m (ver [datos-osm.md](datos-osm.md#gem-15)). `revisar_pr.py` lo comprueba en cada PR.

### 3. Render

- `python render.py [datos] --all` lanza un proceso por cada rumbo (`render.py [datos] --heading h`, con `--motion` en los cuadros de giro), y cada uno dibuja con `motor.py`: 8 vistas fijas (cada 45°) y 64 cuadros de giro (cada 5°). Corren `--par N` a la vez (sin `--par`, núcleos − 2, entre 2 y 8). Cada proceso ocupa ~1–1.5 GB de memoria, y hasta 2.2 GB en zonas grandes. Una vista se puede generar sola con `--heading`, pero eso no cambia el `build`.
- `motor.py` lee los datos de OSM, `overture_buildings.json` y `gem15_heights.json` de la carpeta del archivo de datos. Los edificios dibujados a mano salen de los módulos de `lugares/`.
- Cada vista fija deja `tiles/h<rumbo>/` con sus cuadros (`<fila>_<col>.webp`) y `view.json`. Cada cuadro de giro deja en `tiles/motion/` una imagen chica (`m<h>.webp`), sus partes nítidas (`m<h>_<f>_<c>.webp`) y `m<h>.json`. La vista 0 escribe además `tiles/scene.json` (la escena en metros, para clic y animación) y `out/full.png`.
- **Aquí se decide algo:** al terminar, `render.py` comprueba que las 8 vistas y los 64 cuadros vieron los mismos objetos y que el mismo punto cae donde dice cada vista. Si no, sale con error y no escribe el manifiesto. Si todo cuadra, escribe `manifest.json` con un `build` nuevo (un timestamp). Ese `build` es el que se publica después.
- Después, con cualquier zona, `render.py` reescribe `visor/distritos.json` si cambió un recuadro (va en git). Si ya existe el manifiesto principal (`tiles/manifest.json`), le vuelve a sumar las otras zonas ya dibujadas (`"zones"`), cuelga la maqueta de fondo que haya (`maqueta.colgar()`) y rehace `tiles/contornos.json` (`contornos.py`). Así da igual en qué orden se dibujen las zonas.
- **Aparte.** La maqueta de fondo (`python maqueta_datos.py` y después `python maqueta.py`, ~10 min) no se rehace con `render.py --all`: hay que correrla a mano cuando se suma una zona. `python lineas.py` rehace `visor/lineas.json` (el Metropolitano) desde `data/lineas/`, sin red.
- `python lote.py` hace las etapas 1 a 3 zona por zona y salta lo que ya está al día. Corre una zona a la vez, porque cada `render.py --all` reescribe el manifiesto principal ([operacion.md](operacion.md#varias-zonas-seguidas)).

Después del render conviene contar cuántos edificios de `scene.json` tienen `"src": "gem15"` (ver [CLAUDE.md](../CLAUDE.md)).

## Revisión, subida, publicación y visor

```mermaid
flowchart TD
    subgraph rev["4 · Revisión"]
        PR["Pull request<br/>código y datos, sin tiles/ ni publish.json"] --> GA["GitHub Actions:<br/>python pruebas/revisar_pr.py"]
        GA --> MAIN1["merge a main"]
        MAIN1 --> RR["el mantenedor corre<br/>render.py --all"]
        RR --> CO["python pruebas/correr.py<br/>(necesita tiles/)"]
        RR --> CK{"publish.py --check:<br/>¿cuadros completos y con dibujo?"}
    end
    CK -->|"no"| STOP1["no toca el bucket<br/>ni publish.json"]
    CK -->|"sí"| DR["python publish.py --dry-run<br/>dice qué subiría"]

    subgraph sub["5 · Subida a R2"]
        DR --> P["python publish.py"]
        P --> BF{"¿el build ya está en el<br/>bucket con otro contenido?"}
        BF -->|"sí, sin --force"| STOP2["no sube nada:<br/>falta render.py --all"]
        BF -->|"no"| UP1[("c/&lt;sha256&gt;.webp<br/>imágenes que falten")]
        UP1 --> UP2[("m/&lt;build de la maqueta&gt;/<br/>si cambió la maqueta")]
        UP2 --> UP3[("&lt;build&gt;/scene.json")]
        UP3 --> UP4[("&lt;build&gt;/manifest.json<br/>al final")]
        UP4 --> PUBCK{"¿tiles.tinylima.com responde<br/>con CORS y el build correcto?"}
        PUBCK -->|"no"| STOP3["subida hecha,<br/>publish.json sin tocar"]
        PUBCK -->|"sí"| PJ[("publish.json en local<br/>build y base")]
    end

    subgraph pub["6 · Publicación"]
        PJ --> PUSH["commit y push de publish.json a main<br/>(o publish.py --deploy)<br/>aquí cambia el sitio"]
        PUSH --> VER["Vercel publica main"]
        PUSH --> PRUNE["publish.py --prune<br/>borra builds e imágenes viejos"]
    end

    subgraph vis["7 · Visor en www.tinylima.com"]
        VER --> IDX["index.html + visor/"]
        IDX --> FPJ["pide publish.json<br/>sin caché"]
        FPJ --> BASE{"¿responde la base<br/>de publish.json?"}
        BASE -->|"sí"| MAN2["base/manifest.json<br/>y base/scene.json"]
        BASE -->|"no, dos intentos"| LOC["tiles/ si existe;<br/>si no, aviso con Reintentar"]
        MAN2 --> IMG["imágenes en<br/>tiles.tinylima.com/c/…"]
    end
```

### 4. Revisión

- **El PR.** Quien suma un distrito manda solo código y datos: su entrada en `zonas.py`, `data/<zona>/` y, si hace falta, un módulo de `lugares/` ([CONTRIBUTING.md](../CONTRIBUTING.md#cómo-llega-un-distrito-al-sitio)). GitHub Actions corre `python pruebas/revisar_pr.py --base origin/main` ([.github/workflows/revisar-pr.yml](../.github/workflows/revisar-pr.yml)). El script no genera el mapa. Falla si el PR lleva `tiles/`, `out/` (salvo las imágenes del README, como `out/full.png`, que solo avisan), `publish.json`, un `.env` o una clave, si `zonas.py` no importa o si los datos de una zona no tienen Overture y GEM-15 al día ([operacion.md](operacion.md#revisión-de-los-pr)). Por eso `publish.json` solo llega a `main` con el push directo del mantenedor.
- **Después del merge**, el mantenedor vuelve a generar en su máquina (`render.py --all` de la zona). `python pruebas/correr.py` corre las pruebas del visor en Chrome o Edge sin ventana sobre ese `tiles/` (~20 s).
- **Aquí se decide algo:** `python publish.py --check` revisa `tiles/` sin red ni claves (~20 s). Tiene que estar cada archivo que pide el manifiesto, cada imagen tiene que abrirse y medir lo que dice, y ninguna puede salir negra, de un solo color o vacía en medio del mapa. Si algo falla, `publish.py` no toca el bucket ni `publish.json`. Esta revisión también corre antes de `--dry-run`, de la subida y de `--deploy`.

### 5. Subida a R2

`python publish.py` lee las claves de `.env` y sube a R2 en este orden:

1. Las imágenes que falten, cada una como `c/<sha256>.webp`, con su contenido como nombre. Se comparten entre builds, así que un build nuevo sube solo lo que cambió. Las escenas de las otras zonas y `contornos.json` van igual, como `c/<sha256>.json`.
2. La maqueta de fondo, si el manifiesto la trae, en `m/<build de la maqueta>/`. Esa carpeta usa el `build` de la maqueta, no el del mapa.
3. `<build>/scene.json`.
4. `<build>/manifest.json`: el de `tiles/`, con un campo `blob` en cada imagen que dice qué archivo de `c/` usar.

Todo se sube con `Cache-Control: public, max-age=31536000, immutable`. `python publish.py --dry-run` dice qué subiría, sin subir nada.

**Aquí se deciden varias cosas:**

- **No pisa un build publicado.** Si `<build>/manifest.json` o `<build>/scene.json` ya están en el bucket con otro contenido, es que se generó sin `--all` y el `build` no cambió. El script no sube nada salvo con `--force`.
- **El manifiesto va al final.** Si está en el bucket, está todo lo que nombra. Si la subida se corta, se vuelve a correr y sigue donde quedó.
- **Lee la dirección pública antes de escribir `publish.json`.** `manifest.json` y una imagen de `c/` tienen que responder en `tiles.tinylima.com` con CORS y con el build correcto. Si no, la subida queda hecha pero `publish.json` no cambia.

Recién entonces escribe `publish.json` en local, por ejemplo `{"build": 1795291169, "base": "https://tiles.tinylima.com/1795291169/"}`. Con `http://127.0.0.1:8642/?publicado` se prueba esa copia desde local.

### 6. Publicación

**Aquí se decide algo:** el sitio no cambia hasta que se sube el `publish.json` nuevo. Subir imágenes a R2 no cambia nada de lo que ve un visitante. El cambio llega con el commit y push de `publish.json` a `main`, cuando Vercel lo publica. Volver atrás es restaurar el `publish.json` anterior, porque cada build conserva su carpeta.

`python publish.py --deploy` hace todo de una vez: revisa los cuadros, exige estar en `main` y al día con `origin/main`, sube, hace commit **solo** de `publish.json` (`Publicar el build <build>`) y push, y al final borra lo viejo como `--prune`. Si el push falla, el commit queda en local y no se borra nada. Con `--dry-run` solo dice qué haría. Si `main` tiene la regla que exige PR ([operacion.md](operacion.md#revisión-de-los-pr)), el mantenedor tiene que estar en su *Bypass list*, porque este push va directo, sin PR.

`python publish.py --prune` conserva los dos últimos builds, el actual, el de `publish.json` en local y el de `origin/main` (el que está en el sitio). Borra las demás carpetas de build, las imágenes de `c/` que no nombra ningún manifiesto conservado y las maquetas de `m/` que ninguno usa. Va después del push, para que el build que estaba en el sitio quede entre los conservados. Con `--dry-run --prune` muestra qué borraría.

Un cambio de `index.html` o de `visor/` llega al sitio con su propio push a `main`, sin pasar por R2. Si el visor nuevo hace falta para leer un formato de manifiesto nuevo, va publicado antes que el `publish.json` que apunta a ese build (ver [operacion.md](operacion.md#publicación-por-contenido)).

### 7. Visor

**Aquí se decide algo:** al abrir www.tinylima.com, `index.html` elige de dónde salen las imágenes, una sola vez, para no mezclar builds:

- Pide `publish.json` sin caché. Si trae una `base` `https://`, pide `<base>manifest.json` y usa esa base.
- En `localhost` o `127.0.0.1` usa `tiles/` (lo recién generado), salvo con `?publicado`.
- Si la base publicada no responde en dos intentos, usa `tiles/` si existe. Si no, muestra un aviso con **Reintentar** ([visor.md](visor.md#cuando-algo-no-carga)).

Con la base elegida, lee `manifest.json` y `scene.json` de la carpeta del build, y pide cada imagen a la raíz del bucket por su `blob` (`https://tiles.tinylima.com/c/<sha256>.webp`), solo las que caen en pantalla. Las escenas de las otras zonas y los contornos también salen de `c/`, y la maqueta de fondo de `m/<build de la maqueta>/`. Como cada nombre es su contenido, el navegador reusa una imagen de un build a otro, y la caché de Cloudflare las guarda sin vencer (ver [operacion.md](operacion.md#subir-las-imágenes-a-r2)). `visor/distritos.json` y `visor/lineas.json` salen de Vercel, junto a `index.html`.

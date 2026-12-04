# Arquitectura

```
OpenStreetMap (Overpass API)
        │  consulta por bbox (ver datos-osm.md)
        ▼
data/osm_miraflores.json       ← datos recortados: edificios, calles, parques, árboles, acantilado, costa, muelles
        │
        ▼
render.py → motor.py + lugares/  (Python + Pillow + numpy + scipy, todo procedural)
        │
        ├─► tiles/h0 … h315/       8 vistas fijas, una cada 45°
        │       0_0.webp … 5_5.webp  cuadrícula 6×6 en WebP sin pérdida, con el dibujo base; el visor pide solo los que se ven y los amplía ×2
        │       view.json          tamaño, cuadros, affine mundo→imagen (en px ya ampliados) y `scale`
        │
        ├─► tiles/mesh.bin          malla 3D de alturas (`malla3d.py`, formato `TL3M`) para girar en WebGL 2
        ├─► tiles/manifest.json    lista de vistas, malla, "start" y "build"
        └─► tiles/scene.json       la escena en metros, para clic, resaltado y animación
                │
                ▼
index.html + visor/*.js  (visor: HTML + CSS + JS vanilla, Canvas 2D + WebGL 2 para el giro, sin dependencias)
```

## Zonas

El mapa puede tener más de un recuadro. `zonas.py` los define: Miraflores (`data/`, `tiles/`) y Breña y Cercado de Lima (`data/cercado/`, `tiles/z/cercado/`), del Parque de la Reserva y el Campo de Marte, con el Estadio Nacional, a la Plaza Ramón Castilla y la Plaza de Armas. Esta zona junta, desde el 20 de noviembre de 2026, las antiguas `estadio` y `brena` con el pedazo de Cercado que había entre las dos. `render.py`, `overture.py` y `gem15.py` eligen la zona por el archivo de datos que reciben (`python render.py data/cercado/osm.json --all`).

La zona `aeropuerto` (`data/aeropuerto/`, `tiles/z/aeropuerto/`, desde el 20 de noviembre de 2026) es el Aeropuerto Jorge Chávez, en el Callao: las dos pistas, las calles de rodaje, las plataformas y las terminales vieja y nueva. El Callao no es un distrito de Lima Metropolitana, así que es la única zona que no es un distrito; está para que los aviones de verdad (ver [visor.md](visor.md#aviones)) se vean aterrizar y despegar. Es también la única con `aeroway` en OSM: el motor pinta las pistas, el rodaje y las plataformas con sus marcas (ver [datos-osm.md](datos-osm.md#el-aeropuerto)), y su entrada en `ZONAS` trae `alturas`, la altura a mano de dos edificios en los que GEM-15 falla.

Todas usan el mismo origen de metros, el centro del recuadro de Miraflores (`ORIGEN_BBOX`). Así un punto cae en los mismos metros en todas y el visor las pone en su lugar real, sin costuras. Lo que hay entre una zona y otra no se dibuja en detalle: lo cubre la [maqueta de fondo](visor.md#maqueta-de-fondo), toda Lima en grueso (`maqueta.py`). Una zona sin costa (`"costa": False`) no tiene acantilado ni mar.

Al dibujar una zona, `render.py` agrega su entrada al `manifest.json` principal, en `"zones"`:

```jsonc
"zones": [{"slug": "cercado", "nombre": "Breña y Cercado de Lima", "dir": "z/cercado/", "build": 1795..., "start": [x, y],
           "views": [ /* como las de Miraflores */ ], "mesh": "z/cercado/mesh.bin"}]
```

El visor pide y dibuja los cuadros de cada zona junto con el de Miraflores del mismo rumbo, pero solo los que caen en pantalla. En el buscador, cada zona aparece como lugar («Zona del mapa»). Un manifiesto sin `zones` se ve como antes.

El visor también junta el `scene.json` de cada zona con el de Miraflores (`unirZonas`): edificios, parques, calles, senderos, árboles, piletas y estaciones. Así la zona tiene clic, tarjetas, buscador, autos, gente y luces de noche. Cada zona trae su recuadro y su meseta. El mar sigue siendo el de Miraflores. Los autos y la gente se reparten por largo de calle en todas las zonas, con la misma densidad. Los de una zona que no está en pantalla se quedan quietos y no se pintan, así que una zona más no encarece el cuadro. Si la escena de una zona no llega, la zona se ve igual pero sin todo eso. Lo que falta: si falla un cuadro de la zona no hay relleno de respaldo.

Lo propio de cada zona va en su entrada de `ZONAS`, no en el motor: el recuadro, la costa (los ways del acantilado y de la orilla), dónde abre el visor (`inicio`), los nombres de estaciones que OSM no trae (`estaciones`), los tramos de carril bus que OSM no marca (`carril_bus`) y las alturas a mano de los edificios en los que GEM-15 falla (`alturas`, por id con el prefijo de `gem15_heights.json`).

`ZONAS` ya tiene una entrada por cada distrito de Lima Metropolitana, con su recuadro alrededor del lugar más representativo y sin que se pisen (`zonas.py` lo comprueba al importarse); las que no tienen datos no se dibujan. Para hacer una zona: completar su entrada en `ZONAS` (la `costa`, si tiene mar), bajar su OSM a la carpeta de datos (los mismos archivos que `data/`) y correr, con ese archivo, `overture.py`, `gem15.py` y `render.py --all`.

## Qué hace cada parte

### `render.py`, `opciones.py`, `motor.py` y `lugares/`

`render.py` es la entrada. Con `--all` lanza cada vista en su propio proceso, varias a la vez, y al final arma el manifiesto; con una sola vista importa `motor.py`, que hace todo el dibujo. `opciones.py` lee los argumentos y elige la zona. `motor.py` corre de arriba abajo al importarse, así que no se importa desde otro script (carga todo OSM al hacerlo).

Lo que el motor hace con cada vista:

- Lee el JSON de Overpass y pasa lat/lon a metros con una proyección local equirectangular (`LAT0`/`LON0` es el centro del bbox).
- Arma el terreno: la meseta (z = 0) y la Costa Verde (z = −55) separadas por el acantilado, más el mar. Los detalles están en [proyeccion.md](proyeccion.md#dos-niveles-de-suelo-meseta-y-costa-verde).
- Dibuja de atrás hacia adelante en isometría. Primero va todo lo de abajo: el canto de la maqueta, el suelo bajo con el mar, la cara del acantilado, las bajadas y lo que hay en la playa. Después pega el suelo de la meseta y encima sus árboles, autos estacionados y edificios (fachadas con ventanas, techos y objetos de azotea). Los edificios llevan un contorno oscuro en la silueta, en un tono hondo de su propio color (`deep()`). Los emblemáticos también (en la Huaca, solo la base y la cima); las estaciones del Metropolitano todavía no. Para ordenar usa `cx + cy` en el marco ya rotado.
- Para girar la cámara **rota el mundo**: con `--heading N` todas las coordenadas pasan por `rot()` antes de proyectarse.
- Dibuja en pequeño (`S = 1.5` px por metro) y guarda ese dibujo base. El visor lo agranda ×2 con vecino más cercano (`UPSCALE`, el campo `scale` de `view.json`). Así sale el look de pixel art sin guardar los píxeles repetidos: los cuadros pesan ~1/3 y ocupan 1/4 de memoria al decodificarse.
- Algunos edificios conocidos se dibujan a mano, cada uno en su módulo de `lugares/`:
  - La iglesia del Parque Kennedy (OSM way `245447349`, `iglesia_virgen_milagrosa.py`): nave y torre con chapitel.
  - El JW Marriott (way `28993400`, `marriott.py`), la Rosa Náutica (way `384435929`, `rosa_nautica.py`) y la pirámide de la Huaca Pucllana (way `496000353`, `huaca_pucllana.py`, terrazas de adobe sobre el sitio arqueológico). Ver [datos-osm.md](datos-osm.md#casos-especiales).
  - El Estadio Nacional (relación `6560466`, `estadio_nacional.py`), con la torre Miguel Dasso y la Antorcha.
  - El Centro Histórico (`centro_historico.py`): la Catedral, el Palacio de Gobierno, el Palacio Arzobispal, la Municipalidad y el Club de la Unión, alrededor de la Plaza de Armas.
- El tráfico **no** se dibuja en las imágenes. Lo anima el visor encima. Los autos estacionados sí van en las imágenes (`PARKED_W`): son quietos, van junto al cordón de las calles chicas de un solo sentido de la meseta (`residential` o `unclassified`), lejos de esquinas y cruces, y se dejan fuera los que quedarían mal ordenados contra un edificio en alguna de las 8 vistas.

### Agregar un lugar dibujado a mano

Cada módulo de `lugares/` exporta `FICHAS = {id_del_way: ficha}`; si es una relación, la clave es `"r<id>"` (como en `gem15_heights.json`), porque en OSM los ids de way y de relación se numeran aparte. `lugares/__init__.py` los junta todos (en orden alfabético, y se detiene si dos traen el mismo id), así que un lugar nuevo es un archivo nuevo: no se toca el motor. La ficha es un diccionario:

| Clave | Obligatoria | Qué es |
|---|---|---|
| `base` | sí | la altura del cuerpo (m); la usan la sombra y el orden de dibujo |
| `dibujar(e, pts, h)` | sí | dibuja el edificio sobre la vista (usa `motor.d`, `motor.P`, `motor.draw_prism`…) |
| `top` | si no hay `escena` | la altura total, para `scene.json` |
| `parts(pts)` | no | los prismas extra (`{"p", "z0", "z1", "w"}`) para la sombra y `scene.json` |
| `sombra(pts)` | no | proyecta una sombra más, además de la del cuerpo |
| `escena(b, pts)` | no | arma a mano su entrada de `scene.json` (en vez de `top`/`base`/`parts`) |
| `sitio` | no | `True` si en OSM no es `building` (un sitio arqueológico, por ejemplo) |
| `preparar(e, pts)` | no | devuelve `(e, cx, cy)`: cambia sus etiquetas y el punto por el que se ordena |
| `fuera(e)` | no | un polígono del mundo donde no van árboles ni senderos |

En `scene.json` el motor marca con `"src": "mano"`, después de `escena`, lo que tiene ficha y no va a la altura de OSM (`"est": true`, que `escena` puede poner): la tarjeta del visor dice entonces que la altura es la del dibujo, no la de la tabla. Si OSM trae la altura, el dibujo la sigue y la tarjeta la da como de OSM, sin marca; si es de GEM-15 (las torres del malecón), se queda con `"src": "gem15"`.

Los módulos hacen `import motor` y usan `motor.X` solo dentro de las funciones: al importarse, el motor todavía no terminó de cargar. Las relaciones van con `"r<id>"` (`motor.ficha(e)` busca la ficha de un elemento). El estadio, que usa partes de OSM y cambia el orden de dibujo, no es una ficha: el motor llama a `estadio_nacional` por nombre en cada punto donde hace falta, y todo es un no-op si el estadio no está en el mapa.

### `tiles/manifest.json`

Ejemplo:

```jsonc
{"build": 1763..., "views": [ /* el view.json completo de cada vista */ ],
 "mesh": "mesh.bin", "start": /* start_world de la vista 0 */}
```

Si está dibujada la [maqueta de fondo](visor.md#maqueta-de-fondo), lleva además `"maqueta": {"file": "maqueta/maqueta.json", "build": …}` (lo pone `maqueta.colgar()`) y `"contornos": {"file": "contornos.json", "build": …}` (lo pone `contornos.py`). Los dos los vuelve a poner `render.py --all` al rehacer el manifiesto. Al publicar, `maqueta` pasa a `"root": "m/<build>/"` y `contornos` a `"blob": "c/<sha256>.json"`.

`build` es un timestamp. En `tiles/` el visor lo agrega a las URL como `?b=<build>`: al regenerar, el navegador baja todo de nuevo en vez de usar lo que tiene en caché.

Al publicar, `publish.py` agrega un campo `"blob": "c/<sha256>.webp"` a cada imagen del manifiesto (y `"mesh_blob": "c/<sha256>.bin"` para cada `mesh.bin`), y el visor los pide así desde la raíz del bucket, sin `?b=`, porque su nombre es su contenido. Ver [operacion.md](operacion.md#publicación-por-contenido).

### `tiles/scene.json`

Es la escena «semántica» en metros: polígonos de edificios con su altura, parques, calles con su ancho y sentido, senderos y árboles. El visor la usa para saber qué hay bajo el cursor, dibujar el contorno neón y mover autos y peatones. El formato está en [datos-osm.md](datos-osm.md#formato-de-scenejson).

### `index.html`

Tiene el HTML, el CSS y el núcleo del JS (unas 1340 líneas: carga, cámara, pintado y gestos); la escena viva, la selección y la ficha, los lugares y el buscador, el mar, las piletas, el partido, caminar, día y noche, la garúa y el clima, las muestras, la proyección y el estado compartido están en módulos aparte, en `visor/` (ver [visor.md](visor.md)). Tiene dos canvas:

- `#map`: las imágenes del mapa. Se redibuja solo cuando algo cambia (mover, hacer zoom o girar).
- `#fx`: la capa viva (selección, autos, gente, gatos). Se redibuja en cada `requestAnimationFrame` mientras la animación está prendida.

Los detalles están en [visor.md](visor.md).

## Por qué no se usa un motor 3D tradicional

El resultado final son imágenes pre-dibujadas en pixel art, como en Tiny Las Vegas. En las 8 vistas fijas el navegador solo pinta bitmaps en Canvas 2D: anda rápido en cualquier equipo y el estilo queda exacto. Para girar entre vistas sin pre-renderizar 64 cuadros intermedios, `visor/giro3d.js` usa WebGL 2 con una malla 3D de alturas (`mesh.bin`, generada por `malla3d.py`) que proyecta y mezcla las dos vistas vecinas en la GPU (con respaldo en Canvas 2D si no hay WebGL 2). Lo interactivo (clic y animación) se calcula con la misma proyección sobre `scene.json`.

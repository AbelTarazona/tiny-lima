# Render por zonas (propuesta)

Estado: **pieza 1 (publicar por contenido) implementada** en `publish.py` e `index.html`, y documentada en [operacion.md](operacion.md#publicación-por-contenido); todavía no se publicó ningún build así. La pieza 2 sigue como propuesta. Todo lo que dice "medido" se probó con copias de `render.py` en una carpeta aparte; el repositorio y `tiles/` no se tocaron. Los scripts de la prueba están en la carpeta de notas de la sesión (`render-incremental/scripts/`), y abajo se explica cada uno.

Ya hay atajos para probar: `--preview <id>` dibuja un recorte alrededor de un edificio sin tocar `tiles/`, y el commit 5ea4d46 hizo el render ~2.6× más rápido. Pero publicar exige un build entero.

Hoy, cualquier cambio en el mapa (un edificio, una altura, un color) obliga a correr `render.py --all`. Eso son ~6.5–7 min (382 s medidos en el lote) y ~202 MB que `publish.py` sube a una carpeta nueva del bucket. La idea es rehacer y subir solo lo que el cambio toca, con un resultado **idéntico píxel a píxel** al render completo.

> Nota del 18 nov 2026: después de sumar el contorno oscuro de las siluetas, los objetos de azotea, los grupos de árboles y los autos estacionados, `--all` pesa ~238 MB y tardó entre 424 y 776 s en cuatro corridas, según la carga de la máquina. No hay una medición de antes en las mismas condiciones, así que no se sabe cuánto de eso es el cambio. Una parte conocida: el descarte de autos mal ordenados (`_misordered`) cuesta ~3.4 s por proceso. Las cifras de abajo son las de la medición original.

## Lo que se midió primero

### Dónde se va el tiempo de una vista (h45 sola, ~19 s)

| Fase | Tiempo |
|---|---|
| Preparación: datos y relieve 0.4 s, mar 0.4 s, `solve_way_z` 0.9 s, campo de la quebrada 1.4 s, celdas de la quebrada 3.1 s, puentes, áreas, edificios y árboles 0.9 s | ~7 s |
| `slab_sides` | 0.1 s |
| Suelo L y U (`paint_ground`, incluye todas las sombras) | 2.1 + 2.6 s |
| Máscaras, lista `low` (acantilado, rampas, quebrada, muros, edificios bajos) y pegado de U | 1.6 s |
| Edificios y árboles de la meseta (`objects`) | 1.8 s |
| Salida: codificar los 36 cuadros, preview | 4.0 s |

Unos 6 s de la preparación salen iguales en los 72 procesos de `--all`: son ~430 de ~1584 s de CPU (~27 %).

### Codificación

Los codificadores son deterministas: el mismo lienzo da el mismo archivo, byte a byte.

| Salida | Tiempo | ¿Idéntico al re-codificar? |
|---|---|---|
| 36 cuadros sin pérdida de una vista fija (method=4) | 3.8 s | 36/36 |
| 36 partes sin pérdida de un cuadro de giro (method=1) | 2.6 s | 36/36 |
| `m{h}.webp` (LANCZOS ×0.5 + WebP q75, method=6) | 0.3 + 1.5 s | sí (755 kB) |
| `out/preview_h{h}.png` | 0.3 s | — |

**Consecuencia importante:** después de un render completo, los cuadros que el cambio no tocó salen **iguales byte a byte** a los del build anterior. Se comprobó con renders completos de h45 y m15 sobre dos copias de los datos con cambios:

| Cambio | Vista h45 | Giro m15 |
|---|---|---|
| Un edificio a 80 m y otro borrado | 4 de 36 cuadros distintos, 32 iguales byte a byte | `m15.webp` y 1 de 36 partes distintos, 35 iguales |
| Un edificio borrado junto a la quebrada (cambia el terreno) | 1 de 36 distinto, 35 iguales | — |

## Cómo funciona

Son dos piezas que se pueden hacer por separado: **publicar por contenido** (ahorra subida) y **rehacer por zonas** (ahorra tiempo de render).

### 1. Publicar por contenido (ahorra subida, no toca `render.py`) — implementada

Como los archivos iguales salen iguales byte a byte, alcanza con que `publish.py` los nombre por su hash:

- Cada imagen se sube una sola vez a `c/<sha256>.webp`, en la raíz del bucket y compartida entre builds. Si ese nombre ya está en el bucket, no se sube. Ese nombre nunca cambia de contenido, así que la caché `immutable` de un año sigue siendo correcta.
- `<build>/manifest.json` y `<build>/scene.json` se siguen subiendo por build. El manifiesto publicado agrega a cada imagen un campo `"blob": "c/<sha>.webp"`. `tiles/` en local no cambia de forma: el visor local sigue leyendo `tiles/h45/1_2.webp`.
- `index.html`: si la imagen trae `blob`, la URL se arma desde la raíz del bucket (la base sin `<build>/`) y sin `?b=`, porque el nombre ya es la versión.

Al implementarlo cambió una cosa respecto de la idea inicial de reemplazar `file` por `c/<sha>.webp`: el visor usa `file` como clave del cuadro (qué cuadros ya pidió, cuál reemplazar), y en `h0`, `h90`, `h180` y `h270` hay 4 cuadros idénticos por vista. Con `file` reescrito, esos cuadros compartirían clave y quedarían huecos. Por eso `file` queda igual y el blob va aparte. De 2656 imágenes, 2370 son distintas.
- Para volver atrás, igual que hoy: `publish.json` apunta a un `<build>/manifest.json` anterior, y sus blobs siguen en `c/`.
- `--prune` pasa a ser por marcado: se conservan los blobs que nombran los manifiestos que quedan (los dos últimos builds, el actual y el que apunta `publish.json` en `origin/main`). Los demás se borran. Si no se puede leer uno de esos manifiestos o no se sabe el build de `origin/main`, no se borra nada.
- `--check` y la comprobación de la dirección pública siguen igual, pero leen el manifiesto reescrito.

La transición:

- El `index.html` nuevo tiene que estar publicado **antes** del primer `publish.json` que apunte a un manifiesto con `c/`. Un visor viejo armaría `<build>/h45/c/<sha>.webp?b=…` y se quedaría sin imágenes.
- La primera subida por contenido vuelve a subir todo (~200 MB), una sola vez.
- Las carpetas `<build>/` viejas, las de antes del cambio, se pueden dejar hasta que `publish.json` ya no apunte a ninguna. Después el prune por marcado las borra como cualquier build que no se conserva.
- Esto se suma a lo que dejó la prueba de R2 (en la carpeta de notas, `prueba-r2-hallazgos.md`): ya proponía que `--prune` conserve el build de `origin/main` y subir `scene.json` y `manifest.json` con gzip (1.3 MB → 0.36 MB y 0.25 MB → 0.02 MB).

Con esto, un cambio típico sube ~55–65 MB en vez de ~202 MB, aun con `render.py --all` tal como está. Los tamaños son los de la prueba "un edificio a 80 m y otro borrado", llevados a los 72 rumbos:

| Qué | Tamaño |
|---|---|
| Los 64 `m{h}.webp`: el mapa entero reducido, así que cualquier cambio visible cambia los 64 | ~43 MB (el piso) |
| Cuadros de vistas fijas tocados: 4 de ~55–75 kB por vista × 8 | ~2 MB |
| Partes de giro tocadas: 1–2 de ~150 kB por rumbo × 64 | ~10–19 MB |
| `scene.json` + `manifest.json` | ~1.6 MB |

Para bajar el piso de 43 MB habría que partir `m{h}.webp` en piezas (el recorte va después de reducir, así que no deja costuras). A cambio, el visor tendría que pedir más archivos al girar, así que queda como opcional.

### 2. Rehacer por zonas (ahorra tiempo de render)

Lo que está **probado** (ver "Resultados") es: la traza por objeto con dos renders completos, la predicción de cuadros a partir de ella, y rehacer cuadros anclados con descarte. Lo que sigue marcado *(diseño)* no se probó.

**a) Traza por objeto.** Durante el render de cada rumbo se anota, para cada edificio (`b<id>`) y cada árbol (`t<id>`), la caja en pantalla de todo lo que dibuja: cuerpo, techo y sombra. Para eso se envuelve `P()` y se fija la clave en los tres bucles que dibujan objetos: las sombras en `paint_ground`, `low` y `objects`. La traza se guarda en `cache/trace/h{h}.json` (~0.4 MB por rumbo; ~0.7 MB con las celdas de la quebrada).

**b) Qué objetos cambiaron** *(diseño)*. En la prueba se compararon las trazas completas de las dos versiones. En el modo incremental eso costaría un render completo, así que se compara un paso antes, con la **preparación sin girar**:

- la lista de edificios (id, puntos, altura, color, nivel, partes), la de árboles (incluidos los que se generan dentro de las áreas verdes, porque se colocan según los anteriores) y las demás capas: calles, áreas, puentes;
- un hash por estructura del terreno: `QB`, `QCELLS`, `QWALLS`, `WAY_Z`, `SEA_D`, `BLD_Z`, `TREE_Z` y `ZANJA_BLDS`;
- un hash del **código** (`render.py`, `opciones.py`, `motor.py`, `zonas.py` y `lugares/` enteros), de la paleta y de las versiones de Pillow y numpy.

Los objetos distintos, nuevos o borrados son los "cambiados". En cada rumbo se dibujan solo esos, con la traza encendida y sin lienzo de verdad, para tener su caja nueva. La vieja sale de la traza guardada.

**c) Qué cuadros se rehacen.**

| Diferencia | Qué se rehace |
|---|---|
| Objetos cambiados | Los cuadros que cortan la unión de su caja vieja y su caja nueva, más 8 px (las copas y las elipses de Pillow se pasan un poco) y el sangrado de cada cuadro (+1 px vistas fijas, +2 px partes de giro). **Probado** con un cambio de altura y dos borrados. |
| Hash de una estructura del terreno distinto | *(diseño, un solo caso probado)* Se comparan sus elementos como objetos: celdas de la quebrada, muros, alturas de calles. Se rehace la caja proyectada de lo que cambió. Si queda algo que no se puede ubicar, se rehace la vista entera. |
| Calles, áreas, código, paleta, versiones de Pillow o numpy, `BBOX`, `building_height()` | Todo, como hoy (`--all`). Calles y áreas se podrían tratar como objetos más adelante. |

`building_height()` y las alturas de GEM-15 no hace falta tratarlas aparte: la altura entra en los datos del edificio, así que un edificio cuya altura cambió aparece como objeto cambiado. Si cambia la función misma, cambia el hash del código y se rehace todo.

No se probaron: un objeto **agregado**, un cambio solo de color (misma caja), un cambio de árbol, ni un cambio de calle.

**d) Rehacer un cuadro aislado.** Se dibuja un lienzo **anclado en (0,0)**, con las mismas coordenadas de pantalla que la vista entera pero cortado a la derecha y abajo en el borde del cuadro, y después se recorta. Se descartan los objetos cuya caja (de la traza) no corta el cuadro. Esto es lo que da la exactitud: Pillow **no** dibuja igual un polígono o una elipse si se corre el origen (redondeo en coma flotante; ~0.25 % de los polígonos cambian algún píxel). Por eso un lienzo chico con el origen movido da diferencias de 11–20 px por vista. Con el lienzo anclado, las coordenadas son las mismas y el resultado es exacto.

**e) Rearmar las salidas.**

- Vistas fijas: se re-codifican solo los cuadros tocados.
- Giro: se re-codifican las partes tocadas. `m{h}.webp` sale del lienzo entero, así que se arma pegando los cuadros nuevos sobre los viejos (decodificados de las partes sin pérdida) y se re-codifica: 1.8 s por rumbo.
- `scene.json` se rehace siempre. Es global y sale de h0, son ~1.3 MB y no vale la pena partirlo.
- `manifest.json` se rehace siempre, con `build` nuevo.

**f) Caché de la preparación** *(diseño)*. El relieve, el mar (`SEA_D`), `solve_way_z` y el campo y las celdas de la quebrada se calculan con `to_w`, en metros **sin girar**. Las celdas se giran recién al dibujar (`qcell_px`). Esos ~6 s no dependen del rumbo: los hashes de las ocho estructuras del terreno salen iguales en h15, h45 y h200. Lo que sí se gira es lo que pasa por `to_m`/`rot`: edificios, árboles, calles y fichas (~1 s). `--all` haría la parte sin girar una vez en el proceso principal y se la pasaría a los 72 procesos como `cache/prep.pickle`. Si el cambio toca el terreno, se recalcula una vez por corrida (~6 s), no por rumbo. Falta medir cuánto tarda cargar el pickle.

## Resultados de la prueba

| Prueba | Resultado |
|---|---|
| 36 cuadros de h45 rehechos uno por uno, anclados, contra la vista entera | **0 px distintos** |
| 36 partes de m15, ídem | **0 px distintos** |
| Lo mismo con el origen corrido en vez de anclado (margen 8 px) | 20 px en 7 cuadros (h45) y 11 px en 6 (m15): **no sirve** |
| Predicción por traza, cambio "un edificio a 80 m y otro borrado" | Predice h45 {1_2, 1_3, 2_2, 2_3} y m15 {2_3}: **exactamente** los que cambian en el render completo. Rehechos solos, son idénticos al completo (0 px). |
| Predicción, edificio borrado junto a la quebrada | Cambian los hashes de `QB` y `QCELLS`. El único cuadro distinto (2_3, 1164 px) cae dentro de la caja del edificio +8 px. |
| Un cuadro rehecho con descarte por traza (`render_fast`) | 0 px distintos |
| Un cuadro anclado (2600,1100, 1039×434) en **los 72 rumbos**, h0 incluido, contra el render completo | **0 px distintos** en 72/72 |
| Dos renders completos separados de los mismos datos (h45 y m15) | 73/73 archivos **iguales byte a byte** |
| Hashes del terreno en h15, h45 y h200 | iguales: el terreno no depende del rumbo |

### Tiempos

Un cuadro anclado, **sin** descarte ni caché, sale en 10.9 / 11.8 / 14.5 s (arriba a la izquierda, centro, abajo a la derecha), contra 18.4 s la vista entera. Casi todo es la preparación y el suelo.

Con descarte por traza (cuadro del centro / abajo a la derecha):

| Fase | Centro | Abajo a la derecha |
|---|---|---|
| Preparación | 5.5 s | 5.5 s |
| `slab_sides` + leer la traza | 0.9 s | 1.1 s |
| Suelo L | 0.5 s | 2.2 s |
| Suelo U | 0.9 s | 2.1 s |
| Máscaras + `low` + pegado + meseta | 1.3 s | 1.6 s |

El suelo crece hacia abajo a la derecha porque con el lienzo anclado se texturiza todo lo que está arriba y a la izquierda del cuadro. Se puede recortar a la ventana del cuadro: hacer la textura y las sombras de numpy solo sobre la ventana, después de que PIL rasterice las máscaras ancladas.

### Lote de 72 rumbos (medido, 8 procesos, en la misma máquina)

| Qué | Pared |
|---|---|
| Render completo de los 72 rumbos (lo mismo que `--all` sin el manifiesto) | **382 s** |
| Un cuadro anclado por rumbo, **sin** descarte ni caché de la preparación | **245 s** (1.6×) |

Rehacer un solo cuadro por rumbo, tal cual, ahorra poco: casi todo el tiempo es la preparación y el suelo, que se pagan igual. En paralelo, cada proceso tarda ~2.2 veces lo que tarda solo, porque 8 procesos se reparten 6 núcleos.

### Estimación para un cambio típico (1–4 cuadros por rumbo)

Sale de los tiempos por fase de arriba, con el mismo factor 2.2 de paralelo, y suma 1.8 s por rumbo de giro para re-codificar `m{h}.webp`. **No está medida de punta a punta.**

| Escenario | Por rumbo (solo) | 72 rumbos (pared) | Frente a 382 s |
|---|---|---|---|
| Cuadros anclados con descarte por traza | ~9–12 s | ~200–230 s | ~1.7× |
| + preparación sin girar en caché (~6 s menos por rumbo) | ~3.5–6 s | ~100–130 s | ~3× |
| + suelo recortado a la ventana | ~2–4 s | ~70–100 s | ~4–5× |

La caché de la preparación es el paso que más rinde, y sirve también para el `--all` completo (~27 % de su CPU). El techo lo pone lo que se rehace siempre: el `m{h}.webp` de los 64 rumbos de giro y `scene.json`.

## Qué no conviene hacer por zonas

- `scene.json`: es global, sale de h0, y el visor lo usa para tocar y para la meseta 3D. Rehacerlo cuesta ~1 s.
- `m{h}.webp`: re-codificarlo es barato (1.8 s), pero lo que pesa es subirlo. Ver la pieza 1.
- Cualquier cambio de paleta, de código de dibujo, de `BBOX` (cambia `W`/`H`/`OX`/`OY` de todo) o de versión de Pillow o numpy: ahí se hace `--all`.
- Cambios de datos de OSM o de Overture: primero hay que seguir la regla de GEM-15 de `CLAUDE.md` (`overture.py` → `gem15.py`). Después el modo incremental los toma como objetos cambiados, porque las alturas entran en el hash de cada objeto.

## Archivos que se tocan

| Archivo | Cambio |
|---|---|
| `publish.py` | Subir a `c/<sha>.webp` lo que falte, agregar `blob` al manifiesto publicado y hacer `--prune` por marcado (pieza 1, hecho). |
| `index.html` | Armar la URL desde la raíz cuando la imagen trae `blob` (pieza 1, hecho). |
| `render.py` | Traza por objeto, hashes, `--incremental` (comparar trazas, lista de cuadros por rumbo), región anclada con descarte, caché de la preparación, rearmar `m{h}.webp` desde las partes (pieza 2). |
| `.gitignore` | `cache/`. |
| `docs/operacion.md`, `docs/arquitectura.md` | Los comandos nuevos y el formato del bucket. |

## Riesgos

- **Que la predicción se quede corta.** Si algo se dibuja fuera de `P()` o sin clave de objeto, el cambio no aparece en la traza. Mitigación: rehacer todo ante cualquier cambio que no sea de un objeto (tabla de arriba) y una verificación de muestra en `--incremental --verify`, que rehace también un cuadro **no** predicho por rumbo y comprueba que no cambió. Y cada tanto, un `--all` completo que compare contra el incremental.
- **Pillow cambia su rasterizado** en una versión nueva: por eso su versión entra al hash y obliga a `--all`.
- **Orden de pintado.** Descartar objetos filtra la lista ya ordenada, así que no cambia el orden de los que quedan. El criterio no es razonarlo: un cuadro rehecho tiene que ser idéntico al del `--all` con los mismos datos, y la prueba lo comprueba.
- **Acoplamiento con el terreno.** La quebrada usa los edificios cercanos como muros (`_quebrada_field`), así que un edificio puede cambiar el terreno lejos de su caja. La regla de comparar las estructuras del terreno lo cubre, y si no se puede ubicar, se rehace todo.
- **Bucket.** El prune por marcado tiene que leer **todos** los manifiestos guardados antes de borrar. Un error ahí rompe la vuelta atrás. Mirar el plan con `--dry-run --prune` primero. `--prune` borra solo después de que la subida terminó y se comprobó; para correrlo sin subir nada, se vuelve a correr `publish.py --prune` sobre un build ya publicado (no sube nada porque ya está todo).
- **Disco local.** `cache/` suma ~100–150 MB (trazas, preparación y los lienzos que hacen falta para rearmar `m{h}.webp`).

## Pasos para implementarla

1. **Publicar por contenido** (`publish.py` e `index.html`). **Hecho**, falta la primera publicación. Es independiente del render y da el ahorro de subida ya: ~202 → ~50–60 MB por cambio típico. Probar con `--dry-run` y `--check`, y con `?publicado` en local.
2. **Caché de la preparación.** Separar lo que depende del rumbo. Ahorra ~27 % de la CPU del `--all` y no cambia ningún píxel. Validar con `alltiles`/`tdiff` sobre las 72 vistas: 0 px.
3. **Traza, `--incremental` y región anclada con descarte.** Validar con la prueba de abajo, con al menos tres cambios: altura, borrado y uno junto a la quebrada.
4. **Recortar el suelo a la ventana del cuadro.** Es lo que lleva un rumbo de ~3.5–6 s a ~2–4 s.

## La prueba que la valida

Los scripts están en la carpeta de notas, en `render-incremental/scripts/`:

- `render_region.py` es `render.py` con `--region=x,y,w,h`. Con `REGION_ANCHOR=1`, dibuja el lienzo anclado y recorta.
- `mktrace.py` genera `render_trace.py`, que vuelca la traza por objeto y los hashes del terreno (`TRACE_OUT=...`).
- `mkfast.py` genera `render_fast.py`, que descarta por traza (`CULL_TRACE=...`) y cronometra por fase.
- `alltiles.py 45|motion:15 M PAR [r_c,...]` rehace cuadros sueltos como región y los compara contra la vista entera (`cmp.py`).
- `predict.py` lista los cuadros que predicen dos trazas (vieja y nueva). `tdiff.py` da los cuadros que cambian de verdad entre dos renders completos.
- `enc.py` mide la codificación y comprueba que es determinista. `batch.py tile|full 8` corre el lote de 72 rumbos. `verify72.py` compara el cuadro de cada rumbo contra el render completo y los bytes entre dos corridas.

El criterio de aceptación de `--incremental`:

1. Para cada cambio de prueba, los cuadros predichos ⊇ los cuadros que cambian en `tdiff`.
2. Los cuadros rehechos son **idénticos byte a byte** a los del `--all` con los mismos datos.
3. Los cuadros no rehechos son los del build anterior, y `tdiff` confirma que no cambiaron.

# El visor (`index.html`)

Es un solo archivo sin dependencias ni compilación. Si quieres cambiar algo, editas `index.html` y recargas.

## Capas

| Canvas | Qué dibuja | Cuándo se redibuja |
|---|---|---|
| `#map` | las imágenes del mapa (vista fija o cuadro de giro) | solo cuando cambia algo (`dirty`): mover, zoom, giro, llega una imagen |
| `#fx` | selección neón, autos, buses, peatones, gatos | en cada `requestAnimationFrame` mientras la animación está prendida |

Encima de los canvas está el efecto **maqueta** (tilt-shift): franjas arriba y abajo con `backdrop-filter: blur` (1.5 px y 4 px) más `saturate(1.35) contrast(1.06)` sobre el canvas. Es solo CSS y se prende o apaga con `M`.

## Carga perezosa

- Al abrir solo se baja `manifest.json`, los cuadros de la vista inicial que caen en pantalla y `scene.json`.
- Las vistas fijas también se piden por cuadros (`loadView`): solo los que caen en pantalla, con un margen de `VIEW_PAD = 0.3` alrededor para que al arrastrar los vecinos ya estén. Al arrastrar o cambiar el zoom, cada cuadro de pintado pide los que faltan.
- Si al arrastrar falta un cuadro, debajo se dibuja el cuadro de giro ya cargado más cercano, deformado al rumbo de la vista. Se ve un poco menos nítido unos instantes en vez de un hueco negro.
- Una vista fija cuenta como lista (`readyAt`, `viewReady`) cuando llegaron todos sus cuadros en pantalla. Si al moverse falta alguno, deja de estar lista hasta que llegue.
- Las otras vistas **se bajan recién al girar**, y solo los cuadros que están en pantalla.
- Todas las URL llevan `?b=<build>` del manifiesto para que el caché se invalide al regenerar.

## Giro fluido

Girar 45° pasa por los 8 cuadros intermedios (cada 5°), así que no se nota un cambio brusco de imagen.

| Constante | Valor | Uso |
|---|---|---|
| `DUR` | 520 ms | duración de la animación de giro |
| `WAIT` | 400 ms | espera máxima a que carguen los cuadros del arco antes de arrancar el giro igual |
| `FADE` | 180 ms | fundido de la vista final si llega tarde, sobre el último cuadro de giro |
| `ZMIN` / `ZMAX` | 0.15 / 4 | límites de zoom |

- El giro no arranca de inmediato: espera a que carguen los cuadros del arco, hasta `WAIT` ms como máximo, para no saltarse cuadros.
- Mientras gira se muestra el cuadro de 5° más cercano, **deformado** (`drawWarped`) hasta el ángulo exacto del momento. Así el movimiento es continuo y no va a saltos de 5°.
- Se pide **una** de las dos versiones de cada cuadro de giro. Si con el zoom actual el cuadro chico se vería estirado más de 1.5× (`wantHi()`), se piden solo las partes nítidas `m{h}_{r}_{c}.webp` que están en pantalla y el `m{h}.webp` chico no se baja. Si no, se baja solo el chico. Con el mapa ampliado, `wantHi()` ya es verdadero con el zoom inicial (depende del `dpr`).
- Un cuadro de giro cuenta como listo (`frameOk`) si tiene su versión chica o si llegaron todas sus partes nítidas en pantalla. Si se tiene algo de la otra versión (por ejemplo, la chica de un giro anterior con zoom bajo), se usa de relleno.
- Al llegar se muestra la vista PNG fija. Si esa vista todavía no estaba cargada, aparece con un fundido de `FADE` ms.

Medido en una ventana de 1024×768 con el zoom inicial (`dpr` 1.25 al abrir y 1 en el giro; en ambos casos son 30 partes nítidas):

| Qué | Antes (36 cuadros por vista) | Ahora |
|---|---|---|
| Al abrir | ~6.3 MB | **~2.5 MB** (4 cuadros, 1.5 MB, más `manifest.json` y `scene.json`) |
| Un giro de 45° | ~10.8 MB | **~3.3 MB**: 30 partes nítidas (~2.6 MB) y 6 cuadros de la vista nueva (~0.8 MB); ningún cuadro chico |
| Arrastrar media pantalla | 0 | ~0.7 MB (5 cuadros nuevos) |

Con el zoom alejado (`wantHi()` falso) un giro baja los 8 cuadros chicos (~3.8 MB) y ninguna parte nítida.

## Selección

- Al hacer clic se lanza un rayo que busca en la grilla espacial y prueba `rayPrism` en cada candidato. Los detalles están en [proyeccion.md](proyeccion.md#rayo-del-ojo-para-hacer-clic).
- El rayo parte del suelo de abajo (`LOW_Z`), así que también se puede hacer clic en lo que está en la Costa Verde: las playas, los edificios de abajo, la Rosa Náutica y los dos muelles. Si en ese punto se ve la meseta, lo de abajo se ignora.
- Si el punto cae en varios polígonos a la vez (el muelle sobre la playa, una pileta dentro de un parque), gana el de menor área.
- Al pasar el mouse sobre algo clickeable el cursor cambia a `pointer`.
- Lo seleccionado se rellena con un tono rosado y lleva un contorno **neón** (`NEON = 255,90,165`) que respeta la oclusión.
- La tarjeta muestra el nombre, la dirección, el tipo, la altura (con «estimada» si no viene de OSM), los pisos y las etiquetas útiles (horario, web, cocina…).
- Para cerrar: `Esc`, la × o un clic en lo mismo.

## Capa viva (animación)

Todo se genera en el navegador a partir de `scene.json`:

- **Autos**: entre 40 y 150 según el largo total de calles (`total / 75`). Recorren todas las calles con preferencia por las avenidas (`RANK`), van por su carril, respetan los sentidos únicos (`ow`) y doblan en las intersecciones del grafo.
- **Buses**: 7, en avenidas (`primary`, `secondary`, `trunk`, `busway`). Los del `busway` miden 18 m.
- **Peatones**: 110. El 70 % camina por los senderos de los parques y el resto por las veredas.
- **Altura**: cada nodo del grafo tiene su `z` (0 en la meseta, −55 abajo, intermedia en las bajadas). Los autos y la gente la interpolan al avanzar, así que bajan por las pistas del acantilado y circulan por el Circuito de Playas. A lo que está abajo se le borra la silueta de la meseta para que el borde lo tape bien al girar.
- **Gatos**: 10 en el Parque Kennedy (un guiño a los famosos gatos del parque). Pasean, se detienen y vuelven a andar.
- **De lejos**: cuando un metro mide menos de `TINY_PPM = 0.9` px en pantalla (`ISO_S · unit`, o sea con casi todo el mapa a la vista), la capa viva usa un dibujo simple. Los autos y buses se dibujan como una caja sin sombra, las personas como dos rayitas (pantalón y polo) y los gatos como un punto de 1 px. La oclusión se prueba solo en el centro de cada uno, con el rayo contra los prismas y un óvalo por árbol, en vez de borrar siluetas en un lienzo aparte. A ese tamaño se ve igual y cuesta ~15 veces menos.

Se prende y apaga con el botón **Animación** o con `A`. Si el sistema tiene `prefers-reduced-motion: reduce`, arranca **apagada**.

## Ganchos de prueba: `window.tinyLima`

Sirven para probar desde la consola o con automatización:

| Gancho | Para qué |
|---|---|
| `views`, `frames`, `view` | vistas fijas, cuadros de giro, vista actual |
| `rotate(dir)` | girar 45° (como Q/E) |
| `anim` | el giro en curso (`null` si está quieto) |
| `at(t)`, `finish()` | saltar a la fracción `t` (0–1) del giro; terminarlo ya |
| `wantHi()` | si con el zoom actual se piden las partes nítidas (y no el cuadro chico) |
| `setAnim(on)`, `step(seg)` | prender o apagar la capa viva; avanzar la simulación `seg` segundos a mano |
| `scene`, `cars`, `walkers`, `cats` | escena y agentes vivos |
| `sel`, `pick(x, y)`, `select(s)` | selección actual; seleccionar lo que hay en el punto de pantalla (x, y) en px CSS (devuelve el nombre); seleccionar un resultado de pick |
| `proj()` | proyector actual mundo → pantalla |
| `tinyPpm` | umbral del dibujo de lejos en px por metro (0 = siempre el dibujo completo, para comparar) |
| `paint()`, `outlines(on)`, `snapshot()` | forzar redibujo; ver los contornos de todo; PNG (dataURL) del mapa con la capa viva |

## Rendimiento medido

- Unos **100 fps** con la animación prendida (medido antes de ampliar el mapa; con el panel visible).
- `paint` de la capa viva, con el mapa ampliado (157 autos, 110 personas y 10 gatos): **~1 ms** con el zoom inicial (p95 ~2 ms) y **~2 ms** con todo el mapa a la vista en `ZMIN` (p95 ~2–3.5 ms) gracias al dibujo de lejos. Sin ese dibujo (`tinyPpm = 0`), en `ZMIN` se mide 23–31 ms con el panel oculto (antes ~10 ms con el panel visible).
- `#map` no se redibuja si nada cambió, así que con el mapa quieto solo cuesta `#fx`.

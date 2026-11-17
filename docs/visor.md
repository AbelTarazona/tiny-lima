# El visor (`index.html`)

Es un solo archivo sin dependencias ni compilación. Si quieres cambiar algo, editas `index.html` y recargas.

## Capas

| Canvas | Qué dibuja | Cuándo se redibuja |
|---|---|---|
| `#map` | las imágenes del mapa (vista fija o cuadro de giro) | solo cuando cambia algo (`dirty`): mover, zoom, giro, llega una imagen |
| `#fx` | olas y destellos del mar, selección neón, autos, buses, peatones, gatos, surfistas | en cada `requestAnimationFrame` mientras la animación está prendida |
| `#tint` | un `div` de un solo color con `mix-blend-mode: multiply`: el tinte del día y la noche | al cambiar la hora (solo cambia su color CSS) |
| `#glow` | ventanas encendidas y faroles (luz de noche fija) | solo al cambiar la vista o el paso de ventanas; en el resto se mueve con un `transform` CSS (ver [Día y noche](#día-y-noche)) |
| `#beam` | faros, luces traseras, conos de luz de autos y buses, ventanas de los buses, y la selección encima | en cada cuadro, solo de noche |

Encima de los canvas está el efecto **maqueta** (tilt-shift): franjas arriba y abajo con `backdrop-filter: blur` (1.5 px y 4 px) más `saturate(1.35) contrast(1.06)` sobre el canvas. Es solo CSS y se prende o apaga con `M`.

## Carga perezosa

- Al abrir solo se baja `manifest.json`, los cuadros de la vista inicial que caen en pantalla y `scene.json`.
- Las vistas fijas también se piden por cuadros (`loadView`): solo los que caen en pantalla, con un margen de `VIEW_PAD = 0.3` alrededor para que al arrastrar los vecinos ya estén. Al arrastrar o cambiar el zoom, cada cuadro de pintado pide los que faltan.
- Si al arrastrar falta un cuadro, debajo se dibuja el cuadro de giro ya cargado más cercano, deformado al rumbo de la vista. Se ve un poco menos nítido unos instantes en vez de un hueco negro.
- Una vista fija cuenta como lista (`readyAt`, `viewReady`) cuando llegaron todos sus cuadros en pantalla. Si al moverse falta alguno, deja de estar lista hasta que llegue.
- Las otras vistas **se bajan recién al girar**, y solo los cuadros que están en pantalla.

### Cuando algo no carga

- **De dónde lee**: si hay `publish.json` (y no es `localhost` sin `?publicado`), lee `publish.json` (un fallo que no sea 404 se reintenta una vez) y prueba la base publicada dos veces, con 15 s de espera cada una; si no responde, usa la carpeta `tiles/` de al lado y lo avisa. Si tampoco hay `tiles/`, muestra un aviso en el centro con el botón **Reintentar** (en un clon nuevo, además, el enlace a `?publicado`) en vez de quedarse en negro.
- **Imágenes**: una imagen que falla (por ejemplo un `429` del bucket) se vuelve a pedir a los ~0.8, 2.5 y 6 s (`RETRY` en `getImg`). El primer fallo ya cuenta como "resuelta" para que un giro no se quede esperando; cuando el reintento llega, se pinta. Si falla las cuatro veces sale el aviso chico «Algunas imágenes del mapa no cargaron» con **Reintentar**.
- **`scene.json`**: se reintenta una vez a los 2 s; si no llega, el mapa se ve pero sin autos ni fichas, y lo dice.
- El `manifest.json` de la base publicada se guarda en la caché del navegador (su dirección cambia con cada build); el de `tiles/` local se pide siempre de nuevo.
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
- Al llegar se muestra la vista fija, ampliada ×2 sin suavizar (`scale` en `view.json`). Si esa vista todavía no estaba cargada, aparece con un fundido de `FADE` ms.

Medido en una ventana de 1024×768 con el zoom inicial (`dpr` 1.25 al abrir y 1 en el giro; en ambos casos son 30 partes nítidas):

| Qué | Antes (36 cuadros por vista) | Ahora |
|---|---|---|
| Al abrir | ~6.3 MB | **~2.5 MB** (4 cuadros, 1.5 MB, más `manifest.json` y `scene.json`) |
| Un giro de 45° | ~10.8 MB | **~3.3 MB**: 30 partes nítidas (~2.6 MB) y 6 cuadros de la vista nueva (~0.8 MB); ningún cuadro chico |
| Arrastrar media pantalla | 0 | ~0.7 MB (5 cuadros nuevos) |

Esa tabla es de cuando las vistas fijas eran PNG ya ampliados. Con las vistas en WebP sin pérdida y el dibujo base solo cambia el peso de los cuadros de vista; las partes nítidas del giro son las mismas. Medido en otra ventana (1024 × 768, `dpr` 1.25), así que los totales no se comparan con la tabla: al abrir **~2.2 MB** (6 cuadros, 0.7 MB, más `manifest.json` y `scene.json`) y un giro de 45° **~2.3 MB** (20 partes nítidas, ~2.0 MB, y 6 cuadros de la vista nueva, ~0.3 MB). Lo comparable: esos mismos 6 cuadros de `h0` pesaban 2.3 MB en PNG, y la vista `h45` entera pasó de 5.6 MB a 2.1 MB. Cada cuadro de vista decodificado ocupa ~3.5 MB de memoria en vez de ~14 MB (calculado por sus dimensiones, no medido en el navegador).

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
- **Mar**: olas que llegan a la orilla y rompen en espuma, más destellos del sol mar adentro. Salen de `terrain.sea` en `scene.json` (ver [datos-osm.md](datos-osm.md#formato-de-scenejson)). Cada ~8 m de la orilla hay un «carril» con su normal hacia el mar. Por cada carril pasan 3 crestas a la vez, que tardan `SEA_PERIOD = 13` s en llegar desde 90 m (o menos, si un muelle o la otra orilla están más cerca). La fase cambia despacio a lo largo de la costa para que las olas no lleguen todas paralelas. La línea cambia de color al acercarse (mar de fondo, rompiente, espuma, espuma que se apaga) y se corta a tramos que cambian en cada ola. En una esquina de la costa la ola se corta en vez de doblarse sobre sí misma. Todo está en metros del mundo a `z = LOW_Z` y se proyecta con `P`, así que sigue la costa en las 8 vistas y en los cuadros del giro. Si la meseta, un edificio o un árbol tapa un punto, ese punto no se dibuja; se prueba con `hiddenTiny` y se guarda por rumbo. Los 150 destellos son puntos fijos que brillan un instante de vez en cuando.
- **Surfistas**: 16, repartidos en las playas de la Costa Verde que OSM marca con `sport=surfing` (más Waikiki): Makaha, Waikiki, La Pampilla, Redondo y Punta Roquitas. Tienen tabla de color y traje oscuro. Esperan sentados en la tabla a 48–66 m de la orilla, mirando al mar y meciéndose. Cuando les pasa una ola por su sitio la toman (45 %) o la dejan pasar. Al correrla van de pie, de costado, con la cresta hacia la orilla y avanzando a lo largo de ella, con espuma y estela. Al final se echan en la tabla y reman mar adentro, con salpicaduras, hasta volver a su sitio. Se tapan con el mismo `moverBox` / `occluders` que los autos. Al hacer click se ve la ficha «Surfista» (playa, si espera, rema o corre la ola, y el largo de la tabla).
- **De lejos**: cuando un metro mide menos de `TINY_PPM = 0.9` px en pantalla (`ISO_S · unit`, o sea con casi todo el mapa a la vista), la capa viva usa un dibujo simple. Los autos y buses se dibujan como una caja sin sombra, las personas como dos rayitas (pantalón y polo), los gatos como un punto de 1 px y los surfistas como la raya de la tabla (con una rayita encima si están sentados o de pie). Las olas se dibujan igual pero más tenues. La oclusión se prueba solo en el centro de cada uno, con el rayo contra los prismas y un óvalo por árbol, en vez de borrar siluetas en un lienzo aparte. A ese tamaño se ve igual y cuesta ~15 veces menos.

Se prende y apaga con el botón **Animación** o con `A`. El reloj del mar (`seaT`) solo avanza con la animación prendida: apagada, las olas y los surfistas se quedan quietos. Si el sistema tiene `prefers-reduced-motion: reduce`, arranca **apagada**.

## Día y noche

El botón de la hora (arriba, junto a **Maqueta**; muestra p. ej. «Día 15:00») abre un panel con cuatro modos y un deslizador:

| Modo | Qué hace |
|---|---|
| **Ciclo** (`auto`) | el tiempo pasa solo: un día entero cada `DAY_SEC = 240` s. Arranca a las 15:00 |
| **Día** / **Noche** | hora fija: 12:00 o 22:00 |
| **Lima** | la hora real de Lima (UTC−5, sin horario de verano) |
| Deslizador **Hora** | fija la hora a mano (pasos de 15 min); el modo pasa a `fija` |

`N` pasa de un modo al siguiente (Ciclo → Día → Noche → Lima → Ciclo). Con la **Animación** apagada (o con `prefers-reduced-motion`) el ciclo no avanza: la hora se queda quieta.

Cómo se dibuja, sin regenerar ni redibujar los cuadros del mapa:

- **Tinte**: `lightAt(h)` interpola claves por hora (`TINT`, `LEVEL`, `WINF`): amanecer rosado 5:00–7:30, día sin tinte, atardecer cálido 16:30–18:30 y azul oscuro de 19:30 a 5:00. El color va a `#tint`, que multiplica todo lo de abajo. De día `#tint`, `#glow` y `#beam` quedan en `display: none`.
- **Ventanas** (`prepWindows`): por edificio, puntos repartidos en las caras de su prisma (cada ~3.2 m de ancho y uno por piso de 3 m, sin la planta baja en los de 7 m o más), ordenados por un hash fijo. En los edificios con partes (`x`) también llevan ventanas las partes marcadas con `w` (la torre del Marriott); las puntas (`apex`) y las partes de 4 m o menos no. A cada hora se prende la fracción `win` de la lista (12–50 % según la hora), así que las mismas ventanas quedan prendidas y no parpadean. `win` va en pasos de 5 % para que el caché de `#glow` no se rehaga a cada rato.
- **Faroles** (`prepNight`): cada 30 m a los dos lados de las calles y cada 22 m en los senderos de los parques (incluidos los del malecón), sin repetir en una grilla de 9 m y sin caer dentro de un edificio. Unos 2 900 en total; se calculan una vez la primera noche (~130 ms).
- **Oclusión**: `#glow` se pinta como el mapa, de atrás hacia adelante. Primero lo de abajo (Costa Verde), luego se borra la silueta de la meseta (`PLAT`), después lo de arriba. Antes de cada edificio se borran su techo y sus caras visibles (`destination-out`), y de cerca también la copa de los árboles; así una luz detrás de un edificio queda tapada en las 8 vistas y en cada cuadro del giro (todo sale del proyector `P`). En `#beam` los faros y conos usan el mismo rayo que la capa viva de lejos (`hiddenTiny`), con el cono más corto si su punta queda tapada.
- **Caché de `#glow`**: se pinta con un margen del 18 % alrededor de la pantalla. Al arrastrar o hacer zoom (escala entre 0.7 y 1.45) solo se mueve con un `transform` CSS, y se vuelve a pintar 250 ms después de que el zoom se detiene, al salir del margen, al cambiar el paso de ventanas o en cada cuadro de un giro. Si pintarlo costó más de 12 ms, durante el giro se oculta y aparece al llegar.
- **De lejos** (`TINY_PPM`): las ventanas se dibujan como puntitos de 1 px, los faroles como un brillo chico (`FARL`) y los autos y buses con un solo punto de luz y sin cono; no se borran los árboles.
- `snapshot()` incluye el tinte y las luces.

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
| `scene`, `cars`, `walkers`, `cats`, `surfers` | escena y agentes vivos (cada surfista tiene `state`: `wait`, `paddle` o `ride`) |
| `seaT`, `sea()` | reloj del mar en segundos; los carriles de olas y los destellos ya preparados (`tr`, `glint`) |
| `sel`, `pick(x, y)`, `select(s)` | selección actual; seleccionar lo que hay en el punto de pantalla (x, y) en px CSS (devuelve el nombre); seleccionar un resultado de pick |
| `proj()` | proyector actual mundo → pantalla |
| `tinyPpm` | umbral del dibujo de lejos en px por metro (0 = siempre el dibujo completo, para comparar) |
| `paint()`, `outlines(on)`, `snapshot()` | forzar redibujo; ver los contornos de todo; PNG (dataURL) del mapa con la capa viva |
| `hour`, `setHour(h)` | hora actual (0–24); fijar la hora `h` y pintar (si el modo era `auto` sigue avanzando desde ahí, si no pasa a `fija`). `hour = h` hace lo mismo sin pintar |
| `nightMode`, `setNight(m)` | modo de la hora: `auto`, `dia`, `noche`, `lima` o `fija`; cambiarlo y pintar |
| `lightAt(h)` | la luz a la hora `h`: `{ tint: [r, g, b], level, win }` |
| `night` | datos de la noche: `lamps` (faroles), `glowMs` (lo que costó el último pintado de `#glow`), `glowScale` |

## Rendimiento medido

- Unos **100 fps** con la animación prendida (medido antes de ampliar el mapa; con el panel visible).
- `paint` de la capa viva, con el mapa ampliado (157 autos, 110 personas y 10 gatos): **~1 ms** con el zoom inicial (p95 ~2 ms) y **~2 ms** con todo el mapa a la vista en `ZMIN` (p95 ~2–3.5 ms) gracias al dibujo de lejos. Sin ese dibujo (`tinyPpm = 0`), en `ZMIN` se mide 23–31 ms con el panel oculto (antes ~10 ms con el panel visible).
- Con el mar vivo y los 16 surfistas, `paint` sube ~0.1–0.2 ms. Mediana de 3 tandas de 120 cuadros a 1024×768 con el panel oculto, antes → después: zoom inicial 1.1 → 1.3 ms (p95 ~2–2.4 ms), `ZMIN` 1.9 → 2.0 ms (p95 ~3.5 ms) y de cerca en la costa (z = 1) 0.8 → 0.9 ms. Lo que más cuesta es probar si un punto del mar se ve. Eso se guarda por rumbo, pero durante el giro el rumbo cambia en cada cuadro y se vuelve a probar todo. Aun así, girando en `ZMIN` con la costa centrada (240 cuadros con `at(t)`, ~520 puntos de ola en pantalla), `paint` da 1.0–1.2 ms (p95 1.2–2.4 ms), contra 1.3–2.0 ms en HEAD: la diferencia queda dentro del ruido.
- `#map` no se redibuja si nada cambió, así que con el mapa quieto solo cuesta `#fx`.
- **Día y noche** (1024×768, `dpr` 1.25, 157 autos; mediana / p95 de `paint`):

  | Zoom | Antes | De día | De noche (caché) | Atardecer 18:15 | De noche, repintando `#glow` |
  |---|---|---|---|---|---|
  | inicial (0.75) | 1.9 / 2.4 ms | 1.1 / 2.2 ms | 1.2 / 2.0 ms | 1.2 / 2.0 ms | 6.2 / 9.4 ms |
  | `ZMIN` (0.15) | 1.9 / 3.0 ms | 2.0 / 3.3 ms | 2.7 / 9.8 ms | 3.7 / 4.2 ms | 30 / 93 ms |

  De día no cuesta nada extra. De noche el caso común (caché) sube menos de 1 ms. Repintar `#glow` cuesta ~6 ms de cerca y ~21 ms de lejos (unas 5 600 luces), con algún pico mayor la primera vez en un zoom nuevo; solo pasa al soltar el zoom, al salir del margen, cuando cambia el paso de ventanas o durante un giro. `paint` no mide la composición de las tres capas nuevas, que hace el navegador.

# El visor (`index.html`)

No tiene dependencias ni compilación. Si quieres cambiar algo, editas el archivo y recargas.

El HTML, el CSS y el núcleo del JS están en `index.html`, en un `<script type="module">`. Lo que ya se separó vive en `visor/`, como módulos nativos del navegador que `index.html` importa:

| Módulo | Qué tiene |
|---|---|
| `visor/proyeccion.js` | El álgebra de la proyección (las fórmulas de [proyeccion.md](proyeccion.md)). No lee estado. |
| `visor/idioma.js` | El idioma elegido (`EN`) y `T(es, en)`. |
| `visor/util.js` | Utilidades puras: `rgb`, `rnd`, `hash01`, `inPoly`, `lift`, y sortear con pesos (`pickW`, `sampler`). |
| `visor/lienzos.js` | Los canvas `#map` y `#fx`, el color de selección, `filo()` y `$(id)`. |
| `visor/estado.js` | Estado que cruza entre módulos: `dpr`, `ISO_S`, `ISO_SZ`, `LOW_Z`, `TINY_PPM`, `animOn`, `sel`, el giro y el vuelo en curso (`anim`, `vuelo`), lo último pintado (`shown`, `lastLive`) la escena (`scene`, `PLAT`, `metroSt`) y la vista elegida (`cur`). |
| `visor/mar.js`, `visor/piletas.js`, `visor/partido.js` | El mar con sus surfistas, las piletas y el partido del Estadio Nacional. |
| `visor/parapentes.js` | Los parapentes que planean sobre el acantilado de Miraflores, solo de día. |
| `visor/aviones.js` | Los aviones de verdad que llegan o salen del Jorge Chávez: los pide a `/api/aviones`, los mueve entre dato y dato y los dibuja. |
| `visor/aeropuerto.js` | Los aviones simulados del Jorge Chávez: salen de su puerta, ruedan, despegan, cruzan el mapa, llegan y aterrizan, por la geometría de `aero` en `scene.json`. Usa el dibujo de `aviones.js` con otra librea. |
| `visor/caminar.js` | La persona que se maneja por las calles, con la cámara detrás. |
| `visor/viaje.js` | [Viajar entre zonas](#viajar-entre-zonas) en el Metropolitano: el bus propio, la cámara que lo sigue, la lista del minimapa y de la ficha, el aviso de arriba. |
| `visor/noche.js` | Día y noche: la hora y su modo, el tinte, las luces y los controles de la hora. |
| `visor/sonido.js` | Paisaje sonoro posicional opcional (Web Audio API): olas en la Costa Verde, tráfico en avenidas grandes y turbinas del aeropuerto. |
| `visor/clima.js` | El clima: lo pide a Open-Meteo (o lo simula según la fecha), el modo (real, sol o garúa) y su control. No dibuja. |
| `visor/garua.js` | La garúa: el velo gris de la panza de burro (`#cielo`), la neblina del mar y la llovizna. |
| `visor/fechas.js` | Las [fechas del calendario](#fechas-del-calendario): qué fiesta toca (`FIESTAS`, `fiestasEn()`) y la fecha forzada (`ahora()`, `forzarFecha()`). No dibuja ni importa nada. |
| `visor/fiestas.js`, `visor/navidad.js`, `visor/fuegos.js` | Lo que se dibuja en cada fiesta (`drawFiestas`): el árbol del Parque Kennedy, las luces de los parques y Papá Noel; los fuegos artificiales de Año Nuevo. |
| `visor/muestra.js` | Sacar una muestra: la tarjeta con la franja de la marca y el menú de formatos. |
| `visor/terreno.js` | El terreno de la escena: la meseta, la quebrada y sus puentes (`onPlat`, `onGround`), y el techo más alto (`maxTop`). |
| `visor/siluetas.js` | Geometría (`rayPrism`), la rejilla del mundo (`gridQuery`) y las siluetas con que se borra lo que queda detrás de un edificio o un árbol (`drawOccluded`). |
| `visor/transito.js` | La escena viva: `setupScene()`, el grafo de calles, autos, buses, gente y gatos, el Metropolitano, los semáforos y pares (`armarCruces`, `luz`) y `simulate()`. |
| `visor/moviles.js` | El dibujo de lo que se mueve (y de los postes de semáforo), de cerca y de lejos (`drawMovers`), y qué lo tapa (`occluders`). |
| `visor/etiquetas.js` | Cómo se llama cada etiqueta de OSM en castellano y en inglés (`TYPE`, `useOf`, `tipoParque`). Lo usan la ficha y el índice de lugares. |
| `visor/ficha.js` | La selección y la ficha: `pickAt()`, `hover()`, `drawSelection()`, `showCard()` y `select()`. |
| `visor/lugares.js` | El índice de lugares: `indexar()`, `lugarDe()` y `buscar()`. |
| `visor/buscador.js` | El diálogo del buscador. |

Tres reglas al tocar esto:

- Un módulo no puede reasignar lo que importa. El estado compartido se lee importándolo (el `import` siempre ve el valor actual) y se cambia con su función: `setSel(s)`, no `sel = s`. Lo que es de un solo módulo se queda en él, también con su función (`setSinLugares()`, `subeTope()`).
- Los módulos usan funciones que siguen en `index.html` (la cámara, el pintado, la dirección de la página, los avisos). No las pueden importar, así que `index.html` se las pasa una vez con `conectarTransito()`, `conectarFicha()`, `conectarCamara()`, `conectarBuscador()`, `conectarCaminar()`, `conectarNoche()`, `conectarClima()`, `conectarMuestra()` y `conectarViaje()`. Entre módulos sí se importan.
- Un módulo no engancha botones ni teclas al cargarse: lo hace en su `iniciarBuscador()`, `iniciarNoche()`, `iniciarClima()`, `iniciarMuestras()` o `iniciarAviones()`, que `index.html` llama justo después de conectarlo. `iniciarAeropuerto(sc)` e `iniciarViaje(sc)` necesitan la escena: se llaman después de `setupScene`. Así los escuchas quedan en el mismo orden que antes y nada corre sin lo que necesita. Los ganchos de prueba de `window.tinyLima` se arman en `index.html`.

En `index.html` queda el núcleo, unas 1340 líneas de JS: la carga de `manifest.json` y de las imágenes, la cámara con el giro y los gestos, el pintado de cada cuadro (`frame()`, `live()`), el encuadre y el vuelo a un lugar (`encuadre()`, `irA()`), la dirección de la página y el cableado de botones y teclas. Va junto a propósito: todo eso lee y escribe el mismo estado de cámara (`vi`, `hAim`, `view`), y la carga espera a `manifest.json` antes de seguir, así que partirlo sería pasar ese estado de un lado a otro sin ganar nada.

## Capas

| Canvas | Qué dibuja | Cuándo se redibuja |
|---|---|---|
| `#map` | las imágenes del mapa (vista fija o cuadro de giro), y debajo la [maqueta de fondo](#maqueta-de-fondo) y la malla | solo cuando cambia algo (`dirty`): mover, zoom, giro, llega una imagen |
| `#fx` | olas y destellos del mar, selección neón, autos, buses, peatones, gatos, surfistas, parapentes, aviones, chorros de las piletas, y en diciembre el árbol del Kennedy y (de día) Papá Noel | en cada `requestAnimationFrame` mientras la animación está prendida |
| `#tint` | un `div` de un solo color con `mix-blend-mode: multiply`: el tinte del día y la noche | al cambiar la hora (solo cambia su color CSS) |
| `#glow` | ventanas encendidas, faroles y la luz de las estaciones del Metropolitano (luz de noche fija) | solo al cambiar la vista o el paso de ventanas; en el resto se mueve con un `transform` CSS (ver [Día y noche](#día-y-noche)) |
| `#cielo` | un `div` con un degradado gris: el velo de la garúa, que apaga los colores (de noche, pardo anaranjado). Encima de las luces y debajo de los faros | al cambiar el cielo o la hora (solo cambia su CSS); sin garúa, `display: none` (ver [Garúa y clima](#garúa-y-clima)) |
| `#beam` | faros, luces traseras, conos de luz de autos y buses (en el articulado, faros adelante y luces atrás), ventanas de los buses (en los dos cuerpos del articulado), piletas iluminadas, luces de los aviones, la selección encima, y en sus [fechas](#fechas-del-calendario) las luces de Navidad, Papá Noel de noche y los fuegos de Año Nuevo | en cada cuadro, solo de noche |

Encima de los canvas está el efecto **maqueta** (tilt-shift): franjas arriba y abajo con `backdrop-filter: blur` (1.5 px y 4 px) más `saturate(1.35) contrast(1.06)` sobre el canvas. Es solo CSS y se prende o apaga con `M`.

## Arranque

Lo primero que se ve es la pantalla de arranque (`#arranque`): el símbolo, «tiny LIMA», el lema, una barra de carga y un contador («Extrayendo el testigo · 41 de 83 m»). Va escrita en el propio HTML y CSS (la pone `marca.py`), con el símbolo en línea y sin esperar a las fuentes (`font-display: swap`; las dos del nombre van con `preload` desde `marca/fonts/`), así que sale con el primer pintado, antes de que corra el script. Cubre todo, controles incluidos, hasta que hay mapa.

- **Avance**: la barra y el contador no son una animación. Mientras el arranque está puesto, `frame()` llama a `avance()`, que cuenta cuántos cuadros de la vista inicial ya llegaron y lleva el contador de 0 a la cota de la ciudad (`data-cota`).

- **Cuándo se va**: `frame()` llama a `quitarArranque()` la primera vez que la vista inicial tiene todos sus cuadros en pantalla (`viewReady(cur)`). El mapa ya está pintado debajo, y la pantalla se desvanece en 420 ms (`opacity`), con lo que el mapa aparece de a pocos. No espera a `scene.json`.
- **Visita con caché**: si el mapa está listo antes de 700 ms desde que se abrió la página, el fundido dura 160 ms (clase `pronto`), para no alargar una carga que ya fue rápida.
- **`prefers-reduced-motion`**: se quita de golpe, sin fundido, y la barra avanza a saltos.
- **Si no hay mapa**: el aviso del centro con **Reintentar** (`aviso()` no leve) quita el arranque en el acto, para que no lo tape. El aviso chico de imágenes sueltas no lo toca.
- No bloquea nada: la carga corre igual por debajo, y al irse deja de recibir toques (`pointer-events: none`) y se borra del documento.
- **Si la dirección trae un lugar** (`#huaca-pucllana`): antes del primer cuadro se espera a `scene.json`, que es quien sabe dónde queda, con un tope de 3 s. Así no se piden los cuadros del Parque Kennedy para tirarlos enseguida. Pasado el tope el mapa abre en el inicio y va al lugar cuando la escena llega (ver [Lugares](#lugares-el-buscador-y-la-dirección-de-cada-uno)).

Lo que se esperaba en negro antes de tener esta pantalla, medido sin caché:

| Red | Ventana | `manifest.json` | Vista inicial lista | `scene.json` |
|---|---|---|---|---|
| Línea rápida, sitio publicado (`?publicado`) | un solo cuadro | 1.2 s | 2.1 s | sin medir |
| 8 Mbps y 80 ms (simulada) | 1024 × 768, 6 cuadros | 0.6 s | 1.5 s | 2.7 s |
| 1.6 Mbps y 150 ms (simulada) | 1024 × 768, 6 cuadros | 2.2 s | 6.8 s | 12.7 s |
| 1.6 Mbps y 150 ms (simulada) | 375 × 812 `dpr` 2, 3 cuadros | 2.2 s | 5.2 s | 11.0 s |

Las filas simuladas salen de un servidor local que reparte el ancho de banda entre las conexiones; no incluyen `publish.json` ni la conexión nueva al bucket (~0.6 s en la primera fila), así que en una red real así de lenta es algo más. El tiempo se va en dos esperas en fila: primero `manifest.json` (250 KB, y el bucket lo entrega sin comprimir) y recién después los cuadros (~150 KB cada uno), que además comparten la línea con `scene.json` (1.3 MB). La pantalla de arranque no acorta nada de eso: solo cambia el negro por la marca. Para acortarlo habría que achicar o comprimir `manifest.json` y pedir `scene.json` después de los primeros cuadros.

## Carga perezosa

- Al abrir solo se baja `manifest.json`, los cuadros de la vista inicial que caen en pantalla y `scene.json`.
- Las vistas fijas también se piden por cuadros (`loadView`): solo los que caen en pantalla, con un margen de `VIEW_PAD = 0.3` alrededor para que al arrastrar los vecinos ya estén. Al arrastrar o cambiar el zoom, cada cuadro de pintado pide los que faltan.
- Si al arrastrar falta un cuadro, debajo se dibuja el cuadro de giro ya cargado más cercano, deformado al rumbo de la vista. Se ve un poco menos nítido unos instantes en vez de un hueco negro.
- Una vista fija cuenta como lista (`readyAt`, `viewReady`) cuando llegaron todos sus cuadros en pantalla. Si al moverse falta alguno, deja de estar lista hasta que llegue.
- Las otras vistas **se bajan recién al girar**, y solo los cuadros que están en pantalla. En reposo, desde que la vista inicial está completa, se adelantan las dos vistas y los dos giros vecinos, y se suelta lo demás (ver [Memoria y precarga en reposo](#memoria-y-precarga-en-reposo)).
- La [maqueta de fondo](#maqueta-de-fondo) no entra en el arranque: su índice y los contornos se piden cuando se quita la pantalla de arranque, y de ella solo los cuadros en pantalla.

### Cuando algo no carga

- **De dónde lee**: si hay `publish.json` (y no es `localhost` sin `?publicado`), lee `publish.json` (un fallo que no sea 404 se reintenta una vez) y prueba la base publicada dos veces, con 15 s de espera cada una; si no responde, usa la carpeta `tiles/` de al lado y lo avisa. Si tampoco hay `tiles/`, muestra un aviso en el centro con el botón **Reintentar** (en un clon nuevo, además, el enlace a `?publicado`) en vez de quedarse en negro.
- **Imágenes**: una imagen que falla (por ejemplo un `429` del bucket) se vuelve a pedir a los ~0.8, 2.5 y 6 s (`RETRY` en `getImg`). El primer fallo ya cuenta como "resuelta" para que un giro no se quede esperando; cuando el reintento llega, se pinta. Si falla las cuatro veces sale el aviso chico «La muestra llegó incompleta: faltan 3 cuadros.» (cuenta los que fallaron) con **Reintentar** (abajo al centro; sube sobre la ficha en pantallas angostas), y se sigue pidiendo cada ~20 s mientras haga falta; si llega, el aviso se quita solo. "Resuelta" no es "dibujable": `viewReady`/`hiReady` dicen si ya se intentó, `drawable`/`viewShown` si la imagen está de verdad. Mientras falte un cuadro de la vista quieta, `drawSteady` dibuja debajo el cuadro de giro chico más cercano (`relleno`, que `tidy` no suelta), y en un giro una zona nítida fallada hace pedir la chica: así no queda un hueco (de noche era una franja negra con solo las luces). Si Safari rechaza `decode()` con la imagen ya bajada, cuenta como cargada. Una imagen que el visor suelta en reposo (`drop`, marca `gone`) no cuenta como fallo ni se reintenta.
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
| `MAXW` | 5° | lo más que se deforma un cuadro de giro; más que eso y los edificios se ven inclinados y estirados |
| `SKIP` | 250 ms | si el giro lleva este tiempo detenido esperando cuadros y la vista final ya está, se salta a ella con un fundido |
| `STUCK` | 8 s | si el giro lleva este tiempo detenido, sigue igual aunque falten cuadros |
| `ZMIN` / `ZMAX` | 0.15 / 8 | límites de zoom |

- El giro no arranca de inmediato: espera a que carguen los cuadros del arco, hasta `WAIT` ms como máximo, para no saltarse cuadros. Si hubo ~1 s de reposo antes (lo normal, también al abrir y tras mover el mapa) el arco ya está adelantado y arranca en el acto. Con el mapa alejado (cuadros chicos) solo está bajado, no decodificado (`readyAt` se pone recién cuando `decode()` termina, y un cuadro chico tarda ~180 ms, medido de a uno): los 8 o 9 del arco no llegan antes de `WAIT` y arranca a los ~0.6 s.
- Mientras gira se muestra el cuadro de 5° más cercano, **deformado** (`drawWarped`) hasta el ángulo exacto del momento. Así el movimiento es continuo y no va a saltos de 5°.
- Se pide **una** de las dos versiones de cada cuadro de giro. Si con el zoom actual el cuadro chico se vería estirado más de 1.5× (`wantHi()`), se piden solo las partes nítidas `m{h}_{r}_{c}.webp` que están en pantalla y el `m{h}.webp` chico no se baja. Si no, se baja solo el chico. Con el mapa ampliado, `wantHi()` ya es verdadero con el zoom inicial (depende del `dpr`).
- Un cuadro de giro cuenta como listo (`frameOk`) si tiene su versión chica o si llegaron todas sus partes nítidas en pantalla. Si se tiene algo de la otra versión (por ejemplo, la chica de un giro anterior con zoom bajo), se usa de relleno.
- Al llegar se muestra la vista fija, ampliada ×2 sin suavizar (`scale` en `view.json`). Si esa vista todavía no estaba cargada, aparece con un fundido de `FADE` ms.

### Cuando los cuadros no llegan a tiempo

Antes, si un cuadro del arco no había llegado al pasar su ángulo, el reloj del giro seguía igual y se dibujaba el cuadro listo más cercano deformado lo que hiciera falta: hasta 45° en un giro con botón y hasta 134° con dos dedos. Era lo que se veía como un edificio «pegado en diagonal, como alargado» que luego se acomodaba. Pasaba con red lenta, con varios giros seguidos (el tercero llega antes que sus cuadros) y en giros rápidos con dos dedos. Ahora:

- **Nunca se deforma más de `MAXW`** (`pickBase()`). Si el cuadro más cercano listo está más lejos, se sigue dibujando el último que estaba bien (`good`), y si no hay ninguno, la vista fija con lo que tenga.
- **El giro se detiene** mientras no haya un cuadro a menos de `MAXW` del rumbo: el reloj (`anim.t0`) se corre para que la animación no avance. Si a los `SKIP` ms sigue detenido y la vista final ya está, se funde directo a ella; si el giro ya se detuvo alguna vez y se pasó de `WAIT + DUR`, también. A los `STUCK` ms sigue igual, para no quedar trabado si algo no carga nunca.
- **Los cuadros se piden en el orden del recorrido.** Antes el arco se pedía siempre de menor a mayor ángulo, así que en un giro a la derecha el primer cuadro que hacía falta era el último en llegar.
- El cuadro de fondo con que `drawSteady` tapa los huecos de la vista también tiene el tope de `MAXW`.

Con red lenta el giro puede tardar un poco más (medido con 1.5 s por imagen: ~1.72 s en vez de ~1.54 s en escritorio; a 375 px, dos giros seguidos sin nada adelantado, 1.75 s), a cambio de no mostrar nada deformado. El peor caso es peor que antes: si no llegan ni los cuadros ni la vista final, el mapa se queda quieto en la vista de partida hasta `STUCK` (8 s) y recién ahí sigue deformado; antes terminaba en ~0.9 s, deformado.

Medido con cada imagen retrasada 300 ms (salvo donde dice otra cosa), contando la deformación máxima de lo dibujado y el tiempo con más de 5°:

| Caso | Antes | Ahora |
|---|---|---|
| Un giro con botón | 3.7° | ≤ 5°, 0 ms |
| Tres giros seguidos cada 450 ms | 90°, ~1.8 s deformado (~1.3 s a 375 px) | ≤ 5°, 0 ms |
| Dos dedos, 60° en 0.5 s | 49° (50° a 375 px), ~0.46 s | ≤ 5°, 0 ms |
| Dos dedos, 200° en 1.5 s | 81° (134° a 375 px), ~1.2 s (~1.7 s) | ≤ 5°, 0 ms |
| Un giro con red lenta (1.5 s por imagen) | 45°, ~0.5 a 0.95 s | ≤ 5°, 0 ms |
| Sin retraso, o con lo vecino ya adelantado | ≤ 5° | ≤ 5° |

Probado en el navegador de escritorio y en la emulación de 375 × 812 con toque (`dpr` 2), con eventos de puntero sintéticos y un reloj de prueba porque el panel del navegador estaba oculto; sin errores de consola. **No se probó en un teléfono real.**

Medido en una ventana de 1024×768 con el zoom inicial (`dpr` 1.25 al abrir y 1 en el giro; en ambos casos son 30 partes nítidas):

| Qué | Antes (36 cuadros por vista) | Ahora |
|---|---|---|
| Al abrir | ~6.3 MB | **~2.5 MB** (4 cuadros, 1.5 MB, más `manifest.json` y `scene.json`) |
| Un giro de 45° | ~10.8 MB | **~3.3 MB**: 30 partes nítidas (~2.6 MB) y 6 cuadros de la vista nueva (~0.8 MB); ningún cuadro chico |
| Arrastrar media pantalla | 0 | ~0.7 MB (5 cuadros nuevos) |

Esa tabla es de cuando las vistas fijas eran PNG ya ampliados. Con las vistas en WebP sin pérdida y el dibujo base solo cambia el peso de los cuadros de vista; las partes nítidas del giro son las mismas. Medido en otra ventana (1024 × 768, `dpr` 1.25), así que los totales no se comparan con la tabla: al abrir **~2.2 MB** (6 cuadros, 0.7 MB, más `manifest.json` y `scene.json`) y un giro de 45° **~2.3 MB** (20 partes nítidas, ~2.0 MB, y 6 cuadros de la vista nueva, ~0.3 MB). Lo comparable: esos mismos 6 cuadros de `h0` pesaban 2.3 MB en PNG, y la vista `h45` entera pasó de 5.6 MB a 2.1 MB. Cada cuadro de vista decodificado ocupa ~3.5 MB de memoria en vez de ~14 MB (calculado por sus dimensiones, no medido en el navegador).

Con el zoom alejado (`wantHi()` falso) un giro baja los 8 cuadros chicos (**~5.5 MB**, 0.7 MB cada uno) y ninguna parte nítida. Solo pasa en pantallas de `dpr` bajo: `wantHi()` es verdadero cuando `zoom × dpr > 0.375`, o sea siempre que `dpr` ≥ 2.5 (el zoom mínimo es 0.15). En celular el `dpr` se topa en 2 (ver [Capa viva](#capa-viva-animación)), así que ahí pasa con zoom menor a 0.19.

### Sin giro con dos dedos

Hasta noviembre de 2026, en pantallas táctiles se podía girar el mapa girando dos dedos sobre él: seguía a los dedos con los cuadros de giro deformados y al soltar se acomodaba en una de las 8 vistas. Se quitó a pedido: ahora girar es solo con los botones de giro o con `Q` / `E`. Dos dedos siguen acercando y alejando, y el mapa se mueve con el centro de los dos dedos. Las mediciones de «Dos dedos» de la tabla de arriba son de cuando existía el gesto.

### Por qué siguen las partes nítidas

Se midió si valía la pena dejar de generarlas (1024 × 768, `dpr` 1.25, zoom inicial, giro 0° → 45°):

- Se usan: las 20 partes que baja el giro se dibujan todas. Cada cuadro de giro está en pantalla solo 1 a 3 cuadros de animación (calculado de la curva de `ease` y `DUR`, no cronometrado: los 8 se reparten ~270 ms; el resto del giro es la vista fija deformada).
- Sin ellas se nota: con el cuadro chico (mitad de resolución, con pérdida) el mapa se ve borroso a mitad del giro y, sobre todo, hay un salto de borroso a nítido al pasar del último cuadro de giro a la vista fija (2.5° antes de llegar). Comparado en el mismo instante con `tinyLima.at(0.5)`, `at(0.755)` y `at(0.77)`.
- Quitarlas no ahorra descarga: el giro pasaría a bajar los 8 cuadros chicos enteros (~5.5 MB en vez de ~2.3 MB). Las mismas 20 zonas recodificadas pesan: sin pérdida 1× (hoy) 2.08 MB; con pérdida q75 a 0.5× 0.89 MB (borroso), a 0.75× 1.90 MB y a 1× 3.28 MB. En este dibujo de colores planos el WebP sin pérdida a tamaño completo pesa menos que el con pérdida.

Así que `render.py` las sigue generando y `tiles/` no cambia de peso.

## Memoria y precarga en reposo

Antes nada se soltaba: cada vista y cada cuadro de giro visitado se quedaba en memoria. Ahora, 400 ms (`IDLE`) después del último repintado, sin giro ni vuelo en curso ni dedo o botón apretado, `tidy()`:

- **Suelta** los cuadros de las vistas que no son la actual ni sus dos vecinas; de esas tres, los que quedan lejos de la pantalla (margen `KEEP_PAD = 0.6`, más ancho que el de carga para que no entren y salgan); las partes nítidas de los giros que no son los dos vecinos; y los cuadros chicos que no son del último giro hecho. A lo que seguía bajando se le corta la descarga.
- **Adelanta**, si la vista actual ya está completa y el navegador no pide ahorro de datos (`navigator.connection.saveData`): las partes nítidas en pantalla de los dos giros vecinos (±45°) y los cuadros en pantalla de las dos vistas vecinas. Desde el arranque, sin esperar a un primer giro (antes se esperaba, y el primer giro en cada lugar salía en frío). Con el mapa alejado, donde el giro usa los cuadros chicos, estos no se guardan decodificados (~30 MB de memoria cada uno): `warm()` solo los baja con `fetch` para que queden en la caché HTTP, una vez por sesión cada uno.
- Además, durante un giro, cuando su arco ya está completo `frame()` pide el arco que sigue hacia el mismo lado (`anim.sig`), por si se aprieta otra vez antes de quedar quieto. No se pide al apretar: a la vez que el arco en curso le quita las conexiones (medido con el mapa alejado: los cuadros ya bajados esperaban ~0.5 s detrás de esas descargas).

Lo soltado se vuelve a pedir si hace falta y sale de la caché HTTP, sin pasar por la red (el bucket responde `Cache-Control: public, max-age=31536000, immutable`, comprobado con `curl -I`).

Medido en 1024 × 768, `dpr` 1.25 (canvas de 1280 px), zoom inicial. La memoria es la de las imágenes decodificadas, calculada por sus dimensiones (ancho × alto × 4), no medida en el navegador:

| Qué | Antes | Ahora |
|---|---|---|
| Imágenes retenidas tras girar por las 8 vistas | 245 (~653 MB), y sigue creciendo | **63 a 69 (~167 a 189 MB)**, estable |
| Lo mismo más 4 arrastres de media pantalla | 247 (~660 MB) | 84 a 99 (~218 a 264 MB); vuelve a ~170 MB al seguir girando |
| Con zoom alejado (0.3), tras 2 giros | 16 cuadros chicos (~401 MB) más las vistas | 8 cuadros chicos (~200 MB) más ~100 MB de vistas |
| Al abrir sin girar nunca | ~2.2 MB | lo mismo de la vista inicial, más lo adelantado en reposo (medido en local, a ~0.8 s de abrir): 58 partes nítidas de los dos giros vecinos (7.3 MB) y 17 cuadros de las dos vistas vecinas (1.1 MB), **~8.4 MB**. Con ahorro de datos, nada |
| Primer giro | ~2.3 MB mientras espera | 0 MB durante el giro si hubo reposo antes; después adelanta el giro siguiente: 20 a 30 partes (2.0 a 3.2 MB) y 2 a 6 cuadros de vista (0.2 a 0.7 MB) |
| Giros siguientes | 2.2 a 3.9 MB bajados durante la espera del giro | **0 MB durante el giro**: el arco ya está cargado y arranca sin esperar; lo del giro siguiente se baja después, en reposo |
| Volver a la vista anterior | 0 MB | 0 MB, y tampoco adelanta nada (los dos vecinos ya están) |
| Volver 2 o 3 vistas atrás | 0 MB | 0 MB de red: 32 a 34 imágenes salen de la caché HTTP en reposo, antes de que se pidan |
| Arrastrar media pantalla | 0 a 2 cuadros de vista (hasta 0.3 MB) | lo mismo más, en reposo, 6 a 15 partes nítidas de los giros vecinos (0.8 a 1.1 MB) |

El costo: quien nunca gira baja al abrir ~8.4 MB que no usa (los dos giros y las dos vistas vecinas), y cada arrastre ~1 MB más; al alejar el mapa a 0.3 son 16 cuadros chicos y los cuadros de las vistas vecinas, ~14.5 MB medidos, los chicos una sola vez por sesión. Quien gira baja lo mismo que antes, solo que antes de pedirlo. Hasta noviembre de 2026 no se adelantaba a quien nunca había girado, por ese costo; se cambió porque el primer giro en cada lugar esperaba, se detenía y acababa fundiendo a la vista final en vez de girar.

Medido contra el bucket publicado (`?publicado`, 1024 × 768, `dpr` 1.25, una sola máquina y pocas repeticiones), tiempo desde apretar hasta quedar en la vista nueva: primer giro al abrir o tras mover el mapa, de ~1.4 s (con pausa y fundido) a ~0.55 s; con zoom 0.3, de ~2.1 s a ~1.25 s (ya sin fundido; lo que queda es decodificar los cuadros chicos). Dos toques seguidos (150 ms entre uno y otro) siguen saliendo lentos: 1.8 a 2.6 s en cuatro pruebas, a veces con fundido (antes ~3.5 s, una sola prueba); el segundo arco y la vista a 90° no están adelantados.

Si se gira justo después de arrastrar y todavía no hay ningún cuadro completo cerca del rumbo, el giro espera (ver [Cuando los cuadros no llegan a tiempo](#cuando-los-cuadros-no-llegan-a-tiempo)) mostrando la vista de partida con lo que tenga, en vez de un cuadro lejano deformado.

## Maqueta de fondo

Entre zona y zona, y alrededor de todas, el mapa era negro con la malla encima. Ahora debajo de las zonas va una **maqueta**: toda Lima Metropolitana (de Pucusana a Ancón, del mar a Chosica) en grueso, para que al alejar el mapa no quede negro. No es el efecto maqueta del botón `M` (el desenfoque de [Capas](#capas)): en el código se llama *fondo* (`visor/fondo.js`) para no confundirlos.

- **Qué tiene**: el mar y la costa, los ríos (Rímac, Chillón y Lurín) y canales, los parques, cementerios y chacras, las vías grandes (`motorway` a `secondary`), las pistas del aeropuerto, los cerros con su relieve y las manzanas como bloques bajos, con alturas de la grilla de GEM-15 (ver [datos-osm.md](datos-osm.md#alturas-de-la-maqueta-de-fondo)). No tiene edificios sueltos, nombres, ficha ni capa viva: no se puede seleccionar nada y no hay autos.
- **Cómo se dibuja**: `maqueta.py` usa la proyección de `motor.py` con el mismo origen (`ORIGEN_BBOX`), así que un metro de la maqueta cae donde caería en una zona. Va a 1/8 de la densidad de las vistas (1 px de la maqueta = 16 px de una vista fija), con las 8 vistas, y en colores apagados (saturación al 42 %) para que se note que no es una zona. Su suelo está a la altura del fondo del canto de las zonas (`BASE_Z`): las zonas se ven como bloques parados sobre ella. Dentro del recuadro de cada zona ya dibujada se aplana (sin cerros ni manzanas, que asomarían sobre la zona).
- **Debajo de todo, y solo donde no hay zona**: los cuadros de las zonas son RGB y traen negro en las esquinas; sin más, ese negro taparía la maqueta. `contornos.py` saca de cada cuadro ya dibujado (vistas fijas y cuadros de giro, nítidos y chicos) el polígono de lo dibujado y lo deja en `tiles/contornos.json`; el visor recorta cada cuadro con el suyo (`recorte`, en `drawSteady` y `drawWarped`). El orden de pintado pasa a ser: la malla (que queda solo fuera de Lima), la maqueta y las zonas recortadas. Una zona sin contorno, o cuyo contorno es de otro build, se dibuja sin recortar, como antes.
- **Al girar**: la maqueta no tiene cuadros de giro. Se dibuja la vista de antes deformada al rumbo, como un cuadro de [warpedOne](#giro-fluido), y encima la siguiente, más opaca mientras más cerca del rumbo: a mitad del giro las dos se ven algo estiradas y una sobre la otra, sobre todo en los cerros.
- **Carga**: no pesa en el arranque. El índice (`maqueta.json`, 3 KB) y los contornos (197 KB, 77 KB con gzip) se piden recién cuando se quita la pantalla de arranque, y de la maqueta solo los cuadros de 512 px que caen en pantalla (24 KB de promedio; los de ciudad, 40 a 60 KB). Mientras no llegan los dos, el visor dibuja como antes: zonas sin recortar y la malla encima. Un cuadro de la maqueta que no llega no avisa ni se reintenta como los de las zonas: a los 8 s se vuelve a pedir si sigue haciendo falta. Con `?sinfondo` no se pide nada (para comparar, o si algo sale mal).
- **Memoria**: en reposo `tidy()` hace con la maqueta lo mismo que con las vistas (`ordenarFondo`): se quedan la vista del rumbo actual y sus dos vecinas, de cada una solo los cuadros cerca de la pantalla (`KEEP_PAD`), y se adelantan los que caen en pantalla de las dos vecinas. Cada cuadro decodificado ocupa 1 MB (512 × 512 × 4): en reposo son 4 MB con el zoom inicial y 12 a 16 MB con el más alejado, contra los ~170 a 190 MB que retienen las zonas tras girar (ver la tabla de abajo).
- **En el minimapa**: el recuadro de la zona, girado, no llena el minimapa; sus esquinas eran negras. Ahora debajo va la maqueta (`fondoEnMini`), con la vista más cercana al rumbo deformada al rumbo exacto, como al girar. Solo se piden los cuadros que asoman fuera del recuadro (unos 10 con Miraflores); los que quedan enteros bajo la zona no. `ordenarFondo` no los suelta y el minimapa se rehace cada vez que llega uno. Mientras no llegan, o con `?sinfondo`, las esquinas siguen negras.
- **Pruebas**: `listo()` espera también los cuadros de la maqueta en pantalla y los del minimapa (`fondoCompleto`), para que `giro` no compare una imagen a medio llegar. La prueba `fondo` mira el hueco entre Surquillo, Barranco y San Juan de Miraflores.

Lo que pesa y cuánto tarda (medido en local, en Chrome sin ventana con un perfil nuevo, 1024 × 768, `dpr` 1.25, contra un servidor en `127.0.0.1`: los tiempos no incluyen la red de verdad):

| Qué | Sin maqueta (`?sinfondo`) | Con maqueta |
|---|---|---|
| Lo que se baja de las zonas hasta que el visor está listo | 8098 KB | los mismos archivos, 8098 KB, más lo de la maqueta (las filas de abajo). Los 3 pedidos de más que se ven a veces son los de Open-Meteo y los aviones, que no dependen de la maqueta |
| De la maqueta, al abrir con el zoom inicial | nada | índice y contornos (200 KB) y 1 cuadro (43 KB); en reposo adelanta 3 más: 4 cuadros, 147 KB |
| De la maqueta, en un hueco entre zonas con el zoom más alejado (0.15) | nada | índice y contornos (200 KB) y 4 cuadros (240 KB); en reposo, 12 cuadros, 602 KB |
| Vuelta entera (8 giros) en ese hueco | nada | 29 a 41 cuadros bajados (1.4 a 2.1 MB); hasta 47 en memoria a la vez (~47 MB) y 16 tras `tidy()` (~16 MB) |
| Visor listo (`tinyLima.listo()`), desde que se abre la página | 3.4 a 3.8 s | 2.5 a 3.6 s: no se nota diferencia. Los cuadros en pantalla de la maqueta llegan antes de que termine el trabajo del visor |
| En el bucket | — | 8243 cuadros (las 8 vistas) y el índice, ~200 MB (190 MiB) |

Límites:

- **Hay que rehacerla con cada zona nueva**: dentro del recuadro de una zona la maqueta se aplana, y eso sale de las zonas que había al correr `maqueta.py`. Una zona agregada después queda con cerros o manzanas de la maqueta asomando en sus bordes (o, si se quitó una, un rectángulo plano). `render.py` rehace los contornos y deja el manifiesto apuntando a la maqueta que haya, pero no la vuelve a dibujar: eso es `python maqueta.py` (~10 min las 8 vistas).
- **No está en git**: ni los datos (`data/maqueta/`, ~260 MB) ni los cuadros (`tiles/maqueta/`) ni `tiles/contornos.json`. En una carpeta nueva: `python maqueta_datos.py` (GEM-15 y OSM de toda Lima), `python maqueta.py` y `python contornos.py` (los contornos los rehace también `render.py --all`; la maqueta no). Sin eso el visor se ve como antes, con negro entre las zonas.
- **Es gruesa**: con el zoom más alejado (`ZMIN = 0.15`) cada px de la maqueta ocupa 2.4 px CSS de pantalla, pixelado a propósito (`imageSmoothingEnabled = false`); a z = 1 son 16 px y se nota mucho. De cerca, entre zonas, se ve como manchas.
- **Las manzanas no son edificios**: salen de restar el terreno a la superficie en celdas de 15 m, así que mezclan azoteas, patios y árboles. Los cerros van comprimidos (el que más sube, 361 m sobre su entorno, queda más bajo) para que no tapen todo.
- **La costa y las vías no calzan del todo** en el borde de una zona: la maqueta va a 7.5 m por px y las vías de OSM son líneas de ancho fijo, así que una avenida puede correrse unos metros al pasar de la maqueta a la zona.
- **No llega a todo el recuadro de la dirección**: `#v=` limita el centro a ±20 km del origen, y Pucusana y Ancón quedan más lejos. Se ven al alejar, pero no se puede centrar la vista en ellos.

## Selección

- Al hacer clic se lanza un rayo que busca en la grilla espacial y prueba `rayPrism` en cada candidato. Los detalles están en [proyeccion.md](proyeccion.md#rayo-del-ojo-para-hacer-clic).
- El rayo parte del suelo de abajo (`LOW_Z`), así que también se puede hacer clic en lo que está en la Costa Verde: las playas, los edificios de abajo, la Rosa Náutica y los dos muelles. Si en ese punto se ve la meseta, lo de abajo se ignora.
- Si el punto cae en varios polígonos a la vez (el muelle sobre la playa, una pileta dentro de un parque), gana el de menor área.
- Al pasar el mouse sobre algo clickeable el cursor cambia a `pointer`.
- Los [aviones](#aviones) se prueban antes que todo lo demás, porque se dibujan encima: `pickAvion` busca el más cercano a la raya de la nariz a la cola, con un radio de 12 px (22 px en pantallas táctiles) o el largo del avión si es mayor. La selección es `{kind: "a", item}`, con el avión vivo como `item`.
- Lo seleccionado se rellena con el color de acento y lleva un contorno del mismo color que respeta la oclusión, con un filo oscuro por debajo (`filo()`) para que se lea sobre techos claros. El color es el del piso de la ciudad: `NEON` lo lee al arrancar de la variable CSS `--accent-rgb`.
- La tarjeta muestra el nombre, la dirección, el tipo, la altura (si no viene de OSM, con su margen y una fila **Fuente**: «≈ 24 m, más o menos 8» · «GEM-15, no una cinta métrica»; en los lugares dibujados a mano de `lugares/` que no van a la altura de OSM, que en `scene.json` llevan `"src": "mano"`, sin margen: «≈ 30 m» · «Dibujada a mano, a partir de fotos»), los pisos y las etiquetas útiles (horario, web, cocina…). En las [huellas de Overture](datos-osm.md#huellas-de-overture) dice de dónde sale la planta y no lleva el enlace a OpenStreetMap.
- Para cerrar: `Esc`, la × o un clic en lo mismo. Con la ficha abierta `<body>` lleva la clase `ficha` y la variable `--cardh` con su alto: en pantallas de hasta 600 px la ficha va a lo ancho y la columna de herramientas sube encima de ella.
- **Copiar enlace** (`#cardc`), en la ficha de todo lo que tiene dirección propia (edificios y parques; no los autos ni los surfistas): copia la dirección de ese lugar con el giro y la hora que se están viendo. No sale si el navegador no deja escribir en el portapapeles (`navigator.clipboard`, que pide `https` o `localhost`).

## Lugares: el buscador y la dirección de cada uno

Las dos cosas salen del mismo índice, que `indexar()` arma una vez con `scene.json` tal como llega: los edificios con nombre (484), los parques y playas (49) y las calles (193; los 759 tramos con nombre se juntan por nombre, también el mismo nombre con y sin tilde, y se apunta al punto del trazo más cercano a su centro). En total 726 lugares.

### El buscador

Se abre con la lupa (`#buscab`) o con `/`. Es un `<dialog>` modal (`#busca`): un campo, seis accesos por tipo (Hoteles, Restaurantes, Iglesias, Parques, Playas, Calles) que se ven mientras no se ha escrito nada, la lista y una línea al pie que dice cuántos hay.

- **Cómo busca** (`buscar()`): sin tildes ni mayúsculas, y sin «de», «la», «el»… Cada palabra escrita tiene que empezar alguna palabra del nombre, del tipo o de la dirección del lugar. El plural se quita («hoteles» encuentra «Hotel»).
- **El tipo** es el de la ficha más unos sinónimos (`SINON`): una iglesia en OSM es `place_of_worship`, y hay que encontrarla escribiendo «iglesia»; «botica» encuentra las farmacias, «gasolinera» los grifos. También la marca (`brand`).
- **La dirección** (`addr:street` y número) cuenta solo si se escribió algo más que una palabra de vía: «larco 3» encuentra lo que queda en Larco al 300, pero «calles» da las 203 calles y no todo lo que queda en una.
- **Orden**: primero los que empiezan con lo escrito, después los que lo tienen en el nombre, después los que salen por el tipo y al final por la dirección; dentro de cada grupo, por nombre. Se muestran 80 como mucho, y la línea del pie dice cuántos son en total.
- **Teclado**: flechas para moverse por la lista (da la vuelta), `Enter` para ir, `Esc` para cerrar. El foco no sale del campo: la fila activa se anuncia con `aria-activedescendant`. Mientras está abierto no corren los atajos del mapa.
- **Al elegir** (`irA()`): la vista va al lugar con la escala en que entra completo (`encuadre()`: su lado mayor ocupa el 40 % del lado menor de la pantalla, entre 0.6 y 1.75), con el centro del edificio a media altura, y abre su ficha. Las calles no tienen ficha: solo se va. Hasta 600 px de ancho el lugar queda un poco más arriba, porque la ficha tapa lo de abajo.
- **El vuelo** (`despegar()`, `volar()`): la cámara siempre viaja hasta el lugar, esté cerca o lejos. Antes volaba solo a menos de dos pantallas y media, en 0.42 a 0.8 s, y más lejos saltaba: un kilómetro en un tercio de segundo se veía como un salto, y el lugar «aparecía».
  - **Cuánto dura**: de 0.7 a 2.8 s, según cuántas pantallas hay que recorrer (medidas con el zoom del momento) y cuánto cambia el zoom: `700 + 600·min(1, s) + 450·log2(max(1, s)) + 150·octavas` ms. Un lugar a la vuelta toma cerca de 1 s; la Huaca Pucllana desde el inicio (1.2 km), cerca de 1.9 s.
  - **El arco**: si el viaje es de más de una pantalla, la cámara se aleja a mitad de camino hasta que todo el trayecto quepa en más o menos una pantalla (hasta alrededor de `VUELO_Z = 0.3`, o hasta el zoom de salida o de llegada si ya son menores) y vuelve a acercarse al llegar. El zoom cambia en proporción; como el piso se fija en la mitad del viaje, con zooms de salida y llegada muy distintos el punto más lejano cae un poco más abajo (0.28 saliendo de zoom 3), y nunca pasa de `ZMIN`.
  - **El paso**: el suelo avanza más mientras más lejos está la cámara (en proporción a 1/zoom, con una tabla de `VUELO_N = 48` pasos), así que en pantalla el mapa pasa a velocidad pareja. Arranca y frena con `smooth` (a lo más 1.5 veces la velocidad promedio), no con el `ease` cúbico de los giros, que al medio va al triple.
  - **Los cuadros**: los de todo el trayecto se piden al despegar (13 puntos del recorrido; pesan ~65 KB cada uno) y se siguen pidiendo en cada repintado; `tidy()` no suelta nada hasta aterrizar. De noche las luces siguen prendidas en el viaje: `#glow` se repinta cada vez que el mapa se acerca al borde de su margen, por partes como al arrastrar.
  - **Sin vuelo**: con `prefers-reduced-motion`, o si el mapa ya está en ese lugar, va directo. `tinyLima.ir()` y la apertura con un lugar en la dirección tampoco vuelan; un cambio de `#lugar` con el mapa abierto sí.
  - Cualquier gesto (arrastrar, rueda, girar, una tecla de mover) corta el vuelo donde va. La dirección se escribe al aterrizar.
- Si `scene.json` todavía no llega, el pie dice «Cargando los lugares del mapa»; si no llegó, «No se cargaron los lugares de este mapa».

### La dirección

El sitio es estático y no tiene rutas, así que todo va en el fragmento:

| Parte | Qué dice |
|---|---|
| `#<lugar>` | el edificio, parque, playa o calle en que abre: `#huaca-pucllana`, `#parque-john-f-kennedy`, `#avenida-jose-larco` |
| `&giro=<grados>` | la vista: 45, 90… 315. En 0 no se escribe |
| `&hora=ciclo`, `dia`, `noche` o `HH:MM` | la hora. Con la del dispositivo (lo normal) no se escribe; `lima` de direcciones viejas abre con la del dispositivo |
| `&clima=soleado` o `garua` | el cielo forzado. Con el clima de verdad (lo normal) no se escribe; lo que no se entiende abre con el de verdad |
| `&fecha=[AAAA-]MM-DD[THH:MM]` | la fecha forzada, para ver [Navidad o Año Nuevo](#fechas-del-calendario) otro día: `&fecha=12-24`, `&fecha=2026-12-31T23:59`. Con la de verdad no se escribe; lo que no se entiende abre con la de verdad |
| `v=<x>,<y>,<zoom>` | sin lugar elegido: el punto del suelo que está al centro, en metros del mundo, y la escala. En el inicio no se escribe |

Por ejemplo `tinylima.com/#huaca-pucllana&giro=90&hora=noche`.

- **El nombre de cada lugar** es el suyo sin tildes y con guiones. Si se repite (hay siete BBVA) lleva al final su número de OSM: `#bbva-183111784`. Una calle que se llama igual que un edificio va con `via-` delante. El nombre solo (`#bbva`) lleva al primero, y la dirección se corrige sola a la completa. Si en OSM le cambian el nombre a un lugar, un enlace viejo que termina en su número lo sigue encontrando (`lugarDe()`).
- **Se escribe sola**: cada vez que el mapa se queda quieto (`anotar()`, 300 ms después del último gesto) la dirección pasa a decir lo que se ve, con `history.replaceState`: no suma pasos al historial, así que «atrás» sale de la página y no deshace cada arrastre. Lo que no se entiende de una dirección se borra de ella.
- **Se lee** al abrir (`leerDir()`) y cada vez que cambia (`hashchange`: alguien la editó a mano o siguió un enlace a otro lugar).
- **Si el lugar no existe**: el mapa abre igual y sale una nota abajo, sin botón, que se va sola a los 7 s: «Ese enlace no lleva a ningún lugar de este mapa.»
- **Nada de esto puede dejar el mapa en negro**: leer la dirección y escribirla van dentro de `try`. Una dirección rota abre el mapa en el inicio.
- **Al compartir**, la vista previa es la del sitio (portada y descripción generales), no la del lugar: el fragmento no viaja al servidor, y para una tarjeta por lugar haría falta una página por lugar.

## Capa viva (animación)

**En celular o tableta** (`TACTIL`: `pointer: coarse`) se cuida el calor y la batería, porque un iPhone se calentaba con la web abierta:

- La capa viva se repinta a **30 por segundo** cuando es lo único que se mueve (`tick()`, `LIVE_MS`). Antes iba en cada cuadro de pantalla, 60 o 120 por segundo, sin pausa. Si el fondo cambia (arrastre, giro, zoom, vuelo) va con él, a todo lo que da la pantalla.
- Los lienzos se crean con `dpr` 2 como máximo (`resize()`): con el `dpr` 3 de un iPhone eran ~3 millones de píxeles por lienzo, más del doble.

Comprobado en la emulación de 375 × 812 con toque (pantalla de 100 Hz): 33 repintados por segundo en reposo y 98 durante un giro; en escritorio sigue en 100. El tope de `dpr` no se pudo ejercitar (la emulación da `dpr` 2) y **no se midió la temperatura ni el consumo en un teléfono real**.

Todo se genera en el navegador a partir de `scene.json`:

- **Autos**: entre 40 y 150 según el largo total de calles (`total / 75`). Recorren todas las calles con preferencia por las avenidas (`RANK`), van por su carril, respetan los sentidos únicos (`ow`) y doblan en las intersecciones del grafo. Paran en los semáforos y en los pares (ver [Semáforos y pares](#semáforos-y-pares)).
- **Buses**: 7, de 12 m, en avenidas (`primary`, `secondary`, `trunk`). Al doblar (`chooseNext`) prefieren seguir por una de esas avenidas; si no hay, por cualquier vía que no sea una calle chica (`residential`, `unclassified`, `living_street`). Si no les queda ninguna, dan la vuelta en U, y si tampoco pueden (una avenida de un sentido), salen del mapa y aparecen en otra avenida. No entran al carril del Metropolitano, y los autos tampoco. En las calles con carril exclusivo (`bl` en `scene.json`: Larco, parte de Benavides, Armendáriz y el Malecón de la Reserva) van por ese carril, el de la derecha, y prefieren seguir por calles que lo tengan; los autos van por los dos carriles de su izquierda (`laneFor`).
- **Combis, coasters y micros** (`setupRutas` en `visor/transito.js`, las rutas en `visor/rutas.js`): cada una tiene su ruta fija y lleva sus colores. **Las rutas son simuladas**: en los datos del mapa no hay ninguna relación `route=bus` de OSM, así que no son las rutas de verdad, solo caminos creíbles. Se arman al cargar con un sorteo de semilla fija (`armarRutas`), así que con los mismos datos salen siempre las mismas:
  - **El camino**: entra por una avenida de buses (`primary`, `secondary`, `trunk`) a la que no llega otra calle, a menos de 130 m del borde de su zona. Si una zona no tiene ninguna así, entra por una avenida que arranca donde el borde cortó una calle (`corte`, que marca `graph()`), aunque a ese cruce lleguen otras: es el caso de Ancón, donde la Av. Julio C. Tello entra justo a un cruce. Esa segunda regla se usa solo entonces, para que no cambie el sorteo de las demás zonas. Avanza sin volver a un cruce ya pisado ni doblar en U, prefiriendo seguir derecho, por la misma avenida, por las más importantes (`RANK`) y por las que tienen carril exclusivo. Termina al salir del mapa. Si no hay avenida de buses, sigue por cualquier vía que no sea una calle chica, la Vía Expresa ni el `busway`. Se queda solo si mide 1 km o más, si no repite más del 60 % de lo que ya recorren otras rutas y si su avenida principal (la de más metros) no es la de otra ruta, para que se repartan. Cada zona del mapa arma las suyas por separado, solo con las calles que empiezan dentro de ella y con su propia semilla, y la numeración sigue de una zona a la otra. Se prueban hasta 600 sorteos y se buscan hasta 8 rutas por zona. Con las 5 zonas de hoy salen 23: 7 en Miraflores (por Paseo de la República, el Circuito de Playas, Benavides, Armendáriz, Larco, Arequipa, Angamos, Del Ejército y Petit Thouars), 8 en Cercado, 1 en Ancón (1.4 km por Julio C. Tello, Abtao, Pachilea y Paredes Roncal, sus únicas avenidas `secondary`), 3 en Ate y 4 en el aeropuerto.
  - **Cada ruta** tiene un código (`R-01`…), un nombre de avenida a avenida (`de - a`) y un tipo que se reparte en orden: combi, combi, micro, combi, coaster, combi, micro, coaster. Lleva 2 combis o 1 coaster o 1 micro, o sea 35 en total (24 combis, 5 coasters y 6 micros; 11 en Miraflores). Los vehículos empiezan repartidos a lo largo de su ruta. Al llegar al final salen del mapa (cuenta en `salidas`) y vuelven a entrar por el comienzo, detrás del que esté en la entrada si hay alguno. Van en un solo sentido: no hacen el viaje de vuelta.
  - **Tamaños** (`TIPOS`): combi de 5 × 1.9 m y 2.2 m de alto, coaster de 7 × 2.1 × 2.75 m y micro de 9 × 2.4 × 3 m (el bus azul es de 12 m). Andan un poco más rápido que el bus azul las combis (×1.05–1.2), y las coasters y los micros, más o menos igual (×0.95–1.08 y ×0.92–1.02).
  - **Colores** (`LIBREAS`): 8 combinaciones de las que se ven por Lima. Carrocería, techo y dos franjas: blanca con rojo y azul, amarilla con verde, roja con blanco, azul con amarillo, verde con blanco y rojo, crema con marrón y naranja, celeste con azul y naranja con negro. La ruta `i` lleva la `i mod 8`. El dibujo (`drawRuta` en `visor/moviles.js`) es un chasis oscuro y una carrocería de bandas: las dos franjas abajo, la de ventanas (vidrio oscuro, metido 0.3 m de cada punta) y el techo claro, con sombra al piso. De lejos (`TINY_PPM`) son una caja del color de la carrocería con el techo de la primera franja. De noche llevan los faros a su altura (más bajos en la combi) y se encienden las ventanas de su franja.
  - **En el tránsito** son buses: no entran a calles chicas, van por el carril exclusivo donde lo hay, paran en los semáforos y en los pares y hacen cola como los demás. Cada uno lleva sus cuentas (`paradas`, `salidas`, `rojos`, `trabas`, `rec` en metros).
  - **Paradas en las esquinas**: no hay paraderos fijos. Al entrar a un tramo, la combi sortea si para (35 %; la coaster y el micro, 25 %), siempre que haya hecho 150 m desde la última parada y que el tramo no sea uno de adentro de un cruce con semáforo. El sitio está un poco después de la esquina, con la cola fuera del cruce (la mitad de su largo más 4–9 m, o lo que necesite para frenar a 2.5 m/s²). Tiene que quedar a más de 15 m de la línea de parada del final del tramo; si no cabe, ese tramo no para. Frena hasta ahí, espera 2–5 s con la puerta abierta (un hueco oscuro en el costado derecho, que solo se ve en las vistas que muestran ese lado) y sigue. Los de atrás lo esperan, sin cambiar de carril.
- **Metropolitano** (`setupMetro`): 8 articulados que solo andan por el `busway` de la Vía Expresa, en el fondo de la zanja. Cada uno tiene dos cuerpos (9.6 m adelante, fuelle de 0.6 m y 7.8 m atrás, 18 m en total), blancos con faldón azul. El de adelante sigue el carril y el de atrás pisa por donde pasó el primero (`moveMetro` guarda un rastro de 20 m), así que dobla como un articulado de verdad. Entran por un extremo del carril (los tramos a los que no llega otro tramo, que vienen de fuera del mapa), lo recorren sin dar vuelta en U y, al salir, vuelven a entrar por un extremo. Las estaciones salen de `metro` en `scene.json`. Al empezar cada recorrido, el bus sortea en qué módulo de cada estación va a parar (85 %; si no, se la salta como un expreso). Frena a 1.6 m/s² hasta quedar junto al módulo y espera de 12 a 22 s. Va a 15 m/s como máximo. No se pueden seleccionar. Los módulos de las estaciones sí: la ficha dice «Metropolitano» y el nombre de la estación (Domingo Orué, Angamos y Ricardo Palma; si no hubiera nombre, «Estación del Metropolitano»); el buscador encuentra cada estación una vez, aunque sus módulos no traigan `name` (el nombre va en el primero), con los pisos de OSM aunque el techo sea otro prisma.
- **Peatones**: 110. El 70 % camina por los senderos de los parques y el resto por las veredas.
- **Altura**: cada nodo del grafo tiene su `z` (0 en la meseta, −55 abajo, intermedia en las bajadas). Los autos y la gente la interpolan al avanzar, así que bajan por las pistas del acantilado y circulan por el Circuito de Playas. A lo que está abajo se le borra la silueta de la meseta para que el borde lo tape bien al girar. La meseta son ~10 400 puntos en ~1 000 anillos: se proyectan una vez por cuadro (`platScreen`) y a cada móvil solo se le suma lo que cae en su recuadro (`silPlat`): se saltan los anillos que no lo tocan y, de los demás, cada tramo de vértices que queda entero a un mismo lado del recuadro se reemplaza por su cuerda.
- **Gatos**: 10 en el Parque Kennedy (un guiño a los famosos gatos del parque). Pasean, se detienen y vuelven a andar.
- **Mar**: olas que llegan a la orilla y rompen en espuma, más destellos del sol mar adentro. Salen de `terrain.sea` en `scene.json` (ver [datos-osm.md](datos-osm.md#formato-de-scenejson)). Cada ~8 m de la orilla hay un «carril» con su normal hacia el mar. Por cada carril pasan 3 crestas a la vez, que tardan el periodo del oleaje en llegar desde 90 m (ver [Garúa y clima](#garúa-y-clima)) (o menos, si un muelle o la otra orilla están más cerca). La fase cambia despacio a lo largo de la costa para que las olas no lleguen todas paralelas. La línea cambia de color al acercarse (mar de fondo, rompiente, espuma, espuma que se apaga) y se corta a tramos que cambian en cada ola. En una esquina de la costa la ola se corta en vez de doblarse sobre sí misma. Todo está en metros del mundo a `z = LOW_Z` y se proyecta con `P`, así que sigue la costa en las 8 vistas y en los cuadros del giro. Si la meseta, un edificio o un árbol tapa un punto, ese punto no se dibuja; se prueba con `hiddenTiny` y se guarda por rumbo. Los 150 destellos son puntos fijos que brillan un instante de vez en cuando; con el cielo cerrado casi no brillan.
- **Surfistas**: hasta 16 (cuántos están en el agua depende del oleaje), repartidos en las playas de la Costa Verde que OSM marca con `sport=surfing` (más Waikiki): Makaha, Waikiki, La Pampilla, Redondo y Punta Roquitas. Tienen tabla de color y traje oscuro. Esperan sentados en la tabla a 48–66 m de la orilla, mirando al mar y meciéndose. Cuando les pasa una ola por su sitio la toman (30–60 %, más con más mar) o la dejan pasar. Al correrla van de pie, de costado, con la cresta hacia la orilla y avanzando a lo largo de ella, con espuma y estela. Al final se echan en la tabla y reman mar adentro, con salpicaduras, hasta volver a su sitio. Se tapan con el mismo `moverBox` / `occluders` que los autos. Al hacer click se ve la ficha «Surfista» (playa, si espera, rema o corre la ola, y el largo de la tabla), sin «Ver en OpenStreetMap» ni «Copiar enlace».
- **Parapentes** (`visor/parapentes.js`): 6 sobre el malecón de Miraflores, que salen de la zona del Parque Raimondi. El borde del acantilado se calcula al cargar: cada 10 m a lo largo de la costa (`terrain.sea`) se avanza desde el mar hacia tierra hasta que `onGround` encuentra la meseta, y la línea se suaviza. Se queda el tramo más largo que cae dentro de la zona de Miraflores. Vuelan como en la realidad, «en ladera»: de 15 a 70 m mar afuera del borde (hasta ~105 m al dar la vuelta) y de 18 a 48 m sobre la meseta, en tramos paralelos a la costa a 9 m/s, de ida y vuelta entre puntos a 50–600 m del despegue. Al final de cada tramo dan la vuelta hacia el mar en 6 s, inclinados, y bajan un poco. Llevan un ala en arco de 8 celdas de dos colores, las líneas y el piloto colgado con su silla; con pocos px por metro se dibujan sin líneas ni costuras. Cada uno tiene su horario (sale entre las 7 y las 10 y aterriza entre las 16:12 y las 17:24), y además solo vuelan con luz de día plena (`lightAt(hour).level` en 0): de noche, o con el modo «Noche», no hay ninguno. Se ordenan y se tapan con el mismo `moverBox` / `occluders` que los autos. No se pueden seleccionar.
- **Piletas**: las 7 que OSM marca con `amenity=fountain`, entre ellas la del Óvalo de Miraflores (8 × 11 m); todas llevan chorros. `render.py` dibuja su agua en los cuadros y las exporta en `fountains` de `scene.json`; el visor les pone encima los chorros (`setupFountains`). Cada una tiene una columna al centro que sube y baja (de ~4 a ~9 m en la del Óvalo y en las más grandes, la mitad en las más chicas) con un penacho de 6 chorros, un anillo de chorros cortos que suben en ola y 8 arcos que van del borde hacia el centro, con gotas que caen con la gravedad, espuma y destellos en el agua. El ancho sale del radio `r` que cabe dentro de la pileta y el alto de `k = r / 4`, entre 0.5 y 1 (las de menos de 0.8 m de radio no llevan chorros). Con menos de 5 px por metro se dibujan solo la columna y los arcos, porque el penacho y el anillo se vuelven una mancha. Son móviles quietos: se ordenan y se tapan con el mismo `moverBox` / `occluders` que los autos, así que un árbol o un edificio delante las tapa. Su reloj (`fountT`) avanza solo con la animación prendida. De noche se dibujan otra vez en `#beam`, encima del tinte, de colores que van cambiando y con un resplandor en el agua. No se pueden seleccionar.
- **Aviones** (`visor/aviones.js`, datos de `api/aviones.py`): los de verdad, con su posición real. Ver [Aviones](#aviones).
- **Aviones simulados** (`visor/aeropuerto.js`): unos pocos inventados que salen y llegan al Jorge Chávez por sus pistas y calles de rodaje, y cruzan todo el mapa. Van de ámbar, para no confundirlos con los de verdad. Ver [Aviones simulados](#aviones-simulados).
- **De lejos**: cuando un metro mide menos de `TINY_PPM = 0.9` px en pantalla (`ISO_S · unit`, o sea con casi todo el mapa a la vista), la capa viva usa un dibujo simple. Los autos y buses se dibujan como una caja sin sombra, las personas como dos rayitas (pantalón y polo), los gatos como un punto de 1 px, los surfistas como la raya de la tabla (con una rayita encima si están sentados o de pie) las piletas como un hilo de agua de 1 px de ancho, sin luces de noche, los parapentes como la raya del ala con un punto debajo (el piloto), y los aviones como una cruz clara con borde oscuro y un punto del color de la cola (los simulados, una cruz ámbar). Las olas se dibujan igual pero más tenues. La oclusión se prueba solo en el centro de cada uno, con el rayo contra los prismas y un óvalo por árbol, en vez de borrar siluetas en un lienzo aparte. A ese tamaño se ve igual y cuesta ~15 veces menos.

Se prende y apaga con el botón **Animación** o con `A`. El reloj del mar (`seaT`) solo avanza con la animación prendida: apagada, las olas y los surfistas se quedan quietos. Los parapentes también quedan quietos en el aire, pero se siguen dibujando. Los aviones se congelan sin destellos y no se piden datos nuevos; al prenderla saltan a donde van de verdad. Los simulados se quedan quietos donde están y siguen desde ahí. Si el sistema tiene `prefers-reduced-motion: reduce`, arranca **apagada**.

### Aviones

Los aviones que llegan o salen del aeropuerto Jorge Chávez (o pasan por Lima), con su posición real. El aeropuerto queda a ~14 km del centro del mapa, así que muchas veces no hay ninguno en pantalla: en una consulta del 20 de noviembre de 2026 a las 22:00, adsb.lol veía 9 en 65 km y el más cercano iba a 7.4 km del centro del mapa, a 800 m de altura.

**De dónde salen.** El visor pide `/api/aviones`, una función de Vercel (`api/aviones.py`, solo biblioteca estándar). El visor no puede pedirle directo a OpenSky ni a adsb.lol porque ninguno responde a otro dominio (CORS). La función:

- Pregunta a [OpenSky](https://openskynetwork.github.io/opensky-api/rest.html) (`/api/states/all`) por un recuadro de 1.2 × 0.9 grados alrededor de Lima y el aeropuerto (`BOX`, 1 crédito por pedido). Sin variables de entorno va como anónimo (400 créditos al día por IP). Con `OPENSKY_CLIENT_ID` y `OPENSKY_CLIENT_SECRET` (cliente OAuth2 de una cuenta de OpenSky) pide un token y tiene 4 000.
- OpenSky tiene pocos receptores en Lima: en noviembre de 2026 devolvía la lista **vacía** casi siempre, mientras adsb.lol veía 4 o 5 aviones. Si viene vacía o falla, pregunta a [adsb.lol](https://api.adsb.lol/docs) (`/v2/point`, 60 millas náuticas alrededor del aeropuerto, sin clave, tope de 500 pedidos al día por IP). `AVIONES_RESPALDO=no` lo apaga.
- Devuelve siempre la misma forma, venga de donde venga: `{t, fuente, aviones: [{id, vuelo, lat, lon, alt, vel, rumbo, vs, suelo, tp}]}` (metros, m/s, grados desde el norte; `tp` es la hora unix de la posición).
- La respuesta se guarda en la CDN de Vercel (`s-maxage`): 30 s con OpenSky y 180 s con adsb.lol. Todos los visitantes de una región de la CDN comparten un pedido, y mientras la función siga caliente guarda también la última respuesta (`_ultimo`), así que varias regiones a la vez gastan uno solo. Con la función fría, cada región gasta el suyo: 480 pedidos al día a adsb.lol por región, bajo su tope de 500 solo si hay una región activa.
- La CDN de Vercel solo guarda respuestas 200 (no 429 ni 502). Por eso la función responde siempre 200: si todo falla, con la lista vacía y `error`, guardada 60 s (`FALLO`) para que los visitantes no repitan el fallo.
- Como OpenSky casi siempre viene vacío, igual se le pregunta en cada vuelta: sin cuenta, 480 pedidos al día contra 400 créditos, así que parte del día da 429. Tras un 429, la función no le vuelve a preguntar hasta que pase el tiempo que pide (`_pausa`, mientras siga caliente) y usa adsb.lol.
- Espera 5 s a OpenSky (desde IPs de nube puede no contestar) y 8 s a adsb.lol; el tope de una función en Vercel es mucho más (300 s en Hobby).

**El visor** pide cada 15 s, solo con la pestaña a la vista y la animación prendida (`iniciarAviones`). Con 404 (un `http.server`, el servidor de las pruebas) espera 10 min antes de volver a probar; con otro error o sin respuesta en 8 s, 2 min (o lo que diga `Retry-After`, que la función ya no manda). No hay avisos: si no hay datos, no hay aviones. `?aviones=no` los apaga.

**Entre dato y dato** (`simAviones`, en `simulate()`): cada avión sigue derecho desde su último dato, con su rumbo, velocidad y subida, a la hora del servidor (`t` de la respuesta más lo que pasó desde que llegó). Así un dato de hace 20 s ya sale corrido. Cuando llega uno nuevo, la diferencia entre lo que se ve y lo nuevo se guarda y se va borrando en ~1 s, sin saltos (si son más de 3 km, salta). El rumbo que se dibuja gira hacia el movimiento, y el avión se inclina al virar. Usa el reloj de verdad y no el `dt` recortado del cuadro, así que aparecer (2.5 s), irse y corregirse duran lo mismo aunque el navegador dé pocos cuadros. Se va el que ya no viene en la lista o cuyo dato tiene más de 4 min. No se dibujan los que están en tierra ni los que van a menos de 30 m.

**La altura** se achica para que el avión quede sobre su punto del suelo y nunca debajo de las torres: `zDibujo(alt) = 40 + 260 · (1 − e^(−alt/3000))` m, o sea 1 000 m se ven a ~115 m, 3 000 a ~200 y la de crucero cerca de 300. Los de arriba se dibujan hasta 35 % más chicos. Como todo, se proyecta con `P` (`P.p(x, y, z)`), así que va bien en las 8 vistas y en los cuadros del giro.

**El dibujo** (`drawAviones`, en `#fx` después de los móviles): un avión de línea de 36 m con el fuselaje blanco, la panza en sombra y una franja del color de la aerolínea, nariz, alas en diedro y motores, el estabilizador y la deriva pintada con la cola de su aerolínea (por las tres letras OACI del vuelo: LATAM, Sky, JetSMART, Avianca, Copa y otras; las demás, un color fijo por `id`). Se dibujan en orden de profundidad, encima de todo y sin oclusión: van mucho más alto que cualquier edificio. De día llevan el faro rojo que destella y los estrobos blancos de las puntas de las alas. De noche, en `#beam` encima del tinte (`lucesAviones`, desde `noche.js`), también las de navegación (roja a la izquierda, verde a la derecha y blanca en la cola) y, si bajan bajo 1 500 m, el faro de aterrizaje. Con panza de burro, los que van sobre la nube (más de ~500 m) se ven hasta 55 % más transparentes.

**La ficha.** Un clic o un toque en un avión lo elige (ver [Selección](#selección)): lleva un anillo del color de acento con su filo oscuro y una raya punteada hasta su punto del suelo, sin oclusión como el avión (`drawAvionSel`; de noche se copia sobre el tinte como el resto de la selección). La ficha (`fichaAvion`) dice:

- el vuelo (o «Vuelo sin indicativo») y la aerolínea por las tres letras OACI (`AEROLINEAS`: las de `COLAS` más Boliviana de Aviación, GOL, JetBlue y unas de carga; si no está, «Avión»);
- la **altura de verdad**, no la achicada del dibujo, en metros redondeados a 10 y en pies. Es la del último dato corrida con su subida hasta ahora, como se dibuja. Es barométrica y sin corregir (la que da el transpondedor), así que puede diferir en decenas de metros de la del mapa;
- la velocidad en km/h, si sube o baja (m por minuto, desde `vs`) o va nivelado, y el rumbo en palabras y grados;
- de dónde viene y a dónde va, si la función tiene las rutas prendidas (abajo);
- de dónde salen los datos (OpenSky Network, adsb.lol o la muestra) y de hace cuánto es la posición;
- un enlace a ese avión en el mapa de adsb.lol (`#carda`, si el `id` es una dirección ICAO de 6 cifras hexadecimales). No lleva «Ver en OpenStreetMap» ni «Copiar enlace».

Los datos que faltan (`alt`, `vel`, `vs`, `rumbo` en `null`) se dicen «Sin dato» o no salen. La ficha se rehace cada segundo si cambió lo que dice (`seguirFicha`, desde `live()`), y se cierra sola cuando el avión se va de la lista (tras desvanecerse).

La cámara sigue al avión elegido (`seguirCamara` desde `tick()`, antes del cuadro, como al caminar; `pasoCamara(dt)` también desde `tinyLima.step`). En cada paso se mueve lo mismo que se movió el avión y además, de a poco (`1 − e^(−3·dt)`), lo trae al centro de la pantalla a la altura a la que se dibuja (`zDibujo`); en una pantalla angosta un 10 % más arriba, como `encuadre()`, para que no quede debajo de la ficha. Con `prefers-reduced-motion` salta derecho al centro. En celular va a 30 pasos por segundo, como la capa viva, porque seguirlo repinta el fondo. No pasa de ±60 km, el mismo tope que la dirección de la página: un avión que se aleja más sale de la pantalla y la ficha sigue abierta.
- Acercar o alejar (rueda, botones, pellizco) no lo suelta: la cámara vuelve a centrarlo.
- Moverla más de 8 px sin cambiar el zoom sí lo suelta: arrastrar, las flechas, el minimapa, el botón de inicio, caminar. Se nota porque la vista ya no está donde la dejó el último paso (con dedos en la pantalla se compara con donde estaba antes de tocar). Lo poco que corre un dedo al tocar, o antes de que llegue el segundo de un pellizco, no cuenta. La ficha sigue abierta y la cámara se queda donde quedó.
- Volver a elegirlo (o elegir otro) lo vuelve a seguir. Con dedos en la pantalla o durante un vuelo de la cámara, espera.

**De dónde viene y a dónde va.** Ni OpenSky ni adsb.lol lo dicen en `/api/aviones`. La única fuente sin clave que se encontró que responde bien (noviembre de 2026) es [adsbdb](https://www.adsbdb.com/) (`/v0/callsign/VUELO`): da el aeropuerto de origen y de destino por el indicativo, con un 404 si no lo conoce. (La `routeset` de adsb.lol respondía vacía; la de adsb.im responde, pero no está documentada y no conocía varios vuelos de LATAM Perú.)

- **La licencia de adsbdb** dice que sus rutas no se pueden copiar, publicar ni meter en otra base de datos sin permiso explícito de su autor, David J Taylor (Edimburgo). Servirlas desde la función y su CDN a los visitantes es publicarlas. Por eso las rutas están **apagadas** salvo con la variable de entorno `RUTAS=adsbdb`, que solo se debería poner con ese permiso por escrito. Apagadas, la función responde `ruta: null` con `error: "apagado"` y la ficha va sin ruta.
- El visor pide `/api/aviones?ruta=VUELO` una sola vez por vuelo y solo al abrir su ficha (`rutaDe`, guardado en un `Map` mientras dure la página). Mientras llega, la ficha va sin ruta; `seguirFicha` la redibuja cuando llega.
- La función (`ruta`) solo acepta indicativos de 3 a 8 letras y números, y devuelve una forma propia, `{vuelo, ruta: {origen, destino} | null, fuente}`, cada punta con `iata`, `icao`, `ciudad`, `nombre` y `pais`. Siempre responde 200, guardado en la CDN 12 h si conoce la ruta, 6 h si no (o si están apagadas) y 5 min si adsbdb falla. Mientras la función siga caliente guarda también cada ruta (`_rutas`, hasta 500).
- adsbdb da la ruta por el indicativo, y a veces es vieja o la de la vuelta. La ficha solo la muestra si calza con lo que hace el avión (`creible`): una ruta sin Lima (SPJC) solo si va a más de 6 000 m (de paso); bajo los 4 000 m, uno que sube más de 2 m/s no puede estar llegando a Lima ni uno que baja saliendo. Si la muestra, dice «ruta de adsbdb.com» en la fila de los datos.

**En local**, `python servidor.py 8642` sirve la carpeta como `http.server` y además `/api/aviones` con el mismo código de la función (y su memoria de la última respuesta). `python servidor.py 8642 --muestra pruebas/aviones_muestra.json` devuelve esa muestra corrida a la hora de ahora, sin gastar créditos: 6 aviones inventados sobre Miraflores y 2 de verdad, y en `?ruta=` las `rutas` del mismo archivo (sin preguntar a adsbdb): 4 que se muestran y una que no calza (SKU5110, que sube a 3 500 m y dice que llega a Lima). Desde la consola, `tinyLima.cargarAviones(r)` carga una respuesta a mano.

### Aviones simulados

Como los de verdad casi nunca pasan por la pantalla, el aeropuerto tiene además sus aviones simulados (`visor/aeropuerto.js`): **no son vuelos de verdad** y la ficha lo dice. Solo existen si la escena trae `aero` (la zona del aeropuerto, ver [datos-osm.md](datos-osm.md#el-aeropuerto)); `?simulados=no` los apaga.

**La geometría.** `render.py` exporta en `aero` el grafo de las calles de rodaje (los nodos que comparten los ways de OSM), las dos pistas como lista de nodos de ese grafo y los 166 puestos con su línea de entrada. Al cargar (`armar`), el visor une todo en un grafo: el rodaje cuesta su largo y la pista 20 veces más, así que solo se rueda por ella para cruzarla. Los caminos salen de un Dijkstra (`camino`). La cabecera de cada pista es la del norte (16L y 16R): se despega y se aterriza hacia el sur-sureste.

**El ciclo.** Cada avión pasa por estas fases (`o.fase`); la ficha las junta en seis estados:

| Fase | Qué hace | Estado en la ficha |
|---|---|---|
| `puerta` | estacionado en su puesto, con la nariz hacia la terminal, 60 a 200 s | En puerta |
| `remolque`, `giro` | lo empujan para atrás por la línea de su puesto (1.6 m/s) y gira parado hacia la calle de rodaje | Rodando |
| `rodaje` | va a la pista que le queda más cerca por las calles de rodaje (la de camino de menor costo hasta su cabecera; de los puestos de la terminal suele ser la 16L) y rueda a 12 m/s (5 en las curvas cerradas) hasta el punto de espera, el último del camino a 80 m o más del eje de la pista | Rodando |
| `espera` | espera 8 a 20 s y entra cuando la pista está libre: nadie entrando, despegando o frenando, ni nadie en la final a menos de 12 km (a los 140 s entra igual) | Esperando |
| `entra`, `alinea`, `carrera`, `ascenso` | entra a la cabecera, gira al rumbo de la pista, acelera a 2.2 m/s², a 74 m/s levanta la nariz y sube | Despegando |
| `ruta` | sube a 900 m 7 km adelante, cruza dos puntos del mapa a 2 000 y 2 800 m y se va hacia su ciudad a 4 200 m; a 48 km se desvanece | En vuelo |
| `llega` | aparece a 46 km, del lado de su ciudad, a 3 600 m; cruza dos puntos del mapa bajando y llega a la final (16 km, 900 m; 9 km, 470 m) | En vuelo |
| `final`, `frenada` | sigue el eje de la pista por la senda de 3°, toca a 350 m de la cabecera y frena a 2.4 m/s² hasta 15 m/s | Aterrizando |
| `aPuerta` | sale por la primera calle de rodaje que tiene a 30 m o más adelante y rueda a un puesto libre (uno al azar de los 6 más cercanos) | Rodando |

Al llegar a su puesto vuelve a `puerta` con otro vuelo y otra ciudad, y después sale otra vez. Los puntos del mapa que cruzan son el centro de cada zona y 11 lugares de Lima (el Centro, San Isidro, Barranco, Chorrillos, La Molina, Los Olivos, el Callao…), dos al azar y el primero a más de 5 km de donde está el avión: así pasan por todo el mapa. Las ciudades son 18 (Cusco, Arequipa, Iquitos, Santiago, Bogotá…); el rumbo sale de su lat/lon. En el aire giran como mucho 4° por segundo, inclinados en el viraje; suben a 12 m/s y bajan a 8 como mucho.

**Cuántos.** Al cargar hay 8 estacionados (el primero sale a los 4 s, los demás entre 20 s y 4 min), 2 que ya vienen llegando y 1 que se va cruzando el mapa. Llega uno nuevo cada 50 a 110 s mientras haya menos de 3 en camino, menos de 14 en total y algún puesto libre. En 2 h de simulación sin dibujo había de 6 a 13 a la vez.

**En el suelo no se chocan.** Uno que rueda frena detrás de otro que está en el suelo a menos de 75 m por delante (`delante`), si van más o menos en el mismo sentido. Uno que viene de frente no lo frena: en una misma calle no tienen cómo cederse el paso, así que se cruzan. Si dos se frenan entre sí, pasa el de vuelo menor; y si uno lleva 45 s parado detrás de otro que no está en la fila de la espera, sigue sin mirar por 15 s. En 4 corridas de 2 h ninguno quedó trabado.

**El dibujo.** El mismo avión de 36 m que los de verdad (`drawAvion`), con otra librea: fuselaje ámbar con la panza más oscura, alas y motores verde azulado, una franja crema y la deriva de uno de tres colores. Aerolínea inventada, Tiny Air, con vuelos `TNY 100` a `TNY 999`. En el suelo y bajando llevan el tren de aterrizaje. Bajo los 60 m se dibujan a su altura de verdad, con sombra, y los tapan edificios y árboles como a un auto (`occluders`, `drawOccluded`; de lejos, `hiddenTiny`); más arriba van encima de todo, como los de verdad, a la altura achicada de `zDibujo`. De lejos son una cruz ámbar.

**Las luces** (`lucesAeropuerto`, desde `noche.js`, en `#beam`). En la puerta, apagadas. Rodando, las de navegación, el faro rojo y el de rodaje (el de aterrizaje). En la pista y en el aire, también los estrobos. El de aterrizaje va en la carrera, en la final, al frenar, rodando y al subir o bajar bajo 1 500 m. A uno que tapa un edificio no se le ven las luces.

**La ficha.** Se eligen con el mismo clic que los de verdad (`pickAeropuerto`, si no hay uno de verdad ahí). La ficha (`fichaSimulado`) dice el vuelo, «Tiny Air · avión simulado», el estado, qué hace ahora («Rodando a la pista 16L», «Esperando para entrar a la pista 16R»…), de dónde viene y a dónde va, la altura y la velocidad si se mueve, y en los datos «Simulado en el visor: no es un vuelo de verdad». No lleva enlace. Se rehace cada segundo, la cámara lo sigue como a uno de verdad y se cierra cuando se va del mapa.

**El paso.** `simAeropuerto(dt)` corre desde `simulate` (`visor/transito.js`), así que con la animación apagada o con `prefers-reduced-motion` se quedan quietos.

### Semáforos y pares

Salen del grafo de calles al cargar (`armarCruces` en `visor/transito.js`), sin datos de OSM sobre semáforos:

- **Dónde hay semáforo**: donde se cruzan dos avenidas (`primary`, `secondary` o `tertiary`) de nombres distintos, en ángulo (no una que sigue de largo ni la misma que se abre en dos). Un cruce de calzadas separadas son varios nodos del grafo: los que están a menos de 28 m (`JUNTA`) se juntan, los pares más cercanos primero, en un solo cruce de no más de 50 m de punta a punta (`ANCHO`) con un solo semáforo. A distinta altura no se juntan (un puente sobre la Vía Expresa). Con el mapa actual salen 154 contando las zonas de `tiles/z/` que el visor carga junto con Miraflores; en Miraflores sola son 41 (todos al norte del borde sur de antes: en el tramo que se sumó hasta Barranco no se cruzan dos avenidas de nombre distinto).
- **Ciclo**: las entradas al cruce se reparten en dos grupos. El grupo 0 es el eje de la avenida más importante que entra (`RANK`) y tiene el verde largo, de 25 a 35 s; el grupo 1, lo que llega de costado, de 15 a 25 s. Cada cambio lleva 3 s de amarillo y 1.5 s de todo en rojo. Cada semáforo tiene su desfase al azar, así que no hay olas verdes. El reloj solo avanza con la simulación: con la animación apagada, o durante un giro, las luces se quedan como están. Solo se para al entrar al cruce, nunca en los tramos de adentro (entre las dos calzadas), o se traba.
- **Línea de parada** (`linea`): antes de la calzada que se cruza (su mitad más un metro, entre ~2.5 y 8 m antes del nodo), no en medio de ella. Puede caer en el tramo anterior: el auto mira el alto más cercano en su tramo y en los de su ruta (`altoDelante`).
- **Frenar o seguir** (`debeParar`): en amarillo para si le alcanza frenando a 4 m/s²; en rojo, si le alcanza a 8 m/s². Si no le alcanza, sigue y ya no mira esa luz (se cuenta en `trafico.enRojo` si ya era roja). Los de atrás frenan por el de adelante, así que se arma la cola.
- **Pare**: donde una calle chica (`residential`, `unclassified`, `living_street`) llega a una avenida, fuera de los cruces con semáforo. El auto para en la línea, espera 1 s y sigue cuando por la avenida no viene nadie a más de 1.5 m/s a menos de 25 m del cruce, o a los 8 s aunque venga.
- **Trabados**: el que espera una luz o un pare no cuenta como trabado, ni los de la cola que ven ese alto en su ruta (a menos de ~60 m, `VE`). Los que quedan más atrás sí van sumando, así que el tope para darlo por trabado subió a 75 s (60 s el Metropolitano), más que un rojo entero y lo que tarda en salir la cola. Pasado ese tiempo sin moverse, el auto reaparece en otra calle y se cuenta en `trafico.trabados`.
- **Metropolitano**: no mira los semáforos (va por su `busway`, en la zanja).
- **Postes**: uno por entrada al cruce (los que entran juntos comparten uno), 454 en total. Van en la vereda de la derecha, a la altura de la línea. Si ahí hay otra calzada (rotondas, calzadas separadas) o un edificio (`sitioLibre`), se corren 2 o 4 m hacia atrás o, en una vía de un sentido, a la izquierda. Si no hay sitio, esa entrada queda sin poste, aunque la luz igual funciona. El poste es gris, de 3.6 m, con una cabeza oscura arriba y la luz del grupo de esa entrada (verde, ámbar o roja) en sus cuatro caras, así se lee igual desde las 8 vistas. Se ordenan con los demás móviles. Con 6 px por metro o más (`POSTE_PPM`) se dibujan como caja y se tapan con `moverBox` / `occluders`, como los autos; con menos, son tres rectángulos y se prueba si se ven solo en un punto a 3 m de altura (`hiddenTiny`). Con el dibujo de lejos (`TINY_PPM`) no se dibujan.

## Día y noche

El botón de la hora (arriba, junto a **Maqueta**; muestra un sol o una luna y p. ej. «Día 15:00») abre un panel con cuatro modos y un deslizador:

| Modo | Qué hace |
|---|---|
| **Ahora** (`ahora`) | el modo con que abre el mapa: la hora del dispositivo de quien mira (su reloj y su zona horaria), que avanza sola en tiempo real |
| **Ciclo** (`auto`) | el tiempo pasa solo: un día entero cada `DAY_SEC = 240` s, desde la hora que había |
| **Día** / **Noche** | hora fija: 12:00 o 22:00 |
| Deslizador **Hora** | fija la hora a mano (pasos de 15 min); el modo pasa a `fija` |

`N` pasa de un modo al siguiente (Ahora → Ciclo → Día → Noche → Ahora). Con la **Animación** apagada (o con `prefers-reduced-motion`) el ciclo no avanza: la hora se queda quieta.

Cómo se dibuja, sin regenerar ni redibujar los cuadros del mapa:

- **Tinte**: `lightAt(h)` interpola claves por hora (`TINT`, `LEVEL`, `WINF`): amanecer rosado 5:00–7:30, día sin tinte, atardecer cálido 16:30–18:30 y azul oscuro de 19:30 a 5:00. El color va a `#tint`, que multiplica todo lo de abajo. De día `#tint`, `#glow` y `#beam` quedan en `display: none`.
- **Ventanas** (`prepWindows`): por edificio, puntos repartidos en las caras de su prisma (cada ~3.2 m de ancho y uno por piso de 3 m, sin la planta baja en los de 7 m o más), ordenados por un hash fijo. En los edificios con partes (`x`) también llevan ventanas las partes marcadas con `w` (la torre del Marriott); las puntas (`apex`) y las partes de 4 m o menos no. A cada hora se prende la fracción `win` de la lista (12–50 % según la hora), así que las mismas ventanas quedan prendidas y no parpadean. `win` va en pasos de 5 % para que el caché de `#glow` no se rehaga a cada rato.
- **Faroles** (`prepNight`): cada 30 m a los dos lados de las calles y cada 22 m en los senderos de los parques (incluidos los del malecón), sin repetir en una grilla de 9 m y sin caer dentro de un edificio. Unos 2 900 en total; se calculan una vez la primera noche (~130 ms). Cada módulo de estación del Metropolitano lleva además una luz fría (`STPOOL`) sobre el andén. No muestra foco y se pinta después de su propio techo, así que de noche la estación se ve encendida.
- **Oclusión**: `#glow` se pinta como el mapa, de atrás hacia adelante. Primero lo de abajo (Costa Verde), luego se borra la silueta de la meseta (`PLAT`), después lo de arriba. Antes de cada edificio se borran su techo y sus caras visibles (`destination-out`), y de cerca también la copa de los árboles; así una luz detrás de un edificio queda tapada en las 8 vistas y en cada cuadro del giro (todo sale del proyector `P`). En `#beam` los faros y conos usan el mismo rayo que la capa viva de lejos (`hiddenTiny`), con el cono más corto si su punta queda tapada.
- **Caché de `#glow`**: se pinta con un margen del 18 % alrededor de la pantalla. Al arrastrar o hacer zoom (escala entre 0.7 y 1.45) solo se mueve con un `transform` CSS, y la capa nueva se pinta **por partes** (`SLICE = 6` ms por cuadro, con un generador que cede) en un lienzo aparte mientras se sigue viendo la vieja corrida: empieza cuando lo que sobra del margen baja del 60 % (`REDO`), cuando la escala se aleja más de 15 % de 1, 250 ms después de que el zoom se detiene o al cambiar el paso de ventanas. Al terminar se copia a `#glow` si la vista sigue siendo la suya corrida o escalada. Solo se pinta de una vez si la vista sale del margen antes de que esté lista, y en cada cuadro de un giro. Si pintarlo costó más de 12 ms, durante el giro se oculta y aparece al llegar.
- **La meseta en `#glow`**: el borde de la meseta (18 000 puntos) se arma una sola vez como `Path2D` en metros y se rellena con la transformación de la vista. Armarlo en cada pintado costaba 20–45 ms.
- **De lejos** (`TINY_PPM`): las ventanas se dibujan como puntitos de 1 px, los faroles como un brillo chico (`FARL`) y los autos y buses con un solo punto de luz y sin cono; no se borran los árboles.
- `snapshot()` incluye el tinte, las luces y el velo de la garúa.

## Garúa y clima

De junio a octubre Lima vive bajo la panza de burro: nubes bajas y grises, una neblina que sube del mar y se pega al acantilado, y la garúa, una llovizna tan fina que casi no moja. El visor la dibuja según el clima de verdad, y el mar sigue al oleaje de verdad.

**De dónde sale el clima** (`visor/clima.js`): de [Open-Meteo](https://open-meteo.com/) (CC BY 4.0; gratis para uso no comercial), sin clave, desde el navegador. Son dos pedidos, que solo llevan coordenadas:

- El pronóstico en −12.12, −77.03 (Miraflores): temperatura, humedad, nubes (totales y bajas), visibilidad, precipitación, código del tiempo y viento.
- El oleaje en −12.14, −77.06 (mar adentro; el modelo lo resuelve en −12.125, −77.125): altura, periodo y dirección de las olas.

Se pide al abrir y después cada 30 min, y nunca con la pestaña oculta: se revisa cada minuto y al volver a la pestaña. La última respuesta se guarda en `localStorage` (`tinylima.clima`). Si tiene menos de 30 min se usa sin pedir; si tiene menos de 6 h sirve cuando el pedido falla. Cada pedido se corta a los 8 s.

**Sin datos** (sin red, Open-Meteo caído o más de 6 h sin respuesta) se simula según la fecha del dispositivo (`simular()`):

- Por mes: gris de 0.9–0.95 de junio a septiembre, y 0.1–0.15 de enero a marzo, interpolado entre meses.
- Por hora: más cerrado en la mañana; en las tardes de verano abre el sol.
- Viento: la brisa del sur-suroeste (200°), de 9 a 18 km/h, más fuerte a las 15:00.
- Oleaje: el mar de fondo del sur, de 1.2 m y 12 s en verano a 1.8 m y 14 s en invierno.

Nunca sale un aviso: el letrero bajo los botones del clima dice de dónde viene lo que se ve («Open-Meteo · 18 °C · olas 1,8 m», «Open-Meteo (guardado)…» o «Simulado según la fecha…»).

**Del clima al cielo** (`cieloReal()`): tres números entre 0 y 1, en `cielo`.

- `gris` sale de las nubes bajas, y es al menos 0.9 con neblina (códigos 45 y 48).
- `bruma` sale del gris, de la visibilidad (menos de 10 km) y de la humedad (sobre 80 %).
- `llovizna` sale de los códigos de llovizna (51–57) o de lluvia (61–82). Con el cielo muy cerrado y la humedad sobre 88 %, va una garúa fina (0.25) aunque el modelo no la marque: casi nunca la marca.

Lo que se ve (`cieloVisto`) va hacia lo pedido en unos segundos (sin animación, de una vez), así que un cambio de clima no salta.

**El control**: en el panel de la hora (botón de la hora, arriba a la derecha) hay tres botones más y el letrero:

| Modo | Qué hace |
|---|---|
| **Real** (`real`) | el clima de Open-Meteo, o el simulado. Es el modo con que abre el mapa |
| **Sol** (`soleado`) | siempre despejado: sin velo, sin neblina, sin garúa |
| **Garúa** (`garua`) | siempre la panza de burro: gris 0.95, neblina 0.8, garúa 0.7 |

`G` pasa de un modo al siguiente (Real → Sol → Garúa → Real). El modo va a la dirección como `&clima=…`. El oleaje es siempre el de verdad (o el simulado), con cualquier modo.

**Cómo se dibuja** (`visor/garua.js`, llamado por `live()` después de `drawNight`), sin tocar los cuadros del mapa:

- **El velo** (`#cielo`): un degradado vertical, más denso arriba de la pantalla (lo lejano), de opacidad hasta ~0.45 con el gris al máximo. De día es gris azulado. De noche es pardo anaranjado y más tenue: el sodio de la ciudad rebotando en las nubes. Así el gris tiñe también las ventanas y los faroles, que quedan debajo; los faros de `#beam` van encima. Solo se tocan los estilos cuando cambia el color redondeado. `cieloOver()` pinta lo mismo en `snapshot()` y en la muestra.
- **La neblina del mar**: manchas suaves (un solo sprite de degradado radial, aplastado) en `#fx`, una cada 4 carriles del mar a 12–50 m mar adentro y a 3–12 m de alto. En el 70 % de los carriles va además otra pegada al pie del acantilado, a 16–42 m de alto. Van y vienen a lo largo de la orilla y respiran despacio. Viven en metros del mundo, así que siguen la costa en las 8 vistas. Si un edificio o la meseta tapa el centro de una mancha, no se dibuja (`hiddenTiny`, guardado por rumbo como el mar).
- **La garúa**: hasta 420 rayitas claras de 11 px (según el área de la pantalla), apenas visibles. Caen despacio y se corren de lado según el viento proyectado en la pantalla, así que cambian con el giro. Van en un solo trazo.
- **El sol**: con el cielo cerrado los destellos del mar casi no brillan.

La neblina y la garúa tienen su propio reloj, que solo avanza con la animación prendida.

**El mar** sigue al oleaje de `clima.olas` (el de verdad o el simulado, con cualquier modo del cielo), siempre dentro de un rango que se vea bien:

- **El periodo** (9 a 17 s) es lo que tarda una ola en llegar desde 90 m. La fase se acumula (`seaU`), así que un periodo nuevo no hace saltar las crestas.
- **La altura** da una fuerza `seaForce()`: 0 con 0.4 m o menos, 1 con 2.6 m o más. Con la fuerza suben:
  - cuántos tramos rompen: del 45 al 95 %;
  - lo blanca y ancha que es la espuma;
  - lo lejos de la orilla que rompe: de ×0.7 a ×1.3;
  - cuántos surfistas hay en el agua: de 4 a 16;
  - qué tan seguido toman una ola: del 30 al 60 %.
- **Los surfistas que sobran** (`fuera`) salen del agua solo mientras esperan, nunca a media ola ni el elegido. No se simulan, no se dibujan ni se pueden elegir. Los que faltan entran remando desde 8–20 m de la orilla.

El viento queda en `clima.viento` para quien lo necesite: `vel` en km/h; `dir` en grados, de dónde viene (como en meteorología); y `vx`, `vy` en m/s hacia dónde sopla, en los ejes del mundo (x al este, y al norte). Se actualiza en el mismo objeto.

## Fechas del calendario

Decoraciones que el visor prende solo según la fecha del dispositivo, como la hora del día. Son capas vivas: no tocan el render ni los cuadros del mapa.

| Fiesta | Desde | Hasta (sin incluir) | Qué se ve |
|---|---|---|---|
| `navidad` | 1 de diciembre, 0:00 | 1 de enero, 2:00 | el árbol del Parque Kennedy, luces de colores en los árboles de los parques y Papá Noel cruzando el mapa |
| `anoNuevo` | 31 de diciembre, 22:00 | 1 de enero, 2:00 | fuegos artificiales sobre la Costa Verde |

Navidad dura hasta las 2 del 1 de enero para que el árbol y Papá Noel no se vayan en medio de los fuegos.

**La fecha** (`visor/fechas.js`): el día sale de `ahora()`, la fecha del dispositivo, y la hora sale de la del visor (`hour`). Así, con `&hora=noche` o el ciclo, la hora elegida y la fiesta no se contradicen: el 31 con `&hora=23:30` hay fuegos.

`&fecha=` o `setFecha()` fuerzan otra fecha. Es un desfase sobre el reloj: el tiempo sigue corriendo desde ahí, así que con `&fecha=12-31T23:59` (y la hora en **Ahora**) llega la medianoche como cualquier noche. La hora de `noche.js` también sale de `ahora()`. Sin `THH:MM` se queda la hora del reloj. Las fechas son en hora local, como las del dispositivo.

**El árbol del Parque Kennedy** (`visor/navidad.js`):

- Tiene 14 m de alto y 4 pisos de copa con guirnaldas, bolas y una estrella, más regalos al pie.
- Se pone en el punto del parque más lejos de los árboles, los senderos y los bordes (busca con paso de 2 m).
- Es un adorno de `drawMovers` (`adornos` en `visor/moviles.js`): se ordena y se tapa como un móvil más, en las 8 vistas y en medio del giro, y de lejos se dibuja chico.
- De noche se le prenden en `#beam` las bolas, una espiral de 46 focos y la estrella, borrados por lo que tiene delante (`drawOccluded`).

**Luces en los parques**: de noche, la mitad de los árboles de cada parque (un sorteo fijo, `hash01`) lleva puntos de luz de 5 colores con su halo, que titilan con la animación. Cada luz se tapa con el mismo rayo que los faros (`hiddenTiny`), guardado por rumbo y calculado de a 250 por cuadro.

**Papá Noel**:

- Vuela en su trineo con 9 renos (Rudolph adelante, con la nariz que brilla de noche) a 142 m, por encima del techo más alto (`maxTop` + 25).
- Recorre todo el mapa: da una vuelta cerrada por todas las zonas dibujadas (`scene.bboxes`), en el orden más corto (`vuelta()`; con hasta 8 zonas prueba todos los órdenes). Con las cinco de hoy es Miraflores, Cercado, el aeropuerto, Ancón y Ate, unos 100 km.
- Cada zona la cruza entera en una recta de borde a borde (150 m de margen afuera), a 45 m/s, con un rumbo más o menos hacia el centro y corrida a un lado al azar. Eso toma de 40 s (Ate, Ancón) a casi 2 minutos (Cercado, el aeropuerto).
- De una zona a la siguiente vuela sobre la maqueta en una curva (Bézier cúbica) que sale y llega con el rumbo de los cruces, así el trineo no gira de golpe. Tarda de 10 a 40 s según la distancia: sale y llega a 45 m/s y en el medio acelera (hasta ~1.700 m/s en el tramo de Ancón a Ate).
- Una vuelta dura unos 7,5 minutos, así que sobre cada zona pasa una vez cada 7,5 minutos más o menos.
- La primera pasada, al prenderse Navidad, cruza la zona que se mira por el punto del suelo que queda al centro de la pantalla, y entra por el borde de la pantalla: se ve a los 1,5 s. Después sigue su vuelta y la cámara no lo mueve.
- Con la animación apagada se queda quieto donde está. Si recién aparece, queda en medio de la pantalla.
- Se dibuja con cajas como los buses (`drawBox`). De día va en `#fx`. De noche va en `#beam`, con el tinte aclarado (lo alumbra la ciudad desde abajo), para que se lea contra el mapa oscuro.
- En el [minimapa](#interfaz-y-controles) es un punto rojo con borde blanco. Si va por otra zona, una flecha roja en el borde del minimapa apunta hacia él. `navidad.js` da su lugar (`papaNoelEn()`) y `live()` llama en cada cuadro a `vivoMinimapa()`, que repinta lo de encima del minimapa (no el fondo guardado) solo si la marca se movió medio píxel o más.

**Fuegos de Año Nuevo** (`visor/fuegos.js`):

- Los cohetes salen de la orilla de la Costa Verde (`scene.terrain.sea.tracks`), entre 25 m tierra adentro y 30 m mar afuera. Revientan de 40 a 110 m sobre la meseta, unos 3 s después.
- Cada uno abre una esfera de 52 chispas (a veces de dos colores) o una palmera de 34. Las chispas caen con gravedad y roce, dejan cola y se apagan de a pocas.
- Solo se lanzan los que revientan a la vista.
- El ritmo, en cohetes por segundo en toda la costa (`ritmo()`):

  | Hora | Cohetes por segundo |
  |---|---|
  | 22:00–23:48 | 0.25 |
  | 23:48–0:00 | la cuenta regresiva: sube hasta 2.75 |
  | 0:00–0:20 | el reventón: 7 |
  | 0:20–1:00 | baja a 1 |
  | 1:00–2:00 | casi nada, hasta 0.2 |

- Van en `#beam` con `"lighter"` y solo de noche. Un cohete detrás de un edificio o de la meseta se tapa entero (un `hiddenTiny` mientras sube; sus chispas heredan el de donde reventó).
- Todo está en metros del mundo, así que se ve bien en las 8 vistas y en el giro.

**Para sumar una fiesta** (Fiestas Patrias, el Señor de los Milagros):

1. Agregar su línea en `FIESTAS` (`visor/fechas.js`), con `desde` y `hasta` como `[mes, día, hora]`. Si el hasta es antes que el desde, cruza el año.
2. Escribir su módulo con `setupX(sc)` y `drawX(...)`. `drawFiestas` le pasa las horas que van desde que empezó, o `undefined` si no toca.
3. Agregar una línea en `setupFiestas` y otra en `drawFiestas` (`visor/fiestas.js`).

La prueba `fechas` comprueba los tres casos: un día normal, diciembre y la medianoche del 31.

Límites:

- Solo Miraflores tiene orilla (`sea.tracks`), así que en Cercado, Ate y Ancón no hay fuegos. Las luces de los parques sí están en todas las zonas, y Papá Noel pasa por todas en su vuelta (no por los distritos que solo están en la maqueta).
- El árbol de Navidad es solo el del Parque Kennedy.
- Con el ciclo del día, la hora da la vuelta a las 24 pero la fecha sigue en el 31: los fuegos se cortan en esa vuelta en vez de seguir hasta las 2. Con la hora en **Ahora** o `&fecha=…T23:59` llega el 1 de enero de verdad.

## Sacar una muestra

Arma con lo que se ve una tarjeta PNG con la franja de la marca, como la de [la portada](design-system.md#portada). El botón de la muestra (`#muestrab`, en la columna de la derecha debajo de la lupa) abre un panel para elegir el formato y sacarla; la tecla `S` la saca directo, con el último formato elegido. Ejemplos: [apaisada, de día](muestras/tiny-lima-huaca-pucllana.png) (1280 × 853, ventana de 1280 × 800), [vertical, de noche](muestras/tiny-lima-huaca-pucllana-telefono-noche.png) (1500 × 1875, teléfono de 375 px) e [historia](muestras/tiny-lima-huaca-pucllana-historia.png) (1080 × 1920, el mismo teléfono).

**Formato.** Hay tres (`FORMATOS`):

- **Apaisada 3:2**: la proporción de una postal y de una foto, que entra entera en un chat o en un tuit. La franja va debajo del mapa.
- **Vertical 4:5**: la más alta que un feed muestra sin recortar. La franja va debajo del mapa.
- **Historia 9:16**, para las historias de Instagram y de otras redes: justo **1 080 × 1 920 px**, porque si la red la achica el pixel se emborrona. El mapa llena la tarjeta entera y la franja va encima, subida 250 px del borde de abajo para que no la tapen la caja de respuesta ni los botones de la red (un margen aproximado: no se midió en Instagram). Lo elegido queda al centro del espacio entre el borde de arriba y la franja.

El elegido se guarda en el navegador (`localStorage`, clave `tinyLima.muestra`) para la próxima vez y para la tecla `S`. Sin elegir, va según la pantalla: vertical si es más alta que ancha y apaisada si no.

En apaisada y vertical, el ancho es el de la pantalla en px del lienzo (hasta 2 560), agrandado por el entero `s` más chico que llegue a **1 200 px** (apaisada) o **1 080 px** (vertical): un teléfono de 375 px con `dpr` 2 da 750 × 2 = 1 500 px de ancho. Si la pantalla es baja para la proporción, manda el alto: el recorte se angosta hasta que la tarjeta quede en su proporción (se vuelve a medir hasta que no cambie, porque el alto de la franja depende del ancho), y si así no llega al ancho pedido se prueba con `s` + 1, hasta 8. En la historia, `s` es el entero más chico con el que un recorte de 1 080 / `s` × 1 920 / `s` px entra en la pantalla: en ese teléfono, 540 × 960 agrandado × 2, y en una ventana de 700 × 360 con `dpr` 2, 360 × 640 agrandado × 3. En una ventana diminuta, con menos de 240 px de lienzo de alto, sale más chica, con `s` = 8. Así una red no la vuelve a agrandar con suavizado.

**Panel.** `#muestrab` abre `#muestras` (un `.panel` como el de la hora; abrir uno cierra el otro) a la izquierda del botón, con el pie a su altura y sin salirse de la pantalla. Tiene los tres formatos, con `aria-pressed` en el elegido (o en el que tocaría según la pantalla), y el botón para sacarla, `#muestrago`: «Compartir» en una pantalla táctil que puede compartir archivos (`navigator.canShare` con un PNG de prueba, la misma pregunta que al sacarla) y «Descargar» en lo demás. Ese botón llama a `sacarMuestra()` sin nada antes, porque el menú de compartir necesita el toque reciente. Al compartir o bajar, el panel se cierra (y el foco vuelve a `#muestrab` si estaba adentro). Si se cancela el menú de compartir, queda abierto; si compartir falla por otra cosa, se baja y se cierra; si la tarjeta no se puede armar, queda abierto con el aviso. `Esc` lo cierra antes que el panel de la hora y la ficha.

**Qué lleva.**

- Arriba, el mapa como se ve: `#map` y `#fx` con el color de la maqueta (`saturate(1.35) contrast(1.06)`, sin el desenfoque: tapa lo que se quiere mostrar), y encima el tinte y las luces de la noche (`nightOver`). El recorte va centrado en lo elegido (también un surfista, que no tiene dirección propia) o en el centro de la pantalla y se agranda con `imageSmoothingEnabled = false`.
- Una banda oscura (`--bg`) con «tiny» (Tiny5, `--accent`) y el nombre de la ciudad (Anybody 800, `--ink`, con el ancho `--wm-wdth` y la proporción `--wm-k` del letrero) a la izquierda. A la derecha, el nombre de lo elegido (el título de la ficha) y una línea con las coordenadas, la fase y la hora («12°06'41" S · 77°02'02" O · DÍA 15:00»). Sin lugar elegido, solo la línea, con las coordenadas del centro de la vista. Lo mismo si lo elegido quedó fuera de la vista: la tarjeta muestra solo lo que se ve, y su dirección es la de la vista (`#v=…`, con `dirAhora(false)`), no la del lugar. Si no cabe al lado del nombre, va debajo.
- El papel (`--papel`, el de la ficha, más oscuro de noche) con la dirección a la izquierda (`tinylima.com/#huaca-pucllana`, o `#v=…` si no hay lugar; sale del `<link rel="canonical">` sin `https://` ni `www.`) y el texto del letrero (`.sign .tag`, «MUESTRA 01 / 43 · MIRAFLORES · 83 M») a la derecha. Si no caben en una fila, van en dos.

Todos los datos salen de la página (letrero, ficha, tokens de color de la marca, dirección): nada es propio de Lima. Las medidas de la franja van en unidades `k = round(W / 600)`, así «tiny» cae en un múltiplo de 8 px. Las coordenadas salen de `aLatLon()`, la proyección de `motor.py` (`to_w`) al revés, con el mismo origen que el resto del mundo: el centro de `zonas.ORIGEN_BBOX` (`LAT0`, `LON0`, exportados de `visor/aviones.js`). El centro del recuadro de Miraflores (`views[0].bbox`) ya no es ese origen desde que el recuadro creció al sur: con él la tarjeta daba un punto unos 354 m al sur.

**Salida.** En una pantalla táctil (`pointer: coarse`) que acepta archivos en `navigator.canShare`, se abre el menú de compartir del sistema con la imagen, el título y la dirección. Si se cancela no pasa nada; si falla por otra cosa, se baja. En los demás casos se baja `tiny-lima-<dirección>.png` (`tiny-lima-muestra.png` sin lugar, con un surfista o con lo elegido fuera de la vista; la historia termina en `-historia.png`) y sale el aviso «Muestra guardada». Mientras se compone, los dos botones (el de la columna y el del panel) quedan con `aria-busy` y no se puede volver a pedir. Si hay un giro o un vuelo en curso, espera a que termine (hasta 4 s).

## Caminar

Una persona que se maneja por las calles. Se entra y se sale con el botón de la persona (`#caminar`, en la columna de herramientas) o con `P`; `Esc` también sale, después de cerrar lo que haya abierto.

- **Dónde aparece**: en la calle o sendero más cercano al centro de lo que se ve (`ubicar()`, hasta 70 m y, si no hay, hasta 450 m). Si el mapa está lejos, vuela hasta ella con zoom `PASEO_Z = 2.2`; si ya está más cerca, conserva el zoom y solo se centra cuando esa calle quedó fuera de la pantalla; con `prefers-reduced-motion` va directo. Si no hay calles cerca, avisa y no entra.
- **Mando** (`mando()`): las flechas (se pueden combinar en diagonal; con `Mayús` corre) o, en pantallas táctiles, la palanca `#joy`, que además da la velocidad según cuánto se la empuje. La dirección es la de la **pantalla**: «arriba» es hacia arriba en lo que se ve, con cualquier giro del mapa. Soltar las teclas, abrir la ayuda o el buscador, o que la ventana pierda el foco, la detiene (`sueltaTeclas()`).
- **Por dónde camina** (`PASEO`): por la red de `roads` (menos el carril del Metropolitano) y `walks` de `scene.json`, con su altura: baja por las pistas del acantilado a la Costa Verde, entra a la zanja de la Vía Expresa por las rampas y cruza los puentes por arriba. Cada tramo es un corredor (la calzada más la vereda, recortada al edificio más cercano de su nivel y al recuadro de la zona) y la persona anda suelta dentro de la unión de todos: no entra a los edificios ni sale del mapa, y solo cambia de altura por la rampa (un puente y la calle de abajo no se tocan). Si lo pedido va a menos de 60° del eje de la calle, una guía la lleva por el carril y, en un cruce, a la bocacalle mejor alineada; contra el borde resbala o se detiene. `PASEO.build(scene)` arma la red una vez por escena, `spawn()` pone a la persona y `step(M, st, ix, iy, dt, velocidad)` la mueve.
- **Velocidad**: unos 75 px de pantalla por segundo, entre 5 y 14 m/s según el zoom (es un mapa: a paso real no se llegaría a ningún lado), y 1.8 veces más corriendo.
- **Cámara**: la sigue suave, con la persona al centro (`pasear()`). Arrastrar el mapa, hacer zoom y girar siguen funcionando; si el mapa quedó lejos, al volver a caminar regresa volando. No arranca en medio de un vuelo ajeno (una búsqueda, un enlace): espera a que aterrice. Si la persona ya no está en pantalla al empezar a caminar, se la vuelve a poner donde se está mirando.
- **Dibujo**: es un peatón más de la capa viva (`drawMovers`), un poco más grande (`big` 2.3) y con un anillo en el piso, así que los edificios la tapan como a los demás. Encima de todo lleva una flecha en `--accent` (`guia()`) para no perderla detrás de un edificio; de lejos queda solo un punto. De noche se vuelve a dibujar sobre el tinte (`yoDeNoche()`), como la selección.
- **Bucle**: `tick()` llama a `caminar(now)` antes de pintar. Con la animación apagada el bucle solo corre mientras hay un mando puesto (`andando()`); en celular va a 30 por segundo, como la capa viva.
- No se guarda en la dirección ni entre visitas: es un modo, no un lugar.

## Viajar entre zonas

`visor/viaje.js` une las zonas por el Metropolitano: se elige una estación y un articulado sale de la estación más cercana a lo que se mira, recorre el trazo de verdad y la cámara lo sigue hasta la otra. Así se pasa de Miraflores al Centro por la Vía Expresa, cruzando Surquillo, San Isidro, Lince y La Victoria en la [maqueta de fondo](#maqueta-de-fondo).

- **La línea** sale de `visor/lineas.json`, que escribe `lineas.py` a partir de la ruta «Regular C» de OSM (la que para en todas): el trazo de la relación hacia el norte (17 km, de Matellini a Ramón Castilla, en metros del mundo con `zonas.a_metros`) y las 24 estaciones con su distancia sobre el trazo (`s`). Los nombres salen de los `stop_area` de las paradas de los dos sentidos. Lo bajado de la API de OSM queda en `data/lineas/` (va en el repo): `python lineas.py` rehace el JSON sin red y `python lineas.py --bajar` lo baja de nuevo. No toca `render.py` ni las alturas, así que no hace falta rehacer GEM-15. Por ahora es la única línea; la Línea 1 sería otra entrada en `LINEAS` de `lineas.py`, pero ninguna zona dibujada la cruza todavía.
- **Dónde se elige**: la lista «Metropolitano: viajar a…» bajo la de zonas del minimapa (`#miniviaje`, se va con el minimapa plegado), o la ficha de una estación (`#cardv`, «Viajar en el Metropolitano a…»: sale de esa estación). La ficha de un módulo pone además el nombre de la estación cuando OSM no lo trae, como en las del Centro (`estacionDe()`: la de la línea a menos de 300 m).
- **El viaje**: primero un vuelo corto a la estación de salida si la vista no está ahí (`despegar`, fase `despegue`), después la ruta (`ruta`) y 4 s en la llegada (`fin`) con «Llegaste a …». El tiempo va comprimido: el bus sale y llega a 20 m/s y cada 60 m desde la estación va e veces más rápido, hasta un tope de `max(500, largo/5)` m/s. Entre vecinas dura ~6 s y de punta a punta ~11 s. La cámara se aleja con la velocidad (zoom `0.75·(20/v)^0.6`, hasta `ZMIN`), así que el tramo sin dibujar se cruza mirando la maqueta desde arriba, y al llegar queda en zoom 0.75, como al entrar a una zona desde el minimapa. Con `prefers-reduced-motion` va directo a la estación.
- **El bus** es un articulado propio con los colores de los de la capa viva (`drawArticulated`, `METRO_TOP`/`METRO_SIDE`); lo distinguen el trazo, el nombre del destino y el anillo. Va dibujado como un móvil más (`adornos` de `moviles.js`, tapado por los edificios). Va a la altura del carril del Metropolitano de la escena (`busway`, 7 m bajo la calle en Miraflores) donde lo hay a menos de 40 m, y fuera de las zonas al suelo de la maqueta (`BASE_Z`, −66 m), con una rampa de 66 m cada 250 m en el borde. Encima va el trazo que falta, con los puntos de las estaciones, y el nombre del destino. Cuando se ve a menos de 3 px por metro lleva un anillo para no perderlo.
- **La cámara** sigue al bus como en [caminar](#caminar), con su propio reloj. Arrastrar la vista más de 8 px, volar a otro lugar (el buscador, el minimapa) o ponerse a caminar la sueltan: el bus sigue y al llegar no mueve la vista. Acercar o alejar a mano deja de manejar el zoom. Mientras se viaja se precargan cuadros a lo largo de la ruta (11 puntos) para que la llegada no espere.
- **Aviso**: `#viaje`, arriba al centro, debajo de la fila de botones: «Metropolitano a México · Próxima: Canadá» (o «Llegando a…»), con `×` para bajarse. `Esc` también se baja.
- **En el minimapa** va el trazo que falta en azul, el destino en blanco y el bus en azul (`#minic` lleva `data-viaje="si"`).

## Interfaz y controles

Los colores, la tipografía, los estados y los componentes están en [design-system.md](design-system.md). Todo lo que va encima del mapa lleva la clase `.ui`.

| Zona | Controles |
|---|---|
| Arriba a la izquierda | Letrero con el nombre y el distrito. El distrito, su número de muestra y su cota son los de la zona que se mira (`rotulo()`: la del punto de inicio más cercano al centro de la vista); los de las zonas que no son la principal los deja `marca.py` en `data-zonas`, y la muestra que se saca lleva el mismo. Si no cabe junto a los botones de arriba, `letrero()` primero quita el distrito (clase `corto`) y después achica el nombre hasta que quepa |
| Arriba al centro, solo viajando | El aviso del [viaje](#viajar-entre-zonas) (`#viaje`) con su `×` (`#viajex`) |
| Arriba a la derecha | **Animación** (`#vida`), **Maqueta** (`#maqueta`) y la hora (`#hora`, abre `#horas`, con la hora y el clima) |
| Abajo a la derecha | Brújula (`#norte`), girar (`#rotl`, `#rotr`), zoom (`#zin`, `#zout`), buscar (`#buscab`), sacar una muestra (`#muestrab`, abre `#muestras`), caminar (`#caminar`), inicio (`#home`) y ayuda (`#ayudab`) |
| Abajo a la izquierda, solo caminando en pantalla táctil | La palanca (`#joy`), encima del crédito y de la ficha |
| Abajo a la izquierda | Ficha (`#card`) y crédito de los datos |

- **Brújula**: la aguja (`#needle`) apunta al norte como antes y ahora es un botón: gira por el camino corto a la vista con el norte más arriba.
- **Zoom**: al llegar a `ZMIN` o `ZMAX` el botón queda con `aria-disabled` (`zoomEnds()`).
- **Ayuda**: `#ayuda` es un `<dialog>` modal con la tabla de atajos y los créditos. Mientras está abierto no corren los atajos.
- **Buscar**: `#busca`, otro `<dialog>` modal (ver [El buscador](#el-buscador)). No se abre encima de la ayuda.
- **Minimapa** (`#mini`, `visor/minimapa.js`): la zona que se mira, en chico, con el recuadro de la pantalla; un clic o un arrastre lleva la vista ahí. La lista de arriba trae los 43 recuadros de `zonas.py` (42 distritos, con Breña dentro del Cercado, y el aeropuerto), en dos grupos: las zonas dibujadas y, debajo, «Por dibujar», las que solo están en la [maqueta de fondo](#maqueta-de-fondo). Las dibujadas salen del manifiesto y de la escena, como siempre; el resto, de `visor/distritos.json`, que escribe `zonas.py` (`python zonas.py`, y también `render.py`) y va en el repo, no en `tiles/`: así el sitio lo tiene con un push, sin volver a publicar imágenes. A una zona sin dibujar se vuela con zoom 0.3 (la maqueta es gruesa) y el minimapa la muestra en la maqueta, con su recuadro punteado. La zona del minimapa es la que tiene el centro de la vista dentro de su recuadro y, fuera de todos, la de inicio más cercano. En Navidad marca a [Papá Noel](#fechas-del-calendario): un punto rojo, o una flecha en el borde si está en otra zona (`#minic` lleva `data-papa-noel="punto"` o `"flecha"`). Debajo de la lista de zonas va la del [viaje en el Metropolitano](#viajar-entre-zonas). `correr.py` se niega a correr si `visor/distritos.json` no coincide con `zonas.py`.
- **Hora**: `applyHour()` escribe la fase y la hora en `#horaf` y `#horat`, el `aria-label` del botón y la clase `noche` de `<body>` (panel un punto más oscuro e icono de luna) cuando la luz pasa de la mitad.

| Gesto | Acción |
|---|---|
| Arrastrar (mouse o un dedo) | Mover el mapa |
| Rueda, o pellizco con dos dedos | Acercar y alejar |
| Clic o toque | Ver la ficha de un edificio o parque |

La tabla de la ayuda (`#ayuda`) tiene tres columnas: acción, «Mouse o dedo» y «Teclado». Hasta 600 px de ancho solo caben dos: en pantallas táctiles (`hover: none`) se queda la de mouse o dedo, y en una ventana angosta de escritorio la de teclado.

| Tecla | Acción |
|---|---|
| Flechas | Mover el mapa 80 px. Caminando, llevan a la persona (con `Mayús` corre) |
| `P` | Caminar: entrar y salir (ver [Caminar](#caminar)) |
| `+` / `-` | Acercar y alejar |
| `Q` / `E` | Girar 45° |
| `H` o `0` | Volver al Parque Kennedy |
| `A`, `M`, `N`, `G` | Animación, maqueta, modo de la hora y clima (real, sol o garúa) |
| `C` | Mostrar u ocultar los cuadrantes (ver abajo) |
| `/` | Buscar un lugar |
| `S` | Sacar una muestra con el formato elegido, sin abrir el panel (ver [Sacar una muestra](#sacar-una-muestra)) |
| `?` | Abrir la ayuda |
| `Esc` | Cierra, en este orden: la ayuda o el buscador, el panel de la muestra, el panel de la hora, la ficha, y al final deja de caminar |

Con el foco en el deslizador de la hora los atajos no corren (las flechas mueven el deslizador), salvo `Esc`.

**Cuadrantes** (`C`, o `tinyLima.grid()`): `drawGrid()` dibuja en `#fx` la grilla de imágenes de lo que se está viendo, con el archivo y la fila y columna de cada cuadro (por ejemplo `h0/2_3.webp`, fila 2 · col 3). El borde dice su estado: verde si ya cargó, amarillo si se está bajando y gris punteado si aún no se pidió porque cae fuera de pantalla. En pleno giro muestra las imágenes del cuadro de giro que se está dibujando (`motion/…`). Sirve para encontrar el archivo de un cuadro que se ve mal y revisarlo, o volver a generarlo. Va debajo del tinte de la noche y del desenfoque de la maqueta, así que se lee mejor de día y sin maqueta.

## Idioma

El visor y `/about` están en castellano y en inglés. El HTML va en castellano (es lo que escribe `marca.py` y lo que leen los buscadores); en inglés, el script lo reemplaza al abrir, antes del primer cuadro: la tabla `PON` al principio del script para lo fijo, y `T(es, en)` en cada texto que se arma después (avisos, ficha, buscador, hora, muestra). En `/about` cada texto lleva `data-i` y su versión en inglés está en el script del final.

- **Cuál se usa:** `?lang=es|en` (se guarda en `localStorage`, clave `tinyLima.idioma`, y se quita de la dirección); si no, lo guardado; si no, castellano. El idioma del navegador no cuenta: el inglés solo sale si se elige.
- **Cambiarlo:** el enlace English / Español de la línea de créditos (en `/about`, arriba). Recarga la página con el lugar, el giro, la hora y el clima en el fragmento, así nada queda a medio traducir.
- **Lo que no se traduce:** las direcciones (`#huaca-pucllana&giro=90&hora=noche`), los nombres de OSM y los nombres de archivo. El buscador encuentra por el tipo en los dos idiomas («hotels» y «hoteles» dan lo mismo).
- **Al agregar un texto:** si está en el HTML, sumar su fila a `PON`; si lo arma el script, envolverlo en `T()`.

## Ganchos de prueba: `window.tinyLima`

Sirven para probar desde la consola o con automatización:

| Gancho | Para qué |
|---|---|
| `views`, `frames`, `view` | vistas fijas, cuadros de giro, vista actual |
| `rotate(dir)` | girar 45° (como Q/E) |
| `anim` | el giro en curso (`null` si está quieto) |
| `heading` | rumbo que se está dibujando, en grados |
| `drawnOff` | cuántos grados se deformó el último cuadro dibujado (0 si fue la vista fija); durante un giro no debería pasar de `MAXW` |
| `at(t)`, `finish()` | saltar a la fracción `t` (0–1) del giro; terminarlo ya |
| `wantHi()` | si con el zoom actual se piden las partes nítidas (y no el cuadro chico) |
| `tidy()` | soltar lo que ya no hace falta y adelantar los giros vecinos ahora, sin esperar los 400 ms de reposo |
| `setAnim(on)`, `step(seg)` | prender o apagar la capa viva; avanzar la simulación `seg` segundos a mano (también camina la persona, si hay un mando puesto, y avanzan Papá Noel y los fuegos de Año Nuevo) |
| `caminar(on)`, `persona`, `mando(dx, dy, corre)` | entrar o salir de [caminar](#caminar); la persona que se maneja (`null` si no se camina; `x`, `y`, `z` en metros y `st`, su estado en la red de calles); dejar puesto un mando en pantalla (`dx` a la derecha, `dy` hacia abajo, `mando()` lo suelta) |
| `scene`, `cars`, `walkers`, `cats`, `surfers`, `parapentes` | escena y agentes vivos (cada surfista tiene `state`: `wait`, `paddle` o `ride`, y `fuera` si el oleaje lo dejó fuera del agua; cada parapente, `s` y `d`, su lugar a lo largo del borde y mar afuera, y `h0`–`h1`, su horario) |
| `seaT`, `sea()` | reloj del mar en segundos; los carriles de olas y los destellos ya preparados (`tr`, `glint`) |
| `sel`, `pick(x, y)`, `select(s)` | selección actual; seleccionar lo que hay en el punto de pantalla (x, y) en px CSS (devuelve el nombre); seleccionar un resultado de pick |
| `proj()` | proyector actual mundo → pantalla |
| `lugares`, `buscar(q)` | el índice de lugares (`null` hasta que llega `scene.json`); los que salen al buscar `q`, en el orden del buscador |
| `ir(dir)`, `dir()` | ir sin vuelo al lugar de esa dirección (`"huaca-pucllana"`) y pintar; devuelve su nombre de dirección, o `null` si no existe. La dirección de lo que se ve ahora, sin el `#` |
| `encuadre(l)` | `[x, y, zoom]` de la vista que deja al centro un lugar del índice |
| `tinyPpm` | umbral del dibujo de lejos en px por metro (0 = siempre el dibujo completo, para comparar) |
| `grid(on)` | mostrar u ocultar los cuadrantes (sin argumento los alterna); devuelve si quedaron prendidos |
| `paint()`, `outlines(on)`, `snapshot()` | forzar redibujo; ver los contornos de todo; PNG (dataURL) del mapa con la capa viva |
| `muestra(formato)` | la tarjeta de [Sacar una muestra](#sacar-una-muestra) sin bajarla ni compartirla, en `"apaisada"`, `"vertical"` o `"historia"` (sin formato, o con otro, según la pantalla): promesa de `{ blob, nombre, url, titulo, ancho, alto, formato }`. Falla si el mapa todavía no se ve |
| `hour`, `setHour(h)` | hora actual (0–24); fijar la hora `h` y pintar (si el modo era `auto` sigue avanzando desde ahí, si no pasa a `fija`). `hour = h` hace lo mismo sin pintar |
| `nightMode`, `setNight(m)` | modo de la hora: `ahora`, `auto`, `dia`, `noche` o `fija`; cambiarlo y pintar (`lima` se toma como `ahora`) |
| `lightAt(h)` | la luz a la hora `h`: `{ tint: [r, g, b], level, win }` |
| `clima` | `{ clima, cielo, visto, modo }`: lo medido o simulado (`fuente`: `open-meteo`, `guardado` o `simulado`, con `viento` y `olas`), lo que se pide dibujar, lo que se ve ahora y el modo |
| `setClima(m)` | modo del clima: `real`, `soleado` o `garua`; cambiarlo y pintar |
| `simularClima(d)` | poner el clima simulado de la fecha `d` (`new Date(2026, 6, 15, 9)`: julio a las 9:00) y pintar; dura hasta el próximo pedido |
| `pedirClima()` | pedir ya a Open-Meteo; promesa del clima que quedó |
| `setFecha(f)`, `fiestas` | forzar la fecha (`"12-24"`, `"2026-12-31T23:59"`; `""` vuelve a la de verdad) y pintar, como `&fecha=`; lo que se ve de las [fiestas](#fechas-del-calendario): `{ fecha, ahora, activas, navidad: { arbol, luces, santa, papaNoel, vuelta, arbolEn }, fuegos: { cohetes, chispas, tapadas, lanzados, costa } }` (`luces` son las que se dibujaron en el último cuadro, `santa` si Papá Noel está en pantalla, `papaNoel` dónde está, con `zona`, el índice en `scene.bboxes` de la que cruza (-1 entre zonas), y `tramo`, `"cruce"` o `"viaje"`; `vuelta` es el orden de las zonas) |
| `night` | datos de la noche: `lamps` (faroles), `glowMs` (lo que costó el último pintado de `#glow`), `glowScale` |
| `errores` | lo que falló desde que abrió la página: errores, promesas rechazadas, `console.error` y recursos que no cargaron (lo junta un `<script>` al principio de `index.html`, antes que los módulos) |
| `listo()` | si la vista está quieta y completa: hay escena, no hay giro, vuelo ni giro libre, y todos los cuadros de la vista llegaron y se ven |
| `volando` | cuántos parapentes están en el aire ahora |
| `aviones`, `cargarAviones(r)` | los [aviones](#aviones) a la vista (`id`, `vuelo`, `x`, `y`, `z` en metros reales, `a` su opacidad, `d` el último dato, `fuente` la de la respuesta); uno elegido queda en `sel` como `{kind: "a", item}`; cargar a mano una respuesta con la forma de `/api/aviones` y pintar (devuelve cuántos quedaron) |
| `simulados`, `forzarSalida()`, `forzarLlegada()`, `pasoAeropuerto(seg, dt)` | los [aviones simulados](#aviones-simulados) (`vuelo`, `fase`, `x`, `y`, `alt` en metros reales, `zd` la altura a la que se dibujan, `v`, `pista`, `puesto`); uno elegido queda en `sel` como `{kind: "a", item}` con `item.sim`; que uno estacionado salga ya (devuelve el avión); que aparezca uno en la final, a 9 km; correr solo su simulación `seg` segundos en pasos de `dt` (0.1) y pintar |
| `viva(o)` | si el móvil `o` está en una zona que se simula (las zonas que no se ven no avanzan) |
| `trafico` | cuentas desde que abrió la página: `trabados` (reaparecieron por quedarse quietos más del tope), `salidas` (salieron por una calle sin salida o del mapa) y `enRojo` (cruzaron la línea con la luz ya en rojo porque no alcanzaban a frenar) |
| `semaforos`, `postes`, `luz(sm, g)` | los [semáforos](#semáforos-y-pares) (`x`, `y`, `nodos`, `entradas`, `vA`, `vB`, `ciclo`, `off`); sus postes (`sm`, `g`, `tramo`, `x`, `y`, `z`); la luz que ve ahora el grupo `g` del semáforo `sm`: `"v"`, `"a"` o `"r"` |
| `viaje` | el [viaje en el Metropolitano](#viajar-entre-zonas): `lineas()` (`nombre`, `largo`, `estaciones`), `ir(hasta, desde)` (sin `desde`, la estación más cercana a la vista; devuelve si arrancó), `estado` (`null` sin viaje; `linea`, `desde`, `hasta`, `fase`, `d` y `largo` en metros, `bus` con `x`, `y`, `z`, `camara`: `sigue` o `suelta`), `parar()` y `reloj(on)`: con `reloj(false)` el viaje no avanza solo y lo mueve `step()` |
| `rutas` | las [rutas simuladas](#capa-viva-animación) de combis y micros: `codigo`, `nombre`, `tipo` (`combi`, `coaster` o `micro`), `flota`, `librea`, `tramos` (en orden), `largo` en metros y `avenidas` por las que pasa. Sus vehículos están en `cars` con `rt` (la ruta) y sus cuentas: `paradas`, `salidas`, `rojos` y `trabas` |

## Pruebas automáticas

En `pruebas/` hay una página que abre el visor en un `<iframe>` de 1024×768 y lo maneja con estos ganchos:

```powershell
python pruebas/correr.py
```

`correr.py` usa solo la biblioteca estándar de Python. Levanta un servidor en un puerto libre, abre la página en Chrome o Edge sin ventana (`--headless --dump-dom`) y escribe una línea por prueba. Usa un perfil nuevo en cada corrida, porque con caché Chrome puede seguir usando módulos viejos. Tarda unos 20 s. Sale con 0 si todo pasa, 1 si algo falla y 2 si algo no se pudo correr. Opciones:

- `--solo giro,clima` corre solo esas pruebas.
- `--chrome RUTA` usa otro navegador.

También se puede abrir `http://localhost:8642/pruebas/` con el servidor de siempre (`?solo=giro` funciona igual). El resultado queda en la lista, en el título de la pestaña (`✓ 12/12`) y en `window.resultado`. La pestaña tiene que verse: con el panel o la pestaña oculta, `img.decode()` no termina y la vista nunca queda completa, así que las pruebas salen como «no se pudo correr». Antes de cambiar algo de la capa viva o del giro, conviene correrlas.

Cada prueba pasa, falla o no se pudo correr (por ejemplo, si la vista no quedó completa en 25 s):

| Clave | Qué comprueba |
|---|---|
| `carga` | el visor carga sin nada en `errores` |
| `giro` | con la capa viva quieta (`setAnim(false)`, de día, con sol), 8 giros a la derecha y después 8 a la izquierda dejan `#map` y `#fx` idénticos píxel a píxel. Si no, dice cuántos píxeles cambian, dónde y qué móvil está cerca |
| `moviles` | con `step(20)`, al menos el 60 % de los autos y de las personas de las zonas simuladas se mueve más de medio metro, y algún gato también |
| `semaforos` | en 4 min de simulación (3 con pasos de 1/30 s y 1 con pasos de 0.1 s): hay semáforos y postes; los dos grupos de un semáforo nunca tienen paso a la vez; en 3 min cada grupo tiene verde y cada poste pasa por verde y rojo; algún auto espera en rojo; ninguno cruza la línea en rojo salvo los que ya no alcanzaban a frenar (`libre`); y quedan trabados como mucho el 2 % de los autos |
| `buses` | en 4 min (pasos de 1 s) ningún bus pisa una calle chica (`residential`, `unclassified`, `living_street`) |
| `combis` | hay rutas; con `step(20)` se mueve al menos el 60 % de las combis y micros de las zonas simuladas; en 4 min más (pasos de 0.1 s) ninguno pisa una calle chica ni un tramo que no sea de su ruta, ninguno cruza en rojo ni queda trabado, y alguno para en una esquina |
| `parapentes` | a las 12 vuela alguno; a las 22, ninguno |
| `clima` | con `setClima('soleado')` el cielo queda despejado (`visto.gris` < 0.05, sin velo `#cielo`); con `'garua'` se cierra (> 0.8, con velo); y vuelve |
| `fechas` | el 15 de marzo no hay fiestas ni nada dibujado; el 20 de diciembre es Navidad, Papá Noel está en pantalla a las 12, el minimapa lo marca con un punto, en 5 minutos (`step`) cruza otra zona además de la que se mira y entonces el minimapa muestra la flecha hacia él, y de noche hay luces en los parques; el 1 de enero a las 0:05, en la Costa Verde, `step(6)` lanza cohetes que revientan en chispas que no están todas tapadas; al volver al 15 de marzo no queda nada |
| `avion` | un avión inventado, puesto a mano sobre el centro de la vista, se elige con `pick()` a unos px de su centro en las 8 vistas y su ficha dice su vuelo sin «Ver en OpenStreetMap»; elegido con la vista corrida 180 m, tras `step(3)` queda a menos de 20 px del centro (la cámara lo siguió), y después de mover la vista a mano `step(1)` ya no la mueve; después se va de los datos y, con `step()` (que corre `simAviones` con el reloj de verdad), la ficha se cierra sola en menos de 15 s |
| `aeropuerto` | sin los aviones de verdad, `forzarSalida()` da un simulado con otra librea que la blanca; con la animación apagada no se mueve y con `step(2)` sí; se elige con `pick()` en su punto de la pantalla y su ficha dice su vuelo, «simulado» y «En puerta», sin enlaces; con `pasoAeropuerto` pasa por En puerta, Rodando, Esperando, Despegando y En vuelo hasta irse, y la ficha se cierra; uno de `forzarLlegada()` pasa por Aterrizando, Rodando y En puerta. Si uno se queda quieto 400 s en el suelo fuera de la puerta y la espera, falla diciendo detrás de quién quedó trabado. Sin `aero` en la escena, «no se pudo correr» |
| `muestra` | con la vista puesta en dos lat/lon conocidas (el origen del mundo y la Huaca Pucllana), la tarjeta de `muestra()` escribe esas coordenadas al segundo; se leen de `fillText`. Con el origen corrido 354 m (el error de cuando `aLatLon` usaba el centro de `views[0].bbox`) falla |
| `fondo` | con la [maqueta de fondo](#maqueta-de-fondo) cargada, en el hueco entre Surquillo, Barranco y San Juan de Miraflores (`3786,-967`, z = 0.3) queda casi negro menos del 2 % de `#map`. Si no hay maqueta (`python maqueta.py`) o no cargó en 20 s, «no se pudo correr» |
| `minimapa` | la lista del minimapa tiene todas las zonas de `visor/distritos.json`, separadas en dibujadas y por dibujar; elegir la primera sin dibujar lleva la vista a su inicio y la lista la marca |
| `viaje` | con `reloj(false)`, `viaje.ir("México", "Domingo Orué")` y `step(0.1)` hasta que termina: pasa por `despegue`, `ruta` y `fin`, el bus baja a la maqueta entre Miraflores y el Centro (z < −60), la cámara no se aleja más de 150 m del bus mientras lo sigue, la vista termina a menos de 60 m de la estación México y el aviso se esconde. Después, `parar()` a mitad de un viaje lo corta. Sin `visor/lineas.json` no se puede correr |
| `sinerrores` | nada nuevo en `errores` durante las pruebas |

Para agregar una prueba, se escribe `prueba(clave, nombre, async () => …)` en `pruebas/pruebas.js`. La función devuelve el detalle, y llama `falla(msg)` o `noCorre(msg)`. `fijar()` deja todo quieto (sin animación, a las 12, con sol y el 15 de marzo, un día sin fiestas) y `quieta()` espera la vista completa. Mientras espera, pinta (como el bucle), así que no depende de `requestAnimationFrame`.

## Rendimiento medido

- Unos **100 fps** con la animación prendida (medido antes de ampliar el mapa; con el panel visible).
- `paint` de la capa viva, con el mapa ampliado (157 autos, 110 personas y 10 gatos): **~1 ms** con el zoom inicial (p95 ~2 ms) y **~2 ms** con todo el mapa a la vista en `ZMIN` (p95 ~2–3.5 ms) gracias al dibujo de lejos. Sin ese dibujo (`tinyPpm = 0`), en `ZMIN` se mide 23–31 ms con el panel oculto (antes ~10 ms con el panel visible).
- Con el mar vivo y los 16 surfistas, `paint` sube ~0.1–0.2 ms. Mediana de 3 tandas de 120 cuadros a 1024×768 con el panel oculto, antes → después: zoom inicial 1.1 → 1.3 ms (p95 ~2–2.4 ms), `ZMIN` 1.9 → 2.0 ms (p95 ~3.5 ms) y de cerca en la costa (z = 1) 0.8 → 0.9 ms. Lo que más cuesta es probar si un punto del mar se ve. Eso se guarda por rumbo, pero durante el giro el rumbo cambia en cada cuadro y se vuelve a probar todo. Aun así, girando en `ZMIN` con la costa centrada (240 cuadros con `at(t)`, ~520 puntos de ola en pantalla), `paint` da 1.0–1.2 ms (p95 1.2–2.4 ms), contra 1.3–2.0 ms en HEAD: la diferencia queda dentro del ruido.
- Los 6 parapentes, de día, suben `paint` ~0.2–0.3 ms con el zoom inicial (mediana de 120 cuadros: 0.7–0.8 → 0.9–1.1 ms; p95 1.2–1.3 → 1.4–1.5 ms).
- Los aviones no se midieron todavía. Son pocos (de 0 a ~10 a la vista) y sin oclusión, así que se espera mucho menos que los parapentes.
- `#map` no se redibuja si nada cambió, así que con el mapa quieto solo cuesta `#fx`.
- **Silueta de la meseta recortada al recuadro de cada móvil** (19 nov 2026). Antes, cada auto o persona bajo el nivel de la meseta (Costa Verde o la quebrada) armaba y rellenaba la silueta entera, ~5–6 ms por cada uno a la vista, y con el dibujo completo (`TINY_PPM` ya superado) eso daba tirones con el mapa a medio alejar. Intervalo entre cuadros con la animación prendida, mediana, en una pantalla de 100 Hz (322 autos y 220 personas, de día, vista `482,-51`; entre paréntesis, cuántos móviles de abajo había a la vista), antes → después:

  | Zoom | Escritorio 1186×922, `dpr` 1.25 | Celular emulado 375×812, `dpr` 2 |
  |---|---|---|
  | 0.2 | dibujo de lejos, no cambia | 70 ms (11) → 10 ms (11) |
  | 0.25 | 50 ms (8) → 20 ms (17) | 40 ms (6) → 10 ms (8) |
  | 0.3 | 40 ms (6) → 10 ms, con cerca de la mitad de los cuadros a 20 (9) | 10 ms, p95 20 (3) → 10 ms (5) |
  | 0.35 | 20 ms (3) → 10 ms (9) | — |
  | 0.4 o más | 10 ms → 10 ms | 10 ms → 10 ms |

  Los móviles cambian en cada carga, así que el antes y el después no tienen la misma cantidad a la vista. En la columna del celular la emulación activa `(pointer: coarse)`, o sea que la capa viva va con su tope de 30 por segundo: los 10 ms de después no son 100 pintadas por segundo sino que la pintada ya cabe en un cuadro (se contaron ~33 pintadas por segundo y ningún cuadro pasó de 10 ms a z = 0.2–0.3); antes, cada pintada trababa la página 40–70 ms y no se llegaba al tope. Es una GPU de escritorio: en un teléfono de verdad no se midió. Lo que queda en escritorio a z = 0.25–0.3 (10–20 ms por cuadro con ~80–110 móviles a la vista) ya no es la meseta. Se midió después solo el tiempo de JavaScript de `paint` de la capa viva (19 nov 2026; panel oculto, 1482×1152 a `dpr` 1 con el zoom escalado ×1.25 para igualar los px/m; 322 autos y 220 personas; mediana de 30 pintadas espaciadas): 8 ms a z ≈ 0.25 (214 móviles a la vista, 125 con algo que los tapa), 6.5–7.4 ms a z ≈ 0.3 (157 y 87) y 4.4–5.3 ms a z ≈ 0.4 (110 y 58); sin móviles, 0.2 ms. Apagando cada parte a z ≈ 0.25: la ida y vuelta por el lienzo aparte (`drawOccluded`: limpiar, dibujar el móvil, recortar y copiar a `#fx`) ≈ 5 ms; dibujar todos los móviles directo ≈ 1.5 ms; buscar qué los tapa (`occluders`) ≈ 1.2 ms; rellenar las siluetas, nada apreciable. O sea que el candidato más fuerte es ese lienzo aparte por móvil, pero no está confirmado: con el panel oculto no hay `requestAnimationFrame` ni se mide el rasterizado y la composición, la mediana queda bajo los 10 ms del cuadro y había el doble de móviles a la vista que cuando se vieron los cuadros de 20 ms. Falta comparar intervalos de cuadro con y sin ese paso, con el panel visible. El dibujo es el mismo salvo el suavizado de unos pocos píxeles de borde: contra la silueta entera, en los 8 rumbos a z = 0.25 difieren como mucho 13 píxeles de 1.7 millones, por 5 niveles de 255 o menos; a z = 0.5 y con edificios de la Costa Verde seleccionados, entre 0 y 3 píxeles. Ojo al medir: llamar `paint()` muchas veces seguidas sin dejar pasar cuadros solo mide la grabación de las órdenes del lienzo y acumula trabajo que luego sale de golpe; para esto sirven los intervalos de `requestAnimationFrame`.
- **Con la zona del Estadio Nacional** (medido antes de juntarla con Breña en la de Breña y Cercado de Lima, que tiene ~4 veces sus edificios; panel oculto, zoom inicial en Miraflores; mediana / p95 de 150 pasos): `step` 2.0 / 3.1 ms y `paint` 1.6 / 5.5 ms, igual que sin la zona (1.9 / 3.0 y 1.7 / 2.6). Sin congelar la zona que no se ve subían a ~2.8 y ~2.6 ms. Repintar `#glow` cuesta 18–23 ms, contra 15–19 sin la zona. La primera vez que oscurece, `prepNight` tarda ~210 ms en vez de ~120, porque prepara las ventanas de los 9866 edificios.
- **Día y noche** (1024×768, `dpr` 1.25, 157 autos; mediana / p95 de `paint`):

  | Zoom | Antes | De día | De noche (caché) | Atardecer 18:15 | De noche, repintando `#glow` |
  |---|---|---|---|---|---|
  | inicial (0.75) | 1.9 / 2.4 ms | 1.1 / 2.2 ms | 1.2 / 2.0 ms | 1.2 / 2.0 ms | 6.2 / 9.4 ms |
  | `ZMIN` (0.15) | 1.9 / 3.0 ms | 2.0 / 3.3 ms | 2.7 / 9.8 ms | 3.7 / 4.2 ms | 30 / 93 ms |

  De día no cuesta nada extra. De noche el caso común (caché) sube menos de 1 ms. Repintar `#glow` cuesta ~6 ms de cerca y ~21 ms de lejos (unas 5 600 luces), con algún pico mayor la primera vez en un zoom nuevo; solo pasa al soltar el zoom, al salir del margen, cuando cambia el paso de ventanas o durante un giro. `paint` no mide la composición de las tres capas nuevas, que hace el navegador.
- **Arrastrar de noche** (1 dic 2026; 800×494, panel oculto, en Miraflores; 120 cuadros de arrastre de 2.5 px, con una pausa entre cuadro y cuadro, contando el trabajo de `requestAnimationFrame` de cada uno; cuadro más lento): antes, con `#glow` repintado de una vez al salir del margen, 49.7 ms en el zoom 0.75, 48.7 ms en 0.4 y 93.3 ms en 0.25. Con el pintado por partes y la meseta en `Path2D`, en varias corridas: entre 12 y 30 ms, sin cuadros de más de 30 ms. Arrastrando 4 veces más rápido (10 px por cuadro) sigue igual, salvo 1 o 2 cuadros de 30–50 ms en el zoom 0.25. Las medianas no cambian. Comparando todos los píxeles de la capa pintada por partes con la pintada de una vez, en la misma vista (zoom 0.25, 0.4 y 0.75, con y sin giro): con los cortes de un redibujo normal (8 a 18 cuadros) cambian de 0 a 35 píxeles de borde, en menos de 32 de 255 de opacidad (el suavizado donde se tocan dos cosas de uno y otro lado de un corte); forzando un corte cada 16 objetos (~5 000) son unos cientos. No se midió en un teléfono, y si el arrastre va más rápido de lo que alcanza el redibujo por partes, se vuelve a pintar de una vez como antes.
- **Garúa** (20 nov 2026; 1024×768, `dpr` 1.25, panel oculto, de cerca en la costa con giro 90°; promedio de 60 `paint()` seguidos, 3 tandas): con sol 1.66–1.71 ms, con la garúa al máximo (gris 0.95, neblina 0.8, garúa 0.7) 1.61–2.01 ms. La diferencia queda dentro del ruido. No se midió la composición del velo, que hace el navegador, ni en un teléfono de verdad.
- **Semáforos** (20 nov 2026; panel oculto, lienzo de 1482×1152 a `dpr` 1, de día, animación apagada; mediana / p95 de 150–200 `paint()` con postes y otros tantos sin ellos, intercalados, con un `step` de 1/30 s antes de cada uno). La simulación de las luces y los altos no se separó: va dentro de `step`, no de `paint`. Lo que suman los postes:

  | Vista | px/m | Postes a la vista | Con postes | Sin postes |
  |---|---|---|---|---|
  | `600,150`, z = 0.3 | 1.1 | 32 | 15.8–16.3 / 20.3–23.0 ms | 15.0–15.8 / 19.1–20.6 ms |
  | `600,150`, z = 0.75 | 2.8 | 10 | 5.3 / 8.7 ms | 5.2 / 9.1 ms |
  | `600,150`, z = 1.6 | 6 | 9 | 1.9 / 4.9 ms | 1.4 / 4.2 ms |
  | `600,150`, z = 3 | 11 | 2 | 0.8 / 1.3 ms | 0.7 / 1.0 ms |
  | `-912,263` (el sitio con más postes), z = 0.5 | 1.9 | 23 | 5.8 / 7.7 ms | 5.6 / 8.0 ms |
  | `-912,263`, z = 1.2 | 4.5 | 15 | 1.6 / 3.4 ms | 1.3 / 3.9 ms |
  | `-912,263`, z = 1.6 | 6 | 15 | 1.5 / 2.0 ms | 1.0 / 1.5 ms |

  O sea, la mediana sube ~0.5–0.8 ms a z = 0.3 (sobre ~15 ms, con 32 postes a la vista; el p95, 1.2–2.4 ms) y 0.5 ms o menos en las demás vistas. Con la caja y el lienzo aparte de `drawOccluded` para cada poste, a z = 0.3 el p95 subía de 19 a 57 ms: por eso, con menos de 6 px por metro, se dibujan con rectángulos y se prueban en un solo punto. Igual que en las otras mediciones con el panel oculto, esto es solo el tiempo de JavaScript, no los intervalos de cuadro con el panel visible ni un teléfono de verdad.
- **Combis y micros** (20 nov 2026; panel oculto, 1024×768 a `dpr` 1.25, de día, animación apagada, alrededor de Larco y Benavides en `600,-450`; mediana / p95 de 120 `paint()` con ellas y 120 sin ellas, con `fuera` puesto, intercalados, con un `step` de 1/30 s antes de cada uno y sin pausa, porque con el panel oculto los temporizadores van lentos). Hay pocas a la vista (las 40 se reparten en 26 rutas de 5 zonas, 11 en Miraflores, y solo se simulan las de las zonas que se ven), así que cuestan poco:

  | Zoom | Combis a la vista | Con ellas | Sin ellas |
  |---|---|---|---|
  | 0.75 (el inicial) | 1 | 1.2 / 1.7 ms | 1.1 / 1.7 ms |
  | 0.3 (dos corridas) | 3 | 12.6 / 17.3 y 14.6 / 17.5 ms | 12.2 / 16.4 y 13.7 / 17.1 ms |
  | 0.15 (`ZMIN`, dibujo de lejos) | 8 | 3.1 / 4.6 ms | 2.7 / 4.3 ms |
  | 1.6 | 0 | 0.6 / 1.0 ms | 0.6 / 1.0 ms |

  La mediana sube 0.1 ms o menos a z = 0.75 y 1.6, 0.4 ms con 8 a la vista a z = 0.15 y 0.4–0.9 ms a z = 0.3 (sobre 12–15 ms, que a ese zoom varían mucho de una corrida a otra; el p95, 0.4–0.9 ms). Cada una se dibuja como el bus azul (sombra, chasis y carrocería con bandas, una banda más; la puerta, otra caja cuando está parada), por el mismo `drawOccluded`. Es solo el tiempo de JavaScript, sin intervalos de cuadro con el panel visible ni un teléfono de verdad.

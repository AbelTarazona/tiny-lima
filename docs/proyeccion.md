# Proyección y geometría

Estas fórmulas se usan **igual** en `render.py` y en el visor (`index.html` y `visor/proyeccion.js`). Si cambias una de un lado y no del otro, los clics y la animación quedan desalineados con el dibujo.

## Coordenadas de mundo

- Se usan metros, con origen en el centro del bbox (`LAT0`, `LON0`).
- x crece hacia el **este** e y hacia el **norte**. z es la altura.
- Conversión desde lat/lon (equirectangular local):
  - `x = (lon − LON0) · 111320 · cos(LAT0)`
  - `y = (lat − LAT0) · 110574`

  (son `MX` y `MY` en `motor.py`).

## Giro

La cámara no se mueve: se rota el mundo. Para un ángulo `h` (heading), con `C = cos h` y `S = sin h`:

```
rot(x, y) = (C·x − S·y,  S·x + C·y)
```

Hay 8 vistas fijas, `h ∈ {0, 45, …, 315}`; entre ellas el giro se interpola en WebGL 2 sobre la malla 3D (`mesh.bin`).

## Isometría

```
iso(x, y, z) = ( (x − y) · S,   −(x + y) · S/2 − z · SZ )
```

| Constante | Valor | Significado |
|---|---|---|
| `S` | 1.5 | píxeles por metro en el plano (en el dibujo base) |
| `SZ` | 1.25 | píxeles por metro de altura |
| `UPSCALE` | 2 | cada píxel del dibujo base se agranda a 2×2 |
| `GRID` | 6 | cada vista se corta en 6×6 cuadros |

En la vista 0, el norte-este queda **arriba** de la pantalla.

## Affine mundo → imagen

Cada `view.json` (y cada `m{h}.json`) trae un `affine` que lleva un punto de mundo, ya rotado y proyectado, a píxeles de **esa** imagen: incluye el desplazamiento del bbox, el `UPSCALE` y el margen (`bleed`). El visor nunca recalcula la proyección por su cuenta, siempre usa el affine del cuadro que está mostrando. Por eso el clic coincide al píxel con el dibujo.

## Profundidad (qué está delante)

Con los mismos `C`, `S` del giro:

```
depth = (C + S)·x + (C − S)·y        (mayor = más lejos de la cámara)
```

`render.py` dibuja de mayor a menor profundidad (algoritmo del pintor), y el visor la usa para ordenar los autos y la gente.

## Rayo del ojo (para hacer clic)

Un píxel de pantalla no es un punto del mundo: es una **línea** que entra en la escena. En coordenadas de mundo:

```
dir = (−(C + S),  S − C)      y sube 1.2 m por cada unidad de t
```

El 1.2 sale de la relación `S/SZ`. Para saber qué hay bajo el cursor:

1. Se toman los candidatos de la **grilla espacial** (celdas de 24 m, `CELL = 24`) que cruza el rayo.
2. Para cada edificio, `rayPrism` intersecta el rayo con su prisma, que es el polígono extruido de `z` a `z + h` (z = 0 en la meseta, `LOW_Z` abajo). Los edificios dibujados a mano (los de `lugares/`) usan además sus partes (`x`).
3. Gana el impacto más cercano a la cámara. Si no hay ninguno, se prueba con parques (polígonos al nivel del suelo).

## Oclusión del resaltado

El contorno neón del edificio seleccionado no debe pintarse encima de los edificios que tiene delante. Por eso se dibuja el resaltado y después se **borran** (`destination-out`) las siluetas de los edificios y árboles con profundidad menor que se superponen con él. Lo mismo se hace con los autos y la gente que quedan detrás de un edificio. Con el mapa entero a la vista (menos de 0.9 px por metro), en vez de recortar siluetas se lanza el rayo del ojo solo desde el centro de cada uno, y si algo lo tapa no se dibuja (ver [visor.md](visor.md#capa-viva-animación)).

## Dos niveles de suelo: meseta y Costa Verde

Miraflores está sobre un acantilado. El mapa tiene dos suelos:

| Nivel | z | Qué hay |
|---|---|---|
| `U` meseta | 0 | la ciudad, el malecón y sus parques |
| `L` Costa Verde | `LOW_Z = −55` | el Circuito de Playas, las playas, los muelles y el mar |
| `R` bajada | entre 0 y −55 | las pistas y escaleras que bajan por el acantilado |

- La línea del borde es la cadena de ways `natural=cliff` (el `acantilado` de la `costa` de la zona en `zonas.py`). Hacia el mar, la cara baja en `SLOPE_W = 22 m` siguiendo el perfil `PROF_S`/`PROF_Z`: roca casi vertical arriba y talud de piedras abajo.
- La altura de cada punto de una bajada se calcula con una interpolación armónica sobre el grafo de calles: los nodos sobre la meseta quedan en 0, los de abajo en `LOW_Z`, y los demás se reparten de forma suave.
- El render pinta primero todo lo de abajo (suelo bajo, mar, cara del acantilado, bajadas, edificios y árboles de la playa) y **después** pega el suelo de la meseta con la máscara del polígono `PLAT` a z = 0. Por eso la meseta siempre tapa bien lo que queda detrás del borde, en cualquier giro.
- `scene.json` trae `terrain: {z, plateau, holes, decks}`, y los edificios, parques, árboles, calles y senderos de abajo traen su `z`.

### La quebrada de la Bajada Balta

La Bajada Balta no baja por la cara del acantilado: va metida en una zanja que empieza tierra adentro y pasa **por debajo** del Malecón de la Reserva y de otras calles, que la cruzan en puente. En la meseta plana eso se leía como un cruce a nivel. Ahora `render.py` talla esa zanja en el terreno:

- **Pistas de la zanja** (`QUEBRADA_WAYS`): los ways `cutting=yes` que llegan desde la meseta hasta abajo, más los que forman componente con ellos. Su `z` baja con la distancia recorrida por la pista, de 0 donde nace el corte hasta lo que da el grafo al pie del acantilado.
- **Campo de alturas** (`QB`, una grilla de 1 m, `quebrada_z(x, y)`): fondo plano a la altura de la pista hasta `QUEBRADA_BERM` m de su borde, y desde ahí taludes que suben con pendiente `QUEBRADA_SLOPE` (45°). Los edificios, canchas, piscinas y calles de la meseta que no son puente frenan el talud con un muro de `QUEBRADA_WALL`:1, así que la quebrada no se come manzanas. Huecos de menos de `QUEBRADA_GAP` m entre obstáculos se cierran.
- **Dibujo**: las celdas con algún vértice bajo −0.4 m se recortan de la máscara de la meseta y se pintan como cuadriláteros 3D en la fase de abajo, ordenados con lo demás por `rdepth`, con sombreado por la normal (pista, tierra, pasto o roca según el lugar y la pendiente) y oscuras bajo los tableros. Los árboles de la meseta que caen dentro bajan con el suelo.
- **Puentes** (`BRIDGES`): los ways de la meseta con `bridge=*` sobre la quebrada. Su tablero vuelve a la máscara de la meseta (sigue a z = 0) y `draw_bridges()`, entre la fase de abajo y los objetos de la meseta, les agrega el canto del tablero (`BRIDGE_T` = 2.5 m) del lado de la cámara y las barandas. Los de pista llevan pilares (`PIERS`) cada ~22 m donde el fondo está a más de 6 m y lejos de la pista de abajo.
- `terrain.holes` son los contornos de la quebrada abierta (los de las islas que quedan arriba van con la orientación de `plateau`, los demás al revés) y `terrain.decks` los tableros. Para el visor, un punto está sobre la meseta si está en `plateau`, no en un número impar de `holes`, **o** en un `deck`.

#### La Quebrada de Armendáriz

Desde que el mapa llega al sur hasta Barranco (20 nov 2026) hay una segunda quebrada, la de Armendáriz, en el borde con Barranco. Usa el mismo tallado que la Bajada Balta, con dos ayudas a mano en `zonas.py`:

- **Pistas.** OSM no marca con `cutting=yes` la bajada de Armendáriz, que va de la Vía Expresa al Circuito de Playas. Sus ways van en el conjunto `quebrada` de la zona y `_solve_way_z()` los trata como si lo tuvieran.
- **Borde.** El acantilado de OSM en la boca (394438697) se mete tierra adentro y corta la punta de la meseta donde nace el Puente de la Paz. Con él, el extremo norte del puente quedaba fuera de la meseta, el puente salía como rampa y una losa tapaba la boca. Ese tramo de la cadena va con 5 puntos `(lat, lon)` sacados del DTM de GEM-15 (`_cliff_chain()` acepta puntos además de ids de ways). Así los dos extremos del puente quedan arriba y el Puente de la Paz (1379339435) entra en `BRIDGES`, con su tablero sobre la quebrada.

Los lados de la quebrada se tallan con los mismos taludes de 45° y no con el DTM, así que la forma es aproximada (ver [pendientes.md](pendientes.md)).

En el visor:

- **Clic:** el rayo empieza en `LOW_Z`, no en 0. Si el punto donde el rayo cruza z = 0 cae dentro de la meseta, lo de abajo se ignora, porque ahí se ve la meseta.
- **Oclusión:** a lo que está abajo (autos, gente o lo seleccionado) además se le borra la silueta de la meseta, y todo lo de la meseta cuenta como «delante». La silueta descuenta los huecos de la quebrada y suma los tableros, así que un auto en la Bajada Balta se ve en la zanja y desaparece bajo el puente. Para eso `isLow` usa `onGround` (meseta menos huecos, sin tableros): lo que va con z < 0 bajo un tablero cuenta como de abajo. `onPlat`, con tableros, es para el clic y el rayo del ojo.
- **Movimiento:** los autos y la gente toman la `z` de su tramo de calle y la interpolan al avanzar, así que bajan por las pistas del acantilado.

### La zanja de la Vía Expresa

La Vía Expresa (Paseo de la República) también va en trinchera (`cutting=yes`), pero no baja a la Costa Verde: es un corte de unos 7 m en plena meseta. Usa el mismo campo `QB` y el mismo dibujo que la quebrada, con estas diferencias:

- **Pistas** (`ZANJA_WAYS`): los componentes `cutting=yes` que no salen de la meseta van a un fondo fijo `ZANJA_Z` = −7 m. Lo que corre entre sus calzadas (a menos de `ZANJA_NEAR` m de una a cada lado: el Metropolitano, sus veredas y estaciones) baja con ellas. Las calles que tocan un nodo hundido son rampas (`ZANJA_LINKS`) y su `z` sale de la interpolación del grafo.
- **Campo**: dentro de la zanja (`kz`) el fondo es plano y llega hasta los obstáculos; no hay taludes. Los edificios del medio (`ZANJA_BLDS`) no frenan el corte y se dibujan abajo (`BLD_Z`, `b.z` en `scene.json`). Son los módulos de las estaciones del Metropolitano, y `draw_station` los dibuja abiertos: un andén de 1 m con la franja amarilla en el borde, pilares, mamparas de vidrio de 1.9 m y un techo de 0.5 m que vuela 0.6 m, blanco con faja azul. Su alto es el de siempre (OSM o GEM-15). En `scene.json` el cuerpo es solo el andén (`nave` = 1) y el techo va como parte (`x`), así que en el visor un bus detrás del módulo se ve entre los dos. `render.py` junta los módulos a menos de 150 m en estaciones (`metro` en `scene.json`, ver [datos-osm.md](datos-osm.md#formato-de-scenejson)): hoy son 3 estaciones con 14 módulos: Domingo Orué, Angamos y Ricardo Palma. Solo los módulos de Ricardo Palma traen `name` en `data/`; los otros dos nombres van en las `estaciones` de la zona en `zonas.py`, sacados de los nodos `public_transport=station` de OSM.
- **Muros**: el borde cae a plomo. Cada lado entre una celda de la zanja y una cerrada (o una abierta más alta) es un muro (`QWALLS`) de concreto oscuro con un parapeto claro arriba, dibujado solo si mira a la cámara. En el borde del mapa el muro tapa el corte.
- **Fondo**: las pistas en asfalto y el resto en concreto gris (`ZANJA_FLOOR`), no en el beige de la meseta. Sus celdas se dibujan antes que todo lo demás de abajo, porque el fondo nunca tapa un muro, y se oscurecen donde el muro les hace sombra (el punto de la meseta en la dirección del sol está más de 2 m más arriba).
- Las pistas hundidas no se pintan en el suelo de la meseta ni como rampas: las pintan las celdas.

## Sombras

`SUN = rot(0.35, −0.55)` son los metros de sombra por metro de altura. En el mundo la sombra cae hacia el **sureste**. Como pasa por `rot()`, la sombra gira junto con el mundo y la luz queda consistente en todas las vistas.

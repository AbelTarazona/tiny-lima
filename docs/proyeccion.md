# Proyección y geometría

Estas fórmulas se usan **igual** en `render.py` y en `index.html`. Si cambias una de un lado y no del otro, los clics y la animación quedan desalineados con el dibujo.

## Coordenadas de mundo

- Se usan metros, con origen en el centro del bbox (`LAT0`, `LON0`).
- x crece hacia el **este** e y hacia el **norte**. z es la altura.
- Conversión desde lat/lon (equirectangular local):
  - `x = (lon − LON0) · 111320 · cos(LAT0)`
  - `y = (lat − LAT0) · 110574`

  (son `MX` y `MY` en `render.py`).

## Giro

La cámara no se mueve: se rota el mundo. Para un ángulo `h` (heading), con `C = cos h` y `S = sin h`:

```
rot(x, y) = (C·x − S·y,  S·x + C·y)
```

Hay 8 vistas fijas, `h ∈ {0, 45, …, 315}`, y 64 cuadros intermedios cada 5°.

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
2. Para cada edificio, `rayPrism` intersecta el rayo con su prisma, que es el polígono extruido de `z` a `z + h` (z = 0 en la meseta, `LOW_Z` abajo). Los edificios dibujados a mano (la iglesia y los de `LANDMARKS`) usan además sus partes (`x`).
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

- La línea del borde es la cadena de ways `natural=cliff` (`CLIFF_IDS` en `render.py`). Hacia el mar, la cara baja en `SLOPE_W = 22 m` siguiendo el perfil `PROF_S`/`PROF_Z`: roca casi vertical arriba y talud de piedras abajo.
- La altura de cada punto de una bajada se calcula con una interpolación armónica sobre el grafo de calles: los nodos sobre la meseta quedan en 0, los de abajo en `LOW_Z`, y los demás se reparten de forma suave.
- El render pinta primero todo lo de abajo (suelo bajo, mar, cara del acantilado, bajadas, edificios y árboles de la playa) y **después** pega el suelo de la meseta con la máscara del polígono `PLAT` a z = 0. Por eso la meseta siempre tapa bien lo que queda detrás del borde, en cualquier giro.
- `scene.json` trae `terrain: {z, plateau}`, y los edificios, parques, árboles, calles y senderos de abajo traen su `z`.

En el visor:

- **Clic:** el rayo empieza en `LOW_Z`, no en 0. Si el punto donde el rayo cruza z = 0 cae dentro de la meseta, lo de abajo se ignora, porque ahí se ve la meseta.
- **Oclusión:** a lo que está abajo (autos, gente o lo seleccionado) además se le borra la silueta de la meseta, y todo lo de la meseta cuenta como «delante».
- **Movimiento:** los autos y la gente toman la `z` de su tramo de calle y la interpolan al avanzar, así que bajan por las pistas del acantilado.

## Sombras

`SUN = rot(0.35, −0.55)` son los metros de sombra por metro de altura. En el mundo la sombra cae hacia el **sureste**. Como pasa por `rot()`, la sombra gira junto con el mundo y la luz queda consistente en todas las vistas.

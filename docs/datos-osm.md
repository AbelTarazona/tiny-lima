# Datos de OpenStreetMap

## Zona

```
BBOX = (-12.1345, -77.0450, -12.1165, -77.0245)   # sur, oeste, norte, este
```

Va desde el Parque Kennedy hasta el mar: unos 2.2 km de este a oeste por 2 km de norte a sur. Incluye el malecón, el acantilado, el Circuito de Playas, las playas, los muelles y la Rosa Náutica. El bbox está definido en `render.py`.

## Cómo bajar los datos de nuevo

Son dos pasos: bajar un área algo más grande que el bbox y después recortarla.

**1. Consulta a Overpass.** Se baja con margen hacia el sur y el oeste para que el acantilado y la línea de costa queden completos. La consulta trae además `natural` (acantilado, playa, costa) y `man_made` (muelles, rompeolas, espigones):

```bash
B='-12.1400,-77.0500,-12.1165,-77.0245'
Q="[out:json][timeout:120];(way[\"building\"]($B);way[\"highway\"]($B);way[\"leisure\"]($B);way[\"landuse\"]($B);way[\"amenity\"]($B);way[\"natural\"]($B);way[\"man_made\"]($B);node[\"natural\"=\"tree\"]($B););out geom tags;"
curl -sS -A "tiny-lima-prototype" --data-urlencode "data=$Q" https://overpass-api.de/api/interpreter -o data/osm_malecon_raw.json
```

**2. Recorte.** El resultado se guarda en `data/osm_miraflores.json`, que es lo que lee `render.py`. Se conservan:

- los nodos (árboles) que caen dentro del `BBOX`;
- los ways cuya caja envolvente se cruza con el `BBOX`;
- **siempre** los ways del acantilado (`CLIFF_IDS`) y la costa (`COAST_ID`), aunque queden fuera, porque con ellos se arma el terreno.

Notas:

- `out geom` trae las coordenadas dentro de cada way, así que no hace falta resolver nodos aparte.
- Overpass a veces responde 429 o 504 cuando está saturado. Hay que reintentar con espera (se usó un bucle de 5 intentos).
- Pesos: `osm_malecon_raw.json` ~3.7 MB, `osm_miraflores.json` ~2.6 MB (6976 elementos). El recorte anterior, solo Kennedy, sigue en `data/osm_kennedy.json`.
- Después de bajar datos nuevos corre `python render.py --all`.

## El terreno: qué ways lo definen

| Constante en `render.py` | Way(s) de OSM | Para qué |
|---|---|---|
| `CLIFF_IDS` | 396108935, 1037768403, 170301918, 396108933, 396109499, 394438697 | la cadena `natural=cliff`: es el borde de la meseta |
| `COAST_ID` | 298011453 | `natural=coastline`: separa la playa del mar |

Si OSM cambia esos ways (se parten o se renumeran), `render.py` falla con un `assert`. En ese caso hay que buscar los nuevos ids en el JSON y actualizar las constantes. Los muelles, rompeolas y espigones (`man_made=pier|breakwater|groyne`) se marcan como tierra dentro del mar. En los datos actuales solo hay dos muelles y ninguno tiene nombre, así que `render.py` les pone uno al exportar la escena: si comparten un vértice con un local con nombre se llaman «Muelle de…» (el de la Rosa Náutica) y si no, por su material («Muelle de madera»). El muelle de madera es una línea en OSM; en `scene.json` va como la franja de 3 m que se dibuja.

## Licencia

OSM está bajo **ODbL**. Si publicas el mapa, tienes que mostrar «© colaboradores de OpenStreetMap» con un enlace a https://www.openstreetmap.org/copyright. El visor ya muestra «Datos © OpenStreetMap».

## Alturas de los edificios

`building_height()` en `render.py` sigue este orden:

1. Si existe `height`, se usa el número (mínimo 3 m).
2. Si existe `building:levels`, la altura es `pisos × 3 + 1`.
3. Si no hay ninguna de las dos, se **estima** de forma determinista a partir del id. El mismo edificio siempre da la misma altura:

| `building=` | Altura estimada |
|---|---|
| `roof` | 3.5 m |
| `house`, `church` | 7–13 m |
| `apartments`, `hotel`, `residential` | 6–15 pisos × 3 + 1 |
| `commercial`, `retail`, `office` | 2–7 pisos × 3.5 |
| `yes` (genérico) | una mezcla típica de Miraflores: 2–15 pisos, con más peso en los bajos |

Alrededor del **88 %** de los edificios de la zona no tiene altura en OSM, así que su altura es estimada. La tarjeta lo indica con «estimada». Si quieres mejorar el realismo, lo más útil es agregar `building:levels` en OSM.

**Caso especial:** la iglesia (way `245447349`) usa una nave de 14 m y una torre de 42 m dibujadas a mano.

## Etiquetas que se conservan en `scene.json`

`name`, `addr:street`, `addr:housenumber`, `building`, `building:levels`, `height`, `amenity`, `shop`, `tourism`, `office`, `cuisine`, `brand`, `website`, `opening_hours`, `stars`, `leisure`, `natural`, `man_made`, `sport`, `surface`. La lista está en `KEEP`, en `render.py`.

## Formato de `scene.json`

`scene.json` solo se escribe cuando se genera la vista 0 (`HEADING == 0`). Los números están en metros, en coordenadas de mundo **sin rotar**, y los polígonos van «aplanados» como `[x0, y0, x1, y1, …]`.

```jsonc
{
  "S": 1.5, "SZ": 1.25,
  "sun": [sx, sy],
  "bbox": [x0, y0, x1, y1],
  "terrain": { "z": -55, "plateau": [x,y,...],     // altura de la Costa Verde y contorno de la meseta
               "sea": { "tracks": [x, y, nx, ny, run, ...],  // la orilla cada ~8 m: normal mar adentro y cuánto avanzar por ella
                        "glint": [x, y, ...] } },          // puntos de mar abierto donde destella el sol
  "buildings": [
    { "id": 123, "p": [x,y,...], "h": 25.0, "est": true, "t": { "name": "...", ... },
      "z": -55,   // solo si esta abajo, en la Costa Verde
      // solo la iglesia:
      "x": [{ "p": [...], "z0": 0, "z1": 30 }, ..., { "p": [...], "z0": 35, "z1": 42, "apex": 1 }],
      "nave": 14 }
  ],
  "parks":  [{ "id": 1, "name": "Parque Kennedy", "p": [...], "t": {...}, "z": -55 }],  // parques, playas y muelles; z solo abajo
  "roads":  [{ "p": [...], "w": 7, "hw": "residential", "ow": 0, "n": "Calle ...",
              "z": [z0, z1, ...] }],                       // ow: 1 sentido, -1 inverso, 0 doble; z por punto si no es 0
  "walks":  [{ "p": [...], "pk": true, "z": [...] }],      // pk: dentro de un parque
  "trees":  [[x, y, radio, alto, z], ...]
}
```

`terrain.sea` es para la capa viva del visor: las olas y los surfistas. Lo arma `sea_live()` en `render.py` a partir de la línea de costa:

- `tracks`: van de 5 en 5 números. Es la costa remuestreada cada 8 m, con la normal suavizada hacia el mar (`nx`, `ny`). `run` es cuántos metros se puede avanzar por esa normal sin topar tierra, un muelle, un espigón ni el borde del mapa, con un tope de 90. También se corta pasada la línea media con otra orilla (la distancia al mar crece menos que `0.75·d`): ahí manda la ola de esa otra orilla y los frentes no se cruzan. `run` es 0 en los costados de muelles y espigones (normal a más de 60° de la dirección media del mar), que no tienen frente propio.
- `glint`: 150 puntos al azar (semilla fija) entre 30 y 300 m de la orilla.

La zona actual tiene 3471 edificios (19 abajo, en la Costa Verde), 34 parques, playas y muelles (10 abajo), 514 tramos de calle (27 abajo o bajando), 794 senderos y 1955 árboles (84 abajo). La costa tiene 381 puntos (105 con `run` 0). `scene.json` pesa ~800 KB.

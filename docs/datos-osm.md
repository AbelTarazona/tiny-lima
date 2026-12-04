# Datos de OpenStreetMap

El mapa sale de OpenStreetMap. Para las alturas de los edificios que OSM no trae se usó además **GEM-15** de Google (ver [GEM-15](#gem-15)), y para las construcciones que OSM no tiene, las huellas de Google Open Buildings que reparte **Overture Maps** (ver [Huellas de Overture](#huellas-de-overture)).

## Zona

```
"bbox": (-12.1409, -77.0450, -12.1028, -77.0150),  # sur, oeste, norte, este
```

Va desde la Huaca Pucllana hasta el mar y, al sur, hasta el borde del recuadro de Barranco: unos 3.3 km de este a oeste por 4.2 km de norte a sur (1376 ha). Incluye la Huaca (con ~180 m de margen al norte), el Parque Kennedy, el malecón, Larcomar, la Quebrada de Armendáriz con el Puente de la Paz, el acantilado, el Circuito de Playas, las playas, los muelles y la Rosa Náutica. Se amplió al sur el 20 de noviembre de 2026 (antes el borde sur iba en −12.1345, 654 ha) y al noreste el 1 de diciembre de 2026 (antes el norte iba en −12.1080 y el este en −77.0245, 812 ha): al norte llega a la punta del distrito, entre la Av. Arequipa y la Vía Expresa, y al este pasa la Vía Expresa y la Av. República de Panamá, con Benavides y Angamos hasta el borde. Para eso se recortaron los recuadros vecinos, que no tenían datos: el de San Isidro empieza ahora en −12.1028 y el de Surquillo se corrió al este, a partir de −77.0150. El recuadro suma 178 ha del distrito de Miraflores y, de relleno, ~226 ha del de Surquillo y ~100 del de San Isidro. El recuadro es el `bbox` de la zona `miraflores` en `zonas.py` (abajo, `BBOX`).

## Cómo bajar los datos de nuevo

Son dos pasos: bajar un área algo más grande que el bbox y después recortarla.

**1. Consulta a Overpass.** Se baja con margen hacia el sur (~670 m) y el oeste para que el acantilado y la línea de costa queden completos. La consulta trae además `natural` (acantilado, playa, costa), `man_made` (muelles, rompeolas, espigones) e `historic` (el sitio de la Huaca Pucllana):

```bash
B='-12.1470,-77.0500,-12.1028,-77.0150'
Q="[out:json][timeout:180];(way[\"building\"]($B);way[\"highway\"]($B);way[\"leisure\"]($B);way[\"landuse\"]($B);way[\"amenity\"]($B);way[\"natural\"]($B);way[\"man_made\"]($B);way[\"historic\"]($B);node[\"natural\"=\"tree\"]($B););out geom tags;"
curl -sS -A "tiny-lima-prototype" --data-urlencode "data=$Q" https://overpass-api.de/api/interpreter -o data/miraflores/osm_malecon_raw.json
```

**2. Recorte.** El resultado se guarda en `data/miraflores/osm.json`, que es lo que lee `render.py` (el motor, `nucleo/motor.py`). Se conservan:

- los nodos (árboles) que caen dentro del `BBOX`;
- los ways cuya caja envolvente se cruza con el `BBOX`;
- **siempre** los ways del acantilado y de la orilla (la `costa` de la zona en `zonas.py`), aunque queden fuera, porque con ellos se arma el terreno.

Notas:

- `out geom` trae las coordenadas dentro de cada way, así que no hace falta resolver nodos aparte.
- Overpass a veces responde 429, 502 o 504 cuando está saturado. Hay que reintentar con espera (se usó un bucle que alterna `overpass-api.de` y `overpass.kumi.systems`).
- Hay que mirar `osm3s.timestamp_osm_base` en la respuesta: el 1 de diciembre de 2026 `overpass.kumi.systems` devolvió datos de junio de 2026, sin 75 ways que ya estaban en la descarga anterior. Se descartó y se volvió a bajar de `overpass-api.de`.
- Pesos: `osm_malecon_raw.json` ~11 MB (22 279 elementos), `data/miraflores/osm.json` ~7.4 MB (19 121 elementos, 9761 edificios), bajados el 1 de diciembre de 2026. Antes de ampliar al noreste eran ~6.1 MB y ~4.2 MB (10 850 elementos). El recorte anterior, solo Kennedy, sigue en `data/miraflores/osm_kennedy.json`.
- Después de bajar datos nuevos corre, en orden, `python scripts/overture.py` (ver [Huellas de Overture](#huellas-de-overture)), `python scripts/gem15.py` y `python render.py --all`.

## El terreno: qué ways lo definen

| Clave de `costa` en `zonas.py` | Way(s) de OSM | Para qué |
|---|---|---|
| `acantilado` | 396108935, 1037768403, 170301918, 396108933, 396109499, 5 puntos a mano, 404391400, 400487604 | la cadena `natural=cliff`: es el borde de la meseta. En la boca de la Quebrada de Armendáriz OSM no sirve: su acantilado 394438697 se mete tierra adentro y corta la punta de la meseta donde nace el Puente de la Paz, que quedaba colgando. Ese tramo va con 5 puntos `(lat, lon)` sacados del DTM de GEM-15 (la meseta está a ~59 m y la boca a ~30 m), que cruzan la boca. Los lados de la quebrada (394399940 y 404391401) tampoco van: la quebrada se talla desde su pista |
| `orilla` | 298011453, 143546287 | `natural=coastline`, de noroeste a sureste: separa la playa del mar |

Además, las etiquetas `cutting=yes` y `bridge=*` de las calles definen la quebrada de la Bajada Balta (ver [proyeccion.md](proyeccion.md#la-quebrada-de-la-bajada-balta)): un componente de ways `cutting=yes` que sale de la meseta y llega abajo se talla como quebrada, uno que se queda en la meseta (la Vía Expresa) se talla como zanja de 7 m (ver [proyeccion.md](proyeccion.md#la-zanja-de-la-vía-expresa)), y los ways `bridge` de la meseta que los cruzan se dibujan como puente. Hoy son 13 ways de quebrada (8 de la Bajada Balta y 5 de la Quebrada de Armendáriz) con 6 puentes (24315546, 405157186, 672335679, 1102477177, 1104706183 y el Puente de la Paz, 1379339435), y 60 ways de zanja (con el Metropolitano y las veredas del medio), 9 rampas y 21 puentes más. La pasarela 406006957 no tiene `bridge` en OSM y queda dibujada en el fondo. Si se marca un `cutting` nuevo que baje a la Costa Verde, sale otra quebrada sin tocar código. La bajada de Armendáriz no tiene `cutting` en OSM: sus ways van a mano en el conjunto `quebrada` de la zona en `zonas.py` (ver [proyeccion.md](proyeccion.md#la-quebrada-de-armendáriz)).

Si OSM cambia esos ways (se parten o se renumeran), `render.py` falla con un `assert`. Los puntos a mano no cambian con OSM, pero si se mueve el borde vecino conviene revisarlos con `render.py --preview 1379339435` (el Puente de la Paz). En ese caso hay que buscar los nuevos ids en el JSON y actualizar la `costa` de la zona en `zonas.py`. Los muelles, rompeolas y espigones (`man_made=pier|breakwater|groyne`) se marcan como tierra dentro del mar. En los datos actuales solo hay dos muelles y ninguno tiene nombre, así que `render.py` les pone uno al exportar la escena: si comparten un vértice con un local con nombre se llaman «Muelle de…» (el de la Rosa Náutica) y si no, por su material («Muelle de madera»). El muelle de madera es una línea en OSM; en `scene.json` va como la franja de 3 m que se dibuja.

## El aeropuerto

La zona `aeropuerto` (ver [arquitectura.md](arquitectura.md#zonas)) es el Aeropuerto Jorge Chávez, en el Callao, con el recuadro `(-12.0380, -77.1355, -12.0050, -77.1040)`: 3.4 × 3.7 km con las dos pistas enteras (16L/34R y la nueva 16R/34L), las plataformas, la terminal vieja y la nueva y los hangares. El borde norte queda al sur del paralelo −12, así que GEM-15 sale de una sola celda. Se bajó el 20 de noviembre de 2026 con la consulta de las demás zonas (sin margen, porque no tiene costa) más `way["aeroway"]($B);`: `data/aeropuerto/osm.json` pesa 2.4 MB (4034 elementos), con 232 partes de edificio, 9 relaciones y 1414 huellas de Overture.

Lo propio de un aeropuerto sale de las etiquetas `aeroway` y se pinta en el suelo (`paint_aero` en `motor.py`), encima de las calles:

| `aeroway=` | Cómo se dibuja |
|---|---|
| `runway` | asfalto oscuro con el ancho de `width` (45 m si no lo trae), bordes blancos, eje de trazos de 30 m, y en cada cabecera las 12 franjas del umbral, el número de la pista (con L o R, según el rumbo de esa cabecera), las marcas de la zona de toma de contacto y el punto de visada |
| `taxiway` | asfalto algo más claro (23 m si no trae `width`) con el eje amarillo; donde entra a una plataforma, solo el eje |
| `stopway` | como la pista, con chevrones amarillos cada 20 m |
| `apron` | concreto gris claro, con la misma textura de manchas que el resto del suelo |
| `parking_position` | la línea amarilla de guía de cada puesto |
| `jet_bridge` | una franja clara de 3.5 m |
| `hangar` (o `building=hangar`) | un edificio, de al menos 8 m |

Las calles que pasan por debajo de una pista o de una plataforma (`tunnel=*`: los dos ways de la Av. Néstor Gambetta, que cruza bajo la pista nueva) no se dibujan donde tocan esas superficies (`AERO_HIDE`), para que no corten el asfalto. `overture.py` cuenta las pistas y el rodaje como calzada y las plataformas como área sin edificios, así que no quedan huellas de Overture sobre ellas.

**Alturas.** GEM-15 falla en las dos terminales, así que la zona trae sus alturas a mano en `"alturas"` de `zonas.py`, que gana sobre GEM-15:

- la **terminal nueva** (relación `19356139`, 13 m) se inauguró en junio de 2025 y no estaba cuando se hizo el modelo: la mediana de GEM-15 en su planta es 0.5 m, suelo pelado. Se usa el techo de sus partes en OSM (12–13 m);
- la **terminal vieja** (relación `5887509`, 11.5 m): el máximo de GEM-15 en la planta, 35.5 m, es un solo píxel, el de la torre de control antigua, que OSM ya trae como parte. Se usa el percentil 90 de la planta.

Esas dos no cuentan como `"src": "gem15"` en `scene.json`.

**Para los aviones simulados.** Las pistas y el rodaje no van con las calles de `scene.json`, pero sí en su clave `aero` (`aero_scene` en `motor.py`), que el visor usa para mover los [aviones simulados](visor.md#aviones-simulados):

- `nodos`: los puntos de las calles de rodaje (`aeroway=taxiway`, salvo las cerradas en anillo), aplanados como `[x0, y0, …]`. Dos ways que comparten un nodo de OSM quedan unidos.
- `aristas`: los tramos, de a pares de índices de `nodos`.
- `pistas`: `{ref, w, n}`, con `n` la lista de nodos de la pista en orden; los ways de una misma pista con el mismo `ref` se juntan. Un nodo de la pista que también es de rodaje es una entrada o salida.
- `puestos`: `{ref, n, p}` por cada `aeroway=parking_position`: `n` es el nodo de rodaje donde empieza la línea de guía (si ninguna punta toca el rodaje, el más cercano) y `p` la línea hasta donde para la nariz.

Con los datos de noviembre de 2026: 1 992 nodos, 2 114 tramos, la 16L/34R con 31 nodos, la 16R/34L con 11 y 166 puestos.

## Licencia

OSM está bajo **ODbL**. Si publicas el mapa, tienes que mostrar «© colaboradores de OpenStreetMap» con un enlace a https://www.openstreetmap.org/copyright. El visor ya muestra «Datos © OpenStreetMap».

## Alturas de los edificios

`building_height()` en `motor.py` sigue este orden:

1. Si existe `height`, se usa el número (mínimo 3 m).
2. Si existe `building:levels`, la altura es `pisos × 3 + 1`.
3. Si la zona trae una altura a mano para ese edificio (`"alturas"` en `zonas.py`, por la misma clave que GEM-15), se usa esa. Hoy solo la zona del aeropuerto, para sus dos terminales (ver [El aeropuerto](#el-aeropuerto)).
4. Si el edificio está en `data/gem15_heights.json`, se usa esa altura (mínimo 4 m, lo de una casa de un piso). Los hangares (`aeroway=hangar` o `building=hangar`), mínimo 8 m. Sale de [GEM-15](https://developers.google.com/earth-engine/datasets/catalog/projects_climate-and-sustainability_assets_gem-15_v1), un modelo de elevación de Google con píxeles de 15 m. Ver [GEM-15](#gem-15) más abajo.
5. Si no, se **estima** de forma determinista a partir del id. El mismo edificio siempre da la misma altura:

| `building=` | Altura estimada |
|---|---|
| `roof` | 3.5 m |
| `house`, `church` | 7–13 m |
| `apartments`, `hotel`, `residential` | 6–15 pisos × 3 + 1 |
| `commercial`, `retail`, `office` | 2–7 pisos × 3.5 |
| `yes` (genérico) | una mezcla típica de Miraflores: 2–15 pisos, con más peso en los bajos |

Alrededor del **90 %** de los edificios de la zona no tiene altura en OSM. Casi todos la toman de GEM-15 y la tarjeta lo indica con «estimada con GEM-15». Los pocos que no están en el archivo usan la tabla y la tarjeta dice «estimada». Si quieres mejorar el realismo, lo más útil sigue siendo agregar `building:levels` en OSM, porque gana sobre GEM-15.

### GEM-15

Se usó **GEM-15 v1** (celda `m20_m80/wm78sm13`; la última vez, el 1 de diciembre de 2026, al ampliar el mapa al noreste) para 12 972 de los 12 991 edificios del recorte, contando los 56 que son relaciones y las 3174 huellas de [Overture](#huellas-de-overture) (5622 por el centroide). Las relaciones van con la clave `"r<id>"`, porque en OSM los ids de way y de relación se numeran aparte, y las huellas con `"o<id>"`. `data/gem15_heights.json` guarda la fuente, el método y la fecha. En `tiles/scene.json` hay 12 942 edificios dibujados: 11 759 llevan `"src": "gem15"` (90.9 %), 1164 tienen altura en OSM (el Marriott, el AC Hotel, el Hilton y el Faro de la Marina entre ellos, dibujados a mano a esa misma altura), 3 van con la altura de su dibujo a mano (`"src": "mano"`: la iglesia, la Rosa Náutica y la Huaca, que hasta el 1 de diciembre de 2026 contaban como tabla) y 16 quedan con la tabla. 13 de esos 16 son los de antes de ampliar: 9 techos `building=roof` junto a la Rosa Náutica y otros 4 (435823774, 460122676 y 460122682 en la Av. Ricardo Palma, 443113150 en la playa). Los otros 3 están en la parte nueva y caen en un hueco sin dato de GEM-15: dos casas al este de la Vía Expresa (633716810 y 653653793) y una huella de Overture al norte. Antes de ampliar al noreste (812 ha) eran 6485 dibujados, 5883 con GEM-15, 586 con altura de OSM y 16 por la tabla.

**Zona de Breña y Cercado de Lima** (`data/cercado/`, ver [arquitectura.md](arquitectura.md#zonas)): la misma celda de GEM-15, el 20 de noviembre de 2026, al juntar las antiguas zonas del Estadio Nacional y de Breña. `gem15.py` dio altura a 14 923 de los 14 924 edificios del recuadro (130 relaciones y 4132 huellas de Overture incluidas; 5989 por el centroide). Contando solo los que se dibujan en `tiles/z/cercado/scene.json`, son 14 784: 12 007 llevan `"src": "gem15"` (81 %; el estadio entre ellos: su `height` 50 de OSM se ignora, ver [Casos especiales](#casos-especiales)), 2766 tienen altura en OSM (la Municipalidad, el Club de la Unión y el Palacio Arzobispal entre ellos, dibujados a mano a esa misma altura), 8 la sacan de sus partes de OSM (entre ellos el Ministerio de Economía y la "Antorcha") y 2, la Catedral y el Palacio de Gobierno, van con la altura de su dibujo a mano, con `"src": "mano"` (ver [Casos especiales](#casos-especiales); hasta el 1 de diciembre de 2026 salían de sus partes). Solo una casa (`1066694660`) queda con la tabla. Antes de juntarlas, la zona del estadio tenía 3306 de 3523 con GEM-15 y la de Breña, 4067 de 4571.

**Zona del aeropuerto** (`data/aeropuerto/`, ver [El aeropuerto](#el-aeropuerto)): la misma celda de GEM-15, el 20 de noviembre de 2026. `gem15.py` guardó 2518 alturas (edificios de OSM, 9 relaciones y 1414 huellas de Overture). En `tiles/z/aeropuerto/scene.json` hay 2500 edificios dibujados: 2442 llevan `"src": "gem15"` (98 %), 56 tienen altura o pisos en OSM y 2, las terminales, van con la altura a mano de `"alturas"` en `zonas.py` (ver [El aeropuerto](#el-aeropuerto)). Ninguno queda con la tabla.

**Zona de Ancón** (`data/ancon/`): la celda `m20_m80/wm78sm12`, el 19 de noviembre de 2026. `gem15.py` guardó 480 alturas (1 relación y 429 huellas de Overture). En `tiles/z/ancon/scene.json` hay 483 edificios dibujados: 474 llevan `"src": "gem15"` (98 %), 4 tienen altura en OSM y 5 quedan con la tabla, todos huellas de Overture sin dato de GEM-15.

**Zona de Ate** (`data/ate/`): la celda `m20_m80/wm77sm13`, el 19 de noviembre de 2026. `gem15.py` guardó 1761 alturas (3 relaciones y 1376 huellas de Overture). En `tiles/z/ate/scene.json` hay 1740 edificios dibujados: 1735 llevan `"src": "gem15"` (100 %) y 5 tienen altura en OSM. Ninguno queda con la tabla.

**Zona de San Isidro** (`data/san_isidro/`): la celda `m20_m80/wm78sm13`, el 3 de diciembre de 2026. `gem15.py` guardó 1723 alturas (511 huellas de Overture). En `tiles/z/san_isidro/scene.json` hay 1687 edificios dibujados: 1531 llevan `"src": "gem15"` (90.8 %), 153 tienen altura en OSM y 3 quedan con la tabla.

**Zona de Surquillo** (`data/surquillo/`): las celdas `m20_m80/wm78sm13` y `m20_m80/wm77sm13`, el 3 de diciembre de 2026. `gem15.py` guardó 4005 alturas (1853 huellas de Overture). En `tiles/z/surquillo/scene.json` hay 3973 edificios dibujados: 3328 llevan `"src": "gem15"` (83.8 %) y 645 tienen altura en OSM. Ninguno queda con la tabla.

**Zona de Lince** (`data/lince/`): la celda `m20_m80/wm78sm13`, el 3 de diciembre de 2026. `gem15.py` guardó 3079 alturas (1335 huellas de Overture). En `tiles/z/lince/scene.json` hay 3034 edificios dibujados: 2972 llevan `"src": "gem15"` (98.0 %) y 62 tienen altura en OSM. Ninguno queda con la tabla.

**Zona de San Borja** (`data/san_borja/`): las celdas `m20_m80/wm78sm13` y `m20_m80/wm77sm13`, el 3 de diciembre de 2026. `gem15.py` guardó 3508 alturas (2001 huellas de Overture). En `tiles/z/san_borja/scene.json` hay 3495 edificios dibujados: 3415 llevan `"src": "gem15"` (97.7 %) y 80 tienen altura en OSM. Ninguno queda con la tabla.

**Zona de Santiago de Surco** (`data/surco/`): la celda `m20_m80/wm77sm13`, el 3 de diciembre de 2026. `gem15.py` guardó 2294 alturas (813 huellas de Overture). En `tiles/z/surco/scene.json` hay 2256 edificios dibujados: 1995 llevan `"src": "gem15"` (88.4 %), 259 tienen altura en OSM y 2 quedan con la tabla.

`gem15.py` se corre una sola vez, y de nuevo cuando cambian los edificios de OSM o el recuadro `BBOX` (si el mapa se amplía, los edificios nuevos quedan fuera del archivo y vuelven a la tabla). Escribe `data/gem15_heights.json` con una altura por id de edificio:

```bash
pip install rasterio
python gem15.py
```

Lee del archivo público de Google solo la ventana que cubre el mapa (unos 180 × 226 píxeles, sin cuenta ni clave). Toma el recuadro del mapa del `bbox` de la zona en `zonas.py`.

GEM-15 viene en celdas de 1 grado: Miraflores y la zona de Breña y Cercado de Lima caen en `m20_m80/wm78sm13` (lat −13..−12, lon −78..−77). Siete distritos de `zonas.py` cruzan un borde: Los Olivos, Independencia y San Martín de Porres el paralelo −12 (celda `wm78sm12` al norte), y San Borja, San Luis, Surquillo y El Agustino el meridiano −77 (celda `wm77sm13` al este). Para ellos `gem15.py` lee el pedazo de cada celda y los junta. Todas usan la misma proyección (UTM 18S) y la misma grilla de 15 m, así que encajan píxel a píxel. Cada celda trae unos 7 km de más por lado, pero donde dos se pisan no dan lo mismo: medio metro de diferencia en la mediana de la altura, y cada una da algo más alto en su propio grado. Por eso cada píxel sale de la celda en cuyo grado cae su centro, y las otras solo llenan lo que esa no tenga. Con una sola celda el resultado es el mismo de antes: se comprobó que Miraflores y la zona del Estadio Nacional (hoy dentro de la de Breña y Cercado) dan alturas idénticas. La altura es la superficie menos el terreno (`dsm − dtm`): el máximo en los píxeles cuyo centro cae dentro de la planta o, si la planta es tan chica que no contiene ninguno (~42 %), el valor interpolado en su centroide. Si el archivo no existe, `render.py` vuelve a la estimación de la tabla.

Es una **estimación**, no una medición. Con los 420 edificios que sí tienen altura en OSM, GEM-15 se equivoca en promedio por ~8 m, sin sesgo, frente a ~13.5 m de la tabla. Falla más en las torres de más de 50 m, que quedan bajas, y en plantas chicas entre edificios altos, porque el píxel de 15 m mezcla la azotea con la calle. Al borde del acantilado se pasa al revés: el terreno del píxel incluye parte de la cara y los edificios salen ~7 m más altos. Aun así, ahí también se equivoca menos que la tabla, así que no se filtra.

GEM-15 está bajo **CC-BY 4.0** y pide la atribución «This dataset is produced by Google». El visor la muestra en la ayuda (`?`) y en `/about`, a un clic del enlace «Créditos» que va junto a «© OpenStreetMap» en la esquina del mapa.

### Alturas de la maqueta de fondo

La [maqueta de fondo](visor.md#maqueta-de-fondo) (`maqueta.py`) no usa edificios ni `data/gem15_heights.json`: no tiene ids de OSM. Sus alturas salen directo de las grillas de GEM-15 de toda Lima, que baja `maqueta_datos.py gem15` a `data/maqueta/` (fuera de git, ~260 MB): la superficie (`gem15_dsm.npy`) y el terreno (`gem15_dtm.npy`) del recuadro `LIMA_BBOX` (de Pucusana a Ancón y del mar a Chosica), 4623 × 7039 píxeles de 15 m de las celdas `m20_m80/wm78sm13`, `wm78sm12`, `wm77sm13` y `wm77sm12`, juntadas como en `gem15.py`.

- **Manzanas**: en cada píxel, la superficie menos el terreno (`dsm − dtm`), con una mediana de 3 × 3 para quitar el ruido. Desde 2.5 m es manzana, y su altura va en escalones de 3 m. Al pasar a la grilla de la maqueta (7.5 m) se toma el píxel más cercano. Es la misma estimación que da ~8 m de error en los edificios, pero por celda de 15 m y no por planta: en una manzana mezcla azoteas, patios y calles.
- **Cerros**: el terreno, pero no la altura sobre el mar (Lima sube de 0 m en la costa a ~800 m en Chosica y las zonas se dibujan planas). Se usa lo que el terreno sube sobre el fondo de su entorno: el mínimo en 3 km, suavizado. Lo que sube menos de ~25 m casi no se nota (umbral suave) y desde 160 m crece como un logaritmo, para que los Andes del borde no tapen todo. Se interpola bilineal.
- **El mar**: lo que GEM-15 deja sin dato y toca el borde oeste o sur. Los demás huecos sin dato (138 407 píxeles, nubes o bordes) se llenan con el vecino más cercano.
- **Dentro del recuadro de cada zona ya dibujada** no hay ni cerros ni manzanas (se aplana, y el relieve vuelve de a poco en 400 m), para que nada asome sobre la zona.

Encima van, planas, las capas gruesas de OSM que baja `maqueta_datos.py osm` (`data/maqueta/osm.json`, por pedazos en `osm_part/` porque una sola consulta de toda Lima da 504): ríos y canales (Rímac, Chillón, Lurín), agua, parques, golf, cementerios y chacras, las vías `motorway` a `secondary` y las pistas del aeropuerto. Los colores van apagados (saturación al 42 %) para que no se confunda con una zona.

### Casos especiales

Estos edificios no usan la altura estimada. Se dibujan a mano con medidas sacadas de fotos y fichas públicas:

| Edificio | Way | Forma |
|---|---|---|
| Iglesia Matriz Virgen Milagrosa | `245447349` | nave de 14 m y torre de 42 m con chapitel |
| JW Marriott Hotel Lima | `28993400` | podio de 14 m en toda la planta; torre de vidrio de 14 a 89.5 m en una franja de la planta (`clip_band`), y una caja de máquinas hasta 92 m |
| Rosa Náutica | `384435929` | sobre pilotes en el mar (Costa Verde, z = −55); paredes blancas de 8.5 m, techo mansarda azul hasta 12 m, un pabellón con techo cónico (16.5 m) y una torrecita con chapitel (17.5 m) |
| Huaca Pucllana | `496000353` | el way es el sitio arqueológico (`historic=archaeological_site`, sin `building`), que se pinta de tierra apisonada. Encima va la pirámide de adobe: 7 terrazas escalonadas de 3.14 m hasta 22 m, cada una 3.5 m más adentro que la de abajo. La planta sigue la cresta que se ve en el terreno (DTM) de GEM-15: un perfil a lo largo del eje SO–NE (`HUACA_PROFILE`, en metros desde el centro del sitio) con el corrimiento y el ancho en cada punto. Se elige con clic en todo el sitio, pero se ordena para el dibujo por el centro de la pirámide. Sobre ella no hay árboles ni senderos |
| Estadio Nacional (zona de Breña y Cercado de Lima) | relación `6560466` | OSM lo trae como `building=grandstand` con `height` 50 y `min_height` 5, pero GEM-15 da 32–36 m en todo el anillo (los 47–50 m son la torre Miguel Dasso y la "Antorcha" del sur, que son otros edificios): se ignoran los dos tags y el borde va a 34 m (`ESTADIO_TOP`). Se dibuja como en las fotos (`draw_estadio`): un tazón de 13 escalones de gradas gris oscuro desde un muro de 2.5 m junto a la cancha, uno más alto y con vidrio en Oriente y Occidente (los palcos), y un pasillo de 5 m arriba; la fachada de lamas de metal gris con un zócalo y puertas cada 32 m; y el techo, un anillo de membrana blanca a 35.5 m que entra 18 m desde la fachada y vuela 1 m por fuera, en paños con costillas (`estadio_roof`). En el hueco no hay pista atlética: un borde azul y la cancha (de `291070363`) con franjas de corte y sus líneas reglamentarias. La torre Miguel Dasso (`437218037`, en la muesca de la cabecera norte) va roja y en punta: fuste hasta 42 m y chapitel hasta lo alto de sus partes de OSM (60 m). La Antorcha (relación `6560468`, en la cabecera sur) se dibuja aparte (`draw_antorcha`): un tambor de concreto claro con un balcón de vidrio, una columna más angosta y una corona de seis pétalos de metal (sus partes de OSM, de 50 a 57 m). Los edificios cuyo centro cae dentro del anillo se dibujan desde el borde hacia arriba, y ahí no van árboles ni autos |
| Centro Histórico: Plaza de Armas (zona de Breña y Cercado de Lima) | relaciones `8531715` (Catedral), `8052132` (Palacio de Gobierno) y `6024025` (Municipalidad); ways `435559310` (Palacio Arzobispal) y `298367742` (Club de la Unión) | Las plantas son las de OSM, y dónde va lo de encima (torres, portada, cúpulas, mansardas) sale de las plantas de sus partes de OSM. Las alturas de la Catedral son a ojo, por la proporción en las fotos: sus partes de OSM dejan las torres en 26 m y GEM-15 da 22 m en la planta (los píxeles de 15 m mezclan las torres con la nave), pero en las fotos las torres doblan la nave. El Palacio sí sigue a GEM-15 (18 m), y las casonas a la altura de OSM. **Catedral:** nave ocre de 15 m con 24 cúpulas de distinto tamaño sobre las capillas; las dos torres, de las plantas de sus partes, con un cuerpo de piedra hasta 18.5 m, el campanario con sus vanos hasta 25.5 m y un chapitel octogonal de pizarra hasta 33.5 m; entre ellas, la portada de piedra de 21 m con la puerta del Perdón, columnas, la ventana del coro y un remate escalonado. **Palacio de Gobierno:** gris claro de 17.5 m con tres pisos de ventanas altas, el ático al medio de la fachada (21.5 m) con el asta y la bandera del Perú, dos mansardas de pizarra en las puntas de las alas y la reja negra del Patio de Honor con pilares de piedra y la puerta al medio. **Municipalidad y Club de la Unión** (18 m, amarillos): portales en la planta baja y dos balcones de cajón largos en la pared que da a la plaza; en las otras paredes que se ven, balcones más cortos. **Palacio Arzobispal** (12 m, crema): la portada de piedra al medio, que sube 4 m sobre la cornisa, y dos balcones de cajón grandes a los lados. Los techos son azoteas de un gris tierra, como las de barro y caña. La pileta y los jardines de la plaza salen de OSM: una pileta dibujada aquí sería un edificio en `scene.json` y taparía los chorros que anima el visor. Las partes de OSM que caen dentro de estos cinco se dejan de lado |
| AC Hotel Lima | `432964961` | 60 m de OSM (17 pisos; GEM-15 da 50.5): lobby de vidrio claro de 4.5 m con alero blanco, la losa de vidrio gris oscuro hasta 55 m y, en las caras noroeste y sureste, el mosaico de paneles blancos, grises y oscuros, uno por piso de 3.1 m; remate de piedra clara con ranuras hasta 58 m y cuarto de máquinas hasta 60 m. En `scene.json` va como un solo cuerpo de 60 m (con `escena`), así la tarjeta da los 17 pisos de OSM |
| Hilton Lima Miraflores | `181027854` | 34 m de OSM (GEM-15 da 45, con la azotea y lo de al lado): lobby oscuro de 4.5 m con alero de piedra, muro cortina azul con el canto de cada losa cada 3 m, pilastras y cornisa de piedra clara; en la azotea, una caja de 16 × 9 m forrada de verde con el letrero blanco, hasta 38 m |
| Faro de la Marina | `67701616` | OSM no trae el faro. El way es la plazuela redonda de adoquines que lo rodea en el parque Raimondi (`highway=footway`, cerrado, ~23 m), que sigue dibujándose como camino; la ficha entra como `sitio` con sus propias etiquetas (`man_made=lighthouse`, `height` 22) y la torre va en su centro: plinto de concreto, fuste azul marino que se angosta de 1.9 a 1.25 m de radio con dos bandas blancas, galería con baranda a 17.6 m, linterna de vidrio y cúpula azul hasta 22 m. En la plazuela no van árboles (el `fuera` es el anillo encogido al 85 %, así el camino del anillo y los que llegan a él siguen como sendas de peatones) |
| Torres del malecón | `515293334`, `515293333`, `515293335`, `435360978`, `435324589` (Design), `435714876`, `435714875`, `435714874` (Castel Mare), `647869580`, `435714868`, `435699024`, `459468686` | Las de primera fila frente al acantilado, sin otro edificio hacia el mar ni partes de OSM (la `459468686`, la más alta con 66.5 m de GEM-15, asoma detrás de la `435699024`). La altura no cambia: sale de `building_height()` como en cualquier edificio, así que las de GEM-15 siguen con `"src": "gem15"`. Cambia el dibujo: la cara que mira al mar (suroeste) lleva un balcón corrido por piso (losa blanca, baranda de vidrio y vidrio oscuro detrás) entre dos muros; las demás, muro claro con una franja de ventanas por piso; pretil blanco de 1.2 m y caja de máquinas de 2.6 m encima. En `scene.json` el cuerpo llega a la azotea y la caja va aparte en `"x"` (con `escena`): la tarjeta da la altura de siempre y los pisos de OSM, si los hay |

Cada uno está en su módulo de `lugares/` (`iglesia_virgen_milagrosa.py`, `marriott.py`, `rosa_nautica.py`, `huaca_pucllana.py`, `estadio_nacional.py`, `centro_historico.py`, `ac_hotel.py`, `hilton.py`, `faro_marina.py` y `torres_malecon.py`). Para agregar otro se escribe un módulo nuevo con su ficha (`base`, `top`, una función `parts` que devuelve los prismas y su función de dibujo): ver [arquitectura.md](arquitectura.md#agregar-un-lugar-dibujado-a-mano). Una relación de OSM lleva la clave `"r<id>"` (`motor.ficha()`).

Larcomar cae dentro del recuadro y en OSM son relaciones (tres volúmenes de vidrio): ya se le puede colgar una ficha con `"r<id>"`, falta dibujarlo.

Lo que tiene ficha en `lugares/` y no va a la altura de OSM sale en `scene.json` con `"src": "mano"` (desde el 1 de diciembre de 2026), y la tarjeta del visor dice «Dibujada a mano, a partir de fotos», sin margen: su altura no es de la tabla ni de GEM-15, aunque `"est"` siga en `true`. Hoy son la iglesia y la Rosa Náutica (OSM les da 6 y 10 m, que el dibujo no usa), la Huaca, la Catedral y el Palacio de Gobierno. El Marriott, el AC Hotel, el Hilton y las tres casonas de la plaza se dibujan a la altura que trae OSM y la tarjeta la da como de OSM, sin marca; las torres del malecón van a la de OSM o de GEM-15 y conservan `"src": "gem15"` las que la sacan de ahí. El Estadio Nacional no tiene ficha (su borde sale de GEM-15) y sigue con `"src": "gem15"`.

## Aspecto: color, material y base

`draw_building()` en `motor.py` usa lo que OSM diga del aspecto antes de sortear. Los dibujados a mano (los de `lugares/`) no cambian.

| Etiqueta | Qué hace | Edificios del mapa |
|---|---|---:|
| `building:colour` | Color de la fachada (nombre CSS o `#hex`). Se lleva al rango de la paleta: ni blanco puro ni casi negro. En fachadas oscuras las ventanas van claras | 37 |
| `roof:colour` | Color de la azotea, igual | 39 |
| `building:material` | `glass` da fachada de vidrio. Cualquier otro valor evita el vidrio que se sortea en 35 % de los de más de 30 m | 40 (6 de vidrio) |
| `min_height` | El edificio empieza en el aire a esa altura (marquesinas, pisos sobre un pasaje). Solo si también trae `height` y la base queda al menos 1 m bajo el techo; con altura estimada se ignora. La sombra y el prisma de `scene.json` (`"b"`) siguen esa base | 12 |

En total 44 edificios tienen alguna de las tres primeras (4 son relaciones: tres volúmenes de vidrio de Larcomar y uno con color). Sin etiqueta, el color sale por sorteo fijo a partir del id, como antes: al agregar esto cambió el 0.1 % de los píxeles de la vista 0 y ningún dato de `scene.json` salvo la base. `roof:shape` todavía no se usa (casi todo es plano). Un color que no se entiende se ignora y cae al sorteo.

## Partes de edificio

OSM describe algunos edificios por partes (`building:part`): podio y torre, volúmenes de distinta altura. No vienen en la descarga principal; están en `data/osm_parts.json`, que `render.py` lee si existe (junto al archivo de datos). Se bajó el 17 de noviembre de 2026 con el `BBOX` del mapa:

```bash
B='-12.1409,-77.0450,-12.1028,-77.0150'
Q="[out:json][timeout:120];(way[\"building:part\"]($B);relation[\"building\"]($B);relation[\"type\"=\"building\"]($B););out geom tags;"
curl -sS -A "tiny-lima-prototype" --data-urlencode "data=$Q" https://overpass-api.de/api/interpreter -o data/osm_parts.json
```

Trae 39 partes. Se volvió a bajar el 1 de diciembre de 2026, al ampliar el recuadro al noreste: hoy trae 55 partes y 58 relaciones (las cifras de esta sección son de antes). Cada una se cuelga del edificio que contiene su centro (`_load_parts()`):

- Altura: `height`, o `building:levels × 3 + 1`; la base es `min_height` o `building:min_level × 3`. Si `height` no supera a `min_height` se toma como grosor. Una parte sin altura usa la de su edificio (o la de sus hermanas, si la del edificio es estimada).
- Color y material: los de la parte; lo que no diga lo hereda de su edificio.
- Si las partes que llegan al suelo cubren el 80 % de la huella o más, el contorno no se dibuja: el edificio es solo sus partes. Si cubren menos, se dibuja el cuerpo de siempre y encima solo las partes que sobresalen.
- Las partes de los dibujados a mano (6 del Marriott, 3 de la Rosa Náutica, 1 de la iglesia) se ignoran, y 4 quedan dentro del cuerpo de su edificio (una de ellas es de un edificio-relación, que antes no estaba en el mapa).

Quedan 25 partes dibujadas en 8 edificios, entre ellos una torre de 50 m sobre su podio frente al parque Kennedy y los volúmenes de Larcomar. En `scene.json` van en `"x"`, igual que las de los dibujados a mano, y la tarjeta muestra la altura de la parte más alta.

`osm_parts.json` hay que volver a bajarlo cada vez que cambie `BBOX` o se bajen datos nuevos de OSM: la consulta lleva el recuadro escrito. Trae también las relaciones de edificio, pero sin geometría: esas se leen de otro archivo.

## Edificios mapeados como relación

OSM guardaba 23 edificios del recuadro como relación multipolígono (desde la ampliación al noreste del 1 de diciembre de 2026 son 58, 56 dibujados; las cifras de esta sección son de antes) (un contorno y sus patios) y no como un way: el Club Social Miraflores, el Expocentro, la Universidad Peruana Cayetano Heredia, tres volúmenes de Larcomar. Están en `data/osm_relations.json`, bajado el 17 de noviembre de 2026 con la geometría de cada miembro:

```bash
B='-12.1409,-77.0450,-12.1028,-77.0150'
Q="[out:json][timeout:120];(relation[\"building\"]($B);relation[\"type\"=\"building\"]($B););out geom;"
curl -sS -A "tiny-lima-prototype" --data-urlencode "data=$Q" https://overpass-api.de/api/interpreter -o data/osm_relations.json
```

`osm_rel.py` une los tramos de cada relación en anillos cerrados y entrega, por relación, un elemento con la forma de un way de edificio (`geometry` es el contorno, `inner` los patios). `render.py` y `gem15.py` lo leen si el archivo existe (junto al de datos). Desde ahí son edificios como los demás: `building_height()`, color y material de OSM, `min_height`, partes, sombra, orden de dibujo y `scene.json`.

- **Ids.** En OSM un way y una relación pueden tener el mismo número. `scene.json` marca estos edificios con `"rel": 1` (el visor enlaza a `/relation/<id>` en vez de `/way/<id>`) y `gem15_heights.json` los guarda como `"r<id>"`. `render.py` se detiene si una relación repite el id de un way o de una parte del mapa: hoy no pasa.
- **Patios.** 22 de las 23 tienen patio (25 en total) y se dibujan: por la boca del patio se ve el suelo y las paredes del fondo. La sombra deja con sol la parte del patio a la que le llega (exacto si el patio es convexo; en uno con forma de L puede quedar un poco de sol de más). Un patio de menos de 4 m² se ignora. Los edificios con patio no llevan caseta ni tanques en la azotea, porque el centro suele caer en el hueco.
- **Lo que no se respeta.** `scene.json` lleva solo el contorno: el visor arma su prisma con ese contorno, así que el borde de selección, el clic, las luces de noche y la oclusión de autos y peatones tratan al edificio como macizo. Si una relación tuviera varios contornos se dibujaría solo el mayor (hoy ninguna). La relación `type=building` (`8632754`) no es un edificio: agrupa un contorno que ya es un way con sus partes, y se salta.
- **Alturas.** 9 la toman de OSM (`height` o `building:levels`) y 14 de GEM-15.

No duplican nada: antes de agregarlas, ningún edificio dibujado cubría siquiera la mitad del recuadro de alguna. Como `osm_parts.json`, hay que volver a bajar este archivo cada vez que cambie `BBOX` o se bajen datos nuevos de OSM, y después correr `python gem15.py`.

## Huellas de Overture

OSM no tiene todas las construcciones de Miraflores: faltan sobre todo las chicas de los interiores de manzana. [Overture Maps](https://overturemaps.org) junta OSM con huellas detectadas en imágenes satelitales, y de ahí salen las que se agregan. `overture.py` baja con DuckDB el tema `buildings` de la release `2026-10-21.0` dentro del `BBOX` (18 641 huellas, ~1 min, sin cuenta) y guarda en `data/overture_buildings.json` solo las que no vienen de OSM y pasan estos filtros:

| Filtro | Descartadas |
|---|---|
| No vienen de OSM | 8863 de 18 641 quedan |
| Centroide fuera del `BBOX` | 82 |
| De Microsoft: no traen confianza (Overture conserva pocas, por inferencia porque descarta las que chocan con OSM o Google) | 723 |
| Google Open Buildings con confianza < 0.75 | 4300 |
| Menos de 30 m² (toldos, tanques, ruido) | 384 |
| Pisan un edificio o parte de OSM en 2 % o más de su área | 15 |
| 15 % o más sobre la calzada (cada calle con un ancho estimado por tipo) | 107 |
| La mitad o más dentro de parques, playas, canchas, estacionamientos, obras o el sitio de la Huaca Pucllana (sumados) | 78 |
| Pisan más de 20 % a otra huella de Overture más grande | 0 |

Quedan **3174 huellas** (42.7 ha; eran 889 antes de ampliar el mapa al sur y 917 antes de ampliarlo al noreste: la parte de Surquillo tiene pocos edificios en OSM). Se dibujan como edificios genéricos (`building=yes`, sin nombre) con altura de GEM-15: mediana 5 m, 34 de más de 20 m. Antes de adoptarlas se compararon recortes con y sin ellas: llenan manzanas que se veían vacías. Ahí se vio que una huella de 1133 m² tapaba tres canchas vecinas (por eso las áreas se suman) y que había 3 dentro del sitio de la Huaca, donde OSM ya mapea lo que hay.

- **Ids.** El id es el GERS de Overture (un UUID), así que no choca con los de OSM. `gem15_heights.json` lo guarda como `"o<id>"` y `scene.json` marca estas huellas con `"ov": "g"`. En el visor la tarjeta dice de dónde sale la planta y no lleva el enlace a OSM, porque ahí no existen. `render.py --preview` acepta también estos ids.
- **Lo que no son.** Overture no trae alturas propias en Miraflores (las que tiene son las de OSM), ni uso, ni dirección. Si alguien mapea en OSM una de estas construcciones, la próxima corrida de `overture.py` la descarta sola porque pisa un edificio de OSM.
- **Licencia.** El tema `buildings` de Overture está bajo **ODbL**; las huellas de Google Open Buildings, bajo CC BY 4.0 u ODbL. El visor acredita «Google Open Buildings vía Overture Maps Foundation» en la ayuda (`?`) y en `/about`, junto a OSM y GEM-15.

Hay que volver a correr `python overture.py` cada vez que cambie `BBOX` o se bajen datos nuevos de OSM (el filtro compara con lo que hay en `data/`), y después `python gem15.py`. Overture borra las releases viejas a los pocos meses: si `2026-10-21.0` ya no está, se pasa la última con `--release`.

## Carriles exclusivos de buses

Una calle de un solo sentido lleva carril exclusivo si tiene `busway:right=lane` (o `busway=lane`) o si el último carril de `bus:lanes` (o `psv:lanes`), que van de izquierda a derecha, es `yes` o `designated` (`bus_lane()` en `motor.py`). Hoy son 22 tramos: 14 de Larco, 4 de Benavides, 3 de Armendáriz y 1 del Malecón de la Reserva. Se suma a mano uno que OSM no marca (el `carril_bus` de la zona en `zonas.py`): los 86 m de Benavides hacia el este entre el último tramo marcado y Larco (way 406007422), así que son 23. En Benavides OSM solo marca los tramos que llegan a Larco (unos 274 m hacia el oeste y 250 m hacia el este, con el agregado); el resto de la avenida queda sin carril hasta que OSM lo traiga. `render.py` pinta un carril de 3.5 m pegado al borde derecho en asfalto rojizo (`BUS_LANE`), con una línea continua que lo separa, y corre la línea discontinua al medio de los carriles de autos. En `scene.json` esas calles llevan `bl`. Si OSM marca otra calle, sale sola; no se leen los carriles de doble sentido (`busway:left`, `bus:lanes:backward`) porque en Miraflores no hay.

## Etiquetas que se conservan en `scene.json`

`name`, `addr:street`, `addr:housenumber`, `building`, `building:levels`, `height`, `amenity`, `shop`, `tourism`, `office`, `cuisine`, `brand`, `website`, `opening_hours`, `stars`, `leisure`, `natural`, `man_made`, `sport`, `surface`. La lista está en `KEEP`, en `motor.py`.

## Formato de `scene.json`

`scene.json` solo se escribe cuando se genera la vista 0 (`HEADING == 0`). Los números están en metros, en coordenadas de mundo **sin rotar**, y los polígonos van «aplanados» como `[x0, y0, x1, y1, …]`.

```jsonc
{
  "S": 1.5, "SZ": 1.25,
  "sun": [sx, sy],
  "bbox": [x0, y0, x1, y1],
  "terrain": { "z": -55, "plateau": [x,y,...],     // altura de la Costa Verde y contorno de la meseta
               "holes": [[x,y,...], ...],          // la quebrada de la Bajada Balta abierta en la meseta (y sus islas)
               "decks": [[x,y,...], ...],          // los tableros de los puentes sobre ella, que siguen a z = 0
               "sea": { "tracks": [x, y, nx, ny, run, ...],  // la orilla cada ~8 m: normal mar adentro y cuánto avanzar por ella
                        "glint": [x, y, ...] } },          // puntos de mar abierto donde destella el sol
  "buildings": [
    { "id": 123, "p": [x,y,...], "h": 25.0, "est": true, "t": { "name": "...", ... },
      "src": "gem15",  // solo si la altura salio de GEM-15 (est sigue en true);
                       // "mano" en los lugares dibujados a mano de lugares/ que no van a la altura de OSM: la del dibujo, sacada de fotos
                       // (est queda como diga OSM, pero no cuenta: ni GEM-15 ni la tabla)
      "rel": 1,   // solo si el id es de una relacion de OSM y no de un way
      "ov": "g",  // solo si la planta es de Overture (Google Open Buildings) y no de OSM; el id es un texto
      "z": -55,   // solo si esta abajo, en la Costa Verde
      "b": 14,    // solo si empieza en el aire (min_height de OSM): altura de la base
      // solo los dibujados a mano (iglesia, Marriott, Rosa Náutica, Huaca), las estaciones del Metropolitano
      // (nave = el andén, x = el techo) y los que OSM describe por partes:
      "x": [{ "p": [...], "z0": 0, "z1": 30 }, ..., { "p": [...], "z0": 35, "z1": 42, "apex": 1 }],
      // w: 1 si la parte lleva ventanas de noche (la torre del Marriott)
      "nave": 14 }
  ],
  "parks":  [{ "id": 1, "name": "Parque Kennedy", "p": [...], "t": {...}, "z": -55 }],  // parques, playas y muelles; z solo abajo
  "aero":   { "nodos": [x,y,...], "aristas": [i,j,...], "pistas": [{ "ref": "16L/34R", "w": 45, "n": [i,...] }],
              "puestos": [{ "ref": "12", "n": i, "p": [x,y,...] }] },  // solo la zona del aeropuerto (ver El aeropuerto)
  "roads":  [{ "p": [...], "w": 7, "hw": "residential", "ow": 0, "n": "Calle ...",
              "z": [z0, z1, ...], "bl": 3.5 }],             // ow: 1 sentido, -1 inverso, 0 doble; z por punto si no es 0
                                                           // bl: ancho del carril exclusivo de buses, a la derecha
  "walks":  [{ "p": [...], "pk": true, "z": [...] }],      // pk: dentro de un parque
  "trees":  [[x, y, radio, alto, z], ...],
  "fountains": [{ "id": 654086952, "p": [...], "z": -55 }],  // amenity=fountain: el visor les pone chorros; z solo abajo
  "metro": [{ "name": "Ricardo Palma", "mods": [[id, x, y], ...] }]  // estaciones del Metropolitano, de norte a sur
}
```

`terrain.sea` es para la capa viva del visor: las olas y los surfistas. Lo arma `sea_live()` en `motor.py` a partir de la línea de costa:

- `tracks`: van de 5 en 5 números. Es la costa remuestreada cada 8 m, con la normal suavizada hacia el mar (`nx`, `ny`). `run` es cuántos metros se puede avanzar por esa normal sin topar tierra, un muelle, un espigón ni el borde del mapa, con un tope de 90. También se corta pasada la línea media con otra orilla (la distancia al mar crece menos que `0.75·d`): ahí manda la ola de esa otra orilla y los frentes no se cruzan. `run` es 0 en los costados de muelles y espigones (normal a más de 60° de la dirección media del mar), que no tienen frente propio.
- `glint`: 150 puntos al azar (semilla fija) entre 30 y 300 m de la orilla.

La zona actual (desde el 1 dic 2026, ampliada al noreste) tiene 12 942 edificios (56 son relaciones y 3174 huellas de Overture), 93 parques, playas y muelles, 1670 tramos de calle, 1953 senderos y 7740 árboles. La costa tiene 500 puntos. `scene.json` pesa ~3.2 MB. Antes de ampliar al noreste eran 6485 edificios, 54 parques, 857 tramos de calle, 1066 senderos, 3854 árboles y ~1.6 MB.

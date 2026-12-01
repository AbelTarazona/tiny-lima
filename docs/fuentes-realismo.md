# Fuentes para que los edificios se vean más reales

Investigación del 17 de noviembre de 2026. Compara de dónde se podría sacar información más fidedigna sobre los edificios de Miraflores (altura, pisos, techo, fachada, uso, huella) y recomienda por dónde empezar. No cambia código: es la base para decidir.

Cada dato lleva su estado:

- **Comprobado**: se bajó una muestra pública del recuadro del mapa y se midió.
- **Documentación**: solo se leyó la página oficial; no se midió en Miraflores.
- **Sin comprobar**: no se pudo abrir o exige cuenta, clave o aceptar términos.

El recuadro era el `bbox` de la zona `miraflores` en `zonas.py`: sur −12.1345, oeste −77.0450, norte −12.1080, este −77.0245 (654 ha). El 20 de noviembre de 2026 se amplió al sur hasta −12.1409 (812 ha) y el 1 de diciembre de 2026 al noreste (1376 ha); las cifras de abajo son del primer recuadro.

## Resumen

1. **La mejor fuente es OSM mismo, mejor aprovechado y completado a mano.** `render.py` ya recibe color de techo, color y material de fachada y forma de techo en unos 40 edificios; hasta el 17 de noviembre de 2026 no los usaba ni bajaba las partes de edificio (`building:part`), que es donde están las torres escalonadas. Ahora usa color, material y base, y dibuja las partes (ver [datos-osm.md](datos-osm.md#aspecto-color-material-y-base)). Completar a mano los 50 a 100 edificios más reconocibles da más realismo que cualquier dataset automático.
2. **Overture Maps sirve para rellenar huellas, no alturas.** Trae 2.791 huellas (22 ha) que OSM no tiene, sobre todo construcciones pequeñas en interiores de manzana. Sus alturas en Miraflores son las mismas etiquetas de OSM.
3. **Para altura, GEM-15 sigue siendo lo mejor que hay abierto.** La única fuente oficial con altura por edificio (una capa del Instituto Metropolitano de Planificación) empata con él, cubre solo la mitad sur y no tiene licencia. Open Buildings 2.5D de Google, el único candidato más fino, salió peor en la prueba (error medio 12,4 m frente a 7,6 m). Solo acierta más en torres de más de 50 m, y con 12 casos la evidencia es débil.
4. **Google 3D Tiles y Street View quedan descartados por sus términos**, no por calidad.
5. **No existe fuente abierta de color real de fachada o techo** para todo el distrito. Ese dato solo llega por trabajo manual.

## Qué le falta hoy al dibujo

Lo que decide el aspecto de un edificio está en `building_height()` y `draw_building()` de `motor.py`.

| Aspecto | Qué hace hoy | Qué le falta |
|---|---|---|
| Altura | `height` de OSM, si no `building:levels` × 3 + 1, si no GEM-15, si no una tabla | Solo 560 de 5.486 edificios (10 %) tienen altura o pisos en OSM. El resto es estimado, con error de unos 8 m (dos o tres pisos). Las torres de más de 50 m salen bajas |
| Silueta | Prisma recto sobre la huella, techo plano con parapeto | No hay retiros, podio con torre ni volúmenes de distinta altura. Desde el 17 nov 2026 se dibujan las partes de `building:part` (25 en 8 edificios) y la base elevada (`min_height`); el resto sigue siendo un prisma |
| Techo | Plano siempre; color al azar de `ROOFS` si mide menos de 12 m | Desde el 17 nov 2026 se usa `roof:colour`; se siguen ignorando `roof:shape` (34) y `roof:material` (41). En Miraflores casi todo es plano, así que la forma importa poco; el color sí |
| Fachada | Color al azar entre 10 de `FACADES`; vidrio al azar en 35 % de los de más de 30 m | Desde el 17 nov 2026 se usan `building:colour` y `building:material` donde existen (unos 40 edificios); el resto sigue por sorteo |
| Uso | Vitrinas en `commercial` y `retail`, y al azar en 45 % de los `building=yes` | 88,7 % de los edificios son `building=yes`. `shop` (127), `amenity` (198), `tourism` (67) y `office` (43) no influyen |
| Huella | La de OSM | Mediana de 4 vértices; faltan unas 2.800 construcciones pequeñas |
| Azotea | Fierros esperando el siguiente piso en algunas casas bajas. Desde el 18 nov 2026, además: en los de 9 m o más, caseta de escalera, tanques, aires acondicionados (más en lo comercial y lo alto) y a veces una antena; en las casas, tanque negro y, solo en viviendas, a veces un toldo o un tendedero. Todo al azar pero estable entre vistas | Aceptable: es textura, no dato |

A 1,5 px por metro (3 px con el aumento), una fachada de 20 m mide 60 px y un piso 7,5 px. Se notan la altura, la silueta, el color del techo, el color de la fachada y si es vidrio o concreto. No se nota el detalle fino de ventanas o balcones, así que no vale la pena buscar datos para eso.

### Etiquetas útiles en `data/osm_miraflores.json`

5.463 edificios (vías con `building`).

| Etiqueta | Edificios | % | ¿La usa `render.py`? |
|---|---:|---:|---|
| `height` | 381 | 7,0 | Sí |
| `building:levels` | 287 | 5,3 | Sí |
| `height` o `building:levels` | 551 | 10,1 | Sí |
| `roof:shape` | 34 | 0,6 | No |
| `roof:levels` | 31 | 0,6 | No |
| `roof:colour` | 41 | 0,8 | Sí (desde el 17 de noviembre de 2026) |
| `roof:material` | 41 | 0,8 | No |
| `building:material` | 39 | 0,7 | En parte: `glass` da fachada de vidrio; cualquier otro valor evita el vidrio al azar |
| `building:colour` | 38 | 0,7 | Sí (desde el 17 de noviembre de 2026) |
| `min_height` | 15 | 0,3 | Sí, cuando el edificio también trae `height` (12 de los que caen en el mapa) |
| `building` distinto de `yes` | 617 | 11,3 | En parte (comercio, techos) |
| `amenity` | 198 | 3,6 | Solo emblemáticos |
| `name` | 481 | 8,8 | Solo emblemáticos |
| `start_date` | 3 | 0,1 | No |
| `building:part` | 0 (39 en `data/osm_parts.json`) | 0 | Sí, desde el archivo aparte (25 dibujadas) |

En `tiles/scene.json` hay 6.343 edificios dibujados: 560 con altura de OSM, **5.767 con GEM-15** (90,9 %) y 16 por tabla. De ellos, 889 son huellas de Overture, todas con GEM-15; sin ellas eran 5.454 y 4.878. Antes de dibujar los 23 edificios-relación eran 5.431, 551 y 4.864: de los 23, 9 traen altura o pisos en OSM y 14 usan GEM-15. La tabla de arriba cuenta solo los ways de la descarga principal.

## Comparación de fuentes

Atributos: A altura, P pisos, T techo, F fachada, U uso, H huella.

| Fuente | Aporta | Cobertura en el recuadro | Precisión | Licencia: ¿se puede publicar el derivado? | Costo | Formato y unión con OSM | Esfuerzo | Estado |
|---|---|---|---|---|---|---|---|---|
| **OSM: etiquetas que ya vienen** | T, F | ~40 edificios | La del mapeador | ODbL, ya en uso | 0 | JSON de Overpass; directa | Bajo | Comprobado |
| **OSM: `building:part` y relaciones** | A, P, silueta | 36 partes en 14 edificios | La del mapeador | ODbL | 0 | Directa (cambiar la consulta Overpass) | Medio | Comprobado vía Overture |
| **OSM completado a mano** | A, P, T, F, U | Lo que se etiquete | Alta si se hace en sitio o con fotos | ODbL. Fuentes permitidas: visita, Mapillary, fotos propias. Google no | Tiempo | Directa | Medio, repartible | — |
| **Overture Maps** (2026-10-21.0) | H; A, P, T, F solo copiados de OSM | 8.305 edificios; 2.791 huellas que OSM no tiene | Confianza de las huellas ML 0,65 a 0,94 (mediana 0,73) | ODbL. Sí, con atribución; una base derivada publicada hereda ODbL | 0, sin cuenta | GeoParquet en S3. `record_id` = `w<id>@<versión>` para lo de OSM; por solape para el resto | Medio | Comprobado |
| **Google Open Buildings v3** | H | 2.699 huellas vía Overture | Confianza ≥ 0,65 | CC BY 4.0 u ODbL, a elección. Sí | 0, sin cuenta | CSV con WKT por celda S2; por solape | Medio | Comprobado vía Overture |
| **Microsoft Building Footprints** | H (altura vacía aquí) | 1.101 huellas; **0 con altura** | Sudamérica: precisión 95,4 %, recall 78 % | CDLA-Permissive 2.0 directo; ODbL vía Overture. Sí | 0, sin cuenta | GeoJSON por líneas, por quadkey; por solape | Medio | Comprobado |
| **Open Buildings 2.5D Temporal** | A | 5.453 de 5.463 edificios | Declarada: 1,5 m (fuera del Sur Global). **Medida aquí: 12,4 m** | CC BY 4.0 u ODbL. Sí | 0, sin cuenta | GeoTIFF en la nube (COG), lectura por ventana; estadística dentro de la huella, igual que `gem15.py` | Bajo | Comprobado |
| **GEM-15** (en uso) | A | 5.449 de 5.463 | **Medida aquí: 7,6 m**; torres > 50 m, 21,7 m | CC BY 4.0. Sí | 0 | COG; ya hecha | — | Comprobado |
| GHS-BUILT-H / BUILT-C / OBAT | A por celda de 100 m | Global | 100 m: no sirve por edificio | CC BY 4.0. Sí | 0 | — | — | Documentación |
| WSF 3D | A por celda de 90 m | Global | No sirve por edificio | CC BY 4.0. Sí | 0 | — | — | Documentación |
| 3D-GloBFP v4 | A por huella | Global; Lima sin confirmar | RMSE 1,9 a 14,6 m según región | CC BY 4.0. Sí | 0 | Shapefile por celda; por solape | Medio | Documentación |
| GlobalBuildingAtlas | A a 3 m, LoD1 | Sin confirmar | RMSE 8,9 m en Sudamérica (su peor continente) | **CC BY-NC**: no apto si el sitio pudiera ser comercial | 0 | GeoJSON por tesela de 5°; por solape | Medio | Documentación |
| Copernicus GLO-30, AW3D30, FABDEM | Terreno a 30 m | Global | Más gruesos que GEM-15 | Variada; FABDEM es NC | 0 | — | — | Documentación |
| LiDAR o DSM de 1 a 5 m de Lima | A, silueta | **No se encontró ninguno abierto** (OpenTopography: 0; portales de IGN y GEO Perú cerrados) | — | — | — | — | — | — |
| **Google Photorealistic 3D Tiles** | A, T, F, silueta | Malla en Miraflores sin confirmar | Alta | **No**: los términos prohíben extraer geodatos, analizar imágenes y crear objetos 3D derivados | 1.000 gratis al mes, luego 6 USD por 1.000; exige clave y facturación | — | — | Documentación |
| **Google Street View** | F, P, U | Completa en la práctica | Alta | **No**: sin extracción, caché ni uso con mapas que no sean de Google. Tampoco vale para etiquetar OSM | 10.000 gratis, luego 7 USD por 1.000 | — | — | Documentación |
| **Mapillary** | F, P, U (a ojo) | Sin comprobar: la API pide token | Fotos a pie de calle | Imágenes CC BY-SA. Sus términos permiten derivar datos para OSM | 0, con cuenta | A través de OSM | Medio | Documentación |
| KartaView | F | Casi nada: una foto de 2017 en tres puntos probados | — | CC BY-SA | 0 | — | — | Comprobado |
| Panoramax | F | 0 fotos | — | — | 0 | — | — | Comprobado |
| Wikimedia Commons | F, T (referencia visual) | 100 a 172 fotos geolocalizadas por cada radio de 600 m; categoría con 180 archivos y 73 subcategorías | — | Libres por archivo. Sirven de referencia para dibujar a mano | 0 | Manual | Bajo por edificio | Comprobado |
| Wikidata | A | 107 elementos; solo 2 con altura | — | CC0 | 0 | Por `wikidata` (3 edificios) | — | Comprobado |
| Wikipedia: edificios más altos de Lima | A, P de torres | 2 en Miraflores (JW Marriott y Torre Parque Mar, 92 m y 25 pisos) | Publicada | Dato suelto; se puede llevar a OSM | 0 | Manual | Bajo | Documentación |
| Esri, Bing, Mapbox (imagen satelital) | T, H | Completa | Submétrica | Solo para trazar en OSM, no para derivar directamente | 0 | A través de OSM | Medio | Documentación |
| OpenAerialMap | T | 0 imágenes en el recuadro | — | CC BY | 0 | — | — | Comprobado |
| Sentinel-2 | T (color) | Completa | 10 m: un edificio típico ocupa 1 a 4 píxeles | Libre | 0 | Ráster | Bajo | Documentación |
| Otras imágenes: NICFI (Planet), PerúSAT-1, ortofotos oficiales | T | NICFI terminó en enero de 2025; PerúSAT-1 solo se entrega a entidades públicas; no se halló ortofoto descargable del IGN ni municipal | — | — | — | — | — | Documentación |
| **IMP `Miraflores3D`** (Lima) | A por bloque | Mitad sur: 1.352 de 5.461 edificios | **Medida aquí: 10,2 m** | **Sin licencia declarada**: no publicable sin permiso | 0, sin cuenta | GeoJSON por API de ArcGIS; por solape | Medio | Comprobado |
| Catastros de ICL y COFOPRI (pisos, uso, material por lote) | P, U, F | **0 registros**: no cubren Miraflores | — | Sin licencia | 0 | — | — | Comprobado |
| Datos abiertos de la Municipalidad de Miraflores | P, U (estadística) | Sin dirección ni lote: no se unen a edificios | — | ODC-BY | 0 | XLSX | — | Comprobado |

## Lo que se midió

### Alturas: GEM-15 contra Open Buildings 2.5D

Se usaron como verdad los 541 edificios que tienen `height` o `building:levels` en OSM y dato en ambas fuentes. Para 2.5D se leyó la tesela de 2023 (`open-buildings-temporal-data/v1/geotiffs/9105c_2023_06_30/tile_6hPXQKPdXqM.tif`, cuadrícula de 0,5 m, EPSG:32718) y se probó la media, la mediana, el percentil 90 y el máximo dentro de cada huella.

| Fuente | Error medio (m) | Mediana del error | Sesgo | RMSE |
|---|---:|---:|---:|---:|
| GEM-15 | **7,6** | 5,0 | +0,3 | 11,3 |
| 2.5D, media en la huella | 12,4 | — | +7,3 | 17,7 |
| 2.5D, percentil 90 | 19,1 | — | +17,4 | — |
| 2.5D, máximo | 22,6 | — | — | — |

Por tramo de altura real:

| Tramo | n | GEM-15 | 2.5D (mejor estadístico) |
|---|---:|---:|---:|
| Menos de 15 m | 230 | **4,8** | 9,1 (media) |
| 15 a 50 m | 299 | **9,1** | 14,7 (media) |
| Más de 50 m | 12 | 21,7 (sesgo −21,1) | **15,2** (p90, sesgo +6,4) |

Combinar las dos con un ajuste lineal (validación cruzada de 5 partes) da 7,0 m frente a 7,1 m de GEM-15 solo: no hay ganancia.

Conclusión: 2.5D sobreestima los edificios bajos y medios de Miraflores y no reemplaza a GEM-15. Podría servir como segunda opinión para torres altas sin dato en OSM, pero con 12 casos no alcanza para afirmarlo. La «verdad» también tiene ruido: `building:levels` × 3 + 1 es una aproximación.

### Overture: de dónde viene cada cosa

Release 2026-10-21.0, leído sin cuenta desde `s3://overturemaps-us-west-2/release/2026-10-21.0/theme=buildings/` con DuckDB.

| Origen | Edificios | Con altura | Con pisos | Con forma de techo | Con color de fachada |
|---|---:|---:|---:|---:|---:|
| OpenStreetMap | 5.484 | 383 | 286 | 35 | 31 |
| Google Open Buildings | 2.699 | 0 | 0 | 0 | 0 |
| Microsoft ML Buildings | 122 | 0 | 0 | 0 | 0 |

- **Las alturas son circulares.** De los 375 edificios de Overture con altura que coinciden con el archivo local, ninguno carece de etiqueta de altura o pisos en OSM. Overture no añade ni una altura nueva.
- **Partes de edificio:** 36, todas de OSM, en 14 edificios. 17 con altura, 25 con pisos y 3 con forma de techo. Hay torres con partes de 75 a 77 m y 24 a 25 pisos, y partes con `min_height` de 52 a 56 m. Era el dato de silueta que no se descargaba; desde el 17 nov 2026 está en `data/osm_parts.json`.
- **Huellas que OSM no tiene:** 2.791 con el centro dentro del recuadro (Google 2.670, 20,5 ha, mediana 49 m²; Microsoft 121, 1,6 ha, mediana 72 m²). Solo una se solapa más de 20 % con un edificio de OSM. La mayor mide 1.507 m². Están repartidas por toda la meseta. Son 22,1 ha frente a las 117,6 ha de OSM: cerca del 16 % del área construida total (OSM más estas huellas).
- Bajado directo de Microsoft (quadkey `210030012`, release 2026-08-13) hay 1.101 huellas en el recuadro, todas con `height = -1`. Que Overture conserve solo 122 se explica, por inferencia, porque descarta las que chocan con OSM o con Google.

### Fotos a pie de calle e imágenes

- Panoramax: 0 fotos. KartaView: vacío en dos de tres puntos y una foto de 2017 en el tercero.
- Mapillary no se pudo medir: su API pide un token, que exige cuenta.
- OpenAerialMap: 0 imágenes en el recuadro (18 en Lima metropolitana).
- Wikimedia Commons sí tiene material abundante y con licencia libre para usar como referencia al dibujar emblemáticos a mano.

## Fuentes peruanas

Ninguna fuente pública peruana da pisos, uso o material por lote en Miraflores. Los catastros ricos existen, pero no cubren el distrito.

| Fuente | Nivel | Campos | En el recuadro | Licencia | Estado |
|---|---|---|---|---|---|
| **IMP, capa `Miraflores3D`** (ArcGIS, nov. 2020) | Bloque edificado | `ELEVATION` (3 a 90) | 5.880 polígonos, solo en la mitad sur (lat −12,1355 a −12,1226). Da dato a 1.352 de 5.461 edificios de OSM | **Ninguna declarada**; sin metadatos | Comprobado y medido |
| IMP, edificabilidad por manzana (2021) | Manzana | Suma de pisos, m² construidos, suma de alturas | 538 manzanas | Ninguna | Comprobado |
| IMP, zonificación vigente (2026) | Zona | Clase de zona y ordenanza; sin altura normativa | 802 polígonos | Ninguna | Comprobado |
| ICL, lotes de Lima Metropolitana (2020) | Lote | Solo geometría y códigos catastrales | 5.700 lotes | Ninguna | Comprobado |
| ICL, catastro `SITv4_CATASTRO` | Lote y piso | Uso, material, antigüedad, altura | **0**: solo Cercado de Lima | Ninguna | Comprobado |
| COFOPRI, Geo Llaqta | Lote | Niveles, área construida, año | **0**: solo zonas formalizadas | Ninguna | Comprobado |
| INEI, censo 2017 (copia en COFOPRI) | Manzana | Población y viviendas | 524 manzanas | «INEI» | Comprobado |
| Miraflores, «Visita a edificios multifamiliares» (datosabiertos.gob.pe) | Edificio, sin dirección | Antigüedad, niveles, estado | Decenas de filas por trimestre; solo el sector | ODC-BY | Comprobado; no se puede unir a edificios |
| Miraflores, «Predios Valúos» | Predio anonimizado | Uso, áreas, autovalúo | Todo el distrito, sin dirección ni lote | ODC-BY | Comprobado; no se puede unir |
| Ortofotos del ICL y CONIDA | Imagen | — | Quedan al norte; una de 2021 roza la franja norte | Ninguna | Comprobado |
| OpenTopography (LiDAR) | Nube de puntos | — | 0 | — | Comprobado |
| Web de la Municipalidad de Miraflores | — | — | No respondió (bloqueo anti-bots) | — | Sin comprobar |
| INEI, GEO Perú, Vivienda, SUNARP, IGN/GeoIDEP | — | — | Servicios cerrados (401, 403, 404 o 500) | — | Sin comprobar |

### La capa `Miraflores3D`, medida

Es el único dato oficial con altura por edificio. Se bajaron los 5.880 polígonos (GeoJSON por la API de ArcGIS, sin cuenta) y se cruzaron por solape con las huellas de OSM. Hay 177 edificios con altura en OSM dentro de su zona.

| Fuente (n = 177) | Error medio (m) | Mediana | Sesgo |
|---|---:|---:|---:|
| GEM-15 | **9,5** | 6,0 | +1,1 |
| IMP, media ponderada por área | 10,2 | 5,9 | +2,0 |
| IMP, máximo | 13,9 | 10,0 | +9,2 |
| Open Buildings 2.5D, media | 15,3 | 12,1 | +9,2 |

- `ELEVATION` está en metros: leído como pisos, el error pasa de 75 m.
- Empata con GEM-15 y solo lo mejora algo en edificios bajos (6,0 frente a 7,4 m, n = 52). En las cinco torres de más de 50 m se queda tan corta como GEM-15.
- Sus polígonos son más finos que los de OSM (mediana 55 m²): parte un edificio en bloques de distinta altura. Eso daría silueta, que es lo que GEM-15 no da.
- En contra: cubre un cuarto de los edificios, es de 2020, no tiene licencia ni metadatos y es una capa de trabajo de un usuario del IMP que puede desaparecer. **No se puede publicar un derivado sin pedir permiso al IMP.**

Conclusión: no cambia la recomendación. Vale la pena solo si el IMP confirma por escrito que se puede reutilizar; en ese caso sería una buena fuente de silueta para la mitad sur.

## Recomendación

### 1. Exprimir y completar OSM

Es lo que más cambia el aspecto, con licencia limpia y sin dependencias nuevas.

**a. Usar lo que ya llega.** *Hecho el 17 de noviembre de 2026, salvo `roof:shape` (ver [datos-osm.md](datos-osm.md#aspecto-color-material-y-base)).* Leer `building:colour`, `roof:colour`, `building:material`, `roof:shape` y `min_height` en `draw_building()` antes de caer en el azar. Afecta a unos 40 edificios, pero son justo los que alguien se tomó el trabajo de describir: los más conocidos.

**b. Bajar `building:part` y las relaciones de edificio.** *Las partes, hechas el 17 de noviembre de 2026: 39 bajadas, 25 dibujadas en 8 edificios (ver [datos-osm.md](datos-osm.md#partes-de-edificio)). Las relaciones, también el 17 de noviembre: 23 edificios, 22 con patio, que antes no aparecían en el mapa (ver [datos-osm.md](datos-osm.md#edificios-mapeados-como-relación)).* Ampliar la consulta Overpass y dibujar cada parte con su altura y su `min_height`. Son 36 partes en 14 edificios, entre ellos las torres más altas. Mejora visible: podio con torre y volúmenes escalonados en vez de un prisma único.

**c. Completar a mano los edificios que se reconocen.** Una lista de 50 a 100: torres del malecón, av. Larco, óvalo, Larcomar, hoteles, clínicas. Para cada uno, `building:levels`, `building:colour`, `roof:colour`, `building:material` y, si hace falta, partes. Fuentes permitidas por OSM: visita en sitio, fotos propias y Mapillary. Google no. Wikimedia Commons y la lista de Wikipedia sirven de apoyo. Mejora visible: las torres dejan de salir bajas y los edificios conocidos tienen su color y su vidrio de verdad. El aporte queda en OSM para cualquiera.

Tamaño del trabajo: de los 4.912 edificios sin altura ni pisos en OSM, GEM-15 da 30 m o más en 62, 40 m o más en 20 y 50 m o más en solo 4. Como GEM-15 se queda corto en las torres (sesgo de −21 m en las 12 de más de 50 m que sí tienen etiqueta), es de esperar que entre esos 62 haya varias torres dibujadas más bajas de lo que son. Open Buildings 2.5D marca 125 con percentil 90 de 50 m o más, pero tiende a exagerar (+17 m). Uniendo ambos criterios sale una lista de 155 candidatos, 19 con nombre, ordenada de mayor a menor.

Si no se quiere esperar a OSM, lo mismo cabe en un archivo local de correcciones indexado por id, al estilo de `data/gem15_heights.json`.

### 2. Rellenar huellas con Overture

*Hecho el 17 de noviembre de 2026: 889 huellas de Google Open Buildings, con los filtros de abajo y algunos más; `overture.py` las guarda en `data/overture_buildings.json` (ver [datos-osm.md](datos-osm.md#huellas-de-overture)). Las de Microsoft quedaron fuera porque no traen confianza.*

Añadir como pseudoedificios las huellas de Google Open Buildings y Microsoft que OSM no tiene, con altura de GEM-15. Un script al estilo de `gem15.py`: lee el `BBOX`, consulta el parquet de Overture, descarta lo que se solape con OSM y guarda `data/overture_extra.json` con fuente, licencia y fecha.

- Mejora visible: los interiores de manzana dejan de verse vacíos. Es densidad, no fidelidad de cada edificio.
- Riesgo: la confianza mediana es 0,73 y muchas huellas son pequeñas. Conviene filtrar (por ejemplo, confianza ≥ 0,75 y área ≥ 30 m²) y revisar a ojo contra el dibujo antes de adoptarlo.
- Atribución: añadir «Overture Maps Foundation» y «Google Open Buildings» a los créditos.
- Aplica la regla de GEM-15 de `CLAUDE.md`: son edificios nuevos, así que hay que volver a correr `gem15.py` y revisar la cobertura. `gem15.py` indexa por id de OSM; estas huellas necesitan otro identificador (el id GERS de Overture).

### 3. Mantener GEM-15 para la altura

No cambiar de fuente. Como mejora menor y opcional, usar Open Buildings 2.5D solo para marcar torres candidatas: edificios sin altura en OSM donde 2.5D da más de 50 m y GEM-15 mucho menos. Esa lista es la entrada natural del trabajo manual del punto 1c, no un dato para dibujar directamente.

### Lo que no se recomienda

- **Google 3D Tiles y Street View**: los términos prohíben exactamente este uso. Coincide con lo ya anotado en `docs/decisiones.md`.
- **GlobalBuildingAtlas**: licencia no comercial y su peor precisión está en Sudamérica.
- **GHSL, WSF 3D, GLO-30**: resolución de 30 a 100 m, más gruesa que GEM-15.
- **Sentinel-2 para color de techo**: a 10 m un edificio típico ocupa uno a cuatro píxeles mezclados con los vecinos.

## Lo que no se pudo comprobar

- **Mapillary**: cobertura real en Miraflores. Hace falta un token, que exige crear cuenta.
- **Google Photorealistic 3D Tiles**: si la malla cubre Miraflores. Hace falta clave y facturación; de todos modos está descartado por términos.
- **Overpass en vivo**: el conteo actual de `building:part` y relaciones falló en cuatro servidores (respuestas vacías o tiempo agotado) al escribir este informe; el 17 de noviembre de 2026 respondió al primer intento y de ahí sale `data/osm_parts.json`. Las cifras de partes vienen de Overture, con corte de OSM del 12 de septiembre de 2026.
- **3D-GloBFP y GlobalBuildingAtlas**: no se bajó muestra de Lima.
- **Precisión de GEM-15 según su artículo** (Batchu et al., 2026): no se pudo abrir. El catálogo solo da sesgos regionales de −4,8 a +1,9 m.
- **Municipalidad de Miraflores**: su web bloqueó las consultas automáticas, así que no se vio si tiene geoportal o plano de alturas. Los geoservicios de INEI, GEO Perú, Vivienda, SUNARP e IGN respondieron con error o piden credenciales.
- **Permiso del IMP** para reutilizar `Miraflores3D`: habría que pedirlo.
- **Altura real**: toda la evaluación usa etiquetas de OSM como verdad. No hay LiDAR ni medición independiente.

## Enlaces

**OSM y Overture**
- https://docs.overturemaps.org/schema/reference/buildings/building/
- https://docs.overturemaps.org/attribution/
- https://docs.overturemaps.org/getting-data/
- https://stac.overturemaps.org/catalog.json
- https://wiki.openstreetmap.org/wiki/Legal_FAQ

**Huellas y alturas**
- https://github.com/microsoft/GlobalMLBuildingFootprints
- https://sites.research.google/gr/open-buildings/
- https://sites.research.google/gr/open-buildings/temporal/
- https://arxiv.org/abs/2310.11622
- https://developers.google.com/earth-engine/datasets/catalog/projects_climate-and-sustainability_assets_gem-15_v1
- https://registry.opendata.aws/ghs-built-h/
- https://github.com/zhu-xlab/GlobalBuildingAtlas
- https://zenodo.org/records/15487006
- https://geoservice.dlr.de/web/datasets/wsf_3d
- https://registry.opendata.aws/copernicus-dem/

**Fuentes peruanas**
- https://services5.arcgis.com/bHvzrGGxW8wP6Utm/arcgis/rest/services/Miraflores3D/FeatureServer/0
- https://services5.arcgis.com/bHvzrGGxW8wP6Utm/arcgis/rest/services
- https://sit.icl.gob.pe/sit
- https://sit.icl.gob.pe/arcgis/rest/services
- https://catastro.cofopri.gob.pe/geollaqta/
- https://www.datosabiertos.gob.pe/search/type/dataset?query=miraflores
- https://sigrid.cenepred.gob.pe/sigridv3/mapa

**Imágenes y fotos**
- https://cloud.google.com/maps-platform/terms
- https://developers.google.com/maps/documentation/tile/policies
- https://www.mapillary.com/terms
- https://wiki.openstreetmap.org/wiki/Mapillary
- https://wiki.openstreetmap.org/wiki/Google
- https://commons.wikimedia.org/wiki/Category:Buildings_in_Miraflores_District
- https://es.wikipedia.org/wiki/Anexo:Edificios_más_altos_de_Lima
- https://api.openaerialmap.org/meta

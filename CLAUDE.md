# Tiny Lima

Mapa isométrico en pixel art de Lima, distrito por distrito (empezando por Miraflores), dibujado por código desde OpenStreetMap (`render.py`) y mostrado en `index.html`. Ver README.md y docs/.

## Al agregar o cambiar algo del mapa, revisar también GEM-15

Las alturas de los edificios que OSM no trae salen de `data/gem15_heights.json`, indexado por id de OSM y generado por `gem15.py`. Si el mapa cambia y no se rehace, los edificios nuevos pasan sin aviso a la estimación por tabla (error de ~13.5 m en vez de ~8 m).

Cada vez que se amplíe o mueva el recuadro (el `bbox` de la zona en `zonas.py`), se bajen datos nuevos de OSM, se agreguen edificios o pseudo-edificios, o cambie `building_height()`:

1. Si cambió el `bbox` o los datos de OSM, correr primero `python overture.py` (las huellas que OSM no tiene se filtran contra lo que hay en `data/`). Después `python gem15.py` (necesita `pip install rasterio`) antes de `python render.py --all`.
2. Comprobar la cobertura en `tiles/scene.json`: cuántos edificios tienen `"src": "gem15"` frente al total, y revisar los que quedaron sin ella.
3. Mencionar esa cifra en el resumen del trabajo y actualizar los números de [docs/datos-osm.md](docs/datos-osm.md#gem-15) si cambian.

Si el mapa cruza el borde de una celda de 1 grado de GEM-15, `gem15.py` lee el pedazo de cada celda y los junta (ver [docs/datos-osm.md](docs/datos-osm.md#gem-15)). La primera línea que imprime dice qué celdas usó.

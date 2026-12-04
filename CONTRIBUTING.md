# Cómo sumar un distrito a Tiny Lima

Tiny Lima quiere dibujar Lima distrito por distrito, y cada distrito es trabajo de una persona con una buena tarde y ganas de ver su barrio en pixel art. Esta guía explica cómo hacerlo, desde bajar los datos hasta abrir el pull request.

No hace falta saber de gráficos. Todo se dibuja por código desde [OpenStreetMap](https://www.openstreetmap.org): sumar un distrito es sobre todo bajar sus datos, correr tres scripts y revisar que se vea bien.

## Cómo llega un distrito al sitio

```
tu fork                                   este repo                  tinylima.com
──────────────────────────────────        ─────────────────          ─────────────────
datos de OSM → render en tu máquina  ──►  pull request       ──►     el mantenedor genera
y revisas que se vea bien                 (código y datos,           y publica las imágenes
                                          sin imágenes)              (python publish.py)
```

- **Tú** bajas los datos, generas el mapa en tu máquina y lo revisas.
- **El pull request** lleva solo código y datos: la entrada en `zonas.py`, la carpeta `data/<zona>/` y, si hace falta, un módulo en `lugares/`. Si moviste el `bbox`, también `visor/distritos.json` (la lista del minimapa: la reescribe `render.py`). **No** lleva imágenes: `tiles/` y `out/` están en `.gitignore`.
- **El mantenedor** revisa, hace merge, vuelve a generar el mapa y lo sube al bucket de imágenes (con `scripts/publish.py`). No necesitas acceso a Cloudflare ni ninguna clave.

## Antes de empezar

**Elige un distrito y avisa.** [`zonas.py`](zonas.py) ya tiene una entrada por cada distrito de Lima Metropolitana, con su recuadro (`bbox`) alrededor de su lugar más representativo (`lugar`). Los que ya tienen datos son Miraflores (en `data/`) y los que tienen su carpeta `data/<zona>/` (hoy: Breña y Cercado de Lima, Ancón y Ate). Abre un issue con el nombre del distrito antes de empezar, así dos personas no hacen el mismo.

**Empieza por uno sin mar.** Los distritos con costa (Barranco, Chorrillos, Magdalena del Mar, Lurín, los balnearios del sur…; en `zonas.py` llevan el comentario «tiene mar») necesitan elegir a mano los ways del acantilado y de la orilla, y el motor todavía asume cosas de Miraflores (el mar al suroeste, el acantilado a 55 m). Si quieres uno de esos, cuéntalo en el issue y lo vemos juntos (ver [Distritos con mar](#distritos-con-mar)).

**Lo que necesitas:**

- Python 3.11 o más reciente.
- Las bibliotecas: `pip install pillow numpy scipy rasterio duckdb shapely`. Si `gem15.py` falla con `affine` 3, `pip install "affine<3"`.
- `curl` (viene con Windows 10+, macOS y Linux) y una terminal tipo bash. En Windows sirve Git Bash.
- **Unos 10 GB de RAM libres** y paciencia: el mapa de Miraflores tarda ~11 min en generarse y una zona grande, hasta media hora. Con menos memoria, agrega `--par 4` (o menos) a `render.py --all`: son las vistas que se generan a la vez, y tardará más. Con muchos núcleos y RAM de sobra, súbelo para que termine antes (ver [docs/operacion.md](docs/operacion.md)).
- En Windows, `export PYTHONIOENCODING=utf-8` antes de correr los scripts, para que no fallen al imprimir tildes.

## Paso a paso

En los ejemplos el distrito es `lince`. Cambia el nombre por el de tu zona, tal como aparece en `ZONAS`.

### 1. Revisa la entrada de tu zona en `zonas.py`

```python
"lince": {
    "nombre": "Lince",
    "lugar": "Parque Mariscal Castilla",
    "bbox": (-12.0949, -77.0473, -12.0803, -77.0311),   # sur, oeste, norte, este
    "src": "data/lince/osm.json",
    "out": "tiles/z/lince",
    "costa": False,
    "inicio": (-12.08859, -77.04138),                    # donde abre el visor: (lat, lon)
},
```

- **`bbox`**: el recuadro que se dibuja. Puedes moverlo o agrandarlo para que entre lo que vale la pena, pero **no puede pisar el de otra zona**: `zonas.py` lo comprueba al importarse y se detiene si dos se cruzan. Cuanto más grande, más tarda en generarse y más pesa (unos 2 km × 2 km es lo normal).
- **`inicio`**: el punto donde abre el visor cuando alguien elige tu zona. Conviene que sea el lugar más conocido.
- Edita **solo la entrada de tu zona**. No cambies `ORIGEN_BBOX`: movería todo el mapa.

Para ver que el recuadro sigue sin chocar:

```bash
python -c "import zonas"
```

### 2. Baja los datos de OpenStreetMap

Son tres consultas a [Overpass](https://overpass-api.de) con el `bbox` de tu zona. Overpass usa el mismo orden que `zonas.py` (sur, oeste, norte, este):

```bash
mkdir -p data/lince
B='-12.0949,-77.0473,-12.0803,-77.0311'
OVERPASS=https://overpass-api.de/api/interpreter
```

Lo principal (edificios, calles, parques, árboles…):

```bash
Q="[out:json][timeout:180];(way[\"building\"]($B);way[\"highway\"]($B);way[\"leisure\"]($B);way[\"landuse\"]($B);way[\"amenity\"]($B);way[\"natural\"]($B);way[\"man_made\"]($B);way[\"historic\"]($B);node[\"natural\"=\"tree\"]($B););out geom tags;"
curl -sS -A "tiny-lima" --data-urlencode "data=$Q" $OVERPASS -o data/lince/osm.json
```

Las partes de edificio (podios, torres):

```bash
Q="[out:json][timeout:120];(way[\"building:part\"]($B);relation[\"building\"]($B);relation[\"type\"=\"building\"]($B););out geom tags;"
curl -sS -A "tiny-lima" --data-urlencode "data=$Q" $OVERPASS -o data/lince/osm_parts.json
```

Los edificios mapeados como relación (un contorno con patios):

```bash
Q="[out:json][timeout:120];(relation[\"building\"]($B);relation[\"type\"=\"building\"]($B););out geom;"
curl -sS -A "tiny-lima" --data-urlencode "data=$Q" $OVERPASS -o data/lince/osm_relations.json
```

Si Overpass responde 429 o 504 está saturado: espera un minuto y vuelve a intentar, o usa `https://overpass.kumi.systems/api/interpreter`. Revisa que los archivos empiecen con `{` y no con un mensaje de error.

Más detalles sobre qué etiquetas se usan y por qué, en [docs/datos-osm.md](docs/datos-osm.md).

### 3. Completa las construcciones y las alturas

En este orden, porque cada script usa lo que dejó el anterior:

```bash
python scripts/overture.py data/lince/osm.json
python scripts/gem15.py data/lince/osm.json
```

- **`scripts/overture.py`** (~1 min) suma las construcciones que OSM no tiene, desde [Overture Maps](https://overturemaps.org), y deja `data/lince/overture_buildings.json`.
- **`scripts/gem15.py`** (~10 s) calcula la altura de cada edificio desde [GEM-15](https://developers.google.com/earth-engine/datasets/catalog/projects_climate-and-sustainability_assets_gem-15_v1), un modelo de elevación de Google, y deja `data/lince/gem15_heights.json`. La primera línea que imprime dice qué celdas de GEM-15 usó. Si tu zona cruza el paralelo −12 o el meridiano −77, usa dos, y está bien.

Ninguno de los dos necesita cuenta ni clave.

### 4. Genera el mapa

El visor arma la lista de zonas desde el manifiesto de Miraflores, así que **la primera vez** hay que generar Miraflores (~11 min):

```bash
python render.py --all
```

Después, tu zona:

```bash
python render.py data/lince/osm.json --all
```

Las imágenes quedan en `tiles/z/lince/`, y la zona se suma sola al manifiesto principal. Si cambias algo y vuelves a generar, solo hace falta este segundo comando.

Para probar un cambio en un edificio sin esperar todo el mapa, `python render.py data/lince/osm.json --preview <id del way>` dibuja solo un recorte en `out/` (~10 s).

### 5. Revisa las alturas

Mira cuántos edificios sacaron su altura de GEM-15:

```bash
python -c "import json; b=json.load(open('tiles/z/lince/scene.json', encoding='utf-8'))['buildings']; g=sum(x.get('src')=='gem15' for x in b); print(f'{g} de {len(b)} con GEM-15 ({g/len(b):.0%})')"
```

Lo normal es que casi todos los que no traen altura en OSM la saquen de GEM-15. Los que quedan sin ella usan una tabla por tipo de edificio, que se equivoca bastante más (~13.5 m frente a ~8 m). Si son muchos, algo falló en el paso 3. Pon esta cifra en el pull request.

### 6. Mira tu zona en el visor

```bash
python -m http.server 8642 --bind 127.0.0.1
```

Abre http://127.0.0.1:8642, busca tu distrito en el buscador o en el minimapa, y revisa:

- que se vea entera en las 8 vistas (gira con `Q` y `E`);
- que no haya edificios flotando, hundidos o absurdamente altos;
- que al hacer clic en un edificio o un parque salga su tarjeta;
- que con la animación prendida (`A`) los autos y la gente vayan por las calles.

Si un edificio sale con una altura rara, lo mejor es arreglarlo en OSM (ver [Mejorar OSM](#mejorar-osm-ayuda-a-todos)).

### 7. Corre las pruebas

```bash
python pruebas/correr.py
```

Necesita Chrome o Edge y tarda ~20 s. Tiene que terminar con todo en verde.

Después corre la misma revisión que GitHub le hace a cada PR:

```bash
python pruebas/revisar_pr.py --base main --zona lince
```

Compara tu carpeta con `main`, incluido lo que todavía no commiteaste (`--zona` revisa los datos de tu zona aunque ya estén en `main`). Revisa varias cosas:

- que no lleves lo que no va;
- que `zonas.py` importe;
- que tu zona tenga los cinco archivos;
- que `overture.py` y `gem15.py` se hayan corrido después de bajar los datos;
- que `gem15_heights.json` traiga altura para al menos el 90 % de los edificios. Esta cifra cuenta todos los edificios, también los que ya tienen altura en OSM, así que sale más alta que la del paso 5, que solo cuenta los que usan GEM-15 en el mapa;
- que tu zona esté en `docs/datos-osm.md`.

Tarda un par de segundos y solo usa Python. Tiene que decir **Pasa**. Lo que sale en «Revisar a mano» no bloquea, pero léelo.

### 8. Actualiza la documentación

- En [docs/datos-osm.md](docs/datos-osm.md#gem-15), agrega un párrafo con tu zona: qué celdas de GEM-15 usó y cuántos edificios tienen altura de GEM-15, de OSM y de la tabla (como el de Breña y Cercado de Lima).
- En [docs/arquitectura.md](docs/arquitectura.md#zonas), suma tu zona a la lista.
- Si encontraste algo que no se ve bien y no supiste arreglar, anótalo en [docs/pendientes.md](docs/pendientes.md).

### 9. Abre el pull request

Al abrirlo, GitHub llena la descripción con una plantilla ([.github/pull_request_template.md](.github/pull_request_template.md)) que tiene un checklist de todo lo anterior. Márcalo a medida que lo compruebas: es lo primero que se revisa.

Al abrirlo también corre la revisión automática (**Revisar PR**, el mismo `pruebas/revisar_pr.py` del paso 7). Si falla, sale con una ✗ y el detalle está en la pestaña **Checks** del PR; mientras no pase, no se une. Corrige, haz push y vuelve a correr sola.

Debe llevar:

- `zonas.py`, solo la entrada de tu zona;
- `data/lince/` con los cinco archivos (`osm.json`, `osm_parts.json`, `osm_relations.json`, `overture_buildings.json`, `gem15_heights.json`);
- los cambios en `docs/`;
- si dibujaste un lugar a mano, su módulo en `lugares/`.

**No** debe llevar `tiles/`, `out/`, `publish.json` ni ningún `.env`.

En la descripción pon:

- el distrito y el recuadro;
- la fecha en que bajaste los datos de OSM;
- la cifra de GEM-15 del paso 5;
- una o dos capturas de tu zona en el visor;
- lo que no quedó bien, si algo quedó.

Escribe los commits y la descripción en español, contando qué cambia y por qué.

## Distritos con mar

Una zona con costa lleva en `"costa"` los ways de OSM que arman el terreno, como Miraflores:

```python
"costa": {
    "acantilado": [...],  # ways natural=cliff, en orden de noroeste a sureste: el borde de la meseta
    "orilla": [...],      # ways natural=coastline, en el mismo orden: el mar queda a su derecha
},
```

Hoy el motor asume cosas que valen para Miraflores pero no para todos: el mar al suroeste, el acantilado con la playa 55 m más abajo (`LOW_Z`) y una orilla que se puede recorrer en un sentido. En Ancón, por ejemplo, no hay acantilado y la bahía queda al norte, así que por ahora se dibuja con `"costa": False` y el agua sale como suelo. Si tu distrito tiene mar, abre un issue antes: puede que haga falta cambiar el motor, y conviene acordar cómo. Las fórmulas del terreno están en [docs/proyeccion.md](docs/proyeccion.md#dos-niveles-de-suelo-meseta-y-costa-verde).

## Dibujar un lugar a mano

Algunos edificios no salen bien desde su planta y su altura: la Huaca Pucllana, el Estadio Nacional, la iglesia del Parque Kennedy. Esos se dibujan a mano, cada uno en su módulo de [`lugares/`](lugares/). Un lugar nuevo es un archivo nuevo, sin tocar el motor: cómo se arma la ficha está en [docs/arquitectura.md](docs/arquitectura.md#agregar-un-lugar-dibujado-a-mano), y [`lugares/huaca_pucllana.py`](lugares/huaca_pucllana.py) es un buen ejemplo para empezar.

Saca las medidas de fotos y fichas públicas, anota de dónde salieron en un comentario y prueba con `--preview` antes de generar todo. No dibujes logos ni marcas.

## Mejorar OSM ayuda a todos

En Miraflores, alrededor del 88 % de los edificios no tiene altura en OSM, y en el resto de Lima pasa algo parecido. Si agregas `building:levels` (número de pisos) o `height` a los edificios de tu barrio en [openstreetmap.org](https://www.openstreetmap.org), mejoras Tiny Lima y también todos los mapas que usan OSM. Esa altura le gana a GEM-15 la próxima vez que se bajen los datos.

Sigue las reglas de OSM: mapea lo que conoces o ves en la calle y **no copies de Google Maps ni de Street View**, porque su licencia no lo permite.

## Otros aportes

Los arreglos del visor (`index.html` y `visor/`) o del motor (`motor.py`) también son bienvenidos. Antes de cambiar algo grande, abre un issue. Lee [docs/README.md](docs/README.md) para entender cómo encaja todo y corre `python pruebas/correr.py` antes del pull request.

## Licencias de los datos

Los datos que subes son de OpenStreetMap (ODbL) y de Overture Maps (ODbL; las huellas de Google Open Buildings, CC BY 4.0 u ODbL), y las alturas, de GEM-15 (CC-BY 4.0). Esas atribuciones ya están en el visor y en [`/about`](about/index.html#creditos), y no se quitan. No subas datos de otras fuentes sin preguntar antes en un issue: muchas no permiten este uso.

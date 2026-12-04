# Tiny Lima

Mapa isométrico en pixel art de Lima, distrito por distrito. La primera muestra es Miraflores: cubre desde la Huaca Pucllana, pasando por el Parque Kennedy, hasta el malecón, y baja por el acantilado a la Costa Verde, con sus playas, los muelles y el mar. Al sur pasa Larcomar y llega hasta la Quebrada de Armendáriz, en el borde con Barranco. Son unos 2.2 km × 3.6 km. Después se sumaron Breña y Cercado de Lima (con el Estadio Nacional), Ate y Ancón.

Se puede girar en 8 vistas, tiene efecto maqueta (tilt-shift), y al hacer clic en edificios y parques muestra sus datos. Sobre las imágenes se mueven autos, buses, peatones y gatos, y se puede manejar una persona por las calles.

Está inspirado en [tinylasvegas.com](https://tinylasvegas.com), pero se hace con otro método. Allí una IA redibuja cada cuadro a partir del modelo 3D de Google. Aquí todo se **dibuja por código** a partir de datos de **OpenStreetMap**. Las alturas de los edificios que OSM no trae se tomaron de **[GEM-15](https://developers.google.com/earth-engine/datasets/catalog/projects_climate-and-sustainability_assets_gem-15_v1)**, un modelo de elevación de Google (ver [docs/datos-osm.md](docs/datos-osm.md#gem-15)). No cuesta nada, sale igual cada vez que se genera y los cuadros calzan perfecto entre sí.

![Miraflores, de la Huaca Pucllana a la Costa Verde](docs/samples/full.png)

## Cómo verlo

Hace falta Python 3.11 o más reciente. Desde la carpeta del proyecto:

```bash
python scripts/server.py 8642
```

Luego abre http://127.0.0.1:8642. `servidor.py` es `python -m http.server` más la ruta `/api/aviones` de los aviones en vivo; con `python -m http.server 8642 --bind 127.0.0.1` el mapa se ve igual, sin aviones. La carpeta `tiles/` no viene en el repositorio: en un clon nuevo, genera el mapa primero (ver abajo) o abre http://127.0.0.1:8642/?publicado para leer las imágenes publicadas. El visor necesita un servidor, porque abriendo `index.html` directamente el navegador bloquea la carga de las imágenes y los JSON.

### Controles

| Acción | Mouse / pantalla táctil | Teclado |
|---|---|---|
| Mover el mapa | Arrastrar | Flechas |
| Zoom | Rueda, pellizco, botones + y − | `+` / `-` |
| Girar 45° | Botones de giro | `Q` / `E` |
| Poner el norte arriba | Brújula | — |
| Volver al Parque Kennedy | Botón de la casa | `H` o `0` |
| Buscar un lugar por nombre o por tipo | Botón de la lupa | `/` |
| Seleccionar edificio o parque | Clic | Con el buscador (`/`) |
| Cerrar la tarjeta | × o clic en lo mismo | `Esc` |
| Caminar: manejar una persona por las calles (la cámara la sigue) | Botón de la persona; en pantalla táctil aparece una palanca abajo a la izquierda | `P` para entrar y salir; flechas para caminar, con `Mayús` corre; `Esc` sale |
| Animación (autos, gente, gatos) | Botón **Animación** | `A` |
| Efecto maqueta | Botón **Maqueta** | `M` |
| Día y noche (abre con la hora del dispositivo; también ciclo, día, noche y deslizador de hora) | Botón con la hora (p. ej. **Día 15:00**) | `N` (cambia de modo) |
| Sacar una muestra (imagen de lo que se ve, para guardar o compartir: apaisada, vertical o historia 9:16) | Botón de la muestra (debajo de la lupa): abre el panel para elegir el formato | `S` (con el último formato elegido) |
| Ayuda con todos los atajos | Botón **?** | `?` |

Cada lugar tiene su dirección: `…/#huaca-pucllana` abre el mapa ahí, y `&giro=90&hora=noche` le suma la vista y la hora. La barra de direcciones la va escribiendo sola, y la ficha de cada lugar tiene **Copiar enlace**. Ver [docs/visor.md](docs/visor.md#lugares-el-buscador-y-la-dirección-de-cada-uno).

## Cómo regenerar el mapa

Hacen falta Pillow, numpy y scipy:

```bash
pip install pillow numpy scipy
```

```bash
python render.py --all
```

Este comando genera las 8 vistas, la malla 3D de giro (`tiles/mesh.bin`), `tiles/scene.json` y el manifiesto. Tarda ~3 min con 8 procesos en paralelo (un Ryzen 5 5600X). Si solo corres `python render.py`, se genera únicamente la vista 0 y el manifiesto **no** se actualiza.

Las alturas de los edificios que no tienen altura en OSM salen de `data/miraflores/gem15_heights.json`, que ya está incluido. Solo hace falta regenerarlo con `python scripts/gem15.py` (necesita `pip install rasterio`) si cambian los edificios o el recuadro del mapa. Lo mismo con `data/miraflores/overture_buildings.json`, las construcciones que OSM no tiene: se rehace con `python scripts/overture.py` (necesita `pip install duckdb shapely`) antes de `scripts/gem15.py`. Si quieres bajar datos nuevos de OpenStreetMap, revisa [docs/datos-osm.md](docs/datos-osm.md).

La marca (iconos, logotipo, portada para redes y los bloques `marca:…` de `index.html`) se rehace con `python scripts/brand.py`, que parte de `docs/samples/full.png`. Con `pip install fonttools brotli` además dibuja el logotipo y la portada con las fuentes de `brand/fonts/`; sin ellos avisa y hace lo demás. Ver [docs/design-system.md](docs/design-system.md).

## Estructura

```
tiny-lima/
├── index.html          el visor: HTML, CSS y el núcleo del JS (sin dependencias ni compilación)
├── viewer/             módulos JS que carga index.html: proyección, giro 3D (WebGL 2), estado compartido, escena viva, ficha, lugares y buscador, mar, piletas, partido, caminar, día y noche y muestras
├── render.py           genera todas las imágenes y la escena a partir de OSM (la entrada; reparte las vistas en procesos)
├── zones.py            las zonas del mapa: recuadro, carpetas, costa y datos propios de cada una
├── core/               el motor de dibujo y geometría (lo importa render.py)
│   ├── engine.py       el motor: dibuja una vista de la zona elegida
│   ├── options.py      los argumentos de render.py: zona, carpeta de salida y rumbos
│   ├── mesh3d.py       genera la malla 3D de alturas (`mesh.bin`) para girar entre vistas en WebGL 2
│   ├── contours.py     calcula los contornos de cada zona para combinarlas con la maqueta
│   ├── osm_rel.py      arma los edificios que OSM guarda como relación (contorno + patios)
│   └── basemap.py      genera la maqueta de fondo de Lima Metropolitana
├── scripts/            herramientas auxiliares de datos, operación y marca
│   ├── overture.py     baja una vez las huellas de Overture que OSM no tiene
│   ├── gem15.py        calcula una vez las alturas de GEM-15 (Google) por edificio
│   ├── basemap_data.py baja los datos gruesos de la maqueta de fondo
│   ├── lines.py        el trazo y las estaciones del Metropolitano (escribe viewer/lineas.json)
│   ├── batch.py        prepara y genera varias zonas seguidas
│   ├── server.py       servidor local del visor más `/api/aviones`
│   ├── publish.py      sube las imágenes nuevas de tiles/ a un bucket de R2 y escribe publish.json
│   └── brand.py        saca la marca de cada ciudad y la escribe en index.html
├── places/             los edificios dibujados a mano, un módulo por lugar (ver docs/arquitectura.md)
├── data/
│   └── miraflores/     datos de OpenStreetMap, Overture y GEM-15 de Miraflores (y una carpeta por cada zona)
├── publish.json        qué build publicado lee el visor y desde qué dirección del bucket
├── tiles/              lo que genera render.py y lee el visor (~45 MB por zona); no se versiona, se sube a R2
│   ├── manifest.json      vistas, malla 3D, versión (build)
│   ├── scene.json         edificios, parques, calles, senderos y árboles en metros
│   ├── mesh.bin           malla 3D de alturas (`TL3M`) para girar en WebGL 2
│   └── h0 … h315/         una carpeta por vista: 6×6 WebP sin pérdida + view.json
├── brand/              la marca «Testigo» (ver docs/design-system.md)
│   ├── cities.json        cota, dominio y datos de cada ciudad
│   ├── fonts/             las cuatro fuentes (OFL) en woff2, reducidas a lo que usa el visor (~86 KB)
│   ├── lima/              lo que escribe scripts/brand.py: favicons, iconos, simbolo.png, logotipo.svg, portada.png (og:image), app.webmanifest y marca.json
│   └── testigo.html       la lámina con la que se aprobó la marca
├── tests/              pruebas automáticas del visor y revisión de PR (`tests/run.py`, `tests/check_pr.py`)
├── docs/               documentación para tener a mano (incluye docs/samples/ con las imágenes del README)
└── .claude/launch.json configuración del servidor local para el app de Claude
```

## Sumar tu distrito

¿Quieres ver tu distrito en el mapa? [CONTRIBUTING.md](CONTRIBUTING.md) explica, paso a paso, cómo bajar sus datos, generarlo en tu máquina y mandarlo en un pull request. No necesitas acceso al sitio ni claves: tú mandas el código y los datos, y las imágenes se publican al hacer merge.

## Documentación

| Documento | Para qué sirve |
|---|---|
| [CONTRIBUTING.md](CONTRIBUTING.md) | Cómo sumar un distrito, dibujar un lugar a mano o mejorar las alturas en OSM |
| [docs/arquitectura.md](docs/arquitectura.md) | Cómo encajan `render.py`, `tiles/` y el visor |
| [docs/proyeccion.md](docs/proyeccion.md) | Fórmulas de la isometría, el giro, la profundidad, los rayos de clic y los dos niveles de suelo (meseta y Costa Verde) |
| [docs/visor.md](docs/visor.md) | Cómo funcionan la carga, el giro, la selección, la animación, los controles y los ganchos de prueba |
| [docs/design-system.md](docs/design-system.md) | Marca «Testigo»: cómo salen el nombre, el color y el símbolo de cada ciudad; colores, tipografía, estados, componentes y reglas de accesibilidad de la interfaz |
| [docs/datos-osm.md](docs/datos-osm.md) | Consulta a Overpass, etiquetas que se usan, alturas estimadas, formato de `scene.json` |
| [docs/operacion.md](docs/operacion.md) | Comandos, tiempos, pesos y problemas conocidos al trabajar en el proyecto |
| [docs/render-a-produccion.md](docs/render-a-produccion.md) | Diagrama del camino de los datos de OSM al sitio: render, revisión, subida a R2, `publish.json` y visor |
| [docs/decisiones.md](docs/decisiones.md) | Por qué se eligió este método, qué hace Tiny Las Vegas y cuánto costaría con IA |
| [docs/pendientes.md](docs/pendientes.md) | Limitaciones actuales |
| [docs/ideas.md](docs/ideas.md) | Novedades posibles: capa viva, más mapa, explorar y compartir |

## Créditos y licencia de los datos

Los datos del mapa son © [colaboradores de OpenStreetMap](https://www.openstreetmap.org/copyright) y están bajo licencia ODbL. Si se publica el mapa, hay que mantener esa atribución; el visor muestra «© OpenStreetMap» en la esquina de abajo, con un enlace a los créditos completos en [`/about`](about/index.html#creditos).

Las alturas estimadas de los edificios salen de [GEM-15](https://developers.google.com/earth-engine/datasets/catalog/projects_climate-and-sustainability_assets_gem-15_v1) (CC-BY 4.0): «This dataset is produced by Google». Esa atribución está en la ayuda del visor (`?`) y en `/about`.

El clima y el oleaje que siguen la garúa y el mar del visor vienen de [Open-Meteo.com](https://open-meteo.com/) (CC BY 4.0), también acreditado en la ayuda y en `/about`.

# Operación del día a día

## Requisitos

Esto es lo que se usó para generar el mapa:

- Python 3.11 (probado con 3.11.3).
- Pillow 10.3, numpy 1.26 y scipy (para el terreno): `pip install pillow numpy scipy`.
- Solo para `gem15.py`: rasterio (`pip install rasterio`).
- Para ver el mapa, cualquier navegador moderno.

## Comandos

| Comando | Qué hace | Tiempo |
|---|---|---|
| `python -m http.server 8642 --bind 127.0.0.1` | sirve el visor en http://127.0.0.1:8642 | — |
| `python render.py --all` | genera las 8 vistas, los 64 cuadros de giro, `scene.json` y `manifest.json` | ~8 min 20 s (5 procesos en paralelo) |
| `python render.py --heading 90` | genera solo una vista fija | ~23 s |
| `python render.py --heading 15 --motion` | genera solo un cuadro de giro | ~21 s |
| `python render.py` | genera solo la vista 0 y `scene.json`, **sin** actualizar el manifiesto | ~25 s |
| `python render.py otra.json --all` | usa otro archivo de datos OSM (busca `gem15_heights.json` en la misma carpeta) | depende del área |
| `python gem15.py` | rehace `data/gem15_heights.json` con las alturas de GEM-15; después hay que correr `render.py --all` | ~10 s (baja ~1 MB) |

Si regeneras sin `--all`, el `build` del manifiesto no cambia y el navegador puede seguir mostrando lo que tiene en caché. En ese caso recarga con Ctrl+F5 o corre `--all`.

En el app de Claude, `.claude/launch.json` tiene la configuración `tiny-lima` que levanta el mismo servidor.

## Pesos

| Carpeta | Tamaño |
|---|---|
| `tiles/` en total | ~173 MB |
| `tiles/motion/` | ~136 MB (106 MB son partes nítidas que casi nunca se bajan todas) |
| una vista fija (`tiles/h0`) | 4 a 5.5 MB (el visor solo baja los cuadros en pantalla) |
| `tiles/scene.json` | ~770 KB |
| `data/osm_miraflores.json` | ~2.6 MB |
| `data/gem15_heights.json` | ~58 KB |
| `data/osm_malecon_raw.json` | ~3.7 MB (descarga cruda, antes del recorte) |

El usuario no baja todo esto: solo lo que ve. Al abrir baja los cuadros en pantalla y la escena (~2.5 MB), y cada giro de 45° con el zoom inicial suma ~3.3 MB.

## Publicar

Es un sitio 100 % estático, así que sirve cualquier hosting de archivos (GitHub Pages, Cloudflare Pages o R2, Netlify…). Hay que subir `index.html` y `tiles/`. No hace falta subir `data/`, `out/` ni `render.py`.

## Si se crea un repositorio git

Por ahora el proyecto no tiene git. Si se crea uno:

- Agrega un `.gitignore` con al menos `.env`, `__pycache__/` y `out/` (las imágenes de revisión no hacen falta).
- `tiles/` pesa ~173 MB y se regenera. Puedes dejarlo fuera de git y generarlo en el deploy, o usar Git LFS.
- **Nunca** subas claves de API. Si alguna vez se usa una clave de Google, va solo en `.env`.

## Problemas conocidos al trabajar en Windows

- La consola de Windows usa cp1252, así que un `print` de Python con tildes o símbolos puede fallar. Escribe la salida a un archivo con `encoding="utf-8"` o define `PYTHONIOENCODING=utf-8`.
- Si abres `index.html` con doble clic (`file://`), no carga nada. Hace falta el servidor.

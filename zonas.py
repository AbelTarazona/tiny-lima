"""Las zonas del mapa: recuadros de OSM que se dibujan por separado y el visor pone en su lugar real.

Todas comparten el mismo origen de coordenadas (el centro del recuadro de Miraflores), asi que un punto
del mundo cae en los mismos metros en todas y el visor puede ponerlas juntas sin costuras. Lo que hay entre
una zona y otra no se dibuja: queda en negro hasta que se agregue.

Cada zona tiene su carpeta de datos (los mismos archivos que data/: OSM, partes, relaciones, Overture y
GEM-15) y su carpeta de salida. Miraflores sigue en data/ y tiles/, como antes.

render.py, gem15.py y overture.py eligen la zona por el archivo de datos que reciben.
"""
import os

# El origen de la proyeccion (LAT0, LON0) es el centro de este recuadro, el de Miraflores. No cambiarlo:
# moveria todos los metros del mundo y obligaria a rehacer y volver a subir todas las imagenes.
ORIGEN_BBOX = (-12.1345, -77.0450, -12.1080, -77.0245)

ZONAS = {
    "miraflores": {
        "nombre": "Miraflores",
        "bbox": (-12.1345, -77.0450, -12.1080, -77.0245),  # sur, oeste, norte, este: de la Huaca Pucllana y Kennedy hasta el mar
        "src": "data/osm_miraflores.json",
        "out": "tiles",
        "costa": {  # acantilado, Costa Verde y mar; una zona sin costa lleva False
            "acantilado": [396108935, 1037768403, 170301918, 396108933, 396109499, 394438697],  # natural=cliff, de NO a SE
            "orilla": 298011453,  # natural=coastline: el mar queda a su derecha
        },
        # nombres de las estaciones cuyos modulos no traen name en OSM: salen de los nodos
        # public_transport=station de OSM (consulta a Overpass del 2026-11-18), no de la memoria
        "estaciones": {
            1409596918: "Domingo Orué",  # nodo 14152588720
            1555355017: "Angamos",       # nodo 4437312807
        },
        # tramos que OSM no marca como carril bus pero que unen un carril marcado con el cruce siguiente:
        # el ultimo trozo de Benavides (hacia el este) antes de Larco, entre 406007411 y el cruce
        "carril_bus": {406007422},
    },
    "estadio": {
        "nombre": "Estadio Nacional",
        # del Parque de la Reserva al Parque de la Exposicion, con el Campo de Marte; mismo oeste y este que Miraflores
        "bbox": (-12.0760, -77.0450, -12.0595, -77.0245),
        "src": "data/estadio/osm.json",
        "out": "tiles/z/estadio",
        "costa": False,  # todo es meseta
        "inicio": (-12.0671, -77.0336),  # el centro de la cancha del estadio
    },
}


def por_src(src):
    """La zona de un archivo de datos. Un archivo que no es de ninguna zona usa el recuadro de Miraflores."""
    p = os.path.normcase(os.path.abspath(src))
    for slug, z in ZONAS.items():
        if os.path.normcase(os.path.abspath(z["src"])) == p:
            return slug, z
    return "miraflores", ZONAS["miraflores"]

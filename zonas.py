"""Las zonas del mapa: recuadros de OSM que se dibujan por separado y el visor pone en su lugar real.

Todas comparten el mismo origen de coordenadas (el centro del recuadro de Miraflores), asi que un punto
del mundo cae en los mismos metros en todas y el visor puede ponerlas juntas sin costuras. Lo que hay entre
una zona y otra no se dibuja: queda en negro hasta que se agregue.

Cada zona tiene su carpeta de datos (los mismos archivos que data/: OSM, partes, relaciones, Overture y
GEM-15) y su carpeta de salida. Miraflores sigue en data/ y tiles/, como antes.

render.py, gem15.py y overture.py eligen la zona por el archivo de datos que reciben.
"""
import json
import math
import os

# El origen de la proyeccion (LAT0, LON0) es el centro de este recuadro, el de Miraflores. No cambiarlo:
# moveria todos los metros del mundo y obligaria a rehacer y volver a subir todas las imagenes.
ORIGEN_BBOX = (-12.1345, -77.0450, -12.1080, -77.0245)

ZONAS = {
    "miraflores": {
        "nombre": "Miraflores",
        # sur, oeste, norte, este: de la Huaca Pucllana y Kennedy hasta el mar, y al sur hasta el borde del recuadro
        # de Barranco (pasando Larcomar y la Quebrada de Armendariz). Se amplio al noreste el 2026-12-01 (antes el
        # norte iba en -12.1080 y el este en -77.0245): al norte hasta la punta del distrito (relacion 1944770, entre
        # la Av. Arequipa y la Via Expresa) y al este pasando la Via Expresa y la Av. Republica de Panama (Benavides y
        # Angamos llegan hasta el borde). Topa al norte con San Isidro y al este con Surquillo, que se recortaron para
        # eso (no tenian datos)
        "bbox": (-12.1409, -77.0450, -12.1028, -77.0150),
        "src": "data/osm_miraflores.json",
        "out": "tiles",
        "costa": {  # acantilado, Costa Verde y mar; una zona sin costa lleva False
            # natural=cliff, de NO a SE. En la Quebrada de Armendariz OSM corta la punta de la meseta donde
            # nace el Puente de la Paz (394438697 va tierra adentro y deja el puente colgando): ese tramo va
            # con puntos (lat, lon) sacados del DTM de GEM-15 (la meseta esta a ~59 m y la boca a ~30). Los
            # lados de la quebrada (394399940 y 404391401) tampoco van: la cadena cruza su boca y la quebrada
            # se talla desde su pista (ver "quebrada")
            "acantilado": [396108935, 1037768403, 170301918, 396108933, 396109499,
                           (-12.136197, -77.028002), (-12.13674, -77.027837), (-12.137283, -77.027589),
                           (-12.137689, -77.027313), (-12.137807, -77.027102), 404391400, 400487604],
            "orilla": [298011453, 143546287],  # natural=coastline, de NO a SE: el mar queda a su derecha
        },
        # pistas que van por el fondo de una quebrada aunque OSM no les ponga cutting=yes: la bajada de la
        # Quebrada de Armendariz, de la Via Expresa al Circuito de Playas (ver docs/proyeccion.md)
        "quebrada": {440660349, 394438700, 1152688848, 454059962, 38748324, 396103204, 14387003, 14387004},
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
    "cercado": {
        "nombre": "Breña y Cercado de Lima",
        "lugar": "Estadio Nacional y Plaza Ramón Castilla",
        # las antiguas zonas "estadio" (-12.0760, -77.0450, -12.0595, -77.0245) y "brena" (-12.0516, -77.0532, -12.0351,
        # -77.0331) unidas el 2026-11-20, con el pedazo de Cercado que habia entre las dos: del Parque de la Reserva y
        # el Campo de Marte al norte hasta la Plaza Ramon Castilla y la Plaza de Armas. El estadio esta en el distrito
        # de Lima (Nominatim, relacion 1944756), y el recuadro toma la parte este del distrito de Brena (1944693). Al
        # oeste topa con Pueblo Libre (se recorto 120 m de lo que era "brena") y al noreste se movio Rimac al este
        "bbox": (-12.0760, -77.0520, -12.0351, -77.0245),
        "src": "data/cercado/osm.json",
        "out": "tiles/z/cercado",
        "costa": False,  # todo es meseta
        "inicio": (-12.0671, -77.0336),  # el centro de la cancha del estadio
    },
    # ---- los otros distritos de Lima Metropolitana (2026-11-19): todavia sin datos ni dibujo ----
    # Un recuadro por distrito alrededor de su lugar mas representativo ("lugar"; "inicio" es ese punto, sacado de
    # Nominatim/OSM). Cada uno mide 1.8 x 2.2 km (como el del antiguo recuadro del estadio), recortado donde chocaba con un vecino: los
    # recuadros no se tocan (ver _solapes). Cada sesion que haga una zona edita solo su entrada; si mueve el bbox,
    # tiene que seguir sin chocar. Una zona sin datos no hace nada: render.py y publish.py la saltan.
    "ancon": {
        "nombre": "Ancón",
        "lugar": "Malecón de Ancón",
        "bbox": (-11.7822, -77.1869, -11.7657, -77.1671),
        "src": "data/ancon/osm.json",
        "out": "tiles/z/ancon",
        # tiene mar, pero el motor todavia no lo puede dibujar: OSM no trae natural=cliff (es playa a nivel del
        # mar y LOW_Z es -55 fijo), la orilla son dos ways (695839728, 695839732) y la bahia queda al norte y al
        # oeste del pueblo, no al suroeste como asume el motor. Mientras tanto el agua sale como suelo.
        "costa": False,
        "inicio": (-11.77391, -77.17663),
    },
    "ate": {
        "nombre": "Ate",
        "lugar": "Puruchuco",
        "bbox": (-12.0556, -76.9436, -12.0430, -76.9231),
        "src": "data/ate/osm.json",
        "out": "tiles/z/ate",
        "costa": False,
        "inicio": (-12.04737, -76.93332),
    },
    # El Callao no es un distrito de Lima Metropolitana: esta zona es una excepcion a "distrito por distrito",
    # para que los aviones de verdad (visor/aviones.js) se vean aterrizar y despegar (ver docs/ideas.md)
    "aeropuerto": {
        "nombre": "Aeropuerto Jorge Chávez (Callao)",
        "lugar": "Las dos pistas y la terminal nueva",
        # sur, oeste, norte, este (2026-11-20): las dos pistas enteras (16L/34R, way 396777647 y 1013929868, y la
        # nueva 16R/34L, 1356275836 y 1049985591), las plataformas, la terminal vieja (relacion 5887509, cerrada a
        # los pasajeros desde junio de 2025) y la nueva (19356139), y los hangares de la Base Naval al sureste.
        # El borde norte queda al sur del paralelo -12: GEM-15 sale de una sola celda. Al este quedan ~600 m
        # hasta el recuadro de San Martin de Porres
        "bbox": (-12.0380, -77.1355, -12.0050, -77.1040),
        "src": "data/aeropuerto/osm.json",
        "out": "tiles/z/aeropuerto",
        "costa": False,  # el mar queda ~1 km al oeste, fuera del recuadro
        "inicio": (-12.0280, -77.1163),  # la terminal nueva
        # GEM-15 falla en las dos terminales: la nueva (inaugurada en junio de 2025) no estaba cuando se hizo el modelo
        # (mediana 0.5 m en su planta: suelo pelado) y en la vieja el maximo de la planta, 35.5 m, es un solo pixel
        # (la torre de control antigua, que OSM ya trae como parte). Se usa el techo de sus partes en OSM (12-13 m)
        # para la nueva y el percentil 90 de GEM-15 en la planta para la vieja
        "alturas": {"r19356139": 13.0, "r5887509": 11.5},
    },
    "barranco": {
        "nombre": "Barranco",
        "lugar": "Puente de los Suspiros",
        "bbox": (-12.1574, -77.0328, -12.1409, -77.0123),
        "src": "data/barranco/osm.json",
        "out": "tiles/z/barranco",
        "costa": False,  # tiene mar: falta elegir los ways del acantilado y la orilla
        "inicio": (-12.14917, -77.02259),
    },
    "carabayllo": {
        "nombre": "Carabayllo",
        "lugar": "Plaza de Armas de Carabayllo",
        "bbox": (-11.9005, -77.0339, -11.8840, -77.0134),
        "src": "data/carabayllo/osm.json",
        "out": "tiles/z/carabayllo",
        "costa": False,
        "inicio": (-11.89223, -77.02364),
    },
    "chaclacayo": {
        "nombre": "Chaclacayo",
        "lugar": "Plaza de Chaclacayo y río Rímac",
        "bbox": (-11.9837, -76.7791, -11.9672, -76.7586),
        "src": "data/chaclacayo/osm.json",
        "out": "tiles/z/chaclacayo",
        "costa": False,
        "inicio": (-11.97540, -76.76883),
    },
    "chorrillos": {
        "nombre": "Chorrillos",
        "lugar": "Morro Solar",
        "bbox": (-12.1934, -77.0403, -12.1768, -77.0198),
        "src": "data/chorrillos/osm.json",
        "out": "tiles/z/chorrillos",
        "costa": False,  # tiene mar: falta elegir los ways del acantilado y la orilla
        "inicio": (-12.18510, -77.03005),
    },
    "cieneguilla": {
        "nombre": "Cieneguilla",
        "lugar": "Plaza de Cieneguilla y río Lurín",
        "bbox": (-12.1204, -76.8270, -12.1039, -76.8065),
        "src": "data/cieneguilla/osm.json",
        "out": "tiles/z/cieneguilla",
        "costa": False,
        "inicio": (-12.11217, -76.81674),
    },
    "comas": {
        "nombre": "Comas",
        "lugar": "Parque Zonal Sinchi Roca",
        "bbox": (-11.9306, -77.0591, -11.9141, -77.0386),
        "src": "data/comas/osm.json",
        "out": "tiles/z/comas",
        "costa": False,
        "inicio": (-11.92234, -77.04882),
    },
    "el_agustino": {
        "nombre": "El Agustino",
        "lugar": "Cerro El Agustino",
        "bbox": (-12.0654, -77.0071, -12.0489, -76.9916),
        "src": "data/el_agustino/osm.json",
        "out": "tiles/z/el_agustino",
        "costa": False,
        "inicio": (-12.05714, -77.00185),
    },
    "independencia": {
        "nombre": "Independencia",
        "lugar": "Plaza Norte",
        "bbox": (-12.0145, -77.0691, -11.9989, -77.0486),
        "src": "data/independencia/osm.json",
        "out": "tiles/z/independencia",
        "costa": False,
        "inicio": (-12.00627, -77.05881),
    },
    "jesus_maria": {
        "nombre": "Jesús María",
        "lugar": "Residencial San Felipe",
        "bbox": (-12.0959, -77.0619, -12.0827, -77.0473),
        "src": "data/jesus_maria/osm.json",
        "out": "tiles/z/jesus_maria",
        "costa": False,
        "inicio": (-12.08766, -77.05322),
    },
    "la_molina": {
        "nombre": "La Molina",
        "lugar": "Universidad Agraria",
        "bbox": (-12.0963, -76.9569, -12.0798, -76.9364),
        "src": "data/la_molina/osm.json",
        "out": "tiles/z/la_molina",
        "costa": False,
        "inicio": (-12.08807, -76.94661),
    },
    "la_victoria": {
        "nombre": "La Victoria",
        "lugar": "Gamarra",
        "bbox": (-12.0735, -77.0226, -12.0570, -77.0071),
        "src": "data/la_victoria/osm.json",
        "out": "tiles/z/la_victoria",
        "costa": False,
        "inicio": (-12.06528, -77.01238),
    },
    "lince": {
        "nombre": "Lince",
        "lugar": "Parque Mariscal Castilla",
        "bbox": (-12.0949, -77.0473, -12.0803, -77.0311),
        "src": "data/lince/osm.json",
        "out": "tiles/z/lince",
        "costa": False,
        "inicio": (-12.08859, -77.04138),
    },
    "los_olivos": {
        "nombre": "Los Olivos",
        "lugar": "Municipalidad y Plaza Cívica",
        "bbox": (-11.9989, -77.0793, -11.9833, -77.0604),
        "src": "data/los_olivos/osm.json",
        "out": "tiles/z/los_olivos",
        "costa": False,
        "inicio": (-11.99157, -77.07061),
    },
    "chosica": {
        "nombre": "Lurigancho-Chosica",
        "lugar": "Centro de Chosica",
        "bbox": (-11.9441, -76.7074, -11.9276, -76.6869),
        "src": "data/chosica/osm.json",
        "out": "tiles/z/chosica",
        "costa": False,
        "inicio": (-11.93580, -76.69710),
    },
    "lurin": {
        "nombre": "Lurín",
        "lugar": "Santuario de Pachacamac",
        "bbox": (-12.2639, -76.9171, -12.2474, -76.8966),
        "src": "data/lurin/osm.json",
        "out": "tiles/z/lurin",
        "costa": False,  # tiene mar: falta elegir los ways del acantilado y la orilla
        "inicio": (-12.25569, -76.90684),
    },
    "magdalena": {
        "nombre": "Magdalena del Mar",
        "lugar": "Malecón de Magdalena",
        "bbox": (-12.1065, -77.0809, -12.0900, -77.0619),
        "src": "data/magdalena/osm.json",
        "out": "tiles/z/magdalena",
        "costa": False,  # tiene mar: falta elegir los ways del acantilado y la orilla
        "inicio": (-12.09821, -77.07061),
    },
    "pachacamac": {
        "nombre": "Pachacámac",
        "lugar": "Plaza del pueblo de Pachacámac",
        "bbox": (-12.2381, -76.8696, -12.2216, -76.8491),
        "src": "data/pachacamac/osm.json",
        "out": "tiles/z/pachacamac",
        "costa": False,
        "inicio": (-12.22989, -76.85938),
    },
    "pucusana": {
        "nombre": "Pucusana",
        "lugar": "Caleta de pescadores",
        "bbox": (-12.4900, -76.8077, -12.4735, -76.7872),
        "src": "data/pucusana/osm.json",
        "out": "tiles/z/pucusana",
        "costa": False,  # tiene mar: falta elegir los ways del acantilado y la orilla
        "inicio": (-12.48177, -76.79742),
    },
    "pueblo_libre": {
        "nombre": "Pueblo Libre",
        "lugar": "Plaza Bolívar y Museo Larco",
        "bbox": (-12.0827, -77.0725, -12.0695, -77.0520),
        "src": "data/pueblo_libre/osm.json",
        "out": "tiles/z/pueblo_libre",
        "costa": False,
        "inicio": (-12.07774, -77.06225),
    },
    "puente_piedra": {
        "nombre": "Puente Piedra",
        "lugar": "Centro de Puente Piedra",
        "bbox": (-11.8751, -77.0874, -11.8586, -77.0669),
        "src": "data/puente_piedra/osm.json",
        "out": "tiles/z/puente_piedra",
        "costa": False,
        "inicio": (-11.86687, -77.07713),
    },
    "punta_hermosa": {
        "nombre": "Punta Hermosa",
        "lugar": "Playa Señoritas",
        "bbox": (-12.3335, -76.8452, -12.3170, -76.8247),
        "src": "data/punta_hermosa/osm.json",
        "out": "tiles/z/punta_hermosa",
        "costa": False,  # tiene mar: falta elegir los ways del acantilado y la orilla
        "inicio": (-12.32527, -76.83497),
    },
    "punta_negra": {
        "nombre": "Punta Negra",
        "lugar": "Playa Punta Rocas",
        "bbox": (-12.3628, -76.8210, -12.3463, -76.8005),
        "src": "data/punta_negra/osm.json",
        "out": "tiles/z/punta_negra",
        "costa": False,  # tiene mar: falta elegir los ways del acantilado y la orilla
        "inicio": (-12.35451, -76.81075),
    },
    "rimac": {
        "nombre": "Rímac",
        "lugar": "Plaza de Acho",
        # corrido al este el 2026-11-20 (el oeste estaba en -77.0331) para dejarle sitio a la zona "cercado", hasta
        # topar con El Agustino: la Plaza de Acho queda a ~130 m del borde oeste
        "bbox": (-12.0497, -77.0245, -12.0332, -77.0071),
        "src": "data/rimac/osm.json",
        "out": "tiles/z/rimac",
        "costa": False,
        "inicio": (-12.04143, -77.02326),
    },
    "san_bartolo": {
        "nombre": "San Bartolo",
        "lugar": "Malecón y bahía de San Bartolo",
        "bbox": (-12.3971, -76.7905, -12.3810, -76.7700),
        "src": "data/san_bartolo/osm.json",
        "out": "tiles/z/san_bartolo",
        "costa": False,  # tiene mar: falta elegir los ways del acantilado y la orilla
        "inicio": (-12.38928, -76.78027),
    },
    "san_borja": {
        "nombre": "San Borja",
        "lugar": "Museo de la Nación y Teatro Nacional",
        "bbox": (-12.1013, -77.0127, -12.0847, -76.9922),
        "src": "data/san_borja/osm.json",
        "out": "tiles/z/san_borja",
        "costa": False,
        "inicio": (-12.09300, -77.00250),
    },
    "san_isidro": {
        "nombre": "San Isidro",
        "lugar": "Bosque El Olivar",
        # el borde sur se subio de -12.1080 a -12.1028 el 2026-12-01, al ampliar Miraflores al noreste
        "bbox": (-12.1028, -77.0450, -12.0949, -77.0245),
        "src": "data/san_isidro/osm.json",
        "out": "tiles/z/san_isidro",
        "costa": False,
        "inicio": (-12.10120, -77.03476),
    },
    "sjl": {
        "nombre": "San Juan de Lurigancho",
        "lugar": "Mangomarca",
        "bbox": (-12.0251, -76.9964, -12.0086, -76.9759),
        "src": "data/sjl/osm.json",
        "out": "tiles/z/sjl",
        "costa": False,
        "inicio": (-12.01681, -76.98619),
    },
    "sjm": {
        "nombre": "San Juan de Miraflores",
        "lugar": "Ciudad de Dios",
        "bbox": (-12.1603, -76.9810, -12.1438, -76.9605),
        "src": "data/sjm/osm.json",
        "out": "tiles/z/sjm",
        "costa": False,
        "inicio": (-12.15207, -76.97078),
    },
    "san_luis": {
        "nombre": "San Luis",
        "lugar": "Videna",
        "bbox": (-12.0823, -77.0067, -12.0657, -76.9908),
        "src": "data/san_luis/osm.json",
        "out": "tiles/z/san_luis",
        "costa": False,
        "inicio": (-12.07400, -77.00110),
    },
    "smp": {
        "nombre": "San Martín de Porres",
        "lugar": "Huaca Garagay",
        "bbox": (-12.0112, -77.0982, -11.9947, -77.0793),
        "src": "data/smp/osm.json",
        "out": "tiles/z/smp",
        "costa": False,
        "inicio": (-12.00291, -77.08791),
    },
    "san_miguel": {
        "nombre": "San Miguel",
        "lugar": "Parque de las Leyendas",
        "bbox": (-12.0777, -77.0964, -12.0612, -77.0759),
        "src": "data/san_miguel/osm.json",
        "out": "tiles/z/san_miguel",
        "costa": False,
        "inicio": (-12.06950, -77.08611),
    },
    "santa_anita": {
        "nombre": "Santa Anita",
        "lugar": "Gran Mercado Mayorista",
        "bbox": (-12.0430, -76.9543, -12.0304, -76.9338),
        "src": "data/santa_anita/osm.json",
        "out": "tiles/z/santa_anita",
        "costa": False,
        "inicio": (-12.03869, -76.94406),
    },
    "santa_maria": {
        "nombre": "Santa María del Mar",
        "lugar": "El balneario",
        "bbox": (-12.4132, -76.7862, -12.3971, -76.7657),
        "src": "data/santa_maria/osm.json",
        "out": "tiles/z/santa_maria",
        "costa": False,  # tiene mar: falta elegir los ways del acantilado y la orilla
        "inicio": (-12.40500, -76.77600),
    },
    "santa_rosa": {
        "nombre": "Santa Rosa",
        "lugar": "Plaza y playa de Santa Rosa",
        "bbox": (-11.7943, -77.1671, -11.7778, -77.1473),
        "src": "data/santa_rosa/osm.json",
        "out": "tiles/z/santa_rosa",
        "costa": False,  # tiene mar: falta elegir los ways del acantilado y la orilla
        "inicio": (-11.78610, -77.15751),
    },
    "surco": {
        "nombre": "Santiago de Surco",
        "lugar": "Hipódromo de Monterrico",
        "bbox": (-12.0992, -76.9878, -12.0827, -76.9673),
        "src": "data/surco/osm.json",
        "out": "tiles/z/surco",
        "costa": False,
        "inicio": (-12.09100, -76.97755),
    },
    "surquillo": {
        "nombre": "Surquillo",
        "lugar": "Por definir (el Mercado N.º 1 cae en la zona Miraflores)",
        # corrido al este el 2026-12-01 (antes de -77.0217 a -77.0012), al ampliar Miraflores al noreste
        "bbox": (-12.1212, -77.0150, -12.1047, -76.9945),
        "src": "data/surquillo/osm.json",
        "out": "tiles/z/surquillo",
        "costa": False,
        "inicio": (-12.11300, -77.01150),
    },
    "ves": {
        "nombre": "Villa El Salvador",
        "lugar": "Parque Industrial",
        "bbox": (-12.2113, -76.9424, -12.1948, -76.9219),
        "src": "data/ves/osm.json",
        "out": "tiles/z/ves",
        "costa": False,
        "inicio": (-12.20304, -76.93214),
    },
    "vmt": {
        "nombre": "Villa María del Triunfo",
        "lugar": "Lomas de Villa María",
        "bbox": (-12.1562, -76.9229, -12.1397, -76.9024),
        "src": "data/vmt/osm.json",
        "out": "tiles/z/vmt",
        "costa": False,
        "inicio": (-12.14792, -76.91264),
    },
}


def _solapes():
    """Los pares de zonas cuyos recuadros se pisan: el visor las pone en su lugar real y se dibujarian encima."""
    zs = list(ZONAS.items())
    return [(a, b) for i, (a, za) in enumerate(zs) for b, zb in zs[i + 1:]
            if za["bbox"][0] < zb["bbox"][2] and zb["bbox"][0] < za["bbox"][2]
            and za["bbox"][1] < zb["bbox"][3] and zb["bbox"][1] < za["bbox"][3]]


assert not _solapes(), f"zonas que se pisan: {_solapes()}"


def por_src(src):
    """La zona de un archivo de datos. Un archivo que no es de ninguna zona usa el recuadro de Miraflores."""
    p = os.path.normcase(os.path.abspath(src))
    for slug, z in ZONAS.items():
        if os.path.normcase(os.path.abspath(z["src"])) == p:
            return slug, z
    return "miraflores", ZONAS["miraflores"]


def a_metros(lat, lon):
    """Metros del mundo (+x este, +y norte) desde el centro de ORIGEN_BBOX: la misma cuenta que to_w de motor.py."""
    lat0 = (ORIGEN_BBOX[0] + ORIGEN_BBOX[2]) / 2
    lon0 = (ORIGEN_BBOX[1] + ORIGEN_BBOX[3]) / 2
    return (lon - lon0) * 111320 * math.cos(math.radians(lat0)), (lat - lat0) * 110574


def distritos():
    """Todas las zonas, dibujadas o no, en metros del mundo: para la lista del minimapa (visor/distritos.json).
    bbox [x0, y0, x1, y1]; start, el punto de inicio (Miraflores no lo tiene en ZONAS: el centro del recuadro)."""
    out = []
    for slug, z in ZONAS.items():
        s, w, n, e = z["bbox"]
        x0, y0 = a_metros(s, w)
        x1, y1 = a_metros(n, e)
        st = a_metros(*z["inicio"]) if "inicio" in z else ((x0 + x1) / 2, (y0 + y1) / 2)
        out.append({"slug": slug, "nombre": z["nombre"], "bbox": [round(v, 1) for v in (x0, y0, x1, y1)],
                    "start": [round(v, 1) for v in st]})
    return out


DISTRITOS_JSON = os.path.join(os.path.dirname(os.path.abspath(__file__)), "visor", "distritos.json")


def escribir_distritos(ruta=DISTRITOS_JSON):
    """Escribe visor/distritos.json (va en el repo: asi el sitio lo tiene sin volver a publicar las imagenes).
    Lo llaman render.py y `python zonas.py`; devuelve True si cambio."""
    texto = "[\n" + ",\n".join(json.dumps(d, ensure_ascii=False) for d in distritos()) + "\n]\n"
    try:
        with open(ruta, encoding="utf-8") as f:
            if f.read() == texto:
                return False
    except FileNotFoundError:
        pass
    with open(ruta, "w", encoding="utf-8", newline="\n") as f:
        f.write(texto)
    return True


if __name__ == "__main__":
    print("visor/distritos.json:", "actualizado" if escribir_distritos() else "sin cambios", f"({len(ZONAS)} zonas)")

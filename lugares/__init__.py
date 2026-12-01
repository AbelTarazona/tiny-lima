"""Los lugares hechos a mano: edificios que no salen bien de su planta y su altura de OSM y se arman con
partes y un dibujo propios (la Huaca Pucllana, el JW Marriott, la Rosa Nautica, la iglesia del parque Kennedy).

Cada modulo de esta carpeta trae uno o mas lugares en FICHAS = {id de OSM: ficha}: el id del way, o "r<id>"
(un texto) si en OSM el edificio es una relacion multipoligono, porque las relaciones numeran aparte. Se cargan todos, en orden
alfabetico, para todas las zonas: una ficha cuyo id no esta en los datos de la zona no hace nada. Para agregar
un lugar basta un modulo nuevo; el motor no se toca.

Una ficha es un dict con:
  base      altura del cuerpo base (la planta entera, de 0 a base). Su min_height de OSM no se usa.
  dibujar   f(e, pts, h): lo dibuja en la vista (pts: la planta girada y cerrada; h = base)
  top       altura total, para scene.json
  parts     f(pts) -> partes [{"p": planta antihoraria sin repetir el primer punto, "z0", "z1", "apex"?, "w"?}]
            ya giradas: dan las sombras y las piezas de scene.json ("w": el visor le pone ventanas de noche)
  sombra    f(pts): sombra extra, ademas de la del cuerpo base y las partes
  escena    f(b, pts): completa su entrada b de scene.json, en vez de top y parts
  sitio     True: entra como edificio aunque en OSM no tenga building (un sitio arqueologico, por ejemplo)
  preparar  f(e, pts) -> (e, cx, cy): cambia sus etiquetas y el punto por el que se ordena al dibujar
  fuera     f(e) -> planta en el mundo (sin girar, cerrada) donde no van arboles ni sendas peatonales

Los modulos importan motor y lo usan como motor.X dentro de las funciones, nunca al importarse: motor los
carga antes de terminar de armarse y reasigna varios globales en cada vista (d, sd, ZOFF...).
"""
import importlib
import pkgutil

FICHAS = {}
for _m in sorted(pkgutil.iter_modules(__path__), key=lambda m: m.name):
    for _i, _f in getattr(importlib.import_module(f"{__name__}.{_m.name}"), "FICHAS", {}).items():
        if _i in FICHAS:
            raise SystemExit(f"el id {_i} tiene dos fichas en lugares/")
        FICHAS[_i] = _f

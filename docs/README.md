# Documentación de Tiny Lima

Estas son notas para retomar el proyecto sin tener que volver a descubrir cómo funciona. Puedes leerlas en este orden:

1. [arquitectura.md](arquitectura.md): las piezas del proyecto y cómo pasan los datos de una a otra.
2. [operacion.md](operacion.md): los comandos del día a día, cuánto tardan y cuánto pesan.
3. [render-a-produccion.md](render-a-produccion.md): el camino completo, de los datos de OSM al sitio, con diagramas: qué comando corre cada etapa, qué archivo deja y dónde se decide algo.
4. [datos-osm.md](datos-osm.md): de dónde salen los datos, cómo se bajan y cómo se estiman las alturas.
5. [proyeccion.md](proyeccion.md): las fórmulas. Lee esto antes de tocar cualquier cosa geométrica.
6. [visor.md](visor.md): cómo funciona `index.html` por dentro.
7. [decisiones.md](decisiones.md): por qué se eligió este método y cuánto costaría hacerlo con IA.
8. [pendientes.md](pendientes.md): qué falta y qué está roto.
9. [ideas.md](ideas.md): novedades posibles para agregar.

Para sumar un distrito al mapa, la guía paso a paso está en [CONTRIBUTING.md](../CONTRIBUTING.md).

## Lo esencial

- Se usan coordenadas de **mundo en metros**, con origen en el centro del bbox: x hacia el este, y hacia el norte. El visor y `render.py` usan exactamente las mismas fórmulas. Si cambias una constante en un lado, tienes que cambiarla en el otro.
- Hay dos niveles de suelo: la meseta (z = 0) y la Costa Verde (z = −55), separados por el acantilado. Todo lo que tenga altura (clics, oclusión, autos) debe tener en cuenta la `z` de su base. Ver [proyeccion.md](proyeccion.md#dos-niveles-de-suelo-meseta-y-costa-verde).
- Los archivos dentro de `tiles/` se **generan** con `render.py`; no se editan a mano.
- `index.html` y los módulos de `visor/` son la fuente del visor; no hay paso de compilación.
- Nunca subas claves de API al repositorio. Si alguna vez se usa una clave de Google, va en un archivo `.env`, y ese archivo va en `.gitignore`.
- La atribución de OpenStreetMap («Datos © OpenStreetMap») es obligatoria y no se quita.

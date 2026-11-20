# Ideas de novedades

Estas son novedades posibles para Tiny Lima, sin orden de compromiso. Lo que está roto o a medias va en [pendientes.md](pendientes.md). Cuando una idea se haga, se borra de aquí y se documenta donde corresponde.

## Muy limeño y barato (capa viva, sin volver a hacer el render)

Estas ideas van en el visor (`visor/`) y no tocan `tiles/`, así que no hay que volver a correr `render.py` ni `gem15.py`.

- **Parapentes sobre el malecón.** Es lo más reconocible de Miraflores desde el aire. Serían móviles que planean sobre el acantilado, como los surfistas del mar, y solo de día.
- **Garúa y cielo «panza de burro».** Un clima de invierno: neblina que sube desde el mar, colores apagados y bruma en el acantilado. Puede seguir la estación según la fecha del dispositivo (sol en verano, garúa de junio a octubre) y combinarse con el día y la noche de `visor/noche.js`.
- **Combis y micros** con los colores de su ruta, además de ambulantes y el carrito del heladero en el Parque Kennedy. Se moverían como los buses y los gatos que ya existen.
- **Fechas del calendario.** Banderas y escarapelas en Fiestas Patrias, la procesión morada del Señor de los Milagros en octubre y fuegos artificiales en la Costa Verde en Año Nuevo. Se activarían solas según la fecha del dispositivo, como ya pasa con la hora.
- **Sonido ambiente opcional:** el mar cerca de la costa, el tráfico y el público del estadio cuando hay partido. Debe estar apagado por omisión.

## Más mapa

Todo esto cambia el mapa, así que hay que seguir los pasos de GEM-15 del [CLAUDE.md](../CLAUDE.md) (`overture.py`, `gem15.py`, `render.py --all` y revisar la cobertura).

- **Larcomar y Barranco hasta el Puente de los Suspiros.** Continúa Miraflores hacia el sur. Barranco ya tiene su recuadro en `zonas.py`.
- **Centro Histórico** con la Plaza de Armas, la Catedral, el Palacio de Gobierno y los balcones, dibujados a mano en `lugares/` como el Estadio Nacional. Es probablemente lo que más se compartiría.
- **Más íconos a mano:** el Hilton, el AC Hotel, las torres altas del malecón y el Faro de la Marina.
- **Viajar entre zonas en el Metropolitano o la Línea 1.** El minimapa ya salta de una zona a otra. Un «viaje» por la línea las uniría como una sola ciudad en vez de recuadros sueltos.

## Para explorar y compartir

- **Recorrido guiado.** El mapa vuela de un ícono a otro con una frase corta en cada uno. Aprovecha el vuelo a un lugar que ya existe (ver [visor.md](visor.md#lugares-el-buscador-y-la-dirección-de-cada-uno)) y sirve para grabar videos para redes.
- **Coleccionables al caminar:** encontrar los gatos del Kennedy y sellar un «pasaporte» en cada lugar icónico de cada zona.
- **Capas de datos:** una capa que pinte cada edificio según su altura o su uso (vivienda, oficinas, comercio). Los datos ya están: la altura de GEM-15 y las etiquetas de OSM de cada edificio en `tiles/scene.json`.

## Antes de crecer más

Estas ideas no se ven, pero bajan el riesgo de cada zona nueva. El detalle está en [pendientes.md](pendientes.md).

- **Semáforos:** que los autos paren en las esquinas y que los buses no doblen hacia calles residenciales.
- **Pruebas automáticas:** comprobar que un giro de 360° termina con la imagen idéntica píxel a píxel y armar algunas pruebas con `window.tinyLima`.

# Ideas de novedades

Estas son novedades posibles para Tiny Lima, sin orden de compromiso. Lo que está roto o a medias va en [pendientes.md](pendientes.md). Cuando una idea se haga, se borra de aquí y se documenta donde corresponde.

## Muy limeño y barato (capa viva, sin volver a hacer el render)

Estas ideas van en el visor (`visor/`) y no tocan `tiles/`, así que no hay que volver a correr `render.py` ni `gem15.py`.

- **Parapentes sobre el malecón.** Es lo más reconocible de Miraflores desde el aire. Serían móviles que planean sobre el acantilado, como los surfistas del mar, y solo de día.
- **Garúa y cielo «panza de burro».** Un clima de invierno: neblina que sube desde el mar, colores apagados y bruma en el acantilado. Puede seguir la estación según la fecha del dispositivo (sol en verano, garúa de junio a octubre) y combinarse con el día y la noche de `visor/noche.js`.
- **Combis y micros** con los colores de su ruta, además de ambulantes y el carrito del heladero en el Parque Kennedy. Se moverían como los buses y los gatos que ya existen.
- **Fechas del calendario.** Banderas y escarapelas en Fiestas Patrias, la procesión morada del Señor de los Milagros en octubre y fuegos artificiales en la Costa Verde en Año Nuevo. Se activarían solas según la fecha del dispositivo, como ya pasa con la hora.
- **Sonido ambiente opcional:** el mar cerca de la costa, el tráfico y el público del estadio cuando hay partido. Debe estar apagado por omisión.

## Datos reales y en tiempo real

La idea es que lo que se mueve en el mapa siga a la ciudad de verdad y no solo a una simulación. Hay dos límites:
- El sitio es estático (Vercel + R2) y no puede llevar claves en el repositorio ni en el navegador. Una fuente que pida clave necesita una función en Vercel que la guarde y haga la consulta.
- Si la fuente falla o no responde, el visor debe seguir con la simulación de hoy, sin avisos ni huecos.

Lo que se encontró en noviembre de 2026 (falta probar cada fuente desde el navegador):

- **Mar y clima:** es lo más fácil. [Open-Meteo](https://open-meteo.com/en/docs/marine-weather-api) da gratis y sin clave la altura, la dirección y el periodo de las olas, el viento, las nubes y la temperatura, para uso no comercial. Con eso, las olas, los surfistas, la garúa y los parapentes seguirían el día real.
- **Aviones:** [OpenSky](https://openskynetwork.github.io/opensky-api/rest.html) da la posición de los aviones dentro de un recuadro (`/api/states/all` con `lamin`, `lamax`, `lomin` y `lomax`), sin cuenta y con datos cada 10 s. Se verían pasar los que entran o salen del aeropuerto Jorge Chávez. No se sabe si responde a pedidos desde otro dominio (CORS). Si no, haría falta la función de Vercel.
- **Tráfico:** [TomTom Traffic Flow](https://developer.tomtom.com/pricing) da la velocidad real por tramo de calle, con una cuota gratis (las cifras de su página no son claras: unos 2 500 pedidos al día o un tope mensual). Pide clave, así que iría por la función de Vercel. Con la velocidad de cada tramo, los autos irían más lentos o más densos donde de verdad hay atasco.
- **Metropolitano y metro:** no se encontró un feed público en tiempo real. Los operadores mandan su GPS a la ATU, pero la ATU no lo publica. Lo que sí se puede hacer es usar las frecuencias y los horarios publicados: buses que salen cada tantos minutos según la hora, servicios expresos solo en hora punta y nada de noche. Hay que vigilar si la ATU publica un GTFS Realtime.
- **Tráfico típico por hora:** sin tiempo real, la cantidad de autos y buses puede seguir la curva de un día normal de Lima: hora punta en la mañana y en la tarde, calles vacías de madrugada. Es más barato y no falla nunca.

## Más mapa

Todo esto cambia el mapa, así que hay que seguir los pasos de GEM-15 del [CLAUDE.md](../CLAUDE.md) (`overture.py`, `gem15.py`, `render.py --all` y revisar la cobertura).

- **Ampliar Miraflores:** Larcomar y el malecón hacia Barranco, hasta el Puente de los Suspiros, y la Av. Pardo hacia San Isidro. Ya se amplió al norte hasta la Huaca Pucllana, y Barranco ya tiene su recuadro en `zonas.py`. Hay que cambiar el `bbox`, bajar OSM con margen, agregar los ways del acantilado a la `costa` de la zona en `zonas.py` si cambian y quizás subir `GRID`. El tiempo, la memoria del render y el peso de `tiles/` crecen con el área: el estirón al norte (+45 % de área) subió `tiles/` de ~158 a ~235 MB, y cada `--all` que cambia el dibujo suma eso a `.git`.
- **Centro Histórico** con la Plaza de Armas, la Catedral, el Palacio de Gobierno y los balcones, dibujados a mano en `lugares/` como el Estadio Nacional. Es probablemente lo que más se compartiría.
- **Más íconos a mano.** Ya están la iglesia, el JW Marriott, la Rosa Náutica, la Huaca Pucllana y el Estadio Nacional (ver [datos-osm.md](datos-osm.md#casos-especiales)). Siguen el AC Hotel Lima, el Hilton, las torres altas del malecón (algunas sin nombre en OSM), el Faro de la Marina y el Larcomar si se amplía la zona.
- **Viajar entre zonas en el Metropolitano o la Línea 1.** El minimapa ya salta de una zona a otra. Un «viaje» por la línea las uniría como una sola ciudad en vez de recuadros sueltos.

## Para explorar y compartir

- **Recorrido guiado.** El mapa vuela de un ícono a otro con una frase corta en cada uno. Aprovecha el vuelo a un lugar que ya existe (ver [visor.md](visor.md#lugares-el-buscador-y-la-dirección-de-cada-uno)) y sirve para grabar videos para redes.
- **Vista previa propia para el enlace de cada lugar.** Hoy `…/#huaca-pucllana` se comparte con la portada general: el fragmento no llega al servidor, así que haría falta una página (y una imagen) por lugar.
- **Coleccionables al caminar:** encontrar los gatos del Kennedy y sellar un «pasaporte» en cada lugar icónico de cada zona.
- **Capas de datos:** una capa que pinte cada edificio según su altura o su uso (vivienda, oficinas, comercio). Los datos ya están: la altura de GEM-15 y las etiquetas de OSM de cada edificio en `tiles/scene.json`.

## Antes de crecer más

Estas ideas no se ven, pero bajan el riesgo de cada zona nueva. El detalle está en [pendientes.md](pendientes.md).

- **Semáforos y tráfico más realista:** que los autos paren en las esquinas y que los buses no doblen hacia calles residenciales.
- **Pruebas automáticas:** comprobar que un giro de 360° termina con la imagen idéntica píxel a píxel y armar algunas pruebas con `window.tinyLima`.

# Ideas de novedades

Estas son novedades posibles para Tiny Lima, sin orden de compromiso. Lo que está roto o a medias va en [pendientes.md](pendientes.md). Cuando una idea se haga, pasa a [Hechas](#hechas) con un enlace a donde está documentada.

## Muy limeño y barato (capa viva, sin volver a hacer el render)

Estas ideas van en el visor (`visor/`) y no tocan `tiles/`, así que no hay que volver a correr `render.py` ni `gem15.py`.

- **Ambulantes y el carrito del heladero** en el Parque Kennedy. Se moverían como los gatos que ya existen.
- **Ciclistas en las ciclovías.** OSM ya marca las ciclovías (`highway=cycleway`), como la que va junto al Puente de la Paz, pero el visor no las usa. Bicicletas que vayan solo por ellas, y los domingos en la mañana muchas más en la ciclovía recreativa de la Av. Arequipa, si cae en una zona.
- **Perros y paseadores** en los parques y el malecón, con alguno que lleve seis perros de la correa. Se moverían por los senderos como los peatones que ya van por los parques.
- **Mototaxis en las zonas de las afueras** (Ate, Ancón y las que se sumen, como Carabayllo o Comas), solo por las calles chicas y nunca en Miraflores. Serían un tipo más de móvil en `visor/transito.js`, al revés de los buses: sin entrar a las avenidas grandes.
- **La playa según la estación.** En verano (enero a marzo), sombrillas y bañistas en las playas de la Costa Verde y de Ancón; en invierno, casi vacías y con más surfistas. La fecha ya la sabe `visor/fechas.js` y el clima ya distingue el verano del invierno.
- **Botes frente a Ancón:** botes de pesca y veleros que se mecen en la bahía y salen al amanecer. Irían en el mar que ya dibuja `visor/mar.js`.
- **Más fechas del calendario.** Banderas y escarapelas en Fiestas Patrias y la procesión morada del Señor de los Milagros en octubre. La pieza de fechas ya existe (`visor/fechas.js`, ver [cómo sumar una fiesta](visor.md#fechas-del-calendario)).
- **Cuando juega Perú.** El día de un partido de la selección, camisetas blanquirrojas en los peatones y más gente en los parques a la hora del partido. Sin datos en vivo bastaría una lista de fechas a mano en `visor/fechas.js`, como una fiesta más.
- **Sonido ambiente opcional:** el mar cerca de la costa, el tráfico y el público del estadio cuando hay partido. Debe estar apagado por omisión.

## Datos reales y en tiempo real

La idea es que lo que se mueve en el mapa siga a la ciudad de verdad y no solo a una simulación. Hay dos límites:
- El sitio es estático (Vercel + R2) y no puede llevar claves en el repositorio ni en el navegador. Una fuente que pida clave necesita una función en Vercel que la guarde y haga la consulta. Ya hay una: `api/aviones.py`, que lee la cuenta de OpenSky de variables de entorno y deja la respuesta en la CDN (ver [visor.md](visor.md#aviones)).
- Si la fuente falla o no responde, el visor debe seguir con la simulación de hoy, sin avisos ni huecos.

Lo que se encontró en noviembre de 2026 (falta probar cada fuente desde el navegador). El mar y la garúa ya siguen el clima de [Open-Meteo](https://open-meteo.com/), que sí responde desde el navegador y sin clave (ver [visor.md](visor.md#garúa-y-clima)); su viento queda listo para los parapentes. Los aviones ya son los de verdad, de OpenSky y adsb.lol (ver [Hechas](#hechas)):

- **Tráfico:** [TomTom Traffic Flow](https://developer.tomtom.com/pricing) da la velocidad real por tramo de calle, con una cuota gratis (las cifras de su página no son claras: unos 2 500 pedidos al día o un tope mensual). Pide clave, así que iría por una función de Vercel como la de los aviones. Con la velocidad de cada tramo, los autos irían más lentos o más densos donde de verdad hay atasco.
- **Metropolitano y metro:** no se encontró un feed público en tiempo real. Los operadores mandan su GPS a la ATU, pero la ATU no lo publica. Lo que sí se puede hacer es usar las frecuencias y los horarios publicados: buses que salen cada tantos minutos según la hora, servicios expresos solo en hora punta y nada de noche. Hay que vigilar si la ATU publica un GTFS Realtime.
- **Tráfico típico por hora:** sin tiempo real, la cantidad de autos y buses puede seguir la curva de un día normal de Lima: hora punta en la mañana y en la tarde, calles vacías de madrugada. Es más barato y no falla nunca.

## Más mapa

Todo esto cambia el mapa, así que hay que seguir los pasos de GEM-15 del [CLAUDE.md](../CLAUDE.md) (`overture.py`, `gem15.py`, `render.py --all` y revisar la cobertura).

- **Ampliar Miraflores al noreste:** la Av. Pardo hacia San Isidro. La Av. Pardo ya está dentro del recuadro; lo que falta es tierra adentro, y ahí el recuadro topa al norte con el de San Isidro y al este quedan solo ~300 m hasta el de Surquillo (`zonas.py`). Antes de estirarlo habría que decidir si las zonas vecinas pueden pisarse. El sur ya se amplió (ver [Hechas](#hechas)); el Puente de los Suspiros cae en el recuadro de Barranco.
- **Larcomar a mano.** Ya cae en el recuadro de Miraflores. En OSM son relaciones (multipolígonos); `motor.py` ya acepta fichas de relaciones con la clave `"r<id>"` (`motor.ficha()`, desde el Centro Histórico), así que falta dibujarlo en `lugares/` (ver [datos-osm.md](datos-osm.md#casos-especiales)).
- **Viajar también en la Línea 1** del metro, como ya se viaja en el Metropolitano (ver [visor.md](visor.md#viajar-entre-zonas)): bastaría sumarla en `lineas.py` (otra relación de OSM, con su color y su altura: va elevada) y ver qué zonas dibujadas toca.

## Para explorar y compartir

- **Recorrido guiado.** El mapa vuela de un ícono a otro con una frase corta en cada uno. Aprovecha el vuelo a un lugar que ya existe (ver [visor.md](visor.md#lugares-el-buscador-y-la-dirección-de-cada-uno)) y sirve para grabar videos para redes.
- **Vista previa propia para el enlace de cada lugar.** Hoy `…/#huaca-pucllana` se comparte con la portada general: el fragmento no llega al servidor, así que haría falta una página (y una imagen) por lugar.
- **Coleccionables al caminar:** encontrar los gatos del Kennedy y sellar un «pasaporte» en cada lugar icónico de cada zona.
- **Capas de datos:** una capa que pinte cada edificio según su altura o su uso (vivienda, oficinas, comercio). Los datos ya están: la altura de GEM-15 y las etiquetas de OSM de cada edificio en `tiles/scene.json`.
- **Un día en 10 segundos.** Un video corto que corra la hora del amanecer a la noche, con las luces que se prenden, el tráfico y la garúa, para redes. Partiría de [Sacar una muestra](visor.md#sacar-una-muestra), que hoy saca una sola imagen.
- **«Estoy aquí».** Con permiso de ubicación, el mapa vuela a donde está el visitante si cae dentro de una zona, y si no, a la zona más cercana. La ubicación se usaría solo en el navegador, sin mandarla a ningún lado.
- **Insertar el mapa en otra web:** un `iframe` con una zona, un giro y una hora fijos, sin la interfaz. Serviría para blogs y notas de prensa sobre un distrito.

## Hechas

- **Viajar entre zonas en el Metropolitano** (1 de diciembre de 2026). Se elige una estación en la lista bajo el minimapa o en la ficha de una estación, y un articulado sale de la más cercana, recorre el trazo de verdad de la Vía Expresa y la cámara lo sigue, alejándose sobre la maqueta de fondo entre zona y zona, hasta la otra: de Miraflores al Centro en unos 10 s. `Esc` o `×` se baja. La línea sale de OSM con `lineas.py`. La Línea 1 quedó para después (ver [Más mapa](#más-mapa)). Ver [visor.md](visor.md#viajar-entre-zonas).
- **Centro Histórico** (1 de diciembre de 2026). Alrededor de la Plaza de Armas, en la zona de Breña y Cercado de Lima, se dibujan a mano la Catedral con sus dos torres de chapitel, su portada de piedra y sus cúpulas; el Palacio de Gobierno con su ático, la bandera, las mansardas y la reja del Patio de Honor; y el Palacio Arzobispal, la Municipalidad y el Club de la Unión con sus balcones de cajón. La pileta y los jardines siguen saliendo de OSM. Ver [datos-osm.md](datos-osm.md#casos-especiales).
- **Más íconos a mano** (1 de diciembre de 2026). Se suman el AC Hotel Lima, el Hilton, el Faro de la Marina (OSM no lo trae: cuelga de la plazuela redonda que lo rodea) y doce torres de la primera fila del malecón, con balcones corridos hacia el mar; su altura sigue saliendo de GEM-15. Ver [datos-osm.md](datos-osm.md#casos-especiales). Falta el Larcomar (ver [Más mapa](#más-mapa)).
- **Aviones simulados en el aeropuerto** (21 de noviembre de 2026). Unos pocos aviones inventados, de ámbar para no confundirlos con los de verdad, hacen el ciclo completo por las pistas y calles de rodaje de OSM: salen de su puerta, ruedan, esperan la pista libre, despegan y cruzan todo el mapa; los que llegan aparecen lejos, cruzan el mapa, aterrizan y ruedan a un puesto. Con un clic, su ficha dice que es simulado y si está en puerta, rodando, esperando, despegando, en vuelo o aterrizando. Ver [visor.md](visor.md#aviones-simulados).
- **Ficha de los aviones** (20 de noviembre de 2026). Un clic o un toque en un avión abre su ficha: el vuelo, la aerolínea, la altura real en metros, la velocidad en km/h, si sube o baja, el rumbo y de dónde salen los datos, con un enlace al vuelo en adsb.lol. De dónde viene y a dónde va queda listo pero apagado, por la licencia de adsbdb (ver [pendientes.md](pendientes.md#limitaciones-conocidas)). Se rehace cada segundo y se cierra sola cuando el avión se va. Ver [visor.md](visor.md#aviones).
- **El aeropuerto Jorge Chávez** (2026-11-20). Una zona más, en el Callao: las dos pistas con sus números y marcas, las calles de rodaje, las plataformas con los puestos de los aviones, y las terminales vieja y nueva. Es la única zona que no es un distrito de Lima. Ver [arquitectura.md](arquitectura.md#zonas) y [datos-osm.md](datos-osm.md#el-aeropuerto).
- **Maqueta de fondo de toda Lima** (noviembre de 2026). Entre zona y zona ya no queda negro: debajo va toda Lima Metropolitana en grueso y en colores apagados, con el mar, los ríos, los parques, las avenidas, los cerros con relieve y las manzanas como bloques bajos con alturas de GEM-15. Se ve solo donde no hay zona, y se bajan solo los cuadros en pantalla, después del arranque. Ver [visor.md](visor.md#maqueta-de-fondo).
- **Fechas del calendario: Navidad y Año Nuevo** (noviembre de 2026). En diciembre hay un árbol de Navidad en el Parque Kennedy, luces de colores en los árboles de los parques y Papá Noel cruzando el mapa. La noche del 31, de las 22:00 a las 2:00, hay fuegos artificiales sobre la Costa Verde. Se prenden solos según la fecha del dispositivo, o con `&fecha=`. Ver [visor.md](visor.md#fechas-del-calendario).
- **Aviones de verdad** (noviembre de 2026). Los aviones que llegan o salen del Jorge Chávez pasan sobre el mapa con su posición real, a una altura achicada, con las luces de noche. OpenSky no responde a otro dominio (CORS) y sobre Lima casi siempre devuelve la lista vacía, así que una función de Vercel (`api/aviones.py`) le pregunta a OpenSky y, si no hay nada, a adsb.lol. Ver [visor.md](visor.md#aviones).
- **Ampliar Miraflores al sur** (noviembre de 2026). El mapa llega hasta el borde de Barranco: se suman el malecón y la playa al sur de Larcomar y la Quebrada de Armendáriz con el Puente de la Paz: 2.2 × 3.6 km, +24 % de área. Ver [datos-osm.md](datos-osm.md#zona) y [proyeccion.md](proyeccion.md#la-quebrada-de-armendáriz).
- **Parapentes sobre el malecón** (noviembre de 2026). Seis parapentes planean de día sobre el acantilado de Miraflores. Ver [visor.md](visor.md#capa-viva-animación).
- **Garúa y cielo «panza de burro»** (noviembre de 2026). Hay velo gris, neblina en el acantilado y llovizna que se inclina con el viento. Se elige con los botones Real, Sol y Garúa o con la tecla `G`. Ver [visor.md](visor.md#garúa-y-clima).
- **Mar y clima con Open-Meteo** (noviembre de 2026). La garúa y el mar siguen el clima real, sin clave. Si Open-Meteo no responde, se simulan según la fecha. Ver [visor.md](visor.md#garúa-y-clima).
- **Pruebas automáticas** (noviembre de 2026). `python pruebas/correr.py` abre el visor en Chrome sin ventana y corre 11 pruebas con `window.tinyLima`. Una de ellas comprueba que 8 giros de ida y 8 de vuelta dejan la imagen idéntica píxel a píxel. Ver [visor.md](visor.md#pruebas-automáticas).
- **Semáforos y tráfico más realista** (noviembre de 2026). Hay 154 semáforos con sus postes en los cruces de avenidas y pares donde una calle chica llega a una avenida. Los buses ya no doblan hacia calles residenciales. Ver [visor.md](visor.md#semáforos-y-pares).
- **Combis y micros** (noviembre de 2026). 35 combis, coasters y micros recorren 23 rutas fijas (11 vehículos y 7 rutas en Miraflores) con los colores de su ruta y paran un rato en las esquinas. Las rutas son simuladas, porque OSM no trae las de verdad. Ver [visor.md](visor.md#capa-viva-animación).

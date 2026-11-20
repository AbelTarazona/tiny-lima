# Pendientes

Lo que está roto o a medias. Las novedades que se podrían agregar están en [ideas.md](ideas.md).

## Limitaciones conocidas

- **Alturas estimadas**: ~90 % de los edificios no tiene altura en OSM. Ahora la toman de GEM-15, que se equivoca por ~8 m en promedio y deja bajas las torres de más de 50 m. Ver [datos-osm.md](datos-osm.md#gem-15).
- **Polígono del Parque Kennedy**: en OSM incluye una franja de calle, así que al seleccionarlo se resalta un pedazo de pista.
- **Terreno simplificado**: la Costa Verde es un solo nivel plano (`LOW_Z = −55 m`) y la cara del acantilado tiene un perfil fijo. En la realidad la altura del acantilado varía (≈ 50–75 m). Las quebradas de la Bajada Balta y de Armendáriz se tallan a mano (abajo); otras ondas del borde no se modelan.
- **Quebrada de la Bajada Balta**: se talla a mano con los ways de OSM, no con el DTM. La pista baja con pendiente pareja por distancia recorrida, los taludes son de 45° y los muros junto a edificios de 3:1, así que la forma es aproximada. Los pilares son ilustrativos (cada ~22 m), los edificios de la meseta no echan sombra dentro de la zanja, y en la boca, al pie del acantilado, se ve de lado la pared opuesta de la quebrada.
- **Quebrada de Armendáriz** (ver [proyeccion.md](proyeccion.md#la-quebrada-de-armendáriz)):
  - Sus lados son los taludes genéricos de 45°, no los del DTM, y el borde de la boca son 5 puntos puestos a mano con el DTM de GEM-15 porque el acantilado de OSM corta la meseta ahí.
  - La ciclovía 1427250043 va junto al Puente de la Paz sin `bridge` en OSM, así que no es puente: baja como una línea roja al fondo de la quebrada.
  - Cerca de la boca hay senderos de OSM que se dibujan rectos por la cara del acantilado.
- **Zanja de la Vía Expresa**: tiene fondo fijo a −7 m en todo el largo (la real varía), las calzadas del fondo van sin rayas de carril y los muros siguen la grilla de 1 m, así que el borde sale en escalera. Las veredas que corren entre las calzadas bajan al fondo aunque en la realidad algunas sean pasarelas.
- **Bajadas**: la altura de las pistas que bajan se interpola sobre el grafo de calles. Donde OSM no une bien una bajada con la meseta o con el Circuito de Playas, el tramo puede quedar con una pendiente rara.
- **Mar**: es un dibujo (degradado, olas y espuma calculadas con la distancia a la costa), no batimetría real. Las olas animadas y los sitios de los surfistas tampoco siguen las rompientes reales: salen de la forma de la costa y de las playas con `sport=surfing` en OSM. La esquina suroeste del mapa es casi todo mar.
- **Parapentes**: no siguen el viento real (siempre vuelan igual, aunque en la realidad dependen de la brisa del mar) y aparecen ya en el aire a su hora y desaparecen a la hora de aterrizar, sin despegue ni aterrizaje. El borde del acantilado sale del terreno simplificado, no del real. No echan sombra ni tienen ficha. Visto desde el lado del mar, un parapente que está mar afuera del borde se dibuja delante de la cara del acantilado (es la vista isométrica).
- **Pestaña oculta**: los cuadros solo cuentan como listos cuando `img.decode()` termina. Con la pestaña o el panel oculto, el navegador puede dejar `decode()` pendiente hasta que se vuelva a ver, así que con el panel oculto el mapa no avanza. Al volver a mostrarse sigue normal. Por eso la página `pruebas/` necesita una pestaña visible (con el panel oculto marca las pruebas como «no se pudo correr»); sin ventana, se corren con `python pruebas/correr.py`, que usa Chrome o Edge en modo headless (ver [visor.md](visor.md#pruebas-automáticas)).
- **Pruebas automáticas** (ver [visor.md](visor.md#pruebas-automáticas)): son pocas y de humo. No comparan contra imágenes guardadas (el giro de 360° compara la vista consigo misma), así que un cambio que dibuje mal pero igual en todas las vistas pasa. Solo se corrieron en Chrome sin ventana en Windows, no en Firefox ni Safari.
- **Garúa y clima** (ver [visor.md](visor.md#garúa-y-clima)):
  - Las sombras del sol vienen dibujadas en los cuadros del mapa, así que bajo la panza de burro siguen ahí. El velo las apaga, pero no las quita.
  - Open-Meteo casi nunca marca llovizna en Lima, así que la garúa fina sale de una regla propia: cielo muy cerrado y humedad sobre 88 %. Puede salir garúa cuando no la hay o faltar cuando sí.
  - El pronóstico es de una celda de unos kilómetros y el oleaje de un punto mar adentro (−12.125, −77.125), no de las rompientes de Miraflores. La dirección de las olas se guarda pero no se usa: las crestas siguen llegando de frente a la costa.
  - Cuando el oleaje cambia, los surfistas que sobran desaparecen y los que faltan aparecen en el agua, sin salir ni entrar por la playa.
  - Una mancha de neblina se tapa o no según su centro: si un edificio tapa solo una parte, se dibuja entera encima.
  - No se comparó píxel a píxel el velo de `snapshot()` y de la muestra con el de la pantalla (las pruebas se hicieron con el panel oculto, donde `snapshot()` no termina). Por el código, los dos lo pintan siempre (de día y de noche) sobre un lienzo del tamaño de la pantalla, así que el degradado debería calzar.
  - Open-Meteo es gratis solo para uso no comercial. Si Tiny Lima pasa a ser comercial, hay que tomar su plan pagado o cambiar de fuente.
  - No se midió en un teléfono de verdad: el velo es un `div` a pantalla completa que el navegador compone en cada cuadro, y la garúa son hasta 420 trazos.
- **Sacar una muestra** (ver [visor.md](visor.md#sacar-una-muestra)):
  - El menú de compartir no se probó en un teléfono de verdad: solo con `navigator.share` simulado (compartir, cancelar y fallar). Safari pide que `share()` salga de un toque reciente. La tarjeta tarda unos cientos de ms en armarse, así que puede caducar y caer en «NotAllowedError»: en ese caso se baja el PNG en vez de compartir. Habría que medirlo en iOS y, si pasa, armar la tarjeta antes (al abrir la ficha) o pedir un segundo toque.
  - `ctx.filter` (el color de la maqueta), `ctx.fontStretch` y `ctx.letterSpacing` no existen en todos los navegadores (no se probó en Safari ni en iOS). Donde falten, la tarjeta sale sin el color de la maqueta, que está prendida por omisión, con la ciudad de ancho normal y los datos sin espaciado.
  - La tarjeta copia los píxeles de la pantalla. Con un zoom no entero, el visor ya los dibujó reescalados, y eso pasa tal cual: solo el agrandado de la tarjeta es entero y sin suavizado.
  - No lleva el desenfoque de la maqueta (tapa justo lo que se quiere mostrar) ni nada de la interfaz, ni la ficha.
  - Si la pantalla es muy ancha (más de 2 560 px del lienzo), el recorte toma solo 2 560 px alrededor de lo elegido (si se ve) o del centro, y se pierden los costados.
  - La historia (9:16) deja la franja 250 px por encima del pie para que no la tapen los botones de Instagram. Es un margen aproximado: no se probó subiendo una historia de verdad, y otras redes tapan otras zonas.
  - En una pantalla baja la historia recorta poco mapa y lo agranda mucho: en una ventana de 700 × 360, solo 360 × 640 px del lienzo, × 3. Se ve menos que en un teléfono.
- **Combis y micros** (ver [visor.md](visor.md#capa-viva-animación)):
  - Las rutas son simuladas: en los datos del mapa no hay relaciones `route=bus` de OSM. Son caminos creíbles por las avenidas, no las rutas reales, y ni el código ni el nombre son los de una empresa.
  - Cada ruta va en un solo sentido, de un borde del mapa a otro, y vuelve a entrar por el mismo comienzo: no hay viaje de vuelta. Cada zona del mapa tiene sus propias rutas, y sus vehículos se quedan quietos mientras esa zona no se ve, como los demás.
  - Las paradas son al azar en las esquinas, no donde la gente las pide de verdad, y nadie sube ni baja: solo se abre la puerta. La puerta es un hueco oscuro en el costado derecho, así que en las vistas que muestran el lado izquierdo no se ve.
  - Paran en su carril. Los de atrás esperan, no las pasan, y nadie se cierra para recoger gente como en la realidad.
  - No tienen ficha al hacer click ni letrero con la ruta.
  - En la tercera zona del mapa (`bboxes[2]`) no sale ninguna ruta, así que no hay combis.
  - La prueba `combis` solo mira las de Miraflores (11 de 40). Las de las otras zonas se revisaron una vez a mano, con 4 min de `step(0.1)` en cada una: 0 trabados, 0 en rojo y ninguna fuera de su ruta.
  - Una corrida de la prueba `semaforos`, mientras se hacían, falló con 1 auto que «ya no alcanzaba a frenar». Después se corrieron `semaforos` y `combis` 10 veces seguidas y pasaron las 20, con 0: no se pudo repetir, pero puede ser una prueba que falla de vez en cuando.
- **Semáforos y tráfico** (ver [visor.md](visor.md#semáforos-y-pares)):
  - Los semáforos y los pares salen del grafo de calles, no de OSM: hay semáforo donde se cruzan dos avenidas con nombre, aunque en la realidad no lo haya, y falta donde una avenida cruza una calle chica que sí lo tiene. También salen en las rotondas (Óvalo Gutiérrez, Plaza Centroamérica), que en la realidad se manejan distinto.
  - Dentro del cruce nadie mira a nadie: dos autos de grupos distintos no se cruzan porque las luces no les dan paso a la vez, pero el que dobla no cede el paso a los peatones ni al que viene de frente, y uno que pasó en amarillo puede seguir en el cruce cuando el otro grupo ya tiene verde.
  - Los tiempos son fijos y al azar por semáforo: no hay olas verdes ni cambian con la hora.
  - El pare es simple: espera 1 s, mira si viene alguien por la avenida a menos de 25 m y, a los 8 s, sale aunque venga.
  - El tope para dar a un auto por trabado subió a 75 s. Un auto que de verdad se trabe tarda más en reaparecer.
  - La línea de parada queda a 8 m del nodo como mucho, así que en un cruce muy ancho el auto puede parar dentro de la calzada que cruza. Un auto que dobla hacia una entrada cuando ya está pasada la línea no mira esa luz.
  - Los buses no entran a calles chicas, pero en una avenida de un sentido que acaba en calles chicas no pueden dar la vuelta: salen del mapa y aparecen en otra avenida.
  - El Metropolitano no mira los semáforos.
  - Postes: algunas entradas no tienen poste porque no hubo sitio libre cerca (la luz igual funciona). En una vía de calzadas separadas el poste puede quedar a la izquierda, en medio, sin que se dibuje la berma. Con el dibujo de lejos no se dibujan, y con menos de 6 px por metro se prueba si se tapan solo en un punto, así que un poste tapado a medias se ve entero o no se ve. No tienen ficha ni se pueden seleccionar.
  - Los postes solo se miraron de día: no se comprobó cómo se leen las luces bajo el tinte de la noche. No llevan resplandor de noche: las piletas se dibujan otra vez en `#beam`, encima del tinte, y los postes no.
  - No se midió en un teléfono de verdad ni con el panel visible (solo el tiempo de JavaScript de `paint`, ver [visor.md](visor.md#rendimiento-medido)).

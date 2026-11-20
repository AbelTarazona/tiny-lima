# Pendientes e ideas

## Limitaciones conocidas

- **Alturas estimadas**: ~90 % de los edificios no tiene altura en OSM. Ahora la toman de GEM-15, que se equivoca por ~8 m en promedio y deja bajas las torres de más de 50 m. Ver [datos-osm.md](datos-osm.md#gem-15).
- **Buses en calles residenciales**: en algunas intersecciones un bus puede doblar hacia una calle residencial porque el grafo no restringe por tipo de vía al doblar.
- **Polígono del Parque Kennedy**: en OSM incluye una franja de calle, así que al seleccionarlo se resalta un pedazo de pista.
- **Prueba de giro completo**: después de agregar la capa viva no se volvió a comprobar que un giro de 360° termine con la imagen idéntica píxel a píxel.
- **Terreno simplificado**: la Costa Verde es un solo nivel plano (`LOW_Z = −55 m`) y la cara del acantilado tiene un perfil fijo. En la realidad la altura del acantilado varía (≈ 50–75 m) y hay quebradas, como la de Armendáriz, que no se modelan.
- **Quebrada de la Bajada Balta**: se talla a mano con los ways de OSM, no con el DTM. La pista baja con pendiente pareja por distancia recorrida, los taludes son de 45° y los muros junto a edificios de 3:1, así que la forma es aproximada. Los pilares son ilustrativos (cada ~22 m), los edificios de la meseta no echan sombra dentro de la zanja, y en la boca, al pie del acantilado, se ve de lado la pared opuesta de la quebrada.
- **Zanja de la Vía Expresa**: tiene fondo fijo a −7 m en todo el largo (la real varía), las calzadas del fondo van sin rayas de carril y los muros siguen la grilla de 1 m, así que el borde sale en escalera. Las veredas que corren entre las calzadas bajan al fondo aunque en la realidad algunas sean pasarelas.
- **Bajadas**: la altura de las pistas que bajan se interpola sobre el grafo de calles. Donde OSM no une bien una bajada con la meseta o con el Circuito de Playas, el tramo puede quedar con una pendiente rara.
- **Mar**: es un dibujo (degradado, olas y espuma calculadas con la distancia a la costa), no batimetría real. Las olas animadas y los sitios de los surfistas tampoco siguen las rompientes reales: salen de la forma de la costa y de las playas con `sport=surfing` en OSM. La esquina suroeste del mapa es casi todo mar.
- **Pestaña oculta**: los cuadros solo cuentan como listos cuando `img.decode()` termina. Con la pestaña o el panel oculto, el navegador puede dejar `decode()` pendiente hasta que se vuelva a ver, así que en pruebas automáticas con el panel oculto el mapa no avanza. Al volver a mostrarse sigue normal.
- **Sin tests automáticos**: las pruebas se hicieron a mano con `window.tinyLima`.
- **Sacar una muestra** (ver [visor.md](visor.md#sacar-una-muestra)):
  - El menú de compartir no se probó en un teléfono de verdad: solo con `navigator.share` simulado (compartir, cancelar y fallar). Safari pide que `share()` salga de un toque reciente. La tarjeta tarda unos cientos de ms en armarse, así que puede caducar y caer en «NotAllowedError»: en ese caso se baja el PNG en vez de compartir. Habría que medirlo en iOS y, si pasa, armar la tarjeta antes (al abrir la ficha) o pedir un segundo toque.
  - `ctx.filter` (el color de la maqueta), `ctx.fontStretch` y `ctx.letterSpacing` no existen en todos los navegadores (no se probó en Safari ni en iOS). Donde falten, la tarjeta sale sin el color de la maqueta, que está prendida por omisión, con la ciudad de ancho normal y los datos sin espaciado.
  - La tarjeta copia los píxeles de la pantalla. Con un zoom no entero, el visor ya los dibujó reescalados, y eso pasa tal cual: solo el agrandado de la tarjeta es entero y sin suavizado.
  - No lleva el desenfoque de la maqueta (tapa justo lo que se quiere mostrar) ni nada de la interfaz, ni la ficha.
  - Si la pantalla es muy ancha (más de 2 560 px del lienzo), el recorte toma solo 2 560 px alrededor de lo elegido (si se ve) o del centro, y se pierden los costados.
  - La historia (9:16) deja la franja 250 px por encima del pie para que no la tapen los botones de Instagram. Es un margen aproximado: no se probó subiendo una historia de verdad, y otras redes tapan otras zonas.
  - En una pantalla baja la historia recorta poco mapa y lo agranda mucho: en una ventana de 700 × 360, solo 360 × 640 px del lienzo, × 3. Se ve menos que en un teléfono.

## Ideas para seguir

Las novedades más grandes (clima, fechas, recorridos, zonas nuevas) están en [ideas.md](ideas.md).

- Seguir ampliando la zona (Larcomar y el malecón hacia Barranco, la Av. Pardo hacia San Isidro). Ya se amplió al norte hasta la Huaca Pucllana. Para eso hay que cambiar el `BBOX`, bajar OSM con margen, correr `gem15.py`, agregar los ways del acantilado a la `costa` de la zona en `zonas.py` si cambian y quizás subir `GRID`. El tiempo, la memoria del render y el peso de `tiles/` crecen con el área del mapa: el estirón al norte (+45 % de área) subió `tiles/` de ~158 a ~235 MB, y cada `--all` que cambia el dibujo suma eso a `.git`.
- Seguir haciendo a mano los edificios icónicos. Ya están la iglesia, el JW Marriott, la Rosa Náutica y la Huaca Pucllana (ver [datos-osm.md](datos-osm.md#casos-especiales)). Siguen, por ejemplo, el AC Hotel Lima, el Hilton y las torres altas del malecón (algunas sin nombre en OSM), y el Larcomar si se amplía la zona.
- Una vista previa propia para el enlace de cada lugar. Hoy `…/#huaca-pucllana` se comparte con la portada general: el fragmento no llega al servidor, así que haría falta una página (y una imagen) por lugar.
- Hacer el semáforo y el tráfico más realistas (detenerse en las esquinas).
- Publicarlo en un hosting estático (ver [operacion.md](operacion.md#publicar)).

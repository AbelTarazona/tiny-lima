# Posts para X

Las dos imágenes son de 1600×900 (16:9, X no las recorta). X cuenta cada emoji como 2 caracteres; los conteos de abajo ya lo consideran.

## Versión 1: «Me sumo al trend» (~274 de 280)

Imagen: `social/post_x.png`. Se regenera con `python social/make_post.py . social/post_x.png`.

Me sumo al trend de los Tiny 🏙️

Les presento Tiny Lima: Miraflores en pixel art isométrico, del Parque Kennedy a la Costa Verde.

Sin IA redibujando cuadros: todo se dibuja por código desde OpenStreetMap. 8 vistas, clic en cada edificio y autos, buses, peatones… y gatos 🐈

## Versión 2: más distritos y mejores edificios (~261 de 280)

Imagen: `social/post_x_v2.png` (sin «$0 en IA», con «Lo que viene: más distritos y edificios con más detalle»). Se regenera con `python social/make_post_v2.py . social/post_x_v2.png`.

Me sumo al trend de los Tiny: les presento Tiny Lima 🏙️

La ciudad en pixel art isométrico, dibujada por código desde OpenStreetMap.

Empecé por Miraflores. Lo que viene: unir más distritos y mejorar los edificios con más detalle.

¿Qué distrito debería seguir?

## Versión 3: tablero de distritos

Imagen: `social/post_x_v3.png`. Miraflores es la primera pieza (render real), rodeada de los distritos vecinos en alambre con «próximamente» y el contador «Distrito 01 / 43» (la provincia de Lima tiene 43 distritos). Se regenera con `python social/make_post_v3.py . social/post_x_v3.png`.

Post final, con web y hashtags (~271 de 280; X cuenta cualquier enlace como 23):

Me sumo al trend de los Tiny 🧩

Tiny Lima, distrito 1 de 43: Miraflores en pixel art isométrico, hecho con código y OpenStreetMap.

Lo que viene: más distritos y edificios con más detalle. ¿Cuál debería seguir?

👉 tinylima.com

#pixelart #Lima #OpenStreetMap

Alternativa sin enlace en el post principal (X suele mostrar menos los posts con enlaces): quitar la línea 👉 y responder en el hilo con «Pruébalo aquí 👉 tinylima.com». Así hay espacio para sumar #Miraflores.

## Respuesta en hilo (opcional, sirve para todas)

Inspirado en tinylasvegas.com, pero con otro método: en vez de pedirle a una IA que redibuje cada cuadro, render.py genera todo desde OSM.

Así los cuadros calzan perfecto y el mapa sale igual cada vez que se regenera.

Datos © colaboradores de OpenStreetMap

## Texto alternativo de la imagen

Mapa isométrico en pixel art de Miraflores, Lima: miles de edificios, el acantilado, la Costa Verde y el mar, con un recuadro ampliado del Parque Kennedy. A la izquierda dice «Tiny Lima».

## Marca nueva: «Testigo» (~252 de 280)

Imagen: `social/post_x_marca.png` (1600×900). Se regenera con `python social/make_post_marca.py`: toma de `marca.py` las letras, el color y el testigo, así que si cambia la marca, se vuelve a correr. Sin signos de exclamación, como pide el tono de la marca (docs/design-system.md).

Tiny Lima estrena marca: Testigo, como la muestra de suelo que saca un geólogo.

No se dibuja a mano. Sale de tres datos de la ciudad:
· la cota (83 m) da la forma del nombre
· el piso altitudinal (Chala), el color
· el mapa, el símbolo

#buildinpublic

Alternativa más corta (~223):

Tiny Lima ya tiene marca. Se llama Testigo y no la dibujé: la cota de la ciudad da la forma del nombre, el piso altitudinal da el color y el mapa da el símbolo.

Muestra 01 de 43: Miraflores, 83 m.

#buildinpublic #pixelart

Respuesta en hilo (~243; adelanta Cusco, quitar esa parte si todavía no se quiere anunciar):

Si mañana sumo una ciudad más alta, como Cusco (≈ 3 400 m), el mismo código le da otra marca: letras más angostas y altas, el color del piso Quechua y una columna de testigo más larga.

Ciudades enteras, tamaño muestra. tinylima.com

Texto alternativo de la imagen: Lámina de la marca Tiny Lima sobre fondo negro. Arriba, el logotipo: «tiny» en píxeles celestes y «LIMA» en mayúsculas anchas color crema, con el lema «Ciudades enteras, tamaño muestra.». Debajo, tres reglas: 83 m da la forma del nombre, Chala da el color y el mapa da el símbolo. A la derecha, el símbolo: el mapa de Miraflores en pixel art sobre una columna de tierra. Al pie, una tira de papel con «tinylima.com» y «Muestra 01 / 43 · Miraflores · 83 m».

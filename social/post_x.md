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

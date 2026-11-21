# Marca y design system

La marca se llama **Testigo**. Un testigo es el cilindro de suelo que saca un geólogo para ver de qué está hecho un lugar, y también quien estuvo ahí y puede contarlo. Cada ciudad del proyecto (tinylima.com, tinycusco.com y las que vengan) es un testigo: una muestra chica y exacta de una ciudad entera. La interfaz es el laboratorio que la guarda: oscura, de esquinas casi rectas, con la ficha en papel como la etiqueta que cuelga de la muestra.

La marca no se dibuja a mano: sale de tres datos de la ciudad.

| Dato | Qué decide | Regla |
|---|---|---|
| La cota (metros sobre el mar) | La forma del nombre | Cuanto más alta la ciudad, más angostas y más altas las letras |
| El piso altitudinal | El color de acento | Uno de los ocho pisos de Pulgar Vidal, según la cota y el lado de los Andes |
| El mapa | El símbolo | El render de la ciudad reducido, como tapa de una columna de testigo |

[`marca.py`](../marca.py) aplica las tres reglas: lee [`marca/ciudades.json`](../marca/ciudades.json), escribe los iconos, el logotipo, la portada y `marca.json` en `marca/<ciudad>/` y rellena en [`index.html`](../index.html) los bloques marcados con `marca:…`. Lo que es igual en todas las ciudades vive como variables CSS en el bloque `:root` de `index.html`. La lámina con la que se aprobó la marca está en [`marca/testigo.html`](../marca/testigo.html) (con el servidor local: `http://127.0.0.1:8642/marca/testigo.html`). Es anterior a la regla de la cota: ahí Lima figura con ≈ 79 m, y lo que vale es lo que dice `ciudades.json` (83 m); las tres direcciones anteriores, en [`marca/propuesta.html`](../marca/propuesta.html).

## Marca

| Elemento | Definición |
|---|---|
| Nombre | **Tiny Lima**, en dos palabras. Al escribirlo en un texto va así, sin estilo. Como logotipo: «tiny» en minúsculas, en píxeles (`--f-px`) y del color del piso; «LIMA» en mayúsculas, en crema (`--ink`), con el ancho y el cuerpo que le da su cota |
| Símbolo | El mapa de la ciudad reducido a 16 o 32 px de ancho, sobre una columna rayada: una fila por tramo de cota, del color del piso que toca a esa altura, y abajo el basamento (`#4a3427`). En Lima la columna es corta y toda del color de la Chala; en Cusco será alta y de varias franjas |
| Lema | «Ciudades enteras, tamaño muestra.» |
| Subtítulo | «Muestra 01 / 43 · Miraflores · 83 m»: número de muestra, lugar y cota |
| Logotipo | `marca/<ciudad>/logotipo.svg`: el nombre en trazos, sin fuentes que cargar, para usarlo fuera del visor. «tiny» en el color del piso y la ciudad en crema: va sobre fondo oscuro |
| Portada | `marca/<ciudad>/portada.png`, 1200 × 630: la imagen que sale al compartir el enlace (`og:image`). El nombre arriba a la izquierda, el lema abajo, el testigo a la derecha y al pie una tira de papel con el dominio y el `pie` de la ciudad en `ciudades.json` («Lima, distrito por distrito»; sin él, el subtítulo de la muestra) |
| Tono | El de una ficha de laboratorio: corto, exacto y honesto con lo que no se sabe. Sin signos de exclamación. Ejemplos: «≈ 24 m, más o menos 8», «GEM-15, no una cinta métrica», «La muestra llegó incompleta: faltan 3 cuadros.» |

El símbolo no se redibuja ni se recolorea a mano: si cambia el mapa, se vuelve a correr `marca.py`. Se muestra siempre con `image-rendering: pixelated` y a múltiplos enteros de su tamaño.

### La cota

La cota de una ciudad es el terreno (DTM de GEM-15) en el punto donde abre su visor. En Lima es el Parque Kennedy: 82.6 m, que se redondea a **83 m** (`kennedy_dtm` en `out/gem15/resumen.json`, que escribe `gem15.py`). Va en `marca/ciudades.json` junto con su fuente.

Con `t = min(cota, 4000) / 4000`:

| Qué | Fórmula | Lima (83 m) | Cusco (≈ 3 400 m) |
|---|---|---|---|
| Ancho de la letra (eje `wdth` de Anybody) | `150 − 100 · t` | 147.9 | ≈ 65 |
| Cuerpo del nombre | `u · (1 + 1.5 · t)` | u × 1.031 | ≈ u × 2.3 |

`u` es el cuerpo que tendría una ciudad al nivel del mar, y lo fija cada lugar donde va el nombre (`--u`: 24 px en el letrero, 40 px en el arranque). «tiny» mide siempre lo mismo (`--tiny`), así que al poner dos ciudades juntas lo único que cambia es cuánto se estira el nombre.

**El nombre cede.** Si no cabe donde va (un teléfono, una ciudad alta o de nombre largo), se achica `u` hasta que quepa. La forma no se toca: el ancho de la letra y la proporción del cuerpo son de la cota; lo único libre es la unidad. En el visor lo hace `letrero()`, hasta el 40 % de la unidad como mucho (mide el nombre contra los botones de arriba y contra el ancho de la pantalla en el arranque, y vuelve a medir al cambiar el tamaño, al cambiar de ancho el botón de la hora y cuando llegan las fuentes); en la portada, `nombre_compuesto()` de `marca.py`, que lo detiene antes del testigo.

### Los pisos

| Piso | Cota (vertiente del Pacífico) | Color | Contraste sobre el panel |
|---|---|---|---|
| Chala | 0 – 500 m | `#8ec5d6` | 9.5 |
| Yunga | 500 – 2 300 m | `#e9a13b` | 8.2 |
| Quechua | 2 300 – 3 500 m | `#e8704c` | 5.9 |
| Suni | 3 500 – 4 000 m | `#d96aa0` | 5.6 |
| Puna | 4 000 – 4 800 m | `#d9c56a` | 10.4 |
| Janca | más de 4 800 m | `#f1f5f8` | 16.4 |
| Omagua | 0 – 400 m, lado amazónico | `#1fae8f` | 6.4 |
| Rupa-Rupa | 400 – 1 000 m, lado amazónico | `#9bd04e` | 9.8 |

Del lado amazónico la pila empieza en Omagua y Rupa-Rupa y sigue igual desde la Yunga. Los ocho pasan de 4.5:1 sobre `--panel-solid`; `marca.py` se detiene si el acento de una ciudad nueva no llega.

### Sumar una ciudad

1. Agregar su entrada en `marca/ciudades.json`: nombre, dominio, cota y su fuente, vertiente (`pacifico` o `amazonia`), número de muestra, lugar y el render del que sale el símbolo. Si el dominio redirige a otra dirección (tinylima.com lleva a `www.tinylima.com`), esa va en `sitio`: es la que se declara como canónica. Si el visor tiene más zonas (`zonas.py`), cada una lleva en `zonas` su número de muestra, su lugar y su cota, con el mismo slug: es el subtítulo que muestra el letrero al mirarla. Una zona que no es uno de los 43 distritos, como el aeropuerto en el Callao, va sin número: su muestra es «fuera de serie» («Muestra fuera de serie · Aeropuerto Jorge Chávez, Callao · 19 m»). Una zona sin entrada en `zonas` muestra el subtítulo de la zona con entrada más cercana.
2. Correr `python marca.py`. Escribe `marca/<ciudad>/` (`favicon-16.png`, `favicon-32.png`, `icono-180.png`, `icono-192.png`, `icono-512.png`, `simbolo.png`, `logotipo.svg`, `portada.png`, `app.webmanifest`, `marca.json`). El logotipo y la portada necesitan `pip install fonttools brotli`, para leer las letras de `marca/fonts/`; sin ellos el script avisa y hace todo lo demás.
3. En el `index.html` de esa ciudad, `"visor"` de `ciudades.json` dice qué ciudad rellena los bloques `marca:head`, `marca:fuentes`, `marca:ciudad`, `marca:arranque` y `marca:letrero`. Lo que está entre esas marcas no se edita a mano.

`python marca.py --check` no escribe nada y termina con error si `index.html` no está al día.

## Color

| Variable | Valor | Uso |
|---|---|---|
| `--bg` | `#0e0d13` | Fondo detrás del mapa. Es el negro que traen pintado los cuadros (lo fija `render.py`): no se cambia desde aquí |
| `--bg-2` | `#22212c` | Centro del degradado del arranque |
| `--panel` | `rgba(23, 22, 31, .94)` | Fondo de paneles y botones sobre el mapa |
| `--panel-solid` | `#17161f` | Lo mismo, opaco (diálogo de ayuda) |
| `--ink` | `#ece8de` | Texto e iconos principales |
| `--dim` | `#a7a3b3` | Texto secundario, etiquetas y botones apagados |
| `--border` | `#75718a` | Borde de paneles, botones y teclas |
| `--line` | `#363442` | Separadores dentro de un panel (solo decorativos) |
| `--accent` | `#8ec5d6` en Lima | El color del piso: «tiny», estado activo, hover, barra de carga y selección en el mapa. Lo escribe `marca.py` |
| `--accent-rgb` | `142, 197, 214` en Lima | El mismo color en componentes, para que el lienzo pinte la selección con transparencia |
| `--press` | acento al 20 % | Capa de pulsado |
| `--foco` | `#b9a2ff` | Anillo de foco del teclado. No es de ningún piso, para que se distinga del acento en cualquier ciudad |
| `--hover` | `rgba(236, 232, 222, .08)` | Capa de hover |
| `--papel`, `--papel-2` | `#ebe5d4`, `#d8d1bd` | Papel de la ficha y su tono más oscuro (ojal) |
| `--tinta`, `--tinta-2` | `#16141b`, `#55505f` | Texto principal y secundario sobre papel |
| `--foco-papel` | `#4b2fb8` | Anillo de foco sobre papel |

Los neutros tiran apenas a violeta, igual que el negro del mapa, para que el acento de cualquier piso (frío o cálido) se lea encima sin pelearse.

**De noche** (cuando la luz del mapa pasa de la mitad, clase `noche` en `<body>`) el panel baja un punto (`--panel: rgba(16, 15, 22, .95)`, `--panel-solid: #100f16`) y el papel de la ficha también, para no deslumbrar (`--papel: #d8d1bd`, `--papel-2: #c4bca6`). La clase la pone `applyHour()` junto con el icono de sol o luna del botón de la hora.

Contraste (WCAG 2.x). La segunda columna es el peor caso real: el panel al 94 % sobre un mapa blanco.

| Color | Sobre `#17161f` | Panel sobre blanco | Panel de noche sobre blanco |
|---|---|---|---|
| `--ink` | 14.7 | 12.6 | 14.0 |
| `--dim` | 7.3 | 6.2 | 6.9 |
| `--accent` (Chala) | 9.5 | 8.1 | 9.0 |
| `--foco` | 8.3 | 7.1 | 7.9 |
| `--border` | 3.8 | 3.3 | 3.7 |

| Sobre papel | De día (`#ebe5d4`) | De noche (`#d8d1bd`) |
|---|---|---|
| `--tinta` | 14.5 | 12.0 |
| `--tinta-2` | 6.2 | 5.1 |
| `--foco-papel` | 7.0 | 5.7 |

Todo el texto pasa de 4.5 (AA) y los bordes y anillos de 3:1, también en el peor caso.

## Tipografía

| Variable | Pila | Uso |
|---|---|---|
| `--f-marca` | `Anybody, "Arial Black", "Segoe UI Black", system-ui, sans-serif` | El nombre de la ciudad (peso 800, mayúsculas, `wdth` según la cota, interlínea .74) y los títulos de la ficha y de la ayuda (peso 800, mayúsculas, `wdth` 110) |
| `--f-px` | `Tiny5, ui-monospace, "Cascadia Mono", Consolas, monospace` | Solo «tiny». Dibuja sobre una rejilla de 8 píxeles por cuerpo, así que solo se usa en múltiplos de 8 (16, 24, 32 px): en cualquier otro tamaño los píxeles salen borrosos |
| `--f-mono` | `"Martian Mono", ui-monospace, "Cascadia Mono", Consolas, monospace` | Etiquetas en mayúsculas (500, `letter-spacing: .06em`), todo el texto de la ficha, el contador del arranque, teclas y código. Va fija en el ancho 87.5 (`MONO_WDTH`): de fábrica viene en 112.5, el más ancho |
| `--f-ui` | `Geist, system-ui, -apple-system, "Segoe UI", sans-serif` | Botones (600) y texto corrido (400) |

Las cuatro tienen licencia OFL y están alojadas en el repositorio, en [`marca/fonts/`](../marca/fonts/): el visor no carga fuentes de terceros, para no depender de ellos ni enviarles datos de los visitantes. Cada archivo lleva solo lo que el visor usa (latín hasta Extendido-A y la puntuación de la interfaz) y, de cada eje, un valor fijo o el tramo que hace falta. El aviso de copyright y la licencia viajan dentro de cada archivo (tabla `name`); el texto completo de la OFL no está copiado en el repositorio.

| Archivo | Ejes que conserva | Peso |
|---|---|---|
| `anybody.woff2` | `wdth` 50 – 150; `wght` fijo en 800 | 35 KB |
| `geist.woff2` | `wght` 400 – 700 | 26 KB |
| `martian-mono.woff2` | `wght` 400 – 800; `wdth` fijo en 87.5 | 19 KB |
| `tiny5.woff2` | ninguno | 4 KB |

`marca.py` escribe sus `@font-face` con `font-display: swap` en el bloque `marca:fuentes`, y un `preload` para las dos del nombre (Anybody y Tiny5), que ya se ven en el arranque. Cada dirección lleva `?v=` con un resumen del contenido, para que el navegador no use un archivo viejo si la fuente cambia. Mientras llegan se ven las de reserva: Arial Black en el nombre, que no tiene eje de ancho, y la monoespaciada del sistema.

Para rehacerlas (otro eje, más caracteres, una versión nueva): bajar los TTF variables de las cuatro familias de [github.com/google/fonts](https://github.com/google/fonts) (carpetas `ofl/anybody`, `ofl/tiny5`, `ofl/martianmono` y `ofl/geist`) a una carpeta y correr `python marca.py --fuentes CARPETA` (necesita `pip install fonttools brotli`). Qué se conserva está en `FUENTES` y `LATIN`, en `marca.py`. Del mismo TTF sale siempre el mismo archivo, byte por byte.

De esos mismos archivos saca `marca.py` el logotipo en trazos y la portada: coloca cada letra con los avances y el kerning de la fuente (Anybody aprieta «MA» en LIMA), como lo hace el navegador, así que el nombre mide lo mismo en el SVG, en la portada y en el visor. A Anybody y a Martian Mono les faltan el espacio fino y la prima (U+2009 y U+2032); en la portada se cambian por el espacio y el apóstrofo (`SUPLENTES`).

Escala: `--fs-xs` 11 px (ficha, créditos, teclas), `--fs-s` 13 px (ayuda, panel de la hora), `--fs-m` 14 px (botones y texto base), `--fs-l` 17 px (título de la ayuda), `--fs-xl` 22 px (sin uso por ahora). Las etiquetas (`.tag`, los `dt` de la ficha, el contador) van a 10 px. El título de la ficha, a 15 px. El nombre no usa la escala: su cuerpo es `--u` por el factor de la cota.

## Espaciado, radios y sombra

| Variable | Valor | Uso |
|---|---|---|
| `--s1` … `--s4` | 4, 8, 12, 16 px | Separaciones. Entre botones vecinos: `--s2` |
| `--m` | 16 px (12 px hasta 600 px de ancho) | Margen al borde de la pantalla |
| `--et`, `--er`, `--eb`, `--el` | `max(--m, env(safe-area-inset-*))` | Margen real de cada borde: respeta la muesca y la barra de gestos |
| `--r` | 4 px | Radio de paneles |
| `--r-s` | 3 px | Radio de botones, grupos, teclas y del crédito |
| `--tap` | 44 px | Lado mínimo de todo lo que se toca |
| `--tiny` | 24 px en el letrero (16 px hasta 600 px); 32 px en el arranque (24 px hasta 600 px) | Cuerpo de «tiny», igual en todas las ciudades. Siempre un múltiplo de 8 |
| `--sh` | `0 6px 20px rgba(0, 0, 0, .4)` | Única sombra de los paneles. La ficha usa `drop-shadow` porque su esquina está cortada |

Las esquinas son casi rectas a propósito: es instrumental de laboratorio, no una app de consumo. Los paneles no usan `backdrop-filter`: debajo hay lienzos que se repintan en cada cuadro y el desenfoque costaría en cada uno.

## Estados

| Estado | Cómo se ve | Selector |
|---|---|---|
| Reposo | Fondo `--panel`, borde `--border`, texto `--ink` | `.btn` |
| Hover | Borde `--accent` y capa `--hover`. Solo con puntero (`@media (hover: hover)`), para que no se quede pegado al tocar | `.btn:hover` |
| Foco de teclado | Anillo de 2 px en `--foco`, separado 2 px (hacia dentro en los grupos) | `:focus-visible` |
| Pulsado | Capa `--press` | `.btn:active` |
| Activo | Raya de 3 px en `--accent` por debajo, como la franja de un testigo; borde e icono en `--accent` | `[aria-pressed="true"]`, `[aria-expanded="true"]` |
| Apagado | Texto e icono en `--dim`. En la columna de herramientas (`.tools`, el botón de caminar) se queda en `--ink`: ahí no apaga nada de lo que se ve, es una herramienta más | `[aria-pressed="false"]` |
| Deshabilitado | Texto `--dim`, icono al 45 %, sin hover ni cursor de mano | `[aria-disabled="true"]`, `:disabled` |

El estado activo nunca depende solo del color: lleva la raya, y el botón lo declara con `aria-pressed` o `aria-expanded`. Los botones de zoom usan `aria-disabled` en vez de `disabled` al llegar al tope para no perder el foco del teclado.

**Selección en el mapa**: relleno suave y contorno en el acento, con un filo oscuro (`rgba(14, 13, 19, .62)`) por debajo del contorno para que se lea sobre techos claros a pleno día. El filo lo pinta `filo()` en `visor/lienzos.js`.

## Componentes

- **Nombre** (`.wm`): `<i>tiny</i><b>Lima</b>`. Quien lo usa fija `--u`; el ancho y el factor de la cota vienen de `--wm-wdth` y `--wm-k`. Si no cabe, `letrero()` le baja `--u` (ver [La cota](#la-cota)).
- **Botón** (`.btn`): 44 px de alto, icono de 20 px más texto. `.btn.ico` es cuadrado, solo con icono, y lleva siempre `aria-label` y `title` con el atajo.
- **Grupo de botones** (`.grp`, `.grp.v` en vertical): un solo marco con separadores `--line`. Se usa para acciones opuestas (girar a un lado y al otro, acercar y alejar) y para los modos de la hora y del clima. Lleva `role="group"` y `aria-label`.
- **Panel** (`.panel`): fondo, borde, radio `--r` y sombra. Base del letrero, el panel de la hora, el de la muestra y el aviso.
- **Letrero** (`.sign`): el nombre y, debajo, el subtítulo como etiqueta. Lo escribe `marca.py`.
- **Ficha** (`.card`): la etiqueta que cuelga del testigo. Papel (`--papel`), esquina superior izquierda cortada, un ojal, título en `--f-marca` con una línea punteada debajo y los datos en `--f-mono`, con el nombre del dato en mayúsculas chicas. Dentro de la ficha las variables de color se redefinen a tinta sobre papel (`--ink`, `--dim`, `--accent`, `--foco`), así lo que va adentro se adapta solo. Una altura que no viene de OSM se escribe con su margen («≈ 24 m, más o menos 8») y una fila **Fuente** que dice de dónde sale. El botón de cerrar es de 44 px. Va siempre 8 px encima del crédito, cuyo alto se mide al abrirla y se guarda en `--credh` (el crédito ocupa una, dos o tres líneas según el ancho). Hasta 600 px ocupa todo el ancho y las herramientas suben encima de ella.
- **Arranque** (`.arranque`): pantalla completa que se ve al abrir, mientras llega el mapa. El símbolo a 96 × 60 px, el nombre con `--u` de 40 px (32 px hasta 600 px de ancho), el lema en `--dim`, una barra de 168 × 3 px y un contador: «Extrayendo el testigo · 41 de 83 m». La barra y el contador no son una animación: avanzan con los cuadros de la primera vista que ya llegaron, de 0 a la cota de la ciudad (`avance()`). Fondo: degradado radial de `--bg-2` al centro a `--bg` en los bordes, para que al desvanecerse empalme con el negro del mapa. Es igual de día y de noche, porque sale antes de que el mapa tenga hora. Va en el propio HTML, con el símbolo en línea (`data:`), y no espera a las fuentes: sale con las de reserva y cambia a las de la marca cuando llegan (las dos del nombre van con `preload`). Lleva `role="status"`; la barra, `role="img"` con el nombre «Cargando el mapa»; el contador, `aria-hidden`. Lo escribe `marca.py`.
- **Aviso** (`.aviso`): al centro y con borde `--ink` cuando no hay mapa; abajo al centro, con borde normal, cuando solo faltan algunas imágenes (`.leve`): «La muestra llegó incompleta: faltan 3 cuadros.» Siempre con el botón **Reintentar**.
- **Palanca** (`.joy`, `#joy`): un círculo de 112 px con borde de 2 px y, al centro, una perilla de 46 px en `--accent` que sigue al pulgar. Solo se ve caminando y en pantallas táctiles (`any-pointer: coarse`), abajo a la izquierda, encima del crédito; con una ficha abierta va encima de ella hasta 600 px de ancho y a su costado en pantallas más anchas. El aviso leve sube para no quedar debajo. Lleva `aria-hidden`: con teclado se camina con las flechas.
- **Etiqueta** (`.tag`): 10 px en `--f-mono`, peso 500, mayúsculas, color `--dim`.
- **Tecla** (`kbd`): para los atajos en la ayuda.
- **Diálogo de ayuda** (`dialog.ayuda`): modal nativo; el navegador atrapa el foco, lo devuelve al cerrar y cierra con `Esc`.
- **Buscador** (`dialog.ayuda.busca`): el mismo recuadro de la ayuda, pegado arriba (`--arriba`) para que la lista crezca hacia abajo y sin relleno propio. Tres partes:
  - **Cabecera** (`.bcab`): lupa en `--dim`, el campo y el botón de cerrar. El campo no tiene borde: el foco se marca con una raya `--foco` de 2 px bajo toda la cabecera (`:focus-within`). Texto en `--f-ui` a 16 px exactos, porque con menos iOS acerca la página al enfocar.
  - **Accesos por tipo** (`.bchips`): botones `.btn` normales, solo mientras el campo está vacío.
  - **Lista** (`ul[role="listbox"]`): filas de 44 px como mínimo, el nombre en 600 y debajo el tipo y la dirección en `--dim` a `--fs-xs`, los dos cortados con puntos suspensivos. La fila activa lleva fondo `--hover` y una raya `--accent` de 3 px a la izquierda (la misma idea del botón encendido: nunca solo el color). Al pie, una etiqueta `.tag` con la cuenta, que se anuncia (`aria-live`).

  Hasta 600 px de ancho no pasa del 54 % del alto, para que el teclado del teléfono no tape la lista.
- **Enlace de la ficha** (`.card .enl`): un botón con cara de enlace, en la tinta de la ficha y subrayado, al lado de «Ver en OpenStreetMap». Al copiar dice «Enlace copiado» 1.8 s.
- **Botón de la muestra** (`#muestrab`): `.btn.ico` entre la lupa y la casa. El icono es un testigo (un bloque isométrico) dentro de las cuatro esquinas de un encuadre, que van al 55 %. Abre el panel de la muestra (`aria-expanded`). Mientras arma la tarjeta lleva `aria-busy="true"`: cursor de espera e icono al 45 %, como deshabilitado pero sin perder el foco.
- **Panel de la muestra** (`#muestras`, `.ui.panel.muestras`): a la izquierda del botón, con el pie a su altura, 19 rem de ancho como mucho y 12 px de relleno. Arriba la etiqueta «Muestra de lo que se ve» (`.tag`); después un `.grp` con los tres formatos, botones altos (76 px) de igual ancho con un rectángulo de la proporción (24 px, trazo 1.8), el nombre y la proporción en Martian Mono 500 de 10 px y `--dim` («3:2», «4:5», «9:16»); el elegido con `aria-pressed`. Abajo, el botón ancho para sacarla, con el icono de bajar y «Descargar», o el de compartir y «Compartir» en una pantalla táctil que puede compartir archivos.
- **Tarjeta de la muestra** (la imagen que sale del botón, ver [visor.md](visor.md#sacar-una-muestra)): la composición de la [portada](#portada) bajo un recorte del mapa. Una banda `--bg` con el nombre («tiny» en Tiny5 y `--accent`, la ciudad en Anybody 800 y `--ink`, con su `--wm-wdth` y `--wm-k`), y a la derecha lo elegido en Anybody 800 semiexpandida (como el título de la ficha) y una línea de datos en Martian Mono 500 con 6 % de espaciado, mayúsculas y `--dim`. Debajo, la tira de papel (`--papel`, `--tinta`; de noche la de la ficha nocturna) con Martian Mono 600: la dirección a la izquierda y el subtítulo del letrero a la derecha, o en dos filas si no caben. Las medidas van en unidades de `W / 600` redondeado; en una tarjeta de 1200 px el pie queda a 21 px, como en la portada. El ancho de la ciudad no es exacto: el lienzo solo acepta las palabras clave de `font-stretch`, así que `wdth` 147.9 sale como `extra-expanded` (150). En la historia (9:16) la franja es la misma pero va encima del mapa, que llena toda la tarjeta, con su borde de abajo a 250 px del pie, fuera de lo que tapan los botones de la red.
- **Crédito** (`.credit`): «© OpenStreetMap» va siempre visible en la esquina, con fondo propio para que se lea sobre cualquier parte del mapa, y al lado un enlace «Créditos» a [`/about`](../about/index.html#creditos), donde está la atribución completa (OSM, GEM-15 y Overture). La ayuda (`?`) también la trae.

### Iconos

SVG en línea, cuadrícula de 24, solo trazo: `stroke-width: 2.1`, extremos y uniones redondos, color `currentColor` (clase `ic`). Se dibujan a 20 px. No se usan caracteres como ⟲ o ⌂, que cambian de forma según la fuente del sistema.

Los iconos de la página (pestaña, pantalla de inicio del teléfono) son el símbolo, en `marca/<ciudad>/`: `favicon-16.png` y `favicon-32.png` sin fondo; `icono-180.png`, `icono-192.png` e `icono-512.png` sobre `--bg`. Los dos últimos son los del manifiesto (`app.webmanifest`, con el que el navegador ofrece instalar el visor): nombre «Tiny Lima», pantalla completa sin barra del navegador (`standalone`) y `--bg` como color de fondo y de la barra. No hay icono `maskable`: el símbolo llega casi a los bordes y un recorte circular le comería las esquinas.

### Portada

`marca/<ciudad>/portada.png` es la imagen de `og:image` (con `twitter:card` en `summary_large_image`); `marca.py` pone en el bloque `marca:head`, cuando el archivo existe, `og:image` con su tipo, ancho y alto (leídos del PNG) y su texto alternativo, y las `twitter:*` (título, descripción, imagen y texto alternativo) además de `twitter:card`. El título de la pestaña, de `og:title` y de `twitter:title` es «Tiny Lima · Lima en pixel art isométrico» (nombre de la marca y de la ciudad; el lugar de la muestra queda para el subtítulo). El texto alternativo de la portada es «Tiny Lima: Lima en pixel art isométrico.» seguido del lema; `og:site_name` es el nombre corto y `og:locale` es `es_PE`. Se dibuja al doble (2400 × 1260) y se reduce a la mitad, con «tiny» a 88 px y el testigo a 5 px por píxel para que los dos caigan en píxeles enteros. Fondo `--bg`; el nombre con `u` de 112 px, que cede si llega al testigo; el lema en Geist 500 a 38 px, en `--ink`; la tira del pie en `--papel` con Martian Mono 600 a 21 px en `--tinta`: el dominio a la izquierda y el subtítulo a la derecha. La dirección de la imagen es absoluta y sale de `sitio` en `ciudades.json` (o de `dominio`, si no hay `sitio`); la misma va en `og:url`, en `<link rel="canonical">` y en los datos para buscadores (`application/ld+json`, un `WebSite` con nombre, dirección, descripción e idioma). En la tira de la portada se sigue leyendo el dominio corto.

## Disposición

| Zona | Contenido |
|---|---|
| Arriba a la izquierda | Letrero: nombre y subtítulo |
| Arriba a la derecha | Animación, Maqueta y la hora (abre su panel debajo, con la hora y el clima: Real, Sol o Garúa, y una etiqueta `.tag` que dice de dónde viene el clima) |
| Abajo a la derecha | Brújula, girar, zoom, buscar, sacar una muestra (abre su panel a la izquierda), caminar, inicio y ayuda, en columna |
| Arriba al centro | El buscador, cuando se abre |
| Abajo a la izquierda | Ficha del lugar elegido y, debajo, el crédito. Caminando en pantalla táctil, la palanca encima de los dos |

Hasta 600 px de ancho los botones de arriba quedan solo con icono (la hora conserva los números), el letrero pierde el subtítulo y el nombre baja a `--u` 19 px y «tiny» a 16 px (`--u` 15 px hasta 350 px). Si la pantalla es baja (teléfono echado), la columna de herramientas se parte en dos; a 320 × 568 con la ficha abierta, en tres.

Entre 600 px y el ancho en que el letrero entero deja de caber junto a los botones con texto (≈ 715 px en Lima; depende del largo del subtítulo y de la hora que muestre el botón), `letrero()` quita el subtítulo (clase `corto`) antes de tocar el nombre: primero se va lo que menos falta hace.

Una ciudad alta tiene el nombre más angosto pero más alto, y una de nombre largo, más ancho. Si aun sin subtítulo no cabe, el nombre cede, pero no por debajo del 40 % de su `--u`: más chico ya no se lee, y a partir de ahí sí se montaría sobre los botones. Lo que hay que mirar antes de publicar un visor nuevo es cuánto cede a 375 y 320 px de ancho. Medido con las letras de verdad (Cusco y Arequipa simuladas sobre el visor de Lima):

| Ciudad | `--u` a 375 px | `--u` a 320 px |
|---|---|---|
| Lima (83 m, 4 letras) | 19 px, sin ceder | 15 px, sin ceder |
| Cusco (≈ 3 400 m, 5 letras) | 19 px, sin ceder | ≈ 11.7 px |
| Arequipa (≈ 2 335 m, 8 letras) | ≈ 11.3 px | ≈ 6.7 px |

Arequipa a 320 px queda al 44 % de su unidad, casi en el tope y en el límite de lo legible. Pendiente para cuando llegue una ciudad de ocho letras o más: una variante del letrero en dos líneas («tiny» arriba, el nombre abajo) para pantallas angostas.

## Accesibilidad

- **Contraste**: texto a 4.5:1 o más contra el panel y contra el papel; ver las tablas de arriba.
- **Foco visible** en todo lo interactivo, con un color (`--foco`, `--foco-papel` en la ficha) que no se usa para ningún otro estado ni es de ningún piso.
- **Área táctil**: 44 × 44 px como mínimo en todos los botones, incluido cerrar; el deslizador de la hora tiene 44 px de alto.
- **Teclado**: mover, girar, acercar, la hora y todos los botones tienen atajo o se alcanzan con `Tab`. Los lugares con nombre se eligen con el buscador (`/`); un edificio sin nombre sigue siendo solo con puntero (limitación conocida). La lista está en [visor.md](visor.md#interfaz-y-controles) y en la ayuda del propio visor (`?`).
- **Movimiento**: con `prefers-reduced-motion: reduce` la animación del mapa arranca apagada y la interfaz no usa transiciones: la pantalla de arranque se quita de golpe y su barra avanza a saltos. Sin esa preferencia, el arranque se desvanece en 420 ms (160 ms si el mapa ya estaba en caché).
- **Gestos**: girar el mapa es solo con un toque (botones de giro) o con teclado (`Q` / `E`); no hay giro con dos dedos. El pellizco para acercar tiene la alternativa de los botones `+` / `−` y de la rueda.
- **Nombres**: el letrero es un `<h1>` con `aria-label="Tiny Lima"`, para que el lector no lea «tiny» y «LIMA» por separado. Cada botón de icono tiene `aria-label`; los iconos llevan `aria-hidden`. El botón de la hora anuncia «Hora del mapa: Día 15:00».
- **Zoom del navegador y muesca**: los márgenes usan `env(safe-area-inset-*)`.

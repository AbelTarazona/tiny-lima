# Marca y design system

La marca de Tiny Lima es la dirección **Costa Verde**: azul marino del Pacífico de noche, celeste del mar de día y amarillo de sol. La interfaz es un marco discreto alrededor del mapa, que es lo que tiene que verse.

Los valores viven como variables CSS al inicio de [`index.html`](../index.html) (bloque `:root`). Este documento explica qué significa cada una y cómo usarla. Las tres direcciones que se compararon antes de elegir están en [`marca/propuesta.html`](../marca/propuesta.html) (se abre con el servidor local: `http://127.0.0.1:8642/marca/propuesta.html`).

## Marca

| Elemento | Definición |
|---|---|
| Nombre | **Tiny Lima**, siempre en dos palabras. «Tiny» en crema (`--ink`) y «Lima» en celeste (`--accent`) |
| Símbolo | Un cubo isométrico de tres caras: `#8fd3fa` arriba, `#58b9f0` a la izquierda, `#2a7fb8` a la derecha. Va a la izquierda del nombre y solo como icono cuando no hay espacio |
| Lema | «Lima en miniatura, dibujada por código.» |
| Subtítulo | «Distrito 01 / 43 · Miraflores» (cambia con cada distrito que se sume) |
| Tono | Claro y preciso. Frases cortas, en español neutro, sin signos de exclamación. Ejemplo: «Algunas imágenes del mapa no cargaron.» |

El símbolo no se deforma, no se gira y no cambia de colores. Sobre fondos claros el nombre va entero en `#0b1730` con «Lima» en `#2a7fb8`.

## Color

| Variable | Valor | Uso |
|---|---|---|
| `--bg` | `#0e0d13` | Fondo detrás del mapa. Es el negro que traen pintado los cuadros (lo fija `render.py`): no se cambia desde aquí |
| `--panel` | `rgba(11, 23, 48, .92)` | Fondo de paneles y botones sobre el mapa |
| `--panel-solid` | `#0b1730` | Lo mismo, opaco (diálogo de ayuda) |
| `--ink` | `#f5f2eb` | Texto e iconos principales |
| `--dim` | `#a6b8d0` | Texto secundario y botones apagados |
| `--border` | `#4a6fa8` | Borde de paneles, botones y teclas |
| `--line` | `#2a4672` | Separadores dentro de un panel (solo decorativos) |
| `--accent` | `#58b9f0` | Celeste: estado activo, enlaces, hover, selección en el mapa |
| `--accent-rgb` | `88, 185, 240` | El mismo celeste en componentes, para que el lienzo pinte la selección con transparencia |
| `--sun` | `#fac846` | Amarillo: etiquetas, anillo de foco y borde del aviso grave. No se usa para estados activos |
| `--hover` | `rgba(245, 242, 235, .08)` | Capa de hover |
| `--press` | `rgba(88, 185, 240, .2)` | Capa de pulsado y de activo |

**De noche** (cuando la luz del mapa pasa de la mitad, clase `noche` en `<body>`) el panel baja un punto: `--panel: rgba(8, 18, 38, .94)` y `--panel-solid: #081226`. El resto no cambia. La clase la pone `applyHour()` junto con el icono de sol o luna del botón de la hora.

Contraste contra el panel (WCAG 2.x). La segunda columna es el peor caso real: el panel al 92 % sobre un mapa blanco.

| Color | Sobre `#0b1730` | Panel sobre blanco | Panel de noche sobre blanco |
|---|---|---|---|
| `--ink` | 15.9 | 12.9 | 14.5 |
| `--dim` | 8.8 | 7.1 | 8.0 |
| `--accent` | 8.2 | 6.6 | 7.4 |
| `--sun` | 11.4 | 9.2 | 10.4 |
| `--border` | 3.5 | 2.8 | 3.2 |

Todo el texto pasa de 4.5 (AA), y casi todo de 7 (AAA). El borde cumple 3:1 salvo en el peor caso (2.8); ahí el botón se sigue distinguiendo porque su fondo oscuro contrasta con el mapa claro.

## Tipografía

| Variable | Pila | Uso |
|---|---|---|
| `--f-ui` | `Figtree, system-ui, -apple-system, "Segoe UI", sans-serif` | Nombre (peso 800, `letter-spacing: -.02em`), títulos (700–800), botones (600) y texto (400) |
| `--f-mono` | `"JetBrains Mono", ui-monospace, "Cascadia Mono", Consolas, monospace` | Etiquetas en mayúsculas (700, `letter-spacing: .08em`), teclas y código |

Figtree y JetBrains Mono tienen licencia OFL. **Todavía no están alojadas en el repositorio**: el visor no carga fuentes externas, así que quien no las tenga instaladas ve la fuente del sistema (Segoe UI y Cascadia Mono o Consolas en Windows). Para que todos vean la tipografía de la marca hay que guardar los `.woff2` en `marca/fonts/` y declararlos con `@font-face` y `font-display: swap`; el visor no enlaza a Google Fonts (la página de propuesta sí, solo para comparar) para no depender de terceros ni enviarles datos de los visitantes.

Escala: `--fs-xs` 11 px (etiquetas, créditos, teclas), `--fs-s` 13 px (texto de ficha y ayuda), `--fs-m` 14 px (botones y texto base), `--fs-l` 17 px (título de ficha), `--fs-xl` 22 px (nombre y título de la ayuda; 19 px el nombre en pantallas angostas).

## Espaciado, radios y sombra

| Variable | Valor | Uso |
|---|---|---|
| `--s1` … `--s4` | 4, 8, 12, 16 px | Separaciones. Entre botones vecinos: `--s2` |
| `--m` | 16 px (12 px hasta 600 px de ancho) | Margen al borde de la pantalla |
| `--et`, `--er`, `--eb`, `--el` | `max(--m, env(safe-area-inset-*))` | Margen real de cada borde: respeta la muesca y la barra de gestos |
| `--r` | 12 px | Radio de paneles |
| `--r-s` | 9 px | Radio de botones, grupos y del crédito |
| `--tap` | 44 px | Lado mínimo de todo lo que se toca |
| `--sh` | `0 6px 20px rgba(0, 0, 0, .35)` | Única sombra |

Los paneles no usan `backdrop-filter`: debajo hay lienzos que se repintan en cada cuadro y el desenfoque costaría en cada uno.

## Estados

| Estado | Cómo se ve | Selector |
|---|---|---|
| Reposo | Fondo `--panel`, borde `--border`, texto `--ink` | `.btn` |
| Hover | Borde `--accent` y capa `--hover`. Solo con puntero (`@media (hover: hover)`), para que no se quede pegado al tocar | `.btn:hover` |
| Foco de teclado | Anillo de 2 px en `--sun`, separado 2 px (hacia dentro en los grupos) | `:focus-visible` |
| Pulsado | Capa `--press` | `.btn:active` |
| Activo | Capa `--press`, borde `--accent` e icono en `--accent` | `[aria-pressed="true"]`, `[aria-expanded="true"]` |
| Apagado | Texto e icono en `--dim` | `[aria-pressed="false"]` |
| Deshabilitado | Texto `--dim`, icono al 45 %, sin hover ni cursor de mano | `[aria-disabled="true"]`, `:disabled` |

El estado activo nunca depende solo del color: cambia también el fondo, y el botón lo declara con `aria-pressed` o `aria-expanded`. Los botones de zoom usan `aria-disabled` en vez de `disabled` al llegar al tope para no perder el foco del teclado.

## Componentes

- **Botón** (`.btn`): 44 px de alto, icono de 20 px más texto. `.btn.ico` es cuadrado, solo con icono, y lleva siempre `aria-label` y `title` con el atajo.
- **Grupo de botones** (`.grp`, `.grp.v` en vertical): un solo marco con separadores `--line`. Se usa para acciones opuestas (girar a un lado y al otro, acercar y alejar) y para los modos de la hora. Lleva `role="group"` y `aria-label`.
- **Panel** (`.panel`): fondo, borde, radio `--r` y sombra. Base del letrero, la ficha, el panel de la hora y el aviso.
- **Ficha** (`.card`): etiqueta, título, lista de datos y enlaces. El botón de cerrar es de 44 px. Hasta 600 px de ancho ocupa todo el ancho y las herramientas suben encima de ella.
- **Arranque** (`.arranque`): pantalla completa que se ve al abrir, mientras llega el mapa. Símbolo de 72 px (60 px hasta 600 px de ancho), nombre a 34 px (30 px) en peso 800, lema en `--dim` y una barra de 112 × 3 px en `--line` con un tramo `--accent` que va y viene. Fondo: degradado radial de `--panel-solid` (`#0b1730`) al centro a `--bg` en los bordes, para que al desvanecerse empalme con el negro del mapa. Es igual de día y de noche, porque sale antes de que el mapa tenga hora. Va en HTML y CSS en línea, sin imágenes, y con la fuente del sistema si Figtree no está instalada. Lleva `role="status"`; la barra, `role="img"` con el nombre «Cargando el mapa».
- **Aviso** (`.aviso`): al centro y con borde `--sun` cuando no hay mapa; abajo al centro, con borde normal, cuando solo faltan algunas imágenes (`.leve`). Siempre con el botón **Reintentar**.
- **Etiqueta** (`.tag`): 11 px en `--f-mono`, mayúsculas, color `--sun` (o `--dim` en el subtítulo del letrero).
- **Tecla** (`kbd`): para los atajos en la ayuda.
- **Diálogo de ayuda** (`dialog.ayuda`): modal nativo; el navegador atrapa el foco, lo devuelve al cerrar y cierra con `Esc`.
- **Crédito** (`.credit`): la atribución de OpenStreetMap y GEM-15 va siempre visible, con fondo propio para que se lea sobre cualquier parte del mapa.

### Iconos

SVG en línea, cuadrícula de 24, solo trazo: `stroke-width: 2.1`, extremos y uniones redondos, color `currentColor` (clase `ic`). Se dibujan a 20 px. No se usan caracteres como ⟲ o ⌂, que cambian de forma según la fuente del sistema.

## Disposición

| Zona | Contenido |
|---|---|
| Arriba a la izquierda | Letrero: símbolo, nombre y subtítulo |
| Arriba a la derecha | Animación, Maqueta y la hora (abre su panel debajo) |
| Abajo a la derecha | Brújula, girar, zoom, inicio y ayuda, en columna |
| Abajo a la izquierda | Ficha del lugar elegido y, debajo, el crédito |

Hasta 600 px de ancho los botones de arriba quedan solo con icono (la hora conserva los números) y el letrero pierde el subtítulo. Si la pantalla es baja (teléfono echado), la columna de herramientas se parte en dos.

## Accesibilidad

- **Contraste**: texto a 4.5:1 o más contra el panel; ver la tabla de arriba.
- **Foco visible** en todo lo interactivo, con un color (`--sun`) que no se usa para ningún otro estado.
- **Área táctil**: 44 × 44 px como mínimo en todos los botones, incluido cerrar; el deslizador de la hora tiene 44 px de alto.
- **Teclado**: mover, girar, acercar, la hora y todos los botones tienen atajo o se alcanzan con `Tab`. Elegir un edificio sigue siendo solo con puntero (limitación conocida); la lista está en [visor.md](visor.md#interfaz-y-controles) y en la ayuda del propio visor (`?`).
- **Movimiento**: con `prefers-reduced-motion: reduce` la animación del mapa arranca apagada y la interfaz no usa transiciones: la pantalla de arranque se quita de golpe y su barra queda quieta. Sin esa preferencia, el arranque se desvanece en 420 ms (160 ms si el mapa ya estaba en caché).
- **Gestos**: girar con dos dedos tiene siempre alternativa de un solo toque (botones de giro) y de teclado (`Q` / `E`).
- **Nombres**: cada botón de icono tiene `aria-label`; los iconos llevan `aria-hidden`. El botón de la hora anuncia «Hora del mapa: Día 15:00».
- **Zoom del navegador y muesca**: los márgenes usan `env(safe-area-inset-*)`.

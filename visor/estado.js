// Estado que comparten los modulos del visor. Un modulo no puede reasignar lo que importa, asi que cada
// valor se lee importandolo (el import siempre ve el valor actual) y se cambia con su funcion.
// Por ahora esta solo lo que cruza entre index.html y visor/; el resto pasa aca cuando se mude su seccion.

// pixeles del lienzo por px de CSS (en celular, a lo mas 2): lo fija resize()
export let dpr = 1;
export function setDpr(v) { dpr = v; }

// px de imagen por metro en el suelo y en altura, de scene.json (S y SZ)
export let ISO_S = 1.5, ISO_SZ = 1.25;
export function setEscala(s, sz) { ISO_S = s; ISO_SZ = sz; }

// dos niveles de suelo: la meseta (z = 0) y la Costa Verde abajo (z = LOW_Z)
export let LOW_Z = 0;
export function setLowZ(z) { LOW_Z = z; }

// por debajo de TINY_PPM pixeles por metro los moviles se dibujan simplificados (ver hiddenTiny)
export let TINY_PPM = 0.9;
export function setTinyPpm(v) { TINY_PPM = v; }

// la animacion prendida; arranca apagada si el sistema pide menos movimiento
export let animOn = !matchMedia("(prefers-reduced-motion: reduce)").matches;
export function setAnimOn(on) { animOn = on; }

// lo seleccionado: { kind, item } o null
export let sel = null;
export function setSel(s) { sel = s; }

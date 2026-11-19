// Estado que comparten los modulos del visor. Un modulo no puede reasignar lo que importa, asi que cada
// valor se lee importandolo (el import siempre ve el valor actual) y se cambia con su funcion.
// Esta solo lo que cruza entre index.html y visor/, o entre dos modulos; el resto pasa aca cuando se mude su seccion.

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

// pantalla tactil: ahi la capa viva va a 30 cuadros por segundo (LIVE_MS entre uno y otro)
export const TACTIL = matchMedia("(pointer: coarse)").matches, LIVE_MS = 1000 / 30;
// cuando se pinto la capa viva por ultima vez (0: que se pinte en el proximo cuadro)
export let lastLive = 0;
export function setLastLive(t) { lastLive = t; }

// el giro en curso: { h0, h1, t0, dur, born, arc } o null. No confundir con animOn (la vida de la capa viva)
export let anim = null;
export function setAnimGiro(a) { anim = a; }
// rumbo que llevan dos dedos mientras giran el mapa (null si no hay gesto de giro)
export let free = null;
export function setFree(h) { free = h; }
// el vuelo de la camara hacia un lugar: { x0, y0, z0, x1, y1, z1, k, u, t0, dur } o null
export let vuelo = null;
export function setVuelo(f) { vuelo = f; }
// lo ultimo que se pinto en el fondo: { v: la vista, T: su transformacion en el lienzo } o null si todavia nada
export let shown = null;
export function setShown(s) { shown = s; }

// scene.json ya unido con las zonas (null hasta que llega)
export let scene = null;
export function setScene(sc) { scene = sc; }
// contorno de la meseta de Miraflores (null si la escena no trae terreno)
export let PLAT = null;
export function setPlat(p) { PLAT = p; }
// estaciones del Metropolitano
export let metroSt = [];
export function setMetroSt(m) { metroSt = m; }

// la vista elegida (una de las del manifiesto): la que se ve cuando el mapa no esta girando
export let cur = null;
export function setCur(v) { cur = v; }

// Lo que se dibuja en cada fiesta del calendario (las fechas estan en visor/fechas.js): Navidad
// (visor/navidad.js) y Ano Nuevo (visor/fuegos.js). Es una capa mas de live(), despues de la noche y la
// garua, asi lo que brilla queda encima del tinte. Para sumar una fiesta: su linea en fechas.js, su modulo y
// una linea en drawFiestas. Ver docs/visor.md#fechas-del-calendario.
import { fiestasEn } from "./fechas.js";
import { hour, lightAt } from "./noche.js";
import { animOn } from "./estado.js";
import { $, fctx } from "./lienzos.js";
import { setupNavidad, drawNavidad, navidadInfo, setNavidadOn, moverNavidad } from "./navidad.js";
import { setupFuegos, drawFuegos, fuegosInfo, moverFuegos } from "./fuegos.js";

const bctx = $("beam").getContext("2d");
let activas = {}, ultimo = 0;
// las fiestas de hoy, vistas desde cualquier modulo (el arbol del Kennedy pregunta en cada cuadro)
export const hoy = () => activas;

export function setupFiestas(sc) {
  activas = fiestasEn(hour);
  // drawMovers dibuja el arbol antes que drawFiestas: que pregunte la fecha de este cuadro, no la del anterior
  setNavidadOn(() => fiestasEn(hour).navidad !== undefined);
  setupNavidad(sc);
  setupFuegos(sc);
}

// llamado por live() en cada cuadro, despues de drawNight y drawGarua
export function drawFiestas(P, now, advance) {
  const dt = advance && animOn ? Math.min(0.1, Math.max(0, (now - ultimo) / 1000)) : 0;
  ultimo = now;
  activas = fiestasEn(hour);
  const L = lightAt(hour), noche = L.level > 0.005;  // como drawNight: si #beam esta a la vista
  drawNavidad({ P, now, dt, noche, tint: L.tint, fctx, bctx }, activas.navidad);
  drawFuegos(P, bctx, dt, activas.anoNuevo, noche);
}

// tinyLima.step: avanza los fuegos y a Papa Noel sin requestAnimationFrame (los fuegos, solo de noche, como en drawFiestas)
export function pasoFiestas(P, dt) {
  const a = fiestasEn(hour);
  moverNavidad(P, dt, a.navidad);
  if (lightAt(hour).level > 0.005) moverFuegos(P, dt, a.anoNuevo);
}

// para las pruebas y la consola (tinyLima.fiestas)
export const fiestas = () => ({ activas: Object.keys(activas), navidad: navidadInfo(), fuegos: fuegosInfo() });

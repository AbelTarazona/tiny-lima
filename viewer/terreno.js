// El terreno: la meseta, la quebrada y sus puentes, y hasta donde llega el edificio mas alto. Ver docs/visor.md.
import { PLAT, setLowZ, setPlat } from "./estado.js";
import { inPoly } from "./util.js";

// la altura del techo mas alto de la escena: hasta ahi puede tapar un edificio
export let maxTop = 0;
export function subeTope(z) { maxTop = Math.max(maxTop, z); }
// dos niveles de suelo: la meseta (z = 0) y la Costa Verde abajo (z = LOW_Z); PLAT = contorno de la meseta
// con zonas (zonas.py) hay una meseta por zona: TERR = [{ plat, holes, decks }]; PLAT queda como la de Miraflores
export let PLATS = [], TERR = [];
// la quebrada de la Bajada Balta: HOLES = contornos donde la meseta esta abierta (con las islas que quedan
// arriba adentro) y DECKS = los tableros de los puentes que la cruzan, que siguen siendo meseta
export let HOLES = [], DECKS = [];
// el terreno de la escena (scene.terrains, o scene.terrain si es una sola zona): lo pone setupScene()
export function ponerTerreno(ters) {
  setLowZ(ters[0].z);
  TERR = ters.map(t => ({ plat: t.plateau, holes: (t.holes || []).map(ringBox), decks: (t.decks || []).map(ringBox) }));
  PLATS = TERR.map(t => t.plat); setPlat(PLATS[0]);
  HOLES = TERR.flatMap(t => t.holes); DECKS = TERR.flatMap(t => t.decks);
}
export const PLATO = { kind: "plat" };  // la meseta como "algo que tapa" lo de abajo
const ringBox = p => {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let i = 0; i < p.length; i += 2) { x0 = Math.min(x0, p[i]); x1 = Math.max(x1, p[i]); y0 = Math.min(y0, p[i + 1]); y1 = Math.max(y1, p[i + 1]); }
  return { p, x0, y0, x1, y1 };
};
const inRings = (rs, x, y) => {  // par/impar: un punto en una isla dentro de un hueco no esta en el hueco
  let n = 0;
  for (const r of rs) if (x >= r.x0 && x <= r.x1 && y >= r.y0 && y <= r.y1 && inPoly(r.p, x, y)) n++;
  return n;
};
export const onGround = (x, y) => !PLAT || (PLATS.some(q => inPoly(q, x, y)) && !(inRings(HOLES, x, y) & 1));  // el suelo de la meseta
export const onPlat = (x, y) => onGround(x, y) || inRings(DECKS, x, y) > 0;  // lo que se ve a z = 0: suelo o tablero

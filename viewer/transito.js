// La escena viva: las calles como grafo, los autos, buses, gente y gatos que las recorren, y el Metropolitano. Ver docs/visor.md.
import { SKIN, clamp01, inPoly, pickW, rnd, sampler } from "./util.js";
import { area2, armarRejilla, gridAdd, gridQuery } from "./siluetas.js";
import { avanzarPiletas, setupFountains } from "./piletas.js";
import { cur, metroSt, scene, setEscala, setMetroSt, setScene } from "./estado.js";
import { ponerTerreno, subeTope } from "./terreno.js";
import { setCaminar, yo } from "./caminar.js";
import { setupPartido, simPartido, simPublico } from "./partido.js";
import { setupSea, simSea } from "./mar.js";
import { setupParapentes, simParapentes } from "./parapentes.js";
import { simAviones } from "./aviones.js";
import { simAeropuerto } from "./aeropuerto.js";
import { TIPOS, armarRutas } from "./rutas.js";
import { hour } from "./noche.js";
import { ambulantes, eventos, setupVida, simVida } from "./vida.js";

export { ambulantes, eventos };

// lo que viene de index.html (que imagenes hay a la vista y de que zona): se conecta una vez, al cargar
let visibleTiles, VIEW_PAD, zonas, zonasDe;
export function conectarTransito(d) {
  ({ visibleTiles, VIEW_PAD, zonas, zonasDe } = d);
}

// ---- escena ----
// todo lo que se mueve por tierra: lo arma setupScene() y lo avanza simulate()
export const cars = [], walkers = [], cats = [];
// cuentas para las pruebas: los que reaparecieron por quedarse trabados, los que salieron por una calle sin salida
// (o por el borde) y los que cruzaron en rojo porque ya no alcanzaban a frenar
export const trafico = { trabados: 0, salidas: 0, enRojo: 0 };
// las rutas de combis y micros (simuladas, de rutas.js): cada vehiculo de ruta lleva o.rt y sus cuentas propias
export const rutas = [];
export let redVial = [];
const SPEED = { motorway: 15, motorway_link: 9, trunk: 13, primary: 11, primary_link: 8, secondary: 10,
  secondary_link: 8, tertiary: 9, tertiary_link: 7, residential: 7, unclassified: 7, living_street: 4, busway: 15 };
const RANK = { motorway: 4, trunk: 4, primary: 3.5, busway: 3, secondary: 3, tertiary: 2, primary_link: 1.5,
  secondary_link: 1.5, tertiary_link: 1.2, motorway_link: 1.5 };
const BUSROAD = new Set(["primary", "secondary", "trunk"]);
const CAR_COLORS = [[236, 236, 236], [236, 236, 236], [190, 194, 200], [190, 194, 200], [70, 72, 80], [40, 42, 48],
  [176, 48, 44], [44, 82, 150], [226, 186, 52], [226, 186, 52], [120, 130, 90]];
const SHIRTS = [[220, 70, 70], [60, 110, 190], [240, 240, 236], [250, 200, 60], [70, 150, 100], [40, 40, 48],
  [230, 120, 170], [150, 90, 180], [240, 140, 60]];
const PANTS = [[40, 46, 70], [34, 34, 38], [70, 80, 110], [150, 130, 100], [60, 60, 66]];
const CAT_COLORS = [[214, 130, 52], [214, 130, 52], [34, 32, 36], [236, 232, 226], [128, 128, 136]];
const CAT_COAT_IDX = [0, 0, 1, 2, 3];
const CAT_NAMES = ["Michi", "Pancho", "Canela", "Pelusa", "Oreo", "Nube", "Tigre", "Luna", "Bigotes", "Sol"];
let kennedy = null;
export let bbIn = null;
// con zonas: el recuadro de cada una (0 = Miraflores) y cuales caen ahora en pantalla. Los autos, buses y gente
// de una zona que no se ve se quedan quietos y no se pintan: asi una zona mas no encarece el cuadro de las otras
export let BBS = [], vivas = null;
const zonaDe = o => { for (let k = 0; k < BBS.length; k++) { const b = BBS[k]; if (o.x >= b[0] && o.x <= b[2] && o.y >= b[1] && o.y <= b[3]) return k; } return 0; };
export const viva = o => !o._off && (!vivas || vivas[o._z ?? zonaDe(o)]);
export function refrescarVivas() { vivas = zonasVivas(); }
function zonasVivas() {
  if (BBS.length < 2) return null;
  const out = [visibleTiles(cur, cur.heading, VIEW_PAD).length > 0];
  const zs = zonasDe(cur, cur.heading);
  for (const z of zonas) out.push(zs.some(c => c.dir.startsWith(z.dir)));
  return out;
}

// es un generador, como todo lo que arma setupScene (ver pasos()): cada yield es un sitio donde la tanda puede cortarse
function* graph(lines, isRoad) {
  const nodes = new Map(), out = [];
  let hechas = 0;
  const node = (x, y, z) => {
    const k = x + "," + y;
    let n = nodes.get(k);
    if (!n) nodes.set(k, n = { x, y, z, out: [], ins: bbIn(x, y) });
    return n;
  };
  for (const L of lines) {
    if (!(++hechas & 255)) yield;
    const p = L.p, ow = isRoad ? L.ow : 0, zl = L.z;  // z: altura de cada punto (bajadas y Costa Verde)
    let a = node(p[0], p[1], zl ? zl[0] : 0);
    for (let i = 2; i < p.length; i += 2) {
      const b = node(p[i], p[i + 1], zl ? zl[i / 2] : 0);
      if (a === b) continue;
      const len = Math.hypot(b.x - a.x, b.y - a.y);
      const mk = (u, v) => {
        const e = { a: u, b: v, len, ux: (v.x - u.x) / len, uy: (v.y - u.y) / len, L, ok: u.ins && v.ins };
        if (!e.ok) u.corte = v.corte = true;  // un tramo que cruza el borde del mapa (lo usan las rutas: rutas.js)
        u.out.push(e); out.push(e); return e;
      };
      const f = ow >= 0 ? mk(a, b) : null, r = ow <= 0 ? mk(b, a) : null;
      if (f && r) { f.rev = r; r.rev = f; }
      a = b;
    }
  }
  return out.filter(e => e.ok);
}

// ---- semaforos y pares ----
// semaforo donde se cruzan dos avenidas (primary, secondary o tertiary de nombres distintos); pare donde una calle
// chica llega a una avenida. Un cruce de calzadas separadas son varios nodos: los que estan a menos de JUNTA m se
// juntan en un solo cruce (de no mas de ANCHO m de punta a punta) con un solo semaforo. Ver docs/visor.md.
const AVENIDA = new Set(["primary", "secondary", "tertiary"]);
const CHICA = new Set(["residential", "unclassified", "living_street"]);
const JUNTA = 28, ANCHO = 50, AMARILLO = 3, TODO_ROJO = 1.5;
export const semaforos = [];
export const postes = [];  // un poste por entrada al cruce (los que llegan juntos comparten uno); los dibuja moviles.js
// el reloj de los semaforos solo avanza con simulate(): con la animacion apagada (o en un giro) no cambian
let reloj = 0;
// la luz que ve el grupo g (0: el eje de la avenida principal, con el verde largo; 1: el otro) del semaforo sm
export function luz(sm, g) {
  const t = (reloj + sm.off) % sm.ciclo;
  const t1 = g ? t - sm.vA - AMARILLO - TODO_ROJO : t, v = g ? sm.vB : sm.vA;
  return t1 >= 0 && t1 < v ? "v" : t1 >= v && t1 < v + AMARILLO ? "a" : "r";
}
function* armarCruces(roads) {
  semaforos.length = 0; postes.length = 0;
  for (const e of roads) { e.alto = null; (e.b.inc ||= []).push(e); }
  const esAv = e => AVENIDA.has(e.L.hw);
  const nodos = [...new Set(roads.map(e => e.b))];
  // llegan o salen avenidas de dos nombres que se cruzan (no una que sigue de largo ni la misma que se abre en dos)
  const cruce = n => {
    const av = [...n.inc, ...n.out.filter(e => e.ok)].filter(esAv);
    for (let i = 0; i < av.length; i++) for (let j = i + 1; j < av.length; j++) {
      const a = av[i], b = av[j];
      if (a.L.n && b.L.n && a.L.n !== b.L.n && Math.abs(a.ux * b.uy - a.uy * b.ux) > 0.5) return true;
    }
    return false;
  };
  yield;
  const cand = nodos.filter(cruce);
  yield;
  // juntar los nodos cercanos, los pares mas cercanos primero y sin que el cruce se estire (si no, se encadenan
  // por una avenida de calzadas separadas); a distinta altura no se juntan (un puente sobre la Via Expresa)
  const raiz = cand.map((_, i) => i), grupo = cand.map(n => [n]);
  const find = i => raiz[i] === i ? i : (raiz[i] = find(raiz[i]));
  const pares = [];
  for (let i = 0; i < cand.length; i++) {
    if (!(i & 63)) yield;
    for (let j = i + 1; j < cand.length; j++) {
      const a = cand[i], b = cand[j], d = Math.hypot(a.x - b.x, a.y - b.y);
      if (d < JUNTA && Math.abs(a.z - b.z) < 2) pares.push([d, i, j]);
    }
  }
  pares.sort((p, q) => p[0] - q[0]);
  const ancho = m => { let w = 0; for (const a of m) for (const b of m) w = Math.max(w, Math.hypot(a.x - b.x, a.y - b.y)); return w; };
  for (const [, i, j] of pares) {
    const a = find(i), b = find(j);
    if (a === b) continue;
    const m = [...grupo[a], ...grupo[b]];
    if (ancho(m) > ANCHO) continue;
    raiz[b] = a; grupo[a] = m;
  }
  yield;
  const libre = sitioLibre(roads);
  const conSemaforo = new Set();
  for (let i = 0; i < cand.length; i++) {
    if (!(i & 63)) yield;
    if (find(i) !== i) continue;
    const C = new Set(grupo[i]);
    // solo se para al entrar al cruce: nunca en los tramos de adentro (entre las dos calzadas), o se traba
    const entran = grupo[i].flatMap(n => n.inc.filter(e => !C.has(e.a)));
    if (!entran.length) continue;
    // el eje A es el de la avenida mas importante que entra; lo que llega de costado va con el B
    const ref = entran.reduce((r, e) => (RANK[e.L.hw] || 1) > (RANK[r.L.hw] || 1) || ((RANK[e.L.hw] || 1) === (RANK[r.L.hw] || 1) && e.len > r.len) ? e : r);
    const g = e => Math.abs(e.ux * ref.ux + e.uy * ref.uy) >= Math.SQRT1_2 ? 0 : 1;
    if (!entran.some(e => esAv(e) && g(e) === 0) || !entran.some(e => esAv(e) && g(e) === 1)) continue;
    const vA = rnd(25, 35), vB = rnd(15, 25), ciclo = vA + vB + 2 * (AMARILLO + TODO_ROJO);
    const sm = { x: 0, y: 0, z: 0, nodos: grupo[i], entradas: entran, vA, vB, ciclo, off: rnd(0, ciclo) };
    for (const n of grupo[i]) { n.sm = sm; sm.x += n.x / C.size; sm.y += n.y / C.size; sm.z += n.z / C.size; conSemaforo.add(n); }
    for (const e of entran) {
      e.alto = { sm, g: g(e), d0: linea(e) };
      const p = ponerPoste(e, libre);
      if (p && !postes.some(q => q.sm === sm && Math.hypot(q.x - p.x, q.y - p.y) < 4)) postes.push({ poste: true, sm, g: g(e), tramo: e, ...p, zp: 3 });
    }
    semaforos.push(sm);
  }
  yield;
  // pare: una calle chica que llega a una avenida (fuera de los cruces con semaforo) para, mira y sigue
  let vistos = 0;
  for (const n of nodos) {
    if (!(++vistos & 1023)) yield;
    if (conSemaforo.has(n)) continue;
    const cruza = n.inc.filter(esAv);
    if (!cruza.length && !n.out.some(e => e.ok && esAv(e))) continue;
    for (const e of n.inc) if (CHICA.has(e.L.hw)) e.alto = { pare: true, cruza, d0: linea(e) };
  }
}
// el poste del semaforo de una entrada: en la vereda de la derecha, a la altura de la linea. Si ahi hay otra calzada
// (rotondas, cruces de calzadas separadas) o un edificio, se corre hacia atras o, si la via es de un sentido, a la
// izquierda; si no hay sitio, ese poste no se dibuja (la luz igual funciona)
function ponerPoste(e, libre) {
  const w = (e.L.w || 6) / 2 + 0.8, d = e.alto.d0 - 0.2;
  for (const [atras, lado] of [[d, w], [d + 2, w], [d + 4, w], ...(e.L.ow ? [[d, -w], [d + 2, -w]] : [])]) {
    const x = e.b.x - e.ux * atras + e.uy * lado, y = e.b.y - e.uy * atras - e.ux * lado;
    const z = e.b.z + (e.a.z - e.b.z) * Math.min(1, atras / e.len);
    if (libre(x, y, z)) return { x, y, z };
  }
  return null;
}
// si en (x, y), a la altura z, no hay calzada (a menos de 2,5 m de altura: la Via Expresa va abajo, en su zanja)
// ni edificio. Las calzadas van en una rejilla propia de CEL m
function sitioLibre(roads) {
  const CEL = 16, celdas = new Map(), k = (i, j) => i * 100003 + j;
  for (const e of roads) {
    const r = (e.L.w || 6) / 2 + 1;
    for (let i = Math.floor((Math.min(e.a.x, e.b.x) - r) / CEL); i <= Math.floor((Math.max(e.a.x, e.b.x) + r) / CEL); i++)
      for (let j = Math.floor((Math.min(e.a.y, e.b.y) - r) / CEL); j <= Math.floor((Math.max(e.a.y, e.b.y) + r) / CEL); j++) {
        const c = celdas.get(k(i, j));
        c ? c.push(e) : celdas.set(k(i, j), [e]);
      }
  }
  return (x, y, z) => {
    for (const e of celdas.get(k(Math.floor(x / CEL), Math.floor(y / CEL))) || []) {
      if (Math.abs((e.a.z + e.b.z) / 2 - z) > 2.5) continue;
      const t = Math.max(0, Math.min(e.len, (x - e.a.x) * e.ux + (y - e.a.y) * e.uy));
      if (Math.hypot(x - e.a.x - e.ux * t, y - e.a.y - e.uy * t) < (e.L.w || 6) / 2 + 0.3) return false;
    }
    let ok = true;
    gridQuery(x, y, x, y, b => { if (ok && b.kind === "b" && b.top > z && inPoly(b.p, x, y)) ok = false; });
    return ok;
  };
}
// la linea de parada (metros antes del nodo): antes de la calzada que se cruza (su mitad y un metro), no en medio de
// ella. Puede caer en el tramo anterior (altoDelante mira la ruta), pero no mas atras ni a mas de 8 m
function linea(e) {
  const cruzan = [...e.b.inc, ...e.b.out].filter(f => f.L !== e.L && Math.abs(f.ux * e.uy - f.uy * e.ux) > 0.5);
  const media = cruzan.length ? Math.max(...cruzan.map(f => (f.L.w || 6) / 2)) : 2;
  const antes = e.a.inc && e.a.inc.length ? Math.min(...e.a.inc.map(f => f.len)) : 0;
  return Math.max(Math.min(1, e.len / 2), Math.min(media + 1, 8, e.len + antes - 1));
}

// Armar la escena lleva cerca de un segundo: va por tandas de unos TANDA ms y entre una y otra se cede el hilo con
// `ceder` (de index.html), para que el mapa siga respondiendo. El cuerpo es pasos(): un generador que avisa con yield
// donde se puede cortar (`yield true`: cortar ya, porque sigue una llamada larga de otro modulo que no se puede partir).
// Mientras tanto corren cuadros: lo que se pinta o simula mira `scene`, que recien se pone al final (setScene), asi
// que nada ve la escena a medias. Sin `ceder` corre todo de una vez.
const TANDA = 16;
export async function setupScene(sc, ceder) {
  let t = performance.now();
  for (const ya of pasos(sc)) {
    if (ceder && (ya || performance.now() - t > TANDA)) { await ceder(); t = performance.now(); }
  }
}
function* pasos(sc) {
  setEscala(sc.S, sc.SZ);
  // con zonas, la escena junta varios recuadros (unirZonas): adentro es estar en alguno; la grilla los cubre a todos
  const bbs = sc.bboxes || [sc.bbox], nz = bbs.length;
  BBS = bbs;
  bbIn = (x, y) => bbs.some(([X0, Y0, X1, Y1]) => x > X0 + 3 && x < X1 - 3 && y > Y0 + 3 && y < Y1 - 3);
  const X0 = Math.min(...bbs.map(b => b[0])), Y0 = Math.min(...bbs.map(b => b[1]));
  const X1 = Math.max(...bbs.map(b => b[2])), Y1 = Math.max(...bbs.map(b => b[3]));
  yield true;
  armarRejilla(X0, Y0, X1, Y1);
  yield true;
  let hechos = 0;
  for (const b of sc.buildings) {
    if (!(++hechos & 255)) yield;
    b.kind = "b";
    const p = b.p, n = p.length / 2;
    let sx = 0, sy = 0, x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let i = 0; i < p.length; i += 2) {
      sx += p[i]; sy += p[i + 1];
      x0 = Math.min(x0, p[i]); x1 = Math.max(x1, p[i]); y0 = Math.min(y0, p[i + 1]); y1 = Math.max(y1, p[i + 1]);
    }
    b.cx = sx / n; b.cy = sy / n; b.bb = [x0, y0, x1, y1];
    b.z0 = b.z || 0;  // los de la Costa Verde estan abajo
    b.prisms = [{ p, z0: b.z0 + (b.b || 0), z1: b.z0 + (b.nave ?? b.h) }, ...(b.x || []).map(q => ({ ...q, z0: q.z0 + b.z0, z1: q.z1 + b.z0 }))];
    for (const pr of b.prisms) pr.ccw = area2(pr.p) > 0;
    b.top = Math.max(...b.prisms.map(q => q.z1));
    subeTope(b.top);
    gridAdd(b, x0, y0, x1, y1);
  }
  yield;
  const ters = (sc.terrains || [sc.terrain]).filter(t => t && t.plateau);
  if (ters.length) {
    ponerTerreno(ters);
  }
  yield;
  const trees = [];
  for (const [x, y, r, h, z = 0] of sc.trees) {
    if (!(trees.length & 1023)) yield;
    const t = { kind: "t", x, y, r, h, z };
    gridAdd(t, x - r, y - r, x + r, y + r);
    trees.push(t);
  }
  sc.trees = trees;
  for (const pk of sc.parks) pk.kind = "p";
  kennedy = sc.parks.find(pk => /Kennedy/.test(pk.name));

  // trafico: autos por todas las calles, buses por las avenidas; el carril del Metropolitano es solo de sus articulados
  yield;
  redVial = yield* graph(sc.roads, true);
  const roads = redVial.filter(e => e.L.hw !== "busway");
  yield;
  yield* armarCruces(roads);
  yield;
  const total = roads.reduce((s, e) => s + e.len, 0);
  const anyRoad = sampler(roads, e => e.len * (RANK[e.L.hw] || 1));
  const busRoads = roads.filter(e => BUSROAD.has(e.L.hw));
  const anyBus = busRoads.length ? sampler(busRoads, e => e.len) : anyRoad;
  const nCars = Math.round(Math.max(40, Math.min(150 * nz, total / 75)));
  for (let i = 0; i < nCars; i++) {
    if (!(i & 15)) yield;
    cars.push(spawn({ car: true, len: 4.2, wid: 1.8, zp: 0.6, color: CAR_COLORS[i % CAR_COLORS.length],
                      vf: rnd(0.85, 1.12), pick: anyRoad }));
  }
  for (let i = 0; i < 7 * nz; i++) {
    cars.push(spawn({ car: true, bus: true, len: 12, wid: 2.5, zp: 1.4, vf: rnd(0.9, 1.05), pick: anyBus, laneSign: 1 }));
  }
  yield* setupRutas(roads, bbs);
  yield;
  setupMetro(sc, redVial.filter(e => e.L.hw === "busway"));
  yield;
  // gente: ~38% en parques, ~45% en ejes comerciales/veredas principales, ~17% en el resto (sin invadir ciclovias)
  const walks = yield* graph(sc.walks.filter(w => w.hw !== "cycleway"), false);
  yield;
  const esComercial = e => !e.L.pk && (e.L.n || /^(primary|secondary|tertiary|pedestrian|living_street)$/.test(e.L.hw));
  const inPark = walks.filter(e => e.L.pk);
  const comercial = walks.filter(esComercial);
  const resto = walks.filter(e => !e.L.pk && !esComercial(e));
  const parkW = inPark.length ? sampler(inPark, e => e.len) : null;
  const comW = comercial.length ? sampler(comercial, e => e.len) : null;
  const restoW = resto.length ? sampler(resto, e => e.len) : null;
  const pickWalk = () => {
    const r = Math.random();
    if (r < 0.38 && parkW) return parkW();
    if (r < 0.83 && comW) return comW();
    return (restoW || comW || parkW)();
  };
  yield;
  if (parkW || comW || restoW) for (let i = 0; i < 260 * nz; i++) {
    if (!(i & 31)) yield;
    walkers.push(spawn({ walker: true, len: 0.5, zp: 0.9, side: rnd(-0.6, 0.6), vf: rnd(0.75, 1.25), pick: pickWalk,
      shirt: SHIRTS[(Math.random() * SHIRTS.length) | 0], pants: PANTS[(Math.random() * PANTS.length) | 0],
      skin: SKIN[(Math.random() * SKIN.length) | 0], phase: Math.random() * 9 }));
  }
  // ciclistas en ciclovias (o calles tranquilas si una zona no tiene ciclovia)
  yield;
  const cycles = yield* graph(sc.walks.filter(w => w.hw === "cycleway"), false);
  const calm = walks.filter(e => /^(living_street|residential|pedestrian|footway)$/.test(e.L.hw));
  const bikeEdges = [...cycles];
  for (const [X0, Y0, X1, Y1] of bbs) {
    const enZona = e => e.a.x >= X0 && e.a.x <= X1 && e.a.y >= Y0 && e.a.y <= Y1;
    if (!cycles.some(enZona)) bikeEdges.push(...calm.filter(enZona));
  }
  const pickBike = bikeEdges.length ? sampler(bikeEdges, e => e.len) : (walks.length ? sampler(walks, e => e.len) : null);
  yield;
  if (pickBike) for (let i = 0; i < 24 * nz; i++) {
    if (!(i & 31)) yield;
    walkers.push(spawn({ walker: true, bike: true, len: 1.6, zp: 0.9, side: rnd(-0.4, 0.4), vf: rnd(1.8, 2.8), pick: pickBike,
      shirt: SHIRTS[(Math.random() * SHIRTS.length) | 0], pants: PANTS[(Math.random() * PANTS.length) | 0],
      skin: SKIN[(Math.random() * SKIN.length) | 0], phase: Math.random() * 9 }));
  }
  // los gatos del Parque Kennedy
  if (kennedy) for (let i = 0; i < 10; i++) {
    const [x, y] = parkPoint(kennedy);
    const ci = i % CAT_COLORS.length;
    const c = { cat: true, name: CAT_NAMES[i % CAT_NAMES.length], x, y, ang: rnd(-Math.PI, Math.PI), v: rnd(0.4, 0.8),
                zp: 0.25, len: 0.9, color: CAT_COLORS[ci], coat: CAT_COAT_IDX[ci], wait: rnd(0, 8) };
    [c.tx, c.ty] = parkPoint(kennedy, c);
    cats.push(c);
  }
  yield;
  setupSea(sc);
  yield true;
  setupParapentes(sc);
  yield true;
  setupFountains(sc);
  setupPartido(sc);
  yield;
  setupVida(sc, { walkers, cats, cars, parkPoint, bbIn });
  yield;
  // lo ultimo, de una vez: la escena queda puesta
  if (yo.on) setCaminar(false);
  yo.M = null; yo.Mbici = null;  // las calles por las que se camina o pedalea se arman de nuevo con la escena
  document.getElementById("caminar").setAttribute("aria-disabled", "false");
  setScene(sc);
}

// ---- combis, coasters y micros: cada uno con su ruta fija, de borde a borde del mapa ----
// van por las avenidas de los buses (o, si la ruta no tiene otra, por una que no sea chica), nunca por calles chicas
// ni por la Via Expresa. Paran un rato en las esquinas a recoger gente (no hay paraderos fijos). Ver docs/visor.md
const DE_RUTA = e => !CHICA.has(e.L.hw) && !/busway|motorway/.test(e.L.hw);
function* setupRutas(roads, bbs) {
  rutas.length = 0;
  // cada zona arma las suyas aparte (empiezan en ella, a menos de 130 m de su borde), asi las de una zona no cambian
  // cuando se agrega otra al final; la semilla de cada zona es la primera mas su numero, y la numeracion sigue de una a otra
  for (let k = 0; k < bbs.length; k++) {
    const [X0, Y0, X1, Y1] = bbs[k];
    yield;
    const dentro = (x, y) => x >= X0 && x <= X1 && y >= Y0 && y <= Y1;
    const borde = (x, y) => Math.min(x - X0, X1 - x, y - Y0, Y1 - y);
    rutas.push(...armarRutas(roads.filter(e => dentro(e.a.x, e.a.y)),
      { puede: DE_RUTA, principal: e => BUSROAD.has(e.L.hw), RANK, borde, n: 8, sem: 20251120 + k, id0: rutas.length }));
  }
  for (const rt of rutas) {
    yield;
    const T = TIPOS[rt.tipo], todo = sampler(rt.tramos, e => e.len), inicio = () => rt.tramos[0];
    for (let i = 0; i < rt.flota; i++) {
      const c = spawn({ car: true, bus: true, rt, tipo: T, librea: rt.librea, len: T.len, wid: T.wid, alto: T.alto,
                        ven: T.ven, luz: T.luz, zp: Math.min(1.3, T.alto / 2), vf: rnd(...T.vf), pick: todo, laneSign: 1,
                        trabas: 0, rojos: 0, salidas: 0, paradas: 0, rec: 0, ultParada: -Infinity });
      c.pick = inicio; c.fromStart = true;  // al terminar el recorrido vuelve a entrar por el comienzo de su ruta
      cars.push(c);
    }
  }
}
// al entrar a un tramo, si para en la esquina: un poco despues de doblar, con la cola fuera del cruce, en un tramo
// largo (que la parada no llegue a la linea del semaforo de adelante), no dentro de un cruce con semaforo y no mas
// seguido que cada 150 m
function planParada(o, e) {
  o.parada = null;
  if (o.rec - o.ultParada < 150 || (e.a.sm && e.a.sm === e.b.sm) || Math.random() > o.tipo.para) return;
  const s = Math.max(o.len / 2 + rnd(4, 9), (o.v || 0) ** 2 / (2 * 2.5) + 2);
  if (s < e.len - 15 - (e.alto ? e.alto.d0 : 0)) o.parada = s;
}

// ---- el Metropolitano: articulados que van solo por su carril y paran en las estaciones ----
// cada estacion son varios modulos entre las dos calzadas (scene.metro, de render.py); en cada una el bus
// para junto a uno de sus modulos, o se la salta como un expreso. Entra por un extremo del carril y sale por el otro.
export const ART = { front: 9.6, gap: 0.6, rear: 7.8 };  // largo del cuerpo de adelante, del fuelle y del de atras
ART.len = ART.front + ART.gap + ART.rear;
export const METRO_SIDE = [232, 234, 238], METRO_TOP = [214, 216, 222], METRO_SKIRT = [34, 78, 150];
function setupMetro(sc, edges) {
  setMetroSt(sc.metro || []);
  if (!edges.length) return;
  for (const e of edges) {  // las paradas de cada tramo: los modulos a su lado, proyectados sobre el
    e.stops = [];
    metroSt.forEach((st, cl) => {
      for (const [id, x, y] of st.mods) {
        const t = (x - e.a.x) * e.ux + (y - e.a.y) * e.uy, d = Math.abs((x - e.a.x) * e.uy - (y - e.a.y) * e.ux);
        if (t >= 0 && t < e.len && d < 12) e.stops.push({ s: t, cl, id });
      }
    });
  }
  // las entradas: tramos a cuyo inicio no llega ningun otro tramo del carril (vienen de fuera del mapa)
  const entries = edges.filter(e => !edges.some(f => f.b === e.a && f !== e.rev));
  const anyEdge = sampler(edges, e => e.len), anyEntry = entries.length ? sampler(entries, () => 1) : anyEdge;
  for (let i = 0; i < 8; i++) {
    const c = spawn({ car: true, bus: true, metro: true, len: ART.len, wid: 2.55, zp: 1.4, vf: rnd(0.95, 1.05),
                      pick: anyEdge, laneSign: 1 });
    c.pick = anyEntry; c.fromStart = true;  // al terminar el recorrido vuelve a entrar por un extremo
    cars.push(c);
  }
}
function metroTrip(o) {  // un recorrido nuevo: en que modulo de cada estacion va a parar
  o.head = {}; o.trail = []; o.od = 0; o.done = new Set(); o.plan = new Map();
  metroSt.forEach((st, cl) => {
    if (Math.random() < 0.85) o.plan.set(cl, st.mods[(Math.random() * st.mods.length) | 0][0]);
  });
}
function nextStop(c, rest) {
  const want = st => c.plan.get(st.cl) === st.id && !c.done.has(st.cl);
  let best = null;
  for (const st of c.e.stops || []) {
    if (want(st) && st.s > c.s - 0.5 && (!best || st.s - c.s < best.d)) best = { d: st.s - c.s, cl: st.cl };
  }
  if (!best && c.next) for (const st of c.next.stops || []) {
    if (want(st) && (!best || rest + st.s < best.d)) best = { d: rest + st.s, cl: st.cl };
  }
  return best;
}
// el articulado: el cuerpo de adelante va por la calle y el de atras pisa por donde paso (su rastro)
function moveMetro(o, dt) {
  const h = o.head;
  h.e = o.e; h.s = o.s; h.lane = o.lane;
  follow(h, dt);
  o.od += o.v * dt;
  const tr = o.trail, last = tr[tr.length - 1];
  if (!last || o.od - last.d > 0.5) tr.push({ x: h.x, y: h.y, d: o.od });
  while (tr.length > 2 && tr[1].d < o.od - 20) tr.shift();
  const at = back => {  // el punto del rastro que quedo back metros atras del centro del frente
    const D = o.od - back;
    let n = { x: h.x, y: h.y, d: o.od };
    for (let i = tr.length - 1; i >= 0; i--) {
      const p = tr[i];
      if (p.d <= D) {
        const k = n.d > p.d ? (D - p.d) / (n.d - p.d) : 0;
        return [p.x + (n.x - p.x) * k, p.y + (n.y - p.y) * k];
      }
      n = p;
    }
    // recien aparecido: todavia no hay rastro, sigue derecho hacia atras
    const ca = Math.cos(h.ang), sa = Math.sin(h.ang), r = n.d - D;
    return [n.x - ca * r, n.y - sa * r];
  };
  const A = at(ART.front / 2 + ART.gap), B = at(ART.front / 2 + ART.gap + ART.rear);
  o.rx = (A[0] + B[0]) / 2; o.ry = (A[1] + B[1]) / 2; o.rang = Math.atan2(A[1] - B[1], A[0] - B[0]);
  o.ang = h.ang; o.z = h.z;
  // el centro del conjunto (de la trompa a la cola), para ordenarlo y recortarlo como a los demas
  o.x = (h.x + Math.cos(h.ang) * ART.front / 2 + B[0]) / 2;
  o.y = (h.y + Math.sin(h.ang) * ART.front / 2 + B[1]) / 2;
}
const move = (o, dt) => o.metro ? moveMetro(o, dt) : follow(o, dt);

function parkPoint(pk, near) {
  const p = pk.p;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let i = 0; i < p.length; i += 2) { x0 = Math.min(x0, p[i]); x1 = Math.max(x1, p[i]); y0 = Math.min(y0, p[i + 1]); y1 = Math.max(y1, p[i + 1]); }
  for (let k = 0; k < 200; k++) {
    let x = rnd(x0, x1), y = rnd(y0, y1);
    if (near && k < 150) { x = near.x + rnd(-20, 20); y = near.y + rnd(-20, 20); }
    if (!inPoly(p, x, y)) continue;
    let inside = false;
    gridQuery(x, y, x, y, o => { if (o.kind === "b" && inPoly(o.p, x, y)) inside = true; });
    if (!inside) return [x, y];
  }
  return near ? [near.x, near.y] : [(x0 + x1) / 2, (y0 + y1) / 2];
}

// ---- simulacion ----
function laneFor(o, e) {
  if (o.walker) return o.side;
  const w = e.L.w || 6, bl = e.L.bl;
  if (bl) {  // carril exclusivo a la derecha: los buses van en el, los autos en los dos de su izquierda
    if (o.bus) return (w - bl) / 2;
    if (!o.laneSign) o.laneSign = Math.random() < 0.5 ? 1 : -1;
    return o.laneSign > 0 ? w / 2 - bl - (w - bl) / 4 : -w / 2 + (w - bl) / 4;
  }
  if (e.L.ow === 0) return w / 4;  // doble sentido: por la derecha
  if (w < 9) return 0;
  if (!o.laneSign) o.laneSign = Math.random() < 0.5 ? 1 : -1;
  return o.laneSign * w / 4;
}
function chooseNext(o, e) {
  if (o.rt) return o.rt.sig.get(e) || null;  // combis y micros: su ruta, y al final salen del mapa
  // el carril del Metropolitano solo para sus buses, y ellos sin dar media vuelta
  let opts = e.b.out.filter(n => n.ok && n !== e.rev && (n.L.hw === "busway") === !!o.metro
                                 && (!o.metro || e.ux * n.ux + e.uy * n.uy > 0));
  if (o.bus && !o.metro) {
    // los buses no entran a calles chicas: van por sus avenidas y, si no hay, por otra que no sea chica (una
    // tertiary, una rampa). Si solo quedan calles chicas, media vuelta, y si no se puede, salen del mapa
    const av = opts.filter(n => BUSROAD.has(n.L.hw));
    opts = av.length ? av : opts.filter(n => !CHICA.has(n.L.hw));
    if (!opts.length) return e.rev && e.rev.ok && !CHICA.has(e.rev.L.hw) ? e.rev : null;
  }
  if (!opts.length) return !o.metro && e.rev && e.rev.ok ? e.rev : null;  // calle sin salida: media vuelta
  return pickW(opts, n => {
    const straight = Math.max(0, e.ux * n.ux + e.uy * n.uy);
    if (o.walker) return (n.L.pk ? (o.rol === "transeunte" ? 1.1 : 1.5) : 1) * (0.4 + straight);
    let w = (0.4 + 3 * straight * straight) * (RANK[n.L.hw] || 1);
    if (o.bus) {
      if (n.L.n && n.L.n === e.L.n) w *= 10;
      if (n.L.bl) w *= 3;  // y si hay carril exclusivo, por ahi
    }
    return w;
  });
}
// los vehiculos eligen el camino con VE m de anticipacion (o.ruta: los tramos que siguen), para ver a tiempo un
// semaforo aunque quede detras de varios tramos cortos; la gente, solo el siguiente
const VE = 60;
function enter(o, e) {
  o.e = e;
  o._z = zonaDe(e.a);
  o.lane = laneFor(o, e);
  o.vmax = o.walker ? 1.3 * o.vf : (SPEED[e.L.hw] || 7) * o.vf * (o.bus && !o.metro ? 0.8 : 1) * 0.8;
  if (o.walker) { o.next = chooseNext(o, e); return; }
  if (o.rt) planParada(o, e);
  const r = o.ruta ||= [];
  if (r[0] === e) r.shift(); else r.length = 0;
  let ult = r.length ? r[r.length - 1] : e, lejos = r.reduce((s, x) => s + x.len, 0);
  while (lejos < VE && r.length < 12) {
    const n = chooseNext(o, ult);
    if (!n) break;
    r.push(n); lejos += n.len; ult = n;
  }
  o.next = r[0] || null;
  if (o.libre && o.libre !== e && !r.includes(o.libre)) o.libre = null;
}
function spawn(o) {
  for (let k = 0; k < 8; k++) {
    const e = o.pick();
    const s = o.fromStart ? 0 : rnd(0, e.len);
    // que no aparezca encima de otro
    const clash = cars.some(c => c !== o && c.e === e && Math.abs(c.s - s) < (c.len + (o.len || 4)) / 2 + 2);
    if (!clash || k === 7) {
      enter(o, e); o.s = s;
      // la combi que entra al mapa con otro en la entrada: aparece detras de el (un poco fuera del borde) y lo sigue
      if (clash && o.rt && o.fromStart) for (const c of cars) if (c !== o && c.e === e) o.s = Math.min(o.s, c.s - (c.len + o.len) / 2 - 2);
      break;
    }
  }
  o.v = o.walker ? o.vmax : o.vmax * rnd(0.5, 1);
  o.stuck = 0; o.wait = 0; o.libre = null; o.pare = 0;
  o.x = undefined;
  if (o.metro) metroTrip(o);
  move(o, 0);
  o._z = zonaDe(o);
  return o;
}
function place(o) {
  const e = o.e, z = e.a.z + (e.b.z - e.a.z) * clamp01(o.s / e.len);
  return [e.a.x + e.ux * o.s + e.uy * o.lane, e.a.y + e.uy * o.s - e.ux * o.lane, z];
}
function follow(o, dt) {
  const [x, y, z] = place(o), a = Math.atan2(o.e.uy, o.e.ux);
  if (o.x === undefined) { o.x = x; o.y = y; o.z = z; o.ang = a; return; }
  const k = 1 - Math.exp(-dt * (o.walker ? 6 : 10));
  o.x += (x - o.x) * k; o.y += (y - o.y) * k; o.z += (z - o.z) * k;
  turnTo(o, a, dt * (o.walker ? 8 : 6));
}
export function turnTo(o, a, r) {
  const d = ((a - o.ang + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
  o.ang += d * (1 - Math.exp(-r));
}

// el alto (semaforo o pare) mas cercano adelante, en su tramo o en los de su ruta: queda en altoE y dLinea
let altoE = null, dLinea = 0;
function altoDelante(c, rest) {
  let acc = rest;  // del centro del vehiculo al final del tramo que se mira
  for (let i = -1; i < c.ruta.length; i++) {
    const e = i < 0 ? c.e : c.ruta[i];
    if (i >= 0) { if (acc > VE) break; acc += e.len; }  // acc era la distancia al comienzo de e
    if (!e.alto || c.libre === e) continue;
    const d = acc - e.alto.d0 - c.len / 2;
    if (d > -1) { altoE = e; dLinea = d; return true; }  // pasada la linea, ya no la mira
  }
  return false;
}
// si tiene que parar en altoE. En amarillo para si le alcanza frenando suave y en rojo si le alcanza frenando
// fuerte; si no, sigue (y ya no mira esa luz). En el pare, para en la linea, espera un segundo y sigue cuando no
// viene nadie por la avenida, o a los 8 s aunque venga
function debeParar(c, dt, byEdge) {
  const A = altoE.alto;
  if (A.sm) {
    const l = luz(A.sm, A.g);
    if (l === "v") return false;
    if (dLinea > c.v * c.v / (2 * (l === "a" ? 4 : 8)) - 0.5) return true;
    c.libre = altoE;
    if (l === "r") { trafico.enRojo++; if (c.rt) c.rojos++; }
    return false;
  }
  if (dLinea > 1.5 || c.v > 0.5) return true;
  c.pare += dt;
  if (c.pare > 1 && (c.pare > 8 || !vieneAlguien(A.cruza, byEdge))) { c.libre = altoE; c.pare = 0; return false; }
  return true;
}
function vieneAlguien(tramos, byEdge) {
  for (const f of tramos) for (const o of byEdge.get(f) || []) if (o.v > 1.5 && f.len - o.s < 25) return true;
  return false;
}

// Curva horaria suave para la fraccion activa de peatones y ciclistas
function fraccionHoraria(h) {
  const hr = ((h % 24) + 24) % 24;
  if (hr < 5) return 0.25;
  if (hr < 6) return 0.25 + (hr - 5) * 0.60;
  if (hr < 9) return 0.85;
  if (hr < 10) return 0.85 + (hr - 9) * 0.05;
  if (hr < 16) return 0.90;
  if (hr < 17) return 0.90 + (hr - 16) * 0.10;
  if (hr < 21) return 1.00;
  if (hr < 22) return 1.00 - (hr - 21) * 0.45;
  if (hr < 23) return 0.55;
  return 0.55 - (hr - 23) * 0.30;
}

export function simulate(dt) {
  if (!scene || dt <= 0) return;
  avanzarPiletas(dt);
  reloj += dt;
  vivas = zonasVivas();
  const byEdge = new Map();
  for (const c of cars) { let l = byEdge.get(c.e); if (!l) byEdge.set(c.e, l = []); l.push(c); }
  for (const c of cars) {
    if (!viva(c)) continue;
    if (c.wait > 0) { c.wait -= dt; c.v = 0; move(c, dt); continue; }  // el articulado en la estacion
    // sigue al de adelante en su carril (en su tramo o en el siguiente)
    let gap = Infinity;
    for (const o of byEdge.get(c.e)) {
      if (o !== c && o.s > c.s && Math.abs(o.lane - c.lane) < 1.2) gap = Math.min(gap, o.s - c.s - (o.len + c.len) / 2);
    }
    const rest = c.e.len - c.s;
    if (gap === Infinity && c.next && rest < 25) {
      for (const o of byEdge.get(c.next) || []) if (o !== c) gap = Math.min(gap, rest + o.s - (o.len + c.len) / 2);
    }
    let want = gap < 1.5 ? 0 : Math.min(c.vmax, (gap - 1.5) * 1.1);
    if (c.parada != null) {  // la combi que para en la esquina: frena suave y espera que suba la gente
      const d = c.parada - c.s;
      if (d < -1) c.parada = null;  // ya se la paso
      else if (d < 0.6 && c.v < 1) {
        c.wait = rnd(2, 5); c.v = 0; c.parada = null; c.paradas++; c.ultParada = c.rec; move(c, dt); continue;
      } else want = Math.min(want, Math.sqrt(2 * 2.5 * Math.max(0, d - 0.3)));
    }
    const st = c.metro && nextStop(c, rest);
    if (st) {  // frena suave hasta su modulo y espera que suba y baje la gente
      if (st.d < 0.6 && c.v < 1) { c.wait = rnd(12, 22); c.v = 0; c.done.add(st.cl); move(c, dt); continue; }
      want = Math.min(want, Math.sqrt(2 * 1.6 * Math.max(0, st.d - 0.3)));
    }
    // semaforo o pare adelante: frena hasta la linea (dLinea, de la trompa a la linea) si le toca parar
    const hold = !c.metro && altoDelante(c, rest) && debeParar(c, dt, byEdge);
    if (hold) want = Math.min(want, Math.sqrt(2 * 3 * Math.max(0, dLinea - 0.3)));
    c.v = Math.max(0, c.v + Math.max(-9 * dt, Math.min(2.5 * dt, want - c.v)));
    // el que espera la luz o el pare no esta trabado, y los de la cola detras de el tampoco (de ahi el tope largo:
    // mas que un rojo entero y lo que tarda en salir la cola)
    c.stuck = c.v < 0.2 && !hold ? c.stuck + dt : 0;
    if (c.stuck > (c.metro ? 60 : 75)) { trafico.trabados++; if (c.rt) c.trabas++; spawn(c); continue; }  // trabado mucho rato: aparece en otra calle
    let paso = c.v * dt;
    if (hold && paso > dLinea) { paso = Math.max(0, dLinea); c.v = paso / dt; }  // con un paso largo, no se pasa la linea
    c.s += paso;
    if (c.rt) c.rec += paso;
    let gone = false;
    while (c.s >= c.e.len) {
      c.s -= c.e.len;
      if (!c.next) { trafico.salidas++; if (c.rt) c.salidas++; spawn(c); gone = true; break; }
      enter(c, c.next);
    }
    if (!gone) move(c, dt);
  }
  const limiteWalkers = Math.round(walkers.length * fraccionHoraria(hour));
  for (let i = 0; i < walkers.length; i++) {
    const w = walkers[i];
    w._off = i >= limiteWalkers;
    if (!viva(w)) continue;
    w.phase += dt * 7 * (w.wait > 0 ? 0 : 1);
    if (w.wait > 0) { w.wait -= dt; continue; }
    w.s += w.vmax * dt;
    let gone = false;
    while (w.s >= w.e.len) {
      w.s -= w.e.len;
      if (!w.next) { spawn(w); gone = true; break; }
      enter(w, w.next);
      if (Math.random() < 0.05) w.wait = rnd(1.5, 7);  // se para a mirar algo
    }
    if (!gone) follow(w, dt);
  }
  simVida(dt);
  for (const c of cats) {
    if (c.wait > 0) { c.wait -= dt; continue; }
    const dx = c.tx - c.x, dy = c.ty - c.y, d = Math.hypot(dx, dy);
    if (d < 0.15) { c.wait = rnd(2, 14); [c.tx, c.ty] = parkPoint(kennedy, c); continue; }
    const s = Math.min(d, c.v * dt);
    c.x += dx / d * s; c.y += dy / d * s;
    turnTo(c, Math.atan2(dy, dx), dt * 8);
  }
  simPartido(dt);
  simPublico(dt);
  simSea(dt);
  simParapentes(dt);
  simAviones();
  simAeropuerto(dt);  // los aviones simulados del Jorge Chávez (visor/aeropuerto.js)
}

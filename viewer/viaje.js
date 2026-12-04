// El viaje en el Metropolitano: se elige una estacion (en el minimapa o en la ficha de una estacion) y un articulado
// sale de la estacion mas cercana a lo que se mira, recorre el trazo de verdad (viewer/lineas.json, de lineas.py) y la
// camara lo sigue hasta la otra. Asi se pasa de una zona a otra: de Miraflores al Centro por la Via Expresa.
// El tiempo va comprimido: el bus sale y llega despacio, cerca de las estaciones, y en el medio acelera tanto como
// haga falta para que el viaje dure unos segundos (6 entre vecinas, 11 de punta a punta). La camara se aleja segun
// la velocidad, asi el tramo sin dibujar se cruza mirando la maqueta de fondo desde arriba.
// El bus va a la altura del carril (la Via Expresa esta 7 m bajo la calle) y, fuera de las zonas, a la del suelo de
// la maqueta (BASE_Z de render.py), con una rampa en el borde. Se dibuja como un movil mas (adornos de moviles.js),
// tapado por los edificios; encima va el trazo que falta y, de lejos, un anillo para no perderlo.
// Un gesto que mueve la vista suelta la camara (el bus sigue); acercar o alejar a mano deja de manejar el zoom.
import { T } from "./idioma.js";
import { ISO_S, dpr, sel, vuelo } from "./estado.js";
import { adornos, boxPts, drawArticulated, drawBox } from "./moviles.js";
import { ART, METRO_SIDE, METRO_TOP } from "./transito.js";
import { $, fctx } from "./lienzos.js";

// lo que viene de index.html: la camara y como moverla, el bucle y la ficha
let D = null;
export function conectarViaje(d) { D = d; }

const BASE_Z = -66;            // el suelo de la maqueta de fondo (BASE_Z de render.py, MALLA_Z en index.html)
const PASO = 10;               // metros entre muestras de altura del trazo
const V0 = 20, LE = 60;        // m/s al salir y al llegar; cada LE metros desde la estacion va e veces mas rapido
const Z_LLEGA = 0.75;          // el zoom de llegada (el de entrar a una zona desde el minimapa)
// del centro del cuerpo de adelante al de atras (ART se lee al usarlo: transito.js y este modulo se importan en ciclo)
const frente = () => ART.front / 2 + ART.gap + ART.rear / 2;
const COLOR = "rgb(96, 158, 238)", OSCURO = "rgba(14, 13, 19, .75)";

let lineas = [];   // las lineas listas: { nombre, color, trazo, cum, largo, zs, est: [{ nombre, s, x, y, i }] }
let V = null;      // el viaje en curso: { L, a, b, s0, dir, largo, vmax, d, fase, cam, fin }
let cam = null;    // lo que la camara dejo en el ultimo paso, para notar si alguien la movio
let limpia = 0, camT = 0, hudTxt = "";
let aMano = false;  // las pruebas lo avanzan con step() (pasoViaje) y no con el reloj del bucle
const prefiereQuieto = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

// el articulado del viaje: uno propio, aparte del transito (que se simula solo en las zonas)
const bus = { x: 0, y: 0, z: 0, zp: 1.4, ang: 0, rang: 0, head: { x: 0, y: 0 }, rx: 0, ry: 0, wid: 2.55, viaje: true,
  adorno: { on: () => !!V && V.fase !== "despegue", r: 16, top: 3.6, draw: (g, P, o) => drawArticulated(g, P, o), tiny: chico } };
function chico(g, P, o) {  // de lejos, como los articulados del transito (moviles.js, drawTiny)
  drawBox(g, P, boxPts(o.rx, o.ry, Math.cos(o.rang), Math.sin(o.rang), ART.rear, o.wid), 0, 3.2, METRO_TOP, METRO_SIDE);
  drawBox(g, P, boxPts(o.x, o.y, Math.cos(o.ang), Math.sin(o.ang), ART.front, o.wid), 0, 3.2, METRO_TOP, METRO_SIDE);
}

const LINEAS = fetch("viewer/lineas.json").then(r => r.ok ? r.json() : []).catch(() => []);

// lo llama index.html cuando llega scene.json (ya unido con las zonas): la altura del trazo sale de sus calles
export async function iniciarViaje(sc) {
  const ls = await LINEAS;
  if (!Array.isArray(ls) || !sc) return;
  lineas = ls.filter(l => l && l.trazo?.length > 1 && l.estaciones?.length > 1).map(l => preparar(l, sc));
  if (!lineas.length) return;
  if (!adornos.includes(bus)) adornos.push(bus);
  armarLista();
  $("viajex").onclick = () => parar();
}

function preparar(l, sc) {
  const trazo = l.trazo, cum = [0];
  for (let i = 1; i < trazo.length; i++) cum.push(cum[i - 1] + Math.hypot(trazo[i][0] - trazo[i - 1][0], trazo[i][1] - trazo[i - 1][1]));
  const L = { nombre: l.nombre, color: l.color, trazo, cum, largo: cum[cum.length - 1] };
  L.est = l.estaciones.map((e, i) => ({ ...e, i }));
  L.zs = alturas(L, sc);
  return L;
}

// la altura del carril cada PASO metros: dentro de una zona, la del carril del Metropolitano mas cercano (las calles
// traen z por vertice); donde no hay carril cerca (la Estacion Central va bajo tierra), lo de los lados; fuera de
// las zonas, el suelo de la maqueta. Despues una rampa: no baja mas de 66 m en 250 m
function alturas(L, sc) {
  const bbs = sc.bboxes || (sc.bbox ? [sc.bbox] : []);
  const segs = [];
  for (const r of sc.roads || []) {
    if (r.hw !== "busway" && r.n !== "Metropolitano") continue;
    const z = k => Array.isArray(r.z) ? (r.z[k] ?? 0) : (r.z || 0);
    for (let k = 0; k + 3 < r.p.length; k += 2) segs.push([r.p[k], r.p[k + 1], r.p[k + 2], r.p[k + 3], z(k / 2), z(k / 2 + 1)]);
  }
  const n = Math.ceil(L.largo / PASO) + 1, zs = new Array(n);
  for (let i = 0; i < n; i++) {
    const [x, y] = punto(L, i * PASO);
    if (!bbs.some(b => x >= b[0] && x <= b[2] && y >= b[1] && y <= b[3])) { zs[i] = BASE_Z; continue; }
    let best = 40, z = NaN;
    for (const [ax, ay, bx, by, za, zb] of segs) {
      if (x < Math.min(ax, bx) - best || x > Math.max(ax, bx) + best || y < Math.min(ay, by) - best || y > Math.max(ay, by) + best) continue;
      const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy || 1, t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / l2));
      const d = Math.hypot(ax + dx * t - x, ay + dy * t - y);
      if (d < best) { best = d; z = za + (zb - za) * t; }
    }
    zs[i] = z;
  }
  // los huecos (dentro de una zona, sin carril cerca): entre lo conocido de cada lado
  for (let i = 0; i < n; i++) {
    if (!Number.isNaN(zs[i])) continue;
    let a = i - 1, b = i + 1;
    while (b < n && Number.isNaN(zs[b])) b++;
    const za = a >= 0 ? zs[a] : NaN, zb = b < n ? zs[b] : NaN;
    for (let k = i; k < b; k++) zs[k] = Number.isNaN(za) ? (Number.isNaN(zb) ? 0 : zb) : Number.isNaN(zb) ? za : za + (zb - za) * (k - a) / (b - a);
    i = b - 1;
  }
  const baja = -BASE_Z * PASO / 250;
  for (let i = 1; i < n; i++) zs[i] = Math.max(zs[i], zs[i - 1] - baja);
  for (let i = n - 2; i >= 0; i--) zs[i] = Math.max(zs[i], zs[i + 1] - baja);
  return zs;
}

// el punto del trazo a s metros de su punta sur: [x, y, angulo hacia el norte]
function punto(L, s) {
  const c = L.cum, t = L.trazo;
  s = Math.max(0, Math.min(L.largo, s));
  let lo = 0, hi = c.length - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (c[m] <= s) lo = m; else hi = m; }
  const u = (s - c[lo]) / ((c[hi] - c[lo]) || 1), [ax, ay] = t[lo], [bx, by] = t[hi];
  return [ax + (bx - ax) * u, ay + (by - ay) * u, Math.atan2(by - ay, bx - ax)];
}
function alturaEn(L, s) {
  const p = Math.max(0, Math.min(L.zs.length - 1, s / PASO)), i = Math.min(L.zs.length - 2, Math.floor(p));
  return L.zs[i] + (L.zs[i + 1] - L.zs[i]) * (p - i);
}

// ---- la lista del minimapa ----
function armarLista() {
  const caja = $("miniviaje");
  caja.textContent = "";
  for (const L of lineas) {
    const s = document.createElement("select");
    s.className = "btn";
    s.setAttribute("aria-label", T(`Viajar en el ${L.nombre} a una estación`, `Ride the ${L.nombre} to a station`));
    s.title = s.getAttribute("aria-label");
    s.append(new Option(T(`${L.nombre}: viajar a…`, `${L.nombre}: ride to…`), ""));
    // de norte a sur, como se lee el mapa
    for (const e of L.est.slice().reverse()) s.append(new Option(e.nombre, e.i));
    s.onchange = () => { const v = s.value; s.value = ""; if (v !== "") viajar(L, cercana(L).i, +v); };
    caja.append(s);
  }
  caja.hidden = false;
}
// la estacion mas cercana a lo que se mira (o a un punto)
function cercana(L, x = D.view.wx, y = D.view.wy) {
  let best = L.est[0], bd = Infinity;
  for (const e of L.est) { const d = Math.hypot(e.x - x, e.y - y); if (d < bd) { bd = d; best = e; } }
  return best;
}

// ---- la ficha de una estacion: su nombre (las del Centro no lo traen en OSM) y a donde viajar desde ahi ----
// la estacion de la linea que queda a menos de 300 m del modulo
export function estacionDe(x, y) {
  for (const L of lineas) {
    const e = cercana(L, x, y);
    if (Math.hypot(e.x - x, e.y - y) < 300) return { L, e };
  }
  return null;
}
export function ponerViajeFicha(st) {
  const s = $("cardv");
  s.hidden = !st;
  if (!st) { s.onchange = null; return; }
  const { L, e } = st;
  s.replaceChildren(new Option(T(`Viajar en el ${L.nombre} a…`, `Ride the ${L.nombre} to…`), ""));
  for (const o of L.est.slice().reverse()) if (o !== e) s.append(new Option(o.nombre, o.i));
  s.value = "";
  s.onchange = () => { const v = s.value; s.value = ""; if (v !== "") viajar(L, e.i, +v); };
}

// ---- el viaje ----
export const viajando = () => !!V;
// a: estacion de salida, b: de llegada (indices de L.est, de sur a norte)
export function viajar(L, a, b) {
  if (!L || !L.est[a] || !L.est[b]) return false;
  parar(false);
  if (sel) D.select(null);  // la ficha de la estacion (o un avion que la camara seguia)
  D.soltar();  // si se estaba caminando, se deja
  const A = L.est[a], B = L.est[b], largo = Math.abs(B.s - A.s);
  V = { L, a: A, b: B, s0: A.s, dir: B.s >= A.s ? 1 : -1, largo, vmax: Math.max(500, largo / 5), d: 0, fase: "despegue", fin: 0 };
  cam = null; limpia = 0; camT = 0;
  if (a === b || prefiereQuieto()) return llegar(true);
  ubicarBus();
  // primero la camara va hasta la estacion de salida (si ya esta ahi, arranca de una)
  const [x, y] = objetivo();
  if (!D.despegar(x, y, Z_LLEGA)) V.fase = "ruta";
  precargar();
  hud();
  D.redraw();
  return true;
}
// parar a mano: el bus se queda donde iba y la camara tambien
export function parar(avisar = true) {
  if (!V) return;
  V = null; cam = null;
  if (avisar) { hud(); D.idleSoon(); D.anotar(); D.redraw(); }
}
function llegar(salto) {
  const B = V.b;
  V.d = V.largo; V.fase = "fin"; V.fin = 0;
  ubicarBus();
  if (salto || !cam?.suelta) {
    const [x, y] = objetivo();
    D.corta();
    D.view.wx = x; D.view.wy = y;
    if (salto || !cam?.zPropio) D.view.z = Z_LLEGA;
    D.zoomEnds();
  }
  cam = null;
  hud(T(`Llegaste a ${B.nombre}`, `You arrived at ${B.nombre}`));
  D.idleSoon(); D.anotar(); D.redraw();
  return true;
}

// la velocidad a d metros de la salida: despacio junto a las estaciones, rapido en el medio
const velocidad = d => Math.min(V.vmax, V0 * Math.exp(Math.min(d, V.largo - d) / LE));
// el zoom que corresponde a esa velocidad: el suelo pasa por la pantalla casi al mismo paso
const zoomDe = v => Math.max(D.ZMIN, Z_LLEGA * (V0 / v) ** 0.6);

function ubicarBus() {
  const L = V.L, s = V.s0 + V.dir * V.d;
  const [x, y, a] = punto(L, s), [rx, ry, ra] = punto(L, s - V.dir * frente());
  const g = V.dir > 0 ? 0 : Math.PI;  // el angulo del trazo apunta al norte
  bus.x = bus.head.x = x; bus.y = bus.head.y = y; bus.ang = a + g;
  bus.rx = rx; bus.ry = ry; bus.rang = ra + g;
  bus.z = alturaEn(L, s);
}
// donde poner el centro de la vista para que el bus quede al medio (corrido por su altura, como un avion)
function objetivo() {
  const P = D.projector(), [dx, dy] = P ? P.dir : [0, 0], h = bus.z / 1.2;
  return [bus.x - dx * h, bus.y - dy * h];
}
// los cuadros de todo el trayecto se piden al salir, como en un vuelo (despegar en index.html)
function precargar() {
  const pts = [];
  let d = 0;
  for (let i = 0; i <= 10; i++) {
    d = V.largo * i / 10;
    const [x, y] = punto(V.L, V.s0 + V.dir * d);
    pts.push([x, y, zoomDe(velocidad(d))]);
  }
  D.precargar(pts);
}

// desde el bucle, con su propio reloj
export function seguirViaje(now) {
  if (!V || aMano) { camT = 0; return; }
  const dt = camT ? Math.min(0.1, Math.max(0, (now - camT) / 1000)) : 0;
  camT = now;
  pasoViaje(dt);
}
export function pasoViaje(dt) {
  if (!V) return;
  if (V.fase === "fin") {  // llegado: el bus se queda un rato en la estacion con el aviso
    if ((V.fin += dt) > 4) { V = null; hud(); D.redraw(); }
    return;
  }
  if (V.fase === "despegue") {
    if (vuelo) return;
    V.fase = "ruta";
  }
  V.d = Math.min(V.largo, V.d + velocidad(V.d) * dt);
  ubicarBus();
  if (V.d >= V.largo) return llegar(false);
  camara(dt);
  hud();
  D.redraw();
}
function camara(dt) {
  const view = D.view;
  if (!cam) cam = { wx: view.wx, wy: view.wy, z: view.z };
  if (cam.suelta) return;
  const guarda = () => { cam.wx = view.wx; cam.wy = view.wy; cam.z = view.z; };
  // movida a mano mas de 8 px desde el ultimo paso (o desde antes de poner los dedos) sin cambiar el zoom: se suelta,
  // como la camara que sigue a un avion (pasoCamara en ficha.js). Un vuelo a otro lugar (el buscador, el minimapa) o
  // ponerse a caminar tambien la sueltan: el bus sigue, pero al llegar ya no mueve la vista
  const mpp = Math.hypot(...D.screenToWorld(1, 0));
  if (cam.z === view.z && Math.hypot(view.wx - cam.wx, view.wy - cam.wy) > 8 * mpp) { cam.suelta = true; return; }
  if (cam.z !== view.z) cam.zPropio = true;  // alguien acerco o alejo: el zoom ya es suyo
  if (D.pointers.size) return;  // con dedos en la pantalla no se guarda: se compara con lo de antes
  if (vuelo || D.camina()) { cam.suelta = true; return; }
  const [x, y] = objetivo();
  view.wx = x; view.wy = y;
  if (!cam.zPropio) {
    const z = zoomDe(velocidad(V.d)), f = 1 - Math.exp(-dt * 4);
    view.z += (z - view.z) * f;
    D.zoomEnds();
  }
  guarda();
  if ((limpia += dt) > 2.5) { limpia = 0; D.tidy(false); }
}

// el letrero de arriba: la linea, la proxima estacion y la x para bajarse
function hud(txt) {
  const el = $("viaje");
  if (!V) { el.hidden = true; hudTxt = ""; return; }
  if (!txt) {
    const s = V.s0 + V.dir * V.d, prox = V.L.est.filter(e => (e.s - s) * V.dir > 1 && (e.s - V.b.s) * V.dir <= 0.01)
      .sort((p, q) => Math.abs(p.s - s) - Math.abs(q.s - s))[0] || V.b;
    txt = prox === V.b ? T(`${V.L.nombre} · Llegando a ${V.b.nombre}`, `${V.L.nombre} · Arriving at ${V.b.nombre}`)
      : T(`${V.L.nombre} a ${V.b.nombre} · Próxima: ${prox.nombre}`, `${V.L.nombre} to ${V.b.nombre} · Next: ${prox.nombre}`);
  }
  if (txt !== hudTxt) { hudTxt = txt; $("viajet").textContent = txt; }
  el.hidden = false;
}

// ---- dibujo, en la capa viva ----
// antes de los moviles: lo que falta del recorrido y sus estaciones (encima del mapa, como una guia)
export function rutaViaje(P) {
  if (!V || V.fase === "fin") return;
  const L = V.L, s = V.s0 + V.dir * V.d, s1 = V.b.s, g = fctx, px = ISO_S * P.unit;
  const paso = Math.max(PASO, 3 / Math.max(px, 1e-6));  // un punto cada 3 px de pantalla
  const pts = [];
  for (let u = 0; ; u += paso) {
    const q = s + V.dir * Math.min(u, Math.abs(s1 - s));
    const [x, y] = punto(L, q);
    pts.push(P.p(x, y, alturaEn(L, q)));
    if (u >= Math.abs(s1 - s)) break;
  }
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.globalAlpha = px > 2 ? 0.55 : 0.9;
  g.lineJoin = g.lineCap = "round";
  g.beginPath();
  pts.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y));
  g.lineWidth = 5 * dpr; g.strokeStyle = OSCURO; g.stroke();
  g.lineWidth = 2.4 * dpr; g.strokeStyle = COLOR; g.stroke();
  // las estaciones que faltan: un punto blanco con borde
  for (const e of L.est) {
    if ((e.s - s) * V.dir < 0 || (e.s - s1) * V.dir > 0.01) continue;
    const [x, y] = P.p(e.x, e.y, alturaEn(L, e.s)), r = (e === V.b ? 4.5 : 3) * dpr;
    g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2);
    g.fillStyle = "#f4f1e8"; g.fill();
    g.lineWidth = 1.6 * dpr; g.strokeStyle = COLOR; g.stroke();
  }
  g.globalAlpha = 1;
}
// despues de los moviles: de lejos (el bus mide pocos px), un anillo alrededor del bus y el nombre del destino
export function marcaViaje(P) {
  if (!V || V.fase === "despegue") return;
  const g = fctx, px = ISO_S * P.unit, k = dpr;
  g.setTransform(1, 0, 0, 1, 0, 0);
  if (V.fase !== "fin") {
    const [x, y] = P.p(V.b.x, V.b.y, alturaEn(V.L, V.b.s));
    g.font = `600 ${12 * k}px system-ui, sans-serif`;
    g.textAlign = "center"; g.textBaseline = "bottom";
    g.lineWidth = 3 * k; g.strokeStyle = OSCURO; g.strokeText(V.b.nombre, x, y - 7 * k);
    g.fillStyle = "#f4f1e8"; g.fillText(V.b.nombre, x, y - 7 * k);
  }
  if (px > 3) return;
  const [x, y] = P.p(bus.x, bus.y, bus.z + 1.6);
  g.beginPath(); g.arc(x, y, 7 * k, 0, Math.PI * 2);
  g.lineWidth = 4 * k; g.strokeStyle = OSCURO; g.stroke();
  g.lineWidth = 2 * k; g.strokeStyle = COLOR; g.stroke();
  g.beginPath(); g.arc(x, y, 2.4 * k, 0, Math.PI * 2); g.fillStyle = "#f4f1e8"; g.fill();
}

// ---- el minimapa: el recorrido y el bus ----
export function viajeEnMini() {
  if (!V) return null;
  const L = V.L, s = V.s0 + V.dir * V.d, pts = [];
  const n = Math.max(2, Math.ceil(Math.abs(V.b.s - s) / 50));
  for (let i = 0; i <= n; i++) pts.push(punto(L, s + (V.b.s - s) * i / n));
  return { bus: [bus.x, bus.y], ruta: pts, destino: [V.b.x, V.b.y] };
}

// para las pruebas: las lineas, el viaje en curso y viajar por nombre de estacion
export const estadoViaje = () => V && { linea: V.L.nombre, desde: V.a.nombre, hasta: V.b.nombre, fase: V.fase, d: V.d, largo: V.largo,
  bus: { x: bus.x, y: bus.y, z: bus.z }, camara: cam ? (cam.suelta ? "suelta" : "sigue") : null };
export function viajarPorNombre(desde, hasta, linea) {
  const L = linea ? lineas.find(l => l.nombre === linea) : lineas[0];
  if (!L) return false;
  const a = desde ? L.est.find(e => e.nombre === desde) : cercana(L), b = L.est.find(e => e.nombre === hasta);
  return !!a && !!b && viajar(L, a.i, b.i);
}
export function relojViaje(on) { aMano = !on; camT = 0; }
export const lineasViaje = () => lineas.map(L => ({ nombre: L.nombre, largo: L.largo, estaciones: L.est.map(e => e.nombre) }));

// Aviones simulados en el Jorge Chávez: salen de su puerta, ruedan por las calles de rodaje, esperan antes de la
// pista, despegan, cruzan el mapa y se van; otros llegan de lejos, aterrizan y ruedan a una puerta libre. Usan la
// geometría de verdad del aeropuerto (scene.aero, de motor.aero_scene) y una librea propia, «Tiny Air», para que no
// se confundan con los de verdad (visor/aviones.js). Ver docs/visor.md, «Aviones simulados».
import { rnd, clamp01 } from "./util.js";
import { ISO_S, TINY_PPM } from "./estado.js";
import { T } from "./idioma.js";
import { LAT0, LON0, MX, MY, aLaVista, alfa, drawAvion, drawAvionTiny, luces, marco, pickAvion, zDibujo } from "./aviones.js";
import { hiddenTiny, occluders } from "./moviles.js";
import { drawOccluded } from "./siluetas.js";

export const simulados = [];
let G = null;  // el aeropuerto armado: nodos, vecinos, pistas, puestos y los puntos del mapa que se cruzan

// ======== la librea: ámbar con alas verde azulado (los de verdad son blancos) ========
const PAL_SIM = { cuerpo: [246, 190, 70], panza: [222, 150, 52], ala: [70, 150, 160], motor: [52, 96, 110] };
const COLAS_SIM = [[40, 120, 140], [150, 60, 140], [220, 80, 70]], FRANJA_SIM = [255, 250, 235];

// a dónde van y de dónde vienen: el rumbo desde Lima sale de su lat/lon
const CIUDADES = [
  ["Cusco", "CUZ", -13.53, -71.97], ["Arequipa", "AQP", -16.40, -71.54], ["Trujillo", "TRU", -8.11, -79.03],
  ["Piura", "PIU", -5.19, -80.63], ["Iquitos", "IQT", -3.75, -73.25], ["Tarapoto", "TPP", -6.49, -76.37],
  ["Chiclayo", "CIX", -6.77, -79.84], ["Juliaca", "JUL", -15.50, -70.13], ["Tacna", "TCQ", -18.01, -70.25],
  ["Pucallpa", "PCL", -8.38, -74.55], ["Santiago", "SCL", -33.45, -70.67], ["Bogotá", "BOG", 4.71, -74.07],
  ["Quito", "UIO", -0.18, -78.47], ["Buenos Aires", "EZE", -34.60, -58.38], ["São Paulo", "GRU", -23.55, -46.63],
  ["Panamá", "PTY", 8.98, -79.52], ["La Paz", "LPB", -16.50, -68.15], ["Ciudad de México", "MEX", 19.43, -99.13],
];
const rumboCiudad = c => Math.atan2(c[2] - LAT0, (c[3] - LON0) * Math.cos(LAT0 * Math.PI / 180));
// lugares de Lima por donde pasan (además del centro de cada zona del mapa): así recorren todo el mapa
const LUGARES = [
  [-12.0464, -77.0300], [-12.0970, -77.0365], [-12.1465, -77.0205], [-12.1720, -77.0310], [-12.0850, -76.9450],
  [-12.0050, -77.0050], [-11.9750, -77.0650], [-12.0700, -77.1600], [-12.2050, -76.9500], [-12.0300, -76.9300],
  [-12.0760, -77.0830],
];
const enM = ([lat, lon]) => [(lon - LON0) * MX, (lat - LAT0) * MY];

const SALE = 48000;     // m del centro de Miraflores: más lejos, el avión se va (y el que llega aparece a esa distancia)
const RODAJE = 12, PUSH = 1.6, GIRO_SUELO = 0.55;  // m/s rodando y empujado; rad/s al girar parado
const PLANEO = Math.tan(3 * Math.PI / 180), TOQUE = 350;  // la senda de 3° y dónde toca, desde la cabecera
const FUNDE = 2.5, MAX = 14, ESPERA_HOLD = 140;

const ang2 = a => a - Math.PI * 2 * Math.round(a / (Math.PI * 2));
const xyDe = i => [G.xy[2 * i], G.xy[2 * i + 1]];

// ======== el grafo: calles de rodaje (costo = largo) y pistas (cuestan 20 veces más: se ruedan solo para cruzarlas) ========
function armar(aero, sc) {
  const xy = aero.nodos, n = xy.length / 2, ady = Array.from({ length: n }, () => []);
  const une = (a, b, k) => { const c = Math.hypot(xy[2 * a] - xy[2 * b], xy[2 * a + 1] - xy[2 * b + 1]) * k; ady[a].push([b, c]); ady[b].push([a, c]); };
  for (let i = 0; i < aero.aristas.length; i += 2) une(aero.aristas[i], aero.aristas[i + 1], 1);
  const rodaje = ady.map(l => l.length > 0);
  const pistas = [];
  for (const p of aero.pistas) {
    if (p.n.length < 2) continue;
    for (let i = 1; i < p.n.length; i++) une(p.n[i - 1], p.n[i], 20);
    // la cabecera 16 es la del norte: se despega y se aterriza hacia el sur-sureste
    const a = p.n[0], b = p.n[p.n.length - 1], [na, nb] = xy[2 * a + 1] > xy[2 * b + 1] ? [a, b] : [b, a];
    const x0 = xy[2 * na], y0 = xy[2 * na + 1], L = Math.hypot(xy[2 * nb] - x0, xy[2 * nb + 1] - y0);
    const ux = (xy[2 * nb] - x0) / L, uy = (xy[2 * nb + 1] - y0) / L;
    const salidas = p.n.filter(i => rodaje[i]).map(i => ({ i, t: (xy[2 * i] - x0) * ux + (xy[2 * i + 1] - y0) * uy })).sort((q, r) => q.t - r.t);
    if (!salidas.length) continue;
    const refs = String(p.ref || "?").split("/"), ref = refs.find(r => /^1[5-7]/.test(r)) || refs[0];
    pistas.push({ ref, x0, y0, ux, uy, L, ang: Math.atan2(uy, ux), salidas, ocupa: null });
  }
  const puestos = aero.puestos.map(q => {
    const pts = [xyDe0(xy, q.n)];
    for (let i = 0; i < q.p.length; i += 2) pts.push([q.p[i], q.p[i + 1]]);
    const l = linea(pts);
    return { ref: q.ref || "", n: q.n, l, parada: Math.max(l.L * 0.4, l.L - 18), libre: true };
  }).filter(q => q.l.L > 5);
  const puntos = [...(sc.bboxes || [sc.bbox]).map(b => [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2]), ...LUGARES.map(enM)];
  return { xy, ady, pistas, puestos, puntos };
}
const xyDe0 = (xy, i) => [xy[2 * i], xy[2 * i + 1]];

// el camino más corto entre dos nodos (Dijkstra con un montículo): la lista de nodos, o null
function camino(a, b) {
  const n = G.ady.length, dist = new Float64Array(n).fill(Infinity), prev = new Int32Array(n).fill(-1), h = [];
  const sube = e => { h.push(e); let i = h.length - 1; while (i) { const p = (i - 1) >> 1; if (h[p][0] <= h[i][0]) break; [h[p], h[i]] = [h[i], h[p]]; i = p; } };
  const saca = () => {
    const top = h[0], last = h.pop();
    if (h.length) { h[0] = last; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < h.length && h[l][0] < h[m][0]) m = l; if (r < h.length && h[r][0] < h[m][0]) m = r; if (m === i) break; [h[m], h[i]] = [h[i], h[m]]; i = m; } }
    return top;
  };
  dist[a] = 0; sube([0, a]);
  while (h.length) {
    const [d, u] = saca();
    if (d > dist[u]) continue;
    if (u === b) break;
    for (const [v, c] of G.ady[u]) if (d + c < dist[v]) { dist[v] = d + c; prev[v] = u; sube([d + c, v]); }
  }
  if (dist[b] === Infinity) return null;
  const r = [];
  for (let u = b; u !== -1; u = prev[u]) r.push(u);
  r.reverse().costo = dist[b];
  return r;
}

// ======== una línea en el suelo: puntos [x, y] y el largo hasta cada uno ========
function linea(pts) {
  const p = [pts[0]];
  for (const q of pts.slice(1)) if (Math.hypot(q[0] - p[p.length - 1][0], q[1] - p[p.length - 1][1]) > 0.05) p.push(q);
  const acc = [0];
  for (let i = 1; i < p.length; i++) acc.push(acc[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]));
  return { pts: p, acc, L: acc[acc.length - 1] };
}
// el punto a s metros del comienzo y el rumbo del tramo
function enLinea(l, s) {
  const { pts, acc } = l;
  if (pts.length < 2) return [pts[0][0], pts[0][1], 0];
  s = Math.max(0, Math.min(l.L, s));
  let lo = 0, hi = acc.length - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (acc[m] <= s) lo = m; else hi = m; }
  const a = pts[lo], b = pts[hi], k = (s - acc[lo]) / (acc[hi] - acc[lo] || 1);
  return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, Math.atan2(b[1] - a[1], b[0] - a[0])];
}
const lado = (p, x, y) => Math.abs((x - p.x0) * -p.uy + (y - p.y0) * p.ux);  // m al eje de la pista
const largo = (p, x, y) => (x - p.x0) * p.ux + (y - p.y0) * p.uy;           // m desde la cabecera, a lo largo

// ======== armar vuelos ========
const azar = a => a[(Math.random() * a.length) | 0];
const libres = () => G.puestos.filter(q => q.libre);
function nuevo(extra) {
  const o = { sim: true, avion: true, x: 0, y: 0, z: 0, alt: 0, zd: 3.3, vs: 0, v: 0, ang: 0, bank: 0, a: 1, sale: false,
    pal: PAL_SIM, cola: azar(COLAS_SIM), franja: FRANJA_SIM, ph: Math.random() * 10, tren: true, lz: {}, t: 0, ...extra };
  o.vuelo = `TNY ${100 + ((Math.random() * 900) | 0)}`; o.name = o.vuelo; o.id = o.vuelo;
  o.ciudad = azar(CIUDADES);
  simulados.push(o);
  return o;
}
// estacionado en un puesto (que queda tomado), con la nariz hacia adentro
function estacionar(o, q, quieto) {
  q.libre = false; o.puesto = q; o.fase = "puerta"; o.llega = false; o.pista = null;
  const [x, y, a] = enLinea(q.l, q.parada);
  o.x = x; o.y = y; o.ang = a; o.alt = 0; o.v = 0; o.vs = 0; o.bank = 0;
  o.quieto = quieto; o.ciudad = azar(CIUDADES);
  o.vuelo = `TNY ${100 + ((Math.random() * 900) | 0)}`; o.name = o.id = o.vuelo;
}
// los puntos del mapa que cruza: dos al azar, el primero lejos de donde está
function cruce(x, y, alts) {
  const ps = G.puntos.filter(p => Math.hypot(p[0] - x, p[1] - y) > 5000), out = [];
  for (const alt of alts) {
    if (!ps.length) break;
    const i = (Math.random() * ps.length) | 0, [px, py] = ps.splice(i, 1)[0];
    out.push({ x: px, y: py, alt, v: 115 });
  }
  return out;
}
// un avión que llega: aparece lejos, del lado de su ciudad, cruza el mapa y baja hasta la final de su pista
function llegada(enFinal) {
  const p = azar(G.pistas), c = azar(CIUDADES), r = rumboCiudad(c);
  const o = nuevo({ llega: true, pista: p, ciudad: c, a: 0, tren: false });
  const faf = { x: p.x0 - p.ux * 16000, y: p.y0 - p.uy * 16000, alt: 900, v: 85 };
  const fi = { x: p.x0 - p.ux * 9000, y: p.y0 - p.uy * 9000, alt: 470, v: 75, fin: true };
  if (enFinal) {  // las pruebas: ya en la final, a 9 km
    Object.assign(o, { x: fi.x, y: fi.y, alt: fi.alt, v: 75, ang: p.ang, fase: "final", a: 1 });
    return o;
  }
  o.x = Math.cos(r) * SALE * 0.96; o.y = Math.sin(r) * SALE * 0.96; o.alt = 3600; o.v = 125;
  o.wps = [...cruce(o.x, o.y, [2300, 1500]), faf, fi];
  o.ang = Math.atan2(o.wps[0].y - o.y, o.wps[0].x - o.x);
  o.fase = "llega";
  return o;
}
// un avión que sale de su puerta: va a la pista que le queda más cerca por las calles de rodaje (el camino de menor
// costo hasta su cabecera), y espera antes de entrar
function salida(o) {
  const q = o.puesto;
  let p = null, nodos = null;
  for (const pi of G.pistas) {
    const c = camino(q.n, pi.salidas[0].i);
    if (c && (!nodos || c.costo < nodos.costo)) { p = pi; nodos = c; }
  }
  if (!nodos) return false;
  const l = linea(nodos.map(xyDe));
  // el punto de espera: el último del camino a 80 m o más del eje de la pista
  let hold = Math.max(0, l.L - 60);
  for (let s = l.L; s >= 0; s -= 4) { const [x, y] = enLinea(l, s); if (lado(p, x, y) >= 80) { hold = s; break; } }
  Object.assign(o, { pista: p, llega: false, fase: "remolque", s: q.parada, linea: l, hold, t: 0, bloqT: 0 });
  return true;
}

// ======== el paso de la simulación (lo llama simulate de visor/transito.js con su dt: con la animación apagada no corre) ========
let proxLlegada = 20, iniciado = false;
export function simAeropuerto(dt) {
  if (!G || dt <= 0) return;
  for (let i = simulados.length - 1; i >= 0; i--) {
    const o = simulados[i];
    paso(o, dt);
    o.a = clamp01(o.a + (o.sale ? -dt : dt) / FUNDE);
    if (o.sale && o.a <= 0) {
      if (o.puesto) o.puesto.libre = true;
      if (o.pista?.ocupa === o) o.pista.ocupa = null;
      simulados.splice(i, 1);
    }
    o.zd = Math.min(o.alt + 3.3, zDibujo(o.alt));
    o.z = o.alt;
    luzDe(o);
  }
  // llegan de a poco: uno cada 50 a 110 s mientras haya menos de 3 en camino
  proxLlegada -= dt;
  if (proxLlegada <= 0) {
    proxLlegada = rnd(50, 110);
    const enCamino = simulados.filter(o => o.fase === "llega" || o.fase === "final").length;
    if (enCamino < 3 && simulados.length < MAX && libres().length) llegada(false);
  }
}
function paso(o, dt) {
  switch (o.fase) {
    case "puerta":
      if (o.quieto > 0) { o.quieto -= dt; return; }
      if (!salida(o)) { o.quieto = 30; }
      return;
    case "remolque": {  // lo empujan para atrás por la línea de su puesto, con la nariz hacia la puerta
      o.s = Math.max(0, o.s - PUSH * dt); o.v = PUSH;
      const [x, y, a] = enLinea(o.puesto.l, o.s);
      o.x = x; o.y = y; o.ang += ang2(a - o.ang) * Math.min(1, dt * 3);
      if (o.s <= 0) { o.fase = "giro"; o.v = 0; o.puesto.libre = true; o.puestoSale = o.puesto; o.puesto = null; o.s = 0; o.t = 0; }
      return;
    }
    case "giro": {  // parado, gira hacia la calle de rodaje
      const [, , a] = enLinea(o.linea, 8), d = ang2(a - o.ang);
      o.ang += Math.sign(d) * Math.min(Math.abs(d), GIRO_SUELO * dt);
      o.t += dt;
      if (Math.abs(d) < 0.02 && o.t > 2) { o.fase = "rodaje"; o.t = 0; }
      return;
    }
    case "rodaje":
      if (rodar(o, dt, o.hold, RODAJE)) { o.fase = "espera"; o.t = 0; o.espera = rnd(8, 20); }
      return;
    case "espera": {  // antes de la pista: entra cuando nadie la usa y no viene nadie en la final
      o.t += dt; o.v = 0; o.quien = null;
      if (o.t >= o.espera && (pistaLibre(o.pista) || o.t > ESPERA_HOLD)) { o.fase = "entra"; o.pista.ocupa = o; }
      return;
    }
    case "entra":
      if (rodar(o, dt, o.linea.L, 6, true)) { o.fase = "alinea"; o.t = largo(o.pista, o.x, o.y); }
      return;
    case "alinea": {  // en la cabecera, gira al rumbo de la pista
      const p = o.pista, d = ang2(p.ang - o.ang);
      o.ang += Math.sign(d) * Math.min(Math.abs(d), GIRO_SUELO * dt); o.v = 0;
      o.x = p.x0 + p.ux * o.t; o.y = p.y0 + p.uy * o.t;
      if (Math.abs(d) < 0.01) { o.ang = p.ang; o.fase = "carrera"; }
      return;
    }
    case "carrera": {  // la carrera de despegue: acelera por la pista, a 74 m/s levanta la nariz y sube
      const p = o.pista;
      o.v = Math.min(80, o.v + 2.2 * dt); o.t += o.v * dt;
      o.x = p.x0 + p.ux * o.t; o.y = p.y0 + p.uy * o.t;
      if (o.v >= 74) { o.vs = Math.min(11, o.vs + 4 * dt); o.alt += o.vs * dt; }
      if (o.alt > 35) {
        o.fase = "ascenso";
        const r = rumboCiudad(o.ciudad);
        o.wps = [{ x: p.x0 + p.ux * (o.t + 7000), y: p.y0 + p.uy * (o.t + 7000), alt: 900, v: 95, sube: true },
          ...cruce(p.x0 + p.ux * (o.t + 7000), p.y0 + p.uy * (o.t + 7000), [2000, 2800]),
          { x: Math.cos(r) * (SALE + 4000), y: Math.sin(r) * (SALE + 4000), alt: 4200, v: 135, ultimo: true }];
      }
      return;
    }
    case "ascenso": case "ruta": case "llega":
      if (o.pista?.ocupa === o && o.alt > 200) o.pista.ocupa = null;
      if (o.fase === "ascenso" && !o.wps[0]?.sube) o.fase = "ruta";
      volar(o, dt);
      if (o.fase !== "llega" && (Math.hypot(o.x, o.y) > SALE || !o.wps.length)) o.sale = true;
      if (o.fase === "llega" && !o.wps.length) o.fase = "final";
      if (o.fase === "llega" && o.alt < 600) o.tren = true;
      if (o.fase !== "llega" && o.alt > 300) o.tren = false;
      return;
    case "final": return final(o, dt);
    case "frenada": {  // en la pista: frena hasta velocidad de rodaje y sale por la primera calle que tenga adelante
      const p = o.pista;
      o.v = Math.max(15, o.v - 2.4 * dt); o.t += o.v * dt;
      o.x = p.x0 + p.ux * o.t; o.y = p.y0 + p.uy * o.t;
      if (o.v <= 15.5) aPuerta(o);
      return;
    }
    case "aPuerta":
      if (o.pista?.ocupa === o && lado(o.pista, o.x, o.y) > 70) o.pista.ocupa = null;
      if (rodar(o, dt, o.fin, RODAJE)) {
        if (o.pista?.ocupa === o) o.pista.ocupa = null;
        const q = o.puesto; o.puesto = null; q.libre = true;
        estacionar(o, q, rnd(60, 200));
      }
      return;
  }
}
// la pista está libre: nadie entrando o despegando, nadie frenando y nadie en la final a menos de 12 km
function pistaLibre(p) {
  if (p.ocupa && simulados.includes(p.ocupa)) return false;
  return !simulados.some(o => o.pista === p && (o.fase === "frenada" || (o.fase === "final" && largo(p, o.x, o.y) > -12000)));
}
// rodar por su línea hasta la marca: frena antes de las curvas cerradas, al llegar y detrás de otro que rueda
function rodar(o, dt, hasta, vmax, suave) {
  const l = o.linea;
  const [, , a0] = enLinea(l, o.s), [, , a1] = enLinea(l, o.s + 45);
  let vt = Math.abs(ang2(a1 - a0)) > 0.5 || suave ? Math.min(vmax, 5) : vmax;
  vt = Math.min(vt, Math.sqrt(2 * 1.2 * Math.max(0, hasta - o.s)) + 0.3);
  // espera detrás del que va adelante en su mismo sentido. Uno que viene de frente no lo frena (por la misma calle no hay
  // cómo cederse el paso: se cruzan); si los dos se frenan entre sí, pasa uno; y si en 45 s no avanza (y no es la fila
  // de la espera), sigue sin mirar por 15 s
  if (o.pasa > 0) o.pasa -= dt;
  const otro = o.pasa > 0 ? null : delante(o);
  if (otro && Math.cos(otro.ang - o.ang) > -0.5 && !(otro.quien === o && o.vuelo > otro.vuelo)) {
    o.quien = otro; vt = 0;
    if (!["espera", "entra", "alinea"].includes(otro.fase) && (o.bloqT += dt) > 45) { o.pasa = 15; o.bloqT = 0; }
  } else { o.quien = null; o.bloqT = 0; }
  o.v += Math.max(-2.5 * dt, Math.min(1.2 * dt, vt - o.v));
  o.s = Math.min(hasta, o.s + Math.max(0, o.v) * dt);
  const [x, y, a] = enLinea(l, o.s);
  o.x = x; o.y = y; o.ang += ang2(a - o.ang) * Math.min(1, dt * 5);
  return o.s >= hasta - 0.05;
}
// otro avión en el suelo a menos de 75 m por delante
function delante(o) {
  const ca = Math.cos(o.ang), sa = Math.sin(o.ang);
  for (const b of simulados) {
    if (b === o || b.alt > 1 || b.fase === "puerta") continue;
    const dx = b.x - o.x, dy = b.y - o.y, d = Math.hypot(dx, dy);
    if (d < 75 && d > 0.1 && (dx * ca + dy * sa) > 0.8 * d) return b;
  }
  return null;
}
// en el aire: va a su próximo punto girando como mucho 4° por segundo, inclinado en el viraje
function volar(o, dt) {
  const w = o.wps[0];
  if (!w) { o.x += Math.cos(o.ang) * o.v * dt; o.y += Math.sin(o.ang) * o.v * dt; return; }
  const dx = w.x - o.x, dy = w.y - o.y, d = Math.hypot(dx, dy);
  const giro = Math.max(-0.07, Math.min(0.07, ang2(Math.atan2(dy, dx) - o.ang) * 0.6));
  o.ang = ang2(o.ang + giro * dt);
  o.bank += (Math.max(-0.45, Math.min(0.45, giro * 6)) - o.bank) * Math.min(1, dt * 1.5);
  o.v += Math.max(-1.5 * dt, Math.min(1.5 * dt, w.v - o.v));
  o.vs = Math.max(-8, Math.min(12, (w.alt - o.alt) / Math.max(5, Math.min(d / Math.max(o.v, 1), 90))));
  o.alt = Math.max(0, o.alt + o.vs * dt);
  o.x += Math.cos(o.ang) * o.v * dt; o.y += Math.sin(o.ang) * o.v * dt;
  if (d < 900 || (d < 3000 && dx * Math.cos(o.ang) + dy * Math.sin(o.ang) < 0)) o.wps.shift();
}
// la final: sigue el eje de la pista (persigue un punto 2 km adelante sobre él) y baja por la senda de 3°
function final(o, dt) {
  const p = o.pista, s = largo(p, o.x, o.y);
  const tx = p.x0 + p.ux * (s + 2000), ty = p.y0 + p.uy * (s + 2000);
  const giro = Math.max(-0.09, Math.min(0.09, ang2(Math.atan2(ty - o.y, tx - o.x) - o.ang) * 0.8));
  o.ang = ang2(o.ang + giro * dt);
  o.bank += (Math.max(-0.4, Math.min(0.4, giro * 6)) - o.bank) * Math.min(1, dt * 1.5);
  o.v += Math.max(-1.2 * dt, Math.min(1.2 * dt, 70 - o.v));
  const meta = Math.max(0, (TOQUE - s) * PLANEO), a0 = o.alt;
  o.alt = Math.max(0, o.alt + (meta - o.alt) * Math.min(1, dt * 0.6) - (s > -400 ? 0.4 * dt : 0));
  o.vs = (o.alt - a0) / dt;
  o.x += Math.cos(o.ang) * o.v * dt; o.y += Math.sin(o.ang) * o.v * dt;
  o.tren = true;
  if (s > -9000) p.ocupa = p.ocupa && simulados.includes(p.ocupa) && p.ocupa !== o ? p.ocupa : o;
  if (s >= TOQUE - 20 || (s > 0 && o.alt < 0.6)) {  // toca: queda sobre el eje
    o.fase = "frenada"; o.alt = 0; o.vs = 0; o.bank = 0; o.ang = p.ang; o.t = Math.max(s, 0);
    o.x = p.x0 + p.ux * o.t; o.y = p.y0 + p.uy * o.t;
  }
}
// ya frenó: la salida de la pista que tiene adelante y el camino a un puesto libre (de los cercanos, uno al azar)
function aPuerta(o) {
  const p = o.pista, sal = p.salidas.find(e => e.t > o.t + 30) || p.salidas[p.salidas.length - 1];
  const [ex, ey] = xyDe(sal.i);
  const cerca = libres().sort((a, b) => Math.hypot(...xyDe(a.n).map((v, k) => v - [ex, ey][k])) - Math.hypot(...xyDe(b.n).map((v, k) => v - [ex, ey][k]))).slice(0, 6);
  for (const q of cerca.sort(() => Math.random() - 0.5)) {
    const nodos = camino(sal.i, q.n);
    if (!nodos) continue;
    const pts = [[o.x, o.y], ...nodos.map(xyDe), ...q.l.pts.slice(1)];
    const l = linea(pts), resto = q.l.L - q.parada;
    q.libre = false;
    Object.assign(o, { fase: "aPuerta", puesto: q, linea: l, s: 0, fin: Math.max(0, l.L - resto), bloqT: 0 });
    return;
  }
  o.sale = true;  // sin puesto libre ni camino: se va (no pasa con 166 puestos, pero por si acaso)
}
// las luces de cada momento: en la puerta, apagadas; rodando, navegación, faro y la de rodaje; en la pista y en el aire,
// los estrobos; los faros de aterrizaje en la carrera, al subir bajo y en la final
function luzDe(o) {
  const f = o.fase, suelo = ["remolque", "giro", "rodaje", "espera", "entra", "aPuerta"].includes(f);
  o.lz.nav = f !== "puerta"; o.lz.faro = f !== "puerta";
  o.lz.estrobo = !suelo && f !== "puerta";
  o.lz.aterrizaje = ["rodaje", "entra", "alinea", "carrera", "final", "frenada", "aPuerta"].includes(f) || (o.alt < 1500 && (f === "ascenso" || (f === "llega" && o.vs < -1)));
}

// ======== al cargar la escena: lo llama index.html con la escena ya unida (sin scene.aero no hace nada) ========
export function iniciarAeropuerto(sc) {
  if (iniciado || !sc?.aero?.nodos?.length || new URLSearchParams(location.search).get("simulados") === "no") return;
  try { G = armar(sc.aero, sc); } catch (e) { console.error("aeropuerto", e); G = null; return; }
  if (!G.pistas.length || !G.puestos.length) { G = null; return; }
  iniciado = true;
  // unos estacionados, que salen escalonados (el primero enseguida), dos que llegan y uno que se va cruzando el mapa
  const qs = libres().sort(() => Math.random() - 0.5).slice(0, 8);
  qs.forEach((q, i) => estacionar(nuevo(), q, i === 0 ? 4 : rnd(20, 240)));
  for (let k = 0; k < 2; k++) {
    const o = llegada(false);
    const w = o.wps.shift();  // ya va por su primer punto del mapa
    Object.assign(o, { x: w.x - Math.cos(o.ang) * 3000, y: w.y - Math.sin(o.ang) * 3000, alt: w.alt + 300, v: 115, a: 1 });
    o.ang = Math.atan2(o.wps[0].y - o.y, o.wps[0].x - o.x);
  }
  const d = nuevo({ fase: "ruta", alt: 2600, v: 120, tren: false }), r = rumboCiudad(d.ciudad);
  const [px, py] = azar(G.puntos);
  d.x = px; d.y = py; d.wps = [{ x: Math.cos(r) * (SALE + 4000), y: Math.sin(r) * (SALE + 4000), alt: 4200, v: 135, ultimo: true }];
  d.ang = Math.atan2(d.wps[0].y - d.y, d.wps[0].x - d.x);
  for (const o of simulados) { o.zd = Math.min(o.alt + 3.3, zDibujo(o.alt)); o.z = o.alt; luzDe(o); }
}
// para las pruebas: que uno salga ya o que uno aparezca en la final
export function forzarSalida() {
  if (!G) return null;
  let o = simulados.find(a => a.fase === "puerta");
  if (!o) { const q = libres()[0]; if (!q) return null; o = nuevo(); estacionar(o, q, 0); }
  o.quieto = 0;
  return o;
}
export function forzarLlegada() {
  if (!G) return null;
  const o = llegada(true);
  o.zd = Math.min(o.alt + 3.3, zDibujo(o.alt)); o.z = o.alt; luzDe(o);
  return o;
}

// ======== dibujo: en #fx con los aviones de verdad. Abajo (rodando, despegando) los tapan edificios y árboles como a
// un auto; arriba van encima de todo ========
const BAJO = 60;
const proxy = o => ({ x: o.x, y: o.y, z: 0, zp: o.zd, car: true, len: 36, ang: o.ang });
function caja(P, o) {
  const { W } = marco(P, o);
  let a = Infinity, c = Infinity, e = -Infinity, f = -Infinity;
  for (const q of [W(0, 21, -3.5), W(0, -20, 10), W(17.5, -9, 1.5), W(-17.5, -9, 1.5), W(0, 21, 2), W(0, -20, -3.5), P.p(o.x, o.y, 0)]) {
    a = Math.min(a, q[0]); c = Math.min(c, q[1]); e = Math.max(e, q[0]); f = Math.max(f, q[1]);
  }
  return [a - 3, c - 3, e + 3, f + 3];
}
// la sombra en el suelo, para los que están en tierra o casi
function sombra(g, P, o) {
  const ca = Math.cos(o.ang), sa = Math.sin(o.ang), lx = -sa, ly = ca;
  const S = (lat, fw) => P.p(o.x + lx * lat + ca * fw, o.y + ly * lat + sa * fw, 0.05);
  const pol = pts => { g.moveTo(...pts[0]); for (const q of pts.slice(1)) g.lineTo(...q); g.closePath(); };
  g.fillStyle = `rgba(20,24,34,${0.2 * (1 - clamp01(o.alt / BAJO))})`;
  g.beginPath();
  pol([S(2, 19), S(-2, 19), S(-2, -18), S(2, -18)]);
  for (const sg of [1, -1]) pol([S(2 * sg, 4), S(17 * sg, -7), S(17 * sg, -9.5), S(2 * sg, -4)]);
  g.fill();
}
export function drawAeropuerto(g, P, now) {
  if (!simulados.length) return;
  const tiny = ISO_S * P.unit * 36 * 0.8 < 12 || ISO_S * P.unit < TINY_PPM * 0.5;
  for (const o of aLaVista(P, g.canvas.width, g.canvas.height, simulados)) {
    const a = alfa(o);
    if (a < 0.02) continue;
    if (o.alt >= BAJO) { g.globalAlpha = a; tiny ? drawAvionTiny(g, P, o) : drawAvion(g, P, o, now); continue; }
    const px = proxy(o), d = P.depth(o.x, o.y);
    if (tiny) { if (!hiddenTiny(P, px, d)) { g.globalAlpha = a; drawAvionTiny(g, P, o); } continue; }
    const dib = h => { h.globalAlpha = a; sombra(h, P, o); drawAvion(h, P, o, now); h.globalAlpha = 1; };
    const bb = caja(P, o), occ = occluders(P, px, bb, d);
    g.globalAlpha = 1;
    occ.length ? drawOccluded(P, bb, occ, dib, g) : dib(g);
  }
  g.globalAlpha = 1;
}
// de noche, en #beam (lo llama noche.js): sus luces encima del tinte, salvo las de los que tapa un edificio
export function lucesAeropuerto(g, P, now, level) {
  if (!simulados.length) return;
  for (const o of aLaVista(P, g.canvas.width, g.canvas.height, simulados)) {
    if (o.alt < BAJO && hiddenTiny(P, proxy(o), P.depth(o.x, o.y))) continue;
    g.globalAlpha = level * alfa(o);
    luces(g, P, o, now, marco(P, o).W, true);
  }
  g.globalAlpha = 1;
}
export const pickAeropuerto = (P, sx, sy) => simulados.length ? pickAvion(P, sx, sy, simulados) : null;

// ======== su ficha (visor/ficha.js): dice que es simulado y qué está haciendo ========
const ESTADOS = {
  puerta: ["En puerta", "At the gate"], rodando: ["Rodando", "Taxiing"], esperando: ["Esperando", "Holding"],
  despegando: ["Despegando", "Taking off"], vuelo: ["En vuelo", "In flight"], aterrizando: ["Aterrizando", "Landing"],
};
export function estadoDe(o) {
  const f = o.fase;
  if (f === "puerta") return "puerta";
  if (["remolque", "giro", "rodaje", "aPuerta"].includes(f)) return "rodando";
  if (f === "espera") return "esperando";
  if (["entra", "alinea", "carrera", "ascenso"].includes(f)) return "despegando";
  if (f === "final" || f === "frenada") return "aterrizando";
  return "vuelo";
}
function ahoraTexto(o) {
  const p = o.pista?.ref || "", c = o.ciudad[0], q = o.puesto?.ref;
  switch (o.fase) {
    case "puerta": return T(`En puerta${q ? ` ${q}` : ""}, embarcando para ${c}`, `At gate${q ? ` ${q}` : ""}, boarding for ${c}`);
    case "remolque": return T("Rodando: lo empujan fuera de la puerta", "Taxiing: pushback from the gate");
    case "giro": case "rodaje": return T(`Rodando a la pista ${p}`, `Taxiing to runway ${p}`);
    case "espera": return T(`Esperando para entrar a la pista ${p}`, `Holding short of runway ${p}`);
    case "entra": case "alinea": return T(`Despegando: entra a la pista ${p}`, `Taking off: lining up on runway ${p}`);
    case "carrera": return T(`Despegando por la pista ${p}`, `Taking off from runway ${p}`);
    case "ascenso": return T("Despegando: sube", "Taking off: climbing");
    case "ruta": return T(`En vuelo a ${c}`, `In flight to ${c}`);
    case "llega": return T("En vuelo, llegando a Lima", "In flight, inbound to Lima");
    case "final": return T(`Aterrizando en la pista ${p}`, `Landing on runway ${p}`);
    case "frenada": return T("Aterrizando: frena en la pista", "Landing: braking on the runway");
    case "aPuerta": return T(`Rodando a la puerta${q ? ` ${q}` : ""}`, `Taxiing to gate${q ? ` ${q}` : ""}`);
  }
  return "";
}
export function fichaSimulado(o) {
  const fmt = n => n.toLocaleString(T("es-PE", "en-US")), est = estadoDe(o), lima = "Lima (LIM)", c = `${o.ciudad[0]} (${o.ciudad[1]})`;
  const filas = [[T("Estado", "Status"), T(...ESTADOS[est])], [T("Ahora", "Now"), ahoraTexto(o)],
    [T("Viene de", "From"), o.llega ? c : lima], [T("Va a", "To"), o.llega ? lima : c]];
  if (o.alt > 1) filas.push([T("Altura", "Altitude"), `${fmt(Math.round(o.alt / 10) * 10)} m (${fmt(Math.round(o.alt * 3.28084 / 100) * 100)} ${T("pies", "ft")})`]);
  if (o.v > 1) filas.push([T("Velocidad", "Speed"), `${fmt(Math.round(o.v * 3.6))} km/h`]);
  filas.push([T("Datos", "Data"), T("Simulado en el visor: no es un vuelo de verdad", "Simulated in the viewer: not a real flight")]);
  return { titulo: o.vuelo, tipo: T("Tiny Air · avión simulado", "Tiny Air · simulated airplane"), filas, enlace: null, estado: est };
}

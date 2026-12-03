// Parapentes sobre el malecón de Miraflores: planean de día a lo largo del acantilado. Ver docs/visor.md.
import { T } from "./idioma.js";
import { rgb, rnd, hash01, clamp01, SKIN } from "./util.js";
import { ISO_S } from "./estado.js";
import { onGround } from "./terreno.js";
import { boxPts, drawBox } from "./moviles.js";
import { turnTo } from "./transito.js";
import { hour, lightAt } from "./noche.js";

// ======== parapentes: vuelo de ladera sobre el borde de la meseta ========
// Salen del malecón junto al Parque Raimondi y aprovechan la brisa del mar que sube por el acantilado: van y
// vienen paralelos a la costa, un poco mar afuera del borde, y viran siempre hacia el mar. Cada uno vuela con
// coordenadas de ladera (s = metros a lo largo del borde, d = metros mar afuera de él) y una altura z sobre la
// meseta; el borde (RIDGE) se calcula al armar la escena con la costa de scene.terrain.sea y la meseta.
export const parapentes = [];
let RIDGE = null;  // [{ x, y, nx, ny }] cada STEP m a lo largo del borde, con la normal hacia el mar
const STEP = 10, V = 9, TURN = 6, N = 6;  // m entre puntos del borde, m/s de vuelo, s que dura un viraje, cuantos
const SPAN = 4.6, ARC = 6, H = 7;  // media envergadura, radio del arco y altura del ala sobre el piloto (m)
const WINGS = [[[232, 64, 52], [250, 200, 60]], [[40, 120, 210], [240, 240, 236]], [[250, 140, 40], [60, 60, 70]],
  [[120, 200, 90], [250, 236, 90]], [[220, 70, 150], [90, 60, 170]], [[60, 190, 200], [236, 96, 60]], [[250, 220, 60], [40, 110, 70]]];
const SUITS = [[40, 44, 56], [70, 40, 36], [30, 60, 90], [60, 64, 60]];

// el borde de la meseta frente al mar: se marcha desde mar adentro hacia tierra, a lo largo del eje de la costa,
// hasta dar con la meseta; luego se suaviza (quita picos de un muelle o de la quebrada) y se recorta al recuadro
function ridge(sc) {
  const sea = sc.terrain && sc.terrain.sea;
  if (!sea || !sea.tracks || sea.tracks.length < 250) return null;
  const t = sea.tracks, n = t.length / 5, ax = t[0], ay = t[1], L = Math.hypot(t[5 * n - 5] - ax, t[5 * n - 4] - ay);
  if (L < 400) return null;
  const ux = (t[5 * n - 5] - ax) / L, uy = (t[5 * n - 4] - ay) / L;
  let sg = 0;  // de que lado del eje queda el mar: el de las normales de la orilla
  for (let i = 0; i < n; i++) sg += t[5 * i + 2] * uy - t[5 * i + 3] * ux;
  const mx = sg >= 0 ? uy : -uy, my = sg >= 0 ? -ux : ux;
  const m = Math.floor(L / STEP) + 1, e = new Array(m).fill(null);
  for (let i = 0; i < m; i++) {
    const bx = ax + ux * i * STEP, by = ay + uy * i * STEP;
    for (let d = 250, run = 0; d > -600; d -= 2) {
      run = onGround(bx + mx * d, by + my * d) ? run + 1 : 0;
      if (run === 3) { e[i] = d + 4; break; }
    }
  }
  const ok = e.map((v, i) => i).filter(i => e[i] !== null);
  if (ok.length < 20) return null;
  for (let i = 0, k = 0; i < m; i++) {  // los huecos, interpolados entre los vecinos
    if (e[i] !== null) continue;
    while (k < ok.length - 1 && ok[k + 1] < i) k++;
    const a = ok[k], b = ok[Math.min(k + 1, ok.length - 1)];
    e[i] = a === b || i < a ? e[a] : i > b ? e[b] : e[a] + (e[b] - e[a]) * (i - a) / (b - a);
  }
  const med = e.map((_, i) => { const w = e.slice(Math.max(0, i - 2), i + 3).sort((p, q) => p - q); return w[w.length >> 1]; });
  const avg = med.map((_, i) => { const w = med.slice(Math.max(0, i - 5), i + 6); return w.reduce((p, q) => p + q, 0) / w.length; });
  const pts = avg.map((d, i) => ({ x: ax + ux * i * STEP + mx * d, y: ay + uy * i * STEP + my * d }));
  // solo donde el vuelo entero (hasta ~130 m mar afuera) cae dentro del recuadro de Miraflores
  const b = (sc.bboxes || [sc.bbox])[0], M = 20;
  const inBox = (x, y) => !b || (x > b[0] + M && x < b[2] - M && y > b[1] + M && y < b[3] - M);
  let best = [0, -1];
  for (let i = 0, i0 = 0; i <= m; i++) {
    const p = pts[i];
    if (i < m && inBox(p.x, p.y) && inBox(p.x + mx * 130, p.y + my * 130)) continue;
    if (i - i0 > best[1] - best[0]) best = [i0, i];
    i0 = i + 1;
  }
  const R = pts.slice(best[0], best[1]);
  if (R.length < 40) return null;  // al menos ~400 m de borde
  for (let i = 0; i < R.length; i++) {  // la normal hacia el mar, de la tangente local
    const a = R[Math.max(0, i - 2)], c = R[Math.min(R.length - 1, i + 2)], l = Math.hypot(c.x - a.x, c.y - a.y) || 1;
    const tx = (c.x - a.x) / l, ty = (c.y - a.y) / l;
    R[i].nx = ty * Math.sign(mx * ty - my * tx || 1); R[i].ny = -tx * Math.sign(mx * ty - my * tx || 1);
  }
  return R;
}
// punto del borde a s metros de su comienzo (interpolado)
function at(s) {
  const f = Math.min(RIDGE.length - 1.001, Math.max(0, s / STEP)), i = Math.floor(f), k = f - i, a = RIDGE[i], b = RIDGE[i + 1];
  return [a.x + (b.x - a.x) * k, a.y + (b.y - a.y) * k, a.nx + (b.nx - a.nx) * k, a.ny + (b.ny - a.ny) * k];
}
// punto del acantilado mas cercano a (x, y) dentro de maxDist, con tangente y distancia con signo al borde (d > 0 mar afuera)
export function bordeCercano(x, y, maxDist = 800) {
  if (!RIDGE || RIDGE.length < 2) return null;
  let bi = -1, bd = maxDist * maxDist;
  for (let i = 0; i < RIDGE.length; i++) {
    const p = RIDGE[i], d2 = (p.x - x) ** 2 + (p.y - y) ** 2;
    if (d2 < bd) { bd = d2; bi = i; }
  }
  if (bi < 0) return null;
  const p = RIDGE[bi], a = RIDGE[Math.max(0, bi - 1)], c = RIDGE[Math.min(RIDGE.length - 1, bi + 1)];
  const l = Math.hypot(c.x - a.x, c.y - a.y) || 1, tx = (c.x - a.x) / l, ty = (c.y - a.y) / l;
  return { x: p.x, y: p.y, nx: p.nx, ny: p.ny, tx, ty, d: (x - p.x) * p.nx + (y - p.y) * p.ny };
}

export function setupParapentes(sc) {
  parapentes.length = 0;
  RIDGE = ridge(sc);
  if (!RIDGE) return;
  const len = (RIDGE.length - 1) * STEP;
  // el despegue: el punto del borde más cercano al Parque Raimondi (si no está, el medio del borde)
  let home = len / 2;
  const pk = (sc.parks || []).find(q => /Raimondi/.test(q.name || (q.t && q.t.name) || ""));
  if (pk) {
    let cx = 0, cy = 0, bd = Infinity;
    for (let i = 0; i < pk.p.length; i += 2) { cx += pk.p[i]; cy += pk.p[i + 1]; }
    cx /= pk.p.length / 2; cy /= pk.p.length / 2;
    RIDGE.forEach((r, i) => { const d = Math.hypot(r.x - cx, r.y - cy); if (d < bd) { bd = d; home = i * STEP; } });
  }
  const lo = 60, hi = len - 60;
  home = Math.min(hi - 100, Math.max(lo + 100, home));
  for (let k = 0; k < N; k++) {
    const o = { parapente: true, name: T("Parapente", "Paraglider"), len: 2, zp: 4, home, lo, hi,
                s: Math.min(hi, Math.max(lo, home + rnd(-450, 450))), dir: Math.random() < 0.5 ? -1 : 1, turn: -1,
                dt: rnd(15, 70), zb: rnd(22, 48), ph: rnd(0, 6.3), clock: 0, ang: 0, bank: 0,
                wing: WINGS[k % WINGS.length], suit: SUITS[k % SUITS.length], skin: SKIN[(Math.random() * SKIN.length) | 0],
                // cada uno sale y aterriza a su hora: de día, siempre con las luces de la ciudad apagadas
                h0: 7 + 3 * hash01(k, 7, 1), h1: 16.2 + 1.2 * hash01(k, 7, 2) };
    o.d = o.dt;
    nextLeg(o);
    place(o);
    const [x1, y1] = at(o.s + o.dir * 5);
    o.ang = Math.atan2(y1 - o.y, x1 - o.x);  // a lo largo del borde, en su sentido
    parapentes.push(o);
  }
}
// hasta dónde llega en esta pasada antes de virar
function nextLeg(o) {
  o.end = o.dir > 0 ? Math.min(o.hi, o.home + rnd(50, 600)) : Math.max(o.lo, o.home - rnd(50, 600));
  if ((o.end - o.s) * o.dir < 40) o.end = o.s + o.dir * 40;
}
function place(o) {
  const [x, y, nx, ny] = at(o.s);
  o.x = x + nx * o.d; o.y = y + ny * o.d;
  o.z = Math.max(18, o.zb + 4 * Math.sin(o.clock * 0.21 + o.ph) + 2.5 * Math.sin(o.clock * 0.07 + 2 * o.ph) - (o.turn >= 0 ? 2 * Math.sin(o.turn * Math.PI) : 0));
}
// si está volando a esta hora (de día y dentro de su horario)
export const enElAire = o => hour >= o.h0 && hour < o.h1 && lightAt(hour).level < 0.02;

export function simParapentes(dt) {
  if (!RIDGE) return;
  for (const o of parapentes) {
    o.clock += dt;
    let ds, dd;
    if (o.turn >= 0) {  // viraje hacia el mar: medio círculo, y sigue en el otro sentido
      o.turn = Math.min(1, o.turn + dt / TURN);
      const phi = o.turn * Math.PI;
      ds = o.dir * V * Math.cos(phi); dd = V * Math.sin(phi);
      if (o.turn >= 1) { o.turn = -1; o.dir = -o.dir; o.dt = rnd(15, 70); nextLeg(o); }
    } else {
      ds = o.dir * V; dd = (o.dt - o.d) * 0.12;  // la brisa lo devuelve a su distancia del borde
      if ((o.s - o.end) * o.dir >= 0) o.turn = 0;
    }
    o.s = Math.min(o.hi + 40, Math.max(o.lo - 40, o.s + ds * dt));
    o.d = Math.max(0, o.d + dd * dt);
    const ox = o.x, oy = o.y, a0 = o.ang;
    place(o);
    if (Math.hypot(o.x - ox, o.y - oy) > 1e-3) turnTo(o, Math.atan2(o.y - oy, o.x - ox), dt * 5);
    const w = ((o.ang - a0 + Math.PI * 3) % (Math.PI * 2) - Math.PI) / Math.max(dt, 1e-3);
    o.bank += (Math.max(-0.5, Math.min(0.5, w * 1.2)) - o.bank) * Math.min(1, dt * 2);
  }
}

// ---- dibujo: el ala en arco de cajones a dos colores, los suspentes y el piloto sentado en la silla ----
export function drawParapente(g, P, o) {
  const ca = Math.cos(o.ang), sa = Math.sin(o.ang), lx = -sa, ly = ca, cb = Math.cos(o.bank), sb = Math.sin(o.bank);
  const u = ISO_S * P.unit, C = 8;
  // de (lateral, adelante, arriba) en el marco del piloto, con la inclinación del viraje, a la pantalla
  const W = (lat, fw, up) => { const l = lat * cb - up * sb, h = up * cb + lat * sb; return P.p(o.x + lx * l + ca * fw, o.y + ly * l + sa * fw, h); };
  const cells = [];
  for (let j = 0; j < C; j++) {
    const t0 = -1 + 2 * j / C, t1 = -1 + 2 * (j + 1) / C, th0 = t0 * SPAN / ARC, th1 = t1 * SPAN / ARC, tm = (th0 + th1) / 2;
    const c0 = 1.4 - 0.5 * Math.abs(t0), c1 = 1.4 - 0.5 * Math.abs(t1);  // media cuerda: más angosta en las puntas
    const p = (th, c, f) => W(ARC * Math.sin(th), f * c + 0.3, H - ARC * (1 - Math.cos(th)));
    // la normal del cajón (hacia afuera del arco) en el mundo, para la luz del sol
    const nl = Math.sin(tm) * cb - Math.cos(tm) * sb, nu = Math.cos(tm) * cb + Math.sin(tm) * sb;
    const k = 0.72 + 0.16 * clamp01(nu) + 0.16 * clamp01((lx * nl * -0.35 + ly * nl * 0.55) / 0.65 + 0.3);
    cells.push({ q: [p(th0, c0, 1), p(th1, c1, 1), p(th1, c1, -1), p(th0, c0, -1)], col: o.wing[j % 2], k,
                 lead: [p(th0, c0, 0.6), p(th1, c1, 0.6)], d: P.depth(o.x + lx * ARC * Math.sin(tm) * cb, o.y + ly * ARC * Math.sin(tm) * cb) });
  }
  // los suspentes: de la silla a la cara de abajo del ala
  const [rx, ry] = W(0, 0, 1.1);
  if (u > 1.2) {
    g.strokeStyle = "rgba(50,50,56,.45)"; g.lineWidth = Math.max(0.5, 0.06 * u);
    g.beginPath();
    for (const j of [0, 2, 5, 7]) { g.moveTo(rx, ry); g.lineTo(...cells[j].lead[j < 4 ? 0 : 1]); }
    g.stroke();
  }
  // el piloto: la silla (una caja) y la cabeza
  drawBox(g, P, boxPts(o.x, o.y, ca, sa, 0.95, 0.5), 0, 0.75, o.suit, o.suit);
  const [hx, hy] = P.p(o.x + ca * 0.1, o.y + sa * 0.1, 1.05);
  g.fillStyle = rgb(o.skin); g.beginPath(); g.arc(hx, hy, Math.max(0.6, 0.17 * -P.hy), 0, Math.PI * 2); g.fill();
  // el ala, de los cajones de atrás a los de adelante
  cells.sort((a, b) => b.d - a.d);
  for (const c of cells) {
    g.fillStyle = rgb(c.col, c.k);
    g.beginPath(); g.moveTo(...c.q[0]); for (let i = 1; i < 4; i++) g.lineTo(...c.q[i]); g.closePath(); g.fill();
    if (u > 2) { g.strokeStyle = rgb(c.col, c.k * 0.82); g.lineWidth = Math.max(0.5, 0.05 * u); g.stroke(); }  // las costuras
  }
}
export function drawParapenteTiny(g, P, o) {
  const ca = Math.cos(o.ang), sa = Math.sin(o.ang), lx = -sa, ly = ca;
  const [ax, ay] = P.p(o.x - lx * SPAN, o.y - ly * SPAN, H - 1.7), [bx, by] = P.p(o.x + lx * SPAN, o.y + ly * SPAN, H - 1.7);
  const [cx, cy] = P.p(o.x, o.y, H), w = Math.max(2, Math.round(Math.abs(bx - ax))), h = Math.abs(by - ay) > 1.5 ? 2 : 1;
  g.fillStyle = rgb(o.wing[0]); g.fillRect(Math.round(cx - w / 2), Math.round(cy - 0.5), w, h);
  const [px, py] = P.p(o.x, o.y, 0.5);
  if (py - cy >= 2.5) { g.fillStyle = rgb(o.suit); g.fillRect(Math.round(px - 0.5), Math.round(py - 0.5), 1, 1); }
}

export function fichaParapente(o) {
  return {
    titulo: o.name,
    tipo: T("Malecón de Miraflores", "Miraflores Cliff"),
    filas: [
      [T("Ahora", "Now"), o.turn >= 0 ? T("Virando hacia el mar", "Turning toward the sea") : T("Planeando sobre el malecón", "Soaring along the cliff")],
      [T("Altura", "Altitude"), `${Math.round(o.z || 0)} m`],
      [T("Sobre el mar", "Offshore"), `${Math.round(o.d || 0)} m`],
      [T("Velocidad", "Speed"), `${Math.round(V * 3.6)} km/h`],
    ],
  };
}

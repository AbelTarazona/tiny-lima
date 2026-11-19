// El partido en el Estadio Nacional y el publico en las gradas. Ver docs/visor.md.
import { rgb, rnd, inPoly, SKIN } from "./util.js";
import { fx, fctx } from "./lienzos.js";
import { ISO_S } from "./estado.js";

// de la capa viva (todavia en index.html): si la zona de un movil esta a la vista
let viva;
export function conectarPartido(d) { ({ viva } = d); }

// ======== el partido en el Estadio Nacional ========
// 22 jugadores, el arbitro y la pelota sobre la cancha que dibuja render.py (scene.estadio, de la zona del
// estadio). Se juega en coordenadas de la cancha: u a lo largo (los arcos en u = ±hl) y v a lo ancho.
// Un 4-4-2 que se corre con la pelota, el mas cercano de cada equipo va a buscarla, el que la tiene avanza y
// la pasa o patea al arco; el arquero ataja o es gol, y se vuelve a sacar del medio.
// Lo que tapa a un jugador no es el bloque de 34 m del estadio sino las gradas y el techo (estTapa).
export const jugadores = [];
export let EST = null, partido = null;
const EQUIPOS = [  // camiseta, short y la del arquero
  { shirt: [206, 38, 46], pants: [240, 240, 236], gk: [250, 200, 60] },
  { shirt: [92, 164, 226], pants: [28, 36, 70], gk: [70, 170, 90] },
];
const FORMA = [[-0.93, 0], [-0.62, -0.62], [-0.66, -0.22], [-0.66, 0.22], [-0.62, 0.62],
  [-0.28, -0.64], [-0.32, -0.2], [-0.32, 0.2], [-0.28, 0.64], [0.02, -0.22], [0.0, 0.24]];  // 4-4-2, el que defiende u < 0
const enCancha = (u, v) => [EST.cx + EST.ax * u - EST.ay * v, EST.cy + EST.ay * u + EST.ax * v];
export function setupPartido(sc) {
  jugadores.length = 0; EST = null; partido = null;
  const e = sc.estadio;
  if (!e) return;
  const [cx, cy, ax, ay, hl, hw] = e.pitch;
  EST = { id: e.id, cx, cy, ax, ay, hl, hw, rings: e.rings, zs: e.zs, roof: e.roof, roofZ: e.roof_z, palco: e.palco ?? 5 };
  for (let t = 0; t < 2; t++) FORMA.forEach(([fu, fv], i) => {
    const E = EQUIPOS[t], s = t ? -1 : 1;  // el equipo 1 defiende el otro arco
    jugadores.push({ walker: true, jug: true, est: true, t, gk: i === 0, fu: fu * s, fv: fv * s, u: fu * s * hl, v: fv * s * hw,
      x: 0, y: 0, zp: 0.9, len: 0.5, phase: Math.random() * 9, wait: 0, vmax: rnd(6, 7.2),
      shirt: i === 0 ? E.gk : E.shirt, pants: E.pants, skin: SKIN[(Math.random() * SKIN.length) | 0] });
  });
  jugadores.push({ walker: true, jug: true, est: true, ref: true, u: 0, v: -8, x: 0, y: 0, zp: 0.9, len: 0.5, phase: 0, wait: 0, vmax: 5.5,
    shirt: [30, 30, 34], pants: [30, 30, 34], skin: SKIN[1] });
  setupPublico();
  const pelota = { ball: true, est: true, u: 0, v: 0, h: 0, vu: 0, vv: 0, vh: 0, x: 0, y: 0, zp: 0.11, len: 0.3 };
  jugadores.push(pelota);
  partido = { pelota, dueno: null, ultimo: 0, reloj: 0, pausa: 1.5, gol: null };
  saqueDelMedio(0);
  for (const o of jugadores) [o.x, o.y] = enCancha(o.u, o.v);
}
function saqueDelMedio(t) {  // saca el equipo t, cada uno a su lado de la cancha
  const p = partido, b = p.pelota;
  Object.assign(b, { u: 0, v: 0, h: 0, vu: 0, vv: 0, vh: 0 });
  for (const j of jugadores) if (j.jug && !j.ref) {
    j.u = j.t ? Math.max(1, j.fu * EST.hl) : Math.min(-1, j.fu * EST.hl); j.v = j.fv * EST.hw;
    j.wait = 0;
  }
  const k = jugadores.find(j => j.t === t && !j.gk && Math.abs(j.fu) < 0.1);
  k.u = t ? 0.6 : -0.6; k.v = 0;
  p.dueno = k; p.ultimo = t; p.reloj = rnd(0.6, 1.2); p.pausa = 2;
}
// a donde mira cada equipo: el arco que ataca
const ataca = t => t ? -1 : 1;
function patear(j, tu, tv, vel, alto, para = null) {
  const p = partido, b = p.pelota, du = tu - b.u, dv = tv - b.v, d = Math.hypot(du, dv) || 1;
  b.vu = du / d * vel; b.vv = dv / d * vel; b.vh = alto; b.h = Math.max(b.h, 0.1);
  // mientras viaja solo la toma a quien va (o un arquero); un tiro al arco, cualquiera apenas sale del pie
  p.dueno = null; p.ultimo = j.t; p.libre = para ? Math.min(1.5, d / vel * 0.8) : 0.25;
  p.para = para; p.pateo = j; p.vencido = false;
}
function decidir(j) {  // el que tiene la pelota: patea al arco, pasa o sigue
  const p = partido, s = ataca(j.t), gu = s * EST.hl, dGoal = Math.hypot(gu - j.u, j.v);
  if (dGoal < 32 && Math.random() < 0.75) return patear(j, gu, rnd(-3.4, 3.4), rnd(23, 29), rnd(0.2, 2.2));
  const mates = jugadores.filter(o => o.jug && !o.ref && o.t === j.t && o !== j && !o.gk);
  let best = null, bs = -Infinity;
  for (const o of mates) {
    const d = Math.hypot(o.u - j.u, o.v - j.v);
    if (d < 6 || d > 45) continue;
    let libre = 99;
    for (const r of jugadores) if (r.jug && !r.ref && r.t !== j.t) libre = Math.min(libre, Math.hypot(r.u - o.u, r.v - o.v));
    const sc = (o.u - j.u) * s * 1.6 + Math.min(libre, 10) * 1.2 - d * 0.1 + rnd(0, 8);
    if (sc > bs) { bs = sc; best = o; }
  }
  if (!best) { p.reloj = rnd(0.5, 1); return; }
  const d = Math.hypot(best.u - j.u, best.v - j.v), lead = d / 16;  // al pie, adelantandose a donde va
  const tu = best.u + s * 1.5 * lead, tv = best.v;
  patear(j, tu, tv, Math.min(24, 8 + d * 0.45), d > 28 ? rnd(5, 8) : rnd(0, 1.2), best);
}
export function simPartido(dt) {
  const p = partido;
  if (!p || !viva(p.pelota)) return;
  const b = p.pelota, { hl, hw } = EST;
  if (p.gol !== null) {  // festejan un rato y se saca del medio
    p.pausa -= dt;
    b.vu *= Math.exp(-3 * dt); b.vv *= Math.exp(-3 * dt);
    b.u += b.vu * dt; b.v += b.vv * dt;
    if (p.pausa <= 0) { const t = p.gol; p.gol = null; saqueDelMedio(1 - t); }
  } else if (p.pausa > 0) p.pausa -= dt;
  // la pelota: con dueno va delante de sus pies; suelta, rueda o vuela con gravedad y rebote
  if (p.dueno && p.gol === null) {
    const j = p.dueno, s = ataca(j.t);
    b.u = j.u + s * 0.55; b.v = j.v; b.h = 0; b.vu = b.vv = b.vh = 0;
    if (p.pausa <= 0) {
      // apurado si tiene un rival encima: la suelta antes
      // y si tiene campo libre adelante, la lleva mas tiempo
      let apuro = 0.35;
      for (const r of jugadores) if (r.jug && !r.ref && r.t !== j.t) {
        const du = (r.u - j.u) * s, d = Math.hypot(r.u - j.u, r.v - j.v);
        if (d < 3) { apuro = 3; break; }
        if (du > 0 && d < 8) apuro = 1;
      }
      p.reloj -= dt * apuro;
      if (p.reloj <= 0) decidir(j);
    }
  } else if (p.gol === null) {
    b.u += b.vu * dt; b.v += b.vv * dt;
    if (b.h > 0 || b.vh > 0) {
      b.vh -= 9.8 * dt; b.h += b.vh * dt;
      if (b.h <= 0) { b.h = 0; b.vh = Math.abs(b.vh) > 2 ? -b.vh * 0.45 : 0; b.vu *= 0.8; b.vv *= 0.8; }
    } else { const f = Math.exp(-0.9 * dt); b.vu *= f; b.vv *= f; }
    p.libre = Math.max(0, (p.libre || 0) - dt);
    // al arco: gol si entra bajo el travesano, si no sale
    if (Math.abs(b.u) > hl) {
      const lado = Math.sign(b.u);
      if (Math.abs(b.v) < 3.66 && b.h < 2.44) {
        p.gol = lado > 0 ? 0 : 1;  // el que ataca ese arco
        p.pausa = 3.5; b.u = lado * (hl + 0.8);
        for (const j of jugadores) if (j.jug && !j.ref) j.festeja = j.t === p.gol;
      } else saque(lado * hl, Math.max(-hw, Math.min(hw, b.v)), true);
    } else if (Math.abs(b.v) > hw) saque(b.u, Math.sign(b.v) * hw, false);
  }
  // los jugadores: cada uno a su puesto (el equipo se corre con la pelota); el mas cercano de cada
  // equipo va por la pelota suelta, o a marcar al que la tiene
  const cerca = [null, null], dc = [Infinity, Infinity];
  if (p.gol === null) for (const j of jugadores) if (j.jug && !j.ref && !j.gk && j !== p.dueno) {
    const d = Math.hypot(j.u - b.u, j.v - b.v);
    if (d < dc[j.t]) { dc[j.t] = d; cerca[j.t] = j; }
  }
  for (const j of jugadores) {
    if (!j.jug) continue;
    let tu, tv, vel = j.vmax * 0.7;
    const s = j.t ? -1 : 1;
    if (j.ref) { tu = b.u * 0.8; tv = b.v > 0 ? b.v - 12 : b.v + 12; vel = j.vmax * 0.7; }
    else if (p.gol !== null) {
      if (j.festeja) { tu = b.u - Math.sign(b.u) * 6 + j.fv * 4; tv = Math.sign(b.v || 1) * (hw - 6) + j.fu * 5; vel = j.vmax * 0.8; }
      else { tu = j.fu * hl * 0.6; tv = j.fv * hw; vel = 1.5; }
    } else if (j.gk) {
      tu = s * -(hl - 1.2); tv = Math.max(-3.4, Math.min(3.4, b.v * 0.4)); vel = j.vmax * 0.8;
      if (!p.dueno && Math.sign(b.u) === -s && Math.abs(b.u) > hl - 18) {  // la pelota viene a su arco
        tv = Math.max(-3.6, Math.min(3.6, b.v + b.vv * Math.max(0, (hl - Math.abs(b.u)) / Math.max(1, Math.abs(b.vu))))); vel = j.vmax;
      }
    } else if (j === p.dueno) {
      tu = j.u + s * 10; tv = j.v * 0.92; vel = j.vmax * 0.75;
    } else if (!p.dueno && j === p.para) {  // le pasaron: va a recibirla
      tu = b.u + b.vu * 0.4; tv = b.v + b.vv * 0.4; vel = j.vmax * 0.8;
    } else if (j === cerca[j.t] && (!p.dueno || p.dueno.t !== j.t)) {
      tu = b.u + b.vu * 0.3; tv = b.v + b.vv * 0.3; vel = j.vmax;
    } else {
      // el bloque sigue a la pelota: el que ataca se adelanta (los de punta quedan delante de ella), el otro se repliega
      const ataque = (p.dueno ? p.dueno.t : p.ultimo) === j.t;
      tu = b.u * 0.6 + j.fu * hl * 0.6 + s * hl * (ataque ? 0.35 : -0.05);
      tu = Math.max(-hl + 4, Math.min(hl - 4, tu)); tv = j.fv * hw * 0.9 + b.v * 0.25;
    }
    tu = Math.max(-hl - 2, Math.min(hl + 2, tu)); tv = Math.max(-hw - 2, Math.min(hw + 2, tv));
    const du = tu - j.u, dv = tv - j.v, d = Math.hypot(du, dv);
    const paso = Math.min(d, vel * dt);
    if (d > 0.05) { j.u += du / d * paso; j.v += dv / d * paso; }
    j.wait = d < 0.3 ? 1 : 0;  // parado: sin pasos
    if (!j.wait) j.phase += dt * (6 + paso / dt * 1.6);
    // toma la pelota suelta que le llega a los pies (o el arquero, en el aire, dentro del area)
    if (!j.ref && !p.dueno && p.gol === null && !(p.libre > 0 && (j === p.pateo || !j.gk && j !== p.para))) {
      const r = Math.hypot(j.u - b.u, j.v - b.v);
      // a un tiro fuerte el arquero llega, pero no siempre lo ataja: si se le pasa, ya no la vuelve a agarrar
      const fuerte = j.gk && !p.para && Math.hypot(b.vu, b.vv) > 9;
      if (r < (j.gk ? 1.6 : 0.9) && b.h < (j.gk ? 2.6 : 1.2) && !(fuerte && p.vencido) &&
          !(fuerte && Math.random() < 0.55 && (p.vencido = true))) {
        p.dueno = j; p.reloj = j.gk ? rnd(1.5, 2.5) : rnd(0.8, 2.6); p.ultimo = j.t; p.inmune = 0.8;
      }
    }
  }
  // quite: un rival pegado al que la tiene se la puede sacar
  p.inmune = Math.max(0, (p.inmune || 0) - dt);
  if (p.dueno && p.gol === null && p.pausa <= 0 && !p.inmune) {
    for (const r of jugadores) if (r.jug && !r.ref && r.t !== p.dueno.t && Math.hypot(r.u - p.dueno.u, r.v - p.dueno.v) < 1.1) {
      if (Math.random() < dt * 0.6) { p.dueno = r; p.reloj = rnd(0.3, 1); p.ultimo = r.t; p.inmune = 1.5; }
      break;
    }
  }
  for (const o of jugadores) {
    const [x, y] = enCancha(o.u, o.v);
    o.x = x; o.y = y;
    if (o.ball) o.zp = 0.11 + o.h;
  }
}
function saque(u, v, fondo) {  // la pelota salio: la saca el otro equipo desde donde salio
  const p = partido, b = p.pelota, t = 1 - p.ultimo;
  Object.assign(b, { u, v, h: 0, vu: 0, vv: 0, vh: 0 });
  let k = null, dk = Infinity;
  for (const j of jugadores) if (j.jug && !j.ref && j.t === t && (fondo ? j.gk === (Math.sign(u) === -ataca(t)) : !j.gk)) {
    const d = Math.hypot(j.u - u, j.v - v);
    if (d < dk) { dk = d; k = j; }
  }
  if (!k) return;
  k.u = u - Math.sign(u) * (fondo ? 1 : 0); k.v = v - Math.sign(v) * (fondo ? 0 : 0.5);
  p.dueno = k; p.ultimo = t; p.reloj = rnd(0.8, 1.6); p.pausa = 1;
}
// lo que tapa a algo dentro del estadio: el rayo hacia la camara sale de cada anillo de las gradas mas
// bajo que ese escalon, o pasa por el techo (entre su borde de adentro y el de afuera)
function rayExit(p, x, y, dx, dy) {
  let best = Infinity;
  for (let i = 0, n = p.length, j = n - 2; i < n; j = i, i += 2) {
    const ex = p[i] - p[j], ey = p[i + 1] - p[j + 1], den = dx * ey - dy * ex;
    if (Math.abs(den) < 1e-12) continue;
    const wx = p[j] - x, wy = p[j + 1] - y;
    const t = (wx * ey - wy * ex) / den, s = (wx * dy - wy * dx) / den;
    if (t > 0 && s >= 0 && s <= 1 && t < best) best = t;
  }
  return best;
}
export function estTapa(P, o) {
  const [dx, dy] = P.dir, zp = o.zp + (o.z || 0);
  for (let k = 0; k < EST.rings.length; k++) {
    const t = rayExit(EST.rings[k], o.x, o.y, dx, dy);
    if (t < Infinity && zp + 1.2 * t < EST.zs[k]) return true;
  }
  const t = (EST.roofZ - zp) / 1.2, X = o.x + dx * t, Y = o.y + dy * t;
  return !inPoly(EST.roof[0], X, Y) && inPoly(EST.roof[1], X, Y);
}
export function drawBall(g, P, o) {
  const r = Math.max(0.8, 0.3 * ISO_S * P.unit);
  const [sx, sy] = P.p(o.x, o.y, 0), [bx, by] = P.p(o.x, o.y, o.zp);
  g.fillStyle = "rgba(0,0,0,.3)";
  g.beginPath(); g.ellipse(sx, sy, r * 1.1, r * 0.5, 0, 0, Math.PI * 2); g.fill();
  g.fillStyle = "rgb(250,250,246)";
  g.beginPath(); g.arc(bx, by - r * 0.5, r, 0, Math.PI * 2); g.fill();
}

// ---- el publico: sentado en los escalones de las gradas ----
// Dos filas por escalon (el piso entre el anillo k y el k+1 esta a la altura zs[k]), con huecos al azar.
// Cada mitad de la cancha hincha por el equipo que defiende ese arco y salta cuando su equipo hace un gol;
// cada tanto da la vuelta una ola. Que se ve de cada uno (la contrahuella de atras, los escalones de arriba
// y el techo) se calcula una vez por rumbo de la camara; los de las gradas de adelante quedan de espaldas y tapados.
const PUB_COLS = [[206, 38, 46], [92, 164, 226], [240, 240, 236], [36, 38, 46], [200, 200, 196], [120, 70, 60], [60, 90, 70], [210, 170, 60]];
export let publico = null;
function setupPublico() {
  publico = null;
  const { rings, zs, cx, cy, ax, ay } = EST, K = rings.length - 1, gente = [];
  for (let k = 0; k < K; k++) {
    if (k === EST.palco) continue;  // el pasillo de arriba, al pie de los palcos: sin tribuna
    const a = rings[k], b = rings[k + 1], n = Math.min(a.length, b.length) / 2;
    if (a.length !== b.length) continue;
    for (const f of [0.3, 0.72]) for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const x0 = a[2 * i] + (b[2 * i] - a[2 * i]) * f, y0 = a[2 * i + 1] + (b[2 * i + 1] - a[2 * i + 1]) * f;
      const x1 = a[2 * j] + (b[2 * j] - a[2 * j]) * f, y1 = a[2 * j + 1] + (b[2 * j + 1] - a[2 * j + 1]) * f;
      const m = Math.max(1, Math.round(Math.hypot(x1 - x0, y1 - y0) / 0.95));
      for (let q = 0; q < m; q++) {
        if (Math.random() < 0.3) continue;  // asientos vacios
        const s = (q + rnd(0.3, 0.7)) / m, x = x0 + (x1 - x0) * s, y = y0 + (y1 - y0) * s;
        const u = (x - cx) * ax + (y - cy) * ay, hincha = u < 0 ? 0 : 1;
        const r = Math.random(), col = r < 0.55 ? hincha : 2 + ((Math.random() * (PUB_COLS.length - 2)) | 0);
        gente.push({ x, y, z: zs[k], k, i, col, hincha, ang: Math.atan2(y - cy, x - cx), ph: Math.random() * 6.3 });
      }
    }
  }
  gente.sort((p, q) => p.col - q.col);  // asi se cambia de color pocas veces al dibujar
  publico = { gente, vis: null, dir: "", ola: 25, olaT: -1 };
}
function publicoVis(P) {
  const [dx, dy] = P.dir, key = dx.toFixed(3) + "," + dy.toFixed(3), pb = publico;
  if (pb.dir === key) return pb.vis;
  // como estTapa, pero mirando solo los tramos de los anillos y del techo cerca del rayo de cada uno
  // (los anillos y el techo tienen un punto por rayo, en el mismo orden): asi el giro no se traba
  const vis = new Uint8Array(pb.gente.length), K = EST.rings.length - 1, [ri, ro] = EST.roof, n = ri.length / 2;
  pb.gente.forEach((o, i) => {
    const zp = o.z + 0.9;
    for (let m = o.k + 1; m <= Math.min(K, o.k + 3); m++) {
      const p = EST.rings[m];
      for (let w = -5; w <= 5; w++) {
        const a = ((o.i + w) % n + n) % n, b = (a + 1) % n;
        const ex = p[2 * b] - p[2 * a], ey = p[2 * b + 1] - p[2 * a + 1], den = dx * ey - dy * ex;
        if (Math.abs(den) < 1e-12) continue;
        const wx = p[2 * a] - o.x, wy = p[2 * a + 1] - o.y;
        const t = (wx * ey - wy * ex) / den, s = (wx * dy - wy * dx) / den;
        if (t > 0 && s >= 0 && s <= 1 && zp + 1.2 * t < EST.zs[m]) return;
      }
    }
    const t = (EST.roofZ - zp) / 1.2, X = o.x + dx * t, Y = o.y + dy * t;
    for (let w = -10; w <= 10; w++) {  // dentro de algun trapecio del techo
      const a = ((o.i + w) % n + n) % n, b = (a + 1) % n;
      const q = [ri[2 * a], ri[2 * a + 1], ri[2 * b], ri[2 * b + 1], ro[2 * b], ro[2 * b + 1], ro[2 * a], ro[2 * a + 1]];
      let c = false;
      for (let u = 0, v = 6; u < 8; v = u, u += 2)
        if ((q[u + 1] > Y) !== (q[v + 1] > Y) && X < (q[v] - q[u]) * (Y - q[u + 1]) / (q[v + 1] - q[u + 1]) + q[u]) c = !c;
      if (c) return;
    }
    vis[i] = 1;
  });
  pb.dir = key; pb.vis = vis;
  return vis;
}
export function simPublico(dt) {
  const pb = publico;
  if (!pb) return;
  if (pb.olaT >= 0) { pb.olaT += dt; if (pb.olaT > 14) { pb.olaT = -1; pb.ola = rnd(40, 90); } }
  else if ((pb.ola -= dt) <= 0) pb.olaT = 0;
}
export function drawPublico(P) {
  const pb = publico;
  if (!pb || !partido || !viva(partido.pelota)) return;
  const W = fx.width, H = fx.height, [scx, scy] = P.p(EST.cx, EST.cy, 0), R = 160 * ISO_S * P.unit;
  if (scx + R < 0 || scx - R > W || scy + R < 0 || scy - R * 1.2 > H) return;
  const vis = publicoVis(P), g = fctx, hz = -P.hy * 1.4, ppm = ISO_S * P.unit * 1.4;
  const tiny = ppm < 2.2, half = Math.max(0.5, 0.22 * ppm), bh = Math.max(1, 0.55 * hz), hr = Math.max(0.5, 0.13 * hz);
  const now = performance.now() / 1000, gol = partido.gol, wa = pb.olaT >= 0 ? -Math.PI + pb.olaT / 14 * 2 * Math.PI * 1.15 : null;
  const heads = [], { G, ex: ox, ey: oy, hx, hy } = P;  // P.p a mano: son miles por cuadro
  let col = -1;
  for (let i = 0; i < pb.gente.length; i++) {
    if (!vis[i]) continue;
    const o = pb.gente[i];
    let up = 0;
    if (gol !== null && o.hincha === gol) up = Math.abs(Math.sin(now * 7 + o.ph)) * 0.45;  // saltan con el gol
    else if (wa !== null) {  // la ola: se paran al pasar
      const d = Math.abs(((o.ang - wa) % 6.2832 + 9.4248) % 6.2832 - 3.1416);
      if (d < 0.35) up = (1 - d / 0.35) * 0.5;
    }
    const z = o.z + up, sx = G[0] * o.x + G[2] * o.y + ox + hx * z, sy = G[1] * o.x + G[3] * o.y + oy + hy * z;
    if (sx < -4 || sx > W + 4 || sy < -4 || sy > H + 8) continue;
    if (o.col !== col) { col = o.col; g.fillStyle = rgb(PUB_COLS[col]); }
    if (tiny) { g.fillRect(Math.round(sx - 0.5), Math.round(sy - 1), 1, 1); continue; }
    g.fillRect(sx - half, sy - bh, half * 2, bh);
    heads.push(sx, sy);
  }
  if (!heads.length) return;
  g.fillStyle = rgb(SKIN[1]);  // las cabezas, todas de una
  g.beginPath();
  for (let i = 0; i < heads.length; i += 2) g.rect(heads[i] - hr, heads[i + 1] - bh - hr * 2, hr * 2, hr * 2);
  g.fill();
}

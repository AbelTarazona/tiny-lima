// Navidad (todo diciembre, ver visor/fechas.js): el arbol del Parque Kennedy, luces en los arboles de los parques
// y Papa Noel que cruza el cielo con sus renos. Lo llama visor/fiestas.js. Ver docs/visor.md#fechas-del-calendario.
// Todo vive en metros del mundo y se proyecta con P, como los moviles: se ve igual en las 8 vistas y en los
// cuadros del giro.
import { rgb, rnd, hash01, inPoly, clamp01 } from "./util.js";
import { ISO_S, TINY_PPM, animOn } from "./estado.js";
import { fx } from "./lienzos.js";
import { maxTop } from "./terreno.js";
import { gridQuery, drawOccluded } from "./siluetas.js";
import { adornos, boxPts, drawBox, hiddenTiny, moverBox, occluders } from "./moviles.js";

const LIGHT = [-0.35 / Math.hypot(0.35, 0.55), 0.55 / Math.hypot(0.35, 0.55)];  // hacia el sol, como en moviles.js
const SUNV = [0.35, -0.55];  // metros de sombra por metro de altura
const TAU = Math.PI * 2;
const sombra = "rgba(0,0,0,.28)";

// un brillo redondo de un color (para "lighter" en #beam)
function brillo(c, n = 16) {
  const k = document.createElement("canvas");
  k.width = k.height = n;
  const g = k.getContext("2d"), gr = g.createRadialGradient(n / 2, n / 2, 0, n / 2, n / 2, n / 2);
  gr.addColorStop(0, `rgba(${c},1)`); gr.addColorStop(0.3, `rgba(${c},.55)`); gr.addColorStop(1, `rgba(${c},0)`);
  g.fillStyle = gr; g.fillRect(0, 0, n, n);
  return k;
}
// las luces: calida, roja, verde, azul y dorada
const FOCOS = [[255, 236, 180], [255, 74, 62], [96, 255, 124], [110, 166, 255], [255, 204, 74]];
const HALOS = FOCOS.map(c => brillo(c.join(",")));
const HALO_ESTRELLA = brillo("255,236,150", 32), HALO_NARIZ = brillo("255,60,50");
// envolvente convexa de puntos de pantalla
function envolvente(pts) {
  pts = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]), lo = [], hi = [];
  for (const q of pts) { while (lo.length > 1 && cr(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop(); lo.push(q); }
  for (let i = pts.length - 1; i >= 0; i--) { const q = pts[i]; while (hi.length > 1 && cr(hi[hi.length - 2], hi[hi.length - 1], q) <= 0) hi.pop(); hi.push(q); }
  return lo.slice(0, -1).concat(hi.slice(0, -1));
}
const poly = (g, pts) => { g.beginPath(); pts.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.closePath(); };

// ======== el arbol del Parque Kennedy ========
// Un abeto de cuento de 14 m: cuatro pisos de conos (cada uno, caras de un cono de 16 lados con la luz del sol,
// en tres tonos), guirnalda dorada en el borde de cada piso, bolas de colores, la estrella y regalos al pie.
// Va en el claro del parque mas lejos de sus arboles; se ordena y se tapa como un movil (moviles.js, adornos).
const PISOS = [[1.2, 5.6, 4.4], [4.2, 5.0, 3.5], [6.9, 4.6, 2.6], [9.4, 4.6, 1.7]];  // [z de la base, alto, radio]
const ALTO = 14, RADIO = 4.4, VERDE = [44, 112, 64], TRONCO = [104, 72, 46], DORADO = [236, 190, 72];
const BOLAS = [[214, 40, 48], [236, 190, 60], [58, 108, 220], [238, 238, 232], [196, 58, 164]];
// los regalos al pie: [angulo, lado, alto, color, cinta]
const REGALOS = [[0.5, 1.3, 0.9, [200, 40, 46], [240, 210, 90]], [2.4, 1.1, 1.1, [60, 100, 200], [240, 240, 236]],
  [3.9, 1.5, 0.8, [230, 186, 70], [190, 40, 46]], [5.4, 1.0, 1.0, [52, 140, 84], [236, 196, 80]]];
let arbol = null;
export let navidadOn = () => false;  // fiestas.js la cambia: si hoy toca Navidad
export function setNavidadOn(f) { navidadOn = f; }

function ubicarArbol(sc) {
  const pk = (sc.parks || []).find(p => /Kennedy/.test(p.name || ""));
  if (!pk) return null;
  const p = pk.p, n = p.length / 2;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, mx = 0, my = 0;
  for (let i = 0; i < n; i++) {
    const x = p[2 * i], y = p[2 * i + 1];
    x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); mx += x / n; my += y / n;
  }
  // el punto con mas aire alrededor (arboles, edificios y el borde del parque), y entre parecidos el del centro
  let best = null, bs = -Infinity;
  for (let x = x0; x <= x1; x += 2) for (let y = y0; y <= y1; y += 2) {
    if (!inPoly(p, x, y)) continue;
    let aire = Infinity;
    for (let i = 0; i < n; i++) aire = Math.min(aire, Math.hypot(x - p[2 * i], y - p[2 * i + 1]) / 2);
    gridQuery(x - 20, y - 20, x + 20, y + 20, b => {
      if (b.kind === "t") aire = Math.min(aire, Math.hypot(b.x - x, b.y - y) - b.r);
      else for (const pr of b.prisms) if (inPoly(pr.p, x, y)) aire = -1;
    });
    const s = Math.min(aire, 14) - 0.03 * Math.hypot(x - mx, y - my);
    if (s > bs) { bs = s; best = [x, y]; }
  }
  if (!best) return null;
  return { x: best[0], y: best[1], z: 0, zp: 1, arbol: true,
    adorno: { on: () => navidadOn(), r: RADIO + 6, top: ALTO + 1.5, draw: drawArbol, tiny: drawArbolChico } };
}

// las caras de un cono que miran a la camara, sobre una silueta del tono medio (asi no quedan rayas entre ellas)
function cono(g, P, x, y, z0, h, r, col) {
  const N = 16, ap = P.p(x, y, z0 + h), base = [];
  for (let i = 0; i < N; i++) base.push(P.p(x + r * Math.cos(i / N * TAU), y + r * Math.sin(i / N * TAU), z0));
  g.fillStyle = rgb(col, 0.84);
  poly(g, envolvente([...base, ap])); g.fill();
  for (const [lo, hi, k] of [[0.9, 9, 1], [-9, 0.62, 0.7]]) {
    g.beginPath();
    for (let i = 0; i < N; i++) {
      const am = (i + 0.5) / N * TAU, nx = Math.cos(am), ny = Math.sin(am);
      if (!P.facing(nx, ny)) continue;
      const s = 0.62 + 0.38 * clamp01((nx * LIGHT[0] + ny * LIGHT[1] + 0.2) / 1.2);
      if (s < lo || s >= hi) continue;
      g.moveTo(...ap); g.lineTo(...base[i]); g.lineTo(...base[(i + 1) % N]); g.closePath();
    }
    g.fillStyle = rgb(col, k); g.fill();
  }
  return base;
}
// la guirnalda: el borde de adelante del piso
function guirnalda(g, P, x, y, z, r, u, col) {
  const N = 16;
  g.beginPath();
  for (let i = 0; i < N; i++) {
    const am = (i + 0.5) / N * TAU;
    if (!P.facing(Math.cos(am), Math.sin(am))) continue;
    g.moveTo(...P.p(x + r * Math.cos(i / N * TAU), y + r * Math.sin(i / N * TAU), z));
    g.lineTo(...P.p(x + r * Math.cos((i + 1) / N * TAU), y + r * Math.sin((i + 1) / N * TAU), z));
  }
  g.strokeStyle = rgb(col); g.lineWidth = Math.max(1, 0.28 * u); g.stroke();
}
// los puntos del arbol que se ven (bolas y foquitos), en el mundo: [x, y, z, color]
function bolasDe(P, o, por) {
  const out = [];
  PISOS.forEach(([z0, h, r], j) => {
    for (let i = 0; i < por; i++) {
      const a = hash01(j, i, 1.3) * TAU, f = 0.12 + 0.5 * hash01(i, j, 2.9), ca = Math.cos(a), sa = Math.sin(a);
      if (!P.facing(ca, sa)) continue;
      out.push([o.x + ca * r * (1 - f) * 1.04, o.y + sa * r * (1 - f) * 1.04, z0 + f * h, (i + j) % BOLAS.length, j]);
    }
  });
  return out;
}
function estrella(g, P, o, u) {
  const [sx, sy] = P.p(o.x, o.y, ALTO + 0.5), R = Math.max(1.5, 0.95 * u), pts = [];
  for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? R * 0.45 : R; pts.push([sx + rr * Math.cos(a), sy + rr * Math.sin(a)]); }
  poly(g, pts); g.fill();
}
const tintarDia = c => c;
let tintar = tintarDia;  // de noche, en #beam: los colores ya multiplicados por el tinte
function drawArbol(g, P, o) {
  const u = ISO_S * P.unit, col = tintar, x = o.x, y = o.y;
  // la sombra: la planta del piso de abajo y la punta corrida por el sol
  const sh = [];
  for (let i = 0; i < 12; i++) sh.push(P.p(x + RADIO * Math.cos(i / 12 * TAU), y + RADIO * Math.sin(i / 12 * TAU), 0));
  sh.push(P.p(x + SUNV[0] * ALTO, y + SUNV[1] * ALTO, 0));
  if (col === tintarDia) { g.fillStyle = sombra; poly(g, envolvente(sh)); g.fill(); }
  const d0 = P.depth(x, y), regalo = ([a, l, h, c, cinta]) => {
    const rx = x + Math.cos(a) * (RADIO + 0.4), ry = y + Math.sin(a) * (RADIO + 0.4);
    drawBox(g, P, boxPts(rx, ry, Math.cos(a), Math.sin(a), l, l), 0, h, col(c), col(c), [[0, h, col(cinta), l / 2 - 0.14]]);
  };
  const detras = REGALOS.filter(([a]) => P.depth(x + Math.cos(a), y + Math.sin(a)) >= d0);
  for (const r of detras) regalo(r);
  drawBox(g, P, boxPts(x, y, 1, 0, 1, 1), 0, 1.6, col(TRONCO), col(TRONCO));
  const bolas = bolasDe(P, o, 7), dot = Math.max(1, Math.round(0.55 * u));
  PISOS.forEach(([z0, h, r], j) => {
    cono(g, P, x, y, z0, h, r, col(VERDE));
    guirnalda(g, P, x, y, z0 + 0.35, r * 0.93, u, col(DORADO));
    for (const [bx, by, bz, k, jj] of bolas) if (jj === j) {
      const [sx, sy] = P.p(bx, by, bz);
      g.fillStyle = rgb(col(BOLAS[k])); g.fillRect(Math.round(sx - dot / 2), Math.round(sy - dot / 2), dot, dot);
    }
  });
  g.fillStyle = rgb(col([250, 214, 80]));
  estrella(g, P, o, u);
  for (const r of REGALOS) if (!detras.includes(r)) regalo(r);
}
function drawArbolChico(g, P, o) {
  const u = ISO_S * P.unit, [bx, by] = P.p(o.x, o.y, 1), [tx, ty] = P.p(o.x, o.y, ALTO);
  const w = Math.max(1, Math.round(RADIO * 1.6 * u)), h = Math.max(2, Math.round(by - ty));
  g.fillStyle = rgb(tintar(VERDE));
  if (w < 3) g.fillRect(Math.round(bx - w / 2), Math.round(by - h), w, h);
  else { g.beginPath(); g.moveTo(bx - w / 2, by); g.lineTo(bx + w / 2, by); g.lineTo(tx, ty); g.closePath(); g.fill(); }
  g.fillStyle = rgb(tintar([250, 214, 80])); g.fillRect(Math.round(tx - 0.5), Math.round(ty - 1), 1, 1);
}

// de noche, encima del tinte: la estrella, las bolas y una espiral de foquitos, con la oclusion del arbol
function lucesArbol(P, g, now) {
  const o = arbol, u = ISO_S * P.unit, d = P.depth(o.x, o.y), tiny = u < TINY_PPM;
  const bb = moverBox(P, o);
  if (bb[2] < 0 || bb[0] > fx.width || bb[3] < 0 || bb[1] > fx.height) return 0;
  if (tiny) {
    if (hiddenTiny(P, o, d)) return 0;
    const [sx, sy] = P.p(o.x, o.y, ALTO);
    g.drawImage(HALO_ESTRELLA, sx - 6, sy - 6, 12, 12);
    return 1;
  }
  let n = 0;
  const pinta = gg => {
    const dot = Math.max(1, Math.round(0.5 * u)), s = Math.max(4, 2.2 * u);
    for (const [bx, by, bz, k] of bolasDe(P, o, 7)) {
      const [sx, sy] = P.p(bx, by, bz);
      gg.drawImage(HALOS[(k + 1) % HALOS.length], sx - s / 2, sy - s / 2, s, s);
      n++;
    }
    // la espiral: 46 foquitos calidos que suben dando tres vueltas y media
    gg.fillStyle = "#fff2c8";
    for (let i = 0; i < 46; i++) {
      const f = i / 46, a = f * 7 * Math.PI, ca = Math.cos(a), sa = Math.sin(a);
      if (!P.facing(ca, sa)) continue;
      const z = 1.4 + f * (ALTO - 1.8), r = RADIO * (1 - (z - 1.2) / (ALTO - 1.2)) * 1.05 + 0.2;
      if (animOn && Math.sin(now / 260 + i * 1.7) < -0.75) continue;  // parpadean de a pocos
      const [sx, sy] = P.p(o.x + ca * r, o.y + sa * r, z);
      gg.fillRect(Math.round(sx - dot / 2), Math.round(sy - dot / 2), dot, dot);
      n++;
    }
    const [sx, sy] = P.p(o.x, o.y, ALTO + 0.5), S = Math.max(14, 9 * u);
    gg.drawImage(HALO_ESTRELLA, sx - S / 2, sy - S / 2, S, S);
    gg.fillStyle = "#fff6c0"; estrella(gg, P, o, u);
  };
  const occ = occluders(P, o, bb, d);
  if (occ.length) drawOccluded(P, bb, occ, pinta, g); else pinta(g);
  return n;
}

// ======== luces en los arboles de los parques ========
// Mas o menos la mitad de los arboles de cada parque (de Miraflores y de las zonas), siempre los mismos, con
// foquitos de colores en la copa; de noche y encima del tinte. La oclusion es un punto por arbol (el centro de
// la copa, con hiddenTiny) y se guarda por rumbo: al arrastrar o hacer zoom no se recalcula, y en medio de un
// giro se ponen al dia hasta 250 arboles por cuadro.
let conLuces = [];
function elegirLuces(sc) {
  const vistos = new Set();
  for (const pk of sc.parks || []) {
    const p = pk.p;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let i = 0; i < p.length; i += 2) { x0 = Math.min(x0, p[i]); x1 = Math.max(x1, p[i]); y0 = Math.min(y0, p[i + 1]); y1 = Math.max(y1, p[i + 1]); }
    gridQuery(x0, y0, x1, y1, b => {
      if (b.kind !== "t" || vistos.has(b) || !inPoly(p, b.x, b.y) || hash01(b.x, b.y, 3.7) >= 0.5) return;
      vistos.add(b);
      conLuces.push({ t: b, h: null, k: "" });
    });
  }
}
const sonda = { x: 0, y: 0, z: 0, zp: 0 };
function lucesParques(P, g, now) {
  const u = ISO_S * P.unit, tiny = u < TINY_PPM, W = fx.width, H = fx.height, key = P.dir[0].toFixed(4) + "," + P.dir[1].toFixed(4);
  const dot = Math.max(1, Math.round(0.42 * u)), halo = !tiny && u > 1.6, hs = Math.max(4, 2.4 * u);
  const caminos = FOCOS.map(() => []);
  let presupuesto = 250, n = 0;
  for (const L of conLuces) {
    const t = L.t, [cx, cy] = P.p(t.x, t.y, t.z + t.h), rx = t.r * u;
    if (cx < -rx || cx > W + rx || cy < -rx || cy > H + rx) continue;
    if (L.k !== key) {
      if (presupuesto-- <= 0) continue;
      sonda.x = t.x; sonda.y = t.y; sonda.z = t.z; sonda.zp = t.h;
      L.k = key; L.h = hiddenTiny(P, sonda, P.depth(t.x, t.y));
    }
    if (L.h) continue;
    const m = tiny ? 1 : Math.max(2, Math.min(9, Math.round(rx / 2.2)));
    for (let j = 0; j < m; j++) {
      let a = hash01(t.x, t.y, j * 1.7) * 2 - 1, b = hash01(t.y, t.x, j * 2.3) * 2 - 1;
      const q = Math.hypot(a, b);
      if (q > 0.95) { a *= 0.95 / q; b *= 0.95 / q; }
      const k = Math.floor(hash01(t.x, j, t.y) * FOCOS.length);
      if (animOn && Math.sin(now / 520 + hash01(j, t.x, 5.1) * 40) < -0.7) continue;  // parpadean de a pocos
      caminos[k].push(cx + a * rx * 0.82, cy + b * rx * 0.7);
    }
  }
  caminos.forEach((c, k) => {
    if (!c.length) return;
    if (halo) for (let i = 0; i < c.length; i += 2) g.drawImage(HALOS[k], c[i] - hs / 2, c[i + 1] - hs / 2, hs, hs);
    g.fillStyle = rgb(FOCOS[k]);
    g.beginPath();
    for (let i = 0; i < c.length; i += 2) g.rect(Math.round(c[i] - dot / 2), Math.round(c[i + 1] - dot / 2), dot, dot);
    g.fill();
    n += c.length / 2;
  });
  return n;
}

// ======== Papa Noel ========
// El trineo y nueve renos (cuatro parejas y Rudolph adelante, con la nariz que brilla de noche), a escala de
// cuento (x2.2: en metros de verdad no se verian de lejos). Vuela sobre el edificio mas alto (maxTop), asi
// nada lo tapa. Recorre todo el mapa: una vuelta cerrada por las zonas dibujadas (sc.bboxes), en el orden
// mas corto. Cada zona la cruza entera en una recta, a paso de paseo (CRUCERO); de una zona a la siguiente
// vuela rapido sobre la maqueta, en una curva que sale y llega con el rumbo de los cruces, asi el trineo
// nunca gira de golpe. La primera pasada pasa por el centro de la pantalla, para que se vea al empezar;
// despues la camara no lo mueve. Con la animacion apagada se queda quieto donde esta (si recien aparece, al
// medio de la pantalla). De noche se dibuja en #beam, con los colores multiplicados por el tinte, para que
// las ventanas prendidas de #glow no se le pinten encima.
const ESC = 2.2, CRUCERO = 45, MARGEN = 150;
let santa = null, espera = 1.5, santaVisto = false, saludoHecho = false;
let zonas = [], orden = [];  // los recuadros de las zonas (en metros) y la vuelta: sus indices, en orden
const ROJO = [198, 32, 38], ROJO_O = [150, 22, 28], CAFE = [136, 92, 58], CAFE_O = [112, 74, 46], PIEL = [232, 190, 160];
const altura = () => Math.max(110, maxTop + 25);  // maxTop crece a medida que llegan las zonas
const centro = b => [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2];
const adentro = (b, x, y) => x >= b[0] && x <= b[2] && y >= b[1] && y <= b[3];

// la vuelta mas corta por los centros de las zonas, empezando en la primera (Miraflores). Con pocas zonas se
// prueban todas; con muchas, la mas cercana cada vez
function vuelta(bbs) {
  const c = bbs.map(centro), n = c.length, d = (i, j) => Math.hypot(c[i][0] - c[j][0], c[i][1] - c[j][1]);
  const resto = [...Array(n).keys()].slice(1);
  if (n <= 3) return [0, ...resto];
  if (n <= 8) {
    let mejor = null, ml = Infinity;
    const perm = k => {
      if (k === resto.length) {
        let l = d(0, resto[0]) + d(resto[resto.length - 1], 0);
        for (let i = 1; i < resto.length; i++) l += d(resto[i - 1], resto[i]);
        if (l < ml) { ml = l; mejor = [0, ...resto]; }
        return;
      }
      for (let i = k; i < resto.length; i++) { [resto[k], resto[i]] = [resto[i], resto[k]]; perm(k + 1); [resto[k], resto[i]] = [resto[i], resto[k]]; }
    };
    perm(0);
    return mejor;
  }
  const r = [0], libres = new Set(resto);
  while (libres.size) {
    let best = -1, bd = Infinity;
    for (const j of libres) if (d(r[r.length - 1], j) < bd) { bd = d(r[r.length - 1], j); best = j; }
    r.push(best); libres.delete(best);
  }
  return r;
}
// un tramo del vuelo: una polilinea con su largo acumulado
function tramo(pts) {
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  return { pts, cum, L: cum[cum.length - 1] };
}
// donde se esta a s metros del comienzo del tramo, y hacia donde se mira
function enTramo(t, s) {
  const { pts, cum } = t;
  let i = 1;
  while (i < cum.length - 1 && cum[i] < s) i++;
  const [ax, ay] = pts[i - 1], [bx, by] = pts[i], f = cum[i] > cum[i - 1] ? clamp01((s - cum[i - 1]) / (cum[i] - cum[i - 1])) : 0;
  return [ax + (bx - ax) * f, ay + (by - ay) * f, Math.atan2(by - ay, bx - ax)];
}
// el cruce de una zona: la recta por p con rumbo ang, de borde a borde del recuadro (con un margen afuera). Si
// p queda fuera de la zona, el recuadro se agranda hasta r metros alrededor de p. s0: a cuanto del comienzo esta p
function cruce(b, p, ang, r = 0) {
  const lo = [Math.min(b[0] - MARGEN, p[0] - r), Math.min(b[1] - MARGEN, p[1] - r)];
  const hi = [Math.max(b[2] + MARGEN, p[0] + r), Math.max(b[3] + MARGEN, p[1] + r)];
  const dir = [Math.cos(ang), Math.sin(ang)];
  let t0 = -Infinity, t1 = Infinity;
  for (const j of [0, 1]) {
    if (Math.abs(dir[j]) < 1e-9) continue;
    let a = (lo[j] - p[j]) / dir[j], c = (hi[j] - p[j]) / dir[j];
    if (a > c) [a, c] = [c, a];
    t0 = Math.max(t0, a); t1 = Math.min(t1, c);
  }
  const t = tramo([[p[0] + dir[0] * t0, p[1] + dir[1] * t0], [p[0] + dir[0] * t1, p[1] + dir[1] * t1]]);
  return { ...t, ang, zona: zonas.indexOf(b), s0: -t0 };
}
// el cruce de la zona i llegando desde q: hacia su centro (mas o menos), corrido un poco a un lado
function cruceDesde(i, q) {
  const b = zonas[i], [cx, cy] = centro(b);
  const ang = Math.atan2(cy - q[1], cx - q[0]) + rnd(-0.8, 0.8), off = rnd(-0.3, 0.3) * Math.min(b[2] - b[0], b[3] - b[1]);
  return cruce(b, [cx - Math.sin(ang) * off, cy + Math.cos(ang) * off], ang);
}
// el viaje de una zona a otra: una curva (Bezier cubica) que sale de A con rumbo dA y llega a B con rumbo dB.
// Dura de 10 a 40 s segun el largo: arranca y llega a paso de crucero y en el medio va mucho mas rapido
function viaje(A, dA, B, dB) {
  const D = Math.hypot(B[0] - A[0], B[1] - A[1]), k = Math.max(D / 3, 400);
  const P1 = [A[0] + Math.cos(dA) * k, A[1] + Math.sin(dA) * k], P2 = [B[0] - Math.cos(dB) * k, B[1] - Math.sin(dB) * k], pts = [];
  for (let i = 0; i <= 64; i++) {
    const t = i / 64, u = 1 - t, w = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t];
    pts.push([0, 1].map(j => w[0] * A[j] + w[1] * P1[j] + w[2] * P2[j] + w[3] * B[j]));
  }
  const t = tramo(pts);
  return { ...t, T: Math.min(Math.max(10, Math.min(40, 8 + t.L / 1500)), t.L / CRUCERO), zona: -1 };
}
// cuanto se avanzo en el viaje a los tau segundos: a paso de crucero en las puntas, rapido en el medio
function sViaje(t, tau) {
  const f = Math.min(1, tau / t.T), a = CRUCERO * t.T;
  return a * f + (t.L - a) * f * f * (3 - 2 * f);
}
// la primera pasada: el cruce de la zona que se mira, por el punto que cae al centro de la pantalla
function empezar(P) {
  const W = fx.width, H = fx.height, u = ISO_S * P.unit, z = altura();
  // el punto del suelo que, a la altura del vuelo, cae al centro de la pantalla
  const [a, b, c, d] = P.G, det = a * d - b * c, X = W / 2 - P.ex - P.hx * z, Y = H / 2 - P.ey - P.hy * z;
  const cx = (d * X - c * Y) / det, cy = (-b * X + a * Y) / det, r = (W + 2 * H) / u / 2 + 40;
  let i = zonas.findIndex(bb => adentro(bb, cx, cy));
  if (i < 0) {
    let bd = Infinity;
    zonas.forEach((bb, j) => { const [x, y] = centro(bb), dd = Math.hypot(x - cx, y - cy); if (dd < bd) { bd = dd; i = j; } });
  }
  const tr = cruce(zonas[i] || [cx, cy, cx, cy], [cx, cy], rnd(0, TAU), r);
  // con la animacion, entra por el borde de la pantalla; sin ella, quieto al medio
  santa = { tr, s: animOn ? Math.max(0, tr.s0 - r) : tr.s0, tau: 0, k: Math.max(0, orden.indexOf(i)), t: 0, saludo: !saludoHecho, visto: false };
  ubicar();
}
function ubicar() {
  const o = santa;
  [o.x, o.y, o.ang] = enTramo(o.tr, o.s);
  o.z = altura();
}
// termino un tramo: despues de un cruce, el viaje a la zona que sigue en la vuelta; despues del viaje, su cruce
function siguiente() {
  const o = santa;
  if (o.saludo) { o.saludo = false; saludoHecho = true; }
  if (o.tr.T) { o.tr = o.prox; o.s = 0; o.prox = null; return; }
  if (!orden.length) { santa = null; espera = rnd(5, 12); return; }
  o.k = (o.k + 1) % orden.length;
  const fin = o.tr.pts[o.tr.pts.length - 1], prox = cruceDesde(orden[o.k], fin);
  o.prox = prox; o.tr = viaje(fin, o.tr.ang, prox.pts[0], prox.ang); o.tau = 0; o.s = 0;
}
function moverSanta(P, dt) {
  if (!santa) {
    if (animOn) { espera -= dt; if (espera > 0) return; }
    empezar(P);
    return;
  }
  const o = santa;
  o.t += dt;
  if (o.tr.T) { o.tau += dt; o.s = sViaje(o.tr, o.tau); } else o.s += CRUCERO * dt;
  if (o.tr.T ? o.tau >= o.tr.T : o.s >= o.tr.L) siguiente();
  if (santa) ubicar();
}
// solo en la primera pasada por la pantalla se dirige hacia la camara (gira un poco hacia ti, sube y crece) y luego se aleja
function santaVista(P) {
  const o = santa, zBase = o.z + 1.5 * Math.sin(o.t * 1.7);
  if (!o.saludo) return { esc: ESC, z: zBase, ang: o.ang };
  const [sx, sy] = P.p(o.x, o.y, o.z);
  const d = Math.hypot((sx - fx.width / 2) / (fx.width * 0.65 || 1), (sy - fx.height / 2) / (fx.height * 0.65 || 1));
  const c = Math.max(0, 1 - d), k = c * c * (3 - 2 * c);
  let diff = Math.atan2(P.dir[1], P.dir[0]) - o.ang;
  while (diff > Math.PI) diff -= TAU;
  while (diff < -Math.PI) diff += TAU;
  return { esc: ESC * (1 + 3.8 * k), z: zBase + 45 * k, ang: o.ang + diff * 0.4 * k };
}
function drawSanta(g, P, col, noche) {
  const o = santa, u = ISO_S * P.unit;
  const { esc, z, ang } = santaVista(P), ca = Math.cos(ang), sa = Math.sin(ang);
  const at = (f, l) => [o.x + (ca * f - sa * l) * esc, o.y + (sa * f + ca * l) * esc];
  const Z = h => z + h * esc;
  const [sx, sy] = P.p(o.x, o.y, z), m = 40 * esc * u;
  if (sx < -m || sx > fx.width + m || sy < -m || sy > fx.height + m) {
    if (o.saludo && o.visto) { o.saludo = false; saludoHecho = true; }
    santaVisto = false; return;
  }
  santaVisto = true; o.visto = true;
  // renos: dos por pareja; Rudolph solo, adelante
  const renos = [];
  for (const f of [3.4, 5.2, 7.0, 8.8]) for (const l of [-0.5, 0.5]) renos.push([f, l, false]);
  renos.push([10.6, 0, true]);
  if (u * (esc / ESC) < TINY_PPM) {
    const px = (f, l, h, c, w = 1) => { const [x, y] = P.p(...at(f, l), Z(h)); g.fillStyle = rgb(col(c)); g.fillRect(Math.round(x - w / 2), Math.round(y - 0.5), w, 1); };
    for (const [f, l] of renos) px(f, l, 1.2, CAFE);
    px(0, 0, 0.9, ROJO, 2);
    return;
  }
  const paso = Math.floor(o.t * 6) % 2 ? 0.14 : -0.14;  // las patas, en dos cuadros
  const items = [];
  const caja = (f, l, L, W, z0, z1, top, side, bands) => {
    const [x, y] = at(f, l);
    items.push({ d: P.depth(x, y), f: gg => drawBox(gg, P, boxPts(x, y, ca, sa, L * esc, W * esc), Z(z0), Z(z1), col(top), col(side), bands) });
  };
  // el trineo: patines dorados, la caja roja con su franja, el respaldo, el saco y Papa Noel
  for (const l of [-0.62, 0.62]) {
    caja(0, l, 3.3, 0.12, 0, 0.12, DORADO, DORADO);
    caja(1.7, l, 0.16, 0.12, 0.05, 0.62, DORADO, DORADO);
  }
  caja(0, 0, 2.7, 1.45, 0.25, 1.05, ROJO_O, ROJO, [[Z(0.82), Z(0.96), col(DORADO), 0.05]]);
  caja(-1.05, 0, 0.55, 1.45, 1.05, 1.75, ROJO_O, ROJO);
  caja(-1.05, 0, 0.75, 1.0, 1.75, 2.45, [150, 112, 70], [128, 92, 56]);
  caja(-0.15, 0, 0.75, 0.8, 1.05, 2.0, ROJO_O, ROJO, [[Z(1.36), Z(1.5), col([34, 28, 26]), 0]]);
  {
    const [x, y] = at(0.02, 0);
    items.push({ d: P.depth(x, y) - 0.01, f: gg => {  // la cabeza: barba, cara y gorro con pompon
      const r = Math.max(0.8, 0.3 * esc * u), [hx, hy] = P.p(x, y, Z(2.32)), [bx, by] = P.p(...at(0.12, 0), Z(2.18));
      gg.fillStyle = rgb(col([244, 244, 240])); gg.beginPath(); gg.arc(bx, by, r * 1.05, 0, TAU); gg.fill();
      gg.fillStyle = rgb(col(PIEL)); gg.beginPath(); gg.arc(hx, hy, r * 0.8, 0, TAU); gg.fill();
      const [tx, ty] = P.p(...at(-0.25, 0), Z(2.95));
      gg.fillStyle = rgb(col(ROJO)); gg.beginPath(); gg.moveTo(hx - r, hy - r * 0.35); gg.lineTo(hx + r, hy - r * 0.35); gg.lineTo(tx, ty); gg.closePath(); gg.fill();
      gg.fillStyle = rgb(col([250, 250, 246])); gg.fillRect(Math.round(tx - r * 0.35), Math.round(ty - r * 0.35), Math.max(1, Math.round(r * 0.7)), Math.max(1, Math.round(r * 0.7)));
    } });
  }
  // las riendas: del trineo a Rudolph, a cada lado
  {
    const [x, y] = at(5, 0);
    items.push({ d: P.depth(x, y) + 40, f: gg => {
      gg.strokeStyle = rgb(col([214, 172, 70])); gg.lineWidth = Math.max(0.6, 0.06 * esc * u);
      gg.beginPath();
      for (const l of [-0.5, 0.5]) { gg.moveTo(...P.p(...at(1.4, l * 1.2), Z(0.9))); gg.lineTo(...P.p(...at(10.6, 0), Z(1.25))); }
      gg.stroke();
    } });
  }
  for (const [f, l, rudolph] of renos) {
    caja(f, l, 1.25, 0.46, 0.85, 1.42, CAFE_O, CAFE);
    for (const [pf, pl, s] of [[0.45, -0.14, 1], [0.45, 0.14, -1], [-0.45, -0.14, -1], [-0.45, 0.14, 1]])
      caja(f + pf + paso * s, l + pl, 0.12, 0.12, 0.3, 0.88, CAFE_O, CAFE_O);
    caja(f + 0.72, l, 0.42, 0.34, 1.32, 1.78, CAFE_O, CAFE);
    const [x, y] = at(f + 0.72, l);
    items.push({ d: P.depth(x, y) - 0.02, f: gg => {  // cuernos y, en Rudolph, la nariz roja
      gg.strokeStyle = rgb(col([226, 204, 170])); gg.lineWidth = Math.max(0.6, 0.07 * esc * u);
      gg.beginPath();
      for (const s of [-1, 1]) {
        const [ax, ay] = P.p(...at(f + 0.7, l + 0.1 * s), Z(1.78)), [bx, by] = P.p(...at(f + 0.45, l + 0.34 * s), Z(2.35));
        gg.moveTo(ax, ay); gg.lineTo(bx, by);
      }
      gg.stroke();
      if (rudolph) {
        const [nx, ny] = P.p(...at(f + 0.98, l), Z(1.55)), w = Math.max(1, Math.round(0.2 * esc * u));
        gg.fillStyle = noche ? "#ff4a3c" : rgb([214, 34, 30]); gg.fillRect(Math.round(nx - w / 2), Math.round(ny - w / 2), w, w);
      }
    } });
  }
  items.sort((a, b) => b.d - a.d);  // de atras hacia adelante
  for (const it of items) it.f(g);
}
function narizSanta(P, g) {
  const o = santa, u = ISO_S * P.unit;
  const { esc, z, ang } = santaVista(P), ca = Math.cos(ang), sa = Math.sin(ang), f = 11.58 * esc;
  const [nx, ny] = P.p(o.x + ca * f, o.y + sa * f, z + 1.55 * esc), s = Math.max(12, 5 * esc * u);
  g.drawImage(HALO_NARIZ, nx - s / 2, ny - s / 2, s, s);
}

// ======== desde fiestas.js ========
export function setupNavidad(sc) {
  zonas = (sc.bboxes || [sc.bbox]).filter(Boolean);
  orden = vuelta(zonas);
  arbol = ubicarArbol(sc);
  if (arbol) adornos.push(arbol);
  conLuces = [];
  elegirLuces(sc);
}
// cada cuadro, despues de las luces de la noche. c = { P, now, dt, noche, tint, fctx, bctx }
let cuenta = { arbol: 0, luces: 0, santa: false };
export function drawNavidad(c, activa) {
  if (activa == null) { santa = null; espera = 1.5; santaVisto = false; saludoHecho = false; cuenta = { arbol: 0, luces: 0, santa: false }; return; }
  const { P, now, dt, noche } = c;
  let luces = 0;
  moverSanta(P, dt);
  if (noche) {
    const t = c.tint, g = c.bctx;
    g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1;
    g.globalCompositeOperation = "lighter";
    luces += lucesParques(P, g, now);
    if (arbol) luces += lucesArbol(P, g, now);
    g.globalCompositeOperation = "source-over";
    if (santa) {
      // un poco mas claro que el tinte: lo alumbra la ciudad desde abajo y se lee contra el mapa oscuro
      const m = i => 0.25 + 0.75 * t[i] / 255;
      tintar = k => [k[0] * m(0), k[1] * m(1), k[2] * m(2)];
      drawSanta(g, P, tintar, true);
      tintar = tintarDia;
      if (santaVisto) { g.globalCompositeOperation = "lighter"; narizSanta(P, g); g.globalCompositeOperation = "source-over"; }
    }
  } else if (santa) drawSanta(c.fctx, P, tintarDia, false);
  cuenta = { arbol: arbol ? 1 : 0, luces, santa: !!santa && santaVisto };
}
// el paso de las pruebas (tinyLima.step): Papa Noel avanza sin dibujar
export function moverNavidad(P, dt, activa) { if (activa != null) moverSanta(P, dt); }
// donde va Papa Noel, en metros sobre el suelo: el minimapa lo marca. null si hoy no vuela
export const papaNoelEn = () => santa ? [santa.x, santa.y] : null;
// papaNoel.zona: el indice en sc.bboxes de la zona que cruza (-1 entre zonas); vuelta: el orden de las zonas
export const navidadInfo = () => ({ ...cuenta, vuelta: orden.slice(), papaNoel: santa ? { x: Math.round(santa.x), y: Math.round(santa.y), z: Math.round(santa.z),
  zona: santa.tr.zona, tramo: santa.tr.T ? "viaje" : "cruce" } : null,
  arbolEn: arbol ? [Math.round(arbol.x), Math.round(arbol.y)] : null });

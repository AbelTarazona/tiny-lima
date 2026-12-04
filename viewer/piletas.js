// Las piletas: chorros animados encima del agua que dibuja render.py. Ver docs/visor.md.
import { hash01 } from "./util.js";
import { ISO_S } from "./estado.js";

// ======== las piletas: chorros animados encima del agua que dibuja render.py ========
// cada pileta es un movil quieto: drawMovers la ordena con los demas, le recorta lo que tiene delante
// (arboles, edificios) y la dibuja; de noche drawBeams la repite de colores encima del tinte.
// Chorros: una columna al centro que late con su penacho, un anillo de chorros cortos que suben en ola
// y arcos del borde hacia el centro. El ancho sigue al tamano de la pileta y el alto, hasta el de la del Ovalo (k = 1).
const GRAV = 9.8;
export const fountains = [];
let fountT = 0;  // el reloj de las piletas: avanza solo con la animacion prendida
export function avanzarPiletas(dt) { fountT += dt; }
export function setupFountains(sc) {
  fountains.length = 0;
  for (const f of sc.fountains || []) {
    const p = f.p, n = p.length / 2;
    let A = 0, cx = 0, cy = 0;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, x0 = p[2 * i], y0 = p[2 * i + 1], x1 = p[2 * j], y1 = p[2 * j + 1], c = x0 * y1 - x1 * y0;
      A += c; cx += (x0 + x1) * c; cy += (y0 + y1) * c;
    }
    if (Math.abs(A) < 1e-6) continue;
    cx /= 3 * A; cy /= 3 * A;
    let ri = Infinity;  // lo que cabe adentro: del centro al borde mas cercano
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, ax = p[2 * i], ay = p[2 * i + 1], vx = p[2 * j] - ax, vy = p[2 * j + 1] - ay;
      const t = Math.max(0, Math.min(1, ((cx - ax) * vx + (cy - ay) * vy) / (vx * vx + vy * vy || 1)));
      ri = Math.min(ri, Math.hypot(cx - ax - t * vx, cy - ay - t * vy));
    }
    const r = Math.min(ri, Math.sqrt(Math.abs(A) / 2 / Math.PI)), k = Math.max(0.5, Math.min(1, r / 4));  // el alto no pasa del de la del Ovalo; el ancho sigue a r
    if (r < 0.8) continue;
    const jets = [], rate = H => 1 / (2 * Math.sqrt(2 * H / GRAV));  // vueltas por segundo de cada gota
    jets.push({ kind: 0, a: 0, x: cx, y: cy, w: 0.35, nd: 16, rate: rate(6.5 * k), off: 0 });
    for (let i = 0; i < 6; i++) jets.push({ kind: 1, a: i * Math.PI / 3 + 0.3, x: cx, y: cy, w: 0.1, nd: 6, rate: rate(5.5 * k), off: i / 6 });
    const nr = Math.max(8, Math.round(12 * k));
    for (let i = 0; i < nr; i++) {
      const a = i * 2 * Math.PI / nr;
      jets.push({ kind: 2, i, n: nr, a, x: cx + Math.cos(a) * r * 0.55, y: cy + Math.sin(a) * r * 0.55, w: 0.12, nd: 5,
                  rate: rate(2.4 * k), off: i * 0.37 % 1 });
    }
    for (let i = 0; i < 8; i++) {
      const a = (i + 0.5) * Math.PI / 4;
      jets.push({ kind: 3, i, a: a + Math.PI, x: cx + Math.cos(a) * r * 0.92, y: cy + Math.sin(a) * r * 0.92, w: 0.12, nd: 8,
                  rate: rate(1.8 * k), off: i / 8 });
    }
    jets.forEach((j, n) => { j.o = n; });  // el orden de origen: desempata el de dibujo (ver drawFountain)
    const s = r * 0.7;
    fountains.push({ fountain: true, id: f.id, x: cx, y: cy, z: f.z || 0, zp: 0.3, r, k, jets, top: 9.5 * k + 0.5,
                     ph: hash01(f.id % 9973, 3, 7) * 20, samp: [[cx, cy], [cx + s, cy], [cx - s, cy], [cx, cy + s], [cx, cy - s]] });
  }
}
export function fountainBox(P, o) {
  const r = o.r + 1, z0 = o.z || 0;
  let a = Infinity, c = Infinity, e = -Infinity, f = -Infinity;
  for (const [x, y] of [[o.x - r, o.y - r], [o.x + r, o.y - r], [o.x - r, o.y + r], [o.x + r, o.y + r]]) for (const z of [z0, z0 + o.top]) {
    const [sx, sy] = P.p(x, y, z);
    a = Math.min(a, sx); c = Math.min(c, sy); e = Math.max(e, sx); f = Math.max(f, sy);
  }
  return [a - 2, c - 2, e + 2, f + 2];
}
// alto y alcance de cada chorro en este momento
function jetShape(j, t, k, r, Hc) {
  switch (j.kind) {
    case 0: return [Hc, 0];
    case 1: return [Hc * 0.82, 0.8 * k];
    case 2: return [k * (1.3 + 1.7 * Math.max(0, Math.sin(t * 1.8 - j.i * 4 * Math.PI / j.n))), 0.35 * k];
    default: return [k * (1.7 + 0.5 * Math.sin(t * 1.2 + j.i * 0.8)), r * 0.72];
  }
}
// lit: la version de noche, de colores (va en #beam, encima del tinte)
export function drawFountain(g, P, o, lit) {
  const t = fountT + o.ph, k = o.k, pxm = ISO_S * P.unit, z0 = 0.15;
  const Hc = k * (6.5 + 2.5 * Math.sin(t * 0.7)), hue = (t * 18) % 360;
  const ring = (rad, z) => {
    g.beginPath();
    for (let i = 0; i < 16; i++) {
      const a = i * Math.PI / 8, [x, y] = P.p(o.x + Math.cos(a) * rad, o.y + Math.sin(a) * rad, z);
      i ? g.lineTo(x, y) : g.moveTo(x, y);
    }
    g.closePath();
  };
  if (lit) {  // el resplandor en el agua: cachea el sprite radial por pileta cada 5° de tono
    const [cx, cy] = P.p(o.x, o.y, z0), R = Math.max(2, o.r * 1.2 * pxm), hq = Math.floor(hue / 5) * 5;
    let sp = o._glow;
    if (!sp) { sp = o._glow = document.createElement("canvas"); sp.width = sp.height = 64; }
    if (o._glowH !== hq) {
      o._glowH = hq;
      const sg = sp.getContext("2d"), gr = sg.createRadialGradient(32, 32, 0, 32, 32, 32);
      gr.addColorStop(0, `hsla(${hq},100%,70%,.75)`); gr.addColorStop(1, `hsla(${hq},100%,60%,0)`);
      sg.clearRect(0, 0, 64, 64); sg.fillStyle = gr; sg.fillRect(0, 0, 64, 64);
    }
    g.save(); ring(o.r * 1.15, z0); g.clip();
    g.drawImage(sp, cx - R, cy - R, 2 * R, 2 * R);
    g.restore();
  } else {  // espuma donde cae la columna y destellos en la superficie
    ring(k * (0.9 + 0.15 * Math.sin(t * 5)), z0); g.fillStyle = "rgba(255,255,255,.45)"; g.fill();
    const dot = Math.min(3, Math.max(1, 0.22 * pxm));
    for (let i = 0; i < 10; i++) {
      const u = t * 1.3 + i * 0.37, cell = Math.floor(u), h1 = hash01(o.id % 9973, i, cell), h2 = hash01(i, cell, 5.1);
      const rad = Math.sqrt(h1) * o.r * 0.9, a = h2 * 2 * Math.PI, [x, y] = P.p(o.x + Math.cos(a) * rad, o.y + Math.sin(a) * rad, z0);
      g.fillStyle = `rgba(255,255,255,${(0.9 * Math.sin((u - cell) * Math.PI)).toFixed(2)})`;
      g.fillRect(x - dot / 2, y - dot / 2, dot, dot);
    }
  }
  const js = o.jets;
  // de atras hacia adelante. Los chorros del centro tienen la misma profundidad (y los del anillo, casi): sin
  // desempate quedaban en el orden que dejo la vista anterior, y tras un giro de 360° se mezclaban distinto
  for (const j of js) j.d = Math.round(P.depth(j.x, j.y) * 1e4);
  js.sort((a, b) => b.d - a.d || a.o - b.o);
  const dot = Math.min(3, Math.max(1, 0.24 * pxm));  // gotas: de cerca no mas que 3 px
  const far = pxm < 5;  // de lejos el penacho y el anillo se vuelven una mancha: solo la columna y los arcos
  for (const j of js) {
    if (far && (j.kind === 1 || j.kind === 2)) continue;
    const [H, D] = jetShape(j, t, k, o.r, Hc), ca = Math.cos(j.a) * D, sa = Math.sin(j.a) * D;
    const at = s => P.p(j.x + ca * s, j.y + sa * s, z0 + 4 * H * s * (1 - s));
    const h = (hue + (j.kind === 2 ? (j.i % 2) * 120 : j.kind === 3 ? 240 : 0)) % 360;
    g.beginPath();
    const steps = D ? 10 : 1;  // un chorro vertical es una sola raya hasta arriba
    for (let q = 0; q <= steps; q++) { const [x, y] = at(D ? q / steps : q * 0.5); q ? g.lineTo(x, y) : g.moveTo(x, y); }
    g.strokeStyle = lit ? `hsla(${h},95%,72%,.85)` : "rgba(222,238,252,.6)";
    g.lineWidth = Math.max(1, j.w * k * pxm);
    g.stroke();
    g.fillStyle = lit ? `hsla(${h},100%,88%,.95)` : "rgba(255,255,255,.92)";
    for (let i = 0; i < j.nd; i++) {
      const [x, y] = at((t * j.rate + i / j.nd + j.off) % 1);
      g.fillRect(x - dot / 2, y - dot / 2, dot, dot);
    }
  }
}
export function drawFountainTiny(g, P, o) {  // de lejos: un hilo de agua de 1 px
  const [x, y] = P.p(o.x, o.y, 0), h = Math.round(-P.hy * o.k * 6);
  if (h < 1) return;
  g.fillStyle = "rgba(235,245,255,.8)";
  g.fillRect(Math.round(x - 0.5), Math.round(y - h), 1, h);
}

// El dibujo de lo que se mueve: autos, buses, articulados, gente y gatos, de cerca y de lejos. Ver docs/visor.md.
import { ART, METRO_SIDE, METRO_SKIRT, METRO_TOP, cars, cats, luz, postes, refrescarVivas, viva, walkers } from "./transito.js";
import { EST, drawPublico, estTapa, jugadores, drawBall } from "./partido.js";
import { ISO_S, PLAT, TINY_PPM, animOn, dpr } from "./estado.js";
import { PLATO, maxTop, onGround, onPlat } from "./terreno.js";
import { clamp01, lift, rgb } from "./util.js";
import { drawFountain, drawFountainTiny, fountainBox, fountains } from "./piletas.js";
import { drawOccluded, gridQuery, gridRay, overlap, rayPrism, treeBox } from "./siluetas.js";
import { drawSurferTiny, surfers, drawSurfer } from "./mar.js";
import { drawParapente, drawParapenteTiny, enElAire, parapentes } from "./parapentes.js";
import { drawYo, yo } from "./caminar.js";
import { fctx, fx } from "./lienzos.js";
import { ambulantes, eventos } from "./vida.js";

// lo que agregan las fechas del calendario (visor/fiestas.js): objetos quietos en el suelo, como el arbol de
// Navidad del Parque Kennedy, que se ordenan y se tapan como un movil mas. Cada uno trae o.adorno = { on(),
// r, top, draw(g, P, o), tiny(g, P, o) }: si se ve hoy, su radio y alto (para su caja) y como se dibuja
export const adornos = [];

const LIGHT = [-0.35 / Math.hypot(0.35, 0.55), 0.55 / Math.hypot(0.35, 0.55)];  // hacia el sol, en el mundo
const SUNV = [0.35, -0.55];  // metros de sombra por metro de altura

// ---- dibujo de los moviles ----
export function boxPts(x, y, ca, sa, L, W, off = 0) {
  const cx = x + ca * off, cy = y + sa * off, lx = ca * L / 2, ly = sa * L / 2, wx = -sa * W / 2, wy = ca * W / 2;
  return [cx - lx - wx, cy - ly - wy, cx + lx - wx, cy + ly - wy, cx + lx + wx, cy + ly + wy, cx - lx + wx, cy - ly + wy];  // antihorario
}
// caja con sus caras visibles iluminadas segun el sol, y tapa; band = franjas pintadas en los costados
export function drawBox(g, P, p, z0, z1, top, side, bands) {
  // las mismas llamadas al lienzo y en el mismo orden que siempre, pero sin armar listas ni repartir arreglos en
  // cada moveTo/lineTo: con el mapa lejos se dibujan cientos de cajas por cuadro
  const b0 = P.p(p[0], p[1], z0), b1 = P.p(p[2], p[3], z0), b2 = P.p(p[4], p[5], z0), b3 = P.p(p[6], p[7], z0);
  const u0 = P.p(p[0], p[1], z1), u1 = P.p(p[2], p[3], z1), u2 = P.p(p[4], p[5], z1), u3 = P.p(p[6], p[7], z1);
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4, dx = p[2 * j] - p[2 * i], dy = p[2 * j + 1] - p[2 * i + 1], l = Math.hypot(dx, dy) || 1;
    const nx = dy / l, ny = -dx / l;
    if (!P.facing(nx, ny)) continue;
    const k = 0.7 + 0.22 * clamp01((nx * LIGHT[0] + ny * LIGHT[1]) / 0.45) + (P.side(nx, ny) ? 0.08 : 0);
    const bi = i === 0 ? b0 : i === 1 ? b1 : i === 2 ? b2 : b3, bj = i === 0 ? b1 : i === 1 ? b2 : i === 2 ? b3 : b0;
    const ui = i === 0 ? u0 : i === 1 ? u1 : i === 2 ? u2 : u3, uj = i === 0 ? u1 : i === 1 ? u2 : i === 2 ? u3 : u0;
    g.fillStyle = rgb(side, k);
    g.beginPath(); g.moveTo(bi[0], bi[1]); g.lineTo(bj[0], bj[1]); g.lineTo(uj[0], uj[1]); g.lineTo(ui[0], ui[1]); g.fill();
    if (bands) for (let m = 0; m < bands.length; m++) {
      const bd = bands[m], za = bd[0], zb = bd[1], t0 = bd[3] / l, t1 = 1 - bd[3] / l;
      const x0 = p[2 * i] + dx * t0, y0 = p[2 * i + 1] + dy * t0, x1 = p[2 * i] + dx * t1, y1 = p[2 * i + 1] + dy * t1;
      const q0 = P.p(x0, y0, za), q1 = P.p(x1, y1, za), q2 = P.p(x1, y1, zb), q3 = P.p(x0, y0, zb);
      g.fillStyle = rgb(bd[2], k);
      g.beginPath(); g.moveTo(q0[0], q0[1]); g.lineTo(q1[0], q1[1]); g.lineTo(q2[0], q2[1]); g.lineTo(q3[0], q3[1]); g.fill();
    }
  }
  g.fillStyle = typeof top === "string" ? top : rgb(top);
  g.beginPath(); g.moveTo(u0[0], u0[1]); g.lineTo(u1[0], u1[1]); g.lineTo(u2[0], u2[1]); g.lineTo(u3[0], u3[1]); g.fill();
}
function shadow(g, P, p, h) {
  // sombra: la planta y su copia corrida por el sol, unidas (envolvente convexa)
  const pts = [];
  for (let i = 0; i < p.length; i += 2) { pts.push([p[i], p[i + 1]]); pts.push([p[i] + SUNV[0] * h, p[i + 1] + SUNV[1] * h]); }
  pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo = [], hi = [];
  for (const q of pts) { while (lo.length > 1 && cross(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop(); lo.push(q); }
  for (const q of pts.slice().reverse()) { while (hi.length > 1 && cross(hi[hi.length - 2], hi[hi.length - 1], q) <= 0) hi.pop(); hi.push(q); }
  const hull = lo.slice(0, -1).concat(hi.slice(0, -1));
  g.fillStyle = "rgba(0,0,0,.28)";
  g.beginPath();
  hull.forEach(([x, y], i) => { const [sx, sy] = P.p(x, y, 0); i ? g.lineTo(sx, sy) : g.moveTo(sx, sy); });
  g.fill();
}
export function drawArticulated(g, P, c) {
  const h = c.head, fa = Math.cos(c.ang), fs = Math.sin(c.ang), ra = Math.cos(c.rang), rs = Math.sin(c.rang);
  const front = boxPts(h.x, h.y, fa, fs, ART.front, c.wid), rear = boxPts(c.rx, c.ry, ra, rs, ART.rear, c.wid);
  // el fuelle, entre la cola del frente y la trompa del de atras, girado a medias
  const jx = (h.x - fa * ART.front / 2 + c.rx + ra * ART.rear / 2) / 2, jy = (h.y - fs * ART.front / 2 + c.ry + rs * ART.rear / 2) / 2;
  const ja = Math.atan2(fs + rs, fa + ra);
  shadow(g, P, front, 3.2); shadow(g, P, rear, 3.2);
  const body = (p, x, y, ca, sa, L) => () => {
    drawBox(g, P, boxPts(x, y, ca, sa, L - 0.8, c.wid - 0.3), 0.05, 0.35, [24, 24, 28], [24, 24, 28]);
    drawBox(g, P, p, 0.35, 3.2, METRO_TOP, METRO_SIDE, [[1.7, 2.8, [52, 64, 78], 0.35], [0.35, 1.0, METRO_SKIRT, 0]]);
  };
  const parts = [
    [P.depth(c.rx, c.ry), body(rear, c.rx, c.ry, ra, rs, ART.rear)],
    [P.depth(jx, jy), () => drawBox(g, P, boxPts(jx, jy, Math.cos(ja), Math.sin(ja), ART.gap + 0.4, c.wid - 0.4), 0.4, 3.0,
                                    [70, 72, 78], [56, 58, 64])],
    [P.depth(h.x, h.y), body(front, h.x, h.y, fa, fs, ART.front)],
  ];
  parts.sort((a, b) => b[0] - a[0]);  // de atras hacia adelante
  for (const [, fn] of parts) fn();
}
// combi, coaster o micro: carroceria del color de su ruta con sus dos franjas y la de ventanas; cuando para en la
// esquina, la puerta del costado derecho (el de la vereda) abierta, si ese costado se ve
const VIDRIO = [52, 64, 78];
function drawRuta(g, P, c, ca, sa) {
  const T = c.tipo, L = c.librea, body = boxPts(c.x, c.y, ca, sa, c.len, c.wid);
  shadow(g, P, body, T.alto);
  drawBox(g, P, boxPts(c.x, c.y, ca, sa, c.len - 0.8, c.wid - 0.3), 0.05, 0.35, [24, 24, 28], [24, 24, 28]);
  drawBox(g, P, body, 0.35, T.alto, L.techo, L.cuerpo,
          [[T.franjas[0][0], T.franjas[0][1], L.franjas[0], 0], [T.franjas[1][0], T.franjas[1][1], L.franjas[1], 0],
           [T.ven[0], T.ven[1], VIDRIO, 0.3]]);
  if (c.wait > 0 && P.facing(sa, -ca)) {
    const off = c.len / 2 - (c.len > 6 ? 1.6 : 1.9), w = c.wid / 2 + 0.02;
    drawBox(g, P, boxPts(c.x + ca * off + sa * w, c.y + sa * off - ca * w, ca, sa, 0.9, 0.04), 0.4, T.alto - 0.25,
            [20, 22, 26], [20, 22, 26]);
  }
}
function drawCar(g, P, c) {
  const ca = Math.cos(c.ang), sa = Math.sin(c.ang);
  if (c.metro) return drawArticulated(g, P, c);
  if (c.rt) return drawRuta(g, P, c, ca, sa);
  if (c.bus) {
    const body = boxPts(c.x, c.y, ca, sa, c.len, c.wid);
    shadow(g, P, body, 3.2);
    drawBox(g, P, boxPts(c.x, c.y, ca, sa, c.len - 1, c.wid - 0.3), 0.05, 0.35, [24, 24, 28], [24, 24, 28]);
    drawBox(g, P, body, 0.35, 3.2, [214, 216, 222], [232, 234, 238],
            [[1.75, 2.75, [52, 64, 78], 0.5], [0.9, 1.2, [40, 96, 160], 0.2]]);
    return;
  }
  const body = boxPts(c.x, c.y, ca, sa, c.len, c.wid);
  shadow(g, P, body, 1.5);
  drawBox(g, P, boxPts(c.x, c.y, ca, sa, c.len - 0.4, c.wid - 0.15), 0.05, 0.3, [26, 26, 30], [26, 26, 30]);
  drawBox(g, P, body, 0.3, 1.0, c.color, c.color);
  drawBox(g, P, boxPts(c.x, c.y, ca, sa, 2.2, 1.6, -0.2), 1.0, 1.55, rgb(c.color, 0.95), [52, 64, 78]);
}
// el semaforo: poste gris y cabeza oscura con la luz (verde, ambar o rojo) en sus cuatro caras, asi se lee igual
// desde las 8 vistas. De lejos (tiny) no se dibuja
const LUZ = { v: [70, 225, 120], a: [255, 190, 40], r: [240, 52, 44] };
function drawPoste(g, P, o) {
  drawBox(g, P, boxPts(o.x, o.y, 1, 0, 0.2, 0.2), 0, 2.7, [70, 72, 78], [70, 72, 78]);
  drawBox(g, P, boxPts(o.x, o.y, 1, 0, 0.5, 0.5), 2.7, 3.6, [34, 36, 40], [34, 36, 40], [[2.85, 3.45, LUZ[luz(o.sm, o.g)], 0.1]]);
}
// por debajo de POSTE_PPM px CSS por metro la cabeza mide menos de ~5 px: tres rectangulos y la oclusion probada en un
// punto (hiddenTiny, a la altura de la cabeza) en vez de dos cajas recortadas con siluetas en el lienzo aparte, que
// con unas decenas de postes a la vista subia paint ~2.5 ms
const POSTE_PPM = 10;
function drawPosteChico(g, P, o) {
  const [bx, by] = P.p(o.x, o.y, 0), s = ISO_S * P.unit, hz = -P.hy, r = Math.round;
  const w = Math.max(1, r(0.2 * s)), hw = Math.max(1, r(0.6 * s)), x = r(bx - w / 2), hx = r(bx - hw / 2);
  const y0 = r(by - 2.7 * hz), y1 = r(by - 3.6 * hz), yb = r(by - 3.45 * hz);
  g.fillStyle = "rgb(70,72,78)"; g.fillRect(x, y0, w, r(by) - y0);
  g.fillStyle = "rgb(34,36,40)"; g.fillRect(hx, y1, hw, Math.max(1, y0 - y1));
  g.fillStyle = rgb(LUZ[luz(o.sm, o.g)]); g.fillRect(hx, yb, hw, Math.max(1, r(by - 2.85 * hz) - yb));
}
export function drawWalker(g, P, w) {
  const big = w.big || 1.4, G = P.G, wz = w.z || 0;  // figuritas un poco mas grandes que la escala, como en una maqueta
  const bx = G[0] * w.x + G[2] * w.y + P.ex + P.hx * wz;
  const by = G[1] * w.x + G[3] * w.y + P.ey + P.hy * wz;
  const u = P.unit, hz = -P.hy * big;  // px por metro de altura
  const half = Math.max(0.6, 0.24 * ISO_S * u * big);
  const bob = w.wait > 0 ? 0 : Math.abs(Math.sin(w.phase)) * 0.05 * hz;
  const jump = w.festeja && animOn ? Math.abs(Math.sin(w.phase * 1.8)) * 0.25 * hz : 0;
  const jit = w.agitado && animOn ? Math.sin(w.phase * 4) * 0.12 * half : 0;
  const px = bx + jit, py = by - jump;
  const sx = bx + (G[0] * SUNV[0] + G[2] * SUNV[1]) * 0.9;
  const sy = by + (G[1] * SUNV[0] + G[3] * SUNV[1]) * 0.9;
  g.fillStyle = "rgba(0,0,0,.25)";
  g.beginPath(); g.ellipse((bx + sx) / 2, (by + sy) / 2, half * 1.6, half * 0.7, 0, 0, Math.PI * 2); g.fill();
  // perros y correa desde la mano
  if (w.dogs && w.dogs.length) {
    const hx = px + half * 0.9, hy = py - 0.95 * hz - bob;
    const dw = Math.max(1.2, half * 1.35), dh = Math.max(0.9, 0.28 * hz);
    g.strokeStyle = "rgba(40,36,34,.75)";
    g.lineWidth = Math.max(0.6, 0.05 * hz);
    for (let i = 0; i < w.dogs.length; i++) {
      const d = w.dogs[i];
      const dx = G[0] * d.x + G[2] * d.y + P.ex + P.hx * wz;
      const dy = G[1] * d.x + G[3] * d.y + P.ey + P.hy * wz;
      g.beginPath(); g.moveTo(hx, hy); g.lineTo(dx, dy - dh * 0.8); g.stroke();
      g.fillStyle = d._dc ||= rgb(d.color);
      g.fillRect(dx - dw * 0.5, dy - dh, dw, dh);
      g.beginPath(); g.arc(dx + dw * 0.45, dy - dh * 1.05, Math.max(0.7, dh * 0.55), 0, Math.PI * 2); g.fill();
    }
  }
  // piernas que se alternan al caminar
  const step = w.wait > 0 ? 0 : Math.sin(w.phase) * 0.12 * hz;
  g.fillStyle = w._pc ||= rgb(w.pants);
  g.fillRect(px - half, py - 0.85 * hz + Math.max(0, step), half * 0.9, 0.85 * hz - Math.max(0, step));
  g.fillRect(px + half * 0.1, py - 0.85 * hz + Math.max(0, -step), half * 0.9, 0.85 * hz - Math.max(0, -step));
  if (w.hincha) {
    // camiseta blanquirroja: fondo blanco con banda roja diagonal
    const tx = px - half * 1.1, ty = py - 1.45 * hz - bob, tw = half * 2.2, th = 0.62 * hz;
    g.fillStyle = "#f6f4ef";
    g.fillRect(tx, ty, tw, th);
    g.fillStyle = "#d4262c";
    g.beginPath();
    g.moveTo(px - half * 0.85, ty);
    g.lineTo(px - half * 0.15, ty);
    g.lineTo(px + half * 0.85, ty + th);
    g.lineTo(px + half * 0.15, ty + th);
    g.closePath();
    g.fill();
  } else {
    g.fillStyle = w._sc ||= rgb(w.shirt);
    g.fillRect(px - half * 1.1, py - 1.45 * hz - bob, half * 2.2, 0.62 * hz);
  }
  g.fillStyle = w._sk ||= rgb(w.skin);
  g.beginPath(); g.arc(px, py - 1.62 * hz - bob, Math.max(0.6, 0.15 * hz), 0, Math.PI * 2); g.fill();
  if (w.paraguas) {
    // cúpula compacta de paraguas encima de la cabeza
    const uy = py - 1.82 * hz - bob, ur = Math.max(1.4, half * 2.1);
    g.fillStyle = w._uc ||= w._umb ? (typeof w._umb === "string" ? w._umb : rgb(w._umb)) : "rgb(56,112,188)";
    g.beginPath(); g.arc(px, uy, ur, Math.PI, 0); g.closePath(); g.fill();
  }
}
export function drawAmbulante(g, P, o) {
  const ca = Math.cos(o.ang), sa = Math.sin(o.ang);
  const cx = o.x + ca * 0.65, cy = o.y + sa * 0.65;
  const cartPts = boxPts(cx, cy, ca, sa, 0.85, 0.55);
  const drawCart = () => {
    shadow(g, P, cartPts, 0.95);
    drawBox(g, P, cartPts, 0.12, 0.88, o.carritoColor, o.carritoColor);
    drawBox(g, P, cartPts, 0.88, 0.98, [248, 246, 240], o.carritoColor);
  };
  if (P.depth(cx, cy) > P.depth(o.x, o.y)) {
    drawCart();
    drawWalker(g, P, o);
  } else {
    drawWalker(g, P, o);
    drawCart();
  }
}
export function drawBike(g, P, o) {
  const big = 1.65, ca = Math.cos(o.ang), sa = Math.sin(o.ang), u = ISO_S * P.unit, hz = -P.hy * big;
  const wb = 0.62 * big, wr = Math.max(1.2, 0.34 * hz);
  shadow(g, P, boxPts(o.x, o.y, ca, sa, 1.6 * big, 0.45 * big), 1.4 * big);
  const [fx, fy] = P.p(o.x + ca * wb, o.y + sa * wb, 0.34 * big);
  const [rx, ry] = P.p(o.x - ca * wb, o.y - sa * wb, 0.34 * big);
  const [cx, cy] = P.p(o.x, o.y, 0.72 * big), [hx, hy] = P.p(o.x + ca * 0.42 * big, o.y + sa * 0.42 * big, 0.96 * big);
  g.save();
  g.strokeStyle = "rgb(28,30,36)"; g.lineWidth = Math.max(1.2, 0.13 * u);
  g.beginPath(); g.arc(rx, ry, wr, 0, Math.PI * 2); g.stroke();
  g.beginPath(); g.arc(fx, fy, wr, 0, Math.PI * 2); g.stroke();
  g.strokeStyle = "rgb(238,242,246)"; g.lineWidth = Math.max(1, 0.1 * u);
  g.beginPath(); g.moveTo(rx, ry); g.lineTo(cx, cy); g.lineTo(hx, hy); g.lineTo(fx, fy); g.moveTo(cx, cy); g.lineTo(fx, fy); g.stroke();
  // ciclista: piernas pedaleando, torso inclinado y casco
  const ped = o.wait > 0 ? 0 : Math.sin(o.phase) * 0.12 * big;
  const [px, py] = P.p(o.x + ca * 0.05 * big, o.y + sa * 0.05 * big, (0.68 + ped) * big);
  g.strokeStyle = rgb(o.pants); g.lineWidth = Math.max(1.5, 0.2 * u);
  g.beginPath(); g.moveTo(cx, cy); g.lineTo(px, py); g.stroke();
  drawBox(g, P, boxPts(o.x + ca * 0.12 * big, o.y + sa * 0.12 * big, ca, sa, 0.44 * big, 0.36 * big), 0.78 * big, 1.32 * big, o.shirt, o.shirt);
  const [kx, ky] = P.p(o.x + ca * 0.24 * big, o.y + sa * 0.24 * big, 1.52 * big);
  g.fillStyle = rgb(o.skin); g.beginPath(); g.arc(kx, ky, Math.max(1, 0.15 * hz), 0, Math.PI * 2); g.fill();
  g.fillStyle = "rgb(245,205,60)"; g.beginPath(); g.arc(kx, ky - 0.06 * hz, Math.max(1, 0.17 * hz), Math.PI, 0); g.fill();
  g.restore();
}
function drawCat(g, P, c) {
  const big = 1.6, ca = Math.cos(c.ang), sa = Math.sin(c.ang);
  const body = boxPts(c.x, c.y, ca, sa, 0.5 * big, 0.2 * big);
  shadow(g, P, body, 0.3 * big);
  const sit = c.wait > 0;
  drawBox(g, P, body, 0.08 * big, (sit ? 0.26 : 0.3) * big, c.color, c.color);
  drawBox(g, P, boxPts(c.x, c.y, ca, sa, 0.17 * big, 0.17 * big, 0.3 * big), (sit ? 0.24 : 0.2) * big, (sit ? 0.42 : 0.38) * big, c.color, c.color);
  // cola
  const [tx, ty] = P.p(c.x - ca * 0.3 * big, c.y - sa * 0.3 * big, 0.25 * big), [ux, uy] = P.p(c.x - ca * 0.42 * big, c.y - sa * 0.42 * big, 0.5 * big);
  g.strokeStyle = rgb(c.color, 0.85); g.lineWidth = Math.max(0.6, 0.05 * ISO_S * P.unit * big);
  g.beginPath(); g.moveTo(tx, ty); g.lineTo(ux, uy); g.stroke();
}

function samples(o) {
  if (o.fountain) return o.samp;
  if (!o.car) return [[o.x, o.y]];
  const ca = Math.cos(o.ang) * o.len * 0.42, sa = Math.sin(o.ang) * o.len * 0.42;
  return [[o.x, o.y], [o.x + ca, o.y + sa], [o.x - ca, o.y - sa]];
}
// rayPrism solo puede tocar un prisma si el tramo del rayo entre las alturas del prisma pasa por la caja (en planta)
// de su contorno: lo demas se descarta con cuatro comparaciones, sin recorrer el contorno. La caja se guarda en el
// prisma (los contornos no cambian despues de armar la escena). Es un descarte exacto: el tramo es el mismo que arma
// rayPrism, y EPS cubre de sobra el redondeo. Casi todos los edificios cerca de un rayo son bajos y caen aca
const EPS = 1e-6;
function prBox(pr) {
  const p = pr.p;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let i = 0; i < p.length; i += 2) {
    if (p[i] < x0) x0 = p[i]; if (p[i] > x1) x1 = p[i];
    if (p[i + 1] < y0) y0 = p[i + 1]; if (p[i + 1] > y1) y1 = p[i + 1];
  }
  pr._bx0 = x0 - EPS; pr._by0 = y0 - EPS; pr._bx1 = x1 + EPS; pr._by1 = y1 + EPS; pr._bp = p;
}
function rayHits(x, y, zp, pr, dx, dy) {
  const t1 = (pr.z1 - zp) / 1.2;
  let t0 = (pr.z0 - zp) / 1.2;
  if (!(t0 > 0)) t0 = 0;
  if (t1 < t0) return false;
  if (pr._bp !== pr.p) prBox(pr);
  const ax = x + dx * t0, bx = x + dx * t1;
  if (ax < bx ? bx < pr._bx0 || ax > pr._bx1 : ax < pr._bx0 || bx > pr._bx1) return false;
  const ay = y + dy * t0, by = y + dy * t1;
  if (ay < by ? by < pr._by0 || ay > pr._by1 : ay < pr._by0 || by > pr._by1) return false;
  return rayPrism(x, y, zp, pr, dx, dy) >= 0;
}
// lo que tapa a un movil: edificios que cruza su rayo de vista y arboles por delante que se le superponen
// abajo = en la Costa Verde o bajando, fuera de la meseta: ahi tambien lo tapa el borde de la meseta
export const isLow = (z, x, y) => z < -0.5 && !onGround(x, y);  // bajo un tablero tambien es abajo
export function occluders(P, o, bb, d) {
  const oz = o.z || 0, low = isLow(oz, o.x, o.y);
  const out = low && PLAT ? [PLATO] : [], [dx, dy] = P.dir, zp = o.zp + oz, pts = samples(o);
  const T = Math.max(0, (maxTop - zp) / 1.2);
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of pts) for (const t of [0, T]) {
    const X = x + dx * t, Y = y + dy * t;
    x0 = Math.min(x0, X); x1 = Math.max(x1, X); y0 = Math.min(y0, Y); y1 = Math.max(y1, Y);
  }
  gridQuery(x0 - 5, y0 - 5, x1 + 5, y1 + 5, b => {
    if (b.kind === "t") {
      if (P.depth(b.x, b.y) < d && (low || b.z > -1) && overlap(treeBox(P, b), bb)) out.push(b);
      return;
    }
    if (b.top <= zp || (!low && b.z0 < -1) || (o.est && b.id === EST.id)) return;  // el estadio: ya lo vio estTapa
    for (const pr of b.prisms) {
      if (pr.z1 < zp) continue;
      for (let i = 0; i < pts.length; i++) if (rayHits(pts[i][0], pts[i][1], zp, pr, dx, dy)) { out.push(b); return; }
    }
  });
  return out;
}
// Recorte previo, sin asignar nada: la proyeccion es afin, asi que la caja de moverBox es el centro proyectado mas o
// menos lo que aporta el radio y el alto. Con 16 px de holgura (y el margen mas grande que usa moverBox) solo
// descarta lo que moverBox tambien dejaria fuera de pantalla; lo que pasa se mide despues con moverBox, igual que
// siempre. Sin esto se armaba la caja (8 puntos) de los ~4500 moviles del mapa en cada cuadro
function lejos(P, o, W, H) {
  const G = P.G;
  if (!G || o.fountain || o.adorno || o.persona) return false;
  const r = o.parapente ? 7.5 : o.poste ? 0.6 : (o.len || 1) / 2 + 1.2, top = o.parapente ? 8.5 : o.poste ? 3.7 : o.bus ? (o.alto || 3.2) + 0.2 : 2.6;
  const z0 = o.z || 0, x = o.x, y = o.y;
  const sx = G[0] * x + G[2] * y + P.ex + P.hx * z0, sy = G[1] * x + G[3] * y + P.ey + P.hy * z0;
  const rx = (Math.abs(G[0]) + Math.abs(G[2])) * r + Math.abs(P.hx) * top + 16, ry = (Math.abs(G[1]) + Math.abs(G[3])) * r + Math.abs(P.hy) * top + 16;
  return sx + rx < 0 || sx - rx > W || sy + ry < 0 || sy - ry > H;
}
export function moverBox(P, o) {
  if (o.fountain) return fountainBox(P, o);
  // el parapente: el ala (que se inclina al virar) llega ~7 m a los lados y ~8 m sobre el piloto
  const r = o.adorno ? o.adorno.r : o.persona ? (o.rBox || 3.4) : o.parapente ? 7.5 : o.poste ? 0.6 : (o.len || 1) / 2 + 1.2, z0 = o.z || 0;
  const top = o.adorno ? o.adorno.top : o.persona ? (o.topBox || 5.2) : o.parapente ? 8.5 : o.poste ? 3.7 : o.bus ? (o.alto || 3.2) + 0.2 : o.car ? 1.7 : o.walker || o.surfer ? 2.6 : 1;
  const pad = o.persona ? 8 * dpr : 2;  // su anillo tiene un minimo en pixeles
  let a = Infinity, c = Infinity, e = -Infinity, f = -Infinity;
  for (const [x, y] of [[o.x - r, o.y - r], [o.x + r, o.y - r], [o.x - r, o.y + r], [o.x + r, o.y + r]]) for (const z of [z0, z0 + top]) {
    const [sx, sy] = P.p(x, y, z);
    a = Math.min(a, sx); c = Math.min(c, sy); e = Math.max(e, sx); f = Math.max(f, sy);
  }
  return [a - pad, c - pad, e + pad, f + pad];
}
// ---- de lejos: con el mapa entero a la vista un auto mide ~2 px y una persona ~1 px ----
// por debajo de TINY_PPM pixeles por metro se dibujan simplificados y la oclusion se prueba en un solo punto
// (su centro) en vez de recortar con siluetas en un lienzo aparte; personas y gatos ocupan al menos 1 px para no perderse
export function hiddenTiny(P, o, d) {
  const oz = o.z || 0, ox = o.x, oy = o.y, low = isLow(oz, ox, oy), dx = P.dir[0], dy = P.dir[1], zp = o.zp + oz;
  if (low && PLAT) { const t = -zp / 1.2; if (onPlat(o.x + dx * t, o.y + dy * t)) return true; }
  const T = Math.max(0, (maxTop - zp) / 1.2), ex = o.x + dx * T, ey = o.y + dy * T;
  const [sx, sy] = P.p(o.x, o.y, zp);
  // cuantos metros puede alejarse del rayo un arbol cuya copa tape al punto: lo que mide en el mundo un px de
  // pantalla en la peor direccion (1 / el menor valor singular de G). Vale si todo el rayo se proyecta en un punto
  let ka = Infinity, kb = Infinity;
  const G = P.G;
  if (G && Math.abs(G[0] * dx + G[2] * dy + 1.2 * P.hx) + Math.abs(G[1] * dx + G[3] * dy + 1.2 * P.hy) < 1e-7) {
    const f = G[0] * G[0] + G[1] * G[1] + G[2] * G[2] + G[3] * G[3], det = Math.abs(G[0] * G[3] - G[1] * G[2]);
    const inv = Math.sqrt((f + Math.sqrt(Math.max(0, f * f - 4 * det * det))) / 2) / det;
    if (inv < 1e9) { ka = ISO_S * P.unit * inv; kb = 0.5 * inv; }
  }
  let hit = false;
  gridRay(Math.min(o.x, ex) - 5, Math.min(o.y, ey) - 5, Math.max(o.x, ex) + 5, Math.max(o.y, ey) + 5, ox, oy, zp, dx, dy, ka, kb, b => {
    if (b.kind === "t") {
      if (!(low || b.z > -1) || P.depth(b.x, b.y) >= d) return false;
      const [cx, cy] = P.p(b.x, b.y, b.z + b.h), rx = b.r * ISO_S * P.unit + 0.5, ry = rx * 0.85;
      return hit = ((sx - cx) / rx) ** 2 + ((sy - cy) / ry) ** 2 < 1;
    }
    if (b.top <= zp || (!low && b.z0 < -1) || (o.est && b.id === EST.id)) return false;
    const ps = b.prisms;
    for (let i = 0; i < ps.length; i++) if (rayHits(ox, oy, zp, ps[i], dx, dy)) return hit = true;
    return false;
  });
  return hit;
}
function drawTiny(g, P, o) {
  if (o.persona) return;  // de lejos es el punto de guia()
  if (o.adorno) return o.adorno.tiny(g, P, o);
  if (o.surfer) return drawSurferTiny(g, P, o);
  if (o.parapente) return drawParapenteTiny(g, P, o);
  if (o.fountain) return drawFountainTiny(g, P, o);
  if (o.ball) { const [bx, by] = P.p(o.x, o.y, o.zp); g.fillStyle = "rgb(250,250,246)"; g.fillRect(Math.round(bx - 0.5), Math.round(by - 0.5), 1, 1); return; }
  if (o.walker || o.bike || o.ambulante) {
    const [bx, by] = P.p(o.x, o.y, 0), hz = -P.hy * 1.4, half = Math.max(0.6, 0.24 * ISO_S * P.unit * 1.4);
    const lh = Math.max(1, 0.85 * hz), th = Math.max(1, 0.75 * hz);
    g.fillStyle = o._pc ||= rgb(o.pants); g.fillRect(Math.round(bx - half), Math.round(by - lh), Math.max(1, Math.round(half * 2)), lh);
    g.fillStyle = o._sc ||= rgb(o.shirt); g.fillRect(Math.round(bx - half), Math.round(by - lh - th), Math.max(1, Math.round(half * 2)), th);
    if (o.ambulante && o.carritoColor) {
      g.fillStyle = o._cc ||= rgb(o.carritoColor);
      g.fillRect(Math.round(bx + half), Math.round(by - lh), Math.max(1, Math.round(half * 1.5)), Math.max(1, Math.round(lh)));
    }
    return;
  }
  if (o.cat) {
    const [cx, cy] = P.p(o.x, o.y, o.zp);
    g.fillStyle = rgb(o.color); g.fillRect(Math.round(cx - 0.5), Math.round(cy - 0.5), 1, 1);
    return;
  }
  const ca = Math.cos(o.ang), sa = Math.sin(o.ang), body = boxPts(o.x, o.y, ca, sa, o.len, o.wid);
  if (o.metro) {
    drawBox(g, P, boxPts(o.rx, o.ry, Math.cos(o.rang), Math.sin(o.rang), ART.rear, o.wid), 0, 3.2, METRO_TOP, METRO_SIDE);
    drawBox(g, P, boxPts(o.head.x, o.head.y, ca, sa, ART.front, o.wid), 0, 3.2, METRO_TOP, METRO_SIDE);
  } else if (o.rt) drawBox(g, P, body, 0, o.alto, o.librea.franjas[0], o.librea.cuerpo);  // de lejos: el color de la ruta
  else if (o.bus) drawBox(g, P, body, 0, 3.2, [214, 216, 222], [232, 234, 238]);
  else drawBox(g, P, body, 0, 1.3, o.color, o.color);
}
const visList = [], visPool = [];
function pushVis(o, bb, d) {
  const i = visList.length;
  let item = visPool[i];
  if (!item) visPool[i] = item = { o: null, bb: null, d: 0 };
  item.o = o; item.bb = bb; item.d = d;
  visList.push(item);
}
function drawEventoBurbuja(g, sx, sy, ev) {
  const tremor = ev.burbuja === "pelea" && animOn ? Math.sin((ev.t || 0) * 28) * 1.2 * dpr : 0;
  const w = 13 * dpr, h = 10.5 * dpr, r = 3.2 * dpr;
  const cx = sx + tremor, cy = sy - h * 0.5 - 4 * dpr;
  const x0 = cx - w * 0.5, y0 = cy - h * 0.5, x1 = cx + w * 0.5, y1 = cy + h * 0.5;
  g.beginPath();
  g.moveTo(x0 + r, y0);
  g.lineTo(x1 - r, y0);
  g.quadraticCurveTo(x1, y0, x1, y0 + r);
  g.lineTo(x1, y1 - r);
  g.quadraticCurveTo(x1, y1, x1 - r, y1);
  g.lineTo(cx + 2.2 * dpr, y1);
  g.lineTo(cx, y1 + 3.4 * dpr);
  g.lineTo(cx - 2.2 * dpr, y1);
  g.lineTo(x0 + r, y1);
  g.quadraticCurveTo(x0, y1, x0, y1 - r);
  g.lineTo(x0, y0 + r);
  g.quadraticCurveTo(x0, y0, x0 + r, y0);
  g.closePath();
  g.fillStyle = "#f4f1e8";
  g.fill();
  g.lineWidth = 1.4 * dpr;
  g.strokeStyle = "#1e1c24";
  g.stroke();

  if (ev.burbuja === "nota") {
    g.fillStyle = "#2b59c3";
    g.strokeStyle = "#2b59c3";
    g.lineWidth = 1.4 * dpr;
    g.beginPath();
    g.ellipse(cx - 1.4 * dpr, cy + 1.8 * dpr, 1.8 * dpr, 1.3 * dpr, -0.35, 0, Math.PI * 2);
    g.fill();
    g.beginPath();
    g.moveTo(cx, cy + 1.6 * dpr);
    g.lineTo(cx, cy - 2.8 * dpr);
    g.lineTo(cx + 2.8 * dpr, cy - 1.8 * dpr);
    g.stroke();
  } else if (ev.burbuja === "pelea") {
    g.fillStyle = "#d93829";
    g.fillRect(cx - 0.85 * dpr, cy - 3.1 * dpr, 1.7 * dpr, 3.8 * dpr);
    g.beginPath();
    g.arc(cx, cy + 2.2 * dpr, 0.95 * dpr, 0, Math.PI * 2);
    g.fill();
  } else {
    g.fillStyle = "#2a7b4c";
    for (let k = -1; k <= 1; k++) {
      g.beginPath();
      g.arc(cx + k * 2.8 * dpr, cy, 1.05 * dpr, 0, Math.PI * 2);
      g.fill();
    }
  }
}
function drawMover(g, P, o) {
  const Q = lift(P, o.z || 0);
  o.adorno ? o.adorno.draw(g, Q, o)
    : o.persona ? drawYo(g, Q, o)
    : o.poste ? drawPoste(g, Q, o)
    : o.car ? drawCar(g, Q, o)
    : o.bike ? drawBike(g, Q, o)
    : o.ambulante ? drawAmbulante(g, Q, o)
    : o.walker ? drawWalker(g, Q, o)
    : o.ball ? drawBall(g, Q, o)
    : o.surfer ? drawSurfer(g, Q, o)
    : o.parapente ? drawParapente(g, Q, o)
    : o.fountain ? drawFountain(g, Q, o, false)
    : drawCat(g, Q, o);
}
export function drawMovers(P) {
  const W = fx.width, H = fx.height, cssPpm = ISO_S * P.unit / dpr, tiny = cssPpm < TINY_PPM, chico = cssPpm < POSTE_PPM;
  // el recorte previo vale para el proyector de la vista (afin: p = G·(x, y) + e + h·z); con otro, no se usa
  const pre = !!P.G && P.ex === P.p(0, 0, 0)[0] && P.ey === P.p(0, 0, 0)[1];
  visList.length = 0;
  for (const f of fountains) f._vis = false;
  refrescarVivas();
  drawPublico(P);  // antes que los jugadores: esta en las gradas, detras de la cancha
  for (const arr of [cars, walkers, ambulantes, cats, surfers, parapentes, fountains, jugadores, tiny ? [] : postes, adornos]) for (const o of arr) {
    if (o.adorno ? !o.adorno.on() : !o.poste && (!viva(o) || o.fuera || (o.parapente && !enElAire(o)))) continue;  // surfistas fuera del agua y parapentes de noche
    if (pre && lejos(P, o, W, H)) continue;
    const bb = moverBox(P, o);
    if (bb[2] < 0 || bb[0] > W || bb[3] < 0 || bb[1] > H) continue;
    pushVis(o, bb, P.depth(o.x, o.y));
  }
  yo._vis = false;
  if (yo.on && yo.st) {  // la persona que se maneja: una mas en la lista, para que la tapen los edificios
    const bb = moverBox(P, yo);
    if (!(bb[2] < 0 || bb[0] > W || bb[3] < 0 || bb[1] > H)) pushVis(yo, bb, P.depth(yo.x, yo.y));
  }
  visList.sort((a, b) => b.d - a.d);  // de atras hacia adelante, como el render
  if (tiny) {
    for (let i = 0; i < visList.length; i++) {
      const { o, d } = visList[i];
      if (o.est && estTapa(P, o)) continue;
      const h = hiddenTiny(P, o, d);
      if (o.car) { o._hP = P; o._h = h; }  // de noche drawBeams pregunta lo mismo, con este mismo proyector
      if (!h) drawTiny(fctx, lift(P, o.z || 0), o);
    }
    return;
  }
  for (let i = 0; i < visList.length; i++) {
    const { o, bb, d } = visList[i];
    if (o.est && estTapa(P, o)) continue;  // dentro del estadio: lo tapan las gradas o el techo
    if (o.poste && chico) { if (!hiddenTiny(P, o, d)) drawPosteChico(fctx, lift(P, o.z || 0), o); continue; }
    // zoom medio/general: peatones y gatos miden < ~6 px CSS, basta probar oclusion en un punto
    if (!o.persona && (o.walker || o.cat) && cssPpm < 3.5) {
      if (!hiddenTiny(P, o, d)) drawMover(fctx, P, o);
      continue;
    }
    const occ = occluders(P, o, bb, d);
    if (o.fountain || o.persona) { o._vis = true; o._bb = bb; o._occ = occ; }  // de noche drawBeams la vuelve a dibujar con luz
    if (occ.length) drawOccluded(P, bb, occ, g => drawMover(g, P, o));
    else drawMover(fctx, P, o);
  }
  if (cssPpm >= 2.0 && eventos.length) {
    const pad = 24 * dpr;
    for (let i = 0; i < eventos.length; i++) {
      const ev = eventos[i];
      if (!viva(ev)) continue;
      const [sx, sy] = P.p(ev.x, ev.y, (ev.z || 0) + (ev.zp || 2.3));
      if (sx < -pad || sx > W + pad || sy < -pad || sy > H + pad) continue;
      if (hiddenTiny(P, ev, P.depth(ev.x, ev.y))) continue;
      drawEventoBurbuja(fctx, sx, sy, ev);
    }
  }
}

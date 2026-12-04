// Geometria, la rejilla del mundo y las siluetas con que se borra lo que queda detras de un edificio o un arbol. Ver docs/visor.md.
import { ISO_S } from "./estado.js";
import { TERR } from "./terreno.js";
import { fctx, fx } from "./lienzos.js";
import { inPoly } from "./util.js";

// ---- geometria ----
export const area2 = p => { let a = 0; for (let i = 0, n = p.length, j = n - 2; i < n; j = i, i += 2) a += p[j] * p[i + 1] - p[i] * p[j + 1]; return a; };
// el rayo de vista que pasa por el punto (qx,qy) a la altura zp: el mayor t (lo mas cercano a la camara)
// en que ese rayo esta dentro del prisma, o -1 si no lo toca
export function rayPrism(qx, qy, zp, pr, dx, dy) {
  const t0 = Math.max(0, (pr.z0 - zp) / 1.2), t1 = (pr.z1 - zp) / 1.2;
  if (t1 < t0) return -1;
  const ax = qx + dx * t0, ay = qy + dy * t0, bx = qx + dx * t1, by = qy + dy * t1, p = pr.p;
  if (inPoly(p, bx, by)) return t1;
  const ux = bx - ax, uy = by - ay;
  let best = -1;
  for (let i = 0, n = p.length, j = n - 2; i < n; j = i, i += 2) {
    const ex = p[i] - p[j], ey = p[i + 1] - p[j + 1], den = ux * ey - uy * ex;
    if (Math.abs(den) < 1e-12) continue;
    const wx = p[j] - ax, wy = p[j + 1] - ay;
    const u = (wx * ey - wy * ex) / den, s = (wx * uy - wy * ux) / den;
    if (u >= 0 && u <= 1 && s >= 0 && s <= 1 && u > best) best = u;
  }
  return best < 0 ? -1 : t0 + best * (t1 - t0);
}

// rejilla del mundo para encontrar rapido los edificios y arboles cerca de un punto
const CELL = 24;
let grid = [], GX0 = 0, GY0 = 0, GNX = 1, GNY = 1, stamp = 0;
const gcx = x => Math.max(0, Math.min(GNX - 1, Math.floor((x - GX0) / CELL)));
const gcy = y => Math.max(0, Math.min(GNY - 1, Math.floor((y - GY0) / CELL)));
// la rejilla se arma de nuevo con cada escena: cubre el recuadro (x0, y0)-(x1, y1) con 150 m de margen
export function armarRejilla(x0, y0, x1, y1) {
  GX0 = x0 - 150; GY0 = y0 - 150;
  GNX = Math.ceil((x1 - x0 + 300) / CELL); GNY = Math.ceil((y1 - y0 + 300) / CELL);
  grid = Array.from({ length: GNX * GNY }, () => []);
}
export function gridAdd(o, x0, y0, x1, y1) {
  for (let j = gcy(y0); j <= gcy(y1); j++) for (let i = gcx(x0); i <= gcx(x1); i++) grid[j * GNX + i].push(o);
}
export function gridQuery(x0, y0, x1, y1, fn) {
  stamp++;
  for (let j = gcy(y0); j <= gcy(y1); j++) for (let i = gcx(x0); i <= gcx(x1); i++)
    for (const o of grid[j * GNX + i]) if (o._s !== stamp) { o._s = stamp; fn(o); }
}

// ---- siluetas (para borrar lo que tapan) ----
function addPoly(g, pts) {
  let a = 0;
  const n = pts.length;
  for (let i = 0, j = n - 1; i < n; j = i++) a += pts[j][0] * pts[i][1] - pts[i][0] * pts[j][1];
  if (a < 0) {  // todas igual orientadas: con "nonzero" se suman, nunca se anulan
    g.moveTo(pts[n - 1][0], pts[n - 1][1]);
    for (let i = n - 2; i >= 0; i--) g.lineTo(pts[i][0], pts[i][1]);
  } else {
    g.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < n; i++) g.lineTo(pts[i][0], pts[i][1]);
  }
  g.closePath();
}
export function prismPts(P, pr) {
  const p = pr.p, n = p.length / 2, base = [], top = [];
  let cx = 0, cy = 0;
  for (let i = 0; i < n; i++) { base.push(P.p(p[2 * i], p[2 * i + 1], pr.z0)); cx += p[2 * i] / n; cy += p[2 * i + 1] / n; }
  const apex = pr.apex ? P.p(cx, cy, pr.z1) : null;
  if (!apex) for (let i = 0; i < n; i++) top.push(P.p(p[2 * i], p[2 * i + 1], pr.z1));
  return { base, top, apex, n };
}
function silBuilding(g, P, b) {
  for (const pr of b.prisms) {
    const { base, top, apex, n } = prismPts(P, pr);
    addPoly(g, base);
    if (!apex) addPoly(g, top);
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      addPoly(g, apex ? [base[i], base[j], apex] : [base[i], base[j], top[j], top[i]]);
    }
  }
}
// la silueta de la meseta: su contorno, menos los huecos de la quebrada, mas los tableros de los puentes.
// Se pinta con "nonzero", asi que cada anillo va orientado: igual que la meseta suma, al reves resta
let platDe = null, platRs = null, platS = null;  // se arman una vez por escena (cambian solo si cambia TERR)
export function platRings() {
  if (platDe === TERR) return platRs;
  const out = [];
  for (const t of TERR) {  // los huecos de cada zona se orientan contra su propia meseta
    const s = Math.sign(area2(t.plat));
    out.push([t.plat, false]);
    for (const r of t.holes) out.push([r.p, Math.sign(area2(r.p)) !== s]);
    for (const r of t.decks) out.push([r.p, false]);
  }
  platDe = TERR; platS = null;
  return platRs = out;
}
// Los anillos de la meseta ya proyectados (a z = 0), con su caja en pantalla: se rehacen solo cuando cambia el
// proyector, o sea una vez por cuadro y no una por cada movil de abajo. Quedan orientados en pantalla como los de
// addPoly (area positiva) para que sumen con los edificios: si el proyector voltea el plano, van al reves
function platScreen(P) {
  const rs = platRings(), G = P.G;
  let s = platS;
  if (!s) {
    let n = 0;
    for (const [r] of rs) n += r.length;
    s = platS = { xy: new Float64Array(n), bb: new Float64Array(4 * rs.length), k: [],
      inv: rs.map(([r, neg]) => (area2(r) < 0) !== neg) };
  }
  const k = s.k;
  if (k[0] === G[0] && k[1] === G[1] && k[2] === G[2] && k[3] === G[3] && k[4] === P.ex && k[5] === P.ey) return s;
  s.k = [G[0], G[1], G[2], G[3], P.ex, P.ey];
  const flip = G[0] * G[3] - G[1] * G[2] < 0, xy = s.xy, bb = s.bb, ex = P.ex, ey = P.ey;
  let o = 0;
  for (let q = 0; q < rs.length; q++) {
    const ring = rs[q][0], n = ring.length, inv = s.inv[q] !== flip;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let j = 0; j < n; j += 2) {
      const i = inv ? n - 2 - j : j;
      const x = G[0] * ring[i] + G[2] * ring[i + 1] + ex, y = G[1] * ring[i] + G[3] * ring[i + 1] + ey;
      xy[o + j] = x; xy[o + j + 1] = y;
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
    }
    bb[4 * q] = x0; bb[4 * q + 1] = y0; bb[4 * q + 2] = x1; bb[4 * q + 3] = y1;
    o += n;
  }
  return s;
}
// La silueta de la meseta, pero solo lo que importa dentro de la caja (en pantalla) de lo que se va a tapar. La
// meseta entera son ~10 000 puntos y casi todos caen lejos: armarla y rellenarla completa por cada auto de la
// Costa Verde o de la quebrada costaba ~6 ms por auto. Se saltan los anillos que no tocan la caja, y de los que
// si, cada tramo de vertices seguidos que queda entero a un mismo lado de la caja se reemplaza por su cuerda. No
// se crea ningun vertice nuevo y la cuerda queda de ese mismo lado, asi que dentro de la caja la figura es la misma
function silPlat(g, P, box) {
  const s = platScreen(P), xy = s.xy, bb = s.bb, rs = platRs;
  const x0 = box[0] - 2, y0 = box[1] - 2, x1 = box[2] + 2, y1 = box[3] + 2;  // 2 px de margen por el suavizado
  const lado = (x, y) => (x < x0 ? 1 : x > x1 ? 2 : 0) | (y < y0 ? 4 : y > y1 ? 8 : 0);
  let o = 0;
  for (let q = 0; q < rs.length; q++) {
    const a = o, n = rs[q][0].length;
    o += n;
    if (bb[4 * q] > x1 || bb[4 * q + 2] < x0 || bb[4 * q + 1] > y1 || bb[4 * q + 3] < y0) continue;
    g.moveTo(xy[a], xy[a + 1]);
    const c0 = lado(xy[a], xy[a + 1]);
    let cp = c0, cc = n > 2 ? lado(xy[a + 2], xy[a + 3]) : 0;  // el ultimo que se quedo, este, y el que sigue
    for (let j = 2; j < n; j += 2) {
      const cn = j + 2 < n ? lado(xy[a + j + 2], xy[a + j + 3]) : c0;
      if (!(cp & cc & cn)) { g.lineTo(xy[a + j], xy[a + j + 1]); cp = cc; }
      cc = cn;
    }
    g.closePath();
  }
}
export function treeBox(P, t) {
  const [cx, cy] = P.p(t.x, t.y, t.z + t.h), rx = t.r * ISO_S * P.unit + 1, ry = rx * 0.85, by = P.p(t.x, t.y, t.z)[1];
  return [cx - rx, cy - ry, cx + rx, Math.max(cy + ry, by)];
}
function silTree(g, P, t) {
  const [cx, cy] = P.p(t.x, t.y, t.z + t.h), rx = t.r * ISO_S * P.unit + 0.5, ry = rx * 0.85;
  g.moveTo(cx + rx, cy);
  g.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
  const [bx, by] = P.p(t.x, t.y, t.z), tw = Math.max(1, 0.25 * ISO_S * P.unit);
  addPoly(g, [[bx - tw, by], [bx + tw, by], [bx + tw, cy], [bx - tw, cy]]);
}
export function sbox(P, b) {
  const [x0, y0, x1, y1] = b.bb;
  let a = Infinity, c = Infinity, e = -Infinity, f = -Infinity;
  for (const [x, y] of [[x0, y0], [x1, y0], [x0, y1], [x1, y1]]) for (const z of [b.z0, b.top]) {
    const [sx, sy] = P.p(x, y, z);
    a = Math.min(a, sx); c = Math.min(c, sy); e = Math.max(e, sx); f = Math.max(f, sy);
  }
  return [a, c, e, f];
}
export const overlap = (a, b) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];

// dibuja algo en un lienzo aparte, le borra lo que tiene delante y lo pega en #fx
const mc = document.createElement("canvas");
let mg = mc.getContext("2d"), mcSmall = 0;
export function drawOccluded(P, bb, occ, draw, out = fctx) {
  const bx = Math.floor(bb[0]), by = Math.floor(bb[1]);
  const bw = Math.min(fx.width, Math.ceil(bb[2]) - bx + 1), bh = Math.min(fx.height, Math.ceil(bb[3]) - by + 1);
  if (bw <= 0 || bh <= 0) return;
  if (mc.width < bw || mc.height < bh) {
    mc.width = Math.max(mc.width, bw); mc.height = Math.max(mc.height, bh); mg = mc.getContext("2d");
    mcSmall = 0;
  } else if (bw <= 256 && bh <= 256 && (mc.width > 768 || mc.height > 768)) {
    // tras selecciones grandes, libera el backing store si solo quedan objetos chicos
    if (++mcSmall > 30) { mc.width = 256; mc.height = 256; mg = mc.getContext("2d"); mcSmall = 0; }
  } else {
    mcSmall = 0;
  }
  mg.setTransform(1, 0, 0, 1, 0, 0);
  mg.globalCompositeOperation = "source-over";
  mg.clearRect(0, 0, bw, bh);
  mg.setTransform(1, 0, 0, 1, -bx, -by);
  draw(mg);
  mg.shadowBlur = 0; mg.shadowColor = "transparent"; mg.globalAlpha = 1;
  mg.globalCompositeOperation = "destination-out";
  mg.beginPath();
  const caja = [bx, by, bx + bw, by + bh];
  for (const o of occ) o.kind === "t" ? silTree(mg, P, o) : o.kind === "plat" ? silPlat(mg, P, caja) : silBuilding(mg, P, o);
  mg.fillStyle = "#000";
  mg.fill("nonzero");
  mg.globalCompositeOperation = "source-over";
  out.drawImage(mc, 0, 0, bw, bh, bx, by, bw, bh);
}

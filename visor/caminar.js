// Caminar: una persona que se maneja por las calles, con la camara detras. Ver docs/visor.md.
import { T } from "./idioma.js";
import { lift } from "./util.js";
import { fx, fctx, NEON, filo } from "./lienzos.js";
import { dpr, ISO_S, LOW_Z, TINY_PPM, animOn, TACTIL, LIVE_MS, setLastLive, vuelo, setVuelo, shown, scene, PLAT } from "./estado.js";
import { busca } from "./buscador.js";
import { drawOccluded } from "./siluetas.js";
import { drawBike, drawWalker, isLow } from "./moviles.js";
import { onPlat } from "./terreno.js";
import { SEA_CRESTS, SEA_FAR, crest, drawSurfer, seaData, seaPeriod, surfPlace, trackCercano, waveOn } from "./mar.js";
import { bordeCercano, drawParapente } from "./parapentes.js";
import { clima } from "./clima.js";

// lo que viene de index.html (la camara, los avisos y el dialogo de ayuda): se conecta una vez, al cargar
let view, projector, screenToWorld, pointers, despegar, zoomEnds, idleSoon, tidy, redraw, anotar, aviso, avisoEl, ayuda;
export function conectarCaminar(d) {
  ({ view, projector, screenToWorld, pointers, despegar, zoomEnds, idleSoon, tidy, redraw, anotar, aviso, avisoEl, ayuda } = d);
}

// ======== caminar: una persona que se maneja por las calles ========
// PASEO es el suelo que se puede pisar: cada tramo de calle (menos los carriles del Metropolitano) o de sendero
// es un corredor, una capsula alrededor de su eje con la calzada y la vereda, recortada al edificio mas cercano
// de su nivel y al recuadro de cada zona. La persona anda suelta dentro de la union de todos.
// - Ancla: el corredor de eje mas cercano que la contiene; da la altura y el nombre. Solo se pasa a corredores
//   unidos por un nodo cercano, o de lado si estan casi a nivel: un puente y la calle de abajo no se tocan,
//   y el desnivel se gana por la rampa (bajadas, Costa Verde, zanjon).
// - Guia: si lo pedido va a menos de 60 grados del eje, camina por la bisectriz de ambos sin salirse del carril;
//   en un cruce gana el eje mejor alineado, y si a pocos metros nace una bocacalle mejor, va hacia ella.
// - Contra el borde resbala; si resbalar la aparta demasiado de lo pedido, se detiene. Los metros en contra
//   de lo pedido tienen tope, para que no quede yendo y viniendo.
// Salio de un torneo de prototipos contra una bateria de rutas y reglas (no atravesar edificios, no saltar de
// nivel, no salir del recuadro, igual con cualquier dt).
const PASEO = (() => {
  const MARGEN = 3.05, VEREDA = 2, R_SEND = 1, R_SEND_MAX = 2, AIRE = 0.1, PLANO = 0.4, SALTO = 0.4, SUB = 0.5, CEL = 16, HOLG = 1.2;
  const GUIA = 0.5, APEGO = 0.15, ANT = 4, ATRAS = -0.5, LEJOS = 0.25, COSMIN = 0.2, HIST = 0.3, FRANJA = 0.5, MINK = 0.2, EPS = 0.01, TOPE = 1.5, DESC = 0.1, VZ = 30;

  function build(sc, bici = false) {
    const cajas = (sc.bboxes || [sc.bbox]).map(b => [b[0] + MARGEN, b[1] + MARGEN, b[2] - MARGEN, b[3] - MARGEN]);
    const AX = [], AY = [], BX = [], BY = [], ZA = [], ZB = [], NA = [], NB = [], NM = [], ZO = [], RB = [];
    const ids = new Map(), names = [""], nameId = new Map([["", 0]]);
    let nn = 0;
    const nodo = (x, y) => { const k = x + "," + y; let i = ids.get(k); if (i === undefined) { i = nn++; ids.set(k, i); } return i; };
    const pon = (o, rb) => {
      const p = o.p, z = o.z; let ni = 0;
      if (rb !== R_SEND && o.n) { ni = nameId.get(o.n); if (ni === undefined) { ni = names.length; names.push(o.n); nameId.set(o.n, ni); } }
      for (let i = 0; i + 3 < p.length; i += 2) {
        let x0 = p[i], y0 = p[i + 1], x1 = p[i + 2], y1 = p[i + 3];
        const za = z ? z[i >> 1] : 0, zb = z ? z[(i >> 1) + 1] : 0, dx = x1 - x0, dy = y1 - y0, mx = (x0 + x1) / 2, my = (y0 + y1) / 2;
        let zo = 0, cd = Infinity;                 // zona: la caja que contiene (o la mas cercana a) el punto medio
        for (let k = 0; k < cajas.length; k++) { const b = cajas[k], d = Math.max(b[0] - mx, mx - b[2], b[1] - my, my - b[3]); if (d < cd) { cd = d; zo = k; } }
        const c = cajas[zo], P = [-dx, dx, -dy, dy], Q = [x0 - c[0], c[2] - x0, y0 - c[1], c[3] - y0];
        let t0 = 0, t1 = 1;                        // recorte de Liang-Barsky contra la caja encogida
        for (let k = 0; k < 4; k++) {
          if (P[k] === 0) { if (Q[k] < 0) t0 = 2; }
          else { const r = Q[k] / P[k]; if (P[k] < 0) { if (r > t0) t0 = r; } else if (r < t1) t1 = r; }
        }
        if (t0 >= t1) continue;
        if (t1 < 1) { x1 = x0 + dx * t1; y1 = y0 + dy * t1; }
        if (t0 > 0) { x0 += dx * t0; y0 += dy * t0; }
        if (Math.hypot(x1 - x0, y1 - y0) < 1e-6) continue;
        AX.push(x0); AY.push(y0); BX.push(x1); BY.push(y1); ZA.push(za + (zb - za) * t0); ZB.push(za + (zb - za) * t1);
        NA.push(nodo(x0, y0)); NB.push(nodo(x1, y1)); NM.push(ni); ZO.push(zo); RB.push(rb);
      }
    };
    for (const r of sc.roads) if (r.hw !== "busway" && (!bici || r.hw !== "motorway")) pon(r, r.w / 2);
    for (const w of sc.walks) {
      if (bici && w.hw === "steps") continue;
      pon(w, bici && w.hw === "cycleway" ? 1.5 : R_SEND);
    }
    const n = AX.length, F = Float64Array, I = Int32Array;
    const M = {
      n, names, cajas, ax: F.from(AX), ay: F.from(AY), bx: F.from(BX), by: F.from(BY), za: F.from(ZA), zb: F.from(ZB),
      na: I.from(NA), nb: I.from(NB), nm: I.from(NM), zo: Uint8Array.from(ZO), r: new F(n), len: new F(n), ux: new F(n), uy: new F(n),
      ps: 0, pt: 0, pl: false, lado: false, kx: 0, ky: 0, dx: 0, dy: 0, qx: 0, qy: 0, fil: 0, fx: 0, fy: 0,                  // salida de sonda()
    };
    const gr = new I(nn + 1);
    for (let s = 0; s < n; s++) {
      const dx = M.bx[s] - M.ax[s], dy = M.by[s] - M.ay[s], l = Math.hypot(dx, dy);
      M.len[s] = l; M.ux[s] = dx / l; M.uy[s] = dy / l; gr[M.na[s] + 1]++; gr[M.nb[s] + 1]++;
    }
    for (let i = 0; i < nn; i++) gr[i + 1] += gr[i];
    const ady = new I(2 * n), pos = gr.slice(0, nn);
    for (let s = 0; s < n; s++) { ady[pos[M.na[s]]++] = s; ady[pos[M.nb[s]]++] = s; }
    M.ini = gr; M.ady = ady;
    // rejilla (CSR): lista(f) llama f(i, x0, y0, x1, y1) por cada caja; devuelve [inicio por celda, indices]
    let gx = Infinity, gy = Infinity, hx = -Infinity, hy = -Infinity;
    for (const c of cajas) { gx = Math.min(gx, c[0]); gy = Math.min(gy, c[1]); hx = Math.max(hx, c[2]); hy = Math.max(hy, c[3]); }
    gx -= 3 * CEL; gy -= 3 * CEL;
    const W = Math.floor((hx - gx) / CEL) + 4, H = Math.floor((hy - gy) / CEL) + 4, cel = v => Math.max(0, Math.floor(v / CEL));
    const rejilla = lista => {
      const cnt = new I(W * H + 1);
      const cada = g => lista((i, x0, y0, x1, y1) => {
        const cx1 = Math.min(W - 1, cel(x1 - gx)), cy1 = Math.min(H - 1, cel(y1 - gy));
        for (let cy = cel(y0 - gy); cy <= cy1; cy++) for (let cx = cel(x0 - gx); cx <= cx1; cx++) g(cy * W + cx, i);
      });
      cada(c => { cnt[c + 1]++; });
      for (let i = 0; i < W * H; i++) cnt[i + 1] += cnt[i];
      const out = new I(cnt[W * H]), p2 = cnt.slice(0, W * H);
      cada((c, i) => { out[p2[c]++] = i; });
      return [cnt, out];
    };
    const cajaSeg = (s, pad, f) => f(s, Math.min(M.ax[s], M.bx[s]) - pad, Math.min(M.ay[s], M.by[s]) - pad, Math.max(M.ax[s], M.bx[s]) + pad, Math.max(M.ay[s], M.by[s]) + pad);
    // radio de cada capsula: hasta el edificio del mismo nivel mas cercano (menos AIRE), entre la calzada y calzada + vereda
    const B = sc.buildings, nb = B.length, bb = new F(4 * nb);
    for (let i = 0; i < nb; i++) {
      const p = B[i].p; let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (let k = 0; k < p.length; k += 2) { if (p[k] < x0) x0 = p[k]; if (p[k] > x1) x1 = p[k]; if (p[k + 1] < y0) y0 = p[k + 1]; if (p[k + 1] > y1) y1 = p[k + 1]; }
      bb[4 * i] = x0; bb[4 * i + 1] = y0; bb[4 * i + 2] = x1; bb[4 * i + 3] = y1;
    }
    const [bi, bl] = rejilla(f => { for (let i = 0; i < nb; i++) f(i, bb[4 * i], bb[4 * i + 1], bb[4 * i + 2], bb[4 * i + 3]); });
    const visto = new I(nb).fill(-1);
    const d2ps = (px, py, x0, y0, x1, y1) => {     // distancia^2 de un punto a un segmento
      const dx = x1 - x0, dy = y1 - y0, l2 = dx * dx + dy * dy;
      let t = l2 > 0 ? ((px - x0) * dx + (py - y0) * dy) / l2 : 0; t = t < 0 ? 0 : t > 1 ? 1 : t;
      const ex = x0 + dx * t - px, ey = y0 + dy * t - py; return ex * ex + ey * ey;
    };
    for (let s = 0; s < n; s++) {
      const rb = RB[s], rmax = rb === R_SEND ? R_SEND_MAX : rb + VEREDA, lim = rmax + AIRE;
      const x0 = M.ax[s], y0 = M.ay[s], x1 = M.bx[s], y1 = M.by[s], zlo = Math.min(M.za[s], M.zb[s]) - 2.6, zhi = Math.max(M.za[s], M.zb[s]) + 2.6;
      let d2 = lim * lim;
      cajaSeg(s, lim, (_, sx0, sy0, sx1, sy1) => {
        for (let cy = cel(sy0 - gy); cy <= cel(sy1 - gy) && d2 > 0; cy++) for (let cx = cel(sx0 - gx); cx <= cel(sx1 - gx) && d2 > 0; cx++) {
          const c = cy * W + cx; if (c >= W * H) continue;
          for (let k = bi[c]; k < bi[c + 1]; k++) {
            const b = bl[k]; if (visto[b] === s) continue; visto[b] = s;
            if (bb[4 * b] > sx1 || bb[4 * b + 2] < sx0 || bb[4 * b + 1] > sy1 || bb[4 * b + 3] < sy0) continue;
            const bz = typeof B[b].z === "number" ? B[b].z : 0; if (bz < zlo || bz > zhi) continue;
            const p = B[b].p; let dentro = false;
            for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) {
              const cx0 = p[j], cy0 = p[j + 1], cx1 = p[i], cy1 = p[i + 1];
              if ((cy1 > y0) !== (cy0 > y0) && x0 < (cx0 - cx1) * (y0 - cy1) / (cy0 - cy1) + cx1) dentro = !dentro;
              const o1 = (x1 - x0) * (cy0 - y0) - (y1 - y0) * (cx0 - x0), o2 = (x1 - x0) * (cy1 - y0) - (y1 - y0) * (cx1 - x0);
              const o3 = (cx1 - cx0) * (y0 - cy0) - (cy1 - cy0) * (x0 - cx0), o4 = (cx1 - cx0) * (y1 - cy0) - (cy1 - cy0) * (x1 - cx0);
              if (o1 * o2 < 0 && o3 * o4 < 0) { d2 = 0; break; }        // el eje cruza la pared
              const d = Math.min(d2ps(x0, y0, cx0, cy0, cx1, cy1), d2ps(x1, y1, cx0, cy0, cx1, cy1), d2ps(cx0, cy0, x0, y0, x1, y1));
              if (d < d2) d2 = d;
            }
            if (dentro) d2 = 0;
          }
        }
      });
      M.r[s] = Math.max(rb, Math.min(rmax, Math.sqrt(d2) - AIRE));
    }
    const g = rejilla(f => { for (let s = 0; s < n; s++) cajaSeg(s, M.r[s] + HOLG, f); });
    M.gx = gx; M.gy = gy; M.gw = W; M.gh = H; M.gi = g[0]; M.gl = g[1];
    return M;
  }
  // nodo comun de dos segmentos (o -1)
  const comun = (M, a, c) => (M.na[c] === M.na[a] || M.na[c] === M.nb[a] ? M.na[c] : M.nb[c] === M.na[a] || M.nb[c] === M.nb[a] ? M.nb[c] : -1);
  // Mira el punto (x, y) contra las capsulas compatibles con el ancla a (z de referencia za, parametro ta).
  // Si alguna lo contiene deja en M.ps / M.pt la de eje mas cercano y devuelve true; si no, deja en M.qx, M.qy el punto
  // mas cercano de esas capsulas y devuelve false.
  function sonda(M, a, za, ta, x, y) {
    const cx = Math.floor((x - M.gx) / CEL), cy = Math.floor((y - M.gy) / CEL); if (!(cx >= 0 && cy >= 0 && cx < M.gw && cy < M.gh)) { M.qx = NaN; return false; }
    const c = cy * M.gw + cx; let bd = Infinity, bs = -1, bt = 0, be = Infinity, bl = false;
    for (let k = M.gi[c]; k < M.gi[c + 1]; k++) {
      const s = M.gl[k], l = M.len[s], r = M.r[s];
      let t = (x - M.ax[s]) * M.ux[s] + (y - M.ay[s]) * M.uy[s]; t = t < 0 ? 0 : t > l ? l : t;
      const px = M.ax[s] + M.ux[s] * t, py = M.ay[s] + M.uy[s] * t, d = Math.hypot(x - px, y - py);
      if (d - r > be || (d > r && bs >= 0)) continue;
      if (M.fil) { let u = (M.fx - M.ax[s]) * M.ux[s] + (M.fy - M.ay[s]) * M.uy[s]; u = u < 0 ? 0 : u > l ? l : u; if (Math.hypot(M.fx - M.ax[s] - M.ux[s] * u, M.fy - M.ay[s] - M.uy[s] * u) > r) continue; }
      let lado = false;
      if (s !== a) {                                 // unida por un nodo cerca del punto, o de lado y casi a nivel
        const nd = comun(M, a, s);
        lado = nd < 0 || (nd === M.na[a] ? ta : M.len[a] - ta) + (nd === M.na[s] ? t : l - t) > M.r[a] + r + 2;
        if (lado && Math.abs(M.za[s] + (M.zb[s] - M.za[s]) * t / l - za) > PLANO) continue;
      }
      if (d <= r) { const dd = s === a ? d - HIST : d; if (dd < bd) { bd = dd; bs = s; bt = t; bl = lado; } }
      else { be = d - r; const f = (r - EPS) / d; M.qx = px + (x - px) * f; M.qy = py + (y - py) * f; }
    }
    if (bs < 0) { if (be === Infinity) M.qx = NaN; return false; }
    M.ps = bs; M.pt = bt; M.pl = bl; return true;
  }
  function coloca(M, st, x, y) {                    // fija la posicion y el ancla que dejo sonda()
    const s = M.ps;
    st.x = x; st.y = y; st.s = s; st.t = M.pt; st.za = M.za[s] + (M.zb[s] - M.za[s]) * M.pt / M.len[s]; st.name = M.names[M.nm[s]]; if (M.pl) M.lado = true;
  }

  function spawn(M, x, y, z = null, rmax = 80) {
    if (!(rmax >= 0)) rmax = 80;
    if (!(isFinite(x) && isFinite(y))) return null;
    const lim = v => (v < 0 ? 0 : v), conZ = typeof z === "number" && isFinite(z);
    const cx0 = lim(Math.floor((x - rmax - M.gx) / CEL)), cx1 = Math.min(M.gw - 1, Math.floor((x + rmax - M.gx) / CEL));
    const cy0 = lim(Math.floor((y - rmax - M.gy) / CEL)), cy1 = Math.min(M.gh - 1, Math.floor((y + rmax - M.gy) / CEL));
    let be = Infinity, bd = Infinity, bs = -1, bt = 0, bn = false;
    for (let cy = cy0; cy <= cy1; cy++) for (let cx = cx0; cx <= cx1; cx++) {
      const c = cy * M.gw + cx;
      for (let k = M.gi[c]; k < M.gi[c + 1]; k++) {
        const s = M.gl[k], l = M.len[s];
        let t0 = 0, t1 = l;
        if (conZ) {                                 // solo la parte del segmento con |z de la red - z| <= 2.5
          const a = M.za[s], dz = M.zb[s] - a;
          if (dz === 0) { if (Math.abs(a - z) > 2.5) continue; }
          else {
            const u0 = (z - 2.5 - a) / dz * l, u1 = (z + 2.5 - a) / dz * l;
            t0 = Math.max(0, Math.min(u0, u1)); t1 = Math.min(l, Math.max(u0, u1));
            if (t0 > t1) continue;
          }
        }
        const u = (x - M.ax[s]) * M.ux[s] + (y - M.ay[s]) * M.uy[s], t = u < t0 ? t0 : u > t1 ? t1 : u;
        const d = Math.hypot(M.ax[s] + M.ux[s] * t - x, M.ay[s] + M.uy[s] * t - y), e = lim(d - M.r[s]);
        if (e < be || (e === be && d < bd)) { be = e; bd = d; bs = s; bt = t; bn = (t0 > 0 && u < t0) || (t1 < l && u > t1); }
      }
    }
    if (bs < 0 || be > rmax) return null;
    const px = M.ax[bs] + M.ux[bs] * bt, py = M.ay[bs] + M.uy[bs] * bt, c = M.cajas[M.zo[bs]];
    let f = bn ? 0 : bd > M.r[bs] ? (M.r[bs] - EPS) / bd : 1;      // en el borde de nivel nace sobre el eje
    let qx = px + (x - px) * f, qy = py + (y - py) * f;
    qx = qx < c[0] ? c[0] : qx > c[2] ? c[2] : qx; qy = qy < c[1] ? c[1] : qy > c[3] ? c[3] : qy;
    const st = { x: 0, y: 0, z: 0, za: 0, vx: 0, vy: 0, moving: false, name: "", s: bs, t: bt, g: -1, c: 0, kx: 0, ky: 0, ex: 0, ey: 0 };
    M.ps = bs; M.pt = bt;
    if (f > 0 && !sonda(M, bs, M.za[bs] + (M.zb[bs] - M.za[bs]) * bt / M.len[bs], bt, qx, qy)) { qx = px; qy = py; M.ps = bs; M.pt = bt; }
    if (conZ && Math.abs(M.za[M.ps] + (M.zb[M.ps] - M.za[M.ps]) * M.pt / M.len[M.ps] - z) > 2.5) { M.ps = bs; M.pt = bt; }   // el ancla no sale de la banda pedida
    coloca(M, st, qx, qy); st.z = st.za;
    return st;
  }

  // Hacia donde caminar con la direccion pedida (ux, uy): deja el rumbo en M.dx, M.dy.
  function rumbo(M, st, ux, uy) {
    const a = st.s, x = st.x, y = st.y, c = Math.floor((y - M.gy) / CEL) * M.gw + Math.floor((x - M.gx) / CEL);
    let bs = -1, bv = GUIA, bx = ux, by = uy, aire = -1, nx = 0, ny = 0;
    for (let k = M.gi[c]; k < M.gi[c + 1]; k++) {  // guia directa: el eje mejor alineado entre las capsulas donde esta
      const s = M.gl[k], l = M.len[s], al = ux * M.ux[s] + uy * M.uy[s], sg = al < 0 ? -1 : 1;
      if (al * sg < GUIA) continue;
      const u = (x - M.ax[s]) * M.ux[s] + (y - M.ay[s]) * M.uy[s];
      if (sg > 0 ? u >= l : u <= 0) continue;      // ya paso la punta hacia la que iria
      const t = u < 0 ? 0 : u > l ? l : u, ex = x - M.ax[s] - M.ux[s] * t, ey = y - M.ay[s] - M.uy[s] * t, d = Math.hypot(ex, ey);
      if (d > M.r[s]) continue;
      if (s !== a && comun(M, a, s) < 0 && Math.abs(M.za[s] + (M.zb[s] - M.za[s]) * t / l - st.za) > PLANO) continue;
      if (M.r[s] - d > aire) { aire = M.r[s] - d; if (d > EPS) { nx = ex / d; ny = ey / d; } else nx = ny = 0; }
      const v = al * sg + (s === st.g ? APEGO : 0);
      if (v > bv) { bv = v; bs = s; bx = M.ux[s] * sg; by = M.uy[s] * sg; }
    }
    if (bs >= 0) {                                 // bisectriz de eje y tecla; en la orilla del carril guiado no se sale
      bx += ux; by += uy;
      const o = bx * nx + by * ny;
      if (aire < FRANJA && o > 0) { const f = o * (1 - aire / FRANJA); bx -= nx * f; by -= ny * f; }
      const l = Math.hypot(bx, by); bx /= l; by /= l;
    }
    let lejos = false;
    if (bv < 1 - LEJOS) for (let e = 0; e < 2; e++) {   // bocacalle cercana por el eje del ancla, mejor alineada que la guia
      let s = a, nd = e ? M.nb[a] : M.na[a], dist = e ? M.len[a] - st.t : st.t, s1 = -1, g1 = 1;
      const d0 = dist, px = x - (e ? M.bx[a] : M.ax[a]), py = y - (e ? M.by[a] : M.ay[a]), m = Math.hypot(px, py) + 1;
      const fr = (e ? 1 : -1) * (ux * M.ux[a] + uy * M.uy[a]);
      if (fr < ATRAS && d0 > M.r[a] + 1) continue;        // no desanda la calle en contra de lo pedido (salvo junto al nodo)
      for (let h = 0; h < 6 && dist <= ANT + 12; h++) {
        let sig = -1;
        for (let k = M.ini[nd]; k < M.ini[nd + 1]; k++) {
          const j = M.ady[k]; if (j === s) continue;
          sig = j;
          const sg = M.na[j] === nd ? 1 : -1, v = (ux * M.ux[j] + uy * M.uy[j]) * sg - LEJOS;
          if (v <= bv || dist > M.r[j] + ANT) continue;
          let t = (x - M.ax[j]) * M.ux[j] + (y - M.ay[j]) * M.uy[j]; t = t < 0 ? 0 : t > M.len[j] ? M.len[j] : t;
          if (Math.hypot(x - M.ax[j] - M.ux[j] * t, y - M.ay[j] - M.uy[j] * t) <= M.r[j]) continue;   // ya esta en ella
          let cx = e ? M.ux[a] : -M.ux[a], cy = e ? M.uy[a] : -M.uy[a], carga = true;
          if (d0 <= M.r[a] + 1) {                   // junto al nodo: a un punto pasado el nodo, de la bocacalle o del tramo que lleva a ella
            const q = h ? s1 : j, qg = h ? g1 : sg;
            cx = M.ux[q] * qg * m - px; cy = M.uy[q] * qg * m - py; carga = h > 0;
            const l = Math.hypot(cx, cy); cx /= l; cy /= l;
          }
          if (carga) {                              // por el eje, cargado a la tecla
            if (ux * cx + uy * cy < ATRAS) { if (!h) continue; cx = M.ux[s1] * g1; cy = M.uy[s1] * g1; if (ux * cx + uy * cy < ATRAS) continue; }
            cx += ux; cy += uy;
          }
          const cl = Math.hypot(cx, cy); cx /= cl; cy /= cl;
          if (ux * cx + uy * cy < MINK) continue;   // nunca en contra de lo pedido
          bv = v; lejos = true; bx = cx; by = cy;
        }
        if (M.ini[nd + 1] - M.ini[nd] !== 2 || sig < 0) break;
        s = sig; if (!h) { s1 = s; g1 = M.na[s] === nd ? 1 : -1; }
        dist += M.len[s]; nd = M.na[s] === nd ? M.nb[s] : M.na[s];
      }
    }
    if (!lejos) st.g = bs;
    M.dx = bx; M.dy = by;
  }

  // un tramo de largo h; devuelve false si no pudo moverse
  function tramo(M, st, ux, uy, h) {
    rumbo(M, st, ux, uy);
    const wx = M.dx, wy = M.dy;             // si el rumbo guiado no sale, prueba la direccion pedida tal cual
    if (avanza(M, st, wx, wy, h) || ((wx !== ux || wy !== uy) && avanza(M, st, ux, uy, h))) return true;
    const a = st.s, al = ux * M.ux[a] + uy * M.uy[a], sg = al < 0 ? -1 : 1;   // atascado: por el eje del ancla, si la tecla empuja algo
    if (al * sg < COSMIN) return false;
    const x0 = st.x, y0 = st.y, t0 = st.t, z0 = st.za, n0 = st.name, l0 = M.lado;
    if (avanza(M, st, M.ux[a] * sg, M.uy[a] * sg, h) && (st.x - x0) * ux + (st.y - y0) * uy > 0.05 * h) return true;
    st.x = x0; st.y = y0; st.s = a; st.t = t0; st.za = z0; st.name = n0; M.lado = l0;   // solo si de verdad avanza hacia lo pedido
    return false;
  }
  function avanza(M, st, wx, wy, h) {
    const x0 = st.x, y0 = st.y, a = st.s, za = st.za, ta = st.t, c = M.cajas[M.zo[a]];
    let tope = false;
    const caja = (v, i) => (v < c[i] ? (tope = true, c[i]) : v > c[i + 2] ? (tope = true, c[i + 2]) : v);
    const tx = caja(x0 + wx * h, 0), ty = caja(y0 + wy * h, 1);
    let x = tx, y = ty, ok = sonda(M, a, za, ta, x, y);
    // pared: desliza hacia el punto mas cercano de la red y estira el deslizamiento al paso completo; si ese punto
    // queda al otro lado de un rincon concavo, repite mirando solo las capsulas donde ya esta (M.fil)
    for (let f = 0; f < 2 && !ok; f++) {
      M.fil = f; M.fx = x0; M.fy = y0;
      sonda(M, a, za, ta, tx, ty); M.fil = 0;
      const qx = M.qx, qy = M.qy, dx = qx - x0, dy = qy - y0, l = Math.hypot(dx, dy);
      if (!(l >= 0.1 * h) || dx * wx + dy * wy < COSMIN * l) continue;
      x = caja(x0 + dx * h / l, 0); y = caja(y0 + dy * h / l, 1);
      if (ok = sonda(M, a, za, ta, x, y)) break;
      x = M.qx; y = M.qy;
      const ex = x - x0, ey = y - y0, l2 = Math.hypot(ex, ey);
      if (!(l2 <= h) || ex * wx + ey * wy < COSMIN * l2) { if (l > h) continue; x = qx; y = qy; }
      ok = sonda(M, a, za, ta, x, y);
    }
    if (!ok || (x === x0 && y === y0)) return false;
    if (tope && (x - x0) * M.kx + (y - y0) * M.ky < COSMIN * Math.hypot(x - x0, y - y0)) return false;   // borde del mapa: es una pared
    coloca(M, st, x, y);
    return true;
  }

  function step(M, st, ix, iy, dt, speed) {
    const x0 = st.x, y0 = st.y, za0 = st.za, m0 = Math.hypot(ix, iy);
    if (m0 > 1e-9 && isFinite(m0) && dt > 0 && speed > 0) {
      const rem = speed * dt * (m0 > 1 ? 1 : m0), n = Math.ceil(rem / SUB), ux = ix / m0, uy = iy / m0;
      M.lado = false; M.kx = ux; M.ky = uy;                               // se paso de lado (sin nodo cercano) en este paso
      if (st.kx * ux + st.ky * uy < 0.9) st.c = st.ex = st.ey = 0;        // tecla nueva: cuenta nueva de metros en contra
      st.kx = ux; st.ky = uy;
      for (let k = 0; k < n; k++) {
        const xa = st.x, ya = st.y, sa = st.s, ta = st.t, zz = st.za, nn = st.name;
        if (!tramo(M, st, ux, uy, rem / n)) break;
        // en contra de la tecla: con tope y sin media vuelta (corta ciclos); de lado solo casi a nivel (el desnivel va por la rampa)
        const ex = st.x - xa, ey = st.y - ya, b = -ex * ux - ey * uy;
        if ((b > 0 && (st.c + b > TOPE || ex * st.ex + ey * st.ey < 0)) || (M.lado && Math.abs(st.za - za0) > SALTO)) {
          st.x = xa; st.y = ya; st.s = sa; st.t = ta; st.za = zz; st.name = nn; break;
        }
        st.c = Math.max(0, st.c + (b > 0 ? b : DESC * b)); st.ex = ex; st.ey = ey;
      }
    } else st.c = st.ex = st.ey = 0;
    const dz = st.za - st.z, lim = VZ * dt; st.z += dz > lim ? lim : dz < -lim ? -lim : dz;
    st.vx = (st.x - x0) / dt; st.vy = (st.y - y0) / dt;
    st.moving = st.x !== x0 || st.y !== y0;
  }

  return { name: "corredor+ (punto libre en capsulas, sintesis)", build, spawn, step };
})();
export const yo = { persona: true, walker: true, modo: "pie", on: false, st: null, M: null, Mbici: null,
             x: 0, y: 0, z: 0, zp: 0.9, len: 0.5, big: 2.3, rBox: 3.4, topBox: 5.2, guiaOff: 1.8 * 2.3,
             ang: 0, bank: 0, phase: 0, wait: 1, shirt: [226, 64, 60], pants: [34, 40, 66], skin: [226, 176, 136],
             _vis: false, _bb: null, _occ: null };
export const teclas = new Set();  // las flechas que estan apretadas
let corre = false, palanca = null, mandoFijo = null, yoT = 0, yoIba = false, yoLimpia = 0, yoVuelo = null;
export function setCorre(v) { corre = v; }
export function setPalanca(p) { palanca = p; }
export function setMandoFijo(m) { mandoFijo = m; }
const FLECHA = { arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, -1], arrowdown: [0, 1] };
export const sueltaTeclas = () => { teclas.clear(); corre = false; };
// lo que pide el mando, en pantalla: [dx, dy, corre] con modulo 0..1 (la palanca es analogica; las flechas, todo o nada)
function mando() {
  if (mandoFijo) return mandoFijo;
  if (teclas.size && (ayuda.open || busca.open)) sueltaTeclas();  // con un dialogo abierto las flechas son suyas
  if (palanca) return [palanca[0], palanca[1], false];
  let x = 0, y = 0;
  for (const k of teclas) { x += FLECHA[k][0]; y += FLECHA[k][1]; }
  const m = Math.hypot(x, y);
  return m ? [x / m, y / m, corre] : [0, 0, false];
}
// donde cae en el suelo (z = 0) el centro de la pantalla para que un punto a la altura z quede en el medio
const centroPara = (x, y, z) => { const [dx, dy] = projector().dir; return [x - dx * z / 1.2, y - dy * z / 1.2]; };
// pone a la persona en la red mas cercana al centro de la pantalla (o cerca de prev si se cambia de modo)
function ubicarRed(M, prev = null) {
  const P = projector(), [dx, dy] = P.dir, cx = fx.width / 2, cy = fx.height / 2;
  if (prev) {
    const st = PASEO.spawn(M, prev.x, prev.y, prev.z, 60);
    if (st) return st;
  }
  let best = null;
  for (const rmax of [70, 450]) {
    for (let z = 0; z >= LOW_Z - 1; z -= 2.5) {
      const st = PASEO.spawn(M, view.wx + dx * z / 1.2, view.wy + dy * z / 1.2, z, rmax);
      if (!st) continue;
      const [sx, sy] = P.p(st.x, st.y, st.z);
      const tapado = isLow(st.z, st.x, st.y) && PLAT && onPlat(st.x - dx * (st.z + 0.9) / 1.2, st.y - dy * (st.z + 0.9) / 1.2);
      const d = Math.hypot(sx - cx, sy - cy) + (tapado ? 1e6 : 0);
      if (!best || d < best.d) best = { d, st };
    }
    if (best) break;
  }
  return best ? best.st : null;
}

const turnAng = (a, obj, lim) => {
  const d = ((obj - a + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
  return a + (Math.abs(d) <= lim ? d : Math.sign(d) * lim);
};

const PASEO_Z = 2.2;  // el zoom para caminar: desde mas lejos la persona no se distingue
const MODOS = {
  pie: {
    zoom: PASEO_Z, zp: 0.9, rBox: 3.4, topBox: 5.2, guiaOff: 1.8 * 2.3,
    sinLugar: () => T("No hay calles por aquí para caminar.", "There are no streets to walk around here."),
    ayudaTactil: () => T("Mueve la palanca para caminar.", "Move the stick to walk."),
    ayudaTeclas: () => T("<kbd>←</kbd> <kbd>↑</kbd> <kbd>→</kbd> <kbd>↓</kbd> para caminar · <kbd>Mayús</kbd> para correr · <kbd>P</kbd> para salir",
                         "<kbd>←</kbd> <kbd>↑</kbd> <kbd>→</kbd> <kbd>↓</kbd> to walk · <kbd>Shift</kbd> to run · <kbd>P</kbd> to leave"),
    spawn(prev) {
      const M = yo.M || (yo.M = PASEO.build(scene, false));
      return ubicarRed(M, prev);
    },
    step(st, wx, wy, m, run, dt) {
      if (m <= 0.05) { PASEO.step(yo.M, st, 0, 0, dt, 0); yo.wait = 1; return false; }
      const k = Math.min(1, m), v = Math.min(14, Math.max(5, 75 / (3 * view.z))) * (run ? 1.8 : 1);
      PASEO.step(yo.M, st, wx * k, wy * k, dt, v);
      yo.wait = st.moving ? 0 : 1;
      if (st.moving) {
        yo.phase += dt * (run ? 15 : 10) * (0.5 + 0.5 * k);
        if (Math.hypot(st.vx, st.vy) > 0.1) yo.ang = Math.atan2(st.vy, st.vx);
      }
      return st.moving;
    },
    draw: (g, Q, o) => { drawAnillo(g, Q, o); drawWalker(g, Q, o); },
  },
  bici: {
    zoom: 2.0, zp: 1.1, rBox: 3.6, topBox: 5.2, guiaOff: 1.8 * 2.3,
    sinLugar: () => T("No hay calles o ciclovías por aquí.", "There are no streets or bikeways around here."),
    ayudaTactil: () => T("Mueve la palanca para pedalear.", "Move the stick to ride."),
    ayudaTeclas: () => T("<kbd>←</kbd> <kbd>↑</kbd> <kbd>→</kbd> <kbd>↓</kbd> para pedalear · <kbd>Mayús</kbd> más rápido · <kbd>1–4</kbd> modo",
                         "<kbd>←</kbd> <kbd>↑</kbd> <kbd>→</kbd> <kbd>↓</kbd> to ride · <kbd>Shift</kbd> faster · <kbd>1–4</kbd> mode"),
    spawn(prev) {
      const M = yo.Mbici || (yo.Mbici = PASEO.build(scene, true));
      return ubicarRed(M, prev);
    },
    step(st, wx, wy, m, run, dt) {
      if (m <= 0.05) { PASEO.step(yo.Mbici, st, 0, 0, dt, 0); yo.wait = 1; return false; }
      const k = Math.min(1, m), z0 = st.za, x0 = st.x, y0 = st.y;
      let v = Math.min(26, Math.max(11, 145 / (3 * view.z))) * (run ? 1.45 : 1);
      PASEO.step(yo.Mbici, st, wx * k, wy * k, dt, v);
      const dist = Math.hypot(st.x - x0, st.y - y0);
      if (dist > 0.05) {
        const slope = (st.za - z0) / dist;
        if (Math.abs(slope) > 0.01) {
          const factor = Math.max(0.7, Math.min(1.35, 1 - slope * 2.2));
          if (factor !== 1) PASEO.step(yo.Mbici, st, wx * k, wy * k, dt * (factor - 1) * 0.5, v);
        }
      }
      yo.wait = st.moving ? 0 : 1;
      if (st.moving) {
        yo.phase += dt * (run ? 20 : 14) * (0.5 + 0.5 * k);
        if (Math.hypot(st.vx, st.vy) > 0.2) yo.ang = turnAng(yo.ang, Math.atan2(st.vy, st.vx), dt * 10);
      }
      return st.moving;
    },
    draw: (g, Q, o) => { drawAnillo(g, Q, o, 1.65); drawBike(g, Q, o); },
  },
  tabla: {
    zoom: 2.0, zp: 0.3, rBox: 3.4, topBox: 3.0, guiaOff: 2.8,
    sinLugar: () => T("Acércate a la Costa Verde para entrar al mar con la tabla.", "Move near the Costa Verde to surf."),
    ayudaTactil: () => T("Mueve la palanca para remar mar adentro y tomar una ola.", "Move the stick to paddle out and catch a wave."),
    ayudaTeclas: () => T("<kbd>←</kbd> <kbd>↑</kbd> <kbd>→</kbd> <kbd>↓</kbd> para remar y correr la ola · <kbd>Mayús</kbd> más rápido · <kbd>1–4</kbd> modo",
                         "<kbd>←</kbd> <kbd>↑</kbd> <kbd>→</kbd> <kbd>↓</kbd> to paddle and surf · <kbd>Shift</kbd> faster · <kbd>1–4</kbd> mode"),
    continuo: st => st.state === "ride",
    spawn(prev) {
      if (!seaData || !seaData.tr.length) return null;
      const P = projector(), [dx, dy] = P.dir;
      const vx = view.wx + dx * LOW_Z / 1.2, vy = view.wy + dy * LOW_Z / 1.2;
      const hit = (prev && trackCercano(prev.x, prev.y, 600)) || trackCercano(vx, vy, 600) || trackCercano(vx, vy, 3000);
      if (!hit) return null;
      const tr = seaData.tr, p = tr[hit.ti], d = Math.max(4, Math.min(p.run - 4, hit.d > 2 ? hit.d : 8));
      const st = { x: 0, y: 0, z: LOW_Z, ti: hit.ti, u: hit.u, d, state: d > 20 ? "wait" : "paddle",
                   k: 0, cyc: 0, t: 1, ph: 0, ang: Math.atan2(p.ny, p.nx), bank: 0,
                   board: [250, 140, 40], suit: [22, 24, 30], skin: yo.skin };
      surfPlace(st);
      return st;
    },
    step(st, wx, wy, m, run, dt) {
      if (!seaData || !seaData.tr.length) return false;
      const tr = seaData.tr;
      let p = tr[st.ti];
      const remando = m > 0.05;
      if (st.state === "ride") {
        // la ola empuja hacia la orilla; el mando controla el recorte lateral (tx, ty)
        const [d, cyc] = crest(p, st.k);
        const velLat = (run ? 9 : 6) * (remando ? wx * p.tx + wy * p.ty : 0);
        st.u += velLat * dt;
        if (Math.abs(st.u) > 4) {
          const j = st.ti + Math.sign(st.u);
          if (j > 1 && j < tr.length - 2 && tr[j].run > st.d + 2) {
            st.u -= Math.sign(st.u) * Math.hypot(tr[j].x - p.x, tr[j].y - p.y);
            st.ti = j; p = tr[j];
          } else st.u = Math.sign(st.u) * 4;
        }
        const ox = st.x, oy = st.y;
        const nuevoD = cyc === st.cyc ? (d < st.d ? d : st.d - (SEA_FAR / seaPeriod()) * dt) : -1;
        if (nuevoD < 3.5 || (remando && wx * p.nx + wy * p.ny > 0.75)) {
          st.state = "paddle"; st.t = 0.5;
        } else {
          st.d = nuevoD;
          surfPlace(st);
          if (Math.hypot(st.x - ox, st.y - oy) > 0.01) st.ang = turnAng(st.ang, Math.atan2(st.y - oy, st.x - ox), dt * 8);
        }
        yo.wait = 0;
        return true;
      }
      if (remando) {
        const k = Math.min(1, m), spd = (run ? 6.5 : 4.2) * k;
        const dd = (wx * p.nx + wy * p.ny) * spd, du = (wx * p.tx + wy * p.ty) * spd;
        st.d = Math.max(2, Math.min(p.run - 3, st.d + dd * dt));
        st.u += du * dt;
        if (Math.abs(st.u) > 4) {
          const j = st.ti + Math.sign(st.u);
          if (j > 1 && j < tr.length - 2 && tr[j].run > st.d + 2) {
            st.u -= Math.sign(st.u) * Math.hypot(tr[j].x - p.x, tr[j].y - p.y);
            st.ti = j; p = tr[j];
          } else st.u = Math.sign(st.u) * 4;
        }
        st.state = "paddle"; st.t = 0;
        st.ang = turnAng(st.ang, Math.atan2(wy, wx), dt * 8);
        yo.wait = 0;
      } else {
        st.state = st.d > 16 ? "wait" : "paddle";
        st.t = 1;
        yo.wait = 1;
        if (st.state === "wait") st.ang = turnAng(st.ang, Math.atan2(-p.ny, -p.nx), dt * 2);
      }
      // enganchar ola: si esta mas alla de 14 m y pasa una cresta activa (remando hacia la orilla o con Shift)
      if (st.d > 14 && (!remando || wx * p.nx + wy * p.ny < 0.3)) {
        for (let k = 0; k < SEA_CRESTS; k++) {
          const [d, cyc] = crest(p, k);
          if (Math.abs(d - st.d) < 3.5 && waveOn(st.ti, k, cyc)) {
            st.state = "ride"; st.k = k; st.cyc = cyc; st.d = d;
            break;
          }
        }
      }
      surfPlace(st);
      return remando || st.state === "ride";
    },
    draw: (g, Q, o) => {
      drawAnillo(g, Q, o, 1.8);
      Object.assign(o.st, { x: o.x, y: o.y, ang: o.ang });
      drawSurfer(g, Q, o.st);
    },
  },
  parapente: {
    zoom: 1.5, zp: 4.0, rBox: 7.5, topBox: 8.5, guiaOff: 8.5,
    sinLugar: () => T("Acércate al acantilado de Miraflores para despegar en parapente.", "Move near the Miraflores cliff to launch a paraglider."),
    ayudaTactil: () => T("Mueve la palanca para girar en el viento de ladera.", "Move the stick to steer in the ridge lift."),
    ayudaTeclas: () => T("<kbd>←</kbd> <kbd>↑</kbd> <kbd>→</kbd> <kbd>↓</kbd> para dirigir · <kbd>Mayús</kbd> acelerar · <kbd>1–4</kbd> modo",
                         "<kbd>←</kbd> <kbd>↑</kbd> <kbd>→</kbd> <kbd>↓</kbd> to steer · <kbd>Shift</kbd> speed up · <kbd>1–4</kbd> mode"),
    continuo: st => st.airborne,
    spawn(prev) {
      const P = projector(), [dx, dy] = P.dir;
      const vx = view.wx + dx * LOW_Z / 1.2, vy = view.wy + dy * LOW_Z / 1.2;
      const b = (prev && bordeCercano(prev.x, prev.y, 900)) || bordeCercano(view.wx, view.wy, 900) || bordeCercano(vx, vy, 3000);
      if (!b) return null;
      return {
        x: b.x + b.nx * 12, y: b.y + b.ny * 12, z: 18,
        ang: Math.atan2(b.ty, b.tx), bank: 0, airborne: true,
        wing: [[232, 64, 52], [250, 200, 60]], suit: [40, 44, 56], skin: yo.skin,
      };
    },
    step(st, wx, wy, m, run, dt) {
      const zSuelo0 = onPlat(st.x, st.y) ? 0 : LOW_Z;
      if (!st.airborne) {
        if (m <= 0.05) { yo.wait = 1; return false; }
        const spd = (run ? 5 : 3.2) * Math.min(1, m);
        st.x += wx * spd * dt; st.y += wy * spd * dt;
        st.z = onPlat(st.x, st.y) ? 0 : LOW_Z;
        st.ang = turnAng(st.ang, Math.atan2(wy, wx), dt * 6);
        st.bank *= Math.max(0, 1 - dt * 6);
        const b = bordeCercano(st.x, st.y, 40);
        if (b && b.d > -4 && b.d < 30 && zSuelo0 >= -0.5) {
          st.airborne = true; st.z = 4;
        }
        yo.wait = 0;
        return true;
      }
      const a0 = st.ang;
      if (m > 0.05) st.ang = turnAng(st.ang, Math.atan2(wy, wx), dt * 1.8);
      const w = ((st.ang - a0 + Math.PI * 3) % (Math.PI * 2) - Math.PI) / Math.max(dt, 1e-3);
      st.bank += (Math.max(-0.5, Math.min(0.5, w * 1.2)) - st.bank) * Math.min(1, dt * 3);
      const vAir = run ? 12.5 : 9.0, vx = clima.viento.vx || 0, vy = clima.viento.vy || 0;
      st.x += (vAir * Math.cos(st.ang) + vx) * dt;
      st.y += (vAir * Math.sin(st.ang) + vy) * dt;
      // mantener dentro del recuadro del mapa
      const bb = (scene.bboxes || [scene.bbox])[0];
      if (bb) {
        st.x = Math.max(bb[0] + 15, Math.min(bb[2] - 15, st.x));
        st.y = Math.max(bb[1] + 15, Math.min(bb[3] - 15, st.y));
      }
      const zSuelo = onPlat(st.x, st.y) ? 0 : LOW_Z;
      let vz = run ? -1.35 : -0.95;
      const b = bordeCercano(st.x, st.y, 180);
      if (b && b.d > -20 && b.d < 120) {
        const vOnshore = -(vx * b.nx + vy * b.ny);
        const wEff = Math.max(2.3, vOnshore);
        const band = Math.exp(-(((b.d - 25) / 45) ** 2));
        const techo = st.z > 55 ? Math.max(0, 1 - (st.z - 55) / 25) : 1;
        vz += wEff * 0.48 * band * techo;
      }
      st.z = Math.min(75, st.z + vz * dt);
      if (st.z <= zSuelo) { st.z = zSuelo; st.airborne = false; st.bank = 0; }
      yo.wait = 0;
      return true;
    },
    draw: (g, Q, o) => {
      const zSuelo = onPlat(o.x, o.y) ? 0 : LOW_Z, h = Math.max(0.5, o.z - zSuelo);
      const [sx, sy] = Q.p(o.x + 0.35 * h, o.y - 0.55 * h, zSuelo - o.z), u = Q.unit;
      g.save();
      g.fillStyle = "rgba(0,0,0,.22)";
      g.beginPath(); g.ellipse(sx, sy, Math.max(2, 3.6 * u), Math.max(1, 1.8 * u), 0, 0, Math.PI * 2); g.fill();
      g.restore();
      if (!o.st.airborne) drawAnillo(g, Q, o, 1.8);
      Object.assign(o.st, { x: o.x, y: o.y, ang: o.ang, bank: o.bank });
      drawParapente(g, Q, o.st);
    },
  },
};
const modoDef = () => MODOS[yo.modo] || MODOS.pie;
export const andando = () => {
  if (!yo.on || !yo.st) return false;
  const [x, y] = mando();
  return Math.hypot(x, y) > 0.05 || !!modoDef().continuo?.(yo.st);
};
function aplicarModoVisual(m) {
  const d = MODOS[m] || MODOS.pie;
  yo.zp = d.zp; yo.rBox = d.rBox; yo.topBox = d.topBox; yo.guiaOff = d.guiaOff;
}
function sincronizarBotonesModo() {
  for (const b of document.querySelectorAll("#modos [data-modo]")) {
    b.setAttribute("aria-pressed", b.dataset.modo === yo.modo);
  }
}
function ubicar(prev = null) {
  const st = modoDef().spawn(prev);
  if (!st) return false;
  yo.st = st; yo.x = st.x; yo.y = st.y; yo.z = st.z ?? st.za ?? 0; yo.wait = 1;
  yo.ang = st.ang ?? yo.ang; yo.bank = st.bank ?? 0;
  return true;
}
const avisoLibre = () => avisoEl.hidden || !avisoEl.querySelector("button");  // no se pisa un aviso de carga con su «Reintentar»
function centrarEnYo() {
  const d = modoDef(), [px, py] = projector().p(yo.x, yo.y, yo.z), zq = Math.max(view.z, d.zoom);
  if (view.z < d.zoom - 0.01 || px < 0 || py < 0 || px > fx.width || py > fx.height) {  // lejos, o quedo fuera de la pantalla
    const [x, y] = centroPara(yo.x, yo.y, yo.z);
    if (!matchMedia("(prefers-reduced-motion: reduce)").matches && despegar(x, y, zq)) yoVuelo = vuelo;
    else {
      setVuelo(null); view.wx = x; view.wy = y; view.z = zq; zoomEnds(); idleSoon(); anotar();
    }
  }
}
function mostrarAyudaModo() {
  if (!avisoLibre()) return;
  const d = modoDef();
  const tactil = matchMedia("(any-pointer: coarse)").matches && !matchMedia("(any-pointer: fine)").matches;
  aviso(tactil ? d.ayudaTactil() : d.ayudaTeclas(), true, true);
}
export function setModo(m) {
  if (!MODOS[m]) return false;
  if (m === yo.modo && yo.on) return true;
  const prevModo = yo.modo, prevSt = yo.on ? yo.st : null;
  yo.modo = m;
  aplicarModoVisual(m);
  if (yo.on) {
    if (!ubicar(prevSt)) {
      yo.modo = prevModo;
      aplicarModoVisual(prevModo);
      sincronizarBotonesModo();
      if (avisoLibre()) aviso(MODOS[m].sinLugar(), true, true);
      return false;
    }
    yoIba = false;
    centrarEnYo();
    mostrarAyudaModo();
    redraw();
  }
  sincronizarBotonesModo();
  return true;
}
export function setCaminar(on, modo = null) {
  on = !!on;
  if (modo && MODOS[modo]) { yo.modo = modo; aplicarModoVisual(modo); }
  if (on === yo.on) { sincronizarBotonesModo(); return; }
  if (on) {
    if (!scene || !shown) { if (avisoLibre()) aviso(T("El mapa todavía está cargando.", "The map is still loading."), true, true); return; }
    aplicarModoVisual(yo.modo);
    if (!ubicar()) { if (avisoLibre()) aviso(modoDef().sinLugar(), true, true); return; }
    yo.on = true; yoIba = false;
    centrarEnYo();
    document.body.style.setProperty("--credh", document.querySelector(".credit").offsetHeight + "px");  // la palanca va encima del crédito
    mostrarAyudaModo();
  } else {
    yo.on = false; yo._vis = false; sueltaTeclas(); palanca = null; mandoFijo = null; anotar();
  }
  sincronizarBotonesModo();
  const panelModos = document.getElementById("modos");
  if (panelModos) panelModos.hidden = !yo.on;
  document.body.classList.toggle("caminando", yo.on);
  document.getElementById("caminar").setAttribute("aria-pressed", yo.on);
  redraw();
}
// un paso de la persona. La camara la sigue mientras se mueve, salvo que haya un dedo en el mapa o un vuelo.
export function pasear(dt) {
  if (!yo.on || !yo.st) return;
  if (!(dt > 0)) dt = 0.001;  // el primer cuadro tras apretar llega sin tiempo: PASEO divide por dt
  const st = yo.st, d = modoDef(), [sx, sy, run] = mando(), m = Math.hypot(sx, sy);
  const cont = !!d.continuo?.(st);
  // no arranca en pleno vuelo ajeno (una busqueda, un enlace): al aterrizar aparece donde se mira. Con el vuelo propio si avanza
  const va = (m > 0.05 || cont) && !(vuelo && vuelo !== yoVuelo && !yoIba);
  if (va && !yoIba && !vuelo && !cont) {  // al arrancar, si quedo fuera de la pantalla, aparece donde se esta mirando
    const [px, py] = projector().p(yo.x, yo.y, yo.z);
    if ((px < 0 || py < 0 || px > fx.width || py > fx.height) && !ubicar()) { yoIba = va; return; }
  }
  if (!va && yoIba) { anotar(); setLastLive(0); }  // al detenerse, la direccion de la pagina se pone al dia y la capa viva se pinta ya (quieta)
  yoIba = va;
  const s = yo.st;
  let moved = false;
  if (!va) {
    moved = d.step(s, 0, 0, 0, false, dt);
  } else {
    let wx = 0, wy = 0;
    if (m > 0.05) {
      const [tx, ty] = screenToWorld(sx, sy), wm = Math.hypot(tx, ty) || 1;
      wx = tx / wm; wy = ty / wm;
    }
    moved = d.step(s, wx, wy, m, run, dt);
  }
  yo.x = s.x; yo.y = s.y; yo.z = s.z ?? s.za ?? 0;
  yo.ang = s.ang ?? yo.ang; yo.bank = s.bank ?? 0;
  if (va && !vuelo && !pointers.size) {
    // en metros, sin pasar por la proyeccion del cuadro: a 3 * zoom pixeles por metro
    const [tx, ty] = centroPara(yo.x, yo.y, yo.z), dx = tx - view.wx, dy = ty - view.wy;
    // si la camara quedo lejos (se arrastro el mapa mientras se movia) vuelve volando; de cerca, la sigue suave
    if (Math.hypot(dx, dy) * 3 * view.z > 0.7 * Math.max(innerWidth, innerHeight) && !matchMedia("(prefers-reduced-motion: reduce)").matches) { if (despegar(tx, ty, view.z)) yoVuelo = vuelo; }
    else {
      const f = matchMedia("(prefers-reduced-motion: reduce)").matches ? 1 : 1 - Math.exp(-dt * 6);
      view.wx += dx * f; view.wy += dy * f;
    }
    // frame() posterga tidy en cada cuadro: en un paseo largo se llama cada tanto para soltar los cuadros que quedaron atras
    if ((yoLimpia += dt) > 2.5) { yoLimpia = 0; tidy(false); }
  }
  if (va || moved) redraw();
}
// desde el bucle: el paso lleva su propio reloj, porque camina tambien con la animacion apagada
export function caminar(now) {
  if (!yo.on) { yoT = 0; return; }
  const va = andando();
  if (!va && !yoIba) { yoT = 0; return; }
  // en celular camina a 30 por segundo, como la capa viva: seguirla repinta el fondo y a toda la tasa calienta el telefono
  if (TACTIL && yoT && va && now - yoT < LIVE_MS - 4) return;
  const dt = yoT ? Math.min(0.1, Math.max(0, (now - yoT) / 1000)) : 0;
  yoT = va ? now : 0;
  pasear(dt);
}
function drawAnillo(g, Q, o, r = 1.4) {
  const [cx, cy] = Q.p(o.x, o.y, 0), u = Q.unit, pulse = animOn ? 0.8 + 0.2 * Math.sin(performance.now() / 260) : 1;
  g.save();
  g.beginPath(); g.ellipse(cx, cy, Math.max(5 * dpr, r * u), Math.max(2.5 * dpr, r * 0.5 * u), 0, 0, Math.PI * 2);
  filo(g, 2 * dpr);
  g.lineWidth = 2 * dpr; g.strokeStyle = `rgba(${NEON},${0.95 * pulse})`; g.stroke();
  g.restore();
}
// la persona con su anillo en el suelo (del color de la seleccion); va por el mismo recorte que los demas moviles
export function drawYo(g, Q, o) {
  (MODOS[o.modo] || MODOS.pie).draw(g, Q, o);
}
// la guia: una flecha sobre la cabeza que no se tapa con nada, para no perderla detras de un edificio;
// de lejos (modo diminuto) la persona es un punto del color del acento
export function guia(P, now, g = fctx) {
  if (!yo.on || !yo.st) return;
  const Q = lift(P, yo.z), [bx, by] = Q.p(yo.x, yo.y, 0), tiny = ISO_S * P.unit < TINY_PPM;
  if (bx < -40 || by < -40 || bx > fx.width + 40 || by > fx.height + 40) return;
  g.save();
  g.lineJoin = "round";
  if (tiny) {
    g.beginPath(); g.arc(bx, by, 3.5 * dpr, 0, Math.PI * 2);
    g.fillStyle = `rgb(${NEON})`; g.fill();
    g.lineWidth = 1.5 * dpr; g.strokeStyle = "rgba(14, 13, 19, .85)"; g.stroke();
  } else {
    const a = 4.5 * dpr, bote = animOn && !yo.wait ? 0 : animOn ? Math.sin(now / 320) * 1.5 * dpr : 0;
    const ty = by + P.hy * yo.guiaOff - 5 * dpr + bote;
    g.beginPath(); g.moveTo(bx - a, ty - a * 1.3); g.lineTo(bx + a, ty - a * 1.3); g.lineTo(bx, ty); g.closePath();
    g.fillStyle = `rgb(${NEON})`; g.fill();
    g.lineWidth = 1.5 * dpr; g.strokeStyle = "rgba(14, 13, 19, .85)"; g.stroke();
  }
  g.restore();
}
// de noche se vuelve a dibujar con luz, encima del tinte, como la seleccion
export function yoDeNoche(P, now, g) {
  if (!yo.on || !yo.st) return;
  if (yo._vis) {
    const Q = lift(P, yo.z), fn = gg => drawYo(gg, Q, yo);
    yo._occ.length ? drawOccluded(P, yo._bb, yo._occ, fn, g) : fn(g);
  }
  guia(P, now, g);
}

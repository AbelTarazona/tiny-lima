// El mar vivo: olas que llegan a la orilla, destellos del sol y surfistas. Ver docs/visor.md.
import { EN, T } from "./idioma.js";
import { rgb, rnd, hash01, lift, SKIN, clamp01 } from "./util.js";
import { fx, fctx, NEON, filo } from "./lienzos.js";
import { dpr, ISO_S, LOW_Z, TACTIL, TINY_PPM, animOn, sel } from "./estado.js";
import { boxPts, drawBox, hiddenTiny, moverBox, occluders } from "./moviles.js";
import { drawOccluded } from "./siluetas.js";
import { turnTo } from "./transito.js";
import { clima, cieloVisto } from "./clima.js";

// ======== el mar vivo: olas que llegan a la orilla, destellos del sol y surfistas ========
// scene.terrain.sea (de render.py): tracks = [x, y, nx, ny, run] cada ~8 m de la orilla, con la normal hacia
// el mar y cuanto se puede avanzar por ella sin topar un muelle; glint = puntos de mar abierto. Todo vive en
// metros del mundo a z = LOW_Z y se proyecta con P: sigue la costa en las 8 vistas y en los cuadros del giro.
// El oleaje sigue al de clima.js (Open-Meteo o el simulado): el periodo marca cada cuanto llega una ola y la
// altura (la «fuerza», 0..1) cuantos tramos rompen, cuanta espuma hay y cuantos surfistas salen. Siempre dentro
// de un rango que se vea bien: un mar plano o una braveza no cambian el dibujo mas alla de eso.
export const SEA_CRESTS = 3, SEA_FAR = 90;  // olas a la vez, m mar adentro
export let seaT = 0, seaData = null;  // reloj del mar (avanza solo con la animacion) y la costa
let seaU = 0;  // vueltas de las olas: avanza 1/periodo por segundo, asi un periodo nuevo no hace saltar las crestas
export const surfers = [];
export const seaPeriod = () => Math.max(9, Math.min(17, clima.olas.periodo || 13));  // s que tarda una ola en llegar
export const seaForce = () => clamp01((clima.olas.alto - 0.4) / 2.2);  // 0 con 0.4 m de ola o menos, 1 con 2.6 m

export function setupSea(sc) {
  const s = sc.terrain && sc.terrain.sea;
  if (!s || !s.tracks.length) return;
  const t = s.tracks, n = t.length / 5, tr = [];
  for (let i = 0, acc = 0; i < n; i++) {
    if (i) acc += Math.hypot(t[5 * i] - t[5 * i - 5], t[5 * i + 1] - t[5 * i - 4]);
    // la fase cambia despacio a lo largo de la orilla: las olas no llegan paralelas a ella
    tr.push({ x: t[5 * i], y: t[5 * i + 1], nx: t[5 * i + 2], ny: t[5 * i + 3], run: t[5 * i + 4],
              ph: 0.12 * Math.sin(acc / 140) + 0.06 * Math.sin(acc / 47 + 1.3) });
  }
  for (let i = 0; i < n; i++) {  // tangente hacia el siguiente punto
    const a = tr[Math.max(0, i - 1)], b = tr[Math.min(n - 1, i + 1)], l = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    tr[i].tx = (b.x - a.x) / l; tr[i].ty = (b.y - a.y) / l;
  }
  const g = s.glint, m = g.length / 2;
  seaData = { tr, glint: g, gw: Float32Array.from({ length: m }, (_, j) => 0.5 + hash01(j, 1, 2)),
              gph: Float32Array.from({ length: m }, (_, j) => hash01(j, 3, 4) * 6.283),
              vis: new Int8Array(n * 10), gvis: new Int8Array(m), dx: NaN, dy: NaN };
  setupSurfers(sc);
}
// la ola k en el punto p: a que distancia de la orilla va (de SEA_FAR a 0) y en que vuelta (cyc)
export function crest(p, k) {
  const u = seaU + k / SEA_CRESTS + p.ph, cyc = Math.floor(u);
  return [SEA_FAR * (1 - (u - cyc)), cyc];
}
// la espuma rompe a tramos (de ~4 puntos de la orilla) que cambian en cada vuelta; con mas mar, mas tramos
export const waveOn = (i, k, cyc) => hash01(i >> 2, cyc, k) < 0.45 + 0.5 * seaForce();
// punto de orilla mas cercano a (x, y) dentro de maxDist, o null
export function trackCercano(x, y, maxDist = 450) {
  const tr = seaData && seaData.tr;
  if (!tr || !tr.length) return null;
  let bi = -1, bd = maxDist * maxDist;
  for (let i = 0; i < tr.length; i++) {
    const p = tr[i], d2 = (p.x - x) ** 2 + (p.y - y) ** 2;
    if (d2 < bd && p.run >= 25) { bd = d2; bi = i; }
  }
  if (bi < 0) return null;
  const p = tr[bi];
  return { ti: bi, u: (x - p.x) * p.tx + (y - p.y) * p.ty, d: (x - p.x) * p.nx + (y - p.y) * p.ny };
}
// si un punto del mar se ve con el rumbo actual (la meseta, los edificios y los arboles lo tapan); se guarda por rumbo
function seaSeen(P, cache, j, x, y) {
  let v = cache[j];
  if (!v) cache[j] = v = hiddenTiny(P, { x, y, z: LOW_Z, zp: 0.2 }, P.depth(x, y)) ? 2 : 1;
  return v === 1;
}

export function drawSea(P) {
  const S = seaData;
  if (!S) return;
  if (S.dx !== P.dir[0] || S.dy !== P.dir[1]) { S.vis.fill(0); S.gvis.fill(0); S.dx = P.dir[0]; S.dy = P.dir[1]; }
  const W = fx.width, H = fx.height, Q = lift(P, LOW_Z), px = ISO_S * P.unit, tr = S.tr, n = tr.length, M = 30;
  // cuatro tramos de color, cada uno en un solo trazo: mar de fondo, rompiente, espuma y espuma que se apaga
  // con mas mar, la espuma es mas blanca y ancha, y rompe mas lejos de la orilla
  const f = seaForce(), fa = 0.6 + 0.6 * f, fw = 0.8 + 0.5 * f, fb = 0.7 + 0.6 * f;
  const STY = [["176,214,214", 0.45, 0.7], ["240,244,240", Math.min(1, 0.9 * fa), 1.5 * fw], ["240,244,240", Math.min(1, 0.6 * fa), 2.2 * fw],
    ["240,244,240", Math.min(1, 0.28 * fa), 2.6 * fw]];
  const paths = STY.map(() => []);
  for (let k = 0; k < SEA_CRESTS; k++) {
    let prev = null;
    for (let i = 0; i < n; i++) {
      const p = tr[i], [d, cyc] = crest(p, k);
      let cur = null;
      if (d < p.run && d > 0.8 && waveOn(i, k, cyc)) {
        const x = p.x + p.nx * d, y = p.y + p.ny * d, [sx, sy] = Q.p(x, y, 0);
        if (sx > -M && sx < W + M && sy > -M && sy < H + M && seaSeen(P, S.vis, i * 10 + Math.min(9, Math.round(d / 10)), x, y)) {
          cur = { x, y, sx, sy, cyc, tx: p.tx, ty: p.ty, b: d > 40 * fb ? 0 : d > 16 * fb ? 1 : d > 7 * fb ? 2 : 3 };
          // se va armando mar adentro: el tramo de fondo aparece de a poco
          if (d > SEA_FAR - 12) cur.b = -1;
        }
      }
      // en una esquina de la orilla los puntos mar adentro se separan (convexa) o se cruzan y van hacia atras
      // (concava): ahi la ola se corta en vez de doblarse sobre si misma
      if (cur && prev && prev.cyc === cur.cyc && cur.b >= 0) {
        const ex = cur.x - prev.x, ey = cur.y - prev.y, l = Math.hypot(ex, ey);
        if (l < 16 && ex * (cur.tx + prev.tx) + ey * (cur.ty + prev.ty) > l) paths[Math.max(cur.b, prev.b)].push(prev.sx, prev.sy, cur.sx, cur.sy);
      }
      prev = cur;
    }
  }
  const g = fctx;
  g.lineCap = "round";
  STY.forEach(([c, a, w], b) => {
    const s = paths[b];
    if (!s.length) return;
    g.strokeStyle = `rgba(${c},${px < TINY_PPM ? a * 0.7 : a})`;
    g.lineWidth = Math.max(1, w * px);
    g.beginPath();
    for (let j = 0; j < s.length; j += 4) { g.moveTo(s[j], s[j + 1]); g.lineTo(s[j + 2], s[j + 3]); }
    g.stroke();
  });
  // destellos: cada punto brilla un instante de vez en cuando (con el cielo cerrado, casi nada)
  const gl = S.glint, r = Math.max(1, 0.7 * px), sol = 1 - 0.85 * cieloVisto.gris;
  if (sol < 0.05) return;
  g.fillStyle = `rgba(240,250,252,${(0.9 * sol).toFixed(3)})`;
  g.beginPath();
  for (let j = 0; j < S.gw.length; j++) {
    const v = Math.sin(seaT * S.gw[j] + S.gph[j]);
    if (v < 0.96) continue;
    const x = gl[2 * j], y = gl[2 * j + 1], [sx, sy] = Q.p(x, y, 0);
    if (sx < -M || sx > W + M || sy < -M || sy > H + M || !seaSeen(P, S.gvis, j, x, y)) continue;
    const s = r * (v - 0.96) / 0.04 + r * 0.5;
    g.rect(sx - s, sy - s / 3, 2 * s, 2 * s / 3);
    if (px > 2) g.rect(sx - s / 4, sy - s, s / 2, 2 * s);  // brillo en cruz de cerca
  }
  g.fill();
}

// ---- surfistas: esperan sentados en la tabla, reman mar adentro y de vez en cuando corren una ola ----
const BOARDS = [[236, 88, 64], [250, 200, 60], [70, 170, 220], [240, 240, 236], [120, 200, 120], [232, 110, 170], [250, 140, 40]];
const SUITS = [[22, 24, 30], [30, 34, 44], [18, 30, 40], [40, 30, 34]];
export const SURF_STATE = EN ? { wait: "Waiting for a wave", paddle: "Paddling out", ride: "Riding a wave" }
  : { wait: "Esperando la ola", paddle: "Remando mar adentro", ride: "Corriendo una ola" };
function setupSurfers(sc) {
  surfers.length = 0;
  const tr = seaData.tr;
  // los 16 estan siempre en la lista; segun el oleaje salen los primeros n y el resto queda «fuera» (no se
  // simula, no se dibuja ni se puede elegir). Ver surfActivos().
  // las playas de la Costa Verde con tabla (OSM sport=surfing) y Waikiki
  const spots = [];
  for (const q of sc.parks) {
    const t = q.t || {};
    if (!q.z || t.natural !== "beach" || (t.sport !== "surfing" && t.name !== "Waikiki")) continue;
    let cx = 0, cy = 0;
    for (let i = 0; i < q.p.length; i += 2) { cx += q.p[i]; cy += q.p[i + 1]; }
    cx /= q.p.length / 2; cy /= q.p.length / 2;
    const cand = [];
    for (let i = 2; i < tr.length - 2; i++) {
      if (Math.min(tr[i - 2].run, tr[i].run, tr[i + 2].run) >= 75 && Math.hypot(tr[i].x - cx, tr[i].y - cy) < 170) cand.push(i);
    }
    if (cand.length) spots.push({ name: t.name || "Costa Verde", id: q.id, cand });
  }
  if (!spots.length) return;
  for (let k = 0; k < 16; k++) {
    const s = spots[k % spots.length], ti = s.cand[(Math.random() * s.cand.length) | 0], line = rnd(48, 66);
    const o = { surfer: true, name: T("Surfista", "Surfer"), len: 2.2, zp: 0.3, z: LOW_Z, ti, u: rnd(-3, 3), line, d: line,
                spot: s.name, id: s.id, board: BOARDS[k % BOARDS.length], suit: SUITS[k % SUITS.length],
                skin: SKIN[(Math.random() * SKIN.length) | 0], ph: rnd(0, 6.3), state: "wait", t: rnd(0, 20), ang: 0 };
    if (Math.random() < 0.3) { o.state = "paddle"; o.d = rnd(12, line); }
    surfPlace(o);
    o.ang = Math.atan2(-tr[ti].ny, -tr[ti].nx) + rnd(-0.7, 0.7);
    surfers.push(o);
  }
}
export function surfPlace(o) {
  const p = seaData.tr[o.ti];
  o.x = p.x + p.nx * o.d + p.tx * o.u; o.y = p.y + p.ny * o.d + p.ty * o.u;
}
// cuantos surfistas hay en el agua: 4 con el mar plano, 16 con la braveza. Los que sobran salen solo mientras
// esperan (no a media ola) y nunca el elegido; los que faltan entran remando desde cerca de la orilla.
function surfActivos() {
  const n = Math.round(4 + 12 * seaForce());
  surfers.forEach((o, k) => {
    if (k >= n && !o.fuera && o.state === "wait" && !(sel && sel.item === o)) o.fuera = true;
    else if (k < n && o.fuera) { Object.assign(o, { fuera: false, state: "paddle", t: 0, d: rnd(8, 20), u: rnd(-3, 3) }); surfPlace(o); }
  });
}
export function simSea(dt) {
  if (!seaData) return;
  seaT += dt;
  seaU += dt / seaPeriod();
  surfActivos();
  const tr = seaData.tr;
  for (const o of surfers) {
    if (o.fuera) continue;
    let p = tr[o.ti];
    if (o.state === "wait") {
      o.d += (o.line - o.d) * Math.min(1, dt * 0.3);
      o.t -= dt;
      if (o.t <= 0) {  // atento a la serie: toma la ola que pasa por su sitio... o la deja pasar
        for (let k = 0; k < SEA_CRESTS; k++) {
          const [d, cyc] = crest(p, k);
          if (d < o.line + 1 && d > o.line - 3 && waveOn(o.ti, k, cyc)) {
            if (Math.random() < 0.3 + 0.3 * seaForce()) Object.assign(o, { state: "ride", k, cyc, side: Math.random() < 0.5 ? -1 : 1, end: rnd(7, 15) });
            else o.t = rnd(3, 10);
            break;
          }
        }
      }
    } else if (o.state === "ride") {
      // corre por la cara de la ola: va con la cresta hacia la orilla y de costado a lo largo de ella
      o.u += o.side * 3.2 * dt;
      if (Math.abs(o.u) > 4) {
        const j = o.ti + Math.sign(o.u);
        if (j > 1 && j < tr.length - 2 && tr[j].run > o.d + 2) { o.u -= Math.sign(o.u) * Math.hypot(tr[j].x - p.x, tr[j].y - p.y); o.ti = j; p = tr[j]; }
        else o.side = -o.side;
      }
      const [d, cyc] = crest(p, o.k), ox = o.x, oy = o.y;
      if (cyc !== o.cyc || d < o.end) Object.assign(o, { state: "paddle", t: rnd(1, 3) });
      else { o.d = d; surfPlace(o); if (Math.hypot(o.x - ox, o.y - oy) > 0.01) turnTo(o, Math.atan2(o.y - oy, o.x - ox), dt * 6); }
    } else {  // remando mar adentro (tras una pausa si se acaba de caer)
      if (o.t > 0) { o.t -= dt; continue; }
      o.d += 1.5 * dt;
      o.u *= 1 - Math.min(1, dt * 0.05);
      turnTo(o, Math.atan2(p.ny, p.nx), dt * 2);
      if (o.d >= o.line) Object.assign(o, { state: "wait", t: rnd(10, 40) });
    }
    surfPlace(o);
    if (o.state === "wait") turnTo(o, Math.atan2(-p.ny, -p.nx) + Math.sin(seaT * 0.13 + o.ph) * 0.6, dt * 0.5);
  }
}
export function drawSurfer(g, P, o) {
  const big = 1.4, ca = Math.cos(o.ang), sa = Math.sin(o.ang), ride = o.state === "ride";
  const z0 = ride ? 0 : 0.12 * Math.sin(seaT * 1.8 + o.ph), hz = -P.hy * big, u = ISO_S * P.unit;
  // el agua alrededor: un anillo claro (y la estela al remar o correr la ola)
  const [wx, wy] = P.p(o.x, o.y, 0);
  g.fillStyle = ride ? "rgba(244,248,246,.75)" : "rgba(230,242,242,.35)";
  g.beginPath(); g.ellipse(wx, wy, (ride ? 1.9 : 1.4) * big * u, (ride ? 0.9 : 0.6) * big * u, 0, 0, Math.PI * 2); g.fill();
  if (ride || (o.state === "paddle" && o.t <= 0)) {
    const [tx, ty] = P.p(o.x - ca * 2.6 * big, o.y - sa * 2.6 * big, 0);
    g.strokeStyle = "rgba(240,246,244,.6)"; g.lineWidth = Math.max(1, 0.35 * big * u);
    g.beginPath(); g.moveTo(wx, wy); g.lineTo(tx, ty); g.stroke();
  }
  drawBox(g, P, boxPts(o.x, o.y, ca, sa, 2.1 * big, 0.55 * big), z0, z0 + 0.1 * big, o.board, rgb(o.board, 0.75));
  const head = (x, y, z) => { const [hx, hy] = P.p(x, y, z); g.fillStyle = rgb(o.skin); g.beginPath(); g.arc(hx, hy, Math.max(0.6, 0.15 * hz), 0, Math.PI * 2); g.fill(); };
  const zb = z0 + 0.1 * big;
  if (o.state === "wait") {  // sentado, las piernas en el agua
    drawBox(g, P, boxPts(o.x, o.y, ca, sa, 0.3 * big, 0.42 * big, -0.1 * big), zb, zb + 0.7 * big, o.suit, o.suit);
    head(o.x - ca * 0.1 * big, o.y - sa * 0.1 * big, zb + 0.86 * big);
  } else if (!ride) {  // echado sobre la tabla, remando
    drawBox(g, P, boxPts(o.x, o.y, ca, sa, 1.5 * big, 0.38 * big, -0.2 * big), zb, zb + 0.24 * big, o.suit, o.suit);
    head(o.x + ca * 0.62 * big, o.y + sa * 0.62 * big, zb + 0.3 * big);
    if (o.t <= 0) {  // brazadas: salpica a un lado y al otro
      const s = Math.sin(seaT * 5 + o.ph) > 0 ? 1 : -1, [px2, py2] = P.p(o.x + ca * 0.3 * big - sa * 0.55 * big * s, o.y + sa * 0.3 * big + ca * 0.55 * big * s, 0.05);
      g.fillStyle = "rgba(245,250,250,.85)"; g.fillRect(px2 - 0.2 * big * u, py2 - 0.2 * big * u, 0.4 * big * u, 0.3 * big * u);
    }
  } else {  // de pie, de costado, con los brazos abiertos
    drawBox(g, P, boxPts(o.x, o.y, ca, sa, 0.55 * big, 0.26 * big), zb, zb + 0.85 * big, o.suit, o.suit);
    drawBox(g, P, boxPts(o.x, o.y, ca, sa, 0.3 * big, 0.36 * big), zb + 0.85 * big, zb + 1.4 * big, o.suit, o.suit);
    const [ax, ay] = P.p(o.x - ca * 0.6 * big, o.y - sa * 0.6 * big, zb + 1.2 * big), [bx, by] = P.p(o.x + ca * 0.6 * big, o.y + sa * 0.6 * big, zb + 1.32 * big);
    g.strokeStyle = rgb(o.suit); g.lineWidth = Math.max(1, 0.12 * big * u);
    g.beginPath(); g.moveTo(ax, ay); g.lineTo(bx, by); g.stroke();
    head(o.x, o.y, zb + 1.56 * big);
  }
}
export function drawSurferTiny(g, P, o) {
  const [bx, by] = P.p(o.x, o.y, 0), w = Math.max(1, Math.round(1.6 * ISO_S * P.unit));
  g.fillStyle = rgb(o.board); g.fillRect(Math.round(bx - w / 2), Math.round(by - 0.5), w, 1);
  const h = o.state === "ride" ? Math.max(1, Math.round(-P.hy * 2)) : o.state === "wait" ? 1 : 0;
  if (h) { g.fillStyle = rgb(o.suit); g.fillRect(Math.round(bx - 0.5), Math.round(by - 0.5) - h, 1, h); }
}
// el surfista bajo un punto de la pantalla (si se ve): para la ficha
export function pickSurfer(P, sx, sy) {
  let best = null, bd = Math.max((TACTIL ? 18 : 9) * dpr, 2 * ISO_S * P.unit);
  for (const o of surfers) {
    if (o.fuera) continue;
    const [x, y] = P.p(o.x, o.y, LOW_Z + 0.6), d = Math.hypot(x - sx, y - sy);
    if (d < bd && !hiddenTiny(P, o, P.depth(o.x, o.y))) { bd = d; best = o; }
  }
  return best && { kind: "s", item: best };
}
export function drawSurferSel(P, now, out = fctx) {
  const o = sel.item;
  if (o.fuera) return;
  const pulse = animOn ? 0.82 + 0.18 * Math.sin(now / 280) : 1, Q = lift(P, LOW_Z), u = ISO_S * P.unit;
  const bb = moverBox(P, o), occ = occluders(P, o, bb, P.depth(o.x, o.y)), glow = 10 * dpr;
  const ring = g => {
    const [cx, cy] = Q.p(o.x, o.y, 0);
    g.beginPath(); g.ellipse(cx, cy, Math.max(6 * dpr, 2.6 * u), Math.max(3 * dpr, 1.3 * u), 0, 0, Math.PI * 2);
    filo(g, 2 * dpr);
    g.lineWidth = 2 * dpr; g.strokeStyle = `rgba(${NEON},${0.95 * pulse})`; g.shadowColor = `rgba(${NEON},.9)`; g.shadowBlur = glow; g.stroke();
  };
  const W = fx.width, H = fx.height, ob = [Math.max(0, bb[0] - 4 * glow), Math.max(0, bb[1] - 4 * glow), Math.min(W, bb[2] + 4 * glow), Math.min(H, bb[3] + 4 * glow)];
  if (ob[2] <= ob[0] || ob[3] <= ob[1]) return;
  if (occ.length) drawOccluded(P, ob, occ, ring, out); else { out.save(); ring(out); out.restore(); }
}
export function fichaSurfer(o) {
  return {
    titulo: o.name,
    tipo: "Costa Verde",
    filas: [
      [T("Ahora", "Now"), SURF_STATE[o.state]],
      [T("Playa", "Beach"), o.spot],
      [T("Tabla", "Board"), `${(2.1 * 3.28).toFixed(0)} ${T("pies", "ft")}`],
    ],
  };
}

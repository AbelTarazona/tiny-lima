// Modo «Radiografía»: capas informativas en tiempo real sobre #fx con polígonos y alturas GEM-15 de scene.json.
import { T } from "./idioma.js";
import { $, fctx, filo, fx } from "./lienzos.js";
import { ISO_S, LOW_Z, dpr, metroSt, scene } from "./estado.js";
import { app, invL } from "./proyeccion.js";
import { maxTop } from "./terreno.js";
import { gridQuery, prismPts } from "./siluetas.js";
import { claveParque } from "./etiquetas.js";
import { clamp01, rgb } from "./util.js";
import { cars, luz, redVial, rutas, semaforos, viva } from "./transito.js";

export const XRAY_CAPAS = ["alturas", "trafico", "verde", "rutas"];
export let xrayOn = false;
export let xrayCapa = "alturas";
export let xrayGemOnly = false;

let schedule = () => {}, anotar = () => {};
export function conectarRadiografia(d) {
  ({ schedule, anotar } = d);
}

// ---- caché offscreen para capas estáticas (alturas, verde, rutas) ----
const cache = document.createElement("canvas");
let cctx = cache.getContext("2d");
let cacheKey = null;

function sameKey(a, b) {
  if (!a || !b || a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}
export function invalidaRadiografia() { cacheKey = null; }

// ---- caja visible en coordenadas del mundo (metros) ----
function visibleWorldBox(P) {
  const Li = invL(P.G), W = fx.width, H = fx.height;
  const [dx, dy] = P.dir;
  const tLo = LOW_Z / 1.2, tHi = Math.max(0, maxTop) / 1.2;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const add = (wx, wy) => {
    if (wx < x0) x0 = wx; if (wx > x1) x1 = wx;
    if (wy < y0) y0 = wy; if (wy > y1) y1 = wy;
  };
  for (const [sx, sy] of [[0, 0], [W, 0], [0, H], [W, H]]) {
    const [wx, wy] = app(Li, sx - P.ex, sy - P.ey);
    add(wx, wy);
    add(wx + dx * tLo, wy + dy * tLo);
    add(wx + dx * tHi, wy + dy * tHi);
  }
  return [x0 - 20, y0 - 20, x1 + 20, y1 + 20];
}

// ---- paletas y rampas ----
function lerpStops(stops, t) {
  t = clamp01(t);
  for (let i = 1; i < stops.length; i++) {
    if (t <= stops[i][0] || i === stops.length - 1) {
      const [t0, c0] = stops[i - 1], [t1, c1] = stops[i];
      const u = clamp01((t - t0) / (t1 - t0 || 1));
      return [
        Math.round(c0[0] + (c1[0] - c0[0]) * u),
        Math.round(c0[1] + (c1[1] - c0[1]) * u),
        Math.round(c0[2] + (c1[2] - c0[2]) * u),
      ];
    }
  }
  return stops[0][1];
}

const H_STOPS = [
  [0.0, [82, 168, 224]],   // <= 3 m: azul claro
  [0.2, [76, 212, 192]],   // ~15 m: cian
  [0.5, [235, 192, 68]],   // ~33 m: ámbar
  [1.0, [236, 84, 112]],   // >= 63 m: coral/magenta
];
const heightColor = h => lerpStops(H_STOPS, (h - 3) / 60);

const HEAT_STOPS = [
  [0.0, [72, 214, 150]],   // fluido
  [0.45, [245, 192, 56]],  // lento
  [1.0, [244, 76, 68]],    // congestionado
];

const PARK_COL = {
  parque: [72, 208, 128],
  verde: [132, 218, 108],
  playa: [228, 198, 126],
  muelle: [120, 196, 224],
};

const rgba = (c, a) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;

// ---- capa 1: alturas GEM-15 / OSM ----
function drawAlturas(g, P, wb) {
  const low = [], high = [];
  gridQuery(wb[0], wb[1], wb[2], wb[3], b => {
    if (b.kind !== "b") return;
    const [x0, y0, x1, y1] = b.bb;
    if (x1 < wb[0] || x0 > wb[2] || y1 < wb[1] || y0 > wb[3]) return;
    if (xrayGemOnly && b.src !== "gem15") return;
    (b.z0 < -1 ? low : high).push({ b, d: P.depth(b.cx, b.cy) });
  });
  const byDepth = (a, b) => b.d - a.d;
  low.sort(byDepth);
  high.sort(byDepth);

  g.lineJoin = "round";
  const lw = Math.max(0.75, 0.9 * dpr);
  const paintBuilding = b => {
    const col = heightColor(b.h || 0);
    const isGem = b.src === "gem15";
    const aFace = isGem ? 0.34 : 0.24;
    const aRoof = isGem ? 0.54 : 0.38;
    const aEdge = isGem ? 0.85 : 0.55;

    g.beginPath();
    for (const pr of b.prisms) {
      const { base, top, apex, n } = prismPts(P, pr), p = pr.p;
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n, dx = p[2 * j] - p[2 * i], dy = p[2 * j + 1] - p[2 * i + 1];
        const nx = pr.ccw ? dy : -dy, ny = pr.ccw ? -dx : dx;
        if (!apex && !P.facing(nx, ny)) continue;
        const q = apex ? [base[i], base[j], apex] : [base[i], base[j], top[j], top[i]];
        q.forEach(([x, y], k) => (k ? g.lineTo(x, y) : g.moveTo(x, y)));
        g.closePath();
      }
    }
    g.fillStyle = rgba(col, aFace);
    g.fill();

    g.beginPath();
    for (const pr of b.prisms) {
      if (pr.apex) continue;
      const { top } = prismPts(P, pr);
      top.forEach(([x, y], k) => (k ? g.lineTo(x, y) : g.moveTo(x, y)));
      g.closePath();
    }
    g.fillStyle = rgba(col, aRoof);
    g.fill();

    g.lineWidth = lw;
    g.strokeStyle = rgba(col, aEdge);
    g.stroke();
  };

  for (const { b } of low) paintBuilding(b);
  for (const { b } of high) paintBuilding(b);
}

// ---- capa 2: mapa de calor del tráfico actual ----
const calor = new Map();
let lastHeatNow = 0;

function updateHeat(now) {
  const dt = lastHeatNow ? Math.min(0.25, Math.max(0, (now - lastHeatNow) / 1000)) : 0;
  lastHeatNow = now;
  const inst = new Map();
  for (const c of cars) {
    if (!c.e || !viva(c)) continue;
    const slow = 1 - clamp01((c.v || 0) / Math.max(0.5, c.vmax || 8));
    const stop = c.wait > 0 || c.pare > 0 || (c.v || 0) < 0.35 ? 1 : 0;
    const w = (0.32 + 0.68 * Math.max(slow, stop)) * Math.min(1.2, (c.len || 4) / Math.max(10, c.e.len));
    inst.set(c.e, Math.min(1, (inst.get(c.e) || 0) + w));
  }
  const decay = calor.size === 0 ? 0 : Math.exp(-dt * 1.4);
  for (const e of redVial) {
    if (e.L.hw === "busway") continue;
    const prev = calor.get(e) || 0;
    const cur = inst.get(e) || 0;
    const next = prev * decay + cur * (1 - decay);
    if (next > 0.005) calor.set(e, next);
    else calor.delete(e);
  }
}

function edgeVisible(e, wb) {
  const x0 = Math.min(e.a.x, e.b.x), x1 = Math.max(e.a.x, e.b.x);
  const y0 = Math.min(e.a.y, e.b.y), y1 = Math.max(e.a.y, e.b.y);
  return x1 >= wb[0] && x0 <= wb[2] && y1 >= wb[1] && y0 <= wb[3];
}

function primaryEdge(e) {
  if (!e.rev) return true;
  if (e.a.x !== e.b.x) return e.a.x < e.b.x;
  return e.a.y < e.b.y;
}

function drawTrafico(g, P, wb, now) {
  updateHeat(now);
  const u = ISO_S * P.unit;
  g.save();
  g.lineCap = g.lineJoin = "round";

  // red vial base tenue
  g.beginPath();
  for (const e of redVial) {
    if (e.L.hw === "busway" || !primaryEdge(e) || !edgeVisible(e, wb)) continue;
    g.moveTo(...P.p(e.a.x, e.a.y, e.a.z || 0));
    g.lineTo(...P.p(e.b.x, e.b.y, e.b.z || 0));
  }
  g.lineWidth = Math.max(1 * dpr, 2.2 * u);
  g.strokeStyle = "rgba(142, 197, 214, 0.14)";
  g.stroke();

  // tramos con tráfico activo en cubetas de color para minimizar draw calls
  const buckets = [[], [], [], [], []];
  for (const e of redVial) {
    if (e.L.hw === "busway" || !primaryEdge(e) || !edgeVisible(e, wb)) continue;
    const h = Math.min(1, Math.max(calor.get(e) || 0, e.rev ? calor.get(e.rev) || 0 : 0));
    if (h < 0.025) continue;
    const bi = Math.min(4, Math.floor(h * 5));
    buckets[bi].push([e, h]);
  }
  for (let i = 0; i < buckets.length; i++) {
    const list = buckets[i];
    if (!list.length) continue;
    const t = (i + 0.5) / 5;
    const col = lerpStops(HEAT_STOPS, t);
    g.beginPath();
    for (const [e] of list) {
      g.moveTo(...P.p(e.a.x, e.a.y, e.a.z || 0));
      g.lineTo(...P.p(e.b.x, e.b.y, e.b.z || 0));
    }
    g.lineWidth = Math.max(2.2 * dpr, 4.2 * u);
    g.strokeStyle = rgba(col, 0.28 + 0.25 * t);
    g.stroke();

    g.lineWidth = Math.max(1.2 * dpr, 2.1 * u);
    g.strokeStyle = rgba(col, 0.85);
    g.stroke();
  }

  // semáforos activos en pantalla
  const LUZ_COL = { v: [70, 225, 120], a: [255, 190, 40], r: [240, 52, 44] };
  const r = Math.max(2 * dpr, 1.4 * u);
  for (const sm of semaforos) {
    if (sm.x < wb[0] || sm.x > wb[2] || sm.y < wb[1] || sm.y > wb[3]) continue;
    const [sx, sy] = P.p(sm.x, sm.y, (sm.z || 0) + 3.5);
    const col = LUZ_COL[luz(sm, 0)] || LUZ_COL.r;
    g.beginPath();
    g.arc(sx, sy, r, 0, Math.PI * 2);
    g.fillStyle = rgba(col, 0.9);
    g.fill();
  }
  g.restore();
}

// ---- capa 3: áreas verdes y arbolado ----
function drawVerde(g, P, wb) {
  g.save();
  g.lineJoin = "round";
  for (const pk of scene.parks || []) {
    const p = pk.p;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let i = 0; i < p.length; i += 2) {
      if (p[i] < x0) x0 = p[i]; if (p[i] > x1) x1 = p[i];
      if (p[i + 1] < y0) y0 = p[i + 1]; if (p[i + 1] > y1) y1 = p[i + 1];
    }
    if (x1 < wb[0] || x0 > wb[2] || y1 < wb[1] || y0 > wb[3]) continue;
    const col = PARK_COL[claveParque(pk.t || {})] || PARK_COL.verde;
    const pz = pk.z || 0;
    g.beginPath();
    for (let i = 0; i < p.length; i += 2) {
      const [sx, sy] = P.p(p[i], p[i + 1], pz);
      i ? g.lineTo(sx, sy) : g.moveTo(sx, sy);
    }
    g.closePath();
    g.fillStyle = rgba(col, 0.34);
    g.fill();
    filo(g, 1.4 * dpr);
    g.lineWidth = 1.4 * dpr;
    g.strokeStyle = rgba(col, 0.92);
    g.stroke();
  }

  // árboles visibles en pantalla, ordenados de atrás hacia adelante
  const trees = [];
  gridQuery(wb[0], wb[1], wb[2], wb[3], t => {
    if (t.kind === "t") trees.push({ t, d: P.depth(t.x, t.y) });
  });
  trees.sort((a, b) => b.d - a.d);
  const u = ISO_S * P.unit;
  g.beginPath();
  for (const { t } of trees) {
    const [cx, cy] = P.p(t.x, t.y, t.z + t.h);
    const rx = Math.max(1.2 * dpr, t.r * u), ry = rx * 0.85;
    g.moveTo(cx + rx, cy);
    g.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
  }
  g.fillStyle = "rgba(92, 230, 146, 0.35)";
  g.fill();
  g.lineWidth = Math.max(0.7 * dpr, 0.8 * dpr);
  g.strokeStyle = "rgba(130, 245, 175, 0.75)";
  g.stroke();
  g.restore();
}

// ---- capa 4: rutas de transporte y ciclovías ----
function drawRutas(g, P, wb) {
  const u = ISO_S * P.unit;
  g.save();
  g.lineCap = g.lineJoin = "round";

  // ciclovías
  g.beginPath();
  for (const w of scene.walks || []) {
    if (w.hw !== "cycleway") continue;
    const p = w.p, zl = w.z;
    for (let i = 0; i < p.length; i += 2) {
      const [sx, sy] = P.p(p[i], p[i + 1], zl ? zl[i / 2] : 0);
      i ? g.lineTo(sx, sy) : g.moveTo(sx, sy);
    }
  }
  g.setLineDash([4 * dpr, 4 * dpr]);
  g.lineWidth = Math.max(1.3 * dpr, 1.8 * u);
  g.strokeStyle = "rgba(96, 232, 196, 0.82)";
  g.stroke();
  g.setLineDash([]);

  // combis, coasters y micros (rutas simuladas de transito.js)
  for (const rt of rutas) {
    const col = rgb(rt.librea.franjas[0]);
    g.beginPath();
    let prev = null;
    for (const e of rt.tramos) {
      if (!edgeVisible(e, wb)) { prev = null; continue; }
      if (e.a !== prev) g.moveTo(...P.p(e.a.x, e.a.y, e.a.z || 0));
      g.lineTo(...P.p(e.b.x, e.b.y, e.b.z || 0));
      prev = e.b;
    }
    g.globalAlpha = 0.78;
    g.lineWidth = Math.max(2.6 * dpr, 2.8 * u);
    g.strokeStyle = "rgba(14, 13, 19, .65)";
    g.stroke();
    g.lineWidth = Math.max(1.4 * dpr, 1.5 * u);
    g.strokeStyle = col;
    g.stroke();
  }
  g.globalAlpha = 1;

  // corredor del Metropolitano (busway) y estaciones
  g.beginPath();
  for (const e of redVial) {
    if (e.L.hw !== "busway" || !primaryEdge(e) || !edgeVisible(e, wb)) continue;
    g.moveTo(...P.p(e.a.x, e.a.y, e.a.z || 0));
    g.lineTo(...P.p(e.b.x, e.b.y, e.b.z || 0));
  }
  filo(g, Math.max(2.2 * dpr, 3 * u));
  g.lineWidth = Math.max(2.2 * dpr, 3 * u);
  g.strokeStyle = "rgb(96, 158, 238)";
  g.stroke();

  const r = Math.max(3.5 * dpr, 3 * u);
  for (const st of metroSt) {
    if (!st.mods?.length) continue;
    let mx = 0, my = 0;
    for (const [, x, y] of st.mods) { mx += x; my += y; }
    mx /= st.mods.length; my /= st.mods.length;
    if (mx < wb[0] || mx > wb[2] || my < wb[1] || my > wb[3]) continue;
    const [sx, sy] = P.p(mx, my, 2);
    g.beginPath();
    g.arc(sx, sy, r, 0, Math.PI * 2);
    g.fillStyle = "#f4f1e8";
    g.fill();
    g.lineWidth = 1.6 * dpr;
    g.strokeStyle = "rgb(34, 78, 150)";
    g.stroke();
    if (st.name && u >= 1.1) {
      g.font = `600 ${Math.round(10 * dpr)}px "Martian Mono", ui-monospace, monospace`;
      g.textAlign = "left";
      g.textBaseline = "middle";
      g.fillStyle = "rgba(14, 13, 19, .8)";
      const tw = g.measureText(st.name).width;
      g.fillRect(sx + r + 3 * dpr, sy - 7 * dpr, tw + 8 * dpr, 14 * dpr);
      g.fillStyle = "#ece8de";
      g.fillText(st.name, sx + r + 7 * dpr, sy);
    }
  }
  g.restore();
}

// ---- dibujado principal sobre #fx ----
export function drawRadiografia(P, now) {
  if (!xrayOn || !scene) return;
  const W = fx.width, H = fx.height;
  const wb = visibleWorldBox(P);

  // velo oscuro atenuador para lectura de laboratorio
  fctx.save();
  fctx.setTransform(1, 0, 0, 1, 0, 0);
  fctx.fillStyle = "rgba(14, 13, 19, 0.56)";
  fctx.fillRect(0, 0, W, H);
  fctx.restore();

  if (xrayCapa === "trafico") {
    drawTrafico(fctx, P, wb, now);
    return;
  }

  const key = [xrayCapa, xrayGemOnly, W, H, P.G[0], P.G[1], P.G[2], P.G[3], P.ex, P.ey, P.hx, P.hy, scene];
  if (!sameKey(key, cacheKey)) {
    if (cache.width !== W || cache.height !== H) {
      cache.width = W;
      cache.height = H;
      cctx = cache.getContext("2d");
    } else {
      cctx.setTransform(1, 0, 0, 1, 0, 0);
      cctx.clearRect(0, 0, W, H);
    }
    if (xrayCapa === "alturas") drawAlturas(cctx, P, wb);
    else if (xrayCapa === "verde") drawVerde(cctx, P, wb);
    else if (xrayCapa === "rutas") drawRutas(cctx, P, wb);
    cacheKey = key;
  }
  fctx.drawImage(cache, 0, 0);
}

// ---- UI y control ----
const LEYENDA = {
  alturas: () => T("Altura: ≤ 6 m azul · 15 m cian · 30 m ámbar · ≥ 60 m coral", "Height: ≤ 6 m blue · 15 m cyan · 30 m amber · ≥ 60 m coral"),
  trafico: () => T("Tráfico vivo: verde fluido · ámbar lento · rojo congestionado", "Live traffic: green flowing · amber slow · red congested"),
  verde: () => T("Verde: parques y árboles · arena: playas · cian: muelles", "Green: parks & trees · sand: beaches · cyan: piers"),
  rutas: () => T("Azul: Metropolitano · colores: combis/micros · guion: ciclovías", "Blue: Metropolitano · colors: buses · dashed: bike lanes"),
};

function syncUI() {
  const btn = $("radiob"), panel = $("radiografias"), gem = $("radiogem"), ley = $("radioley"), off = $("radiooff");
  if (!btn || !panel) return;
  btn.setAttribute("aria-pressed", xrayOn);
  btn.setAttribute("aria-expanded", !panel.hidden);
  for (const b of panel.querySelectorAll("[data-rx]")) {
    b.setAttribute("aria-pressed", xrayOn && b.dataset.rx === xrayCapa);
  }
  if (gem) {
    gem.hidden = !xrayOn || xrayCapa !== "alturas";
    gem.setAttribute("aria-pressed", xrayGemOnly);
  }
  if (off) off.hidden = !xrayOn;
  if (ley) ley.textContent = xrayOn ? LEYENDA[xrayCapa]() : T("Elige una capa para inspeccionar la muestra", "Pick a layer to inspect the sample");
}

export function setRadiografia(on, capa = xrayCapa) {
  if (XRAY_CAPAS.includes(capa)) xrayCapa = capa;
  xrayOn = !!on;
  if (!xrayOn) { calor.clear(); lastHeatNow = 0; }
  invalidaRadiografia();
  syncUI();
  anotar();
  schedule();
}

export function setCapaRadiografia(capa) {
  if (!XRAY_CAPAS.includes(capa)) return;
  setRadiografia(true, capa);
}

export function setGemOnly(on) {
  xrayGemOnly = !!on;
  invalidaRadiografia();
  syncUI();
  schedule();
}

export function abrirRadiografia(open) {
  const panel = $("radiografias");
  if (!panel) return;
  const show = open ?? panel.hidden;
  if (show && $("horas") && !$("horas").hidden) $("hora").click();
  panel.hidden = !show;
  if (show && !xrayOn) setRadiografia(true, xrayCapa);
  else syncUI();
}

export function iniciarRadiografia() {
  const btn = $("radiob"), panel = $("radiografias"), gem = $("radiogem"), off = $("radiooff");
  if (!btn || !panel) return;
  btn.onclick = () => abrirRadiografia();
  for (const b of panel.querySelectorAll("[data-rx]")) {
    b.onclick = () => setCapaRadiografia(b.dataset.rx);
  }
  if (gem) gem.onclick = () => setGemOnly(!xrayGemOnly);
  if (off) off.onclick = () => { setRadiografia(false); abrirRadiografia(false); };
  syncUI();
}

// Dia y noche: el tinte segun la hora, las ventanas y faroles que se prenden y los faros de los autos. Ver docs/visor.md.
import { EN, T } from "./idioma.js";
import { clamp01, inPoly, lift } from "./util.js";
import { $, cv, fx } from "./lienzos.js";
import { dpr, ISO_S, TINY_PPM, animOn, sel, anim, scene, PLAT, metroSt } from "./estado.js";
import { fountains, drawFountain } from "./piletas.js";
import { EST } from "./partido.js";
import { yoDeNoche } from "./caminar.js";
import { ART, bbIn, cars, viva } from "./transito.js";
import { drawOccluded, gridQuery, platRings } from "./siluetas.js";
import { drawSelection } from "./ficha.js";
import { hiddenTiny, isLow } from "./moviles.js";
import { lucesAviones } from "./aviones.js";
import { lucesAeropuerto } from "./aeropuerto.js";
import { ahora } from "./fechas.js";

// lo que viene de index.html (el bucle y la direccion de la pagina): se conecta una vez, al cargar
let schedule, anotar, cieloOver = () => {};
export function conectarNoche(d) {
  ({ schedule, anotar } = d);
  if (d.cieloOver) cieloOver = d.cieloOver;  // el velo de la garua (visor/garua.js), entre las luces y los faros
}

// ======== dia y noche ========
// Los cuadros no se vuelven a renderizar: encima de la capa viva va un tinte (#tint, multiply) segun la hora
// y, encima, las luces. #glow tiene las ventanas encendidas y los faroles: se dibuja solo cuando cambia la
// vista o cuantas ventanas hay prendidas (por partes, ver mas abajo), con un margen alrededor de la pantalla, y al arrastrar o hacer zoom
// se corre y escala con CSS. #beam tiene los faros de autos y buses (y la seleccion), en cada cuadro.
// Oclusion de #glow: de pintor, como el render. De atras hacia adelante, cada edificio (y de cerca cada
// arbol) borra lo que tapa antes de prender lo suyo; lo de la Costa Verde va primero y la meseta lo borra
// donde la tapa. Los faros prueban un solo punto con hiddenTiny, como los moviles de lejos.
const tintEl = $("tint"), glow = $("glow"), beam = $("beam");
const gctx = glow.getContext("2d"), bctx = beam.getContext("2d");
const DAY_SEC = 240;  // un dia entero del ciclo, en segundos
export const NIGHT_MODES = ["ahora", "auto", "dia", "noche"], NIGHT_FIX = { dia: 12, noche: 22 };
// la hora del dispositivo de quien mira (su reloj y su zona horaria), con minutos y segundos; corrida si
// hay una fecha forzada con hora (&fecha=12-31T23:59, visor/fechas.js)
const localHour = () => { const d = ahora(); return d.getHours() + d.getMinutes() / 60 + d.getSeconds() / 3600; };
export let nightMode = "ahora", hour = localHour();
let nightLast = 0, nightLabel = "", tintCss = "", glowOn = false, glowOp = "";
// la hora tal cual, sin tocar el modo (la que viene en la direccion de la pagina); despues va setNightMode()
export function fijarHora(h) { hour = h; }
// claves [hora, valores...]; entre claves, lineal
const TINT = [[0, 66, 78, 138], [5, 66, 78, 138], [5.75, 150, 128, 170], [6.5, 255, 196, 168], [7.5, 255, 255, 255],
  [16.5, 255, 255, 255], [17.5, 255, 214, 160], [18.2, 240, 150, 118], [18.8, 128, 108, 168], [19.5, 66, 78, 138],
  [24, 66, 78, 138]];
const LEVEL = [[0, 1], [5.4, 1], [6.4, 0], [17.6, 0], [18.7, 1], [24, 1]];  // luces: 0 apagadas, 1 de noche
const WINF = [[0, .22], [2, .13], [5, .12], [6, .22], [7, .2], [17, .3], [19, .5], [22, .42], [24, .22]];  // ventanas prendidas
function keyAt(K, h) {
  h = ((h % 24) + 24) % 24;
  let i = 1;
  while (i < K.length - 1 && K[i][0] < h) i++;
  const a = K[i - 1], b = K[i], t = clamp01((h - a[0]) / (b[0] - a[0] || 1));
  return a.slice(1).map((v, k) => v + (b[k + 1] - v) * t);
}
// la luz a la hora h: color del tinte, nivel de las luces y fraccion de ventanas prendidas (en pasos de 5 %,
// para que #glow se redibuje pocas veces)
export function lightAt(h) {
  const t = keyAt(TINT, h).map(Math.round);
  return { tint: t, level: keyAt(LEVEL, h)[0], win: Math.round(keyAt(WINF, h)[0] * 20) / 20 };
}
export const phaseName = h => EN ? (h < 5.4 ? "Late night" : h < 7 ? "Dawn" : h < 17 ? "Day" : h < 19 ? "Dusk" : "Night")
  : h < 5.4 ? "Madrugada" : h < 7 ? "Amanecer" : h < 17 ? "Día" : h < 19 ? "Atardecer" : "Noche";
export function fmtHour(h) {
  const m = Math.floor(h * 12) * 5 % 1440;  // de a 5 minutos
  return `${String(m / 60 | 0).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
}

// ---- control ----
const horaBtn = $("hora"), horas = $("horas"), slider = $("hslider");
const modeBtns = [...horas.querySelectorAll("[data-modo]")];
function applyHour() {
  const L = lightAt(hour), css = L.tint.join() === "255,255,255" ? "" : `rgb(${L.tint})`;
  if (css !== tintCss) {
    tintCss = css;
    tintEl.style.display = css ? "" : "none";
    if (css) tintEl.style.backgroundColor = css;
  }
  const label = `${phaseName(hour)} ${fmtHour(hour)}`;
  if (label !== nightLabel) {
    nightLabel = label;
    $("horaf").textContent = phaseName(hour); $("horat").textContent = fmtHour(hour);
    horaBtn.setAttribute("aria-label", T("Hora del mapa: ", "Map time: ") + label);
    document.body.classList.toggle("noche", L.level >= .5);  // la interfaz se oscurece un punto con el mapa
    if (document.activeElement !== slider) slider.value = Math.round(hour * 4) / 4;
  }
  return L;
}
export function setNightMode(m) {
  if (m === "lima") m = "ahora";  // el modo de antes (la hora de Lima) es ahora la del dispositivo
  nightMode = m;
  if (m in NIGHT_FIX) hour = NIGHT_FIX[m];
  if (m === "ahora") hour = localHour();
  for (const b of modeBtns) b.setAttribute("aria-pressed", b.dataset.modo === m);
  applyHour();
  anotar();
  schedule();
}
// en el ciclo, cambiar la hora lo adelanta o atrasa; en otro modo la deja fija ahi
export function setHour(h) {
  hour = ((+h % 24) + 24) % 24;
  if (nightMode !== "auto") setNightMode("fija");
  else { applyHour(); schedule(); }
}
// los controles de la hora y el primer tinte: lo llama index.html una vez, despues de conectarNoche()
export function iniciarNoche() {
  horaBtn.onclick = () => {
    horas.hidden = !horas.hidden;
    horaBtn.setAttribute("aria-expanded", !horas.hidden);
  };
  for (const b of modeBtns) b.onclick = () => setNightMode(b.dataset.modo);
  slider.oninput = () => setHour(+slider.value);
  addEventListener("keydown", e => {
    if (e.ctrlKey || e.metaKey || e.altKey || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || e.target.isContentEditable || $("ayuda").open || $("busca").open || e.key.toLowerCase() !== "n") return;
    setNightMode(NIGHT_MODES[(NIGHT_MODES.indexOf(nightMode) + 1) % NIGHT_MODES.length]);
  });
  applyHour();
}

// ---- lo que se prende: ventanas de cada edificio y faroles (se calcula una vez, la primera noche) ----
export let lamps = null;
function hash(a, b) {
  let h = Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
// ventanas como en render.py: una cada ~3.2 m por cara, un piso cada 3 m, sin la planta baja si hay pisos.
// Cada una tiene un umbral fijo: con mas noche se prenden las de umbral mas bajo, siempre las mismas
// Ademas del cuerpo base, las partes con "w" (la torre de una ficha) tambien llevan ventanas; sus caras
// siguen numeradas despues de las del cuerpo (pr.wo es el primer numero de cada prisma)
function prepWindows(b, i) {
  if (b.t && b.t.building === "stadium") return;  // las tribunas no tienen pisos de ventanas
  const edges = [], list = [];
  let ne = 0;
  b.prisms.forEach((pr, q) => {
    const p = pr.p, n = p.length / 2, h = pr.z1 - pr.z0;
    if ((q && !pr.w) || pr.apex || h <= 4) return;
    const floors = Math.floor((h - 1) / 3), f0 = !q && h >= 7 ? 1 : 0;
    pr.wo = ne;
    for (let e = 0; e < n; e++) {
      const j = (e + 1) % n, x0 = p[2 * e], y0 = p[2 * e + 1], dx = p[2 * j] - x0, dy = p[2 * j + 1] - y0;
      const L = Math.hypot(dx, dy) || 1, nw = Math.floor(L / 3.2);
      edges.push(x0, y0, dx / L, dy / L, pr.ccw ? dy : -dy, pr.ccw ? -dx : dx);
      for (let k = 0; k < nw; k++) for (let f = f0; f < floors; f++)
        list.push([hash(i * 131 + ne + e, k * 977 + f), ne + e, (k + 0.5) * L / nw, pr.z0 + f * 3 + 1]);
    }
    ne += n;
  });
  if (!list.length) return;
  list.sort((u, v) => u[0] - v[0]);
  const arr = new Float32Array(list.length * 3);
  list.forEach((w, k) => { arr[3 * k] = w[1]; arr[3 * k + 1] = w[2]; arr[3 * k + 2] = w[3]; });
  const r = hash(i, 7);
  b.win = { edges, list: arr, n: list.length, face: new Uint8Array(ne),
            col: r < .68 ? "rgb(255,204,120)" : r < .9 ? "rgb(214,228,255)" : "rgb(255,168,92)" };
}
// faroles: a lo largo de las calles, a cada lado y alternados (~30 m), y por los senderos de los parques y
// el malecon (~22 m); nunca dentro de un edificio ni dos casi en el mismo lugar
function prepNight() {
  lamps = [];
  const seen = new Set();
  const keyOf = (x, y) => ((Math.round(x / 9) + 32768) << 16) | ((Math.round(y / 9) + 32768) & 0xffff);
  // las estaciones del Metropolitano: un tubo de luz fria bajo el techo de cada modulo, sobre el anden
  const byId = metroSt.length ? new Map(scene.buildings.map(b => [b.id, b])) : null;
  for (const st of metroSt) for (const [id, x, y] of st.mods) {
    const b = byId.get(id);
    if (!b) continue;
    seen.add(keyOf(x, y));
    lamps.push({ kind: "l", x, y, z: b.z0 + (b.nave || 0), low: b.z0 < -1, st: true });
  }
  const put = (x, y, z) => {
    const key = keyOf(x, y);
    if (seen.has(key) || !bbIn(x, y)) return;
    let inside = false;
    gridQuery(x, y, x, y, o => {
      if (!inside && o.prisms && x >= o.bb[0] && x <= o.bb[2] && y >= o.bb[1] && y <= o.bb[3] && o.prisms.some(pr => inPoly(pr.p, x, y))) inside = true;
    });
    if (inside) return;
    seen.add(key);
    lamps.push({ kind: "l", x, y, z, low: isLow(z, x, y) });
  };
  const along = (L, gap, off) => {
    const p = L.p, zl = L.z;
    let s = gap / 2, side = 1;
    for (let i = 0; i + 3 < p.length; i += 2) {
      const x0 = p[i], y0 = p[i + 1], dx = p[i + 2] - x0, dy = p[i + 3] - y0, len = Math.hypot(dx, dy);
      if (!len) continue;
      const ux = dx / len, uy = dy / len, z0 = zl ? zl[i / 2] : 0, z1 = zl ? zl[i / 2 + 1] : 0;
      for (; s < len; s += gap, side = -side) put(x0 + ux * s + uy * off * side, y0 + uy * s - ux * off * side, z0 + (z1 - z0) * s / len);
      s -= len;
    }
  };
  for (const L of scene.roads) along(L, 30, (L.w || 6) / 2 + 1);
  for (const L of scene.walks) if (L.pk) along(L, 22, 1.5);
}
function sprite(n, stops) {
  const c = document.createElement("canvas");
  c.width = c.height = n;
  const g = c.getContext("2d"), gr = g.createRadialGradient(n / 2, n / 2, 0, n / 2, n / 2, n / 2);
  for (const [o, col] of stops) gr.addColorStop(o, col);
  g.fillStyle = gr; g.fillRect(0, 0, n, n);
  return c;
}
const POOL = sprite(64, [[0, "rgba(255,206,130,.5)"], [0.45, "rgba(255,190,110,.2)"], [1, "rgba(255,180,100,0)"]]);
const HEAD = sprite(16, [[0, "rgba(255,250,228,1)"], [0.35, "rgba(255,226,160,.8)"], [1, "rgba(255,200,120,0)"]]);
const STPOOL = sprite(64, [[0, "rgba(226,240,255,.65)"], [0.5, "rgba(206,228,255,.28)"], [1, "rgba(196,220,255,0)"]]);
const FARL = sprite(32, [[0, "rgba(255,240,200,1)"], [0.12, "rgba(255,214,150,.75)"], [0.4, "rgba(255,190,110,.25)"], [1, "rgba(255,180,100,0)"]]);
const CONE = (() => {  // haz de los faros en el suelo, hacia +x
  const c = document.createElement("canvas"); c.width = 64; c.height = 32;
  const g = c.getContext("2d"), gr = g.createLinearGradient(0, 0, 64, 0);
  gr.addColorStop(0, "rgba(255,236,190,.5)"); gr.addColorStop(1, "rgba(255,236,190,0)");
  g.fillStyle = gr; g.beginPath(); g.moveTo(0, 12); g.lineTo(64, 0); g.lineTo(64, 32); g.lineTo(0, 20); g.fill();
  return c;
})();

// ---- #glow: ventanas y faroles, con oclusion de pintor ----
export let gk = null;  // con que vista se dibujo #glow, y como se lo corre/escala ahora
let settle = 0, sharpen = false;
// Redibujar #glow de una vez cuesta 30-75 ms y se notaba como un tiron al arrastrar de noche. Por eso, antes
// de que la vista se salga del margen (o al quedarse quieta tras un zoom, o al cambiar cuantas ventanas hay
// prendidas), la capa nueva se dibuja por partes en un lienzo aparte, SLICE ms por cuadro, mientras se sigue
// viendo la vieja corrida con CSS; al terminar se copia a #glow. Si la vista se sale del margen (o de la
// escala) antes de que este lista, se sigue con la vieja aunque no llegue a un borde o se vea borrosa, y al
// terminar se encadena otro trabajo: redibujar de una vez ahi era el cuadro de 40-110 ms que se notaba al
// arrastrar y con la rueda. De una vez solo la primera vez, al cambiar el tamano, tras un giro o si la vista
// salta en un solo cuadro (buscador, minimapa), que ahi no hay movimiento que cortar.
const back = document.createElement("canvas"), backCtx = back.getContext("2d");
const SLICE = 6, REDO = 0.6;  // ms por cuadro; empezar cuando lo que sobra del margen baja de REDO * M
let job = null;  // { it: el generador, gk: la vista con que se dibuja, done }
const glowSize = () => { const W = fx.width, H = fx.height, M = Math.round(0.18 * Math.max(W, H)); return [W, H, M, W + 2 * M, H + 2 * M]; };
function renderGlow(P, win) {
  job = null;  // comparten o._d y las caras de las ventanas: el de una vez gana
  const [, , , CW, CH] = glowSize();
  if (glow.width !== CW || glow.height !== CH) {
    glow.width = CW; glow.height = CH; glow.style.width = CW / dpr + "px"; glow.style.height = CH / dpr + "px";
  }
  gk = glowGen(P, win, gctx, 0).next().value;
}
// S, TX, TY: la vista del trabajo adelantada hacia donde va el arrastre o el zoom (pantalla * S + T)
function startJob(P, win, S = 1, TX = 0, TY = 0) {
  if (job && !job.done && job.win === win) return;  // ya hay uno en camino: que termine
  const [, , , CW, CH] = glowSize();
  if (back.width !== CW || back.height !== CH) { back.width = CW; back.height = CH; }
  // glowGen solo mira G, ex, ey, hx, hy, unit, depth y facing; los dos ultimos no dependen de escala ni corrimiento
  if (S !== 1 || TX || TY) P = { __proto__: P, G: P.G.map(v => v * S), ex: S * P.ex + TX, ey: S * P.ey + TY, hx: S * P.hx, hy: S * P.hy, unit: S * P.unit };
  const j = job = { it: glowGen(P, win, backCtx, SLICE), win, gk: null, done: false };
  const pump = () => {
    if (job !== j) return;
    let r;
    try { r = j.it.next(); } catch (e) { job = null; throw e; }  // que no quede trabado: el proximo empieza de cero
    if (r.done) { j.gk = r.value; j.done = true; schedule(); } else requestAnimationFrame(pump);
  };
  requestAnimationFrame(pump);
}
// el terminado se usa si la vista sigue siendo la suya corrida o escalada
function adopt(P) {
  const k = job.gk;
  job = null;
  if (k.W !== fx.width || k.H !== fx.height) return;
  const t = related(k, P);
  if (!t) return;
  if (!covers(k, t)) {  // llego tarde: sirve si lo que hay tampoco alcanza (es mas nuevo), no si alcanza
    const u = gk && gk.W === k.W && gk.H === k.H && gk.win !== -1 ? related(gk, P) : null;
    if (u && covers(gk, u)) return;
  }
  const CW = k.W + 2 * k.M, CH = k.H + 2 * k.M;
  if (glow.width !== CW || glow.height !== CH) {
    glow.width = CW; glow.height = CH; glow.style.width = CW / dpr + "px"; glow.style.height = CH / dpr + "px";
  }
  gctx.setTransform(1, 0, 0, 1, 0, 0); gctx.globalCompositeOperation = "copy"; gctx.globalAlpha = 1;
  gctx.drawImage(back, 0, 0);
  gctx.globalCompositeOperation = "source-over";
  gk = k;
}
// el borde de la meseta como un solo camino, en metros, con los huecos al reves (con "nonzero" restan)
let platP = null, platDe = null;
function platPath() {
  const rs = platRings();
  if (platDe === rs) return platP;
  const p = new Path2D();
  for (const [r, neg] of rs) {
    const n = r.length / 2;
    let A = 0;
    for (let i = 0, j = n - 1; i < n; j = i++) A += r[2 * j] * r[2 * i + 1] - r[2 * i] * r[2 * j + 1];
    if ((A >= 0) !== neg) { p.moveTo(r[0], r[1]); for (let i = 1; i < n; i++) p.lineTo(r[2 * i], r[2 * i + 1]); }
    else { p.moveTo(r[2 * n - 2], r[2 * n - 1]); for (let i = n - 2; i >= 0; i--) p.lineTo(r[2 * i], r[2 * i + 1]); }
    p.closePath();
  }
  platDe = rs;
  return platP = p;
}
// dibuja #glow para la vista P en g; con slice > 0 cede (yield) cada slice ms y hay que llamarlo de nuevo
function* glowGen(P, win, g, slice) {
  let ts = performance.now(), spent = 0, n = 0;
  const tired = () => slice > 0 && (++n & 15) === 0 && performance.now() - ts > slice;
  if (!lamps) prepNight();
  const [W, H, M, CW, CH] = glowSize();
  const [a, b, c, d] = P.G, ex = P.ex + M, ey = P.ey + M, hx = P.hx, hy = P.hy;
  g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = "source-over"; g.globalAlpha = 1;
  g.clearRect(0, 0, CW, CH);
  const pxm = ISO_S * P.unit, tiny = pxm < TINY_PPM, small = pxm < 1.4, dot = Math.max(1, Math.round(pxm * 0.9));
  const X = (x, y, z) => a * x + c * y + ex + hx * z, Y = (x, y, z) => b * x + d * y + ey + hy * z;
  const inC = (x0, y0, x1, y1) => x1 > -M && x0 < W + M && y1 > -M && y0 < H + M;
  // lo que hay que dibujar, en dos niveles, de atras hacia adelante
  const low = [], up = [];
  // caja en pantalla de cada edificio: como la proyeccion es lineal, cada termino se minimiza por separado
  const mn = (k, u, v) => k < 0 ? k * v : k * u, mx = (k, u, v) => k < 0 ? k * u : k * v;
  for (let i = 0; i < scene.buildings.length; i++) {
    const o = scene.buildings[i];
    if (tired()) { spent += performance.now() - ts; yield; ts = performance.now(); }
    const [x0, y0, x1, y1] = o.bb, z0 = o.z0, z1 = o.top;
    if (!inC(mn(a, x0, x1) + mn(c, y0, y1) + mn(hx, z0, z1) + ex - M, mn(b, x0, x1) + mn(d, y0, y1) + mn(hy, z0, z1) + ey - M,
             mx(a, x0, x1) + mx(c, y0, y1) + mx(hx, z0, z1) + ex - M, mx(b, x0, x1) + mx(d, y0, y1) + mx(hy, z0, z1) + ey - M)) continue;
    if (!o.win && o._winDone === undefined) { o._winDone = true; prepWindows(o, i); }
    o._d = P.depth(o.cx, o.cy); o.z0 < -1 ? low.push(o) : up.push(o);
  }
  const lr = 9 * pxm + 2;
  for (const o of lamps) {
    if (tired()) { spent += performance.now() - ts; yield; ts = performance.now(); }
    const sx = X(o.x, o.y, o.z) - M, sy = Y(o.x, o.y, o.z) - M;
    if (!inC(sx - lr, sy - lr - 7 * pxm, sx + lr, sy + lr)) continue;
    o._d = P.depth(o.x, o.y) - (o.st ? 12 : 0); o.low ? low.push(o) : up.push(o);  // la estacion: despues de su techo
  }
  if (!tiny) for (const o of scene.trees) {
    if (tired()) { spent += performance.now() - ts; yield; ts = performance.now(); }
    const sx = X(o.x, o.y, o.z + o.h) - M, sy = Y(o.x, o.y, o.z + o.h) - M, r = o.r * pxm + 1;
    if (!inC(sx - r, sy - r, sx + r, sy + r)) continue;
    o._d = P.depth(o.x, o.y); o.z < -1 ? low.push(o) : up.push(o);
  }
  // borrar (destination-out) o prender (source-over): se juntan en un solo camino hasta que cambia el modo
  let mode = 0, style = "";
  const flush = () => {
    if (mode === 1) { g.globalCompositeOperation = "destination-out"; g.fillStyle = "#000"; g.fill(); }
    else if (mode === 2) { g.globalCompositeOperation = "source-over"; g.fillStyle = style; g.fill(); }
    mode = 0;
  };
  const begin = (m, s = "") => { if (m !== mode || s !== style) { flush(); mode = m; style = s; g.beginPath(); } };
  const xs = [], ys = [];
  const poly = (neg = false) => {  // todos con la misma orientacion: con "nonzero" se suman, nunca se anulan
    let A = 0;                       // (salvo neg: un hueco, que resta)
    for (let i = 0, j = xs.length - 1; i < xs.length; j = i++) A += xs[j] * ys[i] - xs[i] * ys[j];
    if ((A >= 0) !== neg) { g.moveTo(xs[0], ys[0]); for (let i = 1; i < xs.length; i++) g.lineTo(xs[i], ys[i]); }
    else { g.moveTo(xs[xs.length - 1], ys[ys.length - 1]); for (let i = xs.length - 2; i >= 0; i--) g.lineTo(xs[i], ys[i]); }
    g.closePath(); xs.length = ys.length = 0;
  };
  const building = o => {
    begin(1);
    const w = o.win;
    for (let q = 0; q < o.prisms.length; q++) {
      const pr = o.prisms[q], p = pr.p, n = p.length / 2;
      let cx = 0, cy = 0;
      if (pr.apex) for (let i = 0; i < n; i++) { cx += p[2 * i] / n; cy += p[2 * i + 1] / n; }
      else { for (let i = 0; i < n; i++) { xs.push(X(p[2 * i], p[2 * i + 1], pr.z1)); ys.push(Y(p[2 * i], p[2 * i + 1], pr.z1)); } poly(); }
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n, dx = p[2 * j] - p[2 * i], dy = p[2 * j + 1] - p[2 * i + 1];
        const f = P.facing(pr.ccw ? dy : -dy, pr.ccw ? -dx : dx);
        if (w && pr.wo !== undefined) w.face[pr.wo + i] = f;
        if (!f && !pr.apex) continue;
        xs.push(X(p[2 * i], p[2 * i + 1], pr.z0), X(p[2 * j], p[2 * j + 1], pr.z0));
        ys.push(Y(p[2 * i], p[2 * i + 1], pr.z0), Y(p[2 * j], p[2 * j + 1], pr.z0));
        if (pr.apex) { xs.push(X(cx, cy, pr.z1)); ys.push(Y(cx, cy, pr.z1)); }
        else { xs.push(X(p[2 * j], p[2 * j + 1], pr.z1), X(p[2 * i], p[2 * i + 1], pr.z1)); ys.push(Y(p[2 * j], p[2 * j + 1], pr.z1), Y(p[2 * i], p[2 * i + 1], pr.z1)); }
        poly();
      }
    }
    if (!w || win <= 0) return;
    const E = w.edges, Lw = w.list, nLit = Math.floor(w.n * win);
    begin(2, w.col);
    // de lejos, un punto por ventana (y no todas, para que no quede una mancha)
    for (let k = 0; k < nLit; k++) {
      const e = Lw[3 * k];
      if (!w.face[e] || (small && k % 2)) continue;
      const o6 = 6 * e, al = Lw[3 * k + 1], z = Lw[3 * k + 2], ux = E[o6 + 2], uy = E[o6 + 3];
      if (small) {
        const wx = E[o6] + ux * al, wy = E[o6 + 1] + uy * al;
        g.rect(Math.round(X(wx, wy, z + 0.7)), Math.round(Y(wx, wy, z + 0.7)), dot, dot);
        continue;
      }
      const wx = E[o6] + ux * (al - 0.65), wy = E[o6 + 1] + uy * (al - 0.65), sx = X(wx, wy, z), sy = Y(wx, wy, z);
      const Ex = (a * ux + c * uy) * 1.3, Ey = (b * ux + d * uy) * 1.3, Ux = hx * 1.4, Uy = hy * 1.4;
      g.moveTo(sx, sy); g.lineTo(sx + Ex, sy + Ey); g.lineTo(sx + Ex + Ux, sy + Ey + Uy); g.lineTo(sx + Ux, sy + Uy); g.closePath();
    }
  };
  const R = 9 / 32, hs = Math.max(1.5, pxm * 1.1);
  // de lejos, charco y foco en un solo sprite, sin transformar (el circulo de 9 m es una elipse alineada)
  const rw = 9 * Math.hypot(a, c), rh = 9 * Math.hypot(b, d);
  const lamp = o => {
    if (mode !== 3) { flush(); mode = 3; g.globalCompositeOperation = "lighter"; }
    const sx = X(o.x, o.y, o.z), sy = Y(o.x, o.y, o.z);
    if (tiny) { g.drawImage(FARL, sx - rw, sy - rh, 2 * rw, 2 * rh); return; }
    g.setTransform(a * R, b * R, c * R, d * R, sx, sy);  // el charco de luz, un circulo de 9 m en el suelo
    g.drawImage(o.st ? STPOOL : POOL, -32, -32);
    g.setTransform(1, 0, 0, 1, 0, 0);
    if (o.st) return;  // la de la estacion va bajo el techo: sin foco a la vista
    g.drawImage(HEAD, X(o.x, o.y, o.z + 6) - hs, Y(o.x, o.y, o.z + 6) - hs, 2 * hs, 2 * hs);
  };
  const tree = o => {
    begin(1);
    const cx = X(o.x, o.y, o.z + o.h), cy = Y(o.x, o.y, o.z + o.h), rx = o.r * pxm + 0.5;
    g.moveTo(cx + rx, cy); g.ellipse(cx, cy, rx, rx * 0.85, 0, 0, Math.PI * 2);
  };
  // al ceder se cierra el camino que va: sale igual salvo el suavizado donde se tocan dos cosas de uno y otro
  // lado del corte (unas decenas de pixeles apenas distintos; con un corte cada 16 objetos, unos cientos)
  const run = function* (list) {
    list.sort((u, v) => v._d - u._d);
    for (const o of list) {
      if (tired()) { flush(); spent += performance.now() - ts; yield; ts = performance.now(); }
      o.kind === "b" ? building(o) : o.kind === "l" ? lamp(o) : tree(o);
    }
  };
  // por partes, tambien se cede antes de cada orden (con miles de cosas son unos ms) y despues de la meseta
  if (slice > 0) { spent += performance.now() - ts; yield; ts = performance.now(); }
  yield* run(low);
  if (PLAT && low.length) {  // la meseta tapa lo de abajo que queda detras de ella
    // con el camino armado una sola vez, en metros: son 18 000 puntos y armarlo en cada redibujo costaba 20-45 ms
    flush();
    g.setTransform(a, b, c, d, ex, ey); g.globalCompositeOperation = "destination-out"; g.fillStyle = "#000";
    g.fill(platPath());
    g.setTransform(1, 0, 0, 1, 0, 0);
  }
  if (slice > 0) { flush(); spent += performance.now() - ts; yield; ts = performance.now(); }
  yield* run(up);
  flush();
  g.globalCompositeOperation = "source-over";
  return { G: P.G.slice(), ex: P.ex, ey: P.ey, hx, hy, W, H, M, win, cost: spent + performance.now() - ts, cur: null };
}
// la vista nueva es la de k escalada y corrida? (zoom y arrastre si; un giro no). Devuelve como poner la
// capa de k: [escala, x, y]
function related(k, P) {
  const G = P.G, s = Math.abs(k.G[0]) > Math.abs(k.G[1]) ? G[0] / k.G[0] : G[1] / k.G[1];
  const tol = 1e-5 * (Math.abs(G[0]) + Math.abs(G[1]) + Math.abs(G[2]) + Math.abs(G[3]));
  for (let i = 0; i < 4; i++) if (Math.abs(G[i] - s * k.G[i]) > tol) return null;
  if (Math.abs(P.hx - s * k.hx) > tol || Math.abs(P.hy - s * k.hy) > tol) return null;
  const M = k.M;  // pantalla nueva = s * pantalla vieja + t
  return [s, P.ex - s * k.ex - s * M, P.ey - s * k.ey - s * M];
}
// puesta asi, la capa de k tapa toda la pantalla y no queda muy estirada ni muy encogida?
const covers = (k, [s, tx, ty]) => s >= 0.7 && s <= 1.45 && tx <= 0 && ty <= 0 && s * (k.W + 2 * k.M) + tx >= k.W && s * (k.H + 2 * k.M) + ty >= k.H;
// la vista del cuadro anterior, para distinguir un movimiento seguido (arrastre, rueda, teclas) de un salto
// y cuanto cambia por cuadro (pantalla * e^vs + [vx, vy], suavizado), para empezar antes y apuntar adelante.
// Cuenta desde el segundo cuadro seguido con movimiento: un cambio suelto (un paso de teclado, setView) no
// es un arrastre y se trata como siempre.
let pv = null, vs = 0, vx = 0, vy = 0, moved = false;
function jumped(P) {
  const k = pv;
  pv = { G: P.G.slice(), ex: P.ex, ey: P.ey, hx: P.hx, hy: P.hy, M: 0 };
  const t = k && related(k, P);
  if (!t) { vs = vx = vy = 0; moved = false; return true; }
  const [s, tx, ty] = t, W = fx.width, H = fx.height, M = 0.18 * Math.max(W, H);
  const jump = s < 0.8 || s > 1.25 || Math.abs((s - 1) * W / 2 + tx) > M || Math.abs((s - 1) * H / 2 + ty) > M;
  if (jump || (s === 1 && !tx && !ty)) { vs = vx = vy = 0; moved = false; }  // quieta: nada que adelantar
  else if (!moved) moved = true;
  else { vs = 0.5 * (vs + Math.log(s)); vx = 0.5 * (vx + tx); vy = 0.5 * (vy + ty); }
  return jump;
}
// donde estaria el centro de la pantalla y con que escala tras n cuadros asi: [S, dx, dy]
function ahead(n, W, H) {
  if (Math.abs(vs) < 1e-4) return [1, n * vx, n * vy];
  const S = Math.exp(n * vs), q = (S - 1) / Math.expm1(vs);
  return [S, (S - 1) * W / 2 + q * vx, (S - 1) * H / 2 + q * vy];
}
function updateGlow(P, L) {
  if (job && job.done) adopt(P);
  const W = fx.width, H = fx.height, jump = jumped(P);
  let t = gk && gk.W === W && gk.H === H && gk.win !== -1 ? related(gk, P) : null;
  if (t && jump && !covers(gk, t)) t = null;  // un salto fuera de lo que hay: de una vez, completa en este cuadro
  if (!t) {
    // girando, solo si redibujar es barato; si no, se apaga hasta que termine el giro
    if (anim && gk && gk.cost > 12) { glow.style.visibility = "hidden"; gk.win = -1; job = null; return; }
    renderGlow(P, L.win);
    t = [1, -gk.M, -gk.M];
  } else {
    // lo que sobra del margen a cada lado, en pixeles de pantalla (negativo: ya no llega a ese borde); con
    // poco, o con otra escala u otras ventanas, se va dibujando la capa nueva
    // Arrastrando, lo que tarda el trabajo (n cuadros) cuenta: se empieza con 1.5 veces lo que se va a correr
    // mientras tanto por delante, y se dibuja adelantado eso mismo (hasta 0.8 M: si se suelta, igual tapa)
    // Con zoom igual: se empieza si al terminar la escala ya habria cambiado mas de 15 %, y se dibuja con la
    // escala adelantada (entre 0.75 y 1.3: si se suelta, la capa sigue tapando).
    const [s, tx, ty] = t, M = gk.M, n = gk.cost / SLICE + 2, R = REDO * M;
    const [S, ax, ay] = ahead(Math.abs(vs) < 1e-4 ? 1.5 * n : Math.min(1.5 * n, Math.log(vs < 0 ? 0.75 : 1.3) / vs), W, H);
    const pan = S === 1, px = pan ? ax : 0, py = pan ? ay : 0;
    const low = -tx < Math.max(R, px) || -ty < Math.max(R, py) || tx + s * (W + 2 * M) - W < Math.max(R, -px) || ty + s * (H + 2 * M) - H < Math.max(R, -py);
    if (gk.win !== L.win || low || Math.abs(s - 1) > 0.15 || Math.abs(s * Math.exp(n * vs) - 1) > 0.15 || (sharpen && Math.abs(s - 1) > 1e-3)) {
      const lim = v => Math.max(-0.8 * M, Math.min(0.8 * M, v));
      // sin zoom, pixeles enteros: la capa queda igual de nitida que dibujada sin adelanto
      if (pan) startJob(P, L.win, 1, Math.round(lim(ax)), Math.round(lim(ay)));
      else startJob(P, L.win, S, lim(ax) - (S - 1) * W / 2, lim(ay) - (S - 1) * H / 2);
    }
    sharpen = false;
  }
  glow.style.visibility = "";
  if (!gk.cur || t.some((v, i) => v !== gk.cur[i])) {
    gk.cur = t;
    glow.style.transform = `matrix(${t[0]},0,0,${t[0]},${t[1] / dpr},${t[2] / dpr})`;
    // con zoom, al quedarse quieto se redibuja nitido (por partes)
    clearTimeout(settle);
    if (Math.abs(t[0] - 1) > 1e-3) settle = setTimeout(() => { sharpen = true; schedule(); }, 250);
  }
  const op = L.level.toFixed(3);
  if (op !== glowOp) glow.style.opacity = glowOp = op;
}

// ---- #beam: faros, luces traseras y ventanas de los buses, en cada cuadro ----
const probe = { x: 0, y: 0, z: 0, zp: 0.2 };
const coneSeen = (P, x, y, z) => { probe.x = x; probe.y = y; probe.z = z; return !hiddenTiny(P, probe, P.depth(x, y)); };
function drawBeams(P, now, level) {
  if (beam.width !== fx.width || beam.height !== fx.height) { beam.width = fx.width; beam.height = fx.height; }
  const g = bctx, W = beam.width, H = beam.height, [a, b, c, d] = P.G;
  g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = "source-over"; g.globalAlpha = 1;
  g.clearRect(0, 0, W, H);
  g.globalAlpha = level;
  const pxm = ISO_S * P.unit, tiny = pxm < TINY_PPM, noCone = tiny || pxm / dpr < 1.5, dot = Math.max(1, 0.45 * pxm), m = 16 * pxm + 4;
  const fronts = [], tails = [], bands = [];
  for (const o of cars) {
    if (!viva(o)) continue;
    const z = o.z || 0, [sx, sy] = P.p(o.x, o.y, z);
    // de lejos drawMovers ya lo probo en este cuadro (mismo proyector, mismo punto): se usa su respuesta
    if (sx < -m || sx > W + m || sy < -m || sy > H + m || (o._hP === P ? o._h : hiddenTiny(P, o, P.depth(o.x, o.y)))) continue;
    const lz = z + (o.luz || (o.bus ? 0.9 : 0.65)), hw = o.wid / 2 - 0.3, [v0, v1] = o.ven || [1.8, 2.7];
    // cada cuerpo: [x, y, angulo, largo, lleva faros, lleva luces traseras]; el articulado tiene dos
    const parts = o.metro ? [[o.head.x, o.head.y, o.ang, ART.front, true, false], [o.rx, o.ry, o.rang, ART.rear, false, true]]
      : [[o.x, o.y, o.ang, o.len, true, true]];
    for (const [x, y, ang, len, hasFront, hasBack] of parts) {
      const ca = Math.cos(ang), sa = Math.sin(ang), hl = len / 2;
      // el haz en el suelo, 16 m hacia adelante y 7 de ancho al final; si algo tapa la punta (o la mitad)
      // se acorta (o no se dibuja)
      const reach = noCone || !hasFront ? 0 : coneSeen(P, x + ca * (hl + 14), y + sa * (hl + 14), z) ? 1
        : coneSeen(P, x + ca * (hl + 6), y + sa * (hl + 6), z) ? 0.5 : 0;
      if (reach) {
        const [qx, qy] = P.p(x + ca * hl, y + sa * hl, z), U = 16 / 64 * reach, V = 7 / 32 * (0.4 + 0.6 * reach);
        g.globalCompositeOperation = "lighter";
        g.setTransform((a * ca + c * sa) * U, (b * ca + d * sa) * U, (c * ca - a * sa) * V, (d * ca - b * sa) * V, qx, qy);
        g.drawImage(CONE, 0, -16);
        g.setTransform(1, 0, 0, 1, 0, 0);
      }
      const front = hasFront && P.facing(ca, sa), back = hasBack && P.facing(-ca, -sa);
      for (const s of tiny ? [0] : [-1, 1]) {
        if (front) fronts.push(P.p(x + ca * hl - sa * hw * s, y + sa * hl + ca * hw * s, lz));
        if (back) tails.push(P.p(x - ca * hl - sa * hw * s, y - sa * hl + ca * hw * s, lz));
      }
      if (o.bus && !tiny) for (const s of [-1, 1]) {  // la franja de ventanas del costado que se ve
        if (!P.facing(-sa * s, ca * s)) continue;
        const ox = -sa * s * o.wid / 2, oy = ca * s * o.wid / 2, L2 = hl - 0.6;
        bands.push([P.p(x - ca * L2 + ox, y - sa * L2 + oy, z + v0), P.p(x + ca * L2 + ox, y + sa * L2 + oy, z + v0),
                    P.p(x + ca * L2 + ox, y + sa * L2 + oy, z + v1), P.p(x - ca * L2 + ox, y - sa * L2 + oy, z + v1)]);
      }
    }
  }
  g.globalCompositeOperation = "source-over";
  if (!tiny) for (const o of fountains) {  // las piletas iluminadas: la misma agua, de colores, encima del tinte
    if (!o._vis) continue;
    const Q = lift(P, o.z || 0), fn = gg => drawFountain(gg, Q, o, true);
    o._occ.length ? drawOccluded(P, o._bb, o._occ, fn, g) : fn(g);
  }
  if (EST && EST.roof) drawEstadioLuces(P, g, level, pxm);
  if (bands.length) {
    g.beginPath();
    for (const q of bands) { q.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.closePath(); }
    g.fillStyle = "rgba(255,222,150,.8)"; g.fill();
  }
  const dots = (list, col) => {
    g.beginPath();
    for (const [x, y] of list) g.rect(x - dot / 2, y - dot / 2, dot, dot);
    g.fillStyle = col; g.fill();
  };
  dots(fronts, "#fff4d8");
  dots(tails, "#ff3a30");
  lucesAeropuerto(g, P, now, level);  // y las de los simulados del aeropuerto (visor/aeropuerto.js)
  lucesAviones(g, P, now, level);  // las luces de navegacion de los aviones (visor/aviones.js)
  g.globalAlpha = level;
  if (sel) drawSelection(P, now, g);  // la seleccion, tambien encima del tinte
  yoDeNoche(P, now, g);  // y la persona que se maneja
  g.globalAlpha = 1;
}

// El Estadio Nacional con los reflectores prendidos: lo que se ve por la boca del techo (gradas, cancha, partido
// y publico) vuelve a sus colores de dia, encima del tinte, con un poco de luz calida; y en el borde de adentro
// del techo, los reflectores que miran a la camara (los del lado de enfrente)
function drawEstadioLuces(P, g, level, pxm) {
  const ri = EST.roof[0], z = EST.roofZ, W = g.canvas.width, H = g.canvas.height, pts = [];
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let i = 0; i < ri.length; i += 2) {
    const q = P.p(ri[i], ri[i + 1], z);
    pts.push(q);
    x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); y0 = Math.min(y0, q[1]); y1 = Math.max(y1, q[1]);
  }
  if (x1 < 0 || y1 < 0 || x0 > W || y0 > H) return;
  g.save();
  g.beginPath();
  pts.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y));
  g.closePath();
  g.clip();
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.globalCompositeOperation = "source-over";
  g.globalAlpha = level * 0.85;
  g.drawImage(cv, 0, 0);
  g.drawImage(fx, 0, 0);
  g.globalCompositeOperation = "lighter";
  g.globalAlpha = level * 0.12;
  g.fillStyle = "#ffe6b0";
  g.fillRect(x0, y0, x1 - x0, y1 - y0);
  g.restore();
  // los reflectores: uno cada 3 rayos, en el canto de adentro del techo, si miran hacia la camara
  const n = pts.length, s = Math.max(6, 7 * pxm), dot = Math.max(1, 0.6 * pxm);
  g.globalCompositeOperation = "lighter";
  g.globalAlpha = level;
  g.fillStyle = "#fffbea";
  for (let i = 0; i < n; i += 3) {
    const j = (i + 1) % n, dx = ri[2 * j] - ri[2 * i], dy = ri[2 * j + 1] - ri[2 * i + 1];
    if (!P.facing(-dy, dx)) continue;  // el anillo es antihorario: (-dy, dx) mira hacia la cancha
    const [x, y] = P.p((ri[2 * i] + ri[2 * j]) / 2, (ri[2 * i + 1] + ri[2 * j + 1]) / 2, z - 0.8);
    g.drawImage(FARL, x - s / 2, y - s / 2, s, s);
    g.fillRect(x - dot / 2, y - dot / 2, dot, dot);
  }
  g.globalCompositeOperation = "source-over";
}

// llamado por live() en cada cuadro, despues de los moviles
export function drawNight(P, now, advance) {
  const dt = Math.min(0.1, Math.max(0, (now - nightLast) / 1000));  // con la pestana oculta no salta horas
  nightLast = now;
  if (nightMode === "auto" && advance && animOn) hour = (hour + dt * 24 / DAY_SEC) % 24;
  else if (nightMode === "ahora") hour = localHour();
  const L = applyHour(), on = L.level > 0.005;
  if (on !== glowOn) { glowOn = on; glow.style.display = beam.style.display = on ? "" : "none"; }
  if (!on) return;
  updateGlow(P, L);
  drawBeams(P, now, L.level);
}
// para snapshot(), la muestra y clips: tinte, luces y el velo de la garua sobre el fondo y la capa viva
export function nightOver(g, sx = 0, sy = 0, vh = g.canvas.height) {
  g.setTransform(1, 0, 0, 1, 0, 0);
  if (tintCss) { g.globalCompositeOperation = "multiply"; g.fillStyle = tintCss; g.fillRect(0, 0, g.canvas.width, g.canvas.height); }
  g.globalCompositeOperation = "source-over";
  if (glowOn && gk && gk.cur && glow.style.visibility !== "hidden") {
    const [s, tx, ty] = gk.cur;
    g.globalAlpha = +glowOp || 1; g.setTransform(s, 0, 0, s, tx - sx, ty - sy); g.drawImage(glow, 0, 0);
    g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1;
  }
  cieloOver(g, sy, vh);
  g.setTransform(1, 0, 0, 1, 0, 0);
  if (glowOn) g.drawImage(beam, -sx, -sy);
}

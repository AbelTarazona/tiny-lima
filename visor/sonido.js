// Paisaje sonoro posicional opcional (Web Audio API): olas en la Costa Verde, tráfico en avenidas grandes y
// turbinas del aeropuerto. Apagado por defecto; se activa solo con gesto del usuario.
import { T } from "./idioma.js";
import { clamp01 } from "./util.js";
import { $, fx } from "./lienzos.js";
import { LOW_Z, animOn, scene } from "./estado.js";
import { seaData, seaForce, crest, waveOn } from "./mar.js";
import { cars, viva } from "./transito.js";
import { simulados } from "./aeropuerto.js";
import { aviones, altDe } from "./aviones.js";

const GUARDA_VOL = "tinyLima.volumen";
const ROAD_W = { motorway: 1.0, trunk: 0.9, primary: 0.75, busway: 0.7, secondary: 0.55 };
const N_VOICES = 3;

let H = null;  // { view, heading, projector }
export function conectarSonido(h) { H = h; }

// ---- estado público y persistencia del volumen (siempre apagado al abrir) ----
let on = false;
let vol = 0.7;
try {
  const g = parseFloat(localStorage.getItem(GUARDA_VOL));
  if (Number.isFinite(g)) vol = clamp01(g);
} catch {}

const niveles = { olas: 0, trafico: 0, turbinas: 0 };
export function sonidoEstado() {
  return { activo: on, volumen: Math.round(vol * 100), ...niveles };
}

// ---- grafo Web Audio (creado perezosamente tras un gesto del usuario) ----
let ctx = null, master = null;
let olaBus = null, trafBus = null, turbBus = null;
const voices = [];

function crearRuido(ac, tipo) {
  const len = ac.sampleRate * 4;
  const buf = ac.createBuffer(1, len, ac.sampleRate);
  const d = buf.getChannelData(0);
  if (tipo === "marron") {
    let last = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      last = (last + 0.02 * w) / 1.02;
      d[i] = last * 3.2;
    }
  } else {  // rosa (Paul Kellet)
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + w * 0.0555179;
      b1 = 0.99332 * b1 + w * 0.0750759;
      b2 = 0.96900 * b2 + w * 0.1538520;
      b3 = 0.86650 * b3 + w * 0.3104856;
      b4 = 0.55000 * b4 + w * 0.5329522;
      b5 = -0.7616 * b5 - w * 0.0168980;
      d[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11;
      b6 = w * 0.115926;
    }
  }
  // fundido suave en los bordes para que el bucle no haga clic
  const fade = Math.min(2048, len >> 4);
  for (let i = 0; i < fade; i++) {
    const k = i / fade;
    d[i] *= k;
    d[len - 1 - i] *= k;
  }
  return buf;
}

function loopNoise(ac, buf) {
  const s = ac.createBufferSource();
  s.buffer = buf;
  s.loop = true;
  s.start();
  return s;
}

function ensureCtx() {
  if (ctx) return ctx;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  ctx = new AC();
  const pink = crearRuido(ctx, "rosa");
  const brown = crearRuido(ctx, "marron");

  master = ctx.createGain();
  master.gain.value = 0;
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -14;
  comp.knee.value = 18;
  comp.ratio.value = 4;
  comp.attack.value = 0.01;
  comp.release.value = 0.2;
  master.connect(comp);
  comp.connect(ctx.destination);

  // 1. Olas (mar de fondo + espuma de rompiente)
  const oPan = ctx.createStereoPanner();
  oPan.connect(master);
  const swellLP = ctx.createBiquadFilter();
  swellLP.type = "lowpass"; swellLP.frequency.value = 220; swellLP.Q.value = 0.7;
  const swellG = ctx.createGain(); swellG.gain.value = 0;
  loopNoise(ctx, brown).connect(swellLP).connect(swellG).connect(oPan);

  const foamBP = ctx.createBiquadFilter();
  foamBP.type = "bandpass"; foamBP.frequency.value = 950; foamBP.Q.value = 0.75;
  const foamG = ctx.createGain(); foamG.gain.value = 0;
  loopNoise(ctx, pink).connect(foamBP).connect(foamG).connect(oPan);
  olaBus = { pan: oPan, swellLP, swellG, foamBP, foamG };

  // 2. Tráfico en avenidas grandes (rumor de rodadura + motores)
  const tPan = ctx.createStereoPanner();
  tPan.connect(master);
  const roadBP = ctx.createBiquadFilter();
  roadBP.type = "bandpass"; roadBP.frequency.value = 210; roadBP.Q.value = 0.65;
  const roadG = ctx.createGain(); roadG.gain.value = 0;
  loopNoise(ctx, brown).connect(roadBP).connect(roadG).connect(tPan);

  const engLP = ctx.createBiquadFilter();
  engLP.type = "lowpass"; engLP.frequency.value = 420; engLP.Q.value = 0.7;
  const engG = ctx.createGain(); engG.gain.value = 0;
  loopNoise(ctx, pink).connect(engLP).connect(engG).connect(tPan);
  trafBus = { pan: tPan, roadBP, roadG, engLP, engG };

  // 3. Turbinas del aeropuerto (pool de 3 voces posicionales)
  turbBus = ctx.createGain();
  turbBus.gain.value = 1;
  turbBus.connect(master);
  for (let i = 0; i < N_VOICES; i++) {
    const vPan = ctx.createStereoPanner();
    vPan.connect(turbBus);
    const jetFilt = ctx.createBiquadFilter();
    jetFilt.type = "bandpass"; jetFilt.frequency.value = 260; jetFilt.Q.value = 0.6;
    const jetG = ctx.createGain(); jetG.gain.value = 0;
    loopNoise(ctx, pink).connect(jetFilt).connect(jetG).connect(vPan);

    const fanOsc = ctx.createOscillator();
    fanOsc.type = "sawtooth"; fanOsc.frequency.value = 420;
    const fanBP = ctx.createBiquadFilter();
    fanBP.type = "bandpass"; fanBP.frequency.value = 500; fanBP.Q.value = 3.2;
    const fanG = ctx.createGain(); fanG.gain.value = 0;
    fanOsc.connect(fanBP).connect(fanG).connect(vPan);
    fanOsc.start();
    voices.push({ pan: vPan, jetFilt, jetG, fanOsc, fanBP, fanG });
  }
  return ctx;
}

// ---- índice espacial de avenidas grandes ----
let roadGrid = null, gridScene = null;
const CELL = 150;
function buildRoadGrid() {
  if (!scene || gridScene === scene) return;
  gridScene = scene;
  roadGrid = new Map();
  const add = (i, j, seg) => {
    const k = i * 100003 + j;
    let l = roadGrid.get(k);
    if (!l) roadGrid.set(k, l = []);
    l.push(seg);
  };
  let id = 0;
  for (const r of scene.roads || []) {
    const w = ROAD_W[r.hw];
    if (!w) continue;
    const p = r.p;
    for (let k = 0; k < p.length - 2; k += 2) {
      const ax = p[k], ay = p[k + 1], bx = p[k + 2], by = p[k + 3];
      const dx = bx - ax, dy = by - ay, len2 = dx * dx + dy * dy;
      if (len2 < 1) continue;
      const seg = { id: id++, ax, ay, bx, by, dx, dy, len2, w };
      const i0 = Math.floor(Math.min(ax, bx) / CELL), i1 = Math.floor(Math.max(ax, bx) / CELL);
      const j0 = Math.floor(Math.min(ay, by) / CELL), j1 = Math.floor(Math.max(ay, by) / CELL);
      for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) add(i, j, seg);
    }
  }
}

// ---- paneo estéreo según posición en pantalla ----
function panDe(P, x, y, z = 0) {
  if (!P || !fx.width) return 0;
  const [sx] = P.p(x, y, z);
  return Math.max(-0.85, Math.min(0.85, (sx / fx.width - 0.5) * 1.7));
}

// ---- cálculos por capa ----
function calcOlas(wx, wy, z, P) {
  const tr = seaData?.tr;
  if (!tr || !tr.length) return { swell: 0, foam: 0, swellFreq: 200, foamFreq: 900, pan: 0, total: 0 };
  let bi = -1, bd = 1800 * 1800;
  for (let i = 0; i < tr.length; i += 2) {
    const p = tr[i];
    if (p.run < 25) continue;
    const d2 = (p.x - wx) ** 2 + (p.y - wy) ** 2;
    if (d2 < bd) { bd = d2; bi = i; }
  }
  if (bi < 0) return { swell: 0, foam: 0, swellFreq: 200, foamFreq: 900, pan: 0, total: 0 };
  const p = tr[bi], dist = Math.sqrt(bd);
  const prox = clamp01(1 - dist / 1500) ** 1.8;
  const zf = clamp01((z - 0.12) / 1.1);
  const f = seaForce();
  let maxBrk = 0;
  for (let k = 0; k < 3; k++) {
    const [d, cyc] = crest(p, k);
    if (d < p.run && d > 0.5 && waveOn(bi, k, cyc)) {
      maxBrk = Math.max(maxBrk, clamp01(1 - Math.abs(d - 16) / 28));
    }
  }
  const swell = prox * (0.18 + 0.28 * f) * (0.45 + 0.55 * zf);
  const foam = prox * (0.03 + 0.34 * maxBrk * (0.45 + 0.55 * f)) * (0.25 + 0.75 * zf);
  const pan = panDe(P, p.x + p.nx * 25, p.y + p.ny * 25, LOW_Z);
  return {
    swell, foam,
    swellFreq: 170 + 150 * f + 60 * maxBrk,
    foamFreq: 750 + 850 * maxBrk * (0.5 + 0.5 * f) + 250 * zf,
    pan, total: clamp01(swell + foam),
  };
}

function calcTrafico(wx, wy, z, P) {
  buildRoadGrid();
  if (!roadGrid) return { road: 0, eng: 0, roadFreq: 210, engFreq: 380, pan: 0, total: 0 };
  const ci = Math.floor(wx / CELL), cj = Math.floor(wy / CELL), R = 3;
  const vistos = new Set();
  let wSum = 0, maxW = 0, sx = 0, sy = 0;
  for (let di = -R; di <= R; di++) for (let dj = -R; dj <= R; dj++) {
    const segs = roadGrid.get((ci + di) * 100003 + (cj + dj));
    if (!segs) continue;
    for (const s of segs) {
      if (vistos.has(s.id)) continue;
      vistos.add(s.id);
      const t = clamp01(((wx - s.ax) * s.dx + (wy - s.ay) * s.dy) / s.len2);
      const px = s.ax + s.dx * t, py = s.ay + s.dy * t;
      const d = Math.hypot(wx - px, wy - py);
      if (d > 420) continue;
      const w = s.w * clamp01(1 - d / 420) ** 2;
      wSum += w;
      if (w > maxW) maxW = w;
      sx += px * w; sy += py * w;
    }
  }
  if (wSum < 0.01) return { road: 0, eng: 0, roadFreq: 210, engFreq: 380, pan: 0, total: 0 };

  // muestreo de vehículos vivos en avenidas grandes cerca de la cámara
  let carAct = 0, carCnt = 0, heavy = 0;
  for (const c of cars) {
    if (c.x === undefined || !viva(c)) continue;
    const hw = c.e?.L?.hw;
    if (!ROAD_W[hw]) continue;
    const d = Math.hypot(c.x - wx, c.y - wy);
    if (d > 380) continue;
    const cw = clamp01(1 - d / 380);
    carAct += cw * (c.v > 1.2 ? clamp01(c.v / 13) : 0.1);
    if (c.bus || c.metro) heavy += cw;
    carCnt += cw;
  }
  const densidad = clamp01(wSum * 0.22 + maxW * 0.45);
  const flujo = carCnt > 0.1 ? clamp01(0.25 + 0.75 * (carAct / carCnt)) : 0.3;
  const zf = clamp01((z - 0.2) / 1.1);
  const road = densidad * flujo * (0.1 + 0.34 * zf);
  const eng = densidad * flujo * clamp01(carCnt * 0.28) * (0.04 + 0.22 * zf) * (1 + 0.35 * clamp01(heavy / Math.max(carCnt, 1)));
  const pan = panDe(P, sx / wSum, sy / wSum, 0);
  return {
    road, eng,
    roadFreq: 170 + 180 * zf + 80 * flujo,
    engFreq: 300 + 480 * zf + 160 * flujo,
    pan, total: clamp01(road + eng),
  };
}

function perfilAvion(o) {
  const f = o.fase;
  if (!o.sim) {
    const alt = altDe(o);
    if (alt > 2600) return null;
    return { pwr: 0.45 * clamp01(1 - alt / 2600), jet: 230, fan: 460, maxD: 2400 };
  }
  switch (f) {
    case "puerta": return null;
    case "carrera": {
      const k = clamp01(o.v / 75);
      return { pwr: 0.35 + 0.65 * k, jet: 190 + 180 * k, fan: 340 + 400 * k, maxD: 2800 };
    }
    case "ascenso":
      return { pwr: 0.95 * clamp01(1 - o.alt / 1800), jet: 320, fan: 660, maxD: 2800 };
    case "final":
      return { pwr: 0.42 + 0.36 * clamp01(1 - o.alt / 600), jet: 250, fan: 780, maxD: 2600 };
    case "frenada": {
      const rev = clamp01((o.v - 18) / 45);
      return { pwr: 0.4 + 0.6 * rev, jet: 210 + 150 * rev, fan: 420 + 120 * rev, maxD: 2400 };
    }
    case "ruta": case "llega":
      return o.alt < 2500 ? { pwr: 0.4 * clamp01(1 - o.alt / 2500), jet: 220, fan: 480, maxD: 2400 } : null;
    default:  // remolque, giro, rodaje, espera, entra, alinea, aPuerta
      return { pwr: 0.16, jet: 170, fan: 290, maxD: 750 };
  }
}

function calcTurbinas(wx, wy, z, P) {
  const cands = [];
  const zf = 0.35 + 0.65 * clamp01((z - 0.15) / 1.0);
  const evalLista = lista => {
    for (const o of lista) {
      if (o.a <= 0.05) continue;
      const pf = perfilAvion(o);
      if (!pf) continue;
      const alt = altDe(o) || 0;
      const d = Math.hypot(o.x - wx, o.y - wy, alt * 0.65);
      if (d > pf.maxD) continue;
      const prox = clamp01(1 - d / pf.maxD) ** 1.7;
      const g = pf.pwr * prox * zf * o.a;
      if (g > 0.004) cands.push({ g, pf, pan: panDe(P, o.x, o.y, alt) });
    }
  };
  evalLista(simulados);
  evalLista(aviones);
  cands.sort((a, b) => b.g - a.g);
  return cands.slice(0, N_VOICES);
}

// ---- actualización periódica (suavizada a ~20 Hz) ----
let lastUpd = 0;
export function actualizarSonido(now = performance.now()) {
  if (!ctx || !master) return;
  const active = on && animOn && !document.hidden;
  const t = ctx.currentTime;
  if (!active) {
    master.gain.setTargetAtTime(0, t, 0.08);
    niveles.olas = niveles.trafico = niveles.turbinas = 0;
    return;
  }
  if (ctx.state === "suspended") ctx.resume().catch(() => {});
  if (now - lastUpd < 50) return;
  lastUpd = now;

  master.gain.setTargetAtTime(vol * 0.9, t, 0.08);
  const P = H.projector();
  const { wx, wy, z } = H.view;

  // olas
  const ol = calcOlas(wx, wy, z, P);
  olaBus.pan.pan.setTargetAtTime(ol.pan, t, 0.08);
  olaBus.swellLP.frequency.setTargetAtTime(ol.swellFreq, t, 0.12);
  olaBus.swellG.gain.setTargetAtTime(ol.swell, t, 0.12);
  olaBus.foamBP.frequency.setTargetAtTime(ol.foamFreq, t, 0.12);
  olaBus.foamG.gain.setTargetAtTime(ol.foam, t, 0.12);
  niveles.olas = +ol.total.toFixed(3);

  // tráfico
  const tr = calcTrafico(wx, wy, z, P);
  trafBus.pan.pan.setTargetAtTime(tr.pan, t, 0.1);
  trafBus.roadBP.frequency.setTargetAtTime(tr.roadFreq, t, 0.12);
  trafBus.roadG.gain.setTargetAtTime(tr.road, t, 0.12);
  trafBus.engLP.frequency.setTargetAtTime(tr.engFreq, t, 0.12);
  trafBus.engG.gain.setTargetAtTime(tr.eng, t, 0.12);
  niveles.trafico = +tr.total.toFixed(3);

  // turbinas
  const ts = calcTurbinas(wx, wy, z, P);
  let turbMax = 0;
  for (let i = 0; i < N_VOICES; i++) {
    const v = voices[i], c = ts[i];
    if (!c) {
      v.jetG.gain.setTargetAtTime(0, t, 0.1);
      v.fanG.gain.setTargetAtTime(0, t, 0.1);
      continue;
    }
    turbMax = Math.max(turbMax, c.g);
    v.pan.pan.setTargetAtTime(c.pan, t, 0.08);
    v.jetFilt.frequency.setTargetAtTime(c.pf.jet, t, 0.1);
    v.jetG.gain.setTargetAtTime(c.g * 0.55, t, 0.1);
    v.fanOsc.frequency.setTargetAtTime(c.pf.fan, t, 0.1);
    v.fanBP.frequency.setTargetAtTime(c.pf.fan * 1.15, t, 0.1);
    v.fanG.gain.setTargetAtTime(c.g * 0.06, t, 0.1);
  }
  niveles.turbinas = +clamp01(turbMax).toFixed(3);
}

// ---- control e interfaz ----
function syncUI() {
  const btn = $("sonido"), sld = $("volslider"), val = $("volval");
  if (btn) {
    btn.setAttribute("aria-pressed", on);
    btn.classList.toggle("mudo", !on || vol === 0);
  }
  if (sld && document.activeElement !== sld) sld.value = Math.round(vol * 100);
  if (val) val.textContent = `${Math.round(vol * 100)}%`;
}

export function setSonido(activo) {
  on = !!activo;
  if (on) {
    const ac = ensureCtx();
    if (ac && ac.state === "suspended") ac.resume().catch(() => {});
    lastUpd = 0;
    actualizarSonido();
  } else if (ctx && master) {
    master.gain.setTargetAtTime(0, ctx.currentTime, 0.05);
    niveles.olas = niveles.trafico = niveles.turbinas = 0;
  }
  syncUI();
}

export function setVolumen(v) {
  vol = clamp01(v);
  try { localStorage.setItem(GUARDA_VOL, String(vol)); } catch {}
  if (vol > 0 && !on) setSonido(true);
  else { lastUpd = 0; actualizarSonido(); syncUI(); }
}

export function iniciarSonido() {
  const btn = $("sonido"), volBtn = $("volb"), panel = $("sonidos"), sld = $("volslider");
  if (!btn) return;
  btn.onclick = () => setSonido(!on);
  if (volBtn && panel) {
    volBtn.onclick = () => {
      panel.hidden = !panel.hidden;
      volBtn.setAttribute("aria-expanded", !panel.hidden);
      if (!panel.hidden) {
        const h = $("horas"), rx = $("radiografias");
        if (h && !h.hidden) { h.hidden = true; $("hora")?.setAttribute("aria-expanded", "false"); }
        if (rx && !rx.hidden) { rx.hidden = true; $("radiob")?.setAttribute("aria-expanded", "false"); }
      }
    };
  }
  if (sld) sld.oninput = () => setVolumen(+sld.value / 100);
  addEventListener("keydown", e => {
    if (e.ctrlKey || e.metaKey || e.altKey || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || e.target.isContentEditable || $("ayuda")?.open || $("busca")?.open) return;
    if (e.key.toLowerCase() === "v" && !e.repeat) setSonido(!on);
  });
  document.addEventListener("visibilitychange", () => {
    if (!ctx) return;
    if (document.hidden) {
      if (master) master.gain.setTargetAtTime(0, ctx.currentTime, 0.04);
      ctx.suspend().catch(() => {});
    } else if (on && animOn) {
      ctx.resume().catch(() => {});
      lastUpd = 0;
      actualizarSonido();
    }
  });
  syncUI();
}

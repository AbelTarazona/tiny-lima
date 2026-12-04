// La seleccion y la ficha: que hay bajo el cursor, su contorno encendido y la tarjeta con sus datos. Ver docs/visor.md.
import { T } from "./idioma.js";
import { $, NEON, cv, fctx, filo, fx } from "./lienzos.js";
import { ISO_S, LIVE_MS, LOW_Z, PLAT, TACTIL, animOn, dpr, metroSt, scene, sel, setSel, vuelo } from "./estado.js";
import { PLATO, maxTop, onGround, onPlat } from "./terreno.js";
import { drawSurferSel, fichaSurfer, pickSurfer } from "./mar.js";
import { TYPE, tipoParque, useOf } from "./etiquetas.js";
import { app, invL } from "./proyeccion.js";
import { area2, drawOccluded, gridQuery, overlap, prismPts, rayPrism, sbox, treeBox } from "./siluetas.js";
import { deItem } from "./lugares.js";
import { inPoly, lift, rgb } from "./util.js";
import { ubicarMuestras } from "./muestra.js";
import { aviones, drawAvionSel, fichaAvion, pickAvion, zDe } from "./aviones.js";
import { fichaSimulado, pickAeropuerto, simulados } from "./aeropuerto.js";
import { estacionDe, ponerViajeFicha } from "./viaje.js";
import { cars, cats, viva, walkers } from "./transito.js";
import { hiddenTiny, moverBox, occluders } from "./moviles.js";
import { enElAire, fichaParapente, parapentes } from "./parapentes.js";
import { abrirEditorLugar, drawPostalPin, pickPostal, renderPostalCard } from "./postal.js";
import { ambulantes, eventos, rolDe, textoEvento } from "./vida.js";

// lo que viene de index.html (la proyeccion del cuadro, la direccion de la pagina y el bucle): se conecta una vez, al cargar
let projector, anotar, schedule;
export function conectarFicha(d) {
  ({ projector, anotar, schedule } = d);
}

export const esMovil = s => !!s && (s.kind === "a" || s.kind === "v" || s.kind === "s" || s.kind === "c" || s.kind === "g" || s.kind === "u" || s.kind === "w");

export function drawRutaCombi(P) {
  if (sel?.kind !== "c" || !sel.item?.rt?.tramos?.length) return;
  const o = sel.item, tr = o.rt.tramos, col = rgb(o.rt.librea.franjas[0]), g = fctx;
  const idx = Math.max(0, tr.indexOf(o.e));
  const trazar = (segs, alpha) => {
    if (!segs.length) return;
    g.beginPath();
    let prev = null;
    for (const e of segs) {
      if (e.a !== prev) g.moveTo(...P.p(e.a.x, e.a.y, e.a.z || 0));
      g.lineTo(...P.p(e.b.x, e.b.y, e.b.z || 0));
      prev = e.b;
    }
    g.globalAlpha = alpha;
    g.lineWidth = 5 * dpr; g.strokeStyle = "rgba(14, 13, 19, .75)"; g.stroke();
    g.lineWidth = 2.4 * dpr; g.strokeStyle = col; g.stroke();
  };
  g.save();
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.lineJoin = g.lineCap = "round";
  trazar(tr.slice(0, idx), 0.38);
  trazar(tr.slice(idx), 0.88);
  for (const [nd, r] of [[tr[0].a, 3.2 * dpr], [tr[tr.length - 1].b, 4.5 * dpr]]) {
    const [x, y] = P.p(nd.x, nd.y, nd.z || 0);
    g.globalAlpha = 0.95;
    g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2);
    g.fillStyle = "#f4f1e8"; g.fill();
    g.lineWidth = 1.6 * dpr; g.strokeStyle = col; g.stroke();
  }
  g.restore();
}

function drawRing(P, o, rx, ry, now, out) {
  const pulse = animOn ? 0.82 + 0.18 * Math.sin(now / 280) : 1;
  const Q = lift(P, o.z || 0), glow = 10 * dpr;
  const bb = moverBox(P, o), occ = occluders(P, o, bb, P.depth(o.x, o.y));
  const ring = g => {
    const [cx, cy] = Q.p(o.x, o.y, 0);
    g.beginPath(); g.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
    filo(g, 2 * dpr);
    g.lineWidth = 2 * dpr; g.strokeStyle = `rgba(${NEON},${0.95 * pulse})`; g.shadowColor = `rgba(${NEON},.9)`; g.shadowBlur = glow; g.stroke();
  };
  const W = fx.width, H = fx.height, ob = [Math.max(0, bb[0] - 4 * glow), Math.max(0, bb[1] - 4 * glow), Math.min(W, bb[2] + 4 * glow), Math.min(H, bb[3] + 4 * glow)];
  if (ob[2] <= ob[0] || ob[3] <= ob[1]) return;
  if (occ.length) drawOccluded(P, ob, occ, ring, out); else { out.save(); ring(out); out.restore(); }
}

// seleccion
export function drawSelection(P, now, out = fctx) {  // out: de noche tambien se copia encima del tinte
  if (sel.kind === "m") return drawPostalPin(P, now, out);
  if (sel.kind === "s") return drawSurferSel(P, now, out);
  if (sel.kind === "a") return drawAvionSel(P, now, out);
  const u = ISO_S * P.unit;
  if (sel.kind === "c") {
    const o = sel.item, l = (o.len || 4) * 0.65;
    return drawRing(P, o, Math.max(6 * dpr, l * u), Math.max(3 * dpr, l * 0.5 * u), now, out);
  }
  if (sel.kind === "g") {
    return drawRing(P, sel.item, Math.max(5 * dpr, 1.4 * u), Math.max(2.5 * dpr, 0.7 * u), now, out);
  }
  if (sel.kind === "e") {
    return drawRing(P, sel.item, Math.max(8 * dpr, 1.8 * u), Math.max(4 * dpr, 0.9 * u), now, out);
  }
  if (sel.kind === "u") {
    return drawRing(P, sel.item, Math.max(7 * dpr, 1.6 * u), Math.max(3.5 * dpr, 0.8 * u), now, out);
  }
  if (sel.kind === "w") {
    const l = sel.item.bike ? 1.8 : 1.3;
    return drawRing(P, sel.item, Math.max(6 * dpr, l * u), Math.max(3 * dpr, l * 0.5 * u), now, out);
  }
  if (sel.kind === "v") {
    const o = sel.item, pulse = animOn ? 0.82 + 0.18 * Math.sin(now / 280) : 1;
    const [cx, cy] = P.p(o.x, o.y, (o.z || 0) + 3);
    const [px, py] = P.p(o.x, o.y, onGround(o.x, o.y) ? 0 : LOW_Z);
    const r = Math.max(10 * dpr, 6.5 * u);
    const fn = g => {
      g.beginPath(); g.moveTo(cx, cy + r * 0.62); g.lineTo(px, py);
      g.setLineDash([3 * dpr, 4 * dpr]); g.lineWidth = 1.2 * dpr; g.strokeStyle = `rgba(${NEON},${0.55 * pulse})`; g.stroke();
      g.setLineDash([]);
      g.beginPath(); g.ellipse(cx, cy, r, r * 0.62, 0, 0, Math.PI * 2);
      filo(g, 2 * dpr);
      g.lineWidth = 2 * dpr; g.strokeStyle = `rgba(${NEON},${0.95 * pulse})`; g.shadowColor = `rgba(${NEON},.9)`; g.shadowBlur = 10 * dpr; g.stroke();
    };
    const bb = moverBox(P, o), occ = occluders(P, o, bb, P.depth(o.x, o.y));
    if (occ.length) drawOccluded(P, [Math.max(0, bb[0] - 20 * dpr), Math.max(0, bb[1] - 20 * dpr), Math.min(fx.width, bb[2] + 20 * dpr), Math.min(fx.height, bb[3] + 20 * dpr)], occ, fn, out);
    else { out.save(); fn(out); out.restore(); }
    return;
  }
  const pulse = animOn ? 0.82 + 0.18 * Math.sin(now / 280) : 1;
  const W = fx.width, H = fx.height, glow = Math.min(8, 4 * dpr);
  if (sel.kind === "p") {
    const p = sel.item.p, pts = [], pz = sel.item.z || 0, low = pz < -0.5;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let i = 0; i < p.length; i += 2) {
      const wx = p[i], wy = p[i + 1];
      if (wx < x0) x0 = wx; if (wx > x1) x1 = wx;
      if (wy < y0) y0 = wy; if (wy > y1) y1 = wy;
      pts.push(P.p(wx, wy, pz));
    }
    let bb = [Infinity, Infinity, -Infinity, -Infinity];
    for (const [x, y] of pts) bb = [Math.min(bb[0], x), Math.min(bb[1], y), Math.max(bb[2], x), Math.max(bb[3], y)];
    bb = [Math.max(0, bb[0] - glow), Math.max(0, bb[1] - glow), Math.min(W, bb[2] + glow), Math.min(H, bb[3] + glow)];
    if (bb[2] <= bb[0] || bb[3] <= bb[1]) return;
    // el suelo del parque: lo tapa todo lo que tenga altura encima (consulta espacial hacia la camara)
    const [dx, dy] = P.dir, T = Math.max(0, (maxTop - pz) / 1.2), pad = Math.max(15, glow / (ISO_S * P.unit || 1) + 5);
    const occ = [];
    gridQuery(Math.min(x0, x0 + dx * T) - pad, Math.min(y0, y0 + dy * T) - pad,
              Math.max(x1, x1 + dx * T) + pad, Math.max(y1, y1 + dy * T) + pad, o => {
      if (o.kind === "t") { if ((low || o.z > -1) && overlap(treeBox(P, o), bb)) occ.push(o); }
      else if ((low || o.z0 > -1) && overlap(sbox(P, o), bb)) occ.push(o);
    });
    if (low && PLAT) occ.push(PLATO);
    const big = (bb[2] - bb[0]) * (bb[3] - bb[1]) > 200000;
    drawOccluded(P, bb, occ, g => {
      g.beginPath(); pts.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.closePath();
      g.fillStyle = `rgba(${NEON},${0.26 * pulse})`; g.fill();
      g.lineJoin = "round"; filo(g, 2 * dpr);
      g.lineWidth = 2 * dpr; g.strokeStyle = `rgba(${NEON},${0.95 * pulse})`;
      if (!big) { g.shadowColor = `rgba(${NEON},.9)`; g.shadowBlur = glow; }
      g.stroke();
    }, out);
    return;
  }
  const b = sel.item, d = P.depth(b.cx, b.cy), low = b.z0 < -1;
  let bb = sbox(P, b);
  bb = [Math.max(0, bb[0] - glow), Math.max(0, bb[1] - glow), Math.min(W, bb[2] + glow), Math.min(H, bb[3] + glow)];
  if (bb[2] <= bb[0] || bb[3] <= bb[1]) return;
  // lo que el render pinto despues y se le superpone: lo de delante en su nivel; si esta abajo, ademas
  // todo lo de la meseta, que se pinta encima
  const after = (z, dd) => low ? (z > -1 || dd < d) : (z > -1 && dd < d);
  const [x0, y0, x1, y1] = b.bb, [dx, dy] = P.dir, T = Math.max(0, (maxTop - b.z0) / 1.2), pad = Math.max(15, glow / (ISO_S * P.unit || 1) + 5);
  const occ = [];
  gridQuery(Math.min(x0, x0 + dx * T) - pad, Math.min(y0, y0 + dy * T) - pad,
            Math.max(x1, x1 + dx * T) + pad, Math.max(y1, y1 + dy * T) + pad, o => {
    if (o.kind === "t") { if (after(o.z, P.depth(o.x, o.y)) && overlap(treeBox(P, o), bb)) occ.push(o); }
    else if (o !== b && after(o.z0, P.depth(o.cx, o.cy)) && overlap(sbox(P, o), bb)) occ.push(o);
  });
  if (low && PLAT) occ.push(PLATO);
  const big = (bb[2] - bb[0]) * (bb[3] - bb[1]) > 200000;
  drawOccluded(P, bb, occ, g => {
    const faces = [], roofs = [];
    for (const pr of b.prisms) {
      const { base, top, apex, n } = prismPts(P, pr), p = pr.p;
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n, dx = p[2 * j] - p[2 * i], dy = p[2 * j + 1] - p[2 * i + 1];
        const nx = pr.ccw ? dy : -dy, ny = pr.ccw ? -dx : dx;
        if (!apex && !P.facing(nx, ny)) continue;
        faces.push(apex ? [base[i], base[j], apex] : [base[i], base[j], top[j], top[i]]);
      }
      if (!apex) roofs.push(top);
    }
    const path = list => { g.beginPath(); for (const q of list) { q.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.closePath(); } };
    g.lineJoin = "round";
    path(faces); g.fillStyle = `rgba(${NEON},${0.24 * pulse})`; g.fill();
    path(roofs); g.fillStyle = `rgba(${NEON},${0.38 * pulse})`; g.fill();
    path(faces.concat(roofs));
    filo(g, 1.6 * dpr);
    g.lineWidth = 1.6 * dpr; g.strokeStyle = `rgba(${NEON},${0.95 * pulse})`;
    if (!big) { g.shadowColor = `rgba(${NEON},.9)`; g.shadowBlur = glow; }
    g.stroke();
  }, out);
}

function pickParapente(P, sx, sy) {
  let best = null, bd = Infinity;
  for (const o of parapentes) {
    if (!enElAire(o) || !viva(o)) continue;
    const [x, y] = P.p(o.x, o.y, (o.z || 0) + 3), d = Math.hypot(x - sx, y - sy);
    const r = Math.max((TACTIL ? 20 : 12) * dpr, 7 * ISO_S * P.unit);
    if (d < r && d / r < bd && !hiddenTiny(P, { ...o, zp: 3 }, P.depth(o.x, o.y))) { bd = d / r; best = o; }
  }
  return best && { kind: "v", item: best };
}
function pickVida(P, sx, sy) {
  const u = ISO_S * P.unit;
  let best = null, bd = Infinity, bk = null;
  const evR = Math.max((TACTIL ? 20 : 14) * dpr, 1.8 * u);
  for (const ev of eventos) {
    if (!viva(ev)) continue;
    const [x, y] = P.p(ev.x, ev.y, (ev.z || 0) + (ev.zp || 2.3));
    if (Math.abs(x - sx) >= evR || Math.abs(y - sy) >= evR) continue;
    const d = Math.hypot(x - sx, y - sy);
    if (d < evR && d / evR < bd && !hiddenTiny(P, ev, P.depth(ev.x, ev.y))) { bd = d / evR; best = ev; bk = "e"; }
  }
  if (best) return { kind: bk, item: best };
  const ambR = Math.max((TACTIL ? 18 : 11) * dpr, 1.6 * u);
  for (const o of ambulantes) {
    if (!viva(o) || o.fuera) continue;
    const [x, y] = P.p(o.x, o.y, (o.z || 0) + (o.zp || 0.9));
    if (Math.abs(x - sx) >= ambR || Math.abs(y - sy) >= ambR) continue;
    const d = Math.hypot(x - sx, y - sy);
    if (d < ambR && d / ambR < bd && !hiddenTiny(P, o, P.depth(o.x, o.y))) { bd = d / ambR; best = o; bk = "u"; }
  }
  const wR = Math.max((TACTIL ? 16 : 10) * dpr, 1.4 * u);
  for (const o of walkers) {
    if (!viva(o) || o.fuera) continue;
    if (!(o.rol === "paseador" || o.bike || o.hincha || o.rol === "grupo")) continue;
    const [x, y] = P.p(o.x, o.y, (o.z || 0) + (o.zp || 0.9));
    if (Math.abs(x - sx) >= wR || Math.abs(y - sy) >= wR) continue;
    const d = Math.hypot(x - sx, y - sy);
    if (d < wR && d / wR < bd && !hiddenTiny(P, o, P.depth(o.x, o.y))) { bd = d / wR; best = o; bk = "w"; }
  }
  return best && { kind: bk, item: best };
}
function pickTransito(P, sx, sy) {
  let best = null, bd = Infinity, bk = null;
  const u = ISO_S * P.unit, carBaseR = (TACTIL ? 18 : 10) * dpr, catR = Math.max((TACTIL ? 16 : 9) * dpr, 1.5 * u);
  for (const o of cars) {
    if (!viva(o) || o.fuera) continue;
    const z = (o.z || 0) + (o.zp || 0.6), r = Math.max(carBaseR, (o.wid || 2) * 0.7 * u);
    const [cx, cy] = P.p(o.x, o.y, z), mr = (o.len || 4) * 0.5 * u + r + 2;
    if (Math.abs(cx - sx) >= mr || Math.abs(cy - sy) >= mr) continue;
    const ca = Math.cos(o.ang) * (o.len || 4) * 0.45, sa = Math.sin(o.ang) * (o.len || 4) * 0.45;
    const [ax, ay] = P.p(o.x + ca, o.y + sa, z), [bx, by] = P.p(o.x - ca, o.y - sa, z);
    const dx = bx - ax, dy = by - ay, k = Math.max(0, Math.min(1, ((sx - ax) * dx + (sy - ay) * dy) / (dx * dx + dy * dy || 1)));
    const d = Math.hypot(sx - ax - dx * k, sy - ay - dy * k);
    if (d < r && d / r < bd && !hiddenTiny(P, o, P.depth(o.x, o.y))) { bd = d / r; best = o; bk = "c"; }
  }
  for (const o of cats) {
    if (!viva(o) || o.fuera) continue;
    const [x, y] = P.p(o.x, o.y, (o.z || 0) + o.zp);
    if (Math.abs(x - sx) >= catR || Math.abs(y - sy) >= catR) continue;
    const d = Math.hypot(x - sx, y - sy);
    if (d < catR && d / catR < bd && !hiddenTiny(P, o, P.depth(o.x, o.y))) { bd = d / catR; best = o; bk = "g"; }
  }
  return best && { kind: bk, item: best };
}

// que hay bajo un punto de la pantalla: el edificio que el rayo de vista toca primero, si no, el parque
export function pickAt(sx, sy) {
  const P = projector();
  if (!P) return null;
  const pm = pickPostal(P, sx, sy);
  if (pm) return pm;
  const av = pickAvion(P, sx, sy) || pickAeropuerto(P, sx, sy);  // vuelan por encima de todo: primero los de verdad, después los simulados
  if (av) return av;
  if (!scene) return null;
  const pp = pickParapente(P, sx, sy);
  if (pp) return pp;
  const sf = pickSurfer(P, sx, sy);
  if (sf) return sf;
  const vd = pickVida(P, sx, sy);
  if (vd) return vd;
  const tr = pickTransito(P, sx, sy);
  if (tr) return tr;
  const [gx, gy] = app(invL(P.G), sx - P.ex, sy - P.ey), [dx, dy] = P.dir;
  // el rayo de vista sale del suelo de abajo (LOW_Z) y sube hacia la camara; (gx,gy) es donde cruza z = 0
  const t0 = LOW_Z / 1.2, lx = gx + dx * t0, ly = gy + dy * t0, T = (maxTop - LOW_Z) / 1.2;
  const up = onPlat(gx, gy);  // si ahi se ve la meseta, lo de abajo queda tapado
  let best = null, bt = -1;
  gridQuery(Math.min(lx, lx + dx * T) - 1, Math.min(ly, ly + dy * T) - 1, Math.max(lx, lx + dx * T) + 1, Math.max(ly, ly + dy * T) + 1, b => {
    if (b.kind !== "b" || (up && b.z0 < -1)) return;
    for (const pr of b.prisms) { const t = rayPrism(lx, ly, LOW_Z, pr, dx, dy); if (t > bt) { bt = t; best = b; } }
  });
  if (best) return { kind: "b", item: best };
  // si hay varios (un muelle sobre la playa, una pileta en un parque) gana el más chico
  let pk = null, pa = Infinity;
  for (const q of scene.parks) {
    if (up ? q.z || !inPoly(q.p, gx, gy) : !q.z || !inPoly(q.p, lx, ly)) continue;
    const a = q.area ??= Math.abs(area2(q.p));
    if (a < pa) { pa = a; pk = q; }
  }
  return pk ? { kind: "p", item: pk } : null;
}
let hoverOn = false;
export function setHoverOn(v) { hoverOn = v; }
export function hover(x, y) {
  const on = !!pickAt(x * dpr, y * dpr);
  if (on !== hoverOn) { hoverOn = on; cv.style.cursor = on ? "pointer" : ""; }
}

// ficha
const fmtNum = n => n.toLocaleString(T("es-PE", "en-US"));
export function showCard(s) {
  const card = $("card");
  document.body.classList.toggle("ficha", !!s);
  if (!s) { card.hidden = true; return; }
  if (s.kind === "m") {
    renderPostalCard(s.item);
    card.hidden = false;
    document.body.style.setProperty("--credh", document.querySelector(".credit").offsetHeight + "px");
    document.body.style.setProperty("--cardh", card.offsetHeight + "px");
    return;
  }
  $("cardm").hidden = true;
  $("carded").hidden = true;
  $("carde").hidden = true;
  const t = s.item.t || {}, rows = [];
  let title, kind, avion = null, linea = null;
  if (s.kind === "a") {
    avion = s.item.sim ? fichaSimulado(s.item) : fichaAvion(s.item);
    title = avion.titulo; kind = avion.tipo;
    rows.push(...avion.filas);
  } else if (s.kind === "s") {
    const f = fichaSurfer(s.item);
    title = f.titulo; kind = f.tipo;
    rows.push(...f.filas);
  } else if (s.kind === "v") {
    const f = fichaParapente(s.item);
    title = f.titulo; kind = f.tipo;
    rows.push(...f.filas);
  } else if (s.kind === "g") {
    const o = s.item;
    const pelajes = [T("Naranja", "Orange"), T("Negro", "Black"), T("Blanco", "White"), T("Gris", "Gray")];
    title = o.name || T("Gato", "Cat"); kind = "Parque Kennedy";
    rows.push([T("Ahora", "Now"), o.wait > 0 ? T("Descansando", "Resting") : T("Caminando por el parque", "Walking in the park")]);
    if (o.coat != null) rows.push([T("Pelaje", "Coat"), pelajes[o.coat]]);
  } else if (s.kind === "e") {
    const o = s.item;
    title = textoEvento(o) || o.titulo || T("Evento", "Event");
    kind = o.subtitulo || o.tipo || T("Vida urbana", "Urban life");
    if (o.detalle) rows.push([T("Detalle", "Detail"), o.detalle]);
    rows.push([T("Estado", "Status"), T("Activo", "Active")]);
  } else if (s.kind === "u") {
    const o = s.item;
    title = o.name || rolDe(o);
    kind = T("Ambulante", "Street vendor");
    const nota = textoEvento(o);
    if (nota) rows.push([T("Detalle", "Detail"), nota]);
    rows.push([T("Estado", "Status"), o.wait > 0 ? T("Atendiendo", "Serving") : T("Recorriendo el parque", "Walking through the park")]);
    if (o.paraguas) rows.push([T("Clima", "Weather"), T("Con paraguas", "With umbrella")]);
  } else if (s.kind === "w") {
    const o = s.item;
    title = rolDe(o);
    kind = o.bike ? T("Movilidad", "Mobility") : T("Peatón", "Pedestrian");
    const est = o.festeja ? T("¡Celebrando!", "Celebrating!")
      : o.agitado ? T("Discutiendo", "Arguing")
      : o.talk ? T("Conversando", "Chatting")
      : o.bike ? (o.wait > 0 ? T("Detenido", "Stopped") : T("Pedaleando", "Cycling"))
      : o.dogs && o.dogs.length ? T(`Paseando ${o.dogs.length} ${o.dogs.length === 1 ? "perro" : "perros"}`, `Walking ${o.dogs.length} ${o.dogs.length === 1 ? "dog" : "dogs"}`)
      : (o.wait > 0 ? T("Detenido", "Stopped") : T("Caminando", "Walking"));
    rows.push([T("Estado", "Status"), est]);
    if (o.paraguas) rows.push([T("Clima", "Weather"), T("Con paraguas", "With umbrella")]);
    if (o.e?.L?.n) rows.push([T("Vía", "Street"), o.e.L.n]);
  } else if (s.kind === "c") {
    const o = s.item, via = o.e?.L?.n || T("Calle", "Street"), vel = `${Math.round((o.v || 0) * 3.6)} km/h`;
    const est = o.wait > 0 ? (o.metro ? T("En estación", "At station") : T("Recogiendo pasajeros", "Picking up passengers"))
      : o.pare > 0 ? T("En el pare", "At stop sign")
      : (o.v || 0) < 0.3 ? T("Detenido", "Stopped") : T("En marcha", "Moving");
    if (o.rt) {
      const tp = { combi: "Combi", coaster: "Coaster", micro: "Micro" }[o.rt.tipo] || T("Ruta", "Route");
      kind = `${tp} · ${o.rt.codigo}`;
      title = o.rt.nombre;
      rows.push([T("Vía", "Street"), via], [T("Velocidad", "Speed"), vel], [T("Ahora", "Now"), est]);
      if (o.rt.avenidas?.length) rows.push([T("Recorrido", "Route"), o.rt.avenidas.join(" → ")]);
    } else if (o.metro) {
      kind = "Metropolitano";
      title = T("Bus articulado", "Articulated bus");
      rows.push([T("Vía", "Street"), "Vía Expresa"], [T("Velocidad", "Speed"), vel], [T("Ahora", "Now"), est]);
    } else {
      kind = o.bus ? T("Transporte", "Transit") : T("Tránsito", "Traffic");
      title = o.bus ? T("Bus urbano", "City bus") : T("Auto", "Car");
      rows.push([T("Vía", "Street"), via], [T("Velocidad", "Speed"), vel], [T("Ahora", "Now"), est]);
    }
  } else if (s.kind === "p") {
    title = s.item.name || t.name || T("Parque", "Park");
    kind = tipoParque(t);
    const a = Math.abs(area2(s.item.p)) / 2;
    rows.push([T("Área", "Area"), a >= 10000 ? `${fmtNum(Math.round(a / 1000) / 10)} ha` : `${fmtNum(Math.round(a / 10) * 10)} m²`]);
  } else {
    const b = s.item;
    const st = metroSt.find(m => m.mods.some(q => q[0] === b.id));  // modulo de una estacion del Metropolitano
    // la estacion de la linea (visor/viaje.js): el nombre que OSM no trae en el Centro y a donde viajar desde ahi
    if (st) linea = estacionDe(st.mods.reduce((a, q) => a + q[1], 0) / st.mods.length, st.mods.reduce((a, q) => a + q[2], 0) / st.mods.length);
    const nom = st && (st.name || linea?.e.nombre);
    kind = st ? "Metropolitano" : TYPE[t.building] || TYPE.yes;
    title = st ? (nom ? T(`Estación ${nom}`, `${nom} Station`) : T("Estación del Metropolitano", "Metropolitano station"))
      : t.name || t.brand || kind;
    if (title === kind) kind = "";
    const lv = parseInt(t["building:levels"], 10);
    const MANO = T("Dibujada a mano, a partir de fotos", "Drawn by hand, from photos");  // un lugar de lugares/: ni tabla ni GEM-15
    if (t.building === "huaca" || t.building === "stadium") {  // la piramide y las tribunas no tienen pisos; el area es la del sitio entero
      const gem = b.src === "gem15";  // el estadio: lo alto de la tribuna sale de GEM-15
      rows.push([T("Altura", "Height"), `≈ ${fmtNum(Math.round(b.h))} m${gem ? T(", más o menos 8", ", give or take 8") : ""}`]);
      if (gem) rows.push([T("Fuente", "Source"), T("GEM-15, no una cinta métrica", "GEM-15, not a tape measure")]);
      else if (b.src === "mano") rows.push([T("Fuente", "Source"), MANO]);
      rows.push([T("Área", "Area"), `${fmtNum(Math.round(Math.abs(area2(b.p)) / 2000) / 10)} ha`]);
    } else {
      // si la altura sale de una parte mas alta que el cuerpo, los pisos de OSM son los del cuerpo: se estiman;
      // con base elevada cuentan solo los metros construidos
      const own = lv > 0 && (st || !(b.x && b.h > (b.nave ?? b.h) + 0.5));  // la estacion: el techo no es otra parte
      if (t.building !== "lighthouse")  // el faro es una torre hueca con su escalera, sin pisos
        rows.push([T("Pisos", "Floors"), own ? String(lv) : `≈ ${Math.max(1, Math.round((b.h - (b.b || 0)) / 3))}`]);
      // una altura estimada se dice con su margen y con de donde sale (los ± son los de docs/datos-osm.md);
      // la de un lugar dibujado a mano sale de fotos: aproximada, pero sin un margen que dar
      const mano = b.src === "mano", gem = b.src === "gem15", est = !mano && (gem || b.est);
      rows.push([T("Altura", "Height"), `${est || mano ? "≈ " : ""}${fmtNum(Math.round(b.h))} m${est ? `, ${T("más o menos", "give or take")} ${gem ? 8 : 14}` : ""}`]);
      if (mano) rows.push([T("Fuente", "Source"), MANO]);
      else if (est) rows.push([T("Fuente", "Source"), gem ? T("GEM-15, no una cinta métrica", "GEM-15, not a tape measure")
        : T("Estimada por tipo de edificio, no medida", "Estimated from the building type, not measured")]);
    }
    if (b.ov) rows.push([T("Planta", "Footprint"), T("Google Open Buildings, vía Overture Maps (no está en OpenStreetMap)",
      "Google Open Buildings, via Overture Maps (not in OpenStreetMap)")]);
    const use = useOf(t);
    if (use) rows.push([T("Uso", "Use"), use]);
    if (t.stars) rows.push([T("Estrellas", "Stars"), "★".repeat(Math.min(5, parseInt(t.stars, 10) || 0)) || t.stars]);
  }
  const street = t["addr:street"], num = t["addr:housenumber"];
  if (street || num) rows.unshift([T("Dirección", "Address"), [street, num].filter(Boolean).join(" ")]);
  if (t.opening_hours) rows.push([T("Horario", "Hours"), t.opening_hours === "24/7" ? T("Abierto las 24 horas", "Open 24 hours") : t.opening_hours]);
  $("cardk").textContent = kind;
  $("cardk").hidden = !kind;
  $("cardt").textContent = title;
  const dl = $("cardd");
  dl.replaceChildren();
  for (const [k, v] of rows) {
    const dt = document.createElement("dt"), dd = document.createElement("dd");
    dt.textContent = k; dd.textContent = v;
    dl.append(dt, dd);
  }
  const web = $("cardw");
  web.hidden = !/^https?:\/\//i.test(t.website || "");
  if (!web.hidden) web.href = t.website;
  $("cardl").href = `https://www.openstreetmap.org/${s.item.rel ? "relation" : "way"}/${s.item.id}`;  // rel: edificio guardado como relacion
  // solo los edificios y los parques salen de OSM (un surfista o un avión no tienen id ahí), y una huella de
  // Overture tampoco: no hay nada que abrir
  $("cardl").hidden = !(s.kind === "b" || s.kind === "p") || !!s.item.ov || s.item.id == null;
  const mej = $("cardmej");
  mej.hidden = s.kind !== "b";
  if (!mej.hidden) {
    const b = s.item, tipoOsm = b.rel ? "relation" : "way";
    const osmId = !b.ov && b.id != null ? `${tipoOsm}/${b.id}` : T("huella de Overture (sin ID en OSM)", "Overture footprint (no OSM ID)");
    const osmEdit = !b.ov && b.id != null ? `\n- **${T("Editar en OpenStreetMap", "Edit on OpenStreetMap")}:** https://www.openstreetmap.org/edit?${tipoOsm}=${b.id}` : "";
    const issueTitle = T(`Mejorar edificio: ${title}`, `Improve building: ${title}`);
    const issueBody = [
      `- **${T("Elemento", "Element")}:** ${title}${kind ? ` (${kind})` : ""}`,
      `- **ID:** ${osmId}${osmEdit}`,
      b.h ? `- **${T("Altura actual", "Current height")}:** ${Math.round(b.h)} m (${b.src || "osm"})` : "",
      `- **${T("Coordenadas (mundo)", "World coordinates")}:** (${Math.round(b.cx)}, ${Math.round(b.cy)})`,
      `- **${T("Enlace", "Link")}:** ${location.href}`,
      "",
      T("¿Qué te gustaría mejorar? (altura, pisos, nombre o modelado a mano en `lugares/`):", "What would you like to improve? (height, levels, name, or hand-crafted model in `lugares/`):")
    ].filter(Boolean).join("\n");
    mej.href = `https://github.com/AbelTarazona/tiny-lima/issues/new?title=${encodeURIComponent(issueTitle)}&body=${encodeURIComponent(issueBody)}`;
  }
  const vuelo = $("carda");  // un avión: su vuelo en el mapa de adsb.lol
  vuelo.hidden = !avion?.enlace;
  if (avion?.enlace) vuelo.href = avion.enlace;
  $("cardc").hidden = !navigator.clipboard || !deItem.has(s.item);  // un surfista no tiene dirección propia
  const pBtn = $("cardp");
  pBtn.hidden = !(s.kind === "b" || s.kind === "p");
  pBtn.onclick = pBtn.hidden ? null : () => abrirEditorLugar(s);
  ponerViajeFicha(linea);  // una estacion: la lista para viajar a otra
  const seg = $("cards");
  if (seg) {
    seg.hidden = !esMovil(s);
    if (!seg.hidden) {
      const on = siguiendo(s.item);
      seg.setAttribute("aria-pressed", on);
      seg.textContent = on ? T("Siguiendo", "Following") : T("Seguir", "Follow");
      seg.onclick = () => seguir(!siguiendo());
    } else seg.onclick = null;
  }
  card.hidden = false;
  document.body.style.setProperty("--credh", document.querySelector(".credit").offsetHeight + "px");  // la etiqueta va encima del crédito, que en pantallas angostas ocupa dos o tres líneas
  document.body.style.setProperty("--cardh", card.offsetHeight + "px");  // en pantallas angostas las herramientas suben
}
// una entidad elegida se mueve: su ficha se rehace cada segundo si cambió lo que dice, y se cierra cuando ya no está
let fichaT = 0, fichaTxt = "";
function movilVivo(s) {
  if (!s) return false;
  if (s.kind === "a") return (s.item.sim ? simulados : aviones).includes(s.item);
  if (s.kind === "v") return enElAire(s.item);
  if (s.kind === "s") return !s.item.fuera;
  if (s.kind === "c") return cars.includes(s.item);
  if (s.kind === "g") return cats.includes(s.item);
  if (s.kind === "e") return eventos.includes(s.item);
  if (s.kind === "u") return ambulantes.includes(s.item) && viva(s.item);
  if (s.kind === "w") return walkers.includes(s.item) && viva(s.item) && !s.item.fuera;
  return true;
}
export function seguirFicha(now) {
  if (!esMovil(sel)) return;
  if (!movilVivo(sel)) return select(null);
  if (now - fichaT < 1000) return;
  fichaT = now;
  let txt;
  if (sel.kind === "a") txt = JSON.stringify(sel.item.sim ? fichaSimulado(sel.item) : fichaAvion(sel.item));
  else if (sel.kind === "v") txt = `${Math.round(sel.item.z || 0)}|${Math.round(sel.item.d || 0)}|${sel.item.turn >= 0}`;
  else if (sel.kind === "s") txt = sel.item.state;
  else if (sel.kind === "g") txt = `${sel.item.wait > 0}`;
  else if (sel.kind === "u") txt = `${sel.item.wait > 0}|${!!sel.item.paraguas}`;
  else if (sel.kind === "w") txt = `${sel.item.wait > 0}|${!!sel.item.talk}|${!!sel.item.festeja}|${!!sel.item.agitado}|${!!sel.item.paraguas}|${sel.item.e?.L?.n || ""}`;
  else txt = `${sel.item.e?.L?.n || ""}|${Math.round((sel.item.v || 0) * 3.6)}|${sel.item.wait > 0}|${sel.item.pare > 0}`;
  if (txt !== fichaTxt) { fichaTxt = txt; showCard(sel); }
}
// ---- «Cámara a bordo»: la cámara sigue a la entidad móvil elegida cuando se pulsa «Seguir» ----
// Va con ella (lo que se movió desde el paso anterior) y de a poco la trae al centro de la pantalla a la altura
// a la que se dibuja; en pantalla angosta un poco más arriba para no taparla con la ficha. Mover el mapa a mano sin
// cambiar el zoom la suelta; acercar o alejar y girar no.
let view, pointers, screenToWorld, redraw, tidy, corta, soltar, pararViaje;
export function conectarCamara(d) {
  ({ view, pointers, screenToWorld, redraw, tidy, corta, soltar, pararViaje } = d);
}
let cam = null, camT = 0, camLimpia = 0, camOn = false;
export const siguiendo = (o = sel?.item) => camOn && esMovil(sel) && sel.item === o;
export function seguir(on = !camOn) {
  if (!esMovil(sel)) on = false;
  camOn = !!on;
  cam = null;
  if (camOn) {
    camT = 0;
    corta?.();
    soltar?.();
    pararViaje?.();
  }
  const seg = $("cards");
  if (seg && !seg.hidden) {
    seg.setAttribute("aria-pressed", camOn);
    seg.textContent = camOn ? T("Siguiendo", "Following") : T("Seguir", "Follow");
  }
  redraw?.();
  schedule?.();
}
function zDeSel(s) {
  if (s.kind === "a") return zDe(s.item);
  if (s.kind === "v") return (s.item.z || 0) + 3;
  if (s.kind === "s") return LOW_Z;
  return s.item.z || 0;
}
// desde el bucle, con su propio reloj (en celular a 30 por segundo, como caminar: seguirla repinta el fondo)
export function seguirCamara(now) {
  if (!camOn || !esMovil(sel)) { cam = null; camT = 0; return; }
  if (TACTIL && camT && now - camT < LIVE_MS - 4) return;
  const dt = camT ? Math.min(0.1, Math.max(0, (now - camT) / 1000)) : 0;
  camT = now;
  pasoCamara(dt);
}
export function pasoCamara(dt) {
  const o = camOn && esMovil(sel) ? sel.item : null;
  if (!o || !view) { cam = null; return; }
  if (cam?.o !== o) cam = { o };
  if (cam.suelta) return;
  const guarda = () => { cam.wx = view.wx; cam.wy = view.wy; cam.z = view.z; };
  // movida a mano más de 8 px desde el último paso (o desde antes de poner los dedos) sin cambiar el zoom: se suelta.
  const mpp = Math.hypot(...screenToWorld(1, 0));  // metros por px
  if (cam.z === view.z && Math.hypot(view.wx - cam.wx, view.wy - cam.wy) > 8 * mpp) { seguir(false); return; }
  if (pointers.size) { cam.tx = undefined; return; }  // con dedos en la pantalla no se guarda: se compara con lo de antes
  const P = projector();
  if (!P || vuelo) { cam.tx = undefined; return guarda(); }
  const [dx, dy] = P.dir, h = zDeSel(sel) / 1.2;  // dir: hacia la cámara por cada 1.2 m de altura
  const [ox, oy] = screenToWorld(0, innerWidth <= 600 ? -0.1 * innerHeight : 0);  // como encuadre()
  const tx = o.x - dx * h - ox, ty = o.y - dy * h - oy, x0 = view.wx, y0 = view.wy;
  if (cam.tx !== undefined && Math.hypot(tx - cam.tx, ty - cam.ty) < 80) { view.wx += tx - cam.tx; view.wy += ty - cam.ty; }
  const f = matchMedia("(prefers-reduced-motion: reduce)").matches ? 1 : 1 - Math.exp(-dt * 4);
  view.wx += (tx - view.wx) * f; view.wy += (ty - view.wy) * f;
  const lim = v => Math.min(60000, Math.max(-60000, v));  // el mismo tope que la dirección de la página (VLIM en index.html)
  view.wx = lim(view.wx); view.wy = lim(view.wy);
  cam.tx = tx; cam.ty = ty;
  guarda();
  if (Math.hypot(view.wx - x0, view.wy - y0) < 0.005) return;
  redraw();
  // frame() posterga tidy en cada cuadro: siguiendo largo rato se llama cada tanto, como al caminar
  if ((camLimpia += dt) > 2.5) { camLimpia = 0; tidy(false); }
}
export function select(s, fijo) {
  if (!fijo && s && sel && s.item === sel.item) s = null;  // otro clic en lo mismo lo suelta (fijo: llegar por el buscador o por un enlace no)
  if (!s || s.item !== sel?.item) { camOn = false; cam = null; }
  fichaTxt = "";
  setSel(s);
  showCard(s);
  if (!$("muestras").hidden) ubicarMuestras();  // en un telefono la ficha sube las herramientas
  anotar();
  schedule();
}

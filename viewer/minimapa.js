// El minimapa: la zona entera en chico, en una esquina, con el recuadro de lo que se ve. Un clic o un
// arrastre ahi lleva la vista a ese punto; la lista de arriba salta (volando) de una zona a otra.
// Se dibuja con la misma proyeccion que el mapa (lin(h), sin alturas), asi que gira con el y el recuadro
// de la pantalla es siempre un rectangulo derecho. El dibujo de fondo se guarda y solo se rehace si cambia
// el rumbo, la zona o el tamano; en cada cuadro se pega y encima va el recuadro. Debajo de la zona va la maqueta
// de fondo (fondo.js), como en el mapa grande: el recuadro girado no llena el minimapa y sus esquinas no quedan negras.
// La lista trae todos los distritos de zonas.py (viewer/distritos.json): los que todavia no se dibujaron se
// ven solo en la maqueta, con su recuadro marcado.
// En Navidad, un punto rojo marca a Papa Noel; si va por otra zona, una flecha roja en el borde apunta hacia el.
// Como se mueve, live() llama a vivoMinimapa en cada cuadro y se repinta solo si el punto cambio de lugar.
import { T } from "./idioma.js";
import { invL, app } from "./proyeccion.js";
import { dpr } from "./estado.js";
import { $, NEON } from "./lienzos.js";
import { fondoListo, fondoEnMini, miniFaltan } from "./fondo.js";
import { papaNoelEn } from "./navidad.js";
import { viajeEnMini } from "./viaje.js";

// lo que viene de index.html: la camara, la proyeccion y como mover la vista
let H = null;
export function conectarMinimapa(h) { H = h; }

const caja = $("mini"), cv = $("minic"), g = cv.getContext("2d"), zonasEl = $("minizonas"), plegar = $("miniplegar");
const base = document.createElement("canvas"), bg = base.getContext("2d");
let ZS = [];          // las zonas con recuadro: { slug, nombre, start, bbox, dibujada, c: centro, k: escala con el rumbo de ahora }
let scRef = null;      // referencia a scene.json para armar capas por zona bajo demanda (evita bloquear al abrir)
let clave = "", W = 0, Hh = 0, zi = 0, listo = false;
let faltan = -1;      // cuadros de la maqueta que el dibujo de fondo todavia espera (-1: sin maqueta)
let lista = null;     // el <select> de zonas
let arrastre = null;  // el puntero que esta moviendo la vista desde el minimapa
let ultH = null, marca = "";  // el rumbo del ultimo pintado y donde quedo la marca de Papa Noel (para no repintar de mas)

const MAYOR = new Set(["motorway", "trunk", "primary", "busway"]), MEDIA = new Set(["secondary", "tertiary", "motorway_link", "primary_link"]);

const ring = (P, p) => { P.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) P.lineTo(p[i], p[i + 1]); P.closePath(); };
const dentro = (b, x, y) => x >= b[0] && x <= b[2] && y >= b[1] && y <= b[3];

// todos los distritos de zonas.py, en metros (los escribe zonas.py; va en el repo y no en tiles/, asi el sitio
// los tiene sin volver a publicar). Si no llega, la lista queda con las zonas dibujadas, como antes
const DISTRITOS = fetch("viewer/distritos.json").then(r => r.ok ? r.json() : []).catch(() => []);

// lo llama index.html cuando llega scene.json (ya unido con las zonas)
export function iniciarMinimapa(sc, zonas) {
  if (!sc || !sc.bbox) return;
  scRef = sc;
  const bbs = sc.bboxes || [sc.bbox];
  // cada zona con el recuadro que contiene su punto de inicio (si la escena de una zona no llego, no aparece)
  ZS = zonas.map(z => ({ ...z, dibujada: true, bbox: bbs.find(b => dentro(b, z.start[0], z.start[1])) })).filter(z => z.bbox);
  if (!ZS.length) return;
  armarLista();
  // despues, los distritos que faltan (sin dibujar): se suman a la lista cuando llega viewer/distritos.json
  DISTRITOS.then(ds => {
    const hay = new Set(ZS.map(z => z.slug));
    const mas = (Array.isArray(ds) ? ds : []).filter(d => d && !hay.has(d.slug) && d.bbox && d.start)
      .map(d => ({ slug: d.slug, nombre: d.nombre, start: d.start, bbox: d.bbox, dibujada: false }));
    if (!mas.length) return;
    const z = ZS[zi];
    ZS.push(...mas);
    zi = ZS.indexOf(z);
    armarLista(); clave = ""; H.redraw();
  }).catch(e => console.error("minimapa: distritos", e));
  listo = true;
  let plegado = matchMedia("(max-width: 600px)").matches;
  try { const s = localStorage.getItem("tinyLima.minimapa"); if (s === "0" || s === "1") plegado = s === "0"; } catch {}
  ponerPlegado(plegado, false);
  caja.hidden = false;
  medir();
  H.redraw();
}

// la lista de zonas, por nombre: solo si hay mas de una. Una lista y no un boton por zona: con varias
// no caben y los nombres quedaban cortados en una letra. Arriba las dibujadas; abajo las que solo estan en la maqueta
function armarLista() {
  zonasEl.textContent = ""; lista = null;
  if (ZS.length < 2) return;
  lista = document.createElement("select");
  lista.className = "btn";
  lista.setAttribute("aria-label", T("Ir a otra zona", "Go to another zone"));
  lista.title = lista.getAttribute("aria-label");
  const opciones = dib => ZS.map((z, i) => [z, i]).filter(([z]) => z.dibujada === dib)
    .sort((a, b) => a[0].nombre.localeCompare(b[0].nombre, "es")).map(([z, i]) => new Option(z.nombre, i));
  const sin = opciones(false);
  if (!sin.length) lista.append(...opciones(true));
  else for (const [titulo, ops] of [[T("Dibujadas", "Drawn"), opciones(true)], [T("Por dibujar (solo la maqueta)", "Not drawn yet (scale model only)"), sin]]) {
    const og = document.createElement("optgroup");
    og.label = titulo; og.append(...ops); lista.append(og);
  }
  lista.value = zi;
  lista.onchange = () => irZona(+lista.value);
  zonasEl.append(lista);
}

function ponerPlegado(on, guardar = true) {
  caja.classList.toggle("plegado", on);
  plegar.setAttribute("aria-expanded", !on);
  const t = on ? T("Mostrar el minimapa", "Show the minimap") : T("Ocultar el minimapa", "Hide the minimap");
  plegar.setAttribute("aria-label", t); plegar.title = t;
  if (guardar) try { localStorage.setItem("tinyLima.minimapa", on ? "0" : "1"); } catch {}
  clave = ""; medir(); H.redraw();
}
plegar.onclick = () => ponerPlegado(!caja.classList.contains("plegado"));

// el ancho de la columna de herramientas (puede partirse en dos en pantallas bajas): el minimapa va a su izquierda
function medir() {
  const t = document.querySelector(".tools"), c = document.querySelector(".credit");
  if (t) document.body.style.setProperty("--toolsw", t.offsetWidth + "px");
  if (c) document.body.style.setProperty("--credh", c.offsetHeight + "px");
}
new ResizeObserver(medir).observe(document.querySelector(".tools"));
addEventListener("resize", medir);

// la zona que se mira: la que tiene el centro de la vista dentro de su recuadro (no se pisan); fuera de todos,
// la de punto de inicio mas cercano (como el letrero). Primero el recuadro: con todos los distritos, cerca del
// borde de Miraflores el inicio de San Isidro puede quedar mas cerca que el Parque Kennedy
function zonaVista() {
  const { wx, wy } = H.view;
  const i = ZS.findIndex(z => dentro(z.bbox, wx, wy));
  if (i >= 0) return i;
  let best = 0, bd = Infinity;
  ZS.forEach((z, i) => { const d = Math.hypot(wx - z.start[0], wy - z.start[1]); if (d < bd) { bd = d; best = i; } });
  return best;
}
// escala de la zona: que entre entera con el rumbo de ahora, con un margen (al girar se reajusta de a poco,
// porque el rumbo pasa por todos los valores intermedios)
function escala(z, h) {
  const [x0, y0, x1, y1] = z.bbox, L = H.lin(h);
  z.c = [(x0 + x1) / 2, (y0 + y1) / 2];
  let mx = 0, my = 0;
  for (const [x, y] of [[x0, y0], [x1, y0], [x0, y1], [x1, y1]]) {
    const [px, py] = app(L, x - z.c[0], y - z.c[1]);
    mx = Math.max(mx, Math.abs(px)); my = Math.max(my, Math.abs(py));
  }
  const pad = 4;
  return z.k = Math.min((W / 2 - pad) / mx, (Hh / 2 - pad) / my);
}
// metros -> px css del minimapa, y su inversa
const matriz = (z, h) => H.lin(h).map(a => a * z.k);
function aMini(z, M, x, y) { const [px, py] = app(M, x - z.c[0], y - z.c[1]); return [W / 2 + px, Hh / 2 + py]; }
function aMundo(z, M, px, py) { const [x, y] = app(invL(M), px - W / 2, py - Hh / 2); return [z.c[0] + x, z.c[1] + y]; }

function capasDe(z) {
  if (z._capas) return z._capas;
  const [x0, y0, x1, y1] = z.bbox, pad = 250;
  const en = p => p && p.length >= 2 && p[0] >= x0 - pad && p[0] <= x1 + pad && p[1] >= y0 - pad && p[1] <= y1 + pad;
  const edif = new Path2D(), parq = new Path2D(), mes = new Path2D(), hue = new Path2D();
  for (const b of scRef.buildings || []) if (en(b.p)) ring(edif, b.p);
  for (const p of scRef.parks || []) if (en(p.p)) ring(parq, p.p);
  const bbs = scRef.bboxes || [scRef.bbox], ts = scRef.terrains || [scRef.terrain];
  for (let i = 0; i < ts.length; i++) {
    const t = ts[i], tb = bbs[i];
    if (!t || (tb && (tb[2] < x0 || tb[0] > x1 || tb[3] < y0 || tb[1] > y1))) continue;
    if (t.plateau) ring(mes, t.plateau);
    for (const h of t.holes || []) ring(hue, h);
  }
  const fina = [], media = [], mayor = [];
  for (const r of scRef.roads || []) {
    const p = r.p;
    if (!p || p.length < 4) continue;
    if (!(en(p) || (p[p.length - 2] >= x0 - pad && p[p.length - 2] <= x1 + pad && p[p.length - 1] >= y0 - pad && p[p.length - 1] <= y1 + pad))) continue;
    (MAYOR.has(r.hw) ? mayor : MEDIA.has(r.hw) ? media : fina).push(p);
  }
  return z._capas = {
    edif, parq, mes, hue,
    calles: [[0.6, fina, "rgba(190, 182, 164, .55)"], [1.1, media, "#d8d0bb"], [1.7, mayor, "#ece6cc"]],
  };
}

function dibujarBase(z, M, h) {
  base.width = cv.width; base.height = cv.height;
  const [a, b, c, d] = M, [ex, ey] = aMini(z, M, 0, 0);
  bg.setTransform(1, 0, 0, 1, 0, 0);
  bg.fillStyle = "#0e0d13"; bg.fillRect(0, 0, base.width, base.height);
  // alrededor del recuadro, la maqueta (mientras no llega, o con ?sinfondo, queda el negro)
  faltan = fondoEnMini(bg, M, z.c, [W / 2, Hh / 2], h, dpr, z.dibujada ? z.bbox : null);
  const enMetros = () => bg.setTransform(dpr * a, dpr * b, dpr * c, dpr * d, dpr * ex, dpr * ey);
  enMetros();
  if (!z.dibujada) {  // sin dibujar: la maqueta y el recuadro que se dibujara, en linea punteada
    const [x0, y0, x1, y1] = z.bbox;
    bg.beginPath(); bg.rect(x0, y0, x1 - x0, y1 - y0);
    bg.setTransform(dpr, 0, 0, dpr, 0, 0);
    bg.lineWidth = 3; bg.strokeStyle = "rgba(14, 13, 19, .75)"; bg.stroke();
    bg.setLineDash([4, 3]); bg.lineWidth = 1.2; bg.strokeStyle = "#ece6cc"; bg.stroke(); bg.setLineDash([]);
    return;
  }
  // el recuadro de la zona: lo que queda bajo la meseta (playa y mar) va de mar.
  const [x0, y0, x1, y1] = z.bbox, C = capasDe(z);
  bg.save();
  bg.beginPath(); bg.rect(x0, y0, x1 - x0, y1 - y0); bg.clip();
  bg.fillStyle = "#24506a"; bg.fillRect(x0, y0, x1 - x0, y1 - y0);
  bg.fillStyle = "#5a554d"; bg.fill(C.mes);
  bg.fillStyle = "#24506a"; bg.fill(C.hue, "evenodd");
  bg.fillStyle = "#5f8a4a"; bg.fill(C.parq);
  bg.fillStyle = "#8a8070"; bg.fill(C.edif);
  // las calles: el trazo se arma en metros y se pinta en px, asi el grosor no se deforma con la isometria
  for (const [w, lista, color] of C.calles) {
    enMetros();
    bg.beginPath();
    for (const p of lista) { bg.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) bg.lineTo(p[i], p[i + 1]); }
    bg.setTransform(dpr, 0, 0, dpr, 0, 0);
    bg.lineWidth = w; bg.lineCap = bg.lineJoin = "round"; bg.strokeStyle = color; bg.stroke();
  }
  bg.restore();
}

// lo llama frame() en cada pintado del fondo, con el rumbo que se dibujo
export function pintarMinimapa(h) {
  if (!listo || caja.classList.contains("plegado")) return;
  const w = cv.clientWidth, hh = cv.clientHeight;
  if (!w || !hh) return;
  if (w !== W || hh !== Hh || cv.width !== Math.round(w * dpr)) {
    W = w; Hh = hh; cv.width = Math.round(w * dpr); cv.height = Math.round(hh * dpr); clave = "";
  }
  if (!arrastre) zi = zonaVista();  // arrastrando no se cambia de zona bajo el dedo
  const z = ZS[zi];
  escala(z, h);
  const M = matriz(z, h);
  // se rehace tambien cuando llega la maqueta o alguno de sus cuadros que faltaban
  const k = `${zi}|${h.toFixed(2)}|${cv.width}x${cv.height}|${fondoListo()}`;
  if (k !== clave || (faltan > 0 && miniFaltan() < faltan)) { clave = k; dibujarBase(z, M, h); }
  if (lista && lista.value !== String(zi)) lista.value = zi;
  ultH = h;
  encima(z, M);
}

// lo llama live() en cada cuadro: si Papa Noel se movio (o aparecio, o se fue) en el minimapa, se repinta
// lo de encima con el rumbo del ultimo pintado (el fondo guardado no cambia)
export function vivoMinimapa() {
  if (!listo || ultH === null || caja.classList.contains("plegado") || !W) return;
  const z = ZS[zi];
  if (!z || !z.k) return;
  const M = matriz(z, ultH);
  if (dondePapaNoel(z, M).clave !== marca) encima(z, M);
}

// donde cae Papa Noel en el minimapa: adentro, un punto; afuera, la flecha en el borde, hacia el
const BORDE = 7;
function dondePapaNoel(z, M) {
  const p = papaNoelEn();
  if (!p) return { clave: "" };
  const [x, y] = aMini(z, M, p[0], p[1]);
  if (x >= BORDE && x <= W - BORDE && y >= BORDE && y <= Hh - BORDE)
    return { clave: `p${Math.round(x * 2)},${Math.round(y * 2)}`, x, y };
  // la flecha: sobre la recta del centro a Papa Noel, donde corta el borde (con BORDE px de margen)
  const dx = x - W / 2, dy = y - Hh / 2, f = Math.min((W / 2 - BORDE) / Math.abs(dx || 1e-9), (Hh / 2 - BORDE) / Math.abs(dy || 1e-9));
  const ang = Math.atan2(dy, dx);
  return { clave: `f${Math.round(W / 2 + dx * f)},${Math.round(Hh / 2 + dy * f)},${Math.round(ang * 20)}`, x: W / 2 + dx * f, y: Hh / 2 + dy * f, ang };
}

function encima(z, M) {
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.drawImage(base, 0, 0);
  // el recuadro de la pantalla: en el minimapa mide la pantalla por k / zoom (la misma lin, otra escala)
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  const [cx, cy] = aMini(z, M, H.view.wx, H.view.wy), f = z.k / H.view.z;
  const rw = Math.max(6, innerWidth * f), rh = Math.max(4, innerHeight * f);
  g.fillStyle = `rgba(${NEON}, .16)`; g.fillRect(cx - rw / 2, cy - rh / 2, rw, rh);
  g.lineWidth = 2.4; g.strokeStyle = "rgba(14, 13, 19, .7)"; g.strokeRect(cx - rw / 2, cy - rh / 2, rw, rh);
  g.lineWidth = 1.3; g.strokeStyle = `rgb(${NEON})`; g.strokeRect(cx - rw / 2, cy - rh / 2, rw, rh);
  // si el recuadro es muy chico (mapa muy acercado), una cruz para encontrarlo
  if (rw < 14) { g.beginPath(); g.moveTo(cx - 7, cy); g.lineTo(cx + 7, cy); g.moveTo(cx, cy - 7); g.lineTo(cx, cy + 7); g.stroke(); }
  // el viaje en el Metropolitano: lo que falta del recorrido, el destino y el bus (viewer/viaje.js); con la vista
  // siguiendo al bus el fondo se repinta en cada paso, y esto con el
  const vj = viajeEnMini();
  cv.dataset.viaje = vj ? "si" : "";
  if (vj) {
    g.beginPath();
    vj.ruta.forEach(([x, y], i) => { const [px, py] = aMini(z, M, x, y); i ? g.lineTo(px, py) : g.moveTo(px, py); });
    g.lineCap = g.lineJoin = "round";
    g.lineWidth = 3.6; g.strokeStyle = "rgba(14, 13, 19, .75)"; g.stroke();
    g.lineWidth = 1.8; g.strokeStyle = "rgb(96, 158, 238)"; g.stroke();
    const [dx, dy] = aMini(z, M, ...vj.destino), [bx, by] = aMini(z, M, ...vj.bus);
    g.beginPath(); g.arc(dx, dy, 2.6, 0, Math.PI * 2);
    g.fillStyle = "#f4f1e8"; g.fill(); g.lineWidth = 1.2; g.strokeStyle = "rgb(96, 158, 238)"; g.stroke();
    g.beginPath(); g.arc(bx, by, 3.2, 0, Math.PI * 2);
    g.lineWidth = 2.4; g.strokeStyle = "rgba(14, 13, 19, .8)"; g.stroke();
    g.fillStyle = "rgb(96, 158, 238)"; g.fill(); g.lineWidth = 1; g.strokeStyle = "#f4f1e8"; g.stroke();
  }
  // Papa Noel, encima de todo: rojo con borde oscuro y un brillo blanco, se lee sobre la maqueta y sobre el mar
  const pn = dondePapaNoel(z, M);
  marca = pn.clave;
  cv.dataset.papaNoel = !pn.clave ? "" : pn.ang === undefined ? "punto" : "flecha";
  if (!pn.clave) return;
  g.lineJoin = "round";
  g.beginPath();
  if (pn.ang === undefined) g.arc(pn.x, pn.y, 3.4, 0, Math.PI * 2);
  else {
    const c = Math.cos(pn.ang), s = Math.sin(pn.ang), a = (f, l) => [pn.x + c * f - s * l, pn.y + s * f + c * l];
    g.moveTo(...a(5, 0)); g.lineTo(...a(-3.5, 4)); g.lineTo(...a(-3.5, -4)); g.closePath();
  }
  g.lineWidth = 2.4; g.strokeStyle = "rgba(14, 13, 19, .8)"; g.stroke();
  g.fillStyle = "#e0353c"; g.fill();
  g.lineWidth = 1; g.strokeStyle = "#fff4e8"; g.stroke();
}

// llevar la vista al punto del minimapa bajo el puntero (sin vuelo: es para ir rapido)
function irPunto(e) {
  const r = cv.getBoundingClientRect(), z = ZS[zi];
  if (!z || !W) return;
  const h = H.heading(); escala(z, h);
  const [x, y] = aMundo(z, matriz(z, h), e.clientX - r.left, e.clientY - r.top);
  const [x0, y0, x1, y1] = z.bbox;
  H.corta();
  H.view.wx = Math.min(x1, Math.max(x0, x)); H.view.wy = Math.min(y1, Math.max(y0, y));
  H.redraw();
}
cv.addEventListener("pointerdown", e => {
  if (e.button > 0) return;
  try { cv.setPointerCapture(e.pointerId); } catch {}
  arrastre = e.pointerId;
  cv.classList.add("drag");
  irPunto(e);
});
cv.addEventListener("pointermove", e => { if (arrastre === e.pointerId) irPunto(e); });
const suelta = e => {
  if (arrastre !== e.pointerId) return;
  arrastre = null; cv.classList.remove("drag");
  H.idleSoon(); H.anotar();
};
cv.addEventListener("pointerup", suelta);
cv.addEventListener("pointercancel", suelta);
// la rueda sobre el minimapa acerca y aleja el mapa grande, desde el centro
cv.addEventListener("wheel", e => { e.preventDefault(); H.zoomAt(Math.exp(-e.deltaY * 0.0015), innerWidth / 2, innerHeight / 2); }, { passive: false });

// saltar a otra zona: se vuela a su punto de inicio, con el zoom de entrada. A una sin dibujar, mas de lejos:
// la maqueta es gruesa y de cerca se ve borrosa
const Z_DIBUJADA = 0.75, Z_MAQUETA = 0.3;
function irZona(i) {
  const z = ZS[i], zz = z.dibujada ? Z_DIBUJADA : Z_MAQUETA;
  H.corta();
  if (matchMedia("(prefers-reduced-motion: reduce)").matches || !H.despegar(z.start[0], z.start[1], zz)) {
    H.view.wx = z.start[0]; H.view.wy = z.start[1]; H.view.z = zz;
    H.zoomEnds(); H.idleSoon(); H.anotar();
  }
  H.redraw();
}

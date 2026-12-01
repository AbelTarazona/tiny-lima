// El minimapa: la zona entera en chico, en una esquina, con el recuadro de lo que se ve. Un clic o un
// arrastre ahi lleva la vista a ese punto; la lista de arriba salta (volando) de una zona a otra.
// Se dibuja con la misma proyeccion que el mapa (lin(h), sin alturas), asi que gira con el y el recuadro
// de la pantalla es siempre un rectangulo derecho. El dibujo de fondo se guarda y solo se rehace si cambia
// el rumbo, la zona o el tamano; en cada cuadro se pega y encima va el recuadro. Debajo de la zona va la maqueta
// de fondo (fondo.js), como en el mapa grande: el recuadro girado no llena el minimapa y sus esquinas no quedan negras.
import { T } from "./idioma.js";
import { invL, app } from "./proyeccion.js";
import { dpr } from "./estado.js";
import { $, NEON } from "./lienzos.js";
import { fondoListo, fondoEnMini, miniFaltan } from "./fondo.js";

// lo que viene de index.html: la camara, la proyeccion y como mover la vista
let H = null;
export function conectarMinimapa(h) { H = h; }

const caja = $("mini"), cv = $("minic"), g = cv.getContext("2d"), zonasEl = $("minizonas"), plegar = $("miniplegar");
const base = document.createElement("canvas"), bg = base.getContext("2d");
let ZS = [];          // las zonas con recuadro: { nombre, start, bbox, c: centro, k: escala con el rumbo de ahora }
let capas = null;     // Path2D en metros: edificios, parques, meseta, huecos
let calles = [];      // [ancho en px css, lista de calles] de mas finas a mas gruesas
let clave = "", W = 0, Hh = 0, zi = 0, listo = false;
let faltan = -1;      // cuadros de la maqueta que el dibujo de fondo todavia espera (-1: sin maqueta)
let lista = null;     // el <select> de zonas
let arrastre = null;  // el puntero que esta moviendo la vista desde el minimapa

const MAYOR = new Set(["motorway", "trunk", "primary", "busway"]), MEDIA = new Set(["secondary", "tertiary", "motorway_link", "primary_link"]);

const ring = (P, p) => { P.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) P.lineTo(p[i], p[i + 1]); P.closePath(); };
const dentro = (b, x, y) => x >= b[0] && x <= b[2] && y >= b[1] && y <= b[3];

// lo llama index.html cuando llega scene.json (ya unido con las zonas)
export function iniciarMinimapa(sc, zonas) {
  if (!sc || !sc.bbox) return;
  const bbs = sc.bboxes || [sc.bbox];
  // cada zona con el recuadro que contiene su punto de inicio (si la escena de una zona no llego, no aparece)
  ZS = zonas.map(z => ({ ...z, bbox: bbs.find(b => dentro(b, z.start[0], z.start[1])) })).filter(z => z.bbox);
  if (!ZS.length) return;
  const edif = new Path2D(), parq = new Path2D(), mes = new Path2D(), hue = new Path2D();
  for (const b of sc.buildings || []) ring(edif, b.p);
  for (const p of sc.parks || []) ring(parq, p.p);
  for (const t of sc.terrains || [sc.terrain]) {
    if (!t) continue;
    if (t.plateau) ring(mes, t.plateau);
    for (const h of t.holes || []) ring(hue, h);
  }
  capas = { edif, parq, mes, hue };
  const fina = [], media = [], mayor = [];
  for (const r of sc.roads || []) (MAYOR.has(r.hw) ? mayor : MEDIA.has(r.hw) ? media : fina).push(r.p);
  calles = [[0.6, fina, "rgba(190, 182, 164, .55)"], [1.1, media, "#d8d0bb"], [1.7, mayor, "#ece6cc"]];
  // la lista de zonas, por nombre: solo si hay mas de una. Una lista y no un boton por zona: con varias
  // no caben y los nombres quedaban cortados en una letra
  zonasEl.textContent = ""; lista = null;
  if (ZS.length > 1) {
    lista = document.createElement("select");
    lista.className = "btn";
    lista.setAttribute("aria-label", T("Ir a otra zona", "Go to another zone"));
    lista.title = lista.getAttribute("aria-label");
    ZS.map((z, i) => [z.nombre, i]).sort((a, b) => a[0].localeCompare(b[0], "es"))
      .forEach(([n, i]) => lista.add(new Option(n, i)));
    lista.onchange = () => irZona(+lista.value);
    zonasEl.append(lista);
  }
  listo = true;
  let plegado = matchMedia("(max-width: 600px)").matches;
  try { const s = localStorage.getItem("tinyLima.minimapa"); if (s === "0" || s === "1") plegado = s === "0"; } catch {}
  ponerPlegado(plegado, false);
  caja.hidden = false;
  medir();
  H.redraw();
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

// la zona que se mira: la de punto de inicio mas cercano al centro de la vista (como el letrero)
function zonaVista() {
  let best = 0, bd = Infinity;
  ZS.forEach((z, i) => { const d = Math.hypot(H.view.wx - z.start[0], H.view.wy - z.start[1]); if (d < bd) { bd = d; best = i; } });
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

function dibujarBase(z, M, h) {
  base.width = cv.width; base.height = cv.height;
  const [a, b, c, d] = M, [ex, ey] = aMini(z, M, 0, 0);
  bg.setTransform(1, 0, 0, 1, 0, 0);
  bg.fillStyle = "#0e0d13"; bg.fillRect(0, 0, base.width, base.height);
  // alrededor del recuadro, la maqueta (mientras no llega, o con ?sinfondo, queda el negro)
  faltan = fondoEnMini(bg, M, z.c, [W / 2, Hh / 2], h, dpr, z.bbox);
  const enMetros = () => bg.setTransform(dpr * a, dpr * b, dpr * c, dpr * d, dpr * ex, dpr * ey);
  enMetros();
  // el recuadro de la zona: lo que queda bajo la meseta (playa y mar) va de mar. Todo se recorta a el: las
  // capas traen todas las zonas, y lo de una vecina (o un parque que sale del recuadro) no es de esta
  const [x0, y0, x1, y1] = z.bbox;
  bg.save();
  bg.beginPath(); bg.rect(x0, y0, x1 - x0, y1 - y0); bg.clip();
  bg.fillStyle = "#24506a"; bg.fillRect(x0, y0, x1 - x0, y1 - y0);
  bg.fillStyle = "#5a554d"; bg.fill(capas.mes);
  bg.fillStyle = "#24506a"; bg.fill(capas.hue, "evenodd");
  bg.fillStyle = "#5f8a4a"; bg.fill(capas.parq);
  bg.fillStyle = "#8a8070"; bg.fill(capas.edif);
  // las calles: el trazo se arma en metros y se pinta en px, asi el grosor no se deforma con la isometria
  for (const [w, lista, color] of calles) {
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

// saltar a otra zona: se vuela a su punto de inicio, con el zoom de entrada
function irZona(i) {
  const z = ZS[i];
  H.corta();
  if (matchMedia("(prefers-reduced-motion: reduce)").matches || !H.despegar(z.start[0], z.start[1], 0.75)) {
    H.view.wx = z.start[0]; H.view.wy = z.start[1]; H.view.z = 0.75;
    H.zoomEnds(); H.idleSoon(); H.anotar();
  }
  H.redraw();
}

// Aviones de verdad sobre Lima: los que llegan o salen del Jorge Chávez, con su posición real. Ver docs/visor.md.
import { rgb, hash01, clamp01 } from "./util.js";
import { ISO_S, TINY_PPM, TACTIL, animOn, dpr, sel } from "./estado.js";
import { NEON, filo, fx } from "./lienzos.js";
import { T } from "./idioma.js";
import { boxPts, drawBox } from "./moviles.js";
import { turnTo } from "./transito.js";
import { cieloVisto } from "./clima.js";

// ======== los datos: /api/aviones (api/aviones.py, OpenSky o adsb.lol) ========
// Cada CADA s se pide la lista, solo con la pestaña a la vista y la animación prendida. La función guarda la
// respuesta en la CDN, así que pedir más seguido no trae datos más nuevos. Si no hay función (el servidor de las
// pruebas, un http.server) o falla, no hay aviones: sin avisos, y se vuelve a probar mucho después.
const URL_API = "/api/aviones";
const CADA = 15e3, ESPERA = 8e3, SIN_API = 10 * 60e3, FALLA = 2 * 60e3;
// el origen del mundo: el centro de zonas.ORIGEN_BBOX (no cambia; si cambiara, cambiar también aquí). Lo usa también
// visor/muestra.js para las coordenadas de la tarjeta
export const LAT0 = -12.12125, LON0 = -77.03475, MX = 111320 * Math.cos(LAT0 * Math.PI / 180), MY = 110574;
const VIEJO = 240;   // s: un dato más viejo ya no se adivina; el avión se va
const FUNDE = 2.5;   // s en que aparece o se va (y en que se corrige cuando llega un dato nuevo)

export const aviones = [];
let ultimoT = 0, prox = 0, pidiendo = false;

// la altura que se dibuja: la real (m) achicada, para que el avión quede en la pantalla sobre su punto del suelo y
// nunca debajo de las torres: 1 000 m se ven a 115 m, 3 000 a 200 y la de crucero, cerca de 300
export const zDibujo = alt => 40 + 260 * (1 - Math.exp(-Math.max(0, alt) / 3000));
// y el tamaño: los de arriba se ven un poco más chicos
const tam = alt => 1 - 0.35 * (1 - Math.exp(-Math.max(0, alt) / 4000));
// lo mismo para los de verdad y los simulados (visor/aeropuerto.js, con o.sim): la altura real, la que se dibuja
// (el simulado la trae hecha: en el suelo va a su altura de verdad) y la subida
export const altDe = o => o.sim ? o.alt : o.d?.alt || 0;
export const zDe = o => o.sim ? o.zd : zDibujo(o.z);
const vsDe = o => o.sim ? o.vs : o.d?.vs || 0;

// la cola, por la aerolínea (las 3 letras OACI del vuelo): [cola, franja]
const COLAS = [
  [/^(LAN|LPE|LXP|TAM|LNE|LCO|DSM)/, [44, 30, 122], [236, 84, 96]],   // LATAM
  [/^(SKU|SKX)/, [96, 44, 150], [80, 200, 230]],                        // Sky
  [/^(JAT|JAP|JES|JSM)/, [20, 54, 128], [230, 40, 50]],                 // JetSMART
  [/^(AVA|TAI|LRC|AVU)/, [214, 34, 40], [250, 250, 250]],               // Avianca
  [/^CMP/, [24, 52, 116], [200, 168, 90]],                              // Copa
  [/^(UAL|DAL|AFR|KLM|IBE|AAL|ARG|AMX|AEA|ACA)/, [30, 48, 96], [200, 204, 214]],
];
function colores(vuelo, id) {
  for (const [re, c, f] of COLAS) if (re.test(vuelo)) return [c, f];
  const h = hash01(id.length, id.charCodeAt(0), id.charCodeAt(id.length - 1) + id.charCodeAt(1));
  const base = [[60, 70, 90], [120, 40, 50], [40, 100, 80], [90, 90, 96], [30, 80, 140]][(h * 5) | 0];
  return [base, [220, 222, 226]];
}

// la posición que dice el dato a la hora t (s unix): sigue derecho con su rumbo, velocidad y subida
function adivina(d, t) {
  const e = Math.min(VIEJO, Math.max(0, t - d.tp)), r = (d.rumbo || 0) * Math.PI / 180, v = d.vel || 0;
  const x = (d.lon - LON0) * MX + Math.sin(r) * v * e, y = (d.lat - LAT0) * MY + Math.cos(r) * v * e;
  return [x, y, Math.max(0, (d.alt || 0) + (d.vs || 0) * e), e];
}
// la hora del servidor de datos ahora: la de la respuesta más lo que pasó desde que llegó
let tResp = 0, tLlego = 0;
const ahora = () => tResp + (performance.now() - tLlego) / 1000;

// una respuesta {t, fuente, aviones:[{id, vuelo, lat, lon, alt, vel, rumbo, vs, suelo, tp}]}
export function cargarAviones(r) {
  if (!r || !Array.isArray(r.aviones)) return 0;
  tResp = r.t; tLlego = performance.now();
  const nuevo = r.t !== ultimoT, vistos = new Set();
  ultimoT = r.t;
  for (const d of r.aviones) {
    if (d.suelo || d.lat == null || d.lon == null || d.tp == null || (d.alt != null && d.alt < 30)) continue;
    vistos.add(d.id);
    let o = aviones.find(a => a.id === d.id);
    const [x, y, z] = adivina(d, ahora());
    if (!o) {
      const [cola, franja] = colores(d.vuelo || "", d.id || "?");
      o = { avion: true, id: d.id, x, y, z, ang: Math.atan2(Math.cos((d.rumbo || 0) * Math.PI / 180), Math.sin((d.rumbo || 0) * Math.PI / 180)),
            bank: 0, ex: 0, ey: 0, ez: 0, a: 0, sale: false, cola, franja, ph: hash01(d.id.length, d.id.charCodeAt(0), 3) * 10 };
      aviones.push(o);
    } else {
      // lo que se ve ahora menos lo que dice el dato nuevo: se va borrando en unos segundos, sin saltos
      const ex = o.x - x, ey = o.y - y;
      if (Math.hypot(ex, ey) < 3000) { o.ex = ex; o.ey = ey; o.ez = o.z - z; } else { o.ex = o.ey = o.ez = 0; }
      o.sale = false;
    }
    o.d = d; o.vuelo = d.vuelo; o.name = d.vuelo || d.id; o.fuente = r.fuente;
  }
  if (nuevo) for (const o of aviones) if (!vistos.has(o.id)) o.sale = true;  // ya no está en la lista: se va
  return vistos.size;
}

async function pedir() {
  if (pidiendo) return;
  pidiendo = true;
  const ab = new AbortController(), t = setTimeout(() => ab.abort(), ESPERA);
  try {
    const r = await fetch(URL_API, { signal: ab.signal, credentials: "omit" });
    if (r.status === 404) prox = Date.now() + SIN_API;
    else if (!r.ok) prox = Date.now() + Math.max(FALLA, 1000 * (+r.headers.get("Retry-After") || 0));
    else { cargarAviones(await r.json()); prox = Date.now() + CADA; }
  } catch (e) { prox = Date.now() + FALLA; }
  clearTimeout(t);
  pidiendo = false;
}
// lo llama index.html una vez; ?aviones=no los apaga (y no pide nada)
export function iniciarAviones() {
  if (new URLSearchParams(location.search).get("aviones") === "no") return;
  const mirar = () => { if (!document.hidden && animOn && Date.now() >= prox) pedir(); };
  setInterval(mirar, 2000);
  document.addEventListener("visibilitychange", mirar);
  mirar();
}

// ======== el vuelo, entre dato y dato ========
// con el reloj de verdad y no con el dt del cuadro (que viene recortado a 0.1 s): la posición ya sale de la hora,
// y así aparecer, irse y corregirse duran lo mismo aunque el navegador dé pocos cuadros
let simAntes = 0;
export function simAviones() {
  const tr = performance.now(), dt = Math.min(5, Math.max(0, (tr - (simAntes || tr)) / 1000));
  simAntes = tr;
  if (!aviones.length || dt <= 0) return;
  const t = ahora(), k = Math.exp(-dt / (FUNDE / 2.5));
  for (let i = aviones.length - 1; i >= 0; i--) {
    const o = aviones[i], [x, y, z, e] = adivina(o.d, t);
    if (e >= VIEJO) o.sale = true;
    o.a = clamp01(o.a + (o.sale ? -dt : dt) / FUNDE);
    if (o.sale && o.a <= 0) { aviones.splice(i, 1); continue; }
    o.ex *= k; o.ey *= k; o.ez *= k;
    const ox = o.x, oy = o.y, a0 = o.ang;
    o.x = x + o.ex; o.y = y + o.ey; o.z = z + o.ez;
    if (Math.hypot(o.x - ox, o.y - oy) > 0.05) turnTo(o, Math.atan2(o.y - oy, o.x - ox), dt * 1.5);
    // la inclinación en el viraje, de lo que giró
    const w = ((o.ang - a0 + Math.PI * 3) % (Math.PI * 2) - Math.PI) / Math.max(dt, 1e-3);
    o.bank += (Math.max(-0.45, Math.min(0.45, w * 4)) - o.bank) * Math.min(1, dt * 1.5);
  }
}

// ======== dibujo: encima de todo, sin que lo tapen los edificios (va mucho más alto que ellos) ========
const BLANCO = [238, 240, 243], PANZA = [212, 216, 222], ALA = [196, 200, 208], MOTOR = [120, 124, 134];
// los colores del avión: los simulados traen los suyos en o.pal (otra librea, para que no se confundan)
const PAL = { cuerpo: BLANCO, panza: PANZA, ala: ALA, motor: MOTOR };
// la transparencia: aparece y se va de a pocos, y con panza de burro los que van sobre la nube se ven a medias
export const alfa = o => o.a * (1 - 0.55 * cieloVisto.gris * clamp01((altDe(o) - 500) / 700));

// mundo -> pantalla en el marco del avión: (lateral, adelante, arriba), con la inclinación del viraje
export function marco(P, o) {
  const ca = Math.cos(o.ang), sa = Math.sin(o.ang), lx = -sa, ly = ca, cb = Math.cos(o.bank), sb = Math.sin(o.bank);
  const s = tam(altDe(o)), zd = zDe(o);
  return { ca, sa, lx, ly, s, zd, W: (lat, fw, up) => {
    const l = (lat * cb - up * sb) * s, h = (up * cb + lat * sb) * s;
    return P.p(o.x + lx * l + ca * fw * s, o.y + ly * l + sa * fw * s, zd + h);
  } };
}
const poly = (g, pts, col) => { g.fillStyle = col; g.beginPath(); g.moveTo(...pts[0]); for (let i = 1; i < pts.length; i++) g.lineTo(...pts[i]); g.closePath(); g.fill(); };

export function drawAvion(g, P, o, now) {
  const { ca, sa, lx, ly, s, zd, W } = marco(P, o), { cuerpo, panza, ala: ALA, motor: MOTOR } = o.pal || PAL;
  const ala = sg => [W(2 * sg, 4, -0.4), W(17 * sg, -7, -0.4 + 1.2), W(17 * sg, -9.5, 0.8), W(2 * sg, -4, -0.4)];  // diedro: sube a la punta
  const cola = sg => [W(1.5 * sg, -14, 0.8), W(6.5 * sg, -18, 1.1), W(6.5 * sg, -19.5, 1.1), W(1.5 * sg, -18.5, 0.8)];
  const motor = sg => drawBox(g, P, boxPts(o.x + (lx * 6 * sg + ca * 0.5) * s, o.y + (ly * 6 * sg + sa * 0.5) * s, ca, sa, 4.5 * s, 2 * s), zd - 2.6 * s, zd - 0.9 * s, MOTOR, MOTOR);
  // qué ala queda detrás: la de la punta más lejana
  const lejos = P.depth(o.x + lx * 17, o.y + ly * 17) > P.depth(o.x - lx * 17, o.y - ly * 17) ? 1 : -1;
  const kl = 0.92 + 0.08 * Math.sign(o.bank * lejos);  // el ala que sube se ve un poco más clara
  // el tren de aterrizaje (los simulados, en el suelo y cerca): la rueda de la nariz y las dos de atrás, bajo la panza
  if (o.tren) for (const [lat, fw] of [[0, 13], [3, -2], [-3, -2]])
    drawBox(g, P, boxPts(o.x + (lx * lat + ca * fw) * s, o.y + (ly * lat + sa * fw) * s, ca, sa, 1.4 * s, 1.1 * s), zd - 3.3 * s, zd - 1.9 * s, [58, 60, 66], [40, 42, 48]);
  motor(lejos);
  poly(g, ala(lejos), rgb(ALA, kl * 0.94)); poly(g, cola(lejos), rgb(ALA, 0.92));
  // el fuselaje: una caja blanca con la nariz más angosta y la panza en sombra
  drawBox(g, P, boxPts(o.x, o.y, ca, sa, 36 * s, 4 * s), zd - 2 * s, zd + 2 * s, cuerpo, panza, [[zd - 2 * s, zd - 1.1 * s, o.franja, 0]]);
  drawBox(g, P, boxPts(o.x + ca * 19.2 * s, o.y + sa * 19.2 * s, ca, sa, 2.6 * s, 2.8 * s), zd - 1.4 * s, zd + 1.3 * s, cuerpo, panza);
  motor(-lejos);
  poly(g, ala(-lejos), rgb(ALA, (2 - kl) * 0.98)); poly(g, cola(-lejos), rgb(ALA, 0.98));
  // la deriva, con el color de la aerolínea
  poly(g, [W(0, -11.5, 2), W(0, -17, 9.5), W(0, -19.8, 9.5), W(0, -18.6, 2)], rgb(o.cola));
  if (ISO_S * P.unit * s > 2.2) poly(g, [W(0, -15.8, 6.2), W(0, -17.3, 9.5), W(0, -18.4, 9.5), W(0, -17.4, 6.2)], rgb(o.franja));
  luces(g, P, o, now, W, false);
}
// de lejos: una cruz del color de la cola
export function drawAvionTiny(g, P, o) {
  const { cuerpo, ala: ALA } = o.pal || PAL;
  const { W } = marco(P, o), u = Math.max(1.5, ISO_S * P.unit * 1.6);
  const alas = () => { g.beginPath(); g.moveTo(...W(15, -7, 0)); g.lineTo(...W(0, 1, 0)); g.lineTo(...W(-15, -7, 0)); g.stroke(); };
  const fuselaje = () => { g.beginPath(); g.moveTo(...W(0, 19, 0)); g.lineTo(...W(0, -17, 0)); g.stroke(); };
  g.lineCap = "round";
  // un borde oscuro para que se lea sobre la ciudad clara
  g.lineWidth = u + 2; g.strokeStyle = "rgba(20,24,34,0.55)"; alas(); fuselaje();
  g.lineWidth = u;
  g.strokeStyle = rgb(ALA); alas();
  g.strokeStyle = rgb(cuerpo); fuselaje();
  g.fillStyle = rgb(o.cola); const [tx, ty] = W(0, -18, 4); g.fillRect(Math.round(tx - u / 2), Math.round(ty - u), Math.ceil(u), Math.ceil(u * 1.5));
  g.lineCap = "butt";
}
// las luces: de día solo el faro rojo que destella y los estrobos blancos de las puntas; de noche (en #beam,
// encima del tinte) también las de navegación (roja a la izquierda, verde a la derecha y blanca en la cola).
// Un simulado dice cuáles lleva prendidas en o.lz: {nav, faro, estrobo, aterrizaje} (en la puerta, ninguna)
function luces(g, P, o, now, W, noche) {
  const t = now / 1000 + o.ph, u = ISO_S * P.unit, dot = Math.max(1, (noche ? 0.9 : 0.6) * u * tam(altDe(o)) * 1.6), lz = o.lz;
  const pon = (q, col, k = 1) => { g.fillStyle = col; g.fillRect(q[0] - dot * k / 2, q[1] - dot * k / 2, dot * k, dot * k); };
  if (noche && (!lz || lz.nav)) { pon(W(17.2, -8.2, 1.4), "#ff3a30"); pon(W(-17.2, -8.2, 1.4), "#3dff7a"); pon(W(0, -19.6, 2.2), "#fff8e0"); }
  // bajando (y bajo), los faros de aterrizaje; el simulado también rodando y en la carrera de despegue
  if (noche && (lz ? lz.aterrizaje : vsDe(o) < -1 && altDe(o) < 1500)) pon(W(0, 20.5, -0.6), "#fffbe6", 1.6);
  if (!animOn) return;  // con la animación apagada todo queda quieto: sin destellos
  if ((!lz || lz.faro) && t % 1.1 < 0.12) pon(W(0, -2, 2.3), "#ff2a20", 1.2);  // el faro de arriba
  const e = t % 1.3;
  if ((!lz || lz.estrobo) && (e < 0.06 || (e > 0.16 && e < 0.22))) { pon(W(17.2, -8.4, 1.4), "#ffffff", 1.4); pon(W(-17.2, -8.4, 1.4), "#ffffff", 1.4); }
}
export { luces };

// los que caen en la pantalla, de atrás hacia adelante (de una lista: la de verdad o la de los simulados)
export function aLaVista(P, W, H, lista = aviones) {
  const m = 30 * ISO_S * P.unit + 8, out = [];
  for (const o of lista) {
    if (!(o.d || o.sim) || o.a <= 0) continue;
    const [x, y] = P.p(o.x, o.y, zDe(o));
    if (x < -m || x > W + m || y < -m || y > H + m) continue;
    out.push(o);
  }
  return out.sort((a, b) => P.depth(b.x, b.y) - P.depth(a.x, a.y));
}
// en #fx, después de los móviles
export function drawAviones(g, P, now) {
  if (!aviones.length) return;
  const tiny = ISO_S * P.unit * 36 * 0.8 < 12 || ISO_S * P.unit < TINY_PPM * 0.5;
  for (const o of aLaVista(P, g.canvas.width, g.canvas.height)) {
    g.globalAlpha = alfa(o);
    if (g.globalAlpha < 0.02) continue;
    tiny ? drawAvionTiny(g, P, o) : drawAvion(g, P, o, now);
  }
  g.globalAlpha = 1;
}
// de noche, en #beam (lo llama noche.js): las luces encima del tinte
export function lucesAviones(g, P, now, level) {
  if (!aviones.length) return;
  for (const o of aLaVista(P, g.canvas.width, g.canvas.height)) {
    g.globalAlpha = level * alfa(o);
    luces(g, P, o, now, marco(P, o).W, true);
  }
}

// ======== elegirlo y su ficha (visor/ficha.js) ========
// el que hay bajo un punto del lienzo (px del lienzo, no CSS): el más cercano a la raya de la nariz a la cola,
// con un radio de dedo como mínimo. Se prueba antes que todo lo demás: va encima de todo
export function pickAvion(P, sx, sy, lista = aviones) {
  let best = null, bd = Infinity;
  for (const o of aLaVista(P, fx.width, fx.height, lista)) {
    if (alfa(o) < 0.15) continue;
    const { W, s } = marco(P, o), [ax, ay] = W(0, 19, 0), [bx, by] = W(0, -19, 0);
    const dx = bx - ax, dy = by - ay, k = clamp01(((sx - ax) * dx + (sy - ay) * dy) / (dx * dx + dy * dy || 1));
    const d = Math.hypot(sx - ax - dx * k, sy - ay - dy * k), r = Math.max((TACTIL ? 22 : 12) * dpr, 17 * s * ISO_S * P.unit);
    if (d < r && d / r < bd) { bd = d / r; best = o; }
  }
  return best && { kind: "a", item: best };
}
// lo elegido: un anillo alrededor del avión y una raya punteada hasta su punto del suelo (sin oclusión, como él)
export function drawAvionSel(P, now, g) {
  const o = sel.item;
  if (!(o.d || o.sim) || o.a <= 0) return;
  const { W, s } = marco(P, o), [cx, cy] = W(0, -2, 1), [px, py] = P.p(o.x, o.y, 0);
  const r = Math.max(13 * dpr, 24 * s * ISO_S * P.unit), pulse = animOn ? 0.82 + 0.18 * Math.sin(now / 280) : 1;
  g.save();
  g.globalAlpha = o.a;
  g.beginPath(); g.moveTo(cx, cy + r * 0.62); g.lineTo(px, py);
  g.setLineDash([3 * dpr, 4 * dpr]); g.lineWidth = 1.2 * dpr; g.strokeStyle = `rgba(${NEON},${0.55 * pulse})`; g.stroke();
  g.setLineDash([]);
  g.beginPath(); g.ellipse(cx, cy, r, r * 0.62, 0, 0, Math.PI * 2);
  filo(g, 2 * dpr);
  g.lineWidth = 2 * dpr; g.strokeStyle = `rgba(${NEON},${0.95 * pulse})`; g.shadowColor = `rgba(${NEON},.9)`; g.shadowBlur = 10 * dpr; g.stroke();
  g.restore();
}

// la aerolínea, por las 3 letras OACI del vuelo (COLAS junta varias en un color; aquí van por nombre)
const AEROLINEAS = [
  [/^(LAN|LPE|LXP|TAM|LNE|LCO|DSM)/, "LATAM"], [/^(SKU|SKX)/, "Sky Airline"], [/^(JAT|JAP|JES|JSM)/, "JetSMART"],
  [/^(AVA|TAI|LRC|AVU)/, "Avianca"], [/^CMP/, "Copa Airlines"], [/^UAL/, "United Airlines"], [/^DAL/, "Delta"],
  [/^AFR/, "Air France"], [/^KLM/, "KLM"], [/^IBE/, "Iberia"], [/^AAL/, "American Airlines"],
  [/^ARG/, "Aerolíneas Argentinas"], [/^AMX/, "Aeroméxico"], [/^AEA/, "Air Europa"], [/^ACA/, "Air Canada"],
  [/^BOV/, "Boliviana de Aviación"], [/^GLO/, "GOL"], [/^JBU/, "JetBlue"], [/^FDX/, "FedEx"], [/^UPS/, "UPS"],
  [/^GTI/, "Atlas Air"], [/^CLX/, "Cargolux"],
];
export const aerolinea = vuelo => (AEROLINEAS.find(([re]) => re.test(vuelo || "")) || [])[1] || null;
const FUENTES = { opensky: "OpenSky Network", "adsb.lol": "adsb.lol" };

// de dónde viene y a dónde va: /api/aviones?ruta=VUELO (adsbdb, por la función), una vez por vuelo y solo al
// abrir su ficha. Mientras se pide, o si no hay, la ficha va sin ruta; seguirFicha la redibuja cuando llega
const rutas = new Map();  // vuelo -> undefined mientras se pide | {origen, destino} | null
function rutaDe(vuelo) {
  if (!/^[A-Z0-9]{3,8}$/.test(vuelo || "")) return null;
  if (!rutas.has(vuelo)) {
    rutas.set(vuelo, undefined);
    const ab = new AbortController(), t = setTimeout(() => ab.abort(), ESPERA);
    fetch(`${URL_API}?ruta=${vuelo}`, { signal: ab.signal, credentials: "omit" })
      .then(r => r.ok ? r.json() : null).then(j => rutas.set(vuelo, j?.ruta || null))
      .catch(() => rutas.set(vuelo, null)).finally(() => clearTimeout(t));
  }
  return rutas.get(vuelo) || null;
}
// adsbdb da la ruta por el indicativo y a veces es vieja o de la vuelta: solo se muestra si calza con lo que
// hace el avión. Una ruta sin Lima solo si va alto (de paso); bajo, uno que sube no llega y uno que baja no sale
const LIM = "SPJC";
function creible(r, d) {
  const alt = d.alt ?? 0, vs = d.vs ?? 0;
  if (r.origen?.icao !== LIM && r.destino?.icao !== LIM) return alt > 6000;
  if (alt < 4000 && r.destino?.icao === LIM && vs > 2) return false;
  if (alt < 4000 && r.origen?.icao === LIM && vs < -2) return false;
  return true;
}
const lugar = a => `${a.ciudad || a.nombre || "?"}${a.iata || a.icao ? ` (${a.iata || a.icao})` : ""}`;
const RUMBOS = () => T(["el norte", "el noreste", "el este", "el sureste", "el sur", "el suroeste", "el oeste", "el noroeste"],
  ["North", "Northeast", "East", "Southeast", "South", "Southwest", "West", "Northwest"]);

// lo que dice la ficha de un avión: { titulo, tipo, filas: [[nombre, valor]], enlace }. Los números salen del
// último dato corrido a la hora de ahora (lo mismo que se dibuja), no de la altura achicada del dibujo
export function fichaAvion(o) {
  const d = o.d || {}, fmt = n => n.toLocaleString(T("es-PE", "en-US")), filas = [];
  const [, , alt, edad] = adivina(d, ahora());
  filas.push([T("Altura", "Altitude"), d.alt == null ? T("Sin dato", "Unknown")
    : `${fmt(Math.round(alt / 10) * 10)} m (${fmt(Math.round(alt * 3.28084 / 100) * 100)} ${T("pies", "ft")})`]);
  if (d.vel != null) filas.push([T("Velocidad", "Speed"), `${fmt(Math.round(d.vel * 3.6))} km/h`]);
  if (d.vs != null) {
    const m = fmt(Math.round(Math.abs(d.vs) * 6) * 10);
    filas.push([T("Ahora", "Now"), d.vs > 1 ? T(`Sube ${m} m por minuto`, `Climbing ${m} m per minute`)
      : d.vs < -1 ? T(`Baja ${m} m por minuto`, `Descending ${m} m per minute`) : T("Vuela nivelado", "Flying level")]);
  }
  if (d.rumbo != null) filas.push([T("Rumbo", "Heading"), `${T("Hacia ", "")}${RUMBOS()[Math.round(d.rumbo / 45) % 8]} (${Math.round(d.rumbo)}°)`]);
  const ruta = rutaDe(d.vuelo), conRuta = ruta && creible(ruta, d);
  if (conRuta) filas.unshift([T("Viene de", "From"), lugar(ruta.origen)], [T("Va a", "To"), lugar(ruta.destino)]);
  const s = Math.round(edad), hace = s < 60 ? `${s} s` : `${Math.round(s / 60)} min`;
  filas.push([T("Datos", "Data"), `${o.fuente === "muestra" ? T("Muestra de prueba", "Test sample") : FUENTES[o.fuente] || o.fuente || "?"}, ${T(`posición de hace ${hace}`, `position from ${hace} ago`)}${conRuta ? T("; ruta de adsbdb.com", "; route from adsbdb.com") : ""}`]);
  return {
    titulo: d.vuelo || T("Vuelo sin indicativo", "Flight without a callsign"),
    tipo: aerolinea(d.vuelo) || T("Avión", "Airplane"),
    filas,
    enlace: /^[0-9a-f]{6}$/i.test(o.id || "") ? `https://adsb.lol/?icao=${o.id.toLowerCase()}` : null,
  };
}

// El clima de Lima: Open-Meteo (sin clave) o, si no responde, uno simulado segun la fecha. Ver docs/visor.md.
// Lo leen garua.js (el cielo gris, la neblina y la garua), mar.js (las olas y los surfistas) y quien quiera el
// viento. No dibuja nada.
import { EN, T } from "./idioma.js";
import { clamp01 } from "./util.js";
import { $ } from "./lienzos.js";

// lo que viene de index.html (el bucle y la direccion de la pagina): se conecta una vez, al cargar
let schedule = () => {}, anotar = () => {};
export function conectarClima(d) {
  ({ schedule, anotar } = d);
}

// ======== datos ========
// Un punto en Miraflores para el pronostico y otro mar adentro, frente a la Costa Verde, para el oleaje (el
// modelo de olas no tiene datos en tierra). Solo van coordenadas: nada de quien mira.
const PRONOSTICO = "https://api.open-meteo.com/v1/forecast?latitude=-12.12&longitude=-77.03&timezone=America%2FLima"
  + "&current=temperature_2m,relative_humidity_2m,cloud_cover,cloud_cover_low,visibility,precipitation,weather_code,wind_speed_10m,wind_direction_10m";
const OLEAJE = "https://marine-api.open-meteo.com/v1/marine?latitude=-12.14&longitude=-77.06&timezone=America%2FLima"
  + "&current=wave_height,wave_direction,wave_period,swell_wave_height,swell_wave_period";
const CADA = 30 * 60e3;        // se vuelve a pedir cada media hora (los datos de Open-Meteo cambian cada 15 min)
const VIEJO = 6 * 3600e3;      // lo guardado sirve hasta 6 h si la red falla; despues, el simulado
const ESPERA = 8000;           // ms antes de dar una consulta por perdida
const GUARDA = "tinylima.clima";

// El estado del clima, para leer desde cualquier modulo (se actualiza en el sitio; no cambia de objeto).
//   fuente      "open-meteo" (recien pedido), "guardado" (lo ultimo que respondio, si ahora falla la red) o
//               "simulado" (segun el mes y la hora del dispositivo)
//   t           cuando se midio (ms desde 1970)
//   nubes, nubesBajas  0..1   visibilidad  m   llovizna  mm/h   humedad  0..1   temp  °C   codigo  WMO
//   viento      { vel: km/h, dir: grados de donde viene (0 = del norte, 90 = del este), vx, vy: m/s hacia donde
//               sopla, en metros del mundo (x al este, y al norte, como scene.json) }
//   olas        { alto: m, periodo: s, dir: grados de donde vienen }
export const clima = {
  fuente: "simulado", t: 0, nubes: 0, nubesBajas: 0, visibilidad: 20000, llovizna: 0, humedad: 0.7, temp: 20, codigo: 0,
  viento: { vel: 0, dir: 200, vx: 0, vy: 0 }, olas: { alto: 1.4, periodo: 13, dir: 210 },
};
// el cielo que se dibuja, 0..1, despues de aplicar el modo: gris (panza de burro), bruma (neblina del mar) y
// llovizna (garua). garua.js va hacia estos valores de a pocos.
export const cielo = { gris: 0, bruma: 0, llovizna: 0 };
// y el que se esta viendo en este momento (lo mueve garua.js; arranca igual al pedido, sin fundido)
export const cieloVisto = { gris: 0, bruma: 0, llovizna: 0 };
let primero = true;

// ---- el clima simulado: Lima no cambia mucho de un ano a otro ----
// gris por mes (ene..dic): sol en el verano, panza de burro de junio a octubre
const GRIS_MES = [0.15, 0.1, 0.15, 0.4, 0.7, 0.9, 0.95, 0.95, 0.9, 0.8, 0.55, 0.3];
const TEMP_MES = [26, 27, 26, 23, 20, 18, 17, 16.5, 17, 18, 20.5, 23];
export function simular(d = new Date()) {
  const m = d.getMonth(), h = d.getHours() + d.getMinutes() / 60, f = d.getDate() / 31;
  // entre un mes y el siguiente, lineal (asi no salta el 1 de cada mes)
  const mes = A => A[m] + (A[(m + 1) % 12] - A[m]) * Math.max(0, f - 0.5);
  const inv = clamp01((mes(GRIS_MES) - 0.1) / 0.85);  // 0 en pleno verano, 1 en pleno invierno
  // de manana cierra mas; en las tardes de verano abre el sol
  const dia = h < 11 ? 0.12 : h >= 13 && h < 18 ? -0.18 * (1 - inv) - 0.05 : 0.05;
  const gris = clamp01(mes(GRIS_MES) + dia);
  // la brisa del mar: del sur-suroeste, mas fuerte en la tarde
  const brisa = 9 + 9 * clamp01(1 - Math.abs(h - 15) / 5);
  Object.assign(clima, {
    fuente: "simulado", t: d.getTime(), nubes: gris, nubesBajas: gris, codigo: gris > 0.85 ? 51 : gris > 0.6 ? 3 : 1,
    visibilidad: gris > 0.85 && (h < 10 || h > 20) ? 4000 : 15000, llovizna: gris > 0.85 && (h < 10 || h > 20) ? 0.05 : 0,
    humedad: 0.7 + 0.2 * inv, temp: Math.round((mes(TEMP_MES) + 3 * Math.sin((h - 9) / 24 * 2 * Math.PI)) * 10) / 10,
  });
  ponViento(brisa, 200);
  Object.assign(clima.olas, { alto: Math.round((1.2 + 0.6 * inv) * 10) / 10, periodo: 12 + 2 * inv, dir: 210 });
}
function ponViento(vel, dir) {
  const r = dir * Math.PI / 180, ms = vel / 3.6;
  Object.assign(clima.viento, { vel, dir, vx: -Math.sin(r) * ms, vy: -Math.cos(r) * ms });
}

// ---- Open-Meteo ----
function pedir(url) {
  const ctl = new AbortController(), to = setTimeout(() => ctl.abort(), ESPERA);
  return fetch(url, { signal: ctl.signal, credentials: "omit" })
    .then(r => { if (!r.ok) throw new Error(r.status); return r.json(); })
    .then(j => { if (!j || !j.current) throw new Error("sin datos"); return j.current; })
    .finally(() => clearTimeout(to));
}
const num = (v, d) => typeof v === "number" && isFinite(v) ? v : d;
// pasa las respuestas al estado; sin oleaje, las olas se quedan con las del simulado
function aplicar(f, m, t, fuente) {
  simular(new Date(t));  // la base: lo que no venga se queda con lo de la fecha
  Object.assign(clima, {
    fuente, t, nubes: num(f.cloud_cover, 50) / 100, nubesBajas: num(f.cloud_cover_low, 50) / 100,
    visibilidad: num(f.visibility, 20000), llovizna: num(f.precipitation, 0), humedad: num(f.relative_humidity_2m, 70) / 100,
    temp: num(f.temperature_2m, clima.temp), codigo: num(f.weather_code, 0),
  });
  ponViento(num(f.wind_speed_10m, clima.viento.vel), num(f.wind_direction_10m, clima.viento.dir));
  if (m) {
    // la altura de las olas (mar de fondo y de viento juntos) y el periodo del mar de fondo, que es el que
    // marca el ritmo en la orilla; si falta, el periodo de todo el oleaje
    const alto = num(m.wave_height, num(m.swell_wave_height, NaN)), per = num(m.swell_wave_period, num(m.wave_period, NaN));
    if (isFinite(alto)) clima.olas.alto = alto;
    if (isFinite(per)) clima.olas.periodo = per;
    clima.olas.dir = num(m.wave_direction, clima.olas.dir);
  }
}
function leerGuardado() {
  try { const g = JSON.parse(localStorage.getItem(GUARDA)); if (g && g.f && g.t) return g; } catch (e) {}
  return null;
}
let pidiendo = false, prox = 0;
export async function actualizarClima() {
  if (pidiendo) return;
  pidiendo = true;
  try {
    const [f, m] = await Promise.allSettled([pedir(PRONOSTICO), pedir(OLEAJE)]);
    if (f.status === "fulfilled") {
      const t = Date.now(), mv = m.status === "fulfilled" ? m.value : null;
      aplicar(f.value, mv, t, "open-meteo");
      try { localStorage.setItem(GUARDA, JSON.stringify({ t, f: f.value, m: mv })); } catch (e) {}
    } else {
      // sin red (o sin respuesta): lo ultimo que llego, si no es muy viejo; si no, el simulado. Nunca un aviso.
      const g = leerGuardado();
      if (g && Date.now() - g.t < VIEJO) aplicar(g.f, g.m, g.t, "guardado");
      else simular();
    }
  } catch (e) { simular(); }
  pidiendo = false;
  prox = Date.now() + CADA;
  calcCielo();
}

// ======== el modo y el cielo ========
export const CLIMA_MODOS = ["real", "soleado", "garua"];
export let climaModo = "real";
const FORZADO = { soleado: { gris: 0, bruma: 0, llovizna: 0 }, garua: { gris: 0.95, bruma: 0.8, llovizna: 0.7 } };
// del clima al cielo: las nubes bajas son la panza de burro; la poca visibilidad y la humedad, la neblina;
// los codigos de llovizna (51-57) y de lluvia, la garua
function cieloReal() {
  const c = clima, niebla = c.codigo === 45 || c.codigo === 48;
  const gris = clamp01(Math.max(c.nubesBajas, c.nubes * 0.6) * 0.95 + (niebla ? 0.3 : 0));
  const bruma = clamp01(gris * 0.35 + clamp01((10000 - c.visibilidad) / 8000) * 0.7 + clamp01((c.humedad - 0.85) / 0.15) * 0.3 + (niebla ? 0.4 : 0));
  const cod = c.codigo, lluvia = cod >= 51 && cod <= 57 ? 0.35 + 0.15 * ((cod - 51) % 4) : cod >= 61 && cod <= 82 ? 0.9 : 0;
  // la garua de Lima casi no moja: con el cielo cerrado y el aire saturado, aunque el modelo de 0 mm
  const fina = gris > 0.8 && c.humedad > 0.88 ? 0.25 : 0;
  return { gris, bruma, llovizna: clamp01(Math.max(lluvia, fina, Math.min(1, c.llovizna * 4))) };
}
function calcCielo() {
  Object.assign(cielo, climaModo === "real" ? cieloReal() : FORZADO[climaModo]);
  if (primero) { Object.assign(cieloVisto, cielo); primero = false; }
  ponerEtiqueta();
  schedule();
}
export function setClimaModo(m) {
  if (!FORZADO[m]) m = "real";
  climaModo = m;
  for (const b of botones) b.setAttribute("aria-pressed", b.dataset.clima === m);
  calcCielo();
  anotar();
}

// ---- control: en el panel de la hora ----
const panel = $("horas"), botones = panel ? [...panel.querySelectorAll("[data-clima]")] : [], etiqueta = $("climat");
const FUENTE = { "open-meteo": "Open-Meteo", guardado: T("Open-Meteo (guardado)", "Open-Meteo (saved)"), simulado: T("Simulado según la fecha", "Simulated from the date") };
function ponerEtiqueta() {
  if (!etiqueta) return;
  const c = clima, f = FUENTE[c.fuente];
  const n = (v, d = 0) => v.toLocaleString(EN ? "en" : "es", { maximumFractionDigits: d, minimumFractionDigits: d });
  etiqueta.textContent = c.fuente === "simulado" ? `${f} · ${T("olas", "waves")} ${n(c.olas.alto, 1)} m`
    : `${f} · ${n(c.temp)} °C · ${T("olas", "waves")} ${n(c.olas.alto, 1)} m`;
}
// los botones, la tecla G y la primera consulta: lo llama index.html una vez, despues de conectarClima()
export function iniciarClima() {
  for (const b of botones) b.onclick = () => setClimaModo(b.dataset.clima);
  addEventListener("keydown", e => {
    if (e.ctrlKey || e.metaKey || e.altKey || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || e.target.isContentEditable || $("ayuda").open || $("busca").open || e.key.toLowerCase() !== "g") return;
    setClimaModo(CLIMA_MODOS[(CLIMA_MODOS.indexOf(climaModo) + 1) % CLIMA_MODOS.length]);
  });
  // lo guardado, si es reciente, se usa tal cual y se pide recien cuando toque; si no, el simulado mientras llega
  const g = leerGuardado(), edad = g ? Date.now() - g.t : Infinity;
  if (edad < CADA) { aplicar(g.f, g.m, g.t, "open-meteo"); prox = g.t + CADA; }
  else { simular(); prox = 0; }
  calcCielo();
  // cada minuto mira si toca pedir (y al volver a la pestana); con la pestana oculta no pide
  const mirar = () => { if (!document.hidden && Date.now() >= prox) actualizarClima(); };
  setInterval(mirar, 60e3);
  document.addEventListener("visibilitychange", mirar);
  mirar();
}

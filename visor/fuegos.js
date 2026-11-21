// Ano Nuevo: fuegos artificiales sobre la Costa Verde la noche del 31 (de las 10 de la noche a las 2 de la
// manana, ver visor/fechas.js). Los cohetes salen de la playa o del agua cerca de la orilla
// (scene.terrain.sea.tracks, de Miraflores), suben y revientan en una bola de chispas que caen con la gravedad.
// Todo en metros del mundo: se ve igual en las 8 vistas y en medio del giro. Se dibuja en #beam con "lighter",
// encima del tinte, y un cohete detras de un edificio se tapa entero (una prueba por cohete, con hiddenTiny).
// Lo llama visor/fiestas.js. Ver docs/visor.md#fechas-del-calendario.
import { rnd, hash01 } from "./util.js";
import { ISO_S, LOW_Z, animOn } from "./estado.js";
import { fx } from "./lienzos.js";
import { hiddenTiny } from "./moviles.js";

// Cohetes por segundo en toda la costa, segun las horas desde las 10 de la noche (t): unos pocos sueltos al
// principio, la subida en los ultimos minutos, el reventon de las 12 y despues se van apagando
function ritmo(t) {
  if (t < 1.8) return 0.25;
  if (t < 2) return 0.25 + (t - 1.8) / 0.2 * 2.5;   // 23:48 a 0:00: la cuenta regresiva
  if (t < 2 + 1 / 3) return 7;                       // 0:00 a 0:20: el reventon
  if (t < 3) return 7 - (t - 2 - 1 / 3) / (2 / 3) * 6;  // hasta la 1: de 7 a 1
  return Math.max(0.2, 1 - (t - 3) * 0.8);           // la ultima hora: casi nada
}
const COLORES = [[255, 204, 90], [255, 80, 70], [110, 255, 140], [120, 170, 255], [255, 255, 240], [255, 110, 220]];
const G = 9.8, MAX_CHISPAS = 1800;
const brillo = (() => {
  const n = 32, k = document.createElement("canvas");
  k.width = k.height = n;
  const g = k.getContext("2d"), gr = g.createRadialGradient(n / 2, n / 2, 0, n / 2, n / 2, n / 2);
  gr.addColorStop(0, "rgba(255,240,210,.9)"); gr.addColorStop(0.35, "rgba(255,200,140,.3)"); gr.addColorStop(1, "rgba(255,180,120,0)");
  g.fillStyle = gr; g.fillRect(0, 0, n, n);
  return k;
})();

let salidas = null, cohetes = [], chispas = [], acum = 0, lanzados = 0;
export function setupFuegos(sc) {
  cohetes = []; chispas = []; acum = 0;
  const s = sc.terrain && sc.terrain.sea;
  salidas = s && s.tracks && s.tracks.length >= 50 ? s.tracks : null;
}
const sonda = { x: 0, y: 0, z: 0, zp: 0 };

function lanzar(P) {
  const t = salidas, n = t.length / 5, i = Math.floor(Math.random() * n) * 5;
  const d = rnd(-25, 30);  // negativo: en la playa; positivo: desde una balsa en el agua
  const x = t[i] + t[i + 2] * d, y = t[i + 1] + t[i + 3] * d, zb = rnd(40, 110);  // sobre la meseta
  // que reviente a la vista (con margen); los de fuera de la pantalla no se gastan
  const [sx, sy] = P.p(x, y, zb), m = 60;
  if (sx < -m || sx > fx.width + m || sy < -m || sy > fx.height + m) return;
  const v = rnd(58, 68);  // unos 3 segundos hasta reventar
  cohetes.push({ x, y, z: LOW_Z, v, zb, col: Math.floor(Math.random() * COLORES.length), palmera: Math.random() < 0.18, oculto: false });
  lanzados++;
}
function tapado(P, c) {
  sonda.x = c.x; sonda.y = c.y; sonda.z = c.z; sonda.zp = 0;
  return hiddenTiny(P, sonda, P.depth(c.x, c.y));
}
function reventar(c, P) {
  c.oculto = tapado(P, c);  // donde revienta (no donde iba el cuadro anterior): lo heredan las chispas
  const n = c.palmera ? 34 : 52, col = c.palmera ? 0 : c.col, col2 = Math.random() < 0.35 ? Math.floor(Math.random() * COLORES.length) : col;
  const v0 = c.palmera ? rnd(14, 18) : rnd(18, 26);
  for (let i = 0; i < n && chispas.length < MAX_CHISPAS; i++) {
    // direccion al azar en la esfera (las palmeras, hacia arriba y afuera)
    const zz = c.palmera ? rnd(0.1, 0.9) : rnd(-1, 1), a = rnd(0, Math.PI * 2), r = Math.sqrt(1 - zz * zz), v = v0 * rnd(0.85, 1.05);
    const vida = rnd(1.6, 2.4) * (c.palmera ? 1.25 : 1);
    chispas.push({ x: c.x, y: c.y, z: c.z, vx: r * Math.cos(a) * v, vy: r * Math.sin(a) * v, vz: zz * v, t: 0, vida,
      col: i % 3 === 0 ? col2 : col, px: c.x, py: c.y, pz: c.z, oculto: c.oculto, k: hash01(i, c.x, c.y) });
  }
  c.flash = 0.25;
}

// lanzar y mover (sin dibujar): lo usan drawFuegos y el paso de las pruebas (tinyLima.step)
export function moverFuegos(P, dt, activa) {
  if (activa == null || !salidas || dt <= 0) return;
  acum += ritmo(activa) * dt;
  while (acum >= 1) { acum -= 1; lanzar(P); }
  for (const c of cohetes) {
    c.z += c.v * dt; c.v = Math.max(8, c.v - G * dt);
    if (c.flash != null) c.flash -= dt;
    else if (c.z >= c.zb) reventar(c, P);  // zb: la altura sobre la meseta (z = 0)
  }
  cohetes = cohetes.filter(c => c.flash == null || c.flash > 0);
  const arrastre = Math.exp(-1.6 * dt);
  for (const s of chispas) {
    s.px = s.x; s.py = s.y; s.pz = s.z;
    s.vx *= arrastre; s.vy *= arrastre; s.vz = s.vz * arrastre - G * 0.45 * dt;
    s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt; s.t += dt;
  }
  chispas = chispas.filter(s => s.t < s.vida);
}

// cada cuadro. activa = horas desde las 10 de la noche (o undefined si no toca). g = el contexto de #beam
let cuenta = { cohetes: 0, chispas: 0 };
export function drawFuegos(P, g, dt, activa, noche) {
  if (activa == null || !salidas || !noche) {
    if (cohetes.length || chispas.length) { cohetes = []; chispas = []; }
    cuenta = { cohetes: 0, chispas: 0 };
    return;
  }
  moverFuegos(P, dt, activa);
  // la oclusion: un punto por cohete mientras sube; las chispas heredan el de donde revento
  for (const c of cohetes) if (c.flash == null) c.oculto = tapado(P, c);
  const u = ISO_S * P.unit, dot = Math.max(1, Math.round(Math.min(3, 0.35 * u + 0.6)));
  g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1;
  g.globalCompositeOperation = "lighter";
  // las estelas de los cohetes que suben y el destello al reventar
  for (const c of cohetes) {
    if (c.oculto) continue;
    const [x, y] = P.p(c.x, c.y, c.z);
    if (c.flash != null) {
      const s = Math.max(24, 20 * u) * (0.6 + c.flash * 1.6);
      g.globalAlpha = Math.min(1, c.flash * 4); g.drawImage(brillo, x - s / 2, y - s / 2, s, s); g.globalAlpha = 1;
      continue;
    }
    const [x2, y2] = P.p(c.x, c.y, c.z - 6);
    g.strokeStyle = "rgba(255,200,130,.75)"; g.lineWidth = dot;
    g.beginPath(); g.moveTo(x2, y2); g.lineTo(x, y); g.stroke();
    g.fillStyle = "#fff0c8"; g.fillRect(Math.round(x - dot / 2), Math.round(y - dot / 2), dot, dot);
  }
  // las chispas: un punto y su cola (lo que avanzo en el cuadro), apagandose al final de su vida
  const lineas = COLORES.map(() => []), puntos = COLORES.map(() => []);
  let tapadas = 0;
  for (const s of chispas) {
    if (s.oculto) { tapadas++; continue; }
    const f = s.t / s.vida;
    if (f > 0.7 && s.k < (f - 0.7) / 0.3) continue;  // se apagan de a pocas
    if (animOn && f > 0.5 && Math.sin(s.t * 40 + s.k * 30) < -0.4) continue;  // y titilan
    const [x, y] = P.p(s.x, s.y, s.z), [x0, y0] = P.p(s.px, s.py, s.pz);
    puntos[s.col].push(x, y);
    lineas[s.col].push(x0 + (x0 - x) * 1.5, y0 + (y0 - y) * 1.5, x, y);
  }
  COLORES.forEach((c, k) => {
    if (!puntos[k].length) return;
    g.strokeStyle = `rgba(${c},.45)`; g.lineWidth = Math.max(1, dot * 0.7);
    g.beginPath();
    const L = lineas[k];
    for (let i = 0; i < L.length; i += 4) { g.moveTo(L[i], L[i + 1]); g.lineTo(L[i + 2], L[i + 3]); }
    g.stroke();
    g.fillStyle = `rgb(${c})`;
    g.beginPath();
    const Q = puntos[k];
    for (let i = 0; i < Q.length; i += 2) g.rect(Math.round(Q[i] - dot / 2), Math.round(Q[i + 1] - dot / 2), dot, dot);
    g.fill();
  });
  g.globalCompositeOperation = "source-over";
  cuenta = { cohetes: cohetes.length, chispas: chispas.length, tapadas, lanzados };
}
export const fuegosInfo = () => ({ ...cuenta, costa: !!salidas });

// La garua y el cielo panza de burro: el velo gris, la neblina del mar pegada al acantilado y la llovizna.
// Cuanto de cada cosa sale de clima.js (el clima de verdad o el simulado). Ver docs/visor.md.
import { clamp01, hash01, lift } from "./util.js";
import { $, fx, fctx } from "./lienzos.js";
import { dpr, ISO_S, LOW_Z, animOn } from "./estado.js";
import { cielo, cieloVisto, clima } from "./clima.js";
import { seaData } from "./mar.js";
import { hiddenTiny } from "./moviles.js";
import { lightAt, hour } from "./noche.js";

// ======== el velo: #cielo ========
// Un degradado gris encima de las luces (#glow) y debajo de los faros: apaga los colores y, mas arriba de la
// pantalla (lo que queda lejos), cierra mas, como la bruma. De noche no es gris sino pardo anaranjado: la luz
// de sodio de la ciudad rebotando en las nubes bajas, que tine tambien las ventanas y los faroles. Solo se
// tocan los estilos cuando cambia el color o la opacidad redondeados.
const veloEl = $("cielo");
const DIA = [176, 182, 190], NOCHE = [138, 98, 70];
let veloCss = "", veloStops = null;
function velo(gris, nivel) {
  const a = Math.min(1, gris) * (0.62 - 0.22 * nivel);  // de noche, menos: si no, se pierden las luces
  if (a < 0.01) {
    if (veloCss) { veloCss = ""; veloStops = null; veloEl.style.display = "none"; }
    return;
  }
  const c = DIA.map((v, k) => Math.round(v + (NOCHE[k] - v) * nivel)).join();
  const r = x => Math.round(x * 100) / 100;
  const stops = [[0, r(a * 0.72)], [0.55, r(a * 0.56)], [1, r(a * 0.5)]];
  const css = `linear-gradient(to bottom,${stops.map(([p, al]) => `rgba(${c},${al}) ${p * 100}%`).join()})`;
  if (css === veloCss) return;
  if (!veloCss) veloEl.style.display = "";
  veloCss = css; veloStops = stops.map(([p, al]) => [p, `rgba(${c},${al})`]);
  veloEl.style.backgroundImage = css;
}
// para snapshot(), la muestra y clips: el mismo velo, sobre el lienzo (o su recorte desde sy, con alto total vh)
export function cieloOver(g, sy = 0, vh = g.canvas.height) {
  if (!veloStops) return;
  const gr = g.createLinearGradient(0, -sy, 0, vh - sy);
  for (const [p, c] of veloStops) gr.addColorStop(p, c);
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.fillStyle = gr; g.fillRect(0, 0, g.canvas.width, g.canvas.height);
}

// ======== la neblina del mar ========
// Manchas suaves (un solo sprite de degradado radial, aplastado) sobre la orilla: unas bajas mar adentro y otras
// mas altas, pegadas al pie del acantilado. Van y vienen a lo largo de la costa y respiran despacio. Viven en
// metros del mundo, asi que siguen la costa en las 8 vistas; si un edificio o la meseta tapa el centro de una
// mancha (se guarda por rumbo, como el mar), no se dibuja.
const SPR = document.createElement("canvas");
SPR.width = SPR.height = 64;
{
  const g = SPR.getContext("2d"), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, "rgba(236,240,242,1)"); gr.addColorStop(0.45, "rgba(236,240,242,.55)"); gr.addColorStop(1, "rgba(236,240,242,0)");
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
}
let manchas = null, vis = null, visDx = NaN, visDy = NaN;
function armarManchas() {
  const tr = seaData.tr, out = [];
  for (let i = 2; i < tr.length; i += 4) {
    const h = k => hash01(i, k, 11);
    out.push({ i, d: 12 + 38 * h(1), z: 3 + 9 * h(2), r: 26 + 16 * h(3), ph: 6.3 * h(4), w: 0.03 + 0.03 * h(5) });  // baja, mar adentro
    if (h(6) < 0.7) out.push({ i, d: -6 + 10 * h(7), z: 16 + 26 * h(8), r: 18 + 12 * h(9), ph: 6.3 * h(10), w: 0.02 + 0.03 * h(12) });  // alta, en el acantilado
  }
  manchas = out; vis = new Int8Array(out.length);
}
function drawBruma(P, t, b) {
  if (!seaData) return;
  if (!manchas) armarManchas();
  if (visDx !== P.dir[0] || visDy !== P.dir[1]) { vis.fill(0); visDx = P.dir[0]; visDy = P.dir[1]; }
  const W = fx.width, H = fx.height, Q = lift(P, LOW_Z), px = ISO_S * P.unit, tr = seaData.tr, g = fctx;
  const amax = 0.5 * b;
  for (let j = 0; j < manchas.length; j++) {
    const m = manchas[j], p = tr[m.i], s = 14 * Math.sin(t * m.w + m.ph);  // va y viene a lo largo de la orilla
    const x = p.x + p.nx * m.d + p.tx * s, y = p.y + p.ny * m.d + p.ty * s, [sx, sy] = Q.p(x, y, m.z);
    const R = Math.max(5 * dpr, m.r * px);
    if (sx < -R || sx > W + R || sy < -R || sy > H + R) continue;
    if (!vis[j]) vis[j] = hiddenTiny(P, { x: p.x + p.nx * m.d, y: p.y + p.ny * m.d, z: LOW_Z, zp: m.z }, P.depth(x, y)) ? 2 : 1;
    if (vis[j] === 2) continue;
    g.globalAlpha = amax * (0.55 + 0.45 * Math.sin(t * m.w * 1.7 + m.ph * 2));
    g.drawImage(SPR, sx - R, sy - R * 0.55, 2 * R, 1.1 * R);
  }
  g.globalAlpha = 1;
}

// ======== la garua ========
// Rayitas cortas y claras en la pantalla, apenas visibles, que caen despacio y se corren con el viento.
function drawLlovizna(P, t, l) {
  const W = fx.width, H = fx.height, g = fctx;
  const n = Math.min(420, Math.round(l * 300 * W * H / (1920 * 1080)));
  if (!n) return;
  // hacia donde sopla el viento, en la pantalla (solo cuenta el costado)
  const v = clima.viento, [ax] = P.p(0, 0, 0), [bx, , ] = P.p(v.vx, v.vy, 0);
  const lado = Math.max(-0.6, Math.min(0.6, (bx - ax) / (Math.abs(bx - ax) + 1e-6) * clamp01(v.vel / 25) * 0.6));
  const L = 11 * dpr;
  g.strokeStyle = `rgba(226,232,238,${(0.14 + 0.2 * l).toFixed(3)})`;
  g.lineWidth = Math.max(1, 0.6 * dpr);
  g.beginPath();
  for (let j = 0; j < n; j++) {
    const a = hash01(j, 7, 1), b = hash01(j, 2, 9), c = hash01(j, 5, 5), vel = H * (0.18 + 0.12 * c), len = L * (0.6 + 0.8 * c);
    const y = (b * (H + len) + t * vel) % (H + len), x = ((a * W + y * lado) % W + W) % W;
    g.moveTo(x - lado * len, y - len); g.lineTo(x, y);  // la cola arriba y atras: se inclina hacia donde se corre
  }
  g.stroke();
}

// ======== cada cuadro ========
// llamado por live() despues de drawNight: el cielo visto va de a pocos hacia el pedido (unos segundos), y sin
// animacion salta de una vez. La neblina y la garua tienen su propio reloj, que solo avanza con la animacion.
let last = 0, tg = 0;
export function drawGarua(P, now, advance) {
  const paso = Math.max(0, (now - last) / 1000), dt = Math.min(0.1, paso);  // el reloj propio no salta con la pestana oculta
  last = now;
  const k = animOn ? 1 - Math.exp(-Math.min(1, paso) / 1.5) : 1, V = cieloVisto;
  for (const key of ["gris", "bruma", "llovizna"]) {
    V[key] += (cielo[key] - V[key]) * k;
    if (Math.abs(cielo[key] - V[key]) < 0.002) V[key] = cielo[key];
  }
  if (advance && animOn) tg += dt;
  velo(V.gris, lightAt(hour).level);
  if (V.bruma > 0.01) drawBruma(P, tg, V.bruma);
  if (V.llovizna > 0.01) drawLlovizna(P, tg, V.llovizna);
}

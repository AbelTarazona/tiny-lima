// La seleccion y la ficha: que hay bajo el cursor, su contorno encendido y la tarjeta con sus datos. Ver docs/visor.md.
import { T } from "./idioma.js";
import { $, NEON, cv, fctx, filo, fx } from "./lienzos.js";
import { LIVE_MS, LOW_Z, PLAT, TACTIL, animOn, dpr, metroSt, scene, sel, setSel, vuelo } from "./estado.js";
import { PLATO, maxTop, onPlat } from "./terreno.js";
import { SURF_STATE, drawSurferSel, pickSurfer } from "./mar.js";
import { TYPE, tipoParque, useOf } from "./etiquetas.js";
import { app, invL } from "./proyeccion.js";
import { area2, drawOccluded, gridQuery, overlap, prismPts, rayPrism, sbox, treeBox } from "./siluetas.js";
import { deItem } from "./lugares.js";
import { inPoly } from "./util.js";
import { ubicarMuestras } from "./muestra.js";
import { aviones, drawAvionSel, fichaAvion, pickAvion, zDe } from "./aviones.js";
import { fichaSimulado, pickAeropuerto, simulados } from "./aeropuerto.js";
import { estacionDe, ponerViajeFicha } from "./viaje.js";

// lo que viene de index.html (la proyeccion del cuadro, la direccion de la pagina y el bucle): se conecta una vez, al cargar
let projector, anotar, schedule;
export function conectarFicha(d) {
  ({ projector, anotar, schedule } = d);
}

// seleccion
export function drawSelection(P, now, out = fctx) {  // out: de noche tambien se copia encima del tinte
  if (sel.kind === "s") return drawSurferSel(P, now, out);
  if (sel.kind === "a") return drawAvionSel(P, now, out);
  const pulse = animOn ? 0.82 + 0.18 * Math.sin(now / 280) : 1;
  const W = fx.width, H = fx.height, glow = 10 * dpr;
  if (sel.kind === "p") {
    const p = sel.item.p, pts = [], pz = sel.item.z || 0, low = pz < -0.5;
    for (let i = 0; i < p.length; i += 2) pts.push(P.p(p[i], p[i + 1], pz));
    let bb = [Infinity, Infinity, -Infinity, -Infinity];
    for (const [x, y] of pts) bb = [Math.min(bb[0], x), Math.min(bb[1], y), Math.max(bb[2], x), Math.max(bb[3], y)];
    bb = [Math.max(0, bb[0] - glow), Math.max(0, bb[1] - glow), Math.min(W, bb[2] + glow), Math.min(H, bb[3] + glow)];
    // el suelo del parque: lo tapa todo lo que tenga altura encima
    const occ = scene.buildings.filter(b => (low || b.z0 > -1) && overlap(sbox(P, b), bb))
      .concat(scene.trees.filter(t => (low || t.z > -1) && overlap(treeBox(P, t), bb)));
    if (low && PLAT) occ.push(PLATO);
    drawOccluded(P, bb, occ, g => {
      g.beginPath(); pts.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.closePath();
      g.fillStyle = `rgba(${NEON},${0.26 * pulse})`; g.fill();
      g.lineJoin = "round"; filo(g, 2 * dpr);
      g.lineWidth = 2 * dpr; g.strokeStyle = `rgba(${NEON},${0.95 * pulse})`;
      g.shadowColor = `rgba(${NEON},.9)`; g.shadowBlur = glow; g.stroke();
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
  const occ = scene.buildings.filter(o => o !== b && after(o.z0, P.depth(o.cx, o.cy)) && overlap(sbox(P, o), bb))
    .concat(scene.trees.filter(t => after(t.z, P.depth(t.x, t.y)) && overlap(treeBox(P, t), bb)));
  if (low && PLAT) occ.push(PLATO);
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
    g.shadowColor = `rgba(${NEON},.9)`; g.shadowBlur = glow; g.stroke();
  }, out);
}

// que hay bajo un punto de la pantalla: el edificio que el rayo de vista toca primero, si no, el parque
export function pickAt(sx, sy) {
  const P = projector();
  if (!P) return null;
  const av = pickAvion(P, sx, sy) || pickAeropuerto(P, sx, sy);  // vuelan por encima de todo: primero los de verdad, después los simulados
  if (av) return av;
  if (!scene) return null;
  const sf = pickSurfer(P, sx, sy);
  if (sf) return sf;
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
  const t = s.item.t || {}, rows = [];
  let title, kind, avion = null, linea = null;
  if (s.kind === "a") {
    avion = s.item.sim ? fichaSimulado(s.item) : fichaAvion(s.item);
    title = avion.titulo; kind = avion.tipo;
    rows.push(...avion.filas);
  } else if (s.kind === "s") {
    title = T("Surfista", "Surfer"); kind = "Costa Verde";
    rows.push([T("Ahora", "Now"), SURF_STATE[s.item.state]], [T("Playa", "Beach"), s.item.spot],
      [T("Tabla", "Board"), `${(2.1 * 3.28).toFixed(0)} ${T("pies", "ft")}`]);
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
  const vuelo = $("carda");  // un avión: su vuelo en el mapa de adsb.lol
  vuelo.hidden = !avion?.enlace;
  if (avion?.enlace) vuelo.href = avion.enlace;
  $("cardc").hidden = !navigator.clipboard || !deItem.has(s.item);  // un surfista no tiene dirección propia
  ponerViajeFicha(linea);  // una estacion: la lista para viajar a otra
  card.hidden = false;
  document.body.style.setProperty("--credh", document.querySelector(".credit").offsetHeight + "px");  // la etiqueta va encima del crédito, que en pantallas angostas ocupa dos o tres líneas
  document.body.style.setProperty("--cardh", card.offsetHeight + "px");  // en pantallas angostas las herramientas suben
}
// un avión elegido se mueve: su ficha se rehace cada segundo si cambió lo que dice, y se cierra cuando ya no está
let fichaT = 0, fichaTxt = "";
export function seguirFicha(now) {
  if (sel?.kind !== "a") return;
  if (!(sel.item.sim ? simulados : aviones).includes(sel.item)) return select(null);
  if (now - fichaT < 1000) return;
  fichaT = now;
  const txt = JSON.stringify(sel.item.sim ? fichaSimulado(sel.item) : fichaAvion(sel.item));
  if (txt !== fichaTxt) { fichaTxt = txt; showCard(sel); }
}
// ---- la cámara sigue al avión elegido ----
// Va con él (lo que se movió desde el paso anterior) y además, de a poco, lo trae al centro de la pantalla a la altura
// a la que se dibuja; en una pantalla angosta un poco más arriba, que abajo está la ficha. Lo que mueva la cámara sin
// cambiar el zoom (arrastrar, las flechas, el minimapa, el botón de inicio, caminar) la suelta hasta que se elija otro
// avión; acercar o alejar no. Con dedos en la pantalla o durante un vuelo de la cámara, espera.
let view, pointers, screenToWorld, redraw, tidy;
export function conectarCamara(d) {
  ({ view, pointers, screenToWorld, redraw, tidy } = d);
}
let cam = null, camT = 0, camLimpia = 0;
// desde el bucle, con su propio reloj (en celular a 30 por segundo, como caminar: seguirlo repinta el fondo)
export function seguirCamara(now) {
  if (sel?.kind !== "a") { cam = null; camT = 0; return; }
  if (TACTIL && camT && now - camT < LIVE_MS - 4) return;
  const dt = camT ? Math.min(0.1, Math.max(0, (now - camT) / 1000)) : 0;
  camT = now;
  pasoCamara(dt);
}
export function pasoCamara(dt) {
  const o = sel?.kind === "a" ? sel.item : null;
  if (!o || !view) { cam = null; return; }
  if (cam?.o !== o) cam = { o };
  if (cam.suelta) return;
  const guarda = () => { cam.wx = view.wx; cam.wy = view.wy; cam.z = view.z; };
  // movida a mano más de 8 px desde el último paso (o desde antes de poner los dedos) sin cambiar el zoom: se suelta.
  // Lo poco que corre un dedo al tocar o antes de que llegue el segundo de un pellizco no cuenta
  const mpp = Math.hypot(...screenToWorld(1, 0));  // metros por px
  if (cam.z === view.z && Math.hypot(view.wx - cam.wx, view.wy - cam.wy) > 8 * mpp) { cam.suelta = true; return; }
  if (pointers.size) { cam.tx = undefined; return; }  // con dedos en la pantalla no se guarda: se compara con lo de antes
  const P = projector();
  if (!P || vuelo) { cam.tx = undefined; return guarda(); }
  const [dx, dy] = P.dir, h = zDe(o) / 1.2;  // dir: hacia la cámara por cada 1.2 m de altura
  const [ox, oy] = screenToWorld(0, innerWidth <= 600 ? -0.1 * innerHeight : 0);  // como encuadre()
  const tx = o.x - dx * h - ox, ty = o.y - dy * h - oy, x0 = view.wx, y0 = view.wy;
  if (cam.tx !== undefined) { view.wx += tx - cam.tx; view.wy += ty - cam.ty; }
  const f = matchMedia("(prefers-reduced-motion: reduce)").matches ? 1 : 1 - Math.exp(-dt * 3);
  view.wx += (tx - view.wx) * f; view.wy += (ty - view.wy) * f;
  const lim = v => Math.min(60000, Math.max(-60000, v));  // el mismo tope que la dirección de la página (VLIM en index.html)
  view.wx = lim(view.wx); view.wy = lim(view.wy);
  cam.tx = tx; cam.ty = ty;
  guarda();
  if (Math.hypot(view.wx - x0, view.wy - y0) < 0.005) return;
  redraw();
  // frame() posterga tidy en cada cuadro: siguiendo un avión largo rato se llama cada tanto, como al caminar
  if ((camLimpia += dt) > 2.5) { camLimpia = 0; tidy(false); }
}
export function select(s, fijo) {
  if (!fijo && s && sel && s.item === sel.item) s = null;  // otro clic en lo mismo lo suelta (fijo: llegar por el buscador o por un enlace no)
  setSel(s);
  cam = null;  // elegir (aunque sea el mismo avión otra vez) vuelve a seguir con la cámara
  showCard(s);
  if (!$("muestras").hidden) ubicarMuestras();  // en un telefono la ficha sube las herramientas
  anotar();
  schedule();
}

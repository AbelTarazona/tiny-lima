// Postales con mensaje en la URL: marcar un punto o lugar, escribir una nota corta y compartirla en el hash.
import { T } from "./idioma.js";
import { $, NEON, filo, fx } from "./lienzos.js";
import { LOW_Z, PLAT, animOn, dpr, postalModo, scene, sel, setPostalModo } from "./estado.js";
import { PLATO, maxTop, onPlat } from "./terreno.js";
import { drawOccluded, gridQuery, overlap, rayPrism, sbox, treeBox } from "./siluetas.js";
import { deItem } from "./lugares.js";
import { LAT0, LON0 } from "./aviones.js";
import { app, invL } from "./proyeccion.js";
import { inPoly } from "./util.js";
import { ubicarMuestras } from "./muestra.js";

export const MAX_NOTA = 160;
const BASE_Z = -66;  // el suelo de la maqueta de fondo (MALLA_Z en index.html)

let projector, anotar, escribirDir, dirAhora, schedule, redraw, select, aviso, avisoEl, corta;
export function conectarPostal(d) {
  ({ projector, anotar, escribirDir, dirAhora, schedule, redraw, select, aviso, avisoEl, corta } = d);
}

// ---- codificacion UTF-8 <-> base64url (tolerante a tildes, emojis, saltos de linea, & y =) ----
export function codificarNota(txt) {
  const s = String(txt || "").trim().slice(0, MAX_NOTA);
  if (!s) return "";
  const bytes = new TextEncoder().encode(s);
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function decodificarNota(b64) {
  if (!b64 || !/^[A-Za-z0-9_-]+$/.test(b64)) return "";
  try {
    let s = b64.replace(/-/g, "+").replace(/_/g, "/");
    while (s.length % 4) s += "=";
    const bin = atob(s), bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes).slice(0, MAX_NOTA);
  } catch { return ""; }
}

// ---- coordenadas de un lugar o de cualquier punto en pantalla ----
export function techoLugar(l) {
  if (l.k === "b" && l.item) return (l.item.z0 || 0) + (l.item.nave ?? l.item.h ?? 0);
  return l.z || 0;
}

export function puntoEn(sx, sy) {
  const P = projector?.();
  if (!P) return null;
  const [gx, gy] = app(invL(P.G), sx - P.ex, sy - P.ey), [dx, dy] = P.dir;
  if (scene) {
    const t0 = LOW_Z / 1.2, lx = gx + dx * t0, ly = gy + dy * t0, span = (maxTop - LOW_Z) / 1.2;
    const up = onPlat(gx, gy);
    let best = null, bt = -1;
    gridQuery(Math.min(lx, lx + dx * span) - 1, Math.min(ly, ly + dy * span) - 1,
      Math.max(lx, lx + dx * span) + 1, Math.max(ly, ly + dy * span) + 1, b => {
        if (b.kind !== "b" || (up && b.z0 < -1)) return;
        for (const pr of b.prisms) { const t = rayPrism(lx, ly, LOW_Z, pr, dx, dy); if (t > bt) { bt = t; best = b; } }
      });
    if (best) {
      const place = deItem.get(best) || null;
      return {
        x: Math.round(lx + dx * bt),
        y: Math.round(ly + dy * bt),
        z: Math.round((LOW_Z + bt * 1.2) * 10) / 10,
        place,
      };
    }
    let pk = null, pa = Infinity;
    for (const q of scene.parks) {
      if (up ? q.z || !inPoly(q.p, gx, gy) : !q.z || !inPoly(q.p, lx, ly)) continue;
      const a = q.area ?? (q.area = Math.abs(q.p.reduce((acc, _, i, arr) =>
        i % 2 === 0 ? acc + arr[i] * arr[(i + 3) % arr.length] - arr[(i + 2) % arr.length] * arr[i + 1] : acc, 0)));
      if (a < pa) { pa = a; pk = q; }
    }
    if (pk) {
      const z = pk.z || 0;
      return { x: Math.round(up ? gx : lx), y: Math.round(up ? gy : ly), z: Math.round(z * 10) / 10, place: deItem.get(pk) || null };
    }
    if (!PLAT || up) return { x: Math.round(gx), y: Math.round(gy), z: 0, place: null };
    const enZona = (scene.bboxes || [scene.bbox]).some(bb => bb && lx >= bb[0] && lx <= bb[2] && ly >= bb[1] && ly <= bb[3]);
    if (enZona) return { x: Math.round(lx), y: Math.round(ly), z: Math.round(LOW_Z * 10) / 10, place: null };
    const tb = BASE_Z / 1.2;
    return { x: Math.round(gx + dx * tb), y: Math.round(gy + dy * tb), z: BASE_Z, place: null };
  }
  return { x: Math.round(gx), y: Math.round(gy), z: 0, place: null };
}

export function crearPostal({ x, y, z = 0, place = null, text = "", edit = false }) {
  return { x, y, z, place, text, edit, t: {} };
}

export function abrirEditorEn(pt) {
  if (!pt) return;
  modoMarcar(false);
  select({ kind: "m", item: crearPostal({ ...pt, edit: true }) }, true);
  requestAnimationFrame(() => $("cardta")?.focus());
}

export function abrirEditorLugar(s) {
  if (!s) return;
  const l = deItem.get(s.item) || null;
  if (l) {
    abrirEditorEn({ x: Math.round(l.x), y: Math.round(l.y), z: Math.round(techoLugar(l) * 10) / 10, place: l });
    return;
  }
  const x = s.item?.x ?? s.item?.cx, y = s.item?.y ?? s.item?.cy;
  if (typeof x === "number" && typeof y === "number") {
    abrirEditorEn({ x: Math.round(x), y: Math.round(y), z: Math.round((s.item.z || 0) * 10) / 10, place: null });
  }
}

export function modoMarcar(on = !postalModo) {
  const next = !!on;
  if (next === postalModo) return;
  setPostalModo(next);
  const b = $("postalb");
  if (b) b.setAttribute("aria-pressed", next);
  document.body.classList.toggle("postal-marcando", next);
  if (next) {
    corta?.();
    aviso(T("Toca un punto del mapa para dejar tu postal · Esc cancela",
      "Tap a spot on the map to drop your postcard · Esc cancels"), true, true);
    avisoEl.dataset.tipo = "postal";
  } else if (avisoEl?.dataset.tipo === "postal") {
    avisoEl.hidden = true;
    delete avisoEl.dataset.tipo;
  }
}

export function iniciarPostal() {
  const b = $("postalb");
  if (b) b.onclick = () => modoMarcar();
}

// ---- dibujo y seleccion del pin en el mapa ----
export function drawPostalPin(P, now, out) {
  const o = sel?.kind === "m" ? sel.item : null;
  if (!o) return;
  const [px, py] = P.p(o.x, o.y, o.z || 0);
  const pulse = animOn ? 0.85 + 0.15 * Math.sin(now / 320) : 1;
  const bob = animOn ? Math.sin(now / 420) * 1.2 * dpr : 0;
  const mast = 24 * dpr, w = 15 * dpr, h = 11 * dpr;
  const topY = py - mast + bob;
  const bb = [
    Math.max(0, px - 18 * dpr),
    Math.max(0, topY - h - 12 * dpr),
    Math.min(fx.width, px + w + 16 * dpr),
    Math.min(fx.height, py + 12 * dpr),
  ];
  if (bb[2] <= bb[0] || bb[3] <= bb[1]) return;

  const draw = g => {
    // anillo en el punto de apoyo
    g.beginPath();
    g.ellipse(px, py, 6.5 * dpr, 3.6 * dpr, 0, 0, Math.PI * 2);
    filo(g, 1.8 * dpr);
    g.lineWidth = 1.8 * dpr;
    g.strokeStyle = `rgba(${NEON},${0.95 * pulse})`;
    g.stroke();

    // mastil vertical
    g.beginPath();
    g.moveTo(px, py);
    g.lineTo(px, topY);
    filo(g, 2 * dpr);
    g.lineWidth = 2 * dpr;
    g.strokeStyle = "#ece8de";
    g.stroke();

    // banderin / etiqueta de papel con franja del piso
    const x0 = px, y0 = topY - h;
    g.beginPath();
    g.moveTo(x0, y0);
    g.lineTo(x0 + w, y0);
    g.lineTo(x0 + w - 2.5 * dpr, y0 + h / 2);
    g.lineTo(x0 + w, y0 + h);
    g.lineTo(x0, y0 + h);
    g.closePath();
    g.fillStyle = document.body.classList.contains("noche") ? "#d8d1bd" : "#ebe5d4";
    g.fill();
    g.lineWidth = 1.4 * dpr;
    g.strokeStyle = "#16141b";
    g.stroke();

    g.fillStyle = `rgb(${NEON})`;
    g.fillRect(x0 + 1.4 * dpr, y0 + 1.4 * dpr, 3 * dpr, h - 2.8 * dpr);
  };

  let occ = [];
  if (scene) {
    const d = P.depth(o.x, o.y), low = (o.z || 0) < -1;
    const after = (z, dd) => low ? (z > -1 || dd < d) : (z > -1 && dd < d);
    occ = scene.buildings.filter(b => after(b.z0, P.depth(b.cx, b.cy)) && overlap(sbox(P, b), bb))
      .concat(scene.trees.filter(t => after(t.z, P.depth(t.x, t.y)) && overlap(treeBox(P, t), bb)));
    if (low && PLAT) occ.push(PLATO);
  }
  if (occ.length) drawOccluded(P, bb, occ, draw, out);
  else { out.save(); draw(out); out.restore(); }
}

export function pickPostal(P, sx, sy) {
  if (sel?.kind !== "m") return null;
  const o = sel.item, [px, py] = P.p(o.x, o.y, o.z || 0);
  const hit = Math.hypot(sx - px, sy - (py - 14 * dpr)) <= 22 * dpr || Math.hypot(sx - px, sy - py) <= 16 * dpr;
  return hit ? sel : null;
}

// ---- interfaz de la postal dentro de #card ----
function fmtCoords(x, y) {
  const lat = LAT0 + y / 110574, lon = LON0 + x / (111320 * Math.cos(LAT0 * Math.PI / 180));
  const f = (v, pos, neg) => `${Math.abs(v).toFixed(4)}° ${v < 0 ? neg : pos}`;
  return `${f(lat, "N", "S")} · ${f(lon, "E", T("O", "W"))}`;
}

function refrescarAlturaCard() {
  const card = $("card");
  document.body.style.setProperty("--credh", document.querySelector(".credit").offsetHeight + "px");
  document.body.style.setProperty("--cardh", card.offsetHeight + "px");
  if (!$("muestras").hidden) ubicarMuestras();
}

export function renderPostalCard(o) {
  const place = o.place;
  const titulo = place?.name || T("Postal en el mapa", "Map postcard");
  $("cardk").textContent = o.edit ? T("Nueva postal", "New postcard") : T("Postal", "Postcard");
  $("cardk").hidden = false;
  $("cardt").textContent = titulo;

  const dl = $("cardd");
  dl.replaceChildren();
  const rows = [];
  if (place?.sub) rows.push([T("Lugar", "Place"), place.sub]);
  else rows.push([T("Punto", "Spot"), fmtCoords(o.x, o.y)]);
  for (const [k, v] of rows) {
    const dt = document.createElement("dt"), dd = document.createElement("dd");
    dt.textContent = k; dd.textContent = v;
    dl.append(dt, dd);
  }

  const nota = $("cardm"), ed = $("carded"), ta = $("cardta"), cnt = $("cardcnt");
  const guardarBtn = $("cardg"), cancelarBtn = $("cardn"), editarBtn = $("carde");

  if (o.edit) {
    nota.hidden = true;
    ed.hidden = false;
    ta.value = o.text || "";
    const upd = () => {
      const len = ta.value.length;
      cnt.textContent = `${len} / ${MAX_NOTA}`;
      guardarBtn.disabled = !ta.value.trim();
    };
    ta.oninput = upd;
    upd();
    guardarBtn.onclick = async () => {
      const txt = ta.value.trim().slice(0, MAX_NOTA);
      if (!txt) return;
      o.text = txt;
      o.edit = false;
      escribirDir();
      renderPostalCard(o);
      refrescarAlturaCard();
      redraw?.(); schedule?.();
      if (navigator.clipboard) {
        try {
          await navigator.clipboard.writeText(location.href.split("#")[0] + "#" + dirAhora());
          const b = $("cardc");
          b.textContent = T("Enlace copiado", "Link copied");
          setTimeout(() => { b.textContent = T("Copiar enlace", "Copy link"); }, 1800);
        } catch {}
      }
    };
    cancelarBtn.onclick = () => {
      if (o.text) { o.edit = false; renderPostalCard(o); refrescarAlturaCard(); }
      else if (place?.item) select({ kind: place.k, item: place.item }, true);
      else select(null);
    };
    $("cardc").hidden = true;
    editarBtn.hidden = true;
  } else {
    ed.hidden = true;
    nota.textContent = o.text;
    nota.hidden = !o.text;
    $("cardc").hidden = !navigator.clipboard || !o.text;
    editarBtn.hidden = false;
    editarBtn.textContent = T("Editar nota", "Edit note");
    editarBtn.onclick = () => {
      o.edit = true;
      renderPostalCard(o);
      refrescarAlturaCard();
      requestAnimationFrame(() => $("cardta")?.focus());
    };
  }

  $("cardw").hidden = true;
  $("carda").hidden = true;
  $("cards").hidden = true;
  $("cardv").hidden = true;
  const osmItem = place?.item;
  $("cardl").hidden = !osmItem || !!osmItem.ov || osmItem.id == null;
  if (!$("cardl").hidden) $("cardl").href = `https://www.openstreetmap.org/${osmItem.rel ? "relation" : "way"}/${osmItem.id}`;
  $("cardp").hidden = true;
}

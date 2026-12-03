// Sacar una muestra: la tarjeta de lo que se ve, con la franja de la marca, el menu para elegir su formato y
// la grabacion de clips cortos (5-8 s en WebM). Ver docs/visor.md.
import { T } from "./idioma.js";
import { $, cv, fx } from "./lienzos.js";
import { LOW_Z, sel, anim, animOn, vuelo, shown } from "./estado.js";
import { zDe, LAT0, LON0 } from "./aviones.js";
import { hour, phaseName, fmtHour, nightOver } from "./noche.js";
import { deItem } from "./lugares.js";

// lo que viene de index.html (la camara, el pintado, el bucle y la direccion): se conecta una vez, al cargar
let view, projector, paint, aviso, dirAhora, schedule;
export function conectarMuestra(d) {
  ({ view, projector, paint, aviso, dirAhora, schedule } = d);
}

// ======== sacar una muestra ========
// Lo que se ve (fondo, capa viva, tinte y luces, el color de la maqueta) recortado a una tarjeta apaisada 3:2
// o, si la pantalla es alta, vertical 4:5; debajo, la franja de la marca como en la portada: el nombre sobre
// fondo oscuro con lo elegido y sus datos, y el papel con la direccion y la muestra. Los pixeles del mapa
// pasan tal cual o agrandados por un entero, sin suavizar; el texto se dibuja ya al tamano final.
const ANCHOS = [[50, "ultra-condensed"], [62.5, "extra-condensed"], [75, "condensed"], [87.5, "semi-condensed"],
  [100, "normal"], [112.5, "semi-expanded"], [125, "expanded"], [150, "extra-expanded"], [200, "ultra-expanded"]];
// el lienzo no acepta un ancho variable cualquiera (wdth 147.9): va la palabra clave mas cercana
const anchoDe = w => ANCHOS.reduce((a, b) => Math.abs(b[0] - w) < Math.abs(a[0] - w) ? b : a)[1];
// metros del mundo -> grados, con la proyeccion de motor.py (to_w, al reves). El origen es el centro de
// zonas.ORIGEN_BBOX, no el del recuadro de Miraflores (views[0].bbox), que ya es otro: con ese caia ~354 m al sur
function aLatLon(x, y) {
  return [LAT0 + y / 110574, LON0 + x / (111320 * Math.cos(LAT0 * Math.PI / 180))];
}
function gms(g, pos, neg) {  // 12°07'21" S: con apostrofos, que las fuentes de la marca no traen ′ ni ″
  const s = Math.round(Math.abs(g) * 3600), dd = n => String(n).padStart(2, "0");
  return `${s / 3600 | 0}°${dd((s / 60 | 0) % 60)}'${dd(s % 60)}" ${g < 0 ? neg : pos}`;
}
function enUna(g, t, ancho) {  // recorta con «…» lo que no cabe en una linea
  if (g.measureText(t).width <= ancho) return t;
  while (t.length > 1 && g.measureText(t + "…").width > ancho) t = t.slice(0, -1);
  return t.trimEnd() + "…";
}
// la franja de abajo para una tarjeta de W px: { h, pinta(g, y) }. Las medidas van en unidades k = W/600
// redondeado (2 en una tarjeta de 1200): asi «tiny» (Tiny5) siempre cae en un multiplo de 8 px
function franja(W, d) {
  const k = Math.max(1, Math.round(W / 600)), u = n => Math.round(n * k), pad = u(24);
  const F = {
    tiny: [`${24 * k}px Tiny5`, "normal", 0],
    ciudad: [`800 ${u(24 * d.wk)}px Anybody`, d.ancho, 0],
    tit: [`800 ${u(17)}px Anybody`, "semi-expanded", 0],  // como el titulo de la ficha (wdth 110)
    dat: [`500 ${u(9)}px "Martian Mono"`, "normal", u(9) * .06],
    pie: [`600 ${u(10.5)}px "Martian Mono"`, "normal", 0],  // como el pie de la portada (21 px en 1200)
  };
  const m = document.createElement("canvas").getContext("2d"), ops = [];
  const usar = (g, f) => { g.font = f[0]; g.fontStretch = f[1]; g.letterSpacing = f[2] + "px"; };
  const medir = (f, t) => { usar(m, f); const r = m.measureText(t); return { w: r.width, a: r.actualBoundingBoxAscent, b: r.actualBoundingBoxDescent }; };
  const corto = (f, t, w) => { usar(m, f); return enUna(m, t, w); };
  const texto = (f, t, x, y, color, al = "left") =>
    ops.push((g, y0) => { usar(g, f); g.fillStyle = color; g.textAlign = al; g.fillText(t, x, Math.round(y0 + y)); });
  const caja = (y, h, color) => ops.push((g, y0) => { g.fillStyle = color; g.fillRect(0, y0 + y, W, h); });
  // banda oscura: el nombre a la izquierda y lo elegido con sus datos a la derecha (o debajo, si no cabe al lado)
  const ti = medir(F.tiny, d.tiny), ci = medir(F.ciudad, d.ciudad), gap = u(6), sep = u(28);
  const wmW = ti.w + gap + ci.w, wmH = Math.max(ti.a + ti.b, ci.a + ci.b);
  const datos = d.datos.toUpperCase(), da = medir(F.dat, datos);
  const titulo = d.titulo.toLocaleUpperCase("es"), tA = titulo ? medir(F.tit, "HÁ").a : 0;
  const colH = titulo ? tA + u(10) + da.a : da.a, padY = u(18);
  const lado = wmW + sep + da.w <= W - 2 * pad;
  const bandaH = lado ? 2 * padY + Math.max(wmH, colH) : 2 * padY + wmH + u(14) + colH;
  const wmY = lado ? Math.round((bandaH - wmH) / 2) : padY;
  const colY = lado ? Math.round((bandaH - colH) / 2) : padY + wmH + u(14);
  const colX = lado ? W - pad : pad, al = lado ? "right" : "left", colW = lado ? W - 2 * pad - wmW - sep : W - 2 * pad;
  caja(0, bandaH, d.C.bg);
  texto(F.tiny, d.tiny, pad, wmY + ti.a, d.C.acc);
  texto(F.ciudad, d.ciudad, Math.round(pad + ti.w + gap), wmY + ci.a, d.C.ink);
  if (titulo) texto(F.tit, corto(F.tit, titulo, colW), colX, colY + tA, d.C.ink, al);
  texto(F.dat, corto(F.dat, datos, colW), colX, colY + colH, d.C.dim, al);
  // papel: la direccion a la izquierda y la muestra a la derecha; en una tarjeta angosta, una debajo de la otra
  const sub = d.sub.toUpperCase(), cap = medir(F.pie, "M").a;
  const una = medir(F.pie, d.enlace).w + u(24) + medir(F.pie, sub).w <= W - 2 * pad;
  const pieH = una ? u(34) : u(54), b1 = una ? (u(34) + cap) / 2 : u(14) + cap;
  caja(bandaH, pieH, d.C.papel);
  texto(F.pie, corto(F.pie, d.enlace, W - 2 * pad), pad, bandaH + b1, d.C.tinta);
  if (sub) texto(F.pie, corto(F.pie, sub, W - 2 * pad), una ? W - pad : pad, bandaH + b1 + (una ? 0 : u(20)), d.C.tinta, una ? "right" : "left");
  return { h: bandaH + pieH, pinta(g, y0) { for (const op of ops) op(g, y0); } };
}
const MUESTRA_FUENTES = ["800 24px Anybody", "24px Tiny5", '500 12px "Martian Mono"', '600 12px "Martian Mono"'];
// los formatos de la tarjeta: proporcion (ancho / alto) y el ancho al que tiene que llegar
const FORMATOS = { apaisada: { r: 3 / 2, meta: 1200 }, vertical: { r: 4 / 5, meta: 1080 }, historia: { r: 9 / 16, meta: 1080 } };
const limpio = t => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

function focoElegido() {
  const l = sel && deItem.get(sel.item);
  const P = projector(), pt = l ? [l.x, l.y, l.z || 0]
    : sel && typeof sel.item?.x === "number" ? [sel.item.x, sel.item.y, sel.kind === "s" ? LOW_Z : sel.kind === "a" ? zDe(sel.item) : (sel.item.z || 0)]
    : null;
  const en = pt && P && P.p(...pt), ve = en && en[0] >= 0 && en[1] >= 0 && en[0] <= cv.width && en[1] <= cv.height;
  return { l, pt, en, ve };
}
function datosMuestra({ l, pt, ve }) {
  const sign = document.querySelector(".sign");
  const titulo = ve && !$("card").hidden ? $("cardt").textContent.trim() : "";
  const [lat, lon] = ve ? aLatLon(pt[0], pt[1]) : aLatLon(view.wx, view.wy);
  const raiz = document.querySelector('link[rel="canonical"]')?.href || location.href.split("#")[0];
  const dir = dirAhora(ve), url = raiz + (dir ? "#" + dir : "");
  const css = getComputedStyle(document.documentElement), papel = getComputedStyle($("card"));
  const v = (s, n) => s.getPropertyValue(n).trim();
  return {
    url, titulo,
    d: {
      tiny: sign.querySelector(".wm i").textContent, ciudad: sign.querySelector(".wm b").textContent.toUpperCase(),
      sub: sign.querySelector(".tag")?.textContent.trim() || "", titulo,
      datos: `${gms(lat, "N", "S")} · ${gms(lon, "E", T("O", "W"))} · ${phaseName(hour)} ${fmtHour(hour)}`,
      enlace: url.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, ""),
      wk: +v(css, "--wm-k") || 1, ancho: anchoDe(+v(css, "--wm-wdth") || 100),
      C: { bg: v(css, "--bg"), ink: v(css, "--ink"), dim: v(css, "--dim"), acc: v(css, "--accent"),
        papel: v(papel, "--papel"), tinta: v(papel, "--tinta") },  // de noche la ficha trae su papel mas apagado
    },
  };
}
function medirTarjeta(formato, d) {
  const VW = cv.width, VH = cv.height, tope = Math.min(VW, 2560);
  const fmt = FORMATOS[formato] ? formato : VH > VW ? "vertical" : "apaisada", { r, meta } = FORMATOS[fmt];
  let s, cw, ch, F, H, yF;
  if (fmt === "historia") {
    // la historia va justo en 1080 x 1920 (si la red la achica, el pixel se emborrona) y el mapa la llena
    // entera: la franja sube 250 px para que no la tapen los botones de Instagram, arriba y abajo
    s = [1, 2, 3, 4, 5, 6, 8].find(n => 1080 / n <= tope && 1920 / n <= VH);
    if (s) { cw = 1080 / s; ch = 1920 / s; }
    else { s = 8; cw = Math.max(1, Math.min(tope, Math.floor(VH * r))); ch = Math.min(VH, Math.round(cw / r)); }  // ventana diminuta
    F = franja(cw * s, d); H = ch * s; yF = H - Math.round(H * 250 / 1920) - F.h;
  } else {
    for (s = Math.max(1, Math.ceil(meta / tope)); ; s++) {
      cw = tope; F = franja(cw * s, d);
      for (let i = 0; i < 8 && Math.round((cw * s / r - F.h) / s) > VH; i++) {
        cw = Math.min(tope, Math.floor((VH * s + F.h) * r / s)); F = franja(cw * s, d);
      }
      ch = Math.max(1, Math.min(VH, Math.round((cw * s / r - F.h) / s)));
      if (cw * s >= meta || s >= 8) break;
    }
    H = ch * s + F.h; yF = ch * s;
  }
  return { fmt, s, cw, ch, F, H, yF };
}
function origenRecorte(cw, ch, yF, s, fmt, en, ve) {
  const VW = cv.width, VH = cv.height;
  const [cx, cy] = ve ? en : [VW / 2, VH / 2], yc = fmt === "historia" ? yF / 2 / s : ch / 2;
  return [
    Math.round(Math.max(0, Math.min(Math.max(0, VW - cw), cx - cw / 2))),
    Math.round(Math.max(0, Math.min(Math.max(0, VH - ch), cy - yc))),
  ];
}
// compone unicamente el recorte (sx, sy, cw, ch) en el scratch `sg` con todas las capas en su orden
function componerRecorte(sg, sx, sy, cw, ch) {
  sg.setTransform(1, 0, 0, 1, 0, 0);
  sg.globalCompositeOperation = "source-over";
  sg.globalAlpha = 1;
  sg.clearRect(0, 0, cw, ch);
  if (document.body.classList.contains("maqueta")) sg.filter = "saturate(1.35) contrast(1.06)";
  sg.drawImage(cv, -sx, -sy); sg.drawImage(fx, -sx, -sy); sg.filter = "none";
  nightOver(sg, sx, sy, cv.height);
}
// la tarjeta de lo que se ve ahora: { blob, nombre, url, titulo, ancho, alto, formato }. formato: apaisada,
// vertical, historia o auto (vertical si la pantalla es mas alta que ancha, si no apaisada)
export async function muestra(formato = "auto") {
  for (let t = 0; (anim || vuelo) && t < 80; t++) await new Promise(r => setTimeout(r, 50));  // que termine el giro o el vuelo
  if (!shown) throw new Error("el mapa todavía no se ve");
  await Promise.all(MUESTRA_FUENTES.map(f => document.fonts.load(f)));
  paint();  // fondo, capa viva y luces del mismo instante
  const foco = focoElegido(), { url, titulo, d } = datosMuestra(foco);
  const { fmt, s, cw, ch, F, H, yF } = medirTarjeta(formato, d);
  const [sx, sy] = origenRecorte(cw, ch, yF, s, fmt, foco.en, foco.ve);
  const sc = document.createElement("canvas"); sc.width = cw; sc.height = ch;
  componerRecorte(sc.getContext("2d"), sx, sy, cw, ch);
  const c = document.createElement("canvas"); c.width = cw * s; c.height = H;
  const g = c.getContext("2d");
  g.imageSmoothingEnabled = false;
  g.drawImage(sc, 0, 0, cw, ch, 0, 0, cw * s, ch * s);
  F.pinta(g, yF);
  const blob = await new Promise((ok, mal) => c.toBlob(b => b ? ok(b) : mal(new Error("toBlob no devolvió nada")), "image/png"));
  const nombre = `${limpio(d.tiny + " " + d.ciudad)}-${foco.ve && foco.l ? foco.l.slug : "muestra"}${fmt === "historia" ? "-historia" : ""}.png`;
  return { blob, nombre, url, titulo: titulo || `${d.tiny} ${d.ciudad}`, ancho: c.width, alto: c.height, formato: fmt };
}

// ======== clip animado en WebM (5-8 s) ========
const CLIP_MIN = 5000, CLIP_MAX = 8000, CLIP_FPS = 30, CLIP_BPS = 6_000_000;
const CLIP_MIMES = ["video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm"];
const clipMime = () => typeof MediaRecorder !== "undefined" ? CLIP_MIMES.find(t => MediaRecorder.isTypeSupported(t)) || "" : "";
export const clipSoportado = () => !!clipMime() && typeof HTMLCanvasElement.prototype.captureStream === "function";

let rec = null;  // estado activo mientras se graba un clip
export const grabando = () => !!rec;

function bajarBlob(blob, nombre) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob); a.download = nombre;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}
function actualizarClipUI(ms) {
  const seg = Math.min(8, Math.floor(ms / 1000));
  $("clipt").textContent = `0:0${seg} / 0:08`;
  const stopBtn = $("clipstop");
  const listo = ms >= CLIP_MIN;
  stopBtn.disabled = !listo;
  stopBtn.setAttribute("aria-disabled", !listo);
  stopBtn.title = listo ? T("Detener y guardar el clip", "Stop and save the clip")
    : T("Espera al menos 5 s para guardar", "Wait at least 5 s to save");
}
function pintarFranjaCache(r) {
  const g = r.fc.getContext("2d");
  g.clearRect(0, 0, r.fc.width, r.fc.height);
  r.F.pinta(g, 0);
}
function volcarCuadro(r) {
  const foco = focoElegido();
  if (foco.ve) [r.sx, r.sy] = origenRecorte(r.cw, r.ch, r.yF, r.s, r.fmt, foco.en, true);
  else {
    r.sx = Math.max(0, Math.min(Math.max(0, cv.width - r.cw), r.sx));
    r.sy = Math.max(0, Math.min(Math.max(0, cv.height - r.ch), r.sy));
  }
  const claveFranja = `${fmtHour(hour)}|${document.body.classList.contains("noche")}`;
  if (claveFranja !== r.claveFranja) {
    r.claveFranja = claveFranja;
    const { d } = datosMuestra(foco);
    r.F = franja(r.cw * r.s, d);
    if (r.fc.height !== r.F.h) { r.fc.height = r.F.h; if (r.fmt === "historia") r.yF = r.ch * r.s - Math.round(r.ch * r.s * 250 / 1920) - r.F.h; }
    pintarFranjaCache(r);
  }
  componerRecorte(r.sg, r.sx, r.sy, r.cw, r.ch);
  r.g.imageSmoothingEnabled = false;
  r.g.drawImage(r.sc, 0, 0, r.cw, r.ch, 0, 0, r.cw * r.s, r.ch * r.s);
  r.g.drawImage(r.fc, 0, r.yF);
  r.track?.requestFrame?.();
}
// llamado desde tick() en index.html despues de pintar un cuadro
export function pasoMuestra(now) {
  if (!rec) return;
  const elapsed = now - rec.t0;
  actualizarClipUI(elapsed);
  if (elapsed >= CLIP_MAX) { pararClip(true); return; }
  if (now - rec.lastFrame >= 1000 / CLIP_FPS - 2) {
    rec.lastFrame = now;
    volcarCuadro(rec);
  }
}
export function pararClip(guardar = true) {
  if (!rec) return;
  const r = rec;
  rec = null;
  clearInterval(r.tickId);
  $("clipbar").hidden = true;
  for (const b of [muestrab, muestrago, muestraclip]) b.removeAttribute("aria-busy");
  if (!guardar) {
    r.cancelado = true;
    try { if (r.mr.state !== "inactive") r.mr.stop(); } catch {}
    for (const t of r.stream.getTracks()) t.stop();
    return;
  }
  try { if (r.mr.state !== "inactive") r.mr.stop(); } catch {}
}
export async function grabarClip() {
  if (rec || sacando) return;
  if (!shown) { aviso(T("El mapa todavía no se ve.", "The map isn't visible yet."), true, true); return; }
  const mime = clipMime();
  if (!mime || typeof HTMLCanvasElement.prototype.captureStream !== "function") {
    aviso(T("Tu navegador no permite grabar clips WebM.", "Your browser can't record WebM clips."), true, true);
    return;
  }
  sacando = true;
  for (const b of [muestrab, muestrago, muestraclip]) b.setAttribute("aria-busy", "true");
  try {
    for (let t = 0; (anim || vuelo) && t < 80; t++) await new Promise(r => setTimeout(r, 50));
    await Promise.all(MUESTRA_FUENTES.map(f => document.fonts.load(f)));
    paint();
    const foco = focoElegido(), { d } = datosMuestra(foco);
    const { fmt, s, cw, ch, F, H, yF } = medirTarjeta(formato || "auto", d);
    const [sx, sy] = origenRecorte(cw, ch, yF, s, fmt, foco.en, foco.ve);
    const sc = document.createElement("canvas"); sc.width = cw; sc.height = ch;
    const fc = document.createElement("canvas"); fc.width = cw * s; fc.height = F.h;
    const c = document.createElement("canvas"); c.width = cw * s; c.height = H;
    const nombre = `${limpio(d.tiny + " " + d.ciudad)}-${foco.ve && foco.l ? foco.l.slug : "muestra"}${fmt === "historia" ? "-historia" : ""}.webm`;

    // probar captureStream(0) con requestFrame(); si no existe requestFrame, usar captureStream(CLIP_FPS)
    let stream = c.captureStream(0), track = stream.getVideoTracks()[0];
    if (!track || typeof track.requestFrame !== "function") {
      for (const t of stream.getTracks()) t.stop();
      stream = c.captureStream(CLIP_FPS);
      track = null;
    }
    const mr = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: CLIP_BPS });
    const chunks = [];
    mr.ondataavailable = e => { if (e.data && e.data.size) chunks.push(e.data); };

    const now = performance.now();
    const r = rec = {
      fmt, s, cw, ch, F, yF, sx, sy,
      sc, sg: sc.getContext("2d"), fc, c, g: c.getContext("2d"),
      claveFranja: `${fmtHour(hour)}|${document.body.classList.contains("noche")}`,
      stream, track, mr, chunks, nombre, cancelado: false,
      t0: now, lastFrame: now, tickId: 0,
    };
    pintarFranjaCache(r);
    volcarCuadro(r);

    mr.onstop = () => {
      for (const t of r.stream.getTracks()) t.stop();
      if (r.cancelado || !r.chunks.length) return;
      const blob = new Blob(r.chunks, { type: r.mr.mimeType || mime });
      bajarBlob(blob, r.nombre);
      aviso(`${T("Clip guardado", "Clip saved")}: <code>${r.nombre}</code>`, true, true);
    };
    mr.onerror = () => {
      pararClip(false);
      aviso(T("No se pudo grabar el clip.", "Couldn't record the clip."), true, true);
    };

    if (!muestras.hidden) abrirMuestras(false);
    $("clipbar").hidden = false;
    actualizarClipUI(0);
    mr.start(250);
    // respaldo por si la escena esta quieta (!animOn): mantiene el reloj de la barra y el tope de 8 s
    r.tickId = setInterval(() => {
      if (!rec) return;
      const el = performance.now() - rec.t0;
      actualizarClipUI(el);
      if (el >= CLIP_MAX) pararClip(true);
    }, 200);
    if (!animOn) aviso(T("La animación está pausada: puedes mover o girar el mapa durante el clip.",
      "Animation is paused: you can pan or rotate the map during the clip."), true, true);
    schedule?.();
  } catch (e) {
    console.warn("clip:", e);
    pararClip(false);
    aviso(T("No se pudo grabar el clip.", "Couldn't record the clip."), true, true);
  } finally {
    sacando = false;
    if (!rec) for (const b of [muestrab, muestrago, muestraclip]) b.removeAttribute("aria-busy");
  }
}

// el panel: el boton de la muestra lo abre; ahi se elige el formato y se saca. El formato elegido queda para
// la proxima vez y para la tecla S; sin elegir, va segun la pantalla
export const FMTS = Object.keys(FORMATOS), muestras = $("muestras"), muestrab = $("muestrab"),
  muestrago = $("muestrago"), muestraclip = $("muestraclip");
const fmtBtns = [...muestras.querySelectorAll("[data-fmt]")];
let formato = null;
try { const f = localStorage.getItem("tinyLima.muestra"); if (FMTS.includes(f)) formato = f; } catch {}
const fmtAhora = () => formato || (cv.height > cv.width ? "vertical" : "apaisada");
const compartible = () => matchMedia("(pointer: coarse)").matches  // la misma prueba que al sacarla, con un PNG vacio
  && !!navigator.canShare?.({ files: [new File([""], "muestra.png", { type: "image/png" })] });
export function ubicarMuestras() {  // a la izquierda del boton, con el pie a su altura y sin salirse de la pantalla
  const b = muestrab.getBoundingClientRect(), m = 8;
  muestras.style.left = Math.max(m, b.left - 8 - muestras.offsetWidth) + "px";
  muestras.style.top = Math.max(m, Math.min(innerHeight - muestras.offsetHeight - m, b.bottom - muestras.offsetHeight)) + "px";
}
export function abrirMuestras(abrir) {
  if (abrir && !$("horas").hidden) $("hora").click();  // uno a la vez: en una pantalla baja se taparian
  muestras.hidden = !abrir;
  muestrab.setAttribute("aria-expanded", abrir);
  if (!abrir) return;
  const f = fmtAhora(), co = compartible();
  for (const b of fmtBtns) b.setAttribute("aria-pressed", b.dataset.fmt === f);
  $("muestragol").textContent = co ? T("Compartir", "Share") : T("Descargar", "Download");
  muestrago.querySelector(".baja").style.display = co ? "none" : "";
  muestrago.querySelector(".comparte").style.display = co ? "" : "none";
  ubicarMuestras();
}
// los botones del menu de muestras: lo llama index.html una vez, despues de conectarMuestra()
export function iniciarMuestras() {
  for (const b of fmtBtns) b.onclick = () => {
    formato = b.dataset.fmt;
    for (const o of fmtBtns) o.setAttribute("aria-pressed", o === b);
    try { localStorage.setItem("tinyLima.muestra", formato); } catch {}
  };
  muestrab.onclick = () => { if (!rec) abrirMuestras(muestras.hidden); };
  muestrago.onclick = () => sacarMuestra();  // sin nada antes: el menu de compartir necesita el toque reciente
  muestraclip.onclick = () => grabarClip();
  $("clipstop").onclick = () => { if (rec && performance.now() - rec.t0 >= CLIP_MIN) pararClip(true); };
  $("clipx").onclick = () => pararClip(false);
  $("hora").addEventListener("click", () => { if (!muestras.hidden) abrirMuestras(false); });
  addEventListener("resize", () => { if (!muestras.hidden) ubicarMuestras(); });
  document.addEventListener("visibilitychange", () => { if (document.hidden && rec) pararClip(false); });
}
// sacarla: en un telefono, al menu de compartir; si no se puede (o en una computadora), se descarga el PNG
let sacando = false;
export async function sacarMuestra() {
  if (sacando || rec) return;
  sacando = true;
  for (const b of [muestrab, muestrago, muestraclip]) b.setAttribute("aria-busy", "true");
  const listo = () => { if (muestras.hidden) return; abrirMuestras(false); if (muestras.contains(document.activeElement)) muestrab.focus(); };
  try {
    const t = await muestra(formato || "auto"), file = new File([t.blob], t.nombre, { type: "image/png" });
    if (matchMedia("(pointer: coarse)").matches && navigator.canShare?.({ files: [file] })) {
      try { await navigator.share({ files: [file], title: t.titulo, text: t.url }); listo(); return; }
      catch (e) { if (e.name === "AbortError") return; }  // otro error (p. ej. se vencio el gesto): se descarga
    }
    bajarBlob(t.blob, t.nombre);
    listo();
    aviso(`${T("Muestra guardada", "Snapshot saved")}: <code>${t.nombre}</code>`, true, true);
  } catch (e) {
    console.warn("muestra:", e);
    aviso(T("No se pudo sacar la muestra.", "Couldn't take the snapshot."), true, true);
  } finally { sacando = false; for (const b of [muestrab, muestrago, muestraclip]) b.removeAttribute("aria-busy"); }
}

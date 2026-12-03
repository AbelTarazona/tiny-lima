// Sacar una muestra: la tarjeta de lo que se ve, con la franja de la marca, y el menu para elegir su formato. Ver docs/visor.md.
import { T } from "./idioma.js";
import { $, cv, fx } from "./lienzos.js";
import { LOW_Z, sel, anim, vuelo, shown } from "./estado.js";
import { zDe } from "./aviones.js";
import { hour, phaseName, fmtHour, nightOver } from "./noche.js";
import { deItem } from "./lugares.js";
import { LAT0, LON0 } from "./aviones.js";

// lo que viene de index.html (la camara, el pintado y la direccion): se conecta una vez, al cargar
let view, projector, paint, aviso, dirAhora;
export function conectarMuestra(d) {
  ({ view, projector, paint, aviso, dirAhora } = d);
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
// la tarjeta de lo que se ve ahora: { blob, nombre, url, titulo, ancho, alto, formato }. formato: apaisada,
// vertical, historia o auto (vertical si la pantalla es mas alta que ancha, si no apaisada)
export async function muestra(formato = "auto") {
  for (let t = 0; (anim || vuelo) && t < 80; t++) await new Promise(r => setTimeout(r, 50));  // que termine el giro o el vuelo
  if (!shown) throw new Error("el mapa todavía no se ve");
  await Promise.all(MUESTRA_FUENTES.map(f => document.fonts.load(f)));
  paint();  // fondo, capa viva y luces del mismo instante
  // 1) la vista entera en pixeles del lienzo, con las capas en el orden de la pantalla; el color de la
  // maqueta va solo en el fondo y la capa viva, como en el CSS (el desenfoque no: tapa lo que se quiere mostrar)
  const full = document.createElement("canvas"); full.width = cv.width; full.height = cv.height;
  const fg = full.getContext("2d");
  if (document.body.classList.contains("maqueta")) fg.filter = "saturate(1.35) contrast(1.06)";
  fg.drawImage(cv, 0, 0); fg.drawImage(fx, 0, 0); fg.filter = "none";
  nightOver(fg);
  // 2) los datos: todo sale de la pagina (letrero, ficha, direccion), nada es propio de una ciudad
  const sign = document.querySelector(".sign"), l = sel && deItem.get(sel.item);
  // el punto de lo elegido (un surfista no tiene direccion propia pero si donde esta) y donde cae en pantalla;
  // si quedo fuera de la vista, la tarjeta no lo nombra: solo muestra lo que se ve
  const P = projector(), pt = l ? [l.x, l.y, l.z || 0]
    : sel && typeof sel.item?.x === "number" ? [sel.item.x, sel.item.y, sel.kind === "s" ? LOW_Z : sel.kind === "a" ? zDe(sel.item) : (sel.item.z || 0)]
    : null;
  const en = pt && P && P.p(...pt), ve = en && en[0] >= 0 && en[1] >= 0 && en[0] <= cv.width && en[1] <= cv.height;
  const titulo = ve && !$("card").hidden ? $("cardt").textContent.trim() : "";
  const [lat, lon] = ve ? aLatLon(pt[0], pt[1]) : aLatLon(view.wx, view.wy);
  const raiz = document.querySelector('link[rel="canonical"]')?.href || location.href.split("#")[0];
  const dir = dirAhora(ve), url = raiz + (dir ? "#" + dir : "");
  const css = getComputedStyle(document.documentElement), papel = getComputedStyle($("card"));
  const v = (s, n) => s.getPropertyValue(n).trim();
  const d = {
    tiny: sign.querySelector(".wm i").textContent, ciudad: sign.querySelector(".wm b").textContent.toUpperCase(),
    sub: sign.querySelector(".tag")?.textContent.trim() || "", titulo,
    datos: `${gms(lat, "N", "S")} · ${gms(lon, "E", T("O", "W"))} · ${phaseName(hour)} ${fmtHour(hour)}`,
    enlace: url.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, ""),
    wk: +v(css, "--wm-k") || 1, ancho: anchoDe(+v(css, "--wm-wdth") || 100),
    C: { bg: v(css, "--bg"), ink: v(css, "--ink"), dim: v(css, "--dim"), acc: v(css, "--accent"),
      papel: v(papel, "--papel"), tinta: v(papel, "--tinta") },  // de noche la ficha trae su papel mas apagado
  };
  // 3) el recorte: la proporcion del formato, lo mas grande que entre en pantalla y centrado en lo elegido.
  // s: cuantas veces se agranda cada pixel, el entero mas chico con el que la tarjeta llega al ancho del
  // formato (1200 px la apaisada, 1080 las otras); asi una red social no la agranda despues con suavizado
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
      // pantalla baja para la proporcion: manda el alto (la franja depende del ancho, por eso se mide de nuevo)
      for (let i = 0; i < 8 && Math.round((cw * s / r - F.h) / s) > VH; i++) {
        cw = Math.min(tope, Math.floor((VH * s + F.h) * r / s)); F = franja(cw * s, d);
      }
      ch = Math.max(1, Math.min(VH, Math.round((cw * s / r - F.h) / s)));
      if (cw * s >= meta || s >= 8) break;  // si al achicarse no llega, cada pixel se agranda una vez mas
    }
    H = ch * s + F.h; yF = ch * s;
  }
  // lo elegido cae al centro de lo que se ve libre: en la historia, entre el borde de arriba y la franja
  const [cx, cy] = ve ? en : [VW / 2, VH / 2], yc = fmt === "historia" ? yF / 2 / s : ch / 2;
  const sx = Math.round(Math.min(VW - cw, Math.max(0, cx - cw / 2))), sy = Math.round(Math.min(VH - ch, Math.max(0, cy - yc)));
  const c = document.createElement("canvas"); c.width = cw * s; c.height = H;
  const g = c.getContext("2d");
  g.imageSmoothingEnabled = false;
  g.drawImage(full, sx, sy, cw, ch, 0, 0, cw * s, ch * s);
  F.pinta(g, yF);
  const blob = await new Promise((ok, mal) => c.toBlob(b => b ? ok(b) : mal(new Error("toBlob no devolvió nada")), "image/png"));
  const limpio = t => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  const nombre = `${limpio(d.tiny + " " + d.ciudad)}-${ve && l ? l.slug : "muestra"}${fmt === "historia" ? "-historia" : ""}.png`;
  return { blob, nombre, url, titulo: titulo || `${d.tiny} ${d.ciudad}`, ancho: c.width, alto: c.height, formato: fmt };
}
// el panel: el boton de la muestra lo abre; ahi se elige el formato y se saca. El formato elegido queda para
// la proxima vez y para la tecla S; sin elegir, va segun la pantalla
export const FMTS = Object.keys(FORMATOS), muestras = $("muestras"), muestrab = $("muestrab"), muestrago = $("muestrago");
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
  muestrab.onclick = () => abrirMuestras(muestras.hidden);
  muestrago.onclick = () => sacarMuestra();  // sin nada antes: el menu de compartir necesita el toque reciente
  $("hora").addEventListener("click", () => { if (!muestras.hidden) abrirMuestras(false); });
  addEventListener("resize", () => { if (!muestras.hidden) ubicarMuestras(); });
}
// sacarla: en un telefono, al menu de compartir; si no se puede (o en una computadora), se descarga el PNG
let sacando = false;
export async function sacarMuestra() {
  if (sacando) return;
  sacando = true;
  for (const b of [muestrab, muestrago]) b.setAttribute("aria-busy", "true");
  const listo = () => { if (muestras.hidden) return; abrirMuestras(false); if (muestras.contains(document.activeElement)) muestrab.focus(); };
  try {
    const t = await muestra(formato || "auto"), file = new File([t.blob], t.nombre, { type: "image/png" });
    if (matchMedia("(pointer: coarse)").matches && navigator.canShare?.({ files: [file] })) {
      try { await navigator.share({ files: [file], title: t.titulo, text: t.url }); listo(); return; }
      catch (e) { if (e.name === "AbortError") return; }  // otro error (p. ej. se vencio el gesto): se descarga
    }
    const a = document.createElement("a");
    a.href = URL.createObjectURL(t.blob); a.download = t.nombre;
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    listo();
    aviso(`${T("Muestra guardada", "Snapshot saved")}: <code>${t.nombre}</code>`, true, true);
  } catch (e) {
    console.warn("muestra:", e);
    aviso(T("No se pudo sacar la muestra.", "Couldn't take the snapshot."), true, true);
  } finally { sacando = false; for (const b of [muestrab, muestrago]) b.removeAttribute("aria-busy"); }
}

// La maqueta de fondo (maqueta.py): toda Lima Metropolitana en grueso, debajo de las zonas, para que entre zona
// y zona no quede negro. No es el «efecto maqueta» del boton M (body.maqueta, setMaqueta): eso es el desenfoque.
//
// Va debajo de todo y se ve solo donde no hay zona: cada zona se recorta con su contorno (contornos.py), que
// deja fuera el negro de las esquinas de sus cuadros. No tiene ficha ni capa viva. No pesa en el arranque: el
// indice (unos KB) y los contornos (~200 KB) se piden recien cuando ya se ve el mapa, y de la maqueta solo los
// cuadros en pantalla (de 512 px, ~25 KB; con el zoom mas alejado caben unos 6). Mientras no estan los dos, el
// visor dibuja como antes: zonas sin recortar y la malla encima. Con ?sinfondo no se pide nada.
//
// Cada vista de la maqueta es como una vista fija pero a 1/den de la densidad (1 px de la maqueta = U * den px
// de una vista): se dibuja ampliada con la misma cuenta que un cuadro deformado (warpedOne), mas el corrimiento
// de la malla, porque su suelo esta a la altura del fondo de las zonas (BASE_Z). Al girar se funden las dos
// vistas vecinas segun el rumbo (no hay cuadros de giro): a mitad de camino las dos se ven algo estiradas.
import { mul, invL, app, fwd, det } from "./proyeccion.js";
import { dpr, ISO_S, ISO_SZ } from "./estado.js";
import { cv } from "./lienzos.js";

let D = null;          // lo que pasa index.html (conectarFondo)
let idx = null;        // maqueta.json: {build, den, z, zmax, views: [{heading, dir, width, height, tile_w, tile_h, affine, spans}]}
let root = "";         // carpeta de la maqueta (tiles/maqueta/ o m/<build>/ del bucket)
let conts = false;     // ya se pusieron los contornos en los cuadros
let cargando = false;  // pedidos el indice y los contornos, sin respuesta todavia
const vistas = new Map();  // rumbo -> vista de la maqueta, con .imgs: Map "fila_col" -> {img, ready}

export function conectarFondo(deps) { D = deps; }

// solo con el indice y los contornos: sin contornos las esquinas negras de las zonas taparian la maqueta
export const fondoListo = () => !!idx && conts;

export async function iniciarFondo() {
  const { m, BASE, BUCKET, getJSON } = D;
  if (!m.maqueta || new URLSearchParams(location.search).has("sinfondo") || idx || iniciarFondo.ya) return;
  iniciarFondo.ya = true;
  cargando = true;
  const base = m.maqueta.root ? BUCKET + m.maqueta.root : BASE + m.maqueta.file.replace(/[^/]+$/, "");
  const cUrl = m.contornos && (m.contornos.blob ? BUCKET + m.contornos.blob : `${BASE}${m.contornos.file}?b=${m.contornos.build}`);
  try {
    const [ix, cs] = await Promise.all([getJSON(`${base}maqueta.json?b=${m.maqueta.build}`, {}, 20000),
                                        cUrl ? getJSON(cUrl, {}, 20000) : null]);
    if (!cs) return;  // sin contornos no se puede: queda como antes
    for (const v of ix.views) { v.imgs = new Map(); vistas.set(v.heading, v); }
    root = base;
    ponerContornos(cs);
    idx = ix;
    D.redraw();
  } catch (e) { console.error("maqueta de fondo", e); }
  finally { cargando = false; }
}
// para listo() de las pruebas: la maqueta no cambia ya la imagen (no hay, fallo, o estan todos sus cuadros en pantalla)
export function fondoCompleto(h) {
  if (cargando || (D?.m.maqueta && !iniciarFondo.ya && !new URLSearchParams(location.search).has("sinfondo"))) return false;
  if (!fondoListo()) return true;
  const n = idx.views.length, paso = 360 / n, hh = ((h % 360) + 360) % 360, i = Math.round(hh / paso) % n;
  if (Math.abs(hh - i * paso) > 1e-6 && Math.abs(hh - 360) > 1e-6) return true;  // girando: no se espera
  const fv = vistas.get(idx.views[i].heading);
  return miniFaltan() === 0 && enPantalla(fv, h).every(([r, c]) => { const e = pedir(fv, r, c); return e.ready || e.fallo; });
}

// el contorno de cada cuadro como Path2D en sus px (los mismos de su affine)
function camino(polys, k = 1) {
  if (!polys || !polys.length) return null;
  const p = new Path2D();
  for (const q of polys) {
    p.moveTo(q[0] * k, q[1] * k);
    for (let i = 2; i < q.length; i += 2) p.lineTo(q[i] * k, q[i + 1] * k);
    p.closePath();
  }
  return p;
}
function ponerContornos(cs) {
  const { m, views, motion, zonas } = D;
  const una = (c, build, vs, ms) => {
    if (!c || c.build !== build) return;  // otro build: esa zona se dibuja sin recortar
    for (const v of vs) v.cont = camino(c.views[v.heading]);
    for (const f of ms) {
      f.cont = camino(c.motion[f.heading]);
      if (f.hi && f.hi.width) f.hi.cont = camino(c.motion[f.heading], f.hi.width / f.width);
    }
  };
  una(cs.miraflores, m.build, views, motion ? [...motion.values()] : []);
  for (const z of zonas) una(cs[z.slug], z.build, [...z.zv.values()], z.zm ? [...z.zm.values()] : []);
  conts = true;
}

// Recorta g con el contorno del cuadro v dibujado con la transformacion T (px del cuadro -> px del lienzo).
// Solo si la maqueta esta: si no, se dibuja todo como antes. Devuelve si recorto (entonces hay que restore()).
export function recorte(g, v, T) {
  if (!idx || !conts || !v.cont) return false;
  g.save();
  g.setTransform(T[0], T[1], T[2], T[3], T[4], T[5]);
  g.clip(v.cont);
  return true;
}

// la transformacion de una vista de la maqueta al rumbo h, como warpedOne, con el suelo corrido a BASE_Z
function transf(fv, h) {
  const z = D.view.z * dpr, L = D.lin(h);
  const M = mul(L, invL(fv.affine)).map(x => x * z);
  const [px, py] = fwd(fv, D.view.wx, D.view.wy), [qx, qy] = app(M, px, py);
  const dz = -idx.z * Math.sqrt(det(L)) * z * ISO_SZ / ISO_S;
  return [M[0], M[1], M[2], M[3], cv.width / 2 - qx, cv.height / 2 - qy + dz];
}
// los cuadros de la vista fv que caen en pantalla con rumbo h (lo alto, cerros y bloques, sube desde abajo)
const enPantalla = (fv, h, pad = 0.1) => cuadros(fv, transf(fv, h), cv.width, cv.height, pad);
// los cuadros de fv que caen en un lienzo de w x hh px dibujada con la transformacion T
function cuadros(fv, T, w, hh, pad) {
  const Mi = invL(T);
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [sx, sy] of [[0, 0], [w, 0], [0, hh], [w, hh]]) {
    const [px, py] = app(Mi, sx - T[4], sy - T[5]);
    x0 = Math.min(x0, px); x1 = Math.max(x1, px); y0 = Math.min(y0, py); y1 = Math.max(y1, py);
  }
  const mx = (x1 - x0) * pad, my = (y1 - y0) * pad, alto = (idx.zmax || 0) * ISO_SZ / idx.den;
  const c0 = Math.max(0, Math.floor((x0 - mx) / fv.tile_w)), c1 = Math.floor((x1 + mx) / fv.tile_w);
  const r0 = Math.max(0, Math.floor((y0 - my) / fv.tile_h)), r1 = Math.min(fv.spans.length - 1, Math.floor((y1 + my + alto) / fv.tile_h));
  const out = [];
  for (let r = r0; r <= r1; r++) {
    const sp = fv.spans[r];
    if (sp) for (let c = Math.max(c0, sp[0]); c <= Math.min(c1, sp[1]); c++) out.push([r, c]);
  }
  return out;
}
function pedir(fv, r, c) {
  const k = `${r}_${c}`;
  if (fv.imgs.has(k)) return fv.imgs.get(k);
  const e = { img: D.newImg(), ready: false };
  fv.imgs.set(k, e);
  e.img.src = `${root}${fv.dir}/${k}.webp?b=${idx.build}`;
  // sin avisos ni reintentos como los cuadros de las zonas: si no llega, en un rato se vuelve a pedir
  e.img.decode().then(() => { e.ready = true; D.redraw(); },
    () => { if (e.img.gone) return; if (e.img.complete && e.img.naturalWidth) { e.ready = true; D.redraw(); }
            else { e.fallo = true; setTimeout(() => { if (fv.imgs.get(k) === e) fv.imgs.delete(k); }, 8000); } });
  return e;
}
function dibujar(g, fv, h, alfa) {
  const T = transf(fv, h);
  g.setTransform(T[0], T[1], T[2], T[3], T[4], T[5]);
  g.globalAlpha = alfa;
  // un pelo mas grande cada cuadro, para que no se vea la raya entre vecinos al ampliarlo con decimales
  const e = 0.6 / Math.sqrt(det(T));
  for (const [r, c] of enPantalla(fv, h)) {
    const t = pedir(fv, r, c);
    if (t.ready && t.img.naturalWidth)
      g.drawImage(t.img, c * fv.tile_w - e, r * fv.tile_h - e, t.img.naturalWidth + 2 * e, t.img.naturalHeight + 2 * e);
  }
  g.globalAlpha = 1;
}

// Debajo de todo, con el rumbo h. Quieta es una vista; girando, la anterior y encima la siguiente, mas opaca
// mientras mas cerca: asi no salta al pasar de una a otra.
export function drawFondo(g, h) {
  if (!fondoListo()) return;
  const n = idx.views.length, paso = 360 / n, hh = ((h % 360) + 360) % 360;
  const i = Math.floor(hh / paso + 1e-9) % n, t = hh / paso - Math.floor(hh / paso + 1e-9);
  const a = vistas.get(idx.views[i].heading), b = vistas.get(idx.views[(i + 1) % n].heading);
  g.imageSmoothingEnabled = false;  // pixel art, como las vistas de cerca
  if (t < 0.999) dibujar(g, a, h, 1);
  if (t > 0.001) dibujar(g, b, h, t < 0.999 ? t : 1);
  g.setTransform(1, 0, 0, 1, 0, 0);
}

// en reposo (tidy): se sueltan los cuadros lejos de la pantalla y se adelantan los de las dos vistas vecinas
export function ordenarFondo(h, keepPad, adelantar) {
  if (!fondoListo()) return;
  const n = idx.views.length, paso = 360 / n, i = ((Math.round(h / paso) % n) + n) % n;
  const cerca = new Set([i, (i + 1) % n, (i + n - 1) % n].map(j => idx.views[j].heading));
  for (const fv of vistas.values()) {
    if (!cerca.has(fv.heading)) { soltar(fv, new Set()); continue; }
    const keep = new Set(enPantalla(fv, fv.heading, keepPad).map(([r, c]) => `${r}_${c}`));
    soltar(fv, keep);
    if (adelantar) for (const [r, c] of enPantalla(fv, fv.heading)) pedir(fv, r, c);
  }
}
function soltar(fv, keep) {
  for (const [k, e] of fv.imgs)
    if (!keep.has(k) && !mini.some(q => q[0] === fv && q[1] === k)) { e.img.gone = true; e.img.src = ""; fv.imgs.delete(k); }
}

// La maqueta en el minimapa (minimapa.js), debajo de la zona: asi sus esquinas, que el recuadro girado deja
// fuera, muestran lo que hay alrededor como en el mapa grande y no negro. g esta en px de dispositivo (s = dpr),
// M lleva metros a px css del minimapa y el punto c del mundo cae en el px o. Va la vista mas cercana al rumbo,
// deformada al rumbo exacto. Los cuadros que quedan enteros bajo el recuadro b de la zona no se piden: los tapa.
// Devuelve cuantos cuadros faltan por llegar (-1: no hay maqueta). Los suyos no los suelta ordenarFondo.
let mini = [];  // [vista, "fila_col", entrada] de lo que usa el minimapa
export function fondoEnMini(g, M, c, o, h, s, b) {
  mini = [];
  if (!fondoListo()) return -1;
  const n = idx.views.length, paso = 360 / n, hh = ((h % 360) + 360) % 360;
  const fv = vistas.get(idx.views[Math.round(hh / paso) % n].heading);
  const A = mul(M, invL(fv.affine)).map(x => x * s);
  const [px, py] = fwd(fv, c[0], c[1]), [qx, qy] = app(A, px, py);
  const dz = -idx.z * Math.sqrt(det(M)) * s * ISO_SZ / ISO_S;
  const T = [A[0], A[1], A[2], A[3], o[0] * s - qx, o[1] * s - qy + dz], Ai = invL(A);
  // el recuadro de la zona en px de la maqueta (donde lo pinta el minimapa, sin el corrimiento dz). Sin recuadro
  // (un distrito que todavia no se dibujo) no se salta ningun cuadro: el minimapa es todo maqueta
  const q = (b ? [[b[0], b[1]], [b[2], b[1]], [b[2], b[3]], [b[0], b[3]]] : []).map(([x, y]) => {
    const [mx, my] = app(M, x - c[0], y - c[1]);
    return app(Ai, (o[0] + mx) * s - T[4], (o[1] + my) * s - T[5]);
  });
  const lado = (i, x, y) => { const [ax, ay] = q[i], [bx, by] = q[(i + 1) % 4]; return (bx - ax) * (y - ay) - (by - ay) * (x - ax); };
  const bajo = (x, y) => { if (!b) return false; const l = [0, 1, 2, 3].map(i => lado(i, x, y)); return l.every(v => v >= 0) || l.every(v => v <= 0); };
  g.setTransform(T[0], T[1], T[2], T[3], T[4], T[5]);
  g.imageSmoothingEnabled = true;  // se achica: suavizada se ve mejor que pixelada
  const e = 0.6 / Math.sqrt(det(T));
  for (const [r, cc] of cuadros(fv, T, g.canvas.width, g.canvas.height, 0)) {
    const x0 = cc * fv.tile_w, y0 = r * fv.tile_h, x1 = x0 + fv.tile_w, y1 = y0 + fv.tile_h;
    if (bajo(x0, y0) && bajo(x1, y0) && bajo(x0, y1) && bajo(x1, y1)) continue;
    const t = pedir(fv, r, cc);
    mini.push([fv, `${r}_${cc}`, t]);
    if (t.ready && t.img.naturalWidth)
      g.drawImage(t.img, cc * fv.tile_w - e, r * fv.tile_h - e, t.img.naturalWidth + 2 * e, t.img.naturalHeight + 2 * e);
  }
  g.setTransform(1, 0, 0, 1, 0, 0);
  return miniFaltan();
}
// cuantos cuadros del minimapa siguen sin llegar (uno que fallo cuenta como llegado: no se espera)
export const miniFaltan = () => mini.filter(([, , t]) => !(t.ready || t.fallo)).length;
// para medir (pruebas y consola): cuantos cuadros de la maqueta hay pedidos y listos
export const fondoEstado = () => ({ listo: fondoListo(), build: idx?.build ?? null,
  pedidos: [...vistas.values()].reduce((s, v) => s + v.imgs.size, 0),
  listos: [...vistas.values()].reduce((s, v) => s + [...v.imgs.values()].filter(e => e.ready).length, 0) });

// Pruebas del visor: abren index.html en un iframe y lo manejan con los ganchos de window.tinyLima.
// Ver docs/visor.md, seccion «Pruebas automáticas». Cada prueba pasa, falla o no se pudo correr (NoCorre).
// ?solo=giro,clima corre solo esas (por su clave). El resultado queda en window.resultado y en el titulo.

const $ = id => document.getElementById(id);
const frame = $("visor"), lista = $("lista"), estado = $("estado");
const espera = ms => new Promise(r => setTimeout(r, ms));
// espera hasta que cond() devuelva algo verdadero (o se acabe el tiempo: null). Con setTimeout, no con
// requestAnimationFrame, para que la espera misma no dependa de que la pagina se vea
async function hasta(cond, ms, paso = 100) {
  const t0 = performance.now();
  for (;;) {
    try { const v = cond(); if (v) return v; } catch (e) { /* aun no esta */ }
    if (performance.now() - t0 > ms) return null;
    await espera(paso);
  }
}
class NoCorre extends Error {}
const falla = msg => { throw new Error(msg); };
const noCorre = msg => { throw new NoCorre(msg); };

let W, TL;  // la ventana del visor y su window.tinyLima
// pintar como lo haria el bucle: dos paint() seguidos no siempre redibujan, asi que se deja pasar un rato
async function pintar(veces = 2) { for (let i = 0; i < veces; i++) { TL.paint(); await espera(110); } }
// lo que hay en un lienzo del visor, pixel a pixel
function pixeles(id) {
  const c = W.document.getElementById(id);
  return c.getContext("2d").getImageData(0, 0, c.width, c.height).data;
}
// cuantos pixeles cambian, por cuanto como mucho y donde (los primeros, en px del lienzo)
function diferentes(a, b, ancho) {
  if (a.length !== b.length) return { n: Infinity, max: 255, donde: [] };
  let n = 0, max = 0;
  const donde = [];
  let primero = null;
  for (let i = 0; i < a.length; i += 4) {
    const d = Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2]), Math.abs(a[i + 3] - b[i + 3]));
    if (d) {
      n++; if (d > max) max = d;
      if (!primero) primero = [(i / 4) % ancho, Math.floor(i / 4 / ancho)];
      if (donde.length < 4) { const k = i / 4; donde.push(`(${k % ancho},${Math.floor(k / ancho)}) ${[...a.slice(i, i + 4)]}→${[...b.slice(i, i + 4)]}`); }
    }
  }
  return { n, max, donde, primero };
}
// como hasta(), pero pintando entre una mirada y otra: con el panel o la pestana oculta no hay
// requestAnimationFrame y la vista (los cuadros que llegan, el giro) solo avanza si alguien llama paint()
const hastaPintando = (cond, ms) => hasta(() => cond() || (W.tinyLima?.paint(), false), ms, 150);
// esperar a que la vista quieta este completa (todos sus cuadros en pantalla, sin giro ni vuelo)
async function quieta(ms = 25000) {
  if (!await hastaPintando(() => TL.listo(), ms)) noCorre("la vista no quedó completa en " + ms / 1000 + " s");
}
// dejar fijo todo lo que cambia solo: sin animacion, de dia a las 12, con sol, sin nada elegido y en un
// dia sin fiestas (en diciembre el arbol y Papa Noel cambiarian la imagen del giro)
async function fijar() {
  TL.setAnim(false);
  TL.setFecha("03-15");
  TL.setNight("dia");
  TL.setClima("soleado");
  TL.select(null);
  await pintar(3);
}
// que hay de la capa viva cerca de un pixel del lienzo (para decir que cambio cuando el giro no cierra)
function cercaDe(px, py, r = 12) {
  const P = TL.proj(), out = [];
  for (const k of ["cars", "walkers", "cats", "surfers", "parapentes", "fountains", "jugadores"])
    for (const o of TL[k] || []) {
      if (o.x === undefined) continue;
      const [x, y] = P.p(o.x, o.y, o.z || 0);
      if (Math.hypot(x - px, y - py) < r) out.push(`${k}${o.metro ? " (metro)" : ""}${o.name ? " " + o.name : ""} a ${Math.round(Math.hypot(x - px, y - py))} px`);
    }
  return out.length ? out.join(", ") : "ningún móvil a menos de " + r + " px";
}

const pruebas = [];
const prueba = (clave, nombre, fn) => pruebas.push({ clave, nombre, fn });

prueba("carga", "Carga sin errores en la consola", async () => {
  if (TL.errores.length) falla(TL.errores.slice(0, 5).join("\n"));
  return `${TL.cars.length} autos y buses, ${TL.walkers.length} personas, ${TL.scene.roads.length} calles`;
});

prueba("giro", "Un giro de 360° termina con la imagen idéntica píxel a píxel", async () => {
  await fijar();
  await quieta();
  await pintar(3);
  const h0 = TL.heading, map0 = pixeles("map"), fx0 = pixeles("fx");
  const det = [];
  for (const dir of [1, -1]) {
    let forzados = 0;
    for (let i = 0; i < 8; i++) {
      TL.rotate(dir);
      // el giro de verdad, con sus cuadros; si no termina en 20 s se fuerza (y se cuenta)
      if (!await hastaPintando(() => !TL.anim, 20000)) { forzados++; TL.finish(); }
      await quieta();
    }
    await pintar(3);
    if (Math.abs(((TL.heading - h0) % 360 + 360) % 360) > 1e-6 && Math.abs(((TL.heading - h0) % 360 + 360) % 360 - 360) > 1e-6)
      falla(`el rumbo quedó en ${TL.heading}° (empezó en ${h0}°)`);
    const ancho = W.document.getElementById("map").width;
    const dm = diferentes(map0, pixeles("map"), ancho), df = diferentes(fx0, pixeles("fx"), ancho);
    const lado = dir > 0 ? "a la derecha" : "a la izquierda";
    if (dm.n || df.n) falla(`8 giros ${lado}: #map difiere en ${dm.n} píxeles (hasta ${dm.max} niveles), #fx en ${df.n} (hasta ${df.max}); rumbo ${h0}° → ${TL.heading}°; ${[...dm.donde.map(d => "map " + d), ...df.donde.map(d => "fx " + d)].join("; ")}; cerca: ${cercaDe(...(df.primero || dm.primero))}`);
    det.push(`8 giros ${lado}: idéntica (${map0.length / 4} píxeles por lienzo${forzados ? `, ${forzados} giros forzados con finish()` : ""})`);
  }
  return det.join("; ");
});

// todos los de las zonas que se simulan (viva), no solo los que se ven: en la vista de entrada caen pocos autos
prueba("moviles", "Los autos, la gente y los gatos avanzan con step()", async () => {
  await fijar();
  const pos = arr => arr.filter(o => o.x !== undefined && TL.viva(o)).map(o => [o, o.x, o.y]);
  const autos = pos(TL.cars.filter(c => !c.metro)), gente = pos(TL.walkers), gatos = pos(TL.cats);
  if (autos.length < 20) noCorre(`solo hay ${autos.length} autos`);
  TL.step(20);
  const movidos = l => l.filter(([o, x, y]) => Math.hypot(o.x - x, o.y - y) > 0.5).length;
  const ma = movidos(autos), mg = movidos(gente), mc = movidos(gatos);
  const txt = `se movieron ${ma} de ${autos.length} autos, ${mg} de ${gente.length} personas y ${mc} de ${gatos.length} gatos en 20 s`;
  if (ma < autos.length * 0.6) falla(txt);
  if (gente.length && mg < gente.length * 0.6) falla(txt);
  if (gatos.length && !mc) falla(txt);
  return txt;
});

// de la trompa a la linea del tramo e (que puede caer en el tramo de antes, donde va el auto); null si ya no va a e
const aLinea = (c, e) => c.e === e ? e.len - e.alto.d0 - c.len / 2 - c.s
  : c.next === e ? c.e.len - c.s + e.len - e.alto.d0 - c.len / 2 : null;
// un paso de paso s; cuenta los de la lista que cruzan una linea con la luz en rojo
function cruzaEnRojo(lista, paso) {
  const antes = lista.map(c => {
    const e = [c.e, c.next].find(e => e && e.alto && e.alto.sm && c.libre !== e && aLinea(c, e) >= 0);
    return e ? [c, e, TL.luz(e.alto.sm, e.alto.g)] : null;
  });
  TL.step(paso, paso);
  let n = 0;
  for (const x of antes) if (x) {
    const [c, e, l] = x, d = aLinea(c, e);
    if (l === "r" && d !== null && d < -1e-6) n++;
  }
  return n;
}

// 3 minutos de transito, mirando cada segundo: los dos grupos de cada semaforo nunca tienen paso a la vez y los dos
// llegan a verde; hay autos parados en rojo; ninguno cruza la linea en rojo (ni con pasos de 0.1 s, como el bucle
// con la pestana lenta) y casi ninguno se queda trabado hasta reaparecer en otra calle
prueba("semaforos", "Los autos paran en los semáforos y el tránsito no se traba", async () => {
  await fijar();
  const S = TL.semaforos, T = TL.trafico;
  if (!S.length) falla("no hay semáforos");
  const autos = TL.cars.filter(c => !c.metro && TL.viva(c));
  if (autos.length < 20) noCorre(`solo hay ${autos.length} autos`);
  const t0 = { ...T };
  const verde = S.map(() => [false, false]);
  let choque = 0, enRojoMax = 0;
  // el que esta parado antes de la linea de un semaforo en rojo (en su tramo o en el siguiente)
  const esperaRojo = c => [c.e, c.next].some(e => e && e.alto && e.alto.sm && TL.luz(e.alto.sm, e.alto.g) === "r");
  const P = TL.postes, colores = P.map(() => new Set());  // los postes que se dibujan: cada uno pasa por verde y rojo
  if (!P.length) falla("no hay postes de semáforo");
  let cruzan = 0;
  for (let k = 0; k < 180; k++) {
    P.forEach((p, i) => colores[i].add(TL.luz(p.sm, p.g)));
    for (let i = 0; i < 30; i++) cruzan += cruzaEnRojo(autos, 1 / 30);
    S.forEach((s, i) => {
      const a = TL.luz(s, 0), b = TL.luz(s, 1);
      if (a !== "r" && b !== "r") choque++;
      if (a === "v") verde[i][0] = true;
      if (b === "v") verde[i][1] = true;
    });
    enRojoMax = Math.max(enRojoMax, autos.filter(c => c.v < 0.2 && esperaRojo(c)).length);
  }
  for (let k = 0; k < 600; k++) cruzan += cruzaEnRojo(autos, 0.1);
  const sinVerde = verde.filter(v => !v[0] || !v[1]).length, trab = T.trabados - t0.trabados, rojo = T.enRojo - t0.enRojo;
  const fijos = colores.filter(c => !c.has("v") || !c.has("r")).length, sinPoste = S.filter(s => !P.some(p => p.sm === s)).length;
  const txt = `${S.length} semáforos con ${P.length} postes (${sinPoste} sin poste); hasta ${enRojoMax} de ${autos.length} autos esperando en rojo a la vez; en 4 min, ${trab} trabados ` +
    `y ${rojo} que ya no alcanzaban a frenar; ${cruzan} cruzaron la línea en rojo`;
  if (choque) falla(`${choque} veces con paso para los dos grupos a la vez; ` + txt);
  if (sinVerde) falla(`${sinVerde} semáforos con un grupo que nunca tuvo verde en 3 min; ` + txt);
  if (fijos) falla(`${fijos} postes que no pasaron por verde y rojo en 3 min; ` + txt);
  if (!enRojoMax) falla("ningún auto paró en rojo; " + txt);
  if (cruzan) falla(txt);
  if (trab > autos.length * 0.02) falla(txt);
  return txt;
});

// los buses (no los articulados del Metropolitano) no entran a calles chicas
prueba("buses", "Los buses no doblan a calles residenciales", async () => {
  await fijar();
  const buses = TL.cars.filter(c => c.bus && !c.metro);
  if (!buses.length) noCorre("no hay buses");
  const chica = new Set(["residential", "unclassified", "living_street"]), vistos = new Set(), malos = [];
  for (let k = 0; k < 240; k++) {
    TL.step(1);
    for (const b of buses) {
      vistos.add(b.e.L.hw);
      if (chica.has(b.e.L.hw)) malos.push(`${b.e.L.n || "sin nombre"} (${b.e.L.hw})`);
    }
  }
  const txt = `${buses.length} buses en 4 min, por ${[...vistos].join(", ")}`;
  if (malos.length) falla(`entraron a ${[...new Set(malos)].slice(0, 5).join(", ")}; ` + txt);
  return txt;
});

// combis, coasters y micros (las rutas simuladas de visor/rutas.js): 4 minutos con pasos de 0.1 s. Avanzan, no salen
// de los tramos de su ruta, no entran a calles chicas, no cruzan la linea en rojo, no se traban hasta reaparecer
// y paran en las esquinas
prueba("combis", "Las combis y micros siguen su ruta, paran en las esquinas y respetan el rojo", async () => {
  await fijar();
  const R = TL.rutas || [];
  if (!R.length) falla("no se armó ninguna ruta");
  const todas = TL.cars.filter(c => c.rt), vs = todas.filter(c => TL.viva(c));
  if (!vs.length) noCorre(`ninguna de las ${todas.length} combis y micros está en una zona que se simula`);
  const chica = new Set(["residential", "unclassified", "living_street"]), malos = new Set(), fuera = new Set();
  const cuenta = k => vs.reduce((s, c) => s + c[k], 0);
  const t0 = { trabas: cuenta("trabas"), paradas: cuenta("paradas"), salidas: cuenta("salidas") };
  const pos = vs.map(c => [c, c.x, c.y]);
  const mira = () => {
    for (const c of vs) {
      if (chica.has(c.e.L.hw)) malos.add(`${c.e.L.n || "sin nombre"} (${c.e.L.hw})`);
      if (!c.rt.set.has(c.e)) fuera.add(c.rt.codigo);
    }
  };
  let cruzan = 0;
  for (let i = 0; i < 200; i++) { cruzan += cruzaEnRojo(vs, 0.1); mira(); }
  const movidos = pos.filter(([o, x, y]) => Math.hypot(o.x - x, o.y - y) > 0.5).length;
  for (let i = 0; i < 2200; i++) { cruzan += cruzaEnRojo(vs, 0.1); if (i % 10 === 0) mira(); }
  const trab = cuenta("trabas") - t0.trabas, par = cuenta("paradas") - t0.paradas, vuel = cuenta("salidas") - t0.salidas;
  const tipos = {};
  for (const c of vs) tipos[c.rt.tipo] = (tipos[c.rt.tipo] || 0) + 1;
  const txt = `${R.length} rutas, ${vs.length} vehículos (${Object.entries(tipos).map(([k, n]) => `${n} ${k}`).join(", ")}); ` +
    `en 20 s se movieron ${movidos}; en 4 min ${par} paradas en esquinas, ${vuel} recorridos terminados, ${trab} trabados, ${cruzan} cruzaron en rojo`;
  if (movidos < vs.length * 0.6) falla(txt);
  if (malos.size) falla(`entraron a ${[...malos].slice(0, 5).join(", ")}; ` + txt);
  if (fuera.size) falla(`salieron de su ruta (${[...fuera].join(", ")}); ` + txt);
  if (cruzan) falla(txt);
  if (trab) falla(txt);
  if (!par) falla("ninguna paró en una esquina; " + txt);
  return txt;
});

prueba("parapentes", "De noche no hay parapentes", async () => {
  await fijar();
  const dia = TL.volando;
  if (!TL.parapentes.length) noCorre("la escena no trae parapentes");
  if (!dia) falla("a las 12 del día no vuela ninguno");
  TL.setNight("noche");
  await pintar();
  const noche = TL.volando;
  TL.setNight("dia");
  if (noche) falla(`a las 22 vuelan ${noche}`);
  return `a las 12 vuelan ${dia} de ${TL.parapentes.length}; a las 22, ninguno`;
});

prueba("clima", "setClima('soleado' | 'garua') cambia el cielo", async () => {
  await fijar();
  const velo = W.document.getElementById("cielo");
  const sol = { gris: TL.clima.visto.gris, velo: velo.style.display === "none" || !velo.style.backgroundImage };
  TL.setClima("garua");
  await pintar();
  const gar = { gris: TL.clima.visto.gris, velo: velo.style.display !== "none" && !!velo.style.backgroundImage };
  TL.setClima("soleado");
  await pintar();
  const txt = `gris con sol ${sol.gris.toFixed(2)}, con garúa ${gar.gris.toFixed(2)}`;
  if (!(sol.gris < 0.05 && sol.velo)) falla("con sol el cielo no queda despejado: " + txt);
  if (!(gar.gris > 0.8 && gar.velo)) falla("con garúa no se cierra el cielo: " + txt);
  if (TL.clima.visto.gris > 0.05) falla("al volver al sol queda gris " + TL.clima.visto.gris.toFixed(2));
  return txt + "; el velo #cielo se prende y se apaga";
});

// las fechas del calendario (visor/fechas.js): un dia normal no trae nada; diciembre, el arbol del Kennedy,
// las luces y Papa Noel; el 31 a medianoche, fuegos sobre la Costa Verde
prueba("fechas", "Navidad y Año Nuevo aparecen solo en sus fechas", async () => {
  await fijar();
  const F = () => TL.fiestas, det = [];
  let f = F();
  if (f.activas.length || f.navidad.luces || f.navidad.santa || f.fuegos.cohetes) falla("el 15 de marzo hay fiestas: " + JSON.stringify(f));
  if (!f.navidad.arbolEn) noCorre("la escena no trae el Parque Kennedy");
  det.push("15 de marzo: nada");
  try {
    TL.setFecha("12-20");
    await pintar();
    f = F();
    if (!f.activas.includes("navidad")) falla("el 20 de diciembre no es Navidad: " + f.activas);
    if (!f.navidad.santa) falla("el 20 de diciembre a las 12 Papá Noel no está en pantalla: " + JSON.stringify(f.navidad.papaNoel));
    // el minimapa lo marca: un punto mientras cruza la zona que se mira (si el minimapa no esta plegado)
    const mini = W.document.getElementById("minic"), miniVe = !W.document.getElementById("mini").classList.contains("plegado");
    if (miniVe && mini.dataset.papaNoel !== "punto") falla(`el minimapa no marca a Papá Noel con un punto (${mini.dataset.papaNoel || "nada"})`);
    // recorre todo el mapa: con dos zonas o mas, en unos minutos cruza otra ademas de la que se mira. La flecha
    // sale cuando queda fuera del minimapa, no cuando cambia de zona: el minimapa abarca varias zonas, y en
    // una vecina se lo ve como punto
    const nz = (TL.scene.bboxes || [TL.scene.bbox]).length;
    if (nz > 1) {
      const vistas = new Set();
      let flecha = false;
      for (let i = 0; i < 60 && (vistas.size < 2 || (miniVe && !flecha)); i++) {
        TL.step(5);
        const z = F().navidad.papaNoel?.zona;
        if (z >= 0) vistas.add(z);
        if (mini.dataset.papaNoel === "flecha") flecha = true;
      }
      if (vistas.size < 2) falla(`en 5 minutos Papá Noel no salió de la zona ${[...vistas]}: ${JSON.stringify(F().navidad.papaNoel)}`);
      if (miniVe && !flecha) falla("en 5 minutos Papá Noel no salió del minimapa, o salió y no se marcó con la flecha");
      det.push(`Papá Noel cruzó las zonas ${[...vistas].join(" y ")} (vuelta ${F().navidad.vuelta.join("-")})${miniVe ? ", con su punto y su flecha en el minimapa" : ""}`);
    }
    TL.setNight("noche");
    await pintar();
    f = F();
    if (!f.navidad.luces) falla("el 20 de diciembre a las 22 no hay luces en la vista del Kennedy");
    det.push(`20 de diciembre: árbol en ${f.navidad.arbolEn}, Papá Noel en pantalla, ${f.navidad.luces} luces de noche`);
    // Ano Nuevo: la hora sale de la fecha forzada (setNight("ahora")) y la vista va a la Costa Verde
    const v = TL.view, antes = [v.wx, v.wy, v.z];
    TL.setNight("ahora");
    TL.setFecha("2027-01-01T00:05");
    // con zoom 0.7 salen ~0.7 cohetes por segundo en pantalla; cada uno tarda ~3-4 s en reventar y sus
    // chispas duran ~2 s. Por eso no basta mirar una vez a los 6 s (con zoom 1.4 fallaba la mitad de las
    // veces): se avanza de a medio segundo y se guarda lo mas que se vio. En 15 s, que no reviente ninguno
    // tiene una probabilidad de ~1 en 2000
    [v.wx, v.wy, v.z] = [-230, -820, 0.7];
    await pintar();
    f = F();
    if (!f.fuegos.costa) noCorre("la escena no trae la orilla del mar (scene.terrain.sea.tracks)");
    if (!f.activas.includes("anoNuevo")) falla("el 1 de enero a las 0:05 no es Año Nuevo: " + f.activas);
    const lanz0 = f.fuegos.lanzados || 0;
    let maxChispas = 0, maxVistas = 0;
    for (let i = 0; i < 30; i++) {
      TL.step(0.5);
      const g = F().fuegos;
      maxChispas = Math.max(maxChispas, g.chispas || 0);
      maxVistas = Math.max(maxVistas, (g.chispas || 0) - (g.tapadas || 0));
    }
    f = F();
    [v.wx, v.wy, v.z] = antes;
    const lanz = (f.fuegos.lanzados || 0) - lanz0;
    if (!lanz || !maxChispas) falla(`15 s de Año Nuevo sin fuegos: ${lanz} cohetes, ${maxChispas} chispas como mucho`);
    if (!maxVistas) falla("todas las chispas quedan tapadas: " + JSON.stringify(f.fuegos));
    det.push(`1 de enero 0:05: ${lanz} cohetes en 15 s, hasta ${maxChispas} chispas a la vez`);
  } finally { await fijar(); }
  f = F();
  if (f.activas.length || f.fuegos.cohetes || f.navidad.santa) falla("al volver al 15 de marzo quedan restos: " + JSON.stringify(f));
  return det.join("; ");
});

// un avión inventado, puesto a mano sobre el centro de la vista (sin animación nadie lo mueve): se toca en las 8 vistas,
// a unos px de su centro como un dedo; después se va de los datos y su ficha se tiene que cerrar sola
prueba("avion", "Un avión se toca en las 8 vistas y su ficha se cierra cuando se va", async () => {
  await fijar();
  await quieta();
  const dpr = W.devicePixelRatio || 1, zd = a => 40 + 260 * (1 - Math.exp(-Math.max(0, a) / 3000));  // zDibujo
  const t = Date.now() / 1000, det = [];
  TL.aviones.length = 0;
  TL.cargarAviones({ t, fuente: "muestra", aviones: [{ id: "e8f00d", vuelo: "LPE2199", lat: -12.12, lon: -77.03, alt: 900, vel: 70, rumbo: 60, vs: -5, suelo: false, tp: t }] });
  const o = TL.aviones.find(a => a.id === "e8f00d");
  if (!o) falla("cargarAviones no armó el avión");
  try {
    o.a = 1;
    const tit = () => W.document.getElementById("cardt").textContent, card = W.document.getElementById("card");
    for (let i = 0; i < 8; i++) {
      if (i) { TL.rotate(1); TL.finish(); await quieta(); }
      [o.x, o.y] = [TL.view.wx, TL.view.wy];
      await pintar(1);
      const [x, y] = TL.proj().p(o.x, o.y, zd(o.z));
      const r = TL.pick(x / dpr + 4, y / dpr + 3);
      if (TL.sel?.kind !== "a" || TL.sel.item !== o) falla(`rumbo ${TL.heading}°: tocar el avión en (${Math.round(x / dpr)}, ${Math.round(y / dpr)}) eligió ${TL.sel ? `${TL.sel.kind} ${r}` : "nada"}`);
      if (card.hidden || tit() !== "LPE2199") falla(`rumbo ${TL.heading}°: la ficha dice «${tit()}»${card.hidden ? " y está oculta" : ""}`);
      if (!W.document.getElementById("cardl").hidden) falla("la ficha de un avión muestra «Ver en OpenStreetMap»");
      if (i < 7) TL.select(null);
    }
    det.push("elegido y con ficha en las 8 vistas");
    // la cámara lo sigue al pulsar «Seguir»: se elige con la vista corrida 180 m; sin pulsar «Seguir» no se mueve,
    // y al pulsarlo va detrás hasta tenerlo al centro; mover el mapa a mano la suelta
    TL.select(null); TL.view.wx -= 150; TL.view.wy += 100; TL.select({ kind: "a", item: o }, true);
    const seg = W.document.getElementById("cards");
    if (seg.hidden || seg.getAttribute("aria-pressed") !== "false") falla("el botón Seguir no apareció apagado en la ficha del avión");
    const antes = [TL.view.wx, TL.view.wy];
    TL.step(0.5);
    if (TL.view.wx !== antes[0] || TL.view.wy !== antes[1]) falla("la cámara siguió al avión antes de pulsar Seguir");
    seg.click();
    if (seg.getAttribute("aria-pressed") !== "true") falla("al pulsar Seguir no quedó activo");
    const lejos = Math.round(Math.hypot(o.x - TL.view.wx, o.y - TL.view.wy));
    TL.step(3);
    const [ax, ay] = TL.proj().p(o.x, o.y, zd(o.z)), cx = W.innerWidth / 2, cy = W.innerHeight / 2 - (W.innerWidth <= 600 ? 0.1 * W.innerHeight : 0);
    const off = Math.round(Math.hypot(ax / dpr - cx, ay / dpr - cy));
    if (off > 20) falla(`la cámara no siguió al avión: quedó a ${off} px del centro (estaba a ${lejos} m)`);
    TL.view.wx += 300;
    const v0 = [TL.view.wx, TL.view.wy];
    TL.step(1);
    if (TL.view.wx !== v0[0] || TL.view.wy !== v0[1]) falla("después de mover el mapa a mano la cámara sigue yendo detrás del avión");
    if (seg.getAttribute("aria-pressed") !== "false") falla("al soltar la cámara el botón Seguir no volvió a apagado");
    det.push(`la cámara lo siguió ${lejos} m hasta ${off} px del centro y se soltó al mover el mapa`);
    // se va: una respuesta sin él, y el reloj de verdad (step llama a simAviones) hasta que se desvanece
    TL.cargarAviones({ t: t + 1, fuente: "muestra", aviones: [] });
    const t0 = performance.now();
    if (!await hasta(() => { TL.step(0.05); return !TL.sel; }, 15000, 200)) falla(`el avión se fue de los datos y su ficha sigue abierta (quedan ${TL.aviones.length} aviones)`);
    if (!card.hidden) falla("sin nada elegido, la ficha sigue a la vista");
    det.push(`la ficha se cerró ${((performance.now() - t0) / 1000).toFixed(1)} s después de que se fue`);
  } finally { TL.aviones.length = 0; await fijar(); }
  return det.join("; ");
});

// los aviones simulados del Jorge Chávez (visor/aeropuerto.js): uno sale de su puerta, rueda, espera, despega y se va
// cruzando el mapa; otro aterriza y rueda a una puerta. Se tocan, su ficha dice que son simulados y en qué están, y
// se cierra cuando el avión se va. Con la animación apagada no se mueven
prueba("aeropuerto", "Los aviones simulados del aeropuerto salen, aterrizan y tienen su ficha", async () => {
  if (!TL.simulados) falla("el visor no tiene tinyLima.simulados");
  if (!TL.scene.aero) noCorre("la escena no trae scene.aero (python render.py data/aeropuerto/osm.json --all)");
  await fijar();
  if (!TL.simulados.length) falla("con scene.aero no hay ningún avión simulado");
  const det = [], card = W.document.getElementById("card"), tit = () => W.document.getElementById("cardt").textContent;
  const dpr = W.devicePixelRatio || 1, v = TL.view, antes = [v.wx, v.wy, v.z];
  const vivos = TL.aviones.splice(0);  // que no se elija uno de verdad que pase por ahí
  const estado = o => { TL.select({ kind: "a", item: o }, true); return card.hidden ? "" : card.textContent; };
  // avanzar solo el aeropuerto hasta que el avión llegue a una fase, anotando los estados de su ficha en el camino
  // Rodar a la pista más cercana son hasta 3.4 km y puede haber fila en la espera (cada uno hasta 140 s): el tope es holgado, y lo
  // que de verdad falla es que se quede quieto en el suelo 400 s (trabado detrás de otro)
  async function hastaFase(o, fases, max, vistos) {
    let quieto = 0, px = o.x, py = o.y;
    for (let t = 0; t < max; t += 5) {
      TL.pasoAeropuerto(5);
      if (!TL.simulados.includes(o)) return null;
      quieto = o.alt < 1 && !["puerta", "espera"].includes(o.fase) && Math.hypot(o.x - px, o.y - py) < 1 ? quieto + 5 : 0;
      [px, py] = [o.x, o.y];
      if (quieto >= 400) falla(`${o.vuelo} quedó trabado en ${o.fase} (${Math.round(o.x)}, ${Math.round(o.y)})${o.quien ? ` detrás de ${o.quien.vuelo} (${o.quien.fase})` : ""}`);
      const e = estado(o).match(/(En puerta|Rodando|Esperando|Despegando|En vuelo|Aterrizando)/)?.[1];
      if (e && vistos.at(-1) !== e) vistos.push(e);
      if (fases.includes(o.fase)) return o.fase;
    }
    falla(`${o.vuelo} no llegó a ${fases.join("/")} en ${max} s: quedó en ${o.fase} (${Math.round(o.x)}, ${Math.round(o.y)})`);
  }
  try {
    const o = TL.forzarSalida();
    if (!o) falla("forzarSalida() no encontró un avión en su puerta");
    if (o.pal?.cuerpo?.join() === "238,240,243" || !o.sim) falla("el simulado no tiene su librea propia");
    // quieto con la animación apagada
    const p0 = [o.x, o.y];
    await pintar(3);
    if (o.x !== p0[0] || o.y !== p0[1]) falla("con la animación apagada el avión simulado se movió");
    // se toca en su puerta (la vista va hasta él)
    [v.wx, v.wy] = [o.x, o.y];
    await quieta();
    const [x, y] = TL.proj().p(o.x, o.y, o.zd);
    TL.pick(x / dpr, y / dpr);
    if (TL.sel?.item !== o) falla(`tocar el avión simulado en (${Math.round(x / dpr)}, ${Math.round(y / dpr)}) eligió ${TL.sel ? TL.sel.kind : "nada"}`);
    const txt = card.textContent;
    if (card.hidden || tit() !== o.vuelo) falla(`la ficha dice «${tit()}»${card.hidden ? " y está oculta" : ""}`);
    if (!/simulado/i.test(txt) || !/En puerta/.test(txt)) falla(`la ficha no dice que es simulado y que está en puerta: «${txt.slice(0, 200)}»`);
    if (!W.document.getElementById("carda").hidden || !W.document.getElementById("cardl").hidden) falla("la ficha del simulado tiene un enlace afuera");
    det.push(`${o.vuelo} elegido en su puerta`);
    // con step() (el bucle de verdad) se mueve
    TL.step(2);
    if (Math.hypot(o.x - p0[0], o.y - p0[1]) < 0.5) falla(`con step() el avión no se movió (fase ${o.fase})`);
    // la salida entera: rueda, espera, despega, vuela y se va del mapa
    const vistos = ["En puerta"];
    await hastaFase(o, ["espera"], 2400, vistos);
    await hastaFase(o, ["ascenso", "ruta"], 400, vistos);
    const alto = o.alt;
    if (await hastaFase(o, ["__"], 1500, vistos) !== null) falla("el avión no se fue");
    TL.paint();
    if (TL.sel) falla("el simulado se fue y su ficha sigue abierta");
    const quiere = ["En puerta", "Rodando", "Esperando", "Despegando", "En vuelo"];
    if (vistos.join() !== quiere.join()) falla(`la ficha de la salida pasó por ${vistos.join(" → ")} (debía ${quiere.join(" → ")})`);
    det.push(`salida: ${vistos.join(" → ")}, subió a ${Math.round(alto)} m y la ficha se cerró al irse`);
    // una llegada: aterriza, frena y rueda a una puerta libre
    const l = TL.forzarLlegada(), vl = [];
    if (!l) falla("forzarLlegada() no armó un avión");
    if (await hastaFase(l, ["frenada"], 400, vl) !== "frenada") falla(`la llegada ${l.vuelo} se fue antes de aterrizar`);
    if (await hastaFase(l, ["puerta"], 1500, vl) !== "puerta") falla(`la llegada ${l.vuelo} se fue sin llegar a un puesto (quedó en ${l.fase})`);
    const ql = ["Aterrizando", "Rodando", "En puerta"];
    if (vl.join() !== ql.join()) falla(`la ficha de la llegada pasó por ${vl.join(" → ")} (debía ${ql.join(" → ")}; fase ${l.fase}, ficha «${card.hidden ? "oculta" : card.textContent.replace(/\s+/g, " ").slice(0, 120)}»)`);
    det.push(`llegada: ${vl.join(" → ")} (puerta ${l.puesto?.ref || "sin nombre"})`);
  } finally {
    TL.select(null); TL.aviones.push(...vivos);
    [v.wx, v.wy, v.z] = antes;
    await fijar();
    await quieta();
  }
  return det.join("; ");
});

prueba("muestra", "La tarjeta de «Sacar una muestra» pone las coordenadas de lo que se ve", async () => {
  // los metros del mundo salen de motor.py: (lon - LON0) * MX, (lat - LAT0) * MY, con el origen en el centro de
  // zonas.ORIGEN_BBOX. La tarjeta los pasa a grados y los escribe con fillText; se leen de ahí
  const LAT0 = -12.12125, LON0 = -77.03475, MX = 111320 * Math.cos(LAT0 * Math.PI / 180), MY = 110574;
  const C = W.CanvasRenderingContext2D.prototype, fill = C.fillText, txt = [], det = [];
  C.fillText = function (t, ...r) { if (/°/.test(t)) txt.push(String(t)); return fill.call(this, t, ...r); };
  const v0 = [TL.view.wx, TL.view.wy];
  try {
    TL.select(null);
    for (const [lat, lon, dice] of [[LAT0, LON0, `12°07'17" S · 77°02'05"`], [-12.1107, -77.0336, `12°06'39" S · 77°02'01"`]]) {
      TL.view.wx = (lon - LON0) * MX; TL.view.wy = (lat - LAT0) * MY;
      txt.length = 0;
      await TL.muestra("auto");
      const t = txt.find(s => s.startsWith("12°")) || "";
      if (!t.startsWith(dice)) falla(`con la vista en ${lat}, ${lon} la tarjeta dice «${t || "nada"}» (debía empezar con ${dice})`);
      det.push(t.split(" · ").slice(0, 2).join(" "));
    }
  } finally { C.fillText = fill; TL.view.wx = v0[0]; TL.view.wy = v0[1]; await fijar(); }
  return det.join("; ");
});

// la maqueta de fondo (visor/fondo.js): en un hueco entre zonas (entre Surquillo, Barranco y San Juan de
// Miraflores) no queda negro. Sin maqueta en el manifiesto (no se dibujo con maqueta.py) no se puede correr
prueba("fondo", "La maqueta de fondo tapa el negro entre zonas", async () => {
  if (!W.fondoEstado) falla("el visor no tiene fondoEstado()");
  if (W.fondoEstado().build === null && !await hastaPintando(() => W.fondoEstado().listo, 20000))
    noCorre("no hay maqueta de fondo (python maqueta.py) o no cargó su índice y los contornos en 20 s");
  await fijar();
  const v = TL.view, antes = [v.wx, v.wy, v.z];
  const negro = () => {
    const px = pixeles("map");
    let n = 0;
    for (let i = 0; i < px.length; i += 4) if (px[i] < 40 && px[i + 1] < 40 && px[i + 2] < 45) n++;
    return n / (px.length / 4);
  };
  try {
    [v.wx, v.wy, v.z] = [3786, -967, 0.3];
    await quieta();
    await pintar(2);
    const f = negro(), e = W.fondoEstado();
    if (f > 0.02) falla(`${(f * 100).toFixed(1)}% del lienzo casi negro en el hueco (${e.listos} de ${e.pedidos} cuadros de la maqueta listos)`);
    return `${(f * 100).toFixed(2)}% casi negro en el hueco, ${e.listos} cuadros de la maqueta listos`;
  } finally {
    [v.wx, v.wy, v.z] = antes;
    await quieta();
  }
});

prueba("minimapa", "La lista del minimapa trae todos los distritos y lleva a uno sin dibujar", async () => {
  const ds = await fetch("../viewer/distritos.json", { cache: "no-store" }).then(r => r.json());
  const sel = await hasta(() => { const s = W.document.querySelector("#minizonas select"); return s && s.options.length === ds.length && s; }, 10000);
  if (!sel) falla(`la lista no tiene los ${ds.length} distritos de visor/distritos.json (tiene ${W.document.querySelector("#minizonas select")?.options.length ?? 0})`);
  const nombres = [...sel.options].map(o => o.text);
  const faltan = ds.filter(d => !nombres.includes(d.nombre)).map(d => d.nombre);
  if (faltan.length) falla("faltan en la lista: " + faltan.join(", "));
  const grupos = [...sel.querySelectorAll("optgroup")].map(g => g.children.length);
  if (grupos.length !== 2) falla("la lista no separa las zonas dibujadas de las que no: " + grupos.length + " grupo(s)");
  // ir a uno sin dibujar (el primero del segundo grupo) y volver
  const v = TL.view, antes = [v.wx, v.wy, v.z];
  const op = sel.querySelectorAll("optgroup")[1].children[0], d = ds.find(x => x.nombre === op.text);
  try {
    sel.value = op.value; sel.dispatchEvent(new W.Event("change"));
    const llego = await hastaPintando(() => Math.hypot(v.wx - d.start[0], v.wy - d.start[1]) < 1, 20000);
    if (!llego) falla(`elegir ${d.nombre} no llevó la vista a su inicio: quedó en ${Math.round(v.wx)}, ${Math.round(v.wy)}`);
    await espera(1500); await pintar(2);  // que el vuelo termine (al final se acerca de a poco)
    if (sel.selectedOptions[0]?.text !== d.nombre) falla(`en ${d.nombre} la lista marca ${sel.selectedOptions[0]?.text}`);
    return `${ds.length} distritos (${grupos[0]} dibujados, ${grupos[1]} solo en la maqueta); ${d.nombre} en ${Math.round(v.wx)}, ${Math.round(v.wy)}`;
  } finally {
    [v.wx, v.wy, v.z] = antes;
    await quieta();
  }
});

// viajar en el Metropolitano de Miraflores al Centro (visor/viaje.js): con el reloj del viaje a mano, step()
// lo mueve; la camara sigue al bus, el bus baja a la maqueta entre zonas y la vista termina en la estacion
prueba("viaje", "El Metropolitano lleva de Domingo Orué (Miraflores) a México (Centro)", async () => {
  const ls = await fetch("../viewer/lineas.json", { cache: "no-store" }).then(r => r.json()).catch(() => null);
  if (!ls?.length) noCorre("no hay viewer/lineas.json (python scripts/lines.py)");
  if (!await hasta(() => TL.viaje.lineas().length, 10000)) falla("el visor no cargó las líneas de visor/lineas.json");
  const est = n => ls[0].estaciones.find(e => e.nombre === n);
  const A = est("Domingo Orué"), B = est("México");
  if (!A || !B) falla("visor/lineas.json no trae Domingo Orué y México");
  await fijar();
  const v = TL.view, antes = [v.wx, v.wy, v.z];
  const hud = W.document.getElementById("viaje");
  try {
    [v.wx, v.wy, v.z] = [A.x, A.y, 0.75];
    await quieta();
    TL.viaje.reloj(false);
    if (!TL.viaje.ir("México", "Domingo Orué")) falla("viaje.ir() no arrancó el viaje");
    if (hud.hidden) falla("al arrancar no se ve el aviso del viaje");
    let n = 0, zmin = 0, lejos = 0, zoom = Infinity, fases = new Set();
    for (; TL.viaje.estado && n < 1500; n++) {
      const e = TL.viaje.estado;
      fases.add(e.fase);
      if (e.fase === "despegue") { TL.paint(); await espera(50); TL.step(0.1); continue; }  // el vuelo hasta la estacion va con su propio reloj
      zmin = Math.min(zmin, e.bus.z); zoom = Math.min(zoom, v.z);
      if (e.fase === "ruta" && e.camara === "sigue") lejos = Math.max(lejos, Math.hypot(v.wx - e.bus.x, v.wy - e.bus.y));
      TL.step(0.1);
    }
    if (TL.viaje.estado) falla(`el viaje no terminó en ${n} pasos: ${JSON.stringify(TL.viaje.estado)}`);
    if (!fases.has("ruta") || !fases.has("fin")) falla("el viaje no pasó por la ruta y la llegada: " + [...fases].join(", "));
    if (zmin > -60) falla(`entre Miraflores y el Centro el bus no bajó a la maqueta de fondo (z mínimo ${zmin.toFixed(1)})`);
    if (lejos > 150) falla(`la cámara se alejó ${Math.round(lejos)} m del bus mientras lo seguía`);
    const d = Math.hypot(v.wx - B.x, v.wy - B.y);
    if (d > 60) falla(`la vista terminó a ${Math.round(d)} m de la estación México (${Math.round(v.wx)}, ${Math.round(v.wy)})`);
    if (!hud.hidden) falla("al llegar el aviso del viaje sigue a la vista");
    // bajarse a mitad de camino deja la vista donde esta
    TL.viaje.ir("Domingo Orué", "México");
    for (let i = 0; i < 300 && TL.viaje.estado?.fase !== "ruta"; i++) { TL.paint(); await espera(50); TL.step(0.1); }
    for (let i = 0; i < 20; i++) TL.step(0.1);
    TL.viaje.parar();
    if (TL.viaje.estado || !hud.hidden) falla("viaje.parar() no bajó del bus");
    return `${n} pasos, ${[...fases].join(" → ")}; zoom mínimo ${zoom.toFixed(2)}, bus hasta z ${zmin.toFixed(0)}, cámara a ≤ ${Math.round(lejos)} m del bus; llegó a ${Math.round(d)} m de México`;
  } finally {
    TL.viaje.parar(); TL.viaje.reloj(true);
    [v.wx, v.wy, v.z] = antes;
    await quieta();
  }
});

// Cámara a bordo: elegir cualquier entidad móvil (auto, combi, gato del Kennedy, parapente) y seguirla;
// en las combis, además se dibuja su ruta sobre el mapa en #fx.
prueba("abordo", "Cámara a bordo: elegir móviles, seguirlos y dibujar la ruta de las combis en #fx", async () => {
  await fijar();
  TL.setHour(12);
  await quieta();
  const dpr = W.devicePixelRatio || 1, det = [];
  const seg = W.document.getElementById("cards"), card = W.document.getElementById("card");
  try {
    const probar = async (nombre, o, zOff) => {
      TL.select(null);
      TL.view.wx = o.x; TL.view.wy = o.y; TL.view.z = 2;
      await quieta();
      await pintar(1);
      const [sx, sy] = TL.proj().p(o.x, o.y, (o.z || 0) + zOff);
      TL.pick(sx / dpr, sy / dpr);
      if (!TL.sel || TL.sel.item !== o) falla(`${nombre}: pick no lo eligió (eligió ${TL.sel?.kind || "nada"})`);
      if (card.hidden || seg.hidden) falla(`${nombre}: la ficha o el botón Seguir quedaron ocultos`);
      TL.view.wx -= 100; TL.view.wy += 80;
      seg.click();
      TL.step(2.5);
      const [ax, ay] = TL.proj().p(o.x, o.y, (o.z || 0) + zOff);
      const cx = W.innerWidth / 2, cy = W.innerHeight / 2 - (W.innerWidth <= 600 ? 0.1 * W.innerHeight : 0);
      const off = Math.round(Math.hypot(ax / dpr - cx, ay / dpr - cy));
      if (off > 20) falla(`${nombre}: la cámara no lo siguió (quedó a ${off} px del centro)`);
      TL.view.wx += 200;
      TL.step(0.5);
      if (seg.getAttribute("aria-pressed") !== "false") falla(`${nombre}: al arrastrar el mapa no se soltó Seguir`);
      det.push(nombre);
    };

    const combi = TL.cars.find(c => c.rt && TL.viva(c));
    if (!combi) falla("no hay ninguna combi viva");
    await probar("combi", combi, combi.zp || 1.1);

    // comprobar que la ruta de la combi se dibuja en #fx
    TL.select({ kind: "c", item: combi }, true);
    const fxCtx = W.document.getElementById("fx").getContext("2d");
    const origStroke = fxCtx.stroke;
    let trazos = 0;
    fxCtx.stroke = function () { if (this.lineWidth >= 2 * dpr) trazos++; return origStroke.apply(this, arguments); };
    try { TL.paint(); } finally { fxCtx.stroke = origStroke; }
    if (trazos < 2) falla(`la ruta de la combi no se dibujó en #fx (${trazos} trazos)`);
    det.push("ruta de combi en #fx");

    const auto = TL.cars.find(c => !c.bus && TL.viva(c));
    if (!auto) falla("no hay ningún auto vivo");
    await probar("auto", auto, auto.zp || 0.6);

    const gato = TL.cats[0];
    if (!gato) falla("no hay gatos en el Parque Kennedy");
    await probar("gato", gato, gato.zp || 0.25);

    const para = TL.parapentes.find(p => p.z > 0);
    if (!para) falla("no hay parapentes");
    await probar("parapente", para, 3);
  } finally {
    TL.select(null);
    TL.setNight("ahora");
    await fijar();
  }
  return det.join("; ");
});

prueba("modos", "Caminar, bici, tabla y parapente se mueven sin errores", async () => {
  const det = [];
  try {
    TL.caminar(true, "pie");
    if (!TL.persona || TL.persona.modo !== "pie") falla("no entró a pie");
    const p0 = [TL.persona.x, TL.persona.y];
    TL.mando(1, 0, false); TL.step(1);
    const dPie = Math.hypot(TL.persona.x - p0[0], TL.persona.y - p0[1]);
    if (dPie < 1) falla("a pie no avanzó");
    det.push(`pie ${dPie.toFixed(1)} m/s`);

    if (!TL.setModo("bici") || TL.persona.modo !== "bici") falla("no cambió a bici");
    const b0 = [TL.persona.x, TL.persona.y];
    TL.mando(1, 0, false); TL.step(1);
    const dBici = Math.hypot(TL.persona.x - b0[0], TL.persona.y - b0[1]);
    if (dBici <= dPie) falla(`bici (${dBici.toFixed(1)}) no fue más rápida que pie (${dPie.toFixed(1)})`);
    det.push(`bici ${dBici.toFixed(1)} m/s`);

    // Costa Verde: tabla y parapente (buscamos una playa o vamos al malecón)
    const surfista = TL.surfers[0];
    if (surfista) {
      TL.encuadre(surfista.x, surfista.y, 2);
      if (!TL.setModo("tabla") || TL.persona.modo !== "tabla") falla("no cambió a tabla");
      const t0 = [TL.persona.x, TL.persona.y];
      TL.mando(0, -1, false); TL.step(1);
      const dTabla = Math.hypot(TL.persona.x - t0[0], TL.persona.y - t0[1]);
      if (dTabla < 0.5) falla("en tabla no remó");
      det.push(`tabla ${dTabla.toFixed(1)} m/s`);
    }

    const para = TL.parapentes[0];
    if (para) {
      TL.encuadre(para.x, para.y, 1.5);
      if (!TL.setModo("parapente") || TL.persona.modo !== "parapente") falla("no cambió a parapente");
      const g0 = [TL.persona.x, TL.persona.y, TL.persona.z];
      TL.mando(1, 0, false); TL.step(1.5);
      const dPara = Math.hypot(TL.persona.x - g0[0], TL.persona.y - g0[1]);
      if (dPara < 2 || TL.persona.z <= 0) falla("en parapente no planeó");
      det.push(`parapente ${dPara.toFixed(1)} m (z=${TL.persona.z.toFixed(1)})`);
    }
  } finally {
    TL.mando(0, 0, false);
    TL.caminar(false);
    TL.ir("parque-kennedy");
    await fijar();
  }
  return det.join("; ");
});

prueba("postal", "Postales con mensaje en la URL: crear, abrir por hash, mover sin perder y cerrar", async () => {
  const doc = W.document;
  const origHash = W.location.hash;
  try {
    // 1. Abrir lugar y dejar postal desde su ficha
    if (!TL.ir("huaca-pucllana")) falla("no encontró huaca-pucllana");
    await fijar();
    const btnP = doc.getElementById("cardp");
    if (btnP.hidden) falla(`no apareció 'Dejar postal' (sel=${TL.sel?.kind})`);
    btnP.click();
    const ta = doc.getElementById("cardta"), save = doc.getElementById("cardg");
    if (doc.getElementById("carded").hidden) falla("no abrió el editor de postal");

    // Escribir texto con tildes, saltos, & y = (también teclas que son atajos: a, n, g, m)
    const msg = "Café en Kennedy & sol = alegría ☀️\nSegunda línea";
    ta.focus();
    ta.value = msg;
    ta.dispatchEvent(new W.Event("input", { bubbles: true }));
    ta.dispatchEvent(new W.KeyboardEvent("keydown", { key: "a", bubbles: true }));
    ta.dispatchEvent(new W.KeyboardEvent("keydown", { key: "n", bubbles: true }));
    save.click();

    const dirLugar = TL.dir();
    if (!dirLugar.startsWith("huaca-pucllana&m=")) falla(`hash inesperado para lugar: ${dirLugar}`);
    if (doc.getElementById("cardm").textContent !== msg) falla("el texto mostrado no coincide con lo escrito");

    // 2. Abrir una postal de punto libre por hashchange
    const b64 = dirLugar.split("m=")[1].split("&")[0];
    W.location.hash = `#pin=140,-90,12&m=${b64}`;
    await new Promise(r => setTimeout(r, 120));
    TL.paint();
    if (TL.sel?.kind !== "m" || TL.sel.item.x !== 140 || TL.sel.item.y !== -90 || TL.sel.item.z !== 12) {
      falla(`no cargó el pin desde el hash: ${JSON.stringify(TL.sel)}`);
    }
    if (doc.getElementById("cardm").textContent !== msg) falla("no decodificó el mensaje del hash");

    // 3. Mover la vista conserva la postal en la dirección
    TL.view.wx += 25;
    TL.paint();
    const dirMov = TL.dir();
    if (!dirMov.includes("pin=140,-90,12") || !dirMov.includes(`m=${b64}`)) {
      falla(`se perdió la postal al mover la cámara: ${dirMov}`);
    }

    // 4. Cerrar limpia la selección y la postal del hash
    doc.getElementById("cardx").click();
    if (TL.sel) falla("no se limpió sel al cerrar la postal");
    if (TL.dir().includes("m=")) falla(`el hash conservó m= tras cerrar: ${TL.dir()}`);
    return "lugar + punto libre + UTF-8/Base64url + cierre";
  } finally {
    W.location.hash = origHash || "#parque-kennedy";
    await new Promise(r => setTimeout(r, 80));
    doc.getElementById("cardx")?.click();
    TL.ir("parque-kennedy");
    await fijar();
  }
});

prueba("sinerrores", "Sin errores en la consola durante las pruebas", async () => {
  if (TL.errores.length) falla(TL.errores.slice(0, 5).join("\n"));
  return "ninguno";
});

// ---- correr ----
function fila(p) {
  const li = document.createElement("li");
  li.innerHTML = `<span class="r">…</span> ${p.nombre} <span class="det"></span>`;
  lista.append(li);
  return (cls, r, det) => { li.className = cls; li.querySelector(".r").textContent = r; li.querySelector(".det").textContent = det ? "\n" + det : ""; };
}
async function correr() {
  const solo = new URLSearchParams(location.search).get("solo");
  const elegidas = solo ? pruebas.filter(p => solo.split(",").includes(p.clave)) : pruebas;
  const res = { pasan: 0, fallan: 0, noCorren: 0, pruebas: [] };
  window.resultado = null;
  const marcas = elegidas.map(fila);
  estado.textContent = "Esperando a que cargue el visor…";
  W = frame.contentWindow;
  TL = await hastaPintando(() => W.tinyLima && W.tinyLima.scene && W.tinyLima.listo() && W.tinyLima, 45000);
  const t0 = performance.now();
  for (let i = 0; i < elegidas.length; i++) {
    const p = elegidas[i], marca = marcas[i];
    estado.textContent = `Corriendo: ${p.nombre}…`;
    let r;
    if (!TL) r = { clave: p.clave, resultado: "no se pudo correr", detalle: "el visor no cargó en 45 s" };
    else try {
      r = { clave: p.clave, resultado: "pasa", detalle: (await p.fn()) || "" };
    } catch (e) {
      r = { clave: p.clave, resultado: e instanceof NoCorre ? "no se pudo correr" : "falla", detalle: e.message || String(e) };
    }
    res.pruebas.push(r);
    if (r.resultado === "pasa") res.pasan++; else if (r.resultado === "falla") res.fallan++; else res.noCorren++;
    marca(r.resultado === "pasa" ? "pasa" : r.resultado === "falla" ? "falla" : "nocorre", r.resultado, r.detalle);
  }
  const s = ((performance.now() - t0) / 1000).toFixed(1);
  estado.textContent = `${res.pasan} pasan, ${res.fallan} fallan, ${res.noCorren} no se pudieron correr (${s} s).`;
  document.title = `${res.fallan ? "✗" : res.noCorren ? "?" : "✓"} ${res.pasan}/${elegidas.length} · Pruebas del visor`;
  console.log("pruebas del visor:", JSON.stringify(res));
  window.resultado = res;
  // tambien en la pagina, para leerlo sin abrirla (chrome --headless --dump-dom, ver docs/visor.md)
  $("resultado").textContent = JSON.stringify(res, null, 1);
}
frame.addEventListener("load", correr, { once: true });

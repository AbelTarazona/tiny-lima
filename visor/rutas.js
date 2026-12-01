// Las rutas de combis y micros. OSM no trae las rutas de bus de Lima en los datos del mapa (no hay relaciones
// route=bus), asi que se simulan: cada ruta es un camino fijo por las avenidas, de un borde del mapa a otro, armado
// con un sorteo de semilla fija. Con los mismos datos salen siempre las mismas rutas. Ver docs/visor.md.
// Puro: no lee estado ni toca el DOM (lo usa transito.js y se puede probar aparte).

// sorteo con semilla (mulberry32): el mismo numero de partida da la misma serie
export function semilla(n) {
  let s = n >>> 0;
  return () => {
    s = (s + 0x6D2B79F5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// el tipo de vehiculo: medidas en metros. alto = techo; ven = franja de ventanas; luz = altura de los faros;
// franjas = las de la ruta, a la altura de la carroceria (en metros sobre el piso)
export const TIPOS = {
  combi:   { len: 5.0, wid: 1.9, alto: 2.2, ven: [1.35, 1.95], luz: 0.75, franjas: [[0.55, 0.95], [0.95, 1.15]], vf: [1.05, 1.2], para: 0.35 },
  coaster: { len: 7.0, wid: 2.1, alto: 2.75, ven: [1.6, 2.4], luz: 0.85, franjas: [[0.6, 1.0], [1.0, 1.25]], vf: [0.95, 1.08], para: 0.25 },
  micro:   { len: 9.0, wid: 2.4, alto: 3.0, ven: [1.75, 2.6], luz: 0.9, franjas: [[0.6, 1.05], [1.05, 1.3]], vf: [0.92, 1.02], para: 0.25 },
};
// las combinaciones de colores, de las que se ven por Lima: carroceria, techo y las dos franjas
export const LIBREAS = [
  { nombre: "blanca con rojo y azul", cuerpo: [236, 236, 230], techo: [244, 244, 240], franjas: [[200, 40, 40], [36, 70, 160]] },
  { nombre: "amarilla con verde", cuerpo: [238, 196, 46], techo: [244, 224, 140], franjas: [[34, 130, 70], [20, 84, 46]] },
  { nombre: "roja con blanco", cuerpo: [190, 36, 36], techo: [236, 232, 226], franjas: [[240, 240, 236], [120, 20, 24]] },
  { nombre: "azul con amarillo", cuerpo: [40, 76, 160], techo: [226, 230, 238], franjas: [[244, 206, 50], [244, 244, 240]] },
  { nombre: "verde con blanco y rojo", cuerpo: [46, 140, 84], techo: [236, 236, 230], franjas: [[244, 244, 240], [196, 40, 40]] },
  { nombre: "crema con marron y naranja", cuerpo: [232, 220, 186], techo: [240, 234, 214], franjas: [[110, 66, 36], [232, 124, 40]] },
  { nombre: "celeste con azul", cuerpo: [120, 186, 226], techo: [232, 238, 244], franjas: [[30, 60, 140], [244, 244, 240]] },
  { nombre: "naranja con negro", cuerpo: [236, 128, 36], techo: [244, 220, 190], franjas: [[30, 30, 34], [244, 244, 240]] },
];
// que tipo sirve cada ruta (se repite si hay mas rutas) y cuantos vehiculos lleva
const SERVICIO = ["combi", "combi", "micro", "combi", "coaster", "combi", "micro", "coaster"];
const FLOTA = { combi: 2, coaster: 1, micro: 1 };

const sinAv = n => (n || "").replace(/^(Avenida|Av\.|Jir[oó]n|Calle|Paseo|Malec[oó]n)\s+/i, "").trim();

// roads: los tramos del grafo donde pueden empezar (ya con e.b.inc puesto por armarCruces). puede(e): si un vehiculo
// de ruta puede ir por e (no una calle chica). principal(e): si es una avenida de buses. borde(x, y): metros al borde
// del mapa. id0: cuantas rutas hay ya (de otras zonas), para seguir la numeracion, los tipos y los colores
export function armarRutas(roads, { puede, principal, RANK, borde, n = 8, sem = 20251120, id0 = 0 }) {
  const rng = semilla(sem);
  const sale = e => e.b.out.filter(f => f.ok && f !== e.rev && puede(f));
  const llega = e => (e.a.inc || []).filter(f => f !== e.rev && puede(f));
  // entran por el borde: una avenida a la que no llega nada que no sea su vuelta, cerca del borde del mapa
  let entradas = roads.filter(e => principal(e) && !llega(e).length && borde(e.a.x, e.a.y) < 130);
  // si no hay ninguna (Ancon: su unica avenida entra por el borde justo a un cruce), una avenida que arranca donde el
  // borde corto una calle (e.a.corte, de graph() en transito.js). Solo entonces, para no cambiar el sorteo de las demas
  if (!entradas.length) entradas = roads.filter(e => principal(e) && e.a.corte && borde(e.a.x, e.a.y) < 130);
  const rutas = [], usado = new Set();  // los tramos que ya tiene alguna ruta
  const elegir = (arr, w) => {
    let t = 0; const c = arr.map(x => (t += w(x)));
    const r = rng() * t;
    return arr[c.findIndex(v => v >= r)] ?? arr[arr.length - 1];
  };
  for (let intento = 0; intento < 600 && rutas.length < n && entradas.length; intento++) {
    const e0 = entradas[Math.floor(rng() * entradas.length)];
    const tramos = [e0], vistos = new Set([e0.a, e0.b]);
    let e = e0, largo = e0.len;
    for (;;) {
      let ops = sale(e).filter(f => !vistos.has(f.b) && e.ux * f.ux + e.uy * f.uy > -0.3);
      const av = ops.filter(principal);
      if (av.length) ops = av;
      if (!ops.length) break;
      const f = elegir(ops, f => {
        const d = Math.max(0, e.ux * f.ux + e.uy * f.uy);
        return (0.15 + 3 * d * d) * (RANK[f.L.hw] || 1) * (f.L.n && f.L.n === e.L.n ? 10 : 1) * (f.L.bl ? 2 : 1);
      });
      tramos.push(f); vistos.add(f.b); largo += f.len; e = f;
    }
    // tiene que terminar saliendo del mapa (sin otro camino que la vuelta), no en un nudo ya recorrido
    if (sale(e).length || borde(e.b.x, e.b.y) > 130 || largo < 1000) continue;
    const repetido = tramos.reduce((s, f) => s + (usado.has(f) ? f.len : 0), 0);
    if (repetido > 0.6 * largo) continue;
    // por donde pasa: las avenidas en orden, sin repetir, con su largo
    const pasa = [];
    for (const f of tramos) {
      const nm = sinAv(f.L.n);
      if (!nm) continue;
      const u = pasa[pasa.length - 1];
      if (u && u.n === nm) u.m += f.len; else pasa.push({ n: nm, m: f.len });
    }
    // una ruta por avenida principal (la de mas metros), para que se repartan por el mapa
    const mayor = pasa.reduce((b, p) => (!b || p.m > b.m ? p : b), null);
    if (mayor && rutas.some(r => r.mayor === mayor.n)) continue;
    for (const f of tramos) usado.add(f);
    const de = pasa.length ? pasa[0].n : "?", a = pasa.length ? pasa[pasa.length - 1].n : "?";
    const i = id0 + rutas.length, tipo = SERVICIO[i % SERVICIO.length];
    const sig = new Map();
    for (let k = 0; k + 1 < tramos.length; k++) sig.set(tramos[k], tramos[k + 1]);
    rutas.push({
      id: i + 1, codigo: `R-${String(i + 1).padStart(2, "0")}`, nombre: de === a ? de : `${de} - ${a}`,
      tipo, flota: FLOTA[tipo], libreaN: i % LIBREAS.length, librea: LIBREAS[i % LIBREAS.length],
      tramos, sig, set: new Set(tramos), largo, mayor: mayor && mayor.n,
      avenidas: pasa.filter(p => p.m > 80).map(p => p.n).filter((nm, k, a) => nm !== a[k - 1]),  // sin el pedazo corto que la corta
    });
  }
  return rutas;
}

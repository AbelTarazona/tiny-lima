// Los lugares: el indice de lo que se puede buscar en scene.json y la direccion propia de cada uno. Ver docs/visor.md.
import { T } from "./idioma.js";
import { PARQUE, TYPE, TYPE_EN, TYPE_ES, USE_EN, USE_ES, claveParque, tipoParque, useOf } from "./etiquetas.js";

const norm = s => String(s).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const palabras = s => norm(s).split(/[^a-z0-9]+/).filter(Boolean);
const slugOf = s => palabras(s).join("-");
// como busca la gente lo que la ficha llama de otro modo
const SINON = { place_of_worship: "iglesia capilla", church: "templo", cathedral: "iglesia templo", chapel: "iglesia templo",
  hostel: "hotel hospedaje", guest_house: "hotel hostal", fuel: "gasolinera estacion", pharmacy: "botica", chemist: "farmacia",
  fast_food: "restaurante", cafe: "cafeteria", atm: "banco", convenience: "tienda bodega", supermarket: "mercado",
  townhall: "municipio", police: "policia", kindergarten: "colegio inicial", doctors: "medico", clinic: "medico",
  hospital: "clinica medico", nightclub: "bar", mall: "tiendas", huaca: "huaca ruinas", stadium: "estadio futbol", lighthouse: "faro malecon" };
const SINON_EN = { place_of_worship: "church chapel temple", church: "temple", cathedral: "church", chapel: "church",
  hostel: "hotel lodging", guest_house: "hotel hostel", fuel: "petrol station", pharmacy: "drugstore chemist", chemist: "pharmacy",
  fast_food: "restaurant food", cafe: "coffee", atm: "bank cash", convenience: "store shop", supermarket: "market grocery",
  restaurant: "food", townhall: "city hall municipality", police: "station", doctors: "doctor medical", clinic: "doctor medical",
  hospital: "clinic medical", nightclub: "bar club", mall: "shops shopping", huaca: "ruins pyramid", stadium: "soccer football", lighthouse: "lighthouse beacon",
  apartments: "flats", house: "home", detached: "home" };
export let lugares = null, sinLugares = false;  // lo que se puede buscar: edificios con nombre, parques, playas y calles
export function setSinLugares(v) { sinLugares = v; }
const porSlug = new Map(), porId = new Map();
export const deItem = new Map();
// corre sobre scene.json tal como llega (antes de setupScene), para poder abrir en un lugar desde el primer cuadro; zonas: las del testigo
// Son unos 300 ms: con `ceder` (de index.html) va por tandas de unos TANDA ms y devuelve una promesa; sin el, de una vez
// (asi lo llama quien abre con un lugar en la direccion y no puede esperar). La lista se arma aparte y se publica al
// final de un tiron, asi que nadie ve el indice a medias, y si mientras tanto otro lo termino, este no pisa nada.
const TANDA = 16;
export function indexar(sc, zonas, ceder) {
  if (lugares) return;
  const pasos = pasosIndexar(sc, zonas);
  if (!ceder) { for (const _ of pasos); return; }
  return (async () => {
    let t = performance.now();
    for (const _ of pasos) if (performance.now() - t > TANDA) { await ceder(); t = performance.now(); }
  })();
}
function* pasosIndexar(sc, zonas) {
  const caja = (p, c = [Infinity, Infinity, -Infinity, -Infinity]) => {
    for (let i = 0; i < p.length; i += 2) { c[0] = Math.min(c[0], p[i]); c[1] = Math.min(c[1], p[i + 1]); c[2] = Math.max(c[2], p[i]); c[3] = Math.max(c[3], p[i + 1]); }
    return c;
  };
  const lista = [];
  const pon = (k, item, name, tipo, calle, extra, c, z, alto) => lista.push({ k, item, name, z,
    sub: [tipo, calle].filter(Boolean).join(" · "),
    x: (c[0] + c[2]) / 2, y: (c[1] + c[3]) / 2, ext: Math.max(c[2] - c[0], c[3] - c[1], alto * 0.85),
    base: slugOf(name), id: item ? slugOf(item.id) : "", pn: palabras(name), nom: palabras(name).join(" "),
    pt: palabras(tipo + " " + extra), pd: palabras(calle) });
  const metroIds = new Set((sc.metro || []).flatMap(st => st.mods.map(q => q[0])));
  // las estaciones cuyos modulos no traen name en OSM: el nombre va en el primer modulo, una sola vez
  const metroNom = new Map((sc.metro || []).filter(st => st.name && !st.mods.some(q =>
    (sc.buildings.find(b => b.id === q[0])?.t || {}).name)).map(st => [st.mods[0][0], `Estación ${st.name}`]));
  yield;
  let hechos = 0;
  for (const b of sc.buildings) {
    if (!(++hechos & 127)) yield;
    const t = b.t || {}, tipo = metroIds.has(b.id) ? "Metropolitano" : TYPE[t.building] || TYPE.yes, uso = useOf(t);
    const calle = [t["addr:street"], t["addr:housenumber"]].filter(Boolean).join(" ");
    const sin = ["amenity", "shop", "tourism", "office", "leisure", "building"].map(k => [SINON, SINON_EN, USE_ES, USE_EN]
      .map(d => d[t[k]] || "").join(" ") + " " + (k === "building" ? `${TYPE_ES[t[k]] || ""} ${TYPE_EN[t[k]] || ""}` : "")).join(" ");
    pon("b", b, t.name || metroNom.get(b.id) || "", uso || (tipo === TYPE.yes ? "" : tipo), calle,
      `${tipo} ${sin} ${t.brand || ""}`, caja(b.p), (b.z || 0) + b.h / 2, b.h);
  }
  yield;
  for (const pk of sc.parks) {
    const t = pk.t || {}, clave = claveParque(t);
    pon("p", pk, pk.name || t.name || "", tipoParque(t), "", PARQUE[clave].join(" ") + (clave === "playa" ? " costa verde mar sea coast" : ""),
      caja(pk.p), pk.z || 0, 0);
  }
  // una calle son muchos tramos, y a veces el mismo nombre con y sin tilde: van juntos y se apunta al medio
  yield;
  const vias = new Map();
  for (const r of sc.roads) {
    if (!r.n) continue;
    const key = slugOf(r.n);
    if (!vias.has(key)) vias.set(key, { n: new Map(), rs: [] });
    const v = vias.get(key);
    v.n.set(r.n, (v.n.get(r.n) || 0) + 1); v.rs.push(r);
  }
  yield;
  const tilde = s => norm(s) !== s.toLowerCase();
  for (const v of vias.values()) {
    const name = [...v.n].sort((a, b) => tilde(b[0]) - tilde(a[0]) || b[1] - a[1])[0][0];
    const c = [Infinity, Infinity, -Infinity, -Infinity];
    let sx = 0, sy = 0, n = 0;
    for (const r of v.rs) { caja(r.p, c); for (let i = 0; i < r.p.length; i += 2) { sx += r.p[i]; sy += r.p[i + 1]; n++; } }
    let best = Infinity, x = 0, y = 0, z = 0;
    for (const r of v.rs) for (let i = 0; i < r.p.length; i += 2) {
      const d = (r.p[i] - sx / n) ** 2 + (r.p[i + 1] - sy / n) ** 2;
      if (d < best) { best = d; x = r.p[i]; y = r.p[i + 1]; z = (r.z && r.z[i / 2]) || 0; }
    }
    pon("c", null, name, T("Vía", "Street"), "", "via calle street road avenue", [x, y, x, y], z, Math.min(260, Math.max(c[2] - c[0], c[3] - c[1])) / 0.85);
  }
  // cada zona como un lugar: queda lejos y entre medio esta negro, asi que se llega buscandola
  for (const z of zonas) if (z.start) pon("z", null, z.nombre, T("Zona del mapa", "Map area"), "", "zona barrio area neighborhood district", [...z.start, ...z.start], 0, 500);
  yield;
  if (lugares) return;  // otro lo termino mientras este cedia
  // de aqui al final va de un tiron: es lo que publica el indice
  // la direccion de cada uno: su nombre; si se repite (siete BBVA), con su numero de OSM; sin nombre, solo el numero
  const veces = new Map();
  for (const l of lista) if (l.base) veces.set(l.base, (veces.get(l.base) || 0) + 1);
  for (const l of lista) {
    l.slug = !l.base ? `lugar-${l.id}` : veces.get(l.base) < 2 ? l.base : l.item ? `${l.base}-${l.id}` : `via-${l.base}`;
    if (!porSlug.has(l.slug)) porSlug.set(l.slug, l);
    if (l.base && !porSlug.has(l.base)) porSlug.set(l.base, l);  // el nombre solo lleva al primero
    if (l.item) { deItem.set(l.item, l); if (!porId.has(l.id)) porId.set(l.id, l); }
  }
  lugares = lista.filter(l => l.base);
}
// el lugar de una direccion: por su nombre o, si lo renombraron en OSM, por el numero con que termina
export function lugarDe(tok) {
  const p = palabras(tok);
  let l = porSlug.get(p.join("-"));
  for (let i = 0; !l && i < p.length; i++) l = porId.get(p.slice(i).join("-"));
  return l || null;
}
const PARADA = new Set(["de", "del", "la", "las", "el", "los", "en", "y", "the", "of", "and", "in"]);
const DE_VIA = ["calle", "avenida", "jiron", "pasaje", "malecon", "street", "avenue", "road"];
// cada palabra escrita tiene que empezar alguna del nombre, del tipo o de la direccion («hoteles», «iglesia», «larco 3»)
export function buscar(q) {
  if (!lugares) return [];
  const escritas = palabras(q);
  const raiz = escritas.map(t => t.length > 4 && t.endsWith("es") ? t.slice(0, -2) : t.length > 3 && t.endsWith("s") ? t.slice(0, -1) : t);
  let toks = raiz;
  if (toks.some(t => !PARADA.has(t))) toks = toks.filter(t => !PARADA.has(t));
  if (!toks.length) return [];
  // «calles» pide las calles, no todo lo que queda en una: la direccion cuenta si se escribio algo mas
  const conDir = toks.some(t => !DE_VIA.some(v => v.startsWith(t)));
  const frase = escritas.join(" "), frase2 = raiz.join(" "), out = [];
  for (const l of lugares) {
    let r = 0;  // 0: el nombre empieza asi; 1: esta en el nombre; 2: sale por el tipo; 3: por la direccion
    for (const t of toks) {
      if (l.pn.some(w => w.startsWith(t))) continue;
      if (l.pt.some(w => w.startsWith(t))) { r = Math.max(r, 2); continue; }
      if (conDir && l.pd.some(w => w.startsWith(t))) { r = 3; continue; }
      r = -1; break;
    }
    if (r < 0) continue;
    if (!r && !l.nom.startsWith(frase) && !l.nom.startsWith(frase2)) r = 1;
    out.push([r, l]);
  }
  return out.sort((a, b) => a[0] - b[0] || a[1].name.localeCompare(b[1].name, "es")).map(e => e[1]);
}

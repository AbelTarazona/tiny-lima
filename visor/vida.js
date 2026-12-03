// Vida urbana de Tiny Lima: micro-actividades, ambulantes y director de eventos emergentes.
import { SKIN, clamp01, rnd } from "./util.js";
import { cieloVisto } from "./clima.js";
import { ahora } from "./fechas.js";
import { EST, partido } from "./partido.js";
import { turnTo, viva } from "./transito.js";

export const eventos = [];
export const ambulantes = [];

// Pool narrativo integrado (fallback síncrono si falla la red o en file:)
const FALLBACK_POOL = {
  artista: [
    { titulo: "Músico criollo", subtitulo: "Guitarra criolla", detalle: "Toca valses en la esquina" },
    { titulo: "Artista urbano", subtitulo: "Malabares y ritmo", detalle: "Atrae a los transeúntes" },
    { titulo: "Saxofonista", subtitulo: "Melodía al paso", detalle: "Pequeño público alrededor" }
  ],
  discusion: [
    { titulo: "Discusión acalorada", subtitulo: "Cruce de palabras", detalle: "Dos peatones gesticulan antes de seguir" },
    { titulo: "Discusión en el cruce", subtitulo: "Quién tenía el paso", detalle: "Debaten sobre la cebra antes de continuar" }
  ],
  charla: [
    { titulo: "Charla de vecinos", subtitulo: "Encuentro casual", detalle: "Conversan animados un momento" },
    { titulo: "Turistas mirando el mapa", subtitulo: "Buscando el malecón", detalle: "Un transeúnte les señala la ruta" }
  ],
  ambulante: {
    heladero: [{ detalle: "Hace sonar la corneta de bronce entre las bancas" }],
    emolientero: [{ detalle: "Sirve emoliente tibio con cebada y linaza" }],
    florista: [{ detalle: "Ordena ramos de rosas y girasoles frescos" }]
  }
};

let _pool = FALLBACK_POOL;
let _cronica = "";
let _narrativaIniciada = false;

function contextoLima() {
  const garua = cieloVisto.llovizna > 0.15 || cieloVisto.bruma > 0.45 || cieloVisto.gris > 0.6;
  const h = ahora().getHours();
  return {
    clima: garua ? "garua" : "soleado",
    franja: (h >= 18 || h < 6) ? "noche" : "dia"
  };
}

function elegirNarrativa(lista, clima, franja) {
  if (!Array.isArray(lista) || !lista.length) return null;
  const exactos = lista.filter(x => x && x.clima === clima && x.franja === franja);
  if (exactos.length) return exactos[(Math.random() * exactos.length) | 0];
  const parciales = lista.filter(x => x && ((x.clima === clima && !x.franja) || (x.franja === franja && !x.clima)));
  if (parciales.length) return parciales[(Math.random() * parciales.length) | 0];
  const genericos = lista.filter(x => x && !x.clima && !x.franja);
  const pool = genericos.length ? genericos : lista;
  return pool[(Math.random() * pool.length) | 0];
}

function mezclarPool(data) {
  if (!data || typeof data !== "object") return;
  const siguiente = {
    artista: Array.isArray(data.artista) && data.artista.length ? data.artista : _pool.artista,
    discusion: Array.isArray(data.discusion) && data.discusion.length ? data.discusion : _pool.discusion,
    charla: Array.isArray(data.charla) && data.charla.length ? data.charla : _pool.charla,
    ambulante: { ..._pool.ambulante }
  };
  if (data.ambulante && typeof data.ambulante === "object") {
    for (const k of ["heladero", "emolientero", "florista"]) {
      if (Array.isArray(data.ambulante[k]) && data.ambulante[k].length) {
        siguiente.ambulante[k] = data.ambulante[k];
      }
    }
  }
  _pool = siguiente;
}

function mezclarCronica(data) {
  if (!data || typeof data !== "object") return;
  if (typeof data.cronica === "string" && data.cronica.trim()) _cronica = data.cronica.trim();
  const t = data.titulares;
  if (!t || typeof t !== "object") return;
  const clima = data.clima;
  const franja = data.franja;
  const siguiente = {
    artista: [..._pool.artista],
    discusion: [..._pool.discusion],
    charla: [..._pool.charla],
    ambulante: { ..._pool.ambulante }
  };
  for (const cat of ["artista", "discusion", "charla"]) {
    if (Array.isArray(t[cat]) && t[cat].length) {
      const extras = t[cat]
        .filter(x => x && typeof x.titulo === "string")
        .map(x => ({ ...x, clima: x.clima || clima, franja: x.franja || franja }));
      siguiente[cat] = [...extras, ...siguiente[cat]];
    }
  }
  if (t.ambulante && typeof t.ambulante === "object") {
    for (const k of ["heladero", "emolientero", "florista"]) {
      if (Array.isArray(t.ambulante[k]) && t.ambulante[k].length) {
        const extras = t.ambulante[k]
          .filter(x => typeof x === "string" && x.trim())
          .map(detalle => ({ detalle: detalle.trim(), clima, franja }));
        siguiente.ambulante[k] = [...extras, ...(siguiente.ambulante[k] || [])];
      }
    }
  }
  _pool = siguiente;
}

// Carga asíncrona y no bloqueante: nunca frena live()/simulate() ni emite errores
function cargarNarrativa() {
  if (typeof fetch !== "function") return;
  try {
    fetch("data/eventos_lima.json")
      .then(r => (r && r.ok ? r.json() : null))
      .then(d => { if (d) mezclarPool(d); })
      .catch(() => null);
  } catch {}

  if (typeof location !== "undefined" && location.protocol !== "file:") {
    try {
      const { clima, franja } = contextoLima();
      fetch(`/api/cronica?clima=${clima}&franja=${franja}`)
        .then(r => (r && r.ok ? r.json() : null))
        .then(d => { if (d) mezclarCronica(d); })
        .catch(() => null);
    } catch {}
  }
}

// Referencias a la escena y entidades conectadas en setupVida()
let _sc = null;
let _walkers = [];
let _parkPoint = null;
let _bbIn = null;

// Grilla espacial O(N) de 20 m reconstruida a 4 Hz (acumulador gridT >= 0.25)
const CEL = 20;
const grid = new Map();
let gridT = 0.25;  // fuerza reconstruccion en el primer paso activo
let dirT = 0;      // acumulador del director de eventos (evaluado a ~3 Hz)
let evSeq = 1;

const cellKey = (cx, cy) => cx * 100003 + cy;

function rebuildGrid() {
  grid.clear();
  for (let i = 0; i < _walkers.length; i++) {
    const w = _walkers[i];
    if (!viva(w) || w.x === undefined) continue;
    const k = cellKey(Math.floor(w.x / CEL), Math.floor(w.y / CEL));
    let bucket = grid.get(k);
    if (!bucket) grid.set(k, bucket = []);
    bucket.push(w);
  }
}

function queryGrid(x, y, r, fn) {
  const x0 = Math.floor((x - r) / CEL), x1 = Math.floor((x + r) / CEL);
  const y0 = Math.floor((y - r) / CEL), y1 = Math.floor((y + r) / CEL);
  const r2 = r * r;
  for (let cx = x0; cx <= x1; cx++) {
    for (let cy = y0; cy <= y1; cy++) {
      const bucket = grid.get(cellKey(cx, cy));
      if (!bucket) continue;
      for (let i = 0; i < bucket.length; i++) {
        const w = bucket[i];
        const dx = w.x - x, dy = w.y - y;
        if (dx * dx + dy * dy <= r2) fn(w, Math.hypot(dx, dy));
      }
    }
  }
}

// Paletas para perros, paraguas y ambulantes
const DOG_COLORS = [
  [186, 128, 66], [44, 42, 46], [234, 226, 212], [142, 88, 48], [206, 168, 96]
];
const UMB_COLORS = [
  [44, 82, 150], [186, 48, 52], [42, 136, 98], [220, 172, 48], [120, 74, 156], [48, 52, 60]
];
const AMBULANTE_TIPOS = [
  { tipo: "heladero", name: "Heladero", carritoColor: [246, 214, 52], shirt: [242, 242, 236], pants: [44, 52, 78] },
  { tipo: "emolientero", name: "Emolientero", carritoColor: [204, 84, 48], shirt: [64, 112, 186], pants: [38, 40, 48] },
  { tipo: "florista", name: "Florista", carritoColor: [218, 96, 148], shirt: [232, 126, 174], pants: [66, 76, 108] }
];

// Grupos conversando: cada grupo comparte estado sincronizado
const grupos = [];

function esParqueOMalecon(w) {
  const L = w.e && w.e.L;
  return !!(L && (L.pk || /malec[oó]n/i.test(L.n || "")));
}

function esZonaAmplia(w) {
  const L = w.e && w.e.L;
  if (!L) return false;
  return !!(L.pk || L.hw === "pedestrian" || L.hw === "living_street" || /plaza|parque|malec[oó]n/i.test(L.n || ""));
}

function placeDogs(w) {
  if (!w.dogs || w.x === undefined) return;
  const ca = Math.cos(w.ang || 0), sa = Math.sin(w.ang || 0);
  for (let i = 0; i < w.dogs.length; i++) {
    const d = w.dogs[i];
    const wag = w.wait > 0 ? 0 : Math.sin((w.phase || 0) * 0.7 + i * 2.1) * 0.14;
    const fx = d.ox + wag, fy = d.oy;
    d.x = w.x + ca * fx - sa * fy;
    d.y = w.y + sa * fx + ca * fy;
  }
}

export function setupVida(sc, ctx = {}) {
  if (!_narrativaIniciada) {
    _narrativaIniciada = true;
    cargarNarrativa();
  }
  _sc = sc;
  _walkers = ctx.walkers || [];
  _parkPoint = ctx.parkPoint || null;
  _bbIn = ctx.bbIn || null;

  eventos.length = 0;
  ambulantes.length = 0;
  grupos.length = 0;
  grid.clear();
  gridT = 0.25;
  dirT = 0;

  // 1. Asignar micro-actividades balanceadas a los peatones existentes (no ciclistas)
  const enGrupo = new Set();
  for (let i = 0; i < _walkers.length; i++) {
    const w = _walkers[i];
    if (w.bike) continue;

    w._hasUmb = Math.random() < 0.65;
    w._umb = UMB_COLORS[(Math.random() * UMB_COLORS.length) | 0];
    w.paraguas = false;
    w.festeja = false;
    w.agitado = false;
    w.talk = false;
    w.mirando = null;
    w.hincha = Math.random() < 0.08;

    const pk = esParqueOMalecon(w);
    if (pk && Math.random() < 0.05) {
      w.rol = "paseador";
      const nDogs = 1 + ((Math.random() * 3) | 0);
      w.dogs = [];
      for (let d = 0; d < nDogs; d++) {
        w.dogs.push({
          x: w.x || 0,
          y: w.y || 0,
          ox: rnd(0.55, 1.05),
          oy: (d - (nDogs - 1) / 2) * 0.45 + rnd(-0.1, 0.1),
          color: DOG_COLORS[(Math.random() * DOG_COLORS.length) | 0]
        });
      }
      placeDogs(w);
    } else if (!pk && Math.random() < 0.55) {
      w.rol = "transeunte";
    }
  }

  // Formar grupitos conversando (parejas o tríos) en plazas, parques y esquinas anchas
  const candidatosGrupo = _walkers.filter(w => !w.bike && !w.rol && esZonaAmplia(w));
  const maxGrupos = Math.min(28, Math.floor(candidatosGrupo.length / 4));
  let idx = 0;
  for (let g = 0; g < maxGrupos && idx + 1 < candidatosGrupo.length; g++) {
    const size = Math.random() < 0.35 && idx + 2 < candidatosGrupo.length ? 3 : 2;
    const miembros = [];
    const lider = candidatosGrupo[idx++];
    if (enGrupo.has(lider)) continue;
    miembros.push(lider);
    enGrupo.add(lider);
    for (let m = 1; m < size && idx < candidatosGrupo.length; m++) {
      const comp = candidatosGrupo[idx++];
      if (enGrupo.has(comp)) continue;
      // Ubica al compañero junto al líder para que caminen y se detengan juntos
      comp.e = lider.e;
      comp.next = lider.next;
      comp.s = clamp01((lider.s + (m === 1 ? 0.6 : -0.6)) / (lider.e.len || 1)) * (lider.e.len || 1);
      comp.side = lider.side + (m === 1 ? 0.65 : -0.65);
      comp.lane = comp.side;
      comp.x = lider.x + (m === 1 ? 0.7 : -0.7);
      comp.y = lider.y + 0.45;
      comp.z = lider.z;
      miembros.push(comp);
      enGrupo.add(comp);
    }
    if (miembros.length >= 2) {
      for (const m of miembros) m.rol = "grupo";
      grupos.push({
        miembros,
        cx: lider.x,
        cy: lider.y,
        timer: rnd(2, 14),
        talking: false
      });
    }
  }

  // 2. Ambulantes (~4-6 por zona con parques/plazas)
  if (sc && sc.parks && sc.parks.length && _parkPoint) {
    const bbs = sc.bboxes || (sc.bbox ? [sc.bbox] : []);
    const parquesPorZona = bbs.length ? bbs.map(() => []) : [sc.parks];

    for (const pk of sc.parks) {
      const p = pk.p;
      if (!p || p.length < 6) continue;
      let sx = 0, sy = 0;
      const n = p.length / 2;
      for (let i = 0; i < p.length; i += 2) { sx += p[i]; sy += p[i + 1]; }
      const cx = sx / n, cy = sy / n;
      if (!bbs.length) {
        parquesPorZona[0].push(pk);
      } else {
        for (let z = 0; z < bbs.length; z++) {
          const [X0, Y0, X1, Y1] = bbs[z];
          if (cx >= X0 && cx <= X1 && cy >= Y0 && cy <= Y1) {
            parquesPorZona[z].push(pk);
            break;
          }
        }
      }
    }

    for (let z = 0; z < parquesPorZona.length; z++) {
      const lista = parquesPorZona[z];
      if (!lista.length) continue;
      // Prioriza los parques más grandes (más vértices suelen ser parques principales)
      const ordenados = [...lista].sort((a, b) => (b.p.length || 0) - (a.p.length || 0));
      const nAmb = 4 + ((Math.random() * 3) | 0);  // 4 a 6 por zona
      for (let i = 0; i < nAmb; i++) {
        const pk = ordenados[i % Math.min(ordenados.length, 6)];
        const T = AMBULANTE_TIPOS[(i + z) % AMBULANTE_TIPOS.length];
        const [x, y] = _parkPoint(pk);
        const a = {
          walker: true,
          ambulante: true,
          tipo: T.tipo,
          name: T.name,
          x,
          y,
          z: pk.z || 0,
          ang: rnd(-Math.PI, Math.PI),
          v: rnd(0.45, 0.72),
          tx: x,
          ty: y,
          wait: rnd(0, 6),
          pk,
          shirt: T.shirt,
          pants: T.pants,
          skin: SKIN[(Math.random() * SKIN.length) | 0],
          carritoColor: T.carritoColor,
          zp: 0.9,
          len: 0.9,
          phase: Math.random() * 9,
          _z: z
        };
        [a.tx, a.ty] = _parkPoint(pk, a);
        ambulantes.push(a);
      }
    }
  }
}

function crearEvento() {
  if (!_walkers.length) return;

  // Intenta elegir un peatón activo como ancla en zona viva
  let ancla = null;
  for (let k = 0; k < 24; k++) {
    const w = _walkers[(Math.random() * _walkers.length) | 0];
    if (!w || w.bike || w._inEv || !viva(w) || w.x === undefined) continue;
    if (_bbIn && !_bbIn(w.x, w.y)) continue;
    ancla = w;
    break;
  }
  if (!ancla) return;

  // Evita apilar dos eventos a menos de 45 m
  for (const ev of eventos) {
    if (Math.hypot(ev.x - ancla.x, ev.y - ancla.y) < 45) return;
  }

  const esParque = esZonaAmplia(ancla);
  const r = Math.random();
  let tipo = "charla";
  if (esParque && r < 0.48) tipo = "artista";
  else if (r < 0.72) tipo = "discusion";

  const { clima, franja } = contextoLima();

  if (tipo === "artista") {
    const dur = rnd(20, 35);
    const n = elegirNarrativa(_pool.artista, clima, franja) || FALLBACK_POOL.artista[0];
    const titulo = n.titulo || "Músico callejero";
    const subtitulo = n.subtitulo || "Arte al paso";
    const detalle = n.detalle || "Atrae a los transeúntes";
    ancla.wait = dur;
    ancla.talk = true;
    ancla._inEv = true;
    eventos.push({
      evento: true,
      id: evSeq++,
      tipo: "artista",
      titulo,
      subtitulo,
      detalle,
      burbuja: "nota",
      x: ancla.x,
      y: ancla.y,
      z: ancla.z || 0,
      zp: 2.3,
      len: 1.6,
      t: 0,
      dur,
      a: ancla,
      b: null
    });
    return;
  }

  // Busca un segundo peatón cercano en la grilla espacial O(1)
  let pareja = null;
  let bestD = 12;
  queryGrid(ancla.x, ancla.y, 12, (w, d) => {
    if (w === ancla || w.bike || w._inEv || d < 0.5) return;
    if (d < bestD) { bestD = d; pareja = w; }
  });
  if (!pareja) return;

  const mx = (ancla.x + pareja.x) * 0.5;
  const my = (ancla.y + pareja.y) * 0.5;
  const mz = ((ancla.z || 0) + (pareja.z || 0)) * 0.5;

  if (tipo === "discusion") {
    const dur = rnd(7, 12);
    const n = elegirNarrativa(_pool.discusion, clima, franja) || FALLBACK_POOL.discusion[0];
    ancla.wait = dur;
    pareja.wait = dur;
    ancla.agitado = true;
    pareja.agitado = true;
    ancla._inEv = true;
    pareja._inEv = true;
    eventos.push({
      evento: true,
      id: evSeq++,
      tipo: "discusion",
      titulo: n.titulo || "Discusión acalorada",
      subtitulo: n.subtitulo || "Cruce de palabras",
      detalle: n.detalle || "Dos peatones gesticulan antes de seguir",
      burbuja: "pelea",
      x: mx,
      y: my,
      z: mz,
      zp: 2.3,
      len: 1.6,
      t: 0,
      dur,
      a: ancla,
      b: pareja
    });
  } else {
    const dur = rnd(10, 18);
    const n = elegirNarrativa(_pool.charla, clima, franja) || FALLBACK_POOL.charla[0];
    ancla.wait = dur;
    pareja.wait = dur;
    ancla.talk = true;
    pareja.talk = true;
    ancla._inEv = true;
    pareja._inEv = true;
    eventos.push({
      evento: true,
      id: evSeq++,
      tipo: "charla",
      titulo: n.titulo || "Charla de vecinos",
      subtitulo: n.subtitulo || "Encuentro casual",
      detalle: n.detalle || "Conversan animados un momento",
      burbuja: "charla",
      x: mx,
      y: my,
      z: mz,
      zp: 2.3,
      len: 1.6,
      t: 0,
      dur,
      a: ancla,
      b: pareja
    });
  }
}

function liberarEvento(ev) {
  if (ev.a) {
    ev.a.agitado = false;
    ev.a.talk = false;
    ev.a._inEv = false;
    ev.a.wait = 0;
  }
  if (ev.b) {
    ev.b.agitado = false;
    ev.b.talk = false;
    ev.b._inEv = false;
    ev.b.wait = 0;
  }
  for (let i = 0; i < _walkers.length; i++) {
    const w = _walkers[i];
    if (w.mirando === ev) w.mirando = null;
  }
}

export function simVida(dt) {
  // No avanzar nada cuando la animacion esta detenida (prueba de giro 360)
  if (dt <= 0) return;

  // 1. Grilla espacial O(N) a 4 Hz
  gridT += dt;
  if (gridT >= 0.25) {
    gridT %= 0.25;
    rebuildGrid();
  }

  // 2. Reacción al clima (llovizna) y partido (gol) en walkers activos
  const llueve = cieloVisto && cieloVisto.llovizna > 0.25;
  const hayGol = !!(partido && partido.gol !== null);

  for (let i = 0; i < _walkers.length; i++) {
    const w = _walkers[i];
    if (!viva(w)) continue;

    if (!w.bike) {
      const wantUmb = llueve && w._hasUmb;
      if (w.paraguas !== wantUmb) {
        w.paraguas = wantUmb;
        w.vmax = 1.3 * w.vf * (wantUmb ? 1.15 : 1);
      }

      if (hayGol) {
        const cercaEstadio = EST && Math.hypot(w.x - EST.cx, w.y - EST.cy) < 400;
        w.festeja = !!(cercaEstadio || esParqueOMalecon(w));
      } else if (w.festeja) {
        w.festeja = false;
      }

      if (w.mirando) {
        if (w.wait > 0) {
          turnTo(w, Math.atan2(w.mirando.y - w.y, w.mirando.x - w.x), dt * 6);
        } else {
          w.mirando = null;
        }
      }
    }

    if (w.dogs) placeDogs(w);
  }

  // 3. Grupitos conversando sincronizados
  for (let i = 0; i < grupos.length; i++) {
    const g = grupos[i];
    const m0 = g.miembros[0];
    if (!m0 || !viva(m0)) continue;

    g.timer -= dt;
    if (!g.talking && g.timer <= 0) {
      const dur = rnd(4.5, 9.5);
      let sx = 0, sy = 0, cnt = 0;
      for (const m of g.miembros) {
        if (m._inEv) continue;
        sx += m.x; sy += m.y; cnt++;
      }
      if (cnt >= 2) {
        g.cx = sx / cnt;
        g.cy = sy / cnt;
        g.talking = true;
        g.timer = dur;
        for (const m of g.miembros) {
          if (m._inEv) continue;
          m.wait = dur;
          m.talk = true;
        }
      } else {
        g.timer = rnd(5, 10);
      }
    } else if (g.talking) {
      for (const m of g.miembros) {
        if (m._inEv) continue;
        if (m.wait > 0) {
          turnTo(m, Math.atan2(g.cy - m.y, g.cx - m.x), dt * 8);
        } else {
          m.talk = false;
        }
      }
      if (g.timer <= 0) {
        g.talking = false;
        g.timer = rnd(10, 22);
        for (const m of g.miembros) m.talk = false;
      }
    }
  }

  // 4. Ambulantes en parques y plazas
  for (let i = 0; i < ambulantes.length; i++) {
    const a = ambulantes[i];
    if (!viva(a)) continue;
    if (a.wait > 0) { a.wait -= dt; continue; }
    const dx = a.tx - a.x, dy = a.ty - a.y, d = Math.hypot(dx, dy);
    if (d < 0.25) {
      a.wait = rnd(4, 12);
      if (_parkPoint && a.pk) [a.tx, a.ty] = _parkPoint(a.pk, a);
      continue;
    }
    const step = Math.min(d, a.v * dt);
    a.x += (dx / d) * step;
    a.y += (dy / d) * step;
    a.phase += dt * 5;
    turnTo(a, Math.atan2(dy, dx), dt * 6);
  }

  // 5. Actualizar eventos activos
  for (let i = eventos.length - 1; i >= 0; i--) {
    const ev = eventos[i];
    ev.t += dt;
    if (ev.t >= ev.dur) {
      liberarEvento(ev);
      eventos.splice(i, 1);
      continue;
    }

    if (ev.a && ev.b) {
      ev.a.wait = Math.max(ev.a.wait, 0.2);
      ev.b.wait = Math.max(ev.b.wait, 0.2);
      turnTo(ev.a, Math.atan2(ev.b.y - ev.a.y, ev.b.x - ev.a.x), dt * 8);
      turnTo(ev.b, Math.atan2(ev.a.y - ev.b.y, ev.a.x - ev.b.x), dt * 8);
    } else if (ev.tipo === "artista" && ev.a) {
      ev.a.wait = Math.max(ev.a.wait, 0.2);
      // Atrae transeúntes dentro de 12 m para formar un pequeño corro
      queryGrid(ev.x, ev.y, 12, w => {
        if (w === ev.a || w.bike || w._inEv || w.rol === "paseador" || w.mirando || w._seenEv === ev.id) return;
        w._seenEv = ev.id;
        if (Math.random() < 0.32) {
          w.wait = rnd(4, 8);
          w.mirando = ev;
        }
      });
    }
  }

  // 6. Director de eventos emergentes (~3 Hz, máx. 5 activos)
  dirT += dt;
  if (dirT >= 0.34) {
    dirT %= 0.34;
    if (eventos.length < 5 && Math.random() < 0.45) {
      crearEvento();
    }
  }
}

export function rolDe(w) {
  if (!w) return "Peatón";
  if (w.ambulante) return w.name || w.tipo || "Ambulante";
  if (w.bike) return "Ciclista";
  if (w.rol === "paseador") return "Paseador de perros";
  if (w.rol === "grupo") return "En grupo";
  if (w.hincha) return "Hincha";
  if (w.rol === "transeunte") return "Transeúnte";
  return "Peatón";
}

export function textoEvento(ev) {
  if (!ev) return "";
  if (ev.ambulante) {
    if (!ev._narrativa) {
      const { clima, franja } = contextoLima();
      const lista = (_pool.ambulante && _pool.ambulante[ev.tipo]) || FALLBACK_POOL.ambulante[ev.tipo];
      const n = elegirNarrativa(lista, clima, franja);
      ev._narrativa = (n && n.detalle) || "";
    }
    return ev._narrativa;
  }
  if (!ev.titulo && ev.tipo && _pool[ev.tipo]) {
    const { clima, franja } = contextoLima();
    const n = elegirNarrativa(_pool[ev.tipo], clima, franja);
    if (n) {
      ev.titulo = n.titulo || "";
      ev.subtitulo = ev.subtitulo || n.subtitulo || "";
      ev.detalle = ev.detalle || n.detalle || "";
    }
  }
  return ev.subtitulo ? `${ev.titulo} — ${ev.subtitulo}` : (ev.titulo || _cronica || "");
}

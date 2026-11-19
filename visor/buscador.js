// El buscador: el dialogo que lista los lugares del mapa segun lo que se escribe. Ver docs/visor.md.
import { T } from "./idioma.js";
import { $ } from "./lienzos.js";
import { buscar, lugares, sinLugares } from "./lugares.js";
import { sueltaTeclas } from "./caminar.js";

// lo que viene de index.html (el dialogo de ayuda y el vuelo hasta un lugar): se conecta una vez, al cargar
let ayuda, irA;
export function conectarBuscador(d) {
  ({ ayuda, irA } = d);
}

// buscador: el indice de lo que hay en el testigo
export const busca = $("busca");
const bq = $("bq"), bl = $("bl"), BMAX = 80;
let hallados = [], bi = -1;
function marcar(i) {
  const n = Math.min(hallados.length, BMAX);
  if (bl.children[bi]) bl.children[bi].setAttribute("aria-selected", "false");
  bi = n ? (i + n) % n : -1;
  const li = bl.children[bi];
  if (li) { li.setAttribute("aria-selected", "true"); li.scrollIntoView({ block: "nearest" }); bq.setAttribute("aria-activedescendant", li.id); }
  else bq.removeAttribute("aria-activedescendant");
}
export function listar() {
  const q = bq.value.trim(), cuenta = k => lugares.filter(l => l.k === k).length;
  hallados = q ? buscar(q) : [];
  $("bchips").hidden = !!q || !lugares;
  bl.replaceChildren();
  hallados.slice(0, BMAX).forEach((l, i) => {
    const li = document.createElement("li"), nom = document.createElement("b"), sub = document.createElement("span");
    li.id = "bo" + i; li.dataset.i = i; li.setAttribute("role", "option"); li.setAttribute("aria-selected", "false");
    nom.textContent = l.name; sub.textContent = l.sub;
    li.append(nom, sub); bl.append(li);
  });
  bl.hidden = !hallados.length;
  bq.setAttribute("aria-expanded", !!hallados.length);
  const n = hallados.length;
  $("bn").textContent = sinLugares ? T("No se cargaron los lugares de este mapa", "This map's places didn't load")
    : !lugares ? T("Cargando los lugares del mapa", "Loading the map's places")
    : !q ? T(`${cuenta("b")} edificios con nombre · ${cuenta("p")} parques y playas · ${cuenta("c")} calles`,
      `${cuenta("b")} named buildings · ${cuenta("p")} parks and beaches · ${cuenta("c")} streets`)
    : !n ? T("Nada con ese nombre en este mapa", "Nothing by that name on this map")
    : n > BMAX ? T(`${n} lugares · aquí los primeros ${BMAX}`, `${n} places · the first ${BMAX} here`)
    : n === 1 ? T("1 lugar", "1 place") : T(`${n} lugares`, `${n} places`);
  bi = -1;
  marcar(n ? 0 : -1);
}
export function abrirBusca() {
  if (busca.open || ayuda.open) return;
  sueltaTeclas();
  listar();
  busca.showModal();
  bq.select();
}
function elegir(i) {
  const l = hallados[i];
  if (!l) return;
  busca.close();
  irA(l);
}
// los botones y las teclas del buscador: lo llama index.html una vez, despues de conectarBuscador()
export function iniciarBuscador() {
  $("buscab").onclick = abrirBusca;
  $("buscax").onclick = () => busca.close();
  bq.oninput = listar;
  bq.addEventListener("keydown", e => {
    if (e.isComposing) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); marcar(bi + (e.key === "ArrowDown" ? 1 : -1)); }
    else if (e.key === "Enter") { e.preventDefault(); elegir(bi); }
  });
  bl.addEventListener("click", e => { const li = e.target.closest("li"); if (li) elegir(+li.dataset.i); });
  $("bchips").addEventListener("click", e => {  // «Hoteles» escribe la busqueda: lo mismo que teclearla
    const b = e.target.closest("button");
    if (b) { bq.value = b.dataset.q; listar(); bq.focus(); }
  });
  busca.addEventListener("click", e => {  // clic en el fondo (fuera del recuadro)
    const r = busca.getBoundingClientRect();
    if (e.target === busca && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)) busca.close();
  });
}

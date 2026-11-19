// El idioma del visor: ?lang=es|en (se guarda y se quita de la direccion), lo guardado o castellano.
export const IDIOMAS = ["es", "en"];
export const idioma = (() => {
  const u = new URLSearchParams(location.search), q = u.get("lang");
  if (u.has("lang")) {
    u.delete("lang");
    try { history.replaceState(history.state, "", location.pathname + (u.size ? "?" + u : "") + location.hash); } catch {}
  }
  if (IDIOMAS.includes(q)) { try { localStorage.setItem("tinyLima.idioma", q); } catch {} return q; }
  try { const g = localStorage.getItem("tinyLima.idioma"); if (IDIOMAS.includes(g)) return g; } catch {}
  return "es";
})();
export const EN = idioma === "en", T = (es, en) => EN ? en : es;

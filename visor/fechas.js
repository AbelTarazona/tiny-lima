// Fechas del calendario: que fiesta toca segun la fecha del dispositivo, y una fecha forzada para probar
// (&fecha= en la direccion, tinyLima.setFecha). No importa nada: lo leen noche.js (el reloj) y fiestas.js
// (que se dibuja). Ver docs/visor.md#fechas-del-calendario.

// La fecha forzada es un desfase sobre el reloj de verdad: el tiempo sigue corriendo desde ahi, asi el 31 a
// las 23:59 llega la medianoche como cualquier noche
let desfase = 0, forzada = "";
export const ahora = () => new Date(Date.now() + desfase);
export const fechaForzada = () => forzada;

// "MM-DD" o "AAAA-MM-DD", con "THH:MM" opcional. Sin hora se queda la del reloj (forzar el 24 de diciembre
// no cambia si es de dia o de noche). Vacio o algo que no se entiende: la fecha de verdad. Devuelve si quedo
// forzada
export function forzarFecha(txt) {
  const m = /^(?:(\d{4})-)?(\d{1,2})-(\d{1,2})(?:[T ](\d{1,2})(?::(\d{2}))?)?$/.exec(String(txt || "").trim());
  desfase = 0; forzada = "";
  if (!m) return false;
  const real = new Date(), y = m[1] ? +m[1] : real.getFullYear(), mes = +m[2], dia = +m[3];
  const conHora = m[4] != null, hh = conHora ? +m[4] : real.getHours(), mm = conHora ? +(m[5] || 0) : real.getMinutes();
  // en hora local, como la del dispositivo: new Date("2026-12-31") seria medianoche UTC (las 7 de la tarde
  // del 30 en Lima)
  const d = new Date(y, mes - 1, dia, hh, mm, conHora ? 0 : real.getSeconds());
  if (mes < 1 || mes > 12 || dia < 1 || dia > 31 || hh > 23 || mm > 59 || d.getDate() !== dia) return false;
  desfase = d - real;
  const dos = n => String(n).padStart(2, "0");
  forzada = (m[1] ? y + "-" : "") + dos(mes) + "-" + dos(dia) + (conHora ? "T" + dos(hh) + ":" + dos(mm) : "");
  return true;
}

// Cada fiesta: desde y hasta como [mes, dia, hora] (el hasta no entra); si el hasta es antes que el desde,
// cruza el ano. Para sumar otra (Fiestas Patrias, el Senor de los Milagros) basta una linea aca y su dibujo
// en fiestas.js.
//   navidad   todo diciembre, hasta las 2 de la manana del 1 de enero: que el arbol y Papa Noel no se
//             vayan en medio de los fuegos
//   anoNuevo  la noche del 31: de las 10 de la noche a las 2 de la manana del 1
export const FIESTAS = [
  { clave: "navidad", desde: [12, 1, 0], hasta: [1, 1, 2] },
  { clave: "anoNuevo", desde: [12, 31, 22], hasta: [1, 1, 2] },
];
const pos = (mes, dia, h) => (mes * 32 + dia) * 24 + h;  // orden dentro del ano, en horas

// Las fiestas que tocan: el dia sale de ahora() y la hora de h (la del visor, que puede venir fija de
// &hora= o del ciclo), para que la hora elegida y la fecha no se contradigan. Devuelve { clave: t }, con t
// las horas que van desde que empezo
export function fiestasEn(h, d = ahora()) {
  const p = pos(d.getMonth() + 1, d.getDate(), h), out = {};
  for (const f of FIESTAS) {
    const a = pos(...f.desde), b = pos(...f.hasta), fin = pos(12, 31, 24);
    const t = b > a ? (p >= a && p < b ? p - a : -1)
      : p >= a ? p - a : p < b ? fin - a + p - pos(1, 1, 0) : -1;
    if (t >= 0) out[f.clave] = t;
  }
  return out;
}

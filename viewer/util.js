// Utilidades puras del visor: no leen estado ni tocan el DOM.
export const rgb = (c, k = 1) => `rgb(${Math.min(255, c[0] * k) | 0},${Math.min(255, c[1] * k) | 0},${Math.min(255, c[2] * k) | 0})`;
export const rnd = (a, b) => a + Math.random() * (b - a);
export const clamp01 = x => Math.max(0, Math.min(1, x));
// ruido estable: el mismo valor en [0, 1) para los mismos numeros
export const hash01 = (a, b, c) => { const s = Math.sin(a * 12.9898 + b * 78.233 + c * 37.719) * 43758.5453; return s - Math.floor(s); };
// si (x, y) cae dentro del poligono p
export function inPoly(p, x, y) {
  let ins = false;
  for (let i = 0, n = p.length, j = n - 2; i < n; j = i, i += 2) {
    const xi = p[i], yi = p[i + 1], xj = p[j], yj = p[j + 1];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) ins = !ins;
  }
  return ins;
}
// un proyector igual al de la vista, pero con todo subido o bajado z metros
export const lift = (P, z) => z ? { ...P, p: (x, y, zz = 0) => P.p(x, y, zz + z) } : P;
// tonos de piel de la gente
export const SKIN = [[214, 168, 130], [180, 128, 92], [140, 96, 66], [232, 196, 166]];

// sorteos con peso: uno suelto, y un sorteador que se arma una vez para muchos
export function pickW(arr, w) {
  let tot = 0; const ws = arr.map(x => (tot += w(x), tot));
  const r = Math.random() * tot;
  return arr[ws.findIndex(c => c >= r)] ?? arr[arr.length - 1];
}
export function sampler(list, w) {
  const cum = []; let t = 0;
  for (const e of list) cum.push(t += w(e));
  return () => {
    const r = Math.random() * t; let lo = 0, hi = cum.length - 1;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (cum[mid] < r) lo = mid + 1; else hi = mid; }
    return list[lo];
  };
}

// Algebra de la proyeccion: las mismas formulas que usa render.py.
// Ver docs/proyeccion.md antes de cambiar algo.
export const rad = Math.PI / 180;
// parte lineal metros del mundo -> px de imagen para cualquier rumbo h (grados): la de la vista 0 (L0)
// por una rotacion del mundo
export function linDe(L0, h) {
  const C = Math.cos(h * rad), S = Math.sin(h * rad), [a, b, c, d] = L0;
  return [a * C + c * S, b * C + d * S, -a * S + c * C, -b * S + d * C];
}
export const mul = (X, Y) => [X[0] * Y[0] + X[2] * Y[1], X[1] * Y[0] + X[3] * Y[1], X[0] * Y[2] + X[2] * Y[3], X[1] * Y[2] + X[3] * Y[3]];
export const invL = ([a, b, c, d]) => { const k = a * d - b * c; return [d / k, -b / k, -c / k, a / k]; };
export const app = (L, x, y) => [L[0] * x + L[2] * y, L[1] * x + L[3] * y];
export const fwd = (v, x, y) => { const [a, b, c, d, e, f] = v.affine; return [a * x + c * y + e, b * x + d * y + f]; };
export const det = L => Math.abs(L[0] * L[3] - L[1] * L[2]);

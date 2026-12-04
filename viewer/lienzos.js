// Los lienzos donde se dibuja y lo que depende del estilo de la pagina.
import { dpr } from "./estado.js";

export const cv = document.getElementById("map");
export const ctx = cv.getContext("2d");
export const fx = document.getElementById("fx");  // encima: resaltado, autos y gente (se repinta solo esto)
export const fctx = fx.getContext("2d");
// color de la seleccion: el acento de la ciudad, el de su piso (variable CSS --accent-rgb)
export const NEON = getComputedStyle(document.documentElement).getPropertyValue("--accent-rgb").trim() || "236, 232, 222";
// Debajo de la linea de color va un filo oscuro: el acento cambia con la ciudad (celeste en la costa, casi
// blanco en la janca) y asi se lee igual sobre un techo claro, sobre el mar o de noche. w = ancho de la linea.
export const filo = (g, w) => { g.lineWidth = w + 2.4 * dpr; g.strokeStyle = "rgba(14, 13, 19, .62)"; g.shadowBlur = 0; g.stroke(); };

// un elemento de la pagina por su id
export const $ = id => document.getElementById(id);

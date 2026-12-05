// Renderizado WebGL 2 con malla 3D de alturas (mesh.bin) y mezcla suave entre las dos vistas vecinas.
// Si no hay WebGL 2, falla la carga o falta mesh.bin, el visor cae limpiamente al Canvas 2D actual.
import { app, det, invL, mul, rad } from "./proyeccion.js";
import { ISO_S, ISO_SZ } from "./estado.js";

const MAGIC = 0x4d334c54; // "TL3M" little-endian
const VERSION = 2;

const VS_DEPTH = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPos;
uniform vec2 uZoneRel;
uniform vec4 uLin;
uniform float uIsoSZ;
uniform vec3 uDepthVec;
uniform vec4 uBounds;      // [ixMin, iyMin, spanX, spanY]
uniform vec2 uDepthBounds; // [dMin, invSpanZ]
void main() {
  vec2 rel = aPos.xy + uZoneRel;
  float ix = uLin.x * rel.x + uLin.z * rel.y;
  float iy = uLin.y * rel.x + uLin.w * rel.y - uIsoSZ * aPos.z;
  float dp = dot(uDepthVec, vec3(rel, aPos.z));
  float u = (ix - uBounds.x) * uBounds.z;
  float v = (iy - uBounds.y) * uBounds.w;
  float z01 = (dp - uDepthBounds.x) * uDepthBounds.y;
  gl_Position = vec4(u * 2.0 - 1.0, v * 2.0 - 1.0, z01 * 2.0 - 1.0, 1.0);
}`;

const FS_DEPTH = `#version 300 es
precision highp float;
void main() {}`;

const VS_3D = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec4 aNorm; // xyz en [-1,1], w = kind (0 terreno, 1 edificio, 2 arbol, 3 canto)
layout(location = 2) in vec4 aCol;  // rgb en [0,1], a = flags

uniform vec2 uZoneRel;
uniform vec2 uScreenSize;
uniform float uZoom;
uniform vec4 uLinCam;
uniform float uIsoSZCam;
uniform vec3 uDepthVecCam;
uniform vec2 uCamDepthBounds; // [dMin, invSpan]

uniform vec4 uAffA;
uniform vec2 uAffOffA;
uniform float uScaleA;
uniform vec4 uAffB;
uniform vec2 uAffOffB;
uniform float uScaleB;

uniform vec4 uLinA;
uniform float uIsoSZA;
uniform vec3 uDepthVecA;
uniform vec4 uBoundsA;
uniform vec2 uDepthBoundsA;

uniform vec4 uLinB;
uniform float uIsoSZB;
uniform vec3 uDepthVecB;
uniform vec4 uBoundsB;
uniform vec2 uDepthBoundsB;

out vec3 vNorm;
out float vKind;
out vec3 vFallback;
out vec2 vBaseA;
out vec2 vBaseB;
out vec3 vDepthPosA;
out vec3 vDepthPosB;

void main() {
  vec2 rel = aPos.xy + uZoneRel;
  vec2 scr = vec2(
    uLinCam.x * rel.x + uLinCam.z * rel.y,
    uLinCam.y * rel.x + uLinCam.w * rel.y - uIsoSZCam * aPos.z
  ) * uZoom;
  float dpCam = dot(uDepthVecCam, vec3(rel, aPos.z));
  float ndcZ = (dpCam - uCamDepthBounds.x) * uCamDepthBounds.y * 2.0 - 1.0;
  gl_Position = vec4(2.0 * scr.x / uScreenSize.x, -2.0 * scr.y / uScreenSize.y, ndcZ, 1.0);

  vNorm = aNorm.xyz;
  vKind = aNorm.w * 127.0;
  vFallback = aCol.rgb;

  float upxA = uAffA.x * aPos.x + uAffA.z * aPos.y + uAffOffA.x;
  float vpxA = uAffA.y * aPos.x + uAffA.w * aPos.y + uAffOffA.y - (uScaleA * ${ISO_SZ.toFixed(4)}) * aPos.z;
  vBaseA = vec2(upxA, vpxA) / uScaleA;

  float upxB = uAffB.x * aPos.x + uAffB.z * aPos.y + uAffOffB.x;
  float vpxB = uAffB.y * aPos.x + uAffB.w * aPos.y + uAffOffB.y - (uScaleB * ${ISO_SZ.toFixed(4)}) * aPos.z;
  vBaseB = vec2(upxB, vpxB) / uScaleB;

  float ixA = uLinA.x * rel.x + uLinA.z * rel.y;
  float iyA = uLinA.y * rel.x + uLinA.w * rel.y - uIsoSZA * aPos.z;
  float dpA = dot(uDepthVecA, vec3(rel, aPos.z));
  vDepthPosA = vec3((ixA - uBoundsA.x) * uBoundsA.z, (iyA - uBoundsA.y) * uBoundsA.w, (dpA - uDepthBoundsA.x) * uDepthBoundsA.y);

  float ixB = uLinB.x * rel.x + uLinB.z * rel.y;
  float iyB = uLinB.y * rel.x + uLinB.w * rel.y - uIsoSZB * aPos.z;
  float dpB = dot(uDepthVecB, vec3(rel, aPos.z));
  vDepthPosB = vec3((ixB - uBoundsB.x) * uBoundsB.z, (iyB - uBoundsB.y) * uBoundsB.w, (dpB - uDepthBoundsB.x) * uDepthBoundsB.y);
}`;

const FS_3D = `#version 300 es
precision highp float;

in vec3 vNorm;
in float vKind;
in vec3 vFallback;
in vec2 vBaseA;
in vec2 vBaseB;
in vec3 vDepthPosA;
in vec3 vDepthPosB;

uniform vec4 uTileInfoA; // [twBase, thBase, viewWBase, viewHBase]
uniform ivec4 uWinA;     // [col0, row0, nCols, nRows]
uniform vec2 uTileSizesA[6];
uniform sampler2D uTileA0;
uniform sampler2D uTileA1;
uniform sampler2D uTileA2;
uniform sampler2D uTileA3;
uniform sampler2D uTileA4;
uniform sampler2D uTileA5;

uniform vec4 uTileInfoB;
uniform ivec4 uWinB;
uniform vec2 uTileSizesB[6];
uniform sampler2D uTileB0;
uniform sampler2D uTileB1;
uniform sampler2D uTileB2;
uniform sampler2D uTileB3;
uniform sampler2D uTileB4;
uniform sampler2D uTileB5;

uniform sampler2D uDepthMapA;
uniform sampler2D uDepthMapB;
uniform float uDepthInvSpanA;
uniform float uDepthInvSpanB;
uniform vec3 uViewDirA;
uniform vec3 uViewDirB;
uniform vec3 uLightDir;
uniform float uBlend;
uniform int uSingleView; // 0 = mezcla A/B, 1 = solo A

out vec4 outColor;

const vec3 BG_COL = vec3(14.0, 13.0, 19.0) / 255.0;

vec4 fetchA(int slot, vec2 uv) {
  if (slot == 0) return texture(uTileA0, uv);
  if (slot == 1) return texture(uTileA1, uv);
  if (slot == 2) return texture(uTileA2, uv);
  if (slot == 3) return texture(uTileA3, uv);
  if (slot == 4) return texture(uTileA4, uv);
  return texture(uTileA5, uv);
}

vec4 fetchB(int slot, vec2 uv) {
  if (slot == 0) return texture(uTileB0, uv);
  if (slot == 1) return texture(uTileB1, uv);
  if (slot == 2) return texture(uTileB2, uv);
  if (slot == 3) return texture(uTileB3, uv);
  if (slot == 4) return texture(uTileB4, uv);
  return texture(uTileB5, uv);
}

bool isBg(vec3 c) {
  return length(c - BG_COL) < 0.02;
}

vec3 sampleA(out bool ok) {
  ok = false;
  if (vBaseA.x < 0.0 || vBaseA.y < 0.0 || vBaseA.x >= uTileInfoA.z || vBaseA.y >= uTileInfoA.w) return vec3(0.0);
  int ci = clamp(int(floor(vBaseA.x / uTileInfoA.x)), uWinA.x, uWinA.x + uWinA.z - 1);
  int ri = clamp(int(floor(vBaseA.y / uTileInfoA.y)), uWinA.y, uWinA.y + uWinA.w - 1);
  int slot = (ri - uWinA.y) * uWinA.z + (ci - uWinA.x);
  if (slot < 0 || slot >= 6) return vec3(0.0);
  vec2 sz = uTileSizesA[slot];
  if (sz.x < 0.5) return vec3(0.0);
  vec2 local = vBaseA - vec2(float(ci) * uTileInfoA.x, float(ri) * uTileInfoA.y);
  vec2 uv = clamp(local / sz, vec2(0.5) / sz, (sz - 0.5) / sz);
  vec3 c = fetchA(slot, uv).rgb;
  if (isBg(c)) return vec3(0.0);
  ok = true;
  return c;
}

vec3 sampleB(out bool ok) {
  ok = false;
  if (vBaseB.x < 0.0 || vBaseB.y < 0.0 || vBaseB.x >= uTileInfoB.z || vBaseB.y >= uTileInfoB.w) return vec3(0.0);
  int ci = clamp(int(floor(vBaseB.x / uTileInfoB.x)), uWinB.x, uWinB.x + uWinB.z - 1);
  int ri = clamp(int(floor(vBaseB.y / uTileInfoB.y)), uWinB.y, uWinB.y + uWinB.w - 1);
  int slot = (ri - uWinB.y) * uWinB.z + (ci - uWinB.x);
  if (slot < 0 || slot >= 6) return vec3(0.0);
  vec2 sz = uTileSizesB[slot];
  if (sz.x < 0.5) return vec3(0.0);
  vec2 local = vBaseB - vec2(float(ci) * uTileInfoB.x, float(ri) * uTileInfoB.y);
  vec2 uv = clamp(local / sz, vec2(0.5) / sz, (sz - 0.5) / sz);
  vec3 c = fetchB(slot, uv).rgb;
  if (isBg(c)) return vec3(0.0);
  ok = true;
  return c;
}

float visTest(sampler2D dmap, vec3 dpos, float cosAng, float invSpan, bool isTree) {
  if (!isTree && cosAng <= 0.01) return 0.0;
  if (dpos.x < 0.0 || dpos.x > 1.0 || dpos.y < 0.0 || dpos.y > 1.0) return isTree ? 1.0 : smoothstep(0.01, 0.15, cosAng);
  float stored = texture(dmap, dpos.xy).r;
  float biasMeters = (isTree ? 2.8 : 1.35) + 1.4 * (1.0 - clamp(cosAng, 0.0, 1.0));
  float diff = (dpos.z - stored) / max(invSpan, 1e-6);
  float vis = 1.0 - smoothstep(biasMeters * 0.8, biasMeters * 1.3, diff);
  float angW = isTree ? smoothstep(-0.15, 0.20, cosAng) : smoothstep(0.01, 0.18, cosAng);
  return vis * angW;
}

void main() {
  vec3 N = normalize(vNorm);
  bool isTree = vKind > 1.5 && vKind < 2.5;

  if (uSingleView == 1) {
    bool okA;
    vec3 colA = sampleA(okA);
    if (!okA) {
      if (isTree) discard;
      float sun = clamp(dot(N, uLightDir) * 0.35 + 0.78, 0.55, 1.1);
      outColor = vec4(vFallback * sun, 1.0);
      return;
    }
    outColor = vec4(colA, 1.0);
    return;
  }

  float cosA = dot(N, uViewDirA);
  float cosB = dot(N, uViewDirB);
  float wA = (1.0 - uBlend) * visTest(uDepthMapA, vDepthPosA, cosA, uDepthInvSpanA, isTree);
  float wB = uBlend * visTest(uDepthMapB, vDepthPosB, cosB, uDepthInvSpanB, isTree);

  bool okA = false, okB = false;
  vec3 colA = (wA > 1e-4) ? sampleA(okA) : vec3(0.0);
  vec3 colB = (wB > 1e-4) ? sampleB(okB) : vec3(0.0);
  if (!okA) wA = 0.0;
  if (!okB) wB = 0.0;

  float wSum = wA + wB;
  if (wSum > 1e-4) {
    outColor = vec4((colA * wA + colB * wB) / wSum, 1.0);
    return;
  }

  if (isTree) {
    bool anyA = false, anyB = false;
    sampleA(anyA); sampleB(anyB);
    if (!anyA && !anyB) discard;
    float sunT = clamp(dot(N, uLightDir) * 0.35 + 0.78, 0.55, 1.1);
    outColor = vec4(vFallback * sunT, 1.0);
    return;
  }
  // Ninguna de las dos vistas veia este fragmento sin oclusion: usar color de vertice sombreado
  // evita estirar fachadas de edificios cercanos sobre patios o veredas recien descubiertas.
  float sun = clamp(dot(N, uLightDir) * 0.35 + 0.78, 0.55, 1.1);
  outColor = vec4(vFallback * sun, 1.0);
}`;

const VS_QUAD = `#version 300 es
precision highp float;
layout(location = 0) in vec2 aQuad;
uniform vec4 uRect; // [x0, y0, x1, y1] en px de lienzo (arriba=0)
uniform vec2 uScreenSize;
out vec2 vUv;
void main() {
  vUv = aQuad;
  float px = mix(uRect.x, uRect.z, aQuad.x);
  float py = mix(uRect.y, uRect.w, aQuad.y);
  gl_Position = vec4(px / uScreenSize.x * 2.0 - 1.0, 1.0 - py / uScreenSize.y * 2.0, 0.0, 1.0);
}`;

const FS_QUAD = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uTex;
uniform float uDiscardBg;
out vec4 outColor;
const vec3 BG_COL = vec3(14.0, 13.0, 19.0) / 255.0;
void main() {
  vec4 c = texture(uTex, vUv);
  if (uDiscardBg > 0.5 && length(c.rgb - BG_COL) < 0.015) discard;
  outColor = vec4(c.rgb, 1.0);
}`;

function compileShader(gl, type, src) {
  const s = gl.createShader(type);
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
    const info = gl.getShaderInfoLog(s);
    gl.deleteShader(s);
    throw new Error("Shader WebGL 2: " + info);
  }
  return s;
}

function createProgram(gl, vsSrc, fsSrc) {
  const p = gl.createProgram();
  const vs = compileShader(gl, gl.VERTEX_SHADER, vsSrc);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, fsSrc);
  gl.attachShader(p, vs);
  gl.attachShader(p, fs);
  gl.linkProgram(p);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
    const info = gl.getProgramInfoLog(p);
    gl.deleteProgram(p);
    throw new Error("Link WebGL 2: " + info);
  }
  return p;
}

function viewDirVec(hDeg) {
  const C = Math.cos(hDeg * rad), S = Math.sin(hDeg * rad);
  const dx = -(C + S), dy = S - C, dz = ISO_S / ISO_SZ;
  const L = Math.hypot(dx, dy, dz);
  return [dx / L, dy / L, dz / L];
}

function depthVec(hDeg) {
  const C = Math.cos(hDeg * rad), S = Math.sin(hDeg * rad);
  return [C + S, C - S, -ISO_S / ISO_SZ];
}

let st = null; // estado singleton del motor WebGL 2

async function fetchMesh(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${r.status} en ${url}`);
  const buf = await r.arrayBuffer();
  if (buf.byteLength < 16) throw new Error("mesh.bin truncado");
  const dv = new DataView(buf);
  const magic = dv.getUint32(0, true);
  const ver = dv.getUint32(4, true);
  const flags = dv.getUint32(8, true);
  if (magic !== MAGIC || ver !== VERSION) throw new Error(`mesh.bin formato invalido (${magic.toString(16)}, v${ver})`);
  let payload = buf.slice(16);
  if (flags & 1) {
    if (typeof DecompressionStream !== "function") throw new Error("sin DecompressionStream");
    const ds = new DecompressionStream("deflate");
    payload = await new Response(new Blob([payload]).stream().pipeThrough(ds)).arrayBuffer();
  }
  const pdv = new DataView(payload);
  const ox = pdv.getFloat64(0, true);
  const oy = pdv.getFloat64(8, true);
  const nChunks = pdv.getUint32(16, true);
  const chunks = [];
  let off = 24;
  for (let i = 0; i < nChunks; i++) {
    const bbox = [
      pdv.getFloat32(off, true), pdv.getFloat32(off + 4, true), pdv.getFloat32(off + 8, true),
      pdv.getFloat32(off + 12, true), pdv.getFloat32(off + 16, true), pdv.getFloat32(off + 20, true),
    ];
    const vOff = pdv.getUint32(off + 24, true);
    const vCnt = pdv.getUint32(off + 28, true);
    const iOff = pdv.getUint32(off + 32, true);
    const iCnt = pdv.getUint32(off + 36, true);
    chunks.push({ bbox, vOff, vCnt, iOff, iCnt });
    off += 48;
  }
  return { ox, oy, payload, chunks };
}

function uploadZoneMeshAsync(gl, zone, parsed, onDone) {
  const { ox, oy, payload, chunks } = parsed;
  const viewsList = zone.viewsList;
  let idx = 0;

  function step() {
    if (!st || st.lost) return;
    const t0 = performance.now();
    while (idx < chunks.length) {
      const ch = chunks[idx++];
      const vao = gl.createVertexArray();
      gl.bindVertexArray(vao);
      const vbo = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
      gl.bufferData(gl.ARRAY_BUFFER, new Uint8Array(payload, ch.vOff, ch.vCnt * 20), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 20, 0);
      gl.enableVertexAttribArray(1);
      gl.vertexAttribPointer(1, 4, gl.BYTE, true, 20, 12);
      gl.enableVertexAttribArray(2);
      gl.vertexAttribPointer(2, 4, gl.UNSIGNED_BYTE, true, 20, 16);

      const ibo = gl.createBuffer();
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(payload, ch.iOff, ch.iCnt), gl.STATIC_DRAW);
      gl.bindVertexArray(null);

      ch.vao = vao;
      ch.vbo = vbo;
      ch.ibo = ibo;
      // precalcular ventana de tiles [col0, row0, nCols, nRows] para cada una de las 8 vistas de esta zona
      ch.winByHeading = new Map();
      const [x0, y0, z0, x1, y1, z1] = ch.bbox;
      for (const v of viewsList) {
        const [a, b, c, d, e, f] = v.affine, sz = v.scale * ISO_SZ;
        let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
        for (const x of [x0, x1]) for (const y of [y0, y1]) {
          const up = a * x + c * y + e;
          if (up < u0) u0 = up; if (up > u1) u1 = up;
          for (const z of [z0, z1]) {
            const vp = b * x + d * y + f - sz * z;
            if (vp < v0) v0 = vp; if (vp > v1) v1 = vp;
          }
        }
        const tw = v.tile_w, th = v.tile_h, g = v.grid;
        const c0 = Math.max(0, Math.min(g - 1, Math.floor(u0 / tw)));
        const c1 = Math.max(0, Math.min(g - 1, Math.floor(u1 / tw)));
        const r0 = Math.max(0, Math.min(g - 1, Math.floor(v0 / th)));
        const r1 = Math.max(0, Math.min(g - 1, Math.floor(v1 / th)));
        ch.winByHeading.set(v.heading, [c0, r0, c1 - c0 + 1, r1 - r0 + 1]);
      }
      if (idx < chunks.length && performance.now() - t0 >= 4) {
        setTimeout(step, 0);
        return;
      }
    }
    zone.ox = ox;
    zone.oy = oy;
    zone.chunks = chunks;
    zone.ready = true;
    onDone?.(zone.slug);
  }
  step();
}

// Subir un cuadro desde su <img> cuesta 7-30 ms en el hilo principal: ahi mismo se vuelve a decodificar y se
// convierte. Desde un ImageBitmap ya decodificado son 2-4 ms. Asi que el cuadro se pide primero como bitmap
// (st.bmp: "pend" mientras llega, el bitmap cuando esta, "fail" si no se pudo) y se sube cuando esta listo.
// El bitmap sale del archivo (un Blob, que el navegador ya tiene en cache), no del <img>: createImageBitmap(img)
// hace todo el trabajo en el hilo principal (12 ms por cuadro, medido) y con un Blob decodifica fuera de el.
// Con premultiplyAlpha "none" da los mismos pixeles que la subida directa con UNPACK_PREMULTIPLY_ALPHA_WEBGL en
// false. A lo mas BMP_MAX a la vez: cada uno pesa ~3.7 MB. Si falla, "fail": getTileTex sube desde el <img>
const BMP_OK = typeof createImageBitmap === "function" && typeof fetch === "function", BMP_MAX = 12;
function pedirBitmap(img) {
  const s = st.bmp.get(img);
  if (s) return s;
  // ya hay bastantes en camino: se pide en la vuelta siguiente. Los "fail" no cuentan (no pesan, y se quedan
  // hasta que el cuadro se sube o se suelta: contados, doce fallos seguidos dejaban de pedir bitmaps)
  let vivos = 0;
  for (const b of st.bmp.values()) if (b !== "fail") vivos++;
  if (vivos >= BMP_MAX) return "pend";
  st.bmp.set(img, "pend");
  const url = img.src, vale = () => st && !st.lost && st.bmp.get(img) === "pend" && img.src === url;
  const falla = () => { if (vale()) st.bmp.set(img, "fail"); };
  fetch(url, { cache: "force-cache", mode: img.crossOrigin === null ? "same-origin" : "cors",
               credentials: img.crossOrigin === "use-credentials" ? "include" : "same-origin" })
    .then(r => r.ok ? r.blob() : Promise.reject(r.status))
    .then(bl => createImageBitmap(bl, { premultiplyAlpha: "none" }))
    .then(b => {
      if (!vale()) { b.close(); return; }  // se solto o ya se subio directo
      st.bmp.set(img, b);
    }, falla);
  return "pend";
}
function soltarBitmap(img) {
  const b = st.bmp.get(img);
  if (b === undefined) return;
  st.bmp.delete(img);
  if (typeof b === "object") b.close();
}

// La textura de un cuadro. Con `sync` (lo de siempre) se sube ya, desde el bitmap si esta o desde la imagen. Sin
// `sync` solo se sube si el bitmap ya llego; si no, se pide y devuelve null: el cuadro entra unos cuadros despues
function getTileTex(gl, img, sync = true) {
  if (!st || !img || !img.complete || !img.naturalWidth) return null;
  let rec = st.texMap.get(img);
  if (rec) return rec;
  let src = img;
  if (BMP_OK) {
    const b = sync ? st.bmp.get(img) : pedirBitmap(img);
    if (b && typeof b === "object") src = b;
    else if (!sync && b !== "fail") return null;
  }
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, src);
  soltarBitmap(img);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.bindTexture(gl.TEXTURE_2D, null);
  rec = { tex, w: img.naturalWidth, h: img.naturalHeight };
  st.texMap.set(img, rec);
  return rec;
}

// sube a la GPU las texturas de los cuadros ya bajados de v, a lo mas `max` (2-4 ms cada una desde su bitmap);
// devuelve cuantas subio, o -1 si no subio ninguna pero quedan bitmaps en camino (hay que volver a llamar).
// Con max 0 solo pide la malla de la zona, que es barato
export function warmTileTex(v, max = Infinity) {
  if (!webglDisponible() || !v || !v.imgs) return 0;
  const ze = st.zoneMap.get(v);
  if (ze) ensureZoneMesh(ze);
  let n = 0, pend = 0;
  for (const e of v.imgs) {
    if (n >= max) break;
    if (e.ready !== false && e.img && e.img.complete && e.img.naturalWidth && !st.texMap.has(e.img)) {
      if (getTileTex(st.gl, e.img, false)) n++; else pend++;
    }
  }
  return n || (pend ? -1 : 0);
}

// Los cuadros de la vista v (principal o de zona) que render3d va a pedir con la camara al rumbo h: los de las
// ventanas de los trozos de malla a la vista, que se salen de la pantalla (y de lo que baja loadView). Sirve para
// bajarlos y calentarlos antes de girar, y para que tidy() no los suelte
export function tilesGiro3d(view, dpr, h, v) {
  if (!webglDisponible() || !v) return [];
  const zone = st.zoneMap.get(v), cvW = st.canvas.width, cvH = st.canvas.height;
  if (!zone || !zone.ready || !cvW || !cvH) return [];
  const Lcam = st.lin(h), zoom = view.z * dpr, sz = viewsScale() * ISO_SZ;
  const out = [], visto = new Set(), g = Math.max(16, v.grid || 16);
  for (const ch of zone.chunks) {
    const win = ch.winByHeading.get(v.heading);
    if (!win || !chunkVisibleInCam(ch.bbox, view, Lcam, zoom, cvW * 0.5 + 8, cvH * 0.5 + 8, sz)) continue;
    const [c0, r0, nc, nr] = win;
    let idx = 0;
    for (let r = r0; r < r0 + nr && idx < 6; r++) {
      for (let c = c0; c < c0 + nc && idx < 6; c++, idx++) {
        if (!visto.has(r * g + c)) { visto.add(r * g + c); out.push([r, c]); }
      }
    }
  }
  return out;
}

export function dropTileTex(img) {
  if (!st || !img) return;
  soltarBitmap(img);
  const rec = st.texMap.get(img);
  if (!rec) return;
  st.texMap.delete(img);
  if (!st.lost) st.gl.deleteTexture(rec.tex);
}

function makeDepthFbo(gl, size) {
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, size, size, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.NONE);
  const fbo = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, tex, 0);
  gl.drawBuffers([gl.NONE]);
  gl.readBuffer(gl.NONE);
  const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.bindTexture(gl.TEXTURE_2D, null);
  if (!ok) {
    gl.deleteFramebuffer(fbo);
    gl.deleteTexture(tex);
    return null;
  }
  return { fbo, tex, size };
}

export function setGiro3dSize(w, h) {
  if (!st || st.lost) return;
  const cw = Math.max(1, w | 0), ch = Math.max(1, h | 0);
  if (st.canvas.width !== cw || st.canvas.height !== ch) {
    st.canvas.width = cw;
    st.canvas.height = ch;
  }
}

export function iniciarGiro3d({ m, BASE, BUCKET, lin, views, zonas, onLoad, onLost }) {
  const params = new URLSearchParams(location.search);
  if (params.has("sinwebgl") || params.has("2d") || !m.mesh) return false;
  const canvas = document.createElement("canvas");
  const gl = canvas.getContext("webgl2", { alpha: true, antialias: false, depth: true, preserveDrawingBuffer: true });
  if (!gl) return false;

  let progDepth, prog3d, progQuad;
  try {
    progDepth = createProgram(gl, VS_DEPTH, FS_DEPTH);
    prog3d = createProgram(gl, VS_3D, FS_3D);
    progQuad = createProgram(gl, VS_QUAD, FS_QUAD);
  } catch (e) {
    console.error("WebGL 2 shaders", e);
    return false;
  }

  const depthSize = Math.min(2048, gl.getParameter(gl.MAX_TEXTURE_SIZE) || 1024);
  const depthA = makeDepthFbo(gl, depthSize);
  const depthB = makeDepthFbo(gl, depthSize);
  if (!depthA || !depthB) {
    console.error("WebGL 2 depth FBO no disponible");
    return false;
  }

  // sampler objects para cambiar NEAREST vs LINEAR en la vista quieta sin tocar texturas
  const smpLinear = gl.createSampler();
  gl.samplerParameteri(smpLinear, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.samplerParameteri(smpLinear, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.samplerParameteri(smpLinear, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.samplerParameteri(smpLinear, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

  const smpNearest = gl.createSampler();
  gl.samplerParameteri(smpNearest, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.samplerParameteri(smpNearest, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.samplerParameteri(smpNearest, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.samplerParameteri(smpNearest, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

  const quadVao = gl.createVertexArray();
  gl.bindVertexArray(quadVao);
  const quadVbo = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, quadVbo);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.bindVertexArray(null);

  // textura vacia 1x1 para unidades sin usar
  const dummyTex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, dummyTex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 0]));
  gl.bindTexture(gl.TEXTURE_2D, null);

  const locDepth = {
    uZoneRel: gl.getUniformLocation(progDepth, "uZoneRel"),
    uLin: gl.getUniformLocation(progDepth, "uLin"),
    uIsoSZ: gl.getUniformLocation(progDepth, "uIsoSZ"),
    uDepthVec: gl.getUniformLocation(progDepth, "uDepthVec"),
    uBounds: gl.getUniformLocation(progDepth, "uBounds"),
    uDepthBounds: gl.getUniformLocation(progDepth, "uDepthBounds"),
  };

  const loc3d = {
    uZoneRel: gl.getUniformLocation(prog3d, "uZoneRel"),
    uScreenSize: gl.getUniformLocation(prog3d, "uScreenSize"),
    uZoom: gl.getUniformLocation(prog3d, "uZoom"),
    uLinCam: gl.getUniformLocation(prog3d, "uLinCam"),
    uIsoSZCam: gl.getUniformLocation(prog3d, "uIsoSZCam"),
    uDepthVecCam: gl.getUniformLocation(prog3d, "uDepthVecCam"),
    uCamDepthBounds: gl.getUniformLocation(prog3d, "uCamDepthBounds"),
    uAffA: gl.getUniformLocation(prog3d, "uAffA"),
    uAffOffA: gl.getUniformLocation(prog3d, "uAffOffA"),
    uScaleA: gl.getUniformLocation(prog3d, "uScaleA"),
    uTileInfoA: gl.getUniformLocation(prog3d, "uTileInfoA"),
    uWinA: gl.getUniformLocation(prog3d, "uWinA"),
    uTileSizesA: Array.from({ length: 6 }, (_, i) => gl.getUniformLocation(prog3d, `uTileSizesA[${i}]`)),
    uTileA: Array.from({ length: 6 }, (_, i) => gl.getUniformLocation(prog3d, `uTileA${i}`)),
    uAffB: gl.getUniformLocation(prog3d, "uAffB"),
    uAffOffB: gl.getUniformLocation(prog3d, "uAffOffB"),
    uScaleB: gl.getUniformLocation(prog3d, "uScaleB"),
    uTileInfoB: gl.getUniformLocation(prog3d, "uTileInfoB"),
    uWinB: gl.getUniformLocation(prog3d, "uWinB"),
    uTileSizesB: Array.from({ length: 6 }, (_, i) => gl.getUniformLocation(prog3d, `uTileSizesB[${i}]`)),
    uTileB: Array.from({ length: 6 }, (_, i) => gl.getUniformLocation(prog3d, `uTileB${i}`)),
    uLinA: gl.getUniformLocation(prog3d, "uLinA"),
    uIsoSZA: gl.getUniformLocation(prog3d, "uIsoSZA"),
    uDepthVecA: gl.getUniformLocation(prog3d, "uDepthVecA"),
    uBoundsA: gl.getUniformLocation(prog3d, "uBoundsA"),
    uDepthBoundsA: gl.getUniformLocation(prog3d, "uDepthBoundsA"),
    uLinB: gl.getUniformLocation(prog3d, "uLinB"),
    uIsoSZB: gl.getUniformLocation(prog3d, "uIsoSZB"),
    uDepthVecB: gl.getUniformLocation(prog3d, "uDepthVecB"),
    uBoundsB: gl.getUniformLocation(prog3d, "uBoundsB"),
    uDepthBoundsB: gl.getUniformLocation(prog3d, "uDepthBoundsB"),
    uDepthMapA: gl.getUniformLocation(prog3d, "uDepthMapA"),
    uDepthMapB: gl.getUniformLocation(prog3d, "uDepthMapB"),
    uDepthInvSpanA: gl.getUniformLocation(prog3d, "uDepthInvSpanA"),
    uDepthInvSpanB: gl.getUniformLocation(prog3d, "uDepthInvSpanB"),
    uViewDirA: gl.getUniformLocation(prog3d, "uViewDirA"),
    uViewDirB: gl.getUniformLocation(prog3d, "uViewDirB"),
    uLightDir: gl.getUniformLocation(prog3d, "uLightDir"),
    uBlend: gl.getUniformLocation(prog3d, "uBlend"),
    uSingleView: gl.getUniformLocation(prog3d, "uSingleView"),
  };

  const locQuad = {
    uRect: gl.getUniformLocation(progQuad, "uRect"),
    uScreenSize: gl.getUniformLocation(progQuad, "uScreenSize"),
    uTex: gl.getUniformLocation(progQuad, "uTex"),
    uDiscardBg: gl.getUniformLocation(progQuad, "uDiscardBg"),
  };

  // normalizar direccion de la luz (hacia el sol: (-0.35, 0.55, 0.7))
  const ll = Math.hypot(-0.35, 0.55, 0.7);
  const lightDir = [-0.35 / ll, 0.55 / ll, 0.7 / ll];

  // registrar zonas (miraflores + zonas secundarias) con sus vistas y su mesh.bin
  const zoneMap = new Map(); // viewObj (main) -> zoneEntry
  const zoneEntries = [];
  const mkZone = (slug, dir, build, meta, viewsList) => {
    const zBbox = viewsList[0]?.bbox || null;
    const entry = {
      slug, dir, build, meta, viewsList,
      byHeading: new Map(viewsList.map(v => [v.heading, v])),
      ready: false, loading: false, failed: false, chunks: [], ox: 0, oy: 0,
      worldBox: null,
    };
    if (zBbox) {
      // caja aproximada en metros para descarte rapido
      // se reemplaza con las cajas exactas de chunks al cargar mesh.bin
    }
    for (const v of viewsList) zoneMap.set(v, entry);
    zoneEntries.push(entry);
    return entry;
  };

  if (m.mesh) mkZone("miraflores", "", m.build, m.mesh, views);
  for (const z of zonas) {
    if (z.mesh) mkZone(z.slug, z.dir, z.build, z.mesh, [...z.zv.values()]);
  }

  st = {
    canvas, gl, lin, views, BASE, BUCKET, onLoad,
    progDepth, prog3d, progQuad,
    locDepth, loc3d, locQuad,
    depthA, depthB, smpLinear, smpNearest, quadVao, dummyTex,
    lightDir,
    texMap: new Map(), bmp: new Map(), tSubir: 0,
    zoneMap, zoneEntries,
    enabled: true, lost: false,
  };

  canvas.addEventListener("webglcontextlost", e => {
    e.preventDefault();
    st.lost = true;
    onLost?.();
  });

  // Precargar solo la zona principal tras el primer pintado; las demas zonas se cargan bajo demanda al acercarse.
  if (zoneEntries[0]) setTimeout(() => ensureZoneMesh(zoneEntries[0]), 120);

  return true;
}

function ensureZoneMesh(ze) {
  if (!st || st.lost || !ze || ze.ready || ze.loading || ze.failed) return;
  ze.loading = true;
  const url = ze.meta.blob ? st.BUCKET + ze.meta.blob : `${st.BASE}${ze.dir}${ze.meta.file}?b=${ze.meta.build}`;
  fetchMesh(url).then(parsed => {
    if (!st || st.lost) return;
    uploadZoneMeshAsync(st.gl, ze, parsed, slug => st?.onLoad?.(slug));
  }).catch(err => {
    console.error("malla 3D " + ze.slug, err);
    ze.failed = true;
  });
}

export function setWebGLActivado(on) {
  if (st) st.enabled = !!on;
}

export function webglDisponible() {
  return !!st && !st.lost && st.enabled;
}

// Listo para dibujar 3D: todas las zonas visibles sobre la vista actual tienen mesh.bin cargado.
export function giro3dListo(v, zonasVis = []) {
  if (!webglDisponible()) return false;
  const check = [v, ...zonasVis];
  let any = false;
  for (const vo of check) {
    if (!vo) continue;
    const ze = st.zoneMap.get(vo);
    if (!ze) return false;
    if (!ze.ready) { ensureZoneMesh(ze); return false; }
    any = true;
  }
  return any;
}

function visibleScreenWorldBox(view, h, w, hh) {
  const L = st.lin(h).map(x => x * view.z), Li = invL(L);
  // incluir margen en z para edificios altos y acantilado (-70..160 m)
  const w2 = w / 2, h2 = hh / 2;
  const dzTop = 160 * ISO_SZ * view.z * (viewsScale()), dzBot = -70 * ISO_SZ * view.z * (viewsScale());
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [sx, sy] of [[-w2, -h2 - dzBot], [w2, -h2 - dzBot], [-w2, h2 - dzTop], [w2, h2 - dzTop]]) {
    const [dx, dy] = app(Li, sx, sy);
    const wx = view.wx + dx, wy = view.wy + dy;
    if (wx < x0) x0 = wx; if (wx > x1) x1 = wx;
    if (wy < y0) y0 = wy; if (wy > y1) y1 = wy;
  }
  return [x0 - 40, y0 - 40, x1 + 40, y1 + 40];
}

function viewsScale() {
  return st?.views?.[0]?.scale || Math.sqrt(det(st.lin(0))) / ISO_S;
}

function chunkVisibleInCam(bbox, view, Lcam, zoom, w2, h2, sz) {
  const [x0, y0, z0, x1, y1, z1] = bbox;
  let sx0 = Infinity, sy0 = Infinity, sx1 = -Infinity, sy1 = -Infinity;
  for (const x of [x0, x1]) for (const y of [y0, y1]) {
    const rx = x - view.wx, ry = y - view.wy;
    const ux = (Lcam[0] * rx + Lcam[2] * ry) * zoom;
    if (ux < sx0) sx0 = ux; if (ux > sx1) sx1 = ux;
    for (const z of [z0, z1]) {
      const uy = (Lcam[1] * rx + Lcam[3] * ry - sz * z) * zoom;
      if (uy < sy0) sy0 = uy; if (uy > sy1) sy1 = uy;
    }
  }
  return sx1 >= -w2 && sx0 <= w2 && sy1 >= -h2 && sy0 <= h2;
}

function computeViewBounds(chunksByZone, view, hDeg) {
  const L = st.lin(hDeg), sz = viewsScale() * ISO_SZ, dv = depthVec(hDeg);
  let ix0 = Infinity, iy0 = Infinity, ix1 = -Infinity, iy1 = -Infinity;
  let d0 = Infinity, d1 = -Infinity;
  for (const { chunks } of chunksByZone) {
    for (const ch of chunks) {
      const [x0, y0, z0, x1, y1, z1] = ch.bbox;
      for (const x of [x0, x1]) for (const y of [y0, y1]) {
        const rx = x - view.wx, ry = y - view.wy;
        const ix = L[0] * rx + L[2] * ry;
        if (ix < ix0) ix0 = ix; if (ix > ix1) ix1 = ix;
        for (const z of [z0, z1]) {
          const iy = L[1] * rx + L[3] * ry - sz * z;
          if (iy < iy0) iy0 = iy; if (iy > iy1) iy1 = iy;
          const dp = dv[0] * rx + dv[1] * ry + dv[2] * z;
          if (dp < d0) d0 = dp; if (dp > d1) d1 = dp;
        }
      }
    }
  }
  const padXY = 12;
  ix0 -= padXY; iy0 -= padXY; ix1 += padXY; iy1 += padXY;
  d0 -= 15; d1 += 15;
  return {
    L, sz, dv,
    bounds: [ix0, iy0, 1.0 / Math.max(1.0, ix1 - ix0), 1.0 / Math.max(1.0, iy1 - iy0)],
    depthBounds: [d0, 1.0 / Math.max(1.0, d1 - d0)],
    ix0, iy0, ix1, iy1,
  };
}

function renderDepthPass(gl, fboObj, info, zonesChunks, view) {
  gl.bindFramebuffer(gl.FRAMEBUFFER, fboObj.fbo);
  gl.viewport(0, 0, fboObj.size, fboObj.size);
  gl.enable(gl.DEPTH_TEST);
  gl.depthFunc(gl.LEQUAL);
  gl.depthMask(true);
  gl.colorMask(false, false, false, false);
  gl.clearDepth(1.0);
  gl.clear(gl.DEPTH_BUFFER_BIT);

  gl.useProgram(st.progDepth);
  gl.uniform4fv(st.locDepth.uLin, info.L);
  gl.uniform1f(st.locDepth.uIsoSZ, info.sz);
  gl.uniform3fv(st.locDepth.uDepthVec, info.dv);
  gl.uniform4fv(st.locDepth.uBounds, info.bounds);
  gl.uniform2fv(st.locDepth.uDepthBounds, info.depthBounds);

  for (const { zone, chunks } of zonesChunks) {
    gl.uniform2f(st.locDepth.uZoneRel, zone.ox - view.wx, zone.oy - view.wy);
    for (const ch of chunks) {
      gl.bindVertexArray(ch.vao);
      gl.drawElements(gl.TRIANGLES, ch.iCnt, gl.UNSIGNED_SHORT, 0);
    }
  }
  gl.bindVertexArray(null);
  gl.colorMask(true, true, true, true);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
}

const SUBIR_MS = 5;
function bindTileSlots(gl, viewObj, win, baseUnit, texLocs, sizeLocs, ensureTile) {
  const [c0, r0, nc, nr] = win;
  const g = Math.max(16, viewObj.grid || 16);
  const imgByPos = new Map();
  for (const e of viewObj.imgs || []) {
    if (e.ready !== false && e.img && e.img.complete && e.img.naturalWidth) {
      imgByPos.set(e.row * g + e.col, e.img);
    }
  }
  let idx = 0;
  for (let r = r0; r < r0 + nr; r++) {
    for (let c = c0; c < c0 + nc; c++) {
      if (idx >= 6) break;
      const img = imgByPos.get(r * g + c);
      if (!img && ensureTile) ensureTile(viewObj, r, c);
      // Las texturas que falten se suben aqui de a pocas (SUBIR_MS por cuadro) y sin decodificar en el hilo
      // principal: antes subian todas juntas en el cuadro en que hacian falta (10-30 ms cada una) y el giro se
      // trababa. Mientras llega una, el shader pinta ese pedazo con la otra vista
      let rec = img ? st.texMap.get(img) : null;
      if (img && !rec) {
        if (st.tSubir < SUBIR_MS) {
          const t0 = performance.now();
          rec = getTileTex(gl, img, false);
          if (rec) st.tSubir += performance.now() - t0;
        } else if (BMP_OK) pedirBitmap(img);
      }
      gl.activeTexture(gl.TEXTURE0 + baseUnit + idx);
      if (rec) {
        gl.bindTexture(gl.TEXTURE_2D, rec.tex);
        gl.bindSampler(baseUnit + idx, st.smpLinear);
        gl.uniform2f(sizeLocs[idx], rec.w, rec.h);
      } else {
        gl.bindTexture(gl.TEXTURE_2D, st.dummyTex);
        gl.uniform2f(sizeLocs[idx], 0, 0);
      }
      gl.uniform1i(texLocs[idx], baseUnit + idx);
      idx++;
    }
  }
  for (; idx < 6; idx++) {
    gl.activeTexture(gl.TEXTURE0 + baseUnit + idx);
    gl.bindTexture(gl.TEXTURE_2D, st.dummyTex);
    gl.uniform2f(sizeLocs[idx], 0, 0);
    gl.uniform1i(texLocs[idx], baseUnit + idx);
  }
}

// Renderiza la escena 3D mezclando vA y vB al rumbo continuo `h`.
export function render3d(view, h, dpr, vA, vB, tBlend, zonasVisA, zonasVisB, ensureTile = null) {
  if (!st || st.lost) return null;
  const gl = st.gl, cvW = st.canvas.width, cvH = st.canvas.height;
  if (!cvW || !cvH) return null;
  st.tSubir = 0;

  // juntar zonas visibles en esta vista
  const activeZones = new Set();
  if (st.zoneEntries[0]) activeZones.add(st.zoneEntries[0]);
  for (const zv of [...zonasVisA, ...zonasVisB]) {
    const ze = st.zoneMap.get(zv);
    if (ze) activeZones.add(ze);
  }

  const Lcam = st.lin(h);
  const zoom = view.z * dpr;
  const szCam = viewsScale() * ISO_SZ;
  const w2 = cvW * 0.5, h2 = cvH * 0.5;
  const dvCam = depthVec(h);

  // chunks visibles para la camara principal
  const camZones = [];
  let camD0 = Infinity, camD1 = -Infinity;
  for (const zone of activeZones) {
    if (!zone.ready) return null;
    const vis = [];
    for (const ch of zone.chunks) {
      if (!chunkVisibleInCam(ch.bbox, view, Lcam, zoom, w2 + 8, h2 + 8, szCam)) continue;
      vis.push(ch);
      const [x0, y0, z0, x1, y1, z1] = ch.bbox;
      for (const x of [x0, x1]) for (const y of [y0, y1]) for (const z of [z0, z1]) {
        const dp = dvCam[0] * (x - view.wx) + dvCam[1] * (y - view.wy) + dvCam[2] * z;
        if (dp < camD0) camD0 = dp; if (dp > camD1) camD1 = dp;
      }
    }
    if (vis.length) camZones.push({ zone, chunks: vis });
  }

  if (!camZones.length) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, cvW, cvH);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    return st.canvas;
  }

  camD0 -= 15; camD1 += 15;
  const singleView = (vA === vB || tBlend <= 1e-4) ? 1 : 0;

  // incluir tambien chunks vecinos que podrian ocluir desde el angulo de A o B (un poco mas ancho que pantalla)
  const padW2 = w2 + 180 * zoom, padH2 = h2 + 220 * zoom;
  const occZones = [];
  for (const { zone } of camZones) {
    const vis = zone.chunks.filter(ch => chunkVisibleInCam(ch.bbox, view, Lcam, zoom, padW2, padH2, szCam));
    if (vis.length) occZones.push({ zone, chunks: vis });
  }

  const infoA = computeViewBounds(camZones, view, vA.heading);
  const infoB = computeViewBounds(camZones, view, vB.heading);
  if (!singleView) {
    renderDepthPass(gl, st.depthA, infoA, occZones, view);
    renderDepthPass(gl, st.depthB, infoB, occZones, view);
  }

  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.viewport(0, 0, cvW, cvH);
  gl.enable(gl.DEPTH_TEST);
  gl.depthFunc(gl.LEQUAL);
  gl.depthMask(true);
  gl.disable(gl.BLEND);
  gl.disable(gl.CULL_FACE);
  gl.clearColor(0, 0, 0, 0);
  gl.clearDepth(1.0);
  gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

  gl.useProgram(st.prog3d);
  const L3 = st.loc3d;
  gl.uniform2f(L3.uScreenSize, cvW, cvH);
  gl.uniform1f(L3.uZoom, zoom);
  gl.uniform4fv(L3.uLinCam, Lcam);
  gl.uniform1f(L3.uIsoSZCam, szCam);
  gl.uniform3fv(L3.uDepthVecCam, dvCam);
  gl.uniform2f(L3.uCamDepthBounds, camD0, 1.0 / Math.max(1.0, camD1 - camD0));

  gl.uniform4fv(L3.uLinA, infoA.L);
  gl.uniform1f(L3.uIsoSZA, infoA.sz);
  gl.uniform3fv(L3.uDepthVecA, infoA.dv);
  gl.uniform4fv(L3.uBoundsA, infoA.bounds);
  gl.uniform2fv(L3.uDepthBoundsA, infoA.depthBounds);
  gl.uniform1f(L3.uDepthInvSpanA, infoA.depthBounds[1]);

  gl.uniform4fv(L3.uLinB, infoB.L);
  gl.uniform1f(L3.uIsoSZB, infoB.sz);
  gl.uniform3fv(L3.uDepthVecB, infoB.dv);
  gl.uniform4fv(L3.uBoundsB, infoB.bounds);
  gl.uniform2fv(L3.uDepthBoundsB, infoB.depthBounds);
  gl.uniform1f(L3.uDepthInvSpanB, infoB.depthBounds[1]);

  gl.uniform3fv(L3.uViewDirA, viewDirVec(vA.heading));
  gl.uniform3fv(L3.uViewDirB, viewDirVec(vB.heading));
  gl.uniform3fv(L3.uLightDir, st.lightDir);
  gl.uniform1f(L3.uBlend, tBlend);
  gl.uniform1i(L3.uSingleView, singleView);

  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, st.depthA.tex);
  gl.bindSampler(0, null);
  gl.uniform1i(L3.uDepthMapA, 0);

  gl.activeTexture(gl.TEXTURE1);
  gl.bindTexture(gl.TEXTURE_2D, st.depthB.tex);
  gl.bindSampler(1, null);
  gl.uniform1i(L3.uDepthMapB, 1);

  for (const { zone, chunks } of camZones) {
    const zvA = zone.byHeading.get(vA.heading);
    const zvB = zone.byHeading.get(vB.heading);
    if (!zvA || !zvB) continue;

    gl.uniform2f(L3.uZoneRel, zone.ox - view.wx, zone.oy - view.wy);
    const aA = zvA.affine, aB = zvB.affine;
    gl.uniform4f(L3.uAffA, aA[0], aA[1], aA[2], aA[3]);
    gl.uniform2f(L3.uAffOffA, aA[0] * zone.ox + aA[2] * zone.oy + aA[4], aA[1] * zone.ox + aA[3] * zone.oy + aA[5]);
    gl.uniform1f(L3.uScaleA, zvA.scale);
    gl.uniform4f(L3.uTileInfoA, zvA.tile_w / zvA.scale, zvA.tile_h / zvA.scale, zvA.width / zvA.scale, zvA.height / zvA.scale);

    gl.uniform4f(L3.uAffB, aB[0], aB[1], aB[2], aB[3]);
    gl.uniform2f(L3.uAffOffB, aB[0] * zone.ox + aB[2] * zone.oy + aB[4], aB[1] * zone.ox + aB[3] * zone.oy + aB[5]);
    gl.uniform1f(L3.uScaleB, zvB.scale);
    gl.uniform4f(L3.uTileInfoB, zvB.tile_w / zvB.scale, zvB.tile_h / zvB.scale, zvB.width / zvB.scale, zvB.height / zvB.scale);

    for (const ch of chunks) {
      const winA = ch.winByHeading.get(vA.heading) || [0, 0, 1, 1];
      const winB = ch.winByHeading.get(vB.heading) || [0, 0, 1, 1];
      gl.uniform4iv(L3.uWinA, winA);
      gl.uniform4iv(L3.uWinB, winB);
      bindTileSlots(gl, zvA, winA, 2, L3.uTileA, L3.uTileSizesA, ensureTile);
      if (!singleView) bindTileSlots(gl, zvB, winB, 8, L3.uTileB, L3.uTileSizesB, ensureTile);

      gl.bindVertexArray(ch.vao);
      gl.drawElements(gl.TRIANGLES, ch.iCnt, gl.UNSIGNED_SHORT, 0);
    }
  }
  gl.bindVertexArray(null);
  return st.canvas;
}

// Pinta los cuadros de una vista quieta como texturas WebGL 2 exactas (pixel art sin suavizado con z >= 0.5).
export function renderSteady3d(v, ox, oy, z, smooth, discardBg) {
  if (!st || st.lost) return null;
  const gl = st.gl, cvW = st.canvas.width, cvH = st.canvas.height;
  if (!cvW || !cvH) return null;
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.viewport(0, 0, cvW, cvH);
  gl.disable(gl.DEPTH_TEST);
  gl.disable(gl.CULL_FACE);
  gl.disable(gl.BLEND);
  gl.clearColor(0, 0, 0, 0);
  gl.clear(gl.COLOR_BUFFER_BIT);

  gl.useProgram(st.progQuad);
  gl.bindVertexArray(st.quadVao);
  gl.uniform2f(st.locQuad.uScreenSize, cvW, cvH);
  gl.uniform1f(st.locQuad.uDiscardBg, discardBg ? 1.0 : 0.0);
  gl.uniform1i(st.locQuad.uTex, 0);
  gl.activeTexture(gl.TEXTURE0);
  gl.bindSampler(0, smooth ? st.smpLinear : st.smpNearest);

  const k = v.scale || 1;
  for (const t of v.imgs || []) {
    if (!t.img || !t.img.complete || !t.img.naturalWidth) continue;
    const rec = getTileTex(gl, t.img);
    if (!rec) continue;
    const x0 = Math.round(ox + t.col * v.tile_w * z);
    const x1 = Math.round(ox + (t.col * v.tile_w + rec.w * k) * z);
    const y0 = Math.round(oy + t.row * v.tile_h * z);
    const y1 = Math.round(oy + (t.row * v.tile_h + rec.h * k) * z);
    if (x1 <= 0 || y1 <= 0 || x0 >= cvW || y0 >= cvH) continue;
    gl.bindTexture(gl.TEXTURE_2D, rec.tex);
    gl.uniform4f(st.locQuad.uRect, x0, y0, x1, y1);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
  }
  gl.bindVertexArray(null);
  return st.canvas;
}

export function estadoGiro3d() {
  if (!st) return { activo: false, motivo: "no-iniciado" };
  return {
    activo: webglDisponible(),
    perdido: st.lost,
    texturas: st.texMap.size,
    zonas: st.zoneEntries.map(z => ({
      slug: z.slug,
      listo: z.ready,
      fallo: z.failed,
      chunks: z.chunks.length,
    })),
  };
}

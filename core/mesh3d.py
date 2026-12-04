"""Exporta la malla 3D de alturas por zona (mesh.bin) desde la escena calculada por motor.py.

Se llama desde motor.py (con HEADING == 0) o mediante `python render.py [src] --mesh`.
Todas las coordenadas salen en metros del mundo sin girar (origen comun ORIGEN_BBOX),
agrupadas por celdas espaciales (chunks) con indice uint16 y AABB 3D para frustum culling
y texturizado proyectivo en WebGL 2 (visor/giro3d.js).
"""
import hashlib
import math
import os
import struct
import time
import zlib

import numpy as np
import shapely
from shapely.geometry import Polygon, box
from shapely.ops import unary_union

MAGIC = b"TL3M"
VERSION = 2
CHUNK_GRID = 8
MAX_CHUNK_VERTS = 60000
MAX_CHUNK_TILES = 6


def _triangulate_poly(outer, holes=None):
    """Triangula un poligono 2D antihorario (con huecos opcionales). Devuelve [(p0, p1, p2), ...]."""
    n = len(outer)
    if n < 3:
        return []
    if not holes:
        if n == 3:
            return [(outer[0], outer[1], outer[2])]
        # camino rapido para poligonos convexos chicos (la gran mayoria de edificios)
        if n <= 16:
            s = 0
            ok = True
            for i in range(n):
                ax, ay = outer[i]
                bx, by = outer[(i + 1) % n]
                cx, cy = outer[(i + 2) % n]
                cr = (bx - ax) * (cy - by) - (by - ay) * (cx - bx)
                if cr < -1e-7:
                    ok = False
                    break
                if cr > 1e-7:
                    s = 1
            if ok and s:
                p0 = outer[0]
                return [(p0, outer[i], outer[i + 1]) for i in range(1, n - 1)]
    poly = Polygon(outer, holes or [])
    if not poly.is_valid:
        poly = poly.buffer(0)
    if poly.is_empty:
        return []
    geoms = list(poly.geoms) if poly.geom_type == "MultiPolygon" else [poly] if poly.geom_type == "Polygon" else []
    tris = []
    for g in geoms:
        if g.area < 1e-4:
            continue
        cd = shapely.constrained_delaunay_triangles(g)
        for t in cd.geoms:
            coords = list(t.exterior.coords)[:3]
            if len(coords) < 3:
                continue
            (x0, y0), (x1, y1), (x2, y2) = coords
            if (x1 - x0) * (y2 - y0) - (y1 - y0) * (x2 - x0) < 0:
                coords = [coords[0], coords[2], coords[1]]
            tris.append(tuple(coords))
    return tris


def _pack_norm(nx, ny, nz):
    L = math.sqrt(nx * nx + ny * ny + nz * nz)
    if L < 1e-9:
        return 0, 0, 127
    s = 127.0 / L
    return (max(-127, min(127, int(round(nx * s)))),
            max(-127, min(127, int(round(ny * s)))),
            max(-127, min(127, int(round(nz * s)))))


class _MeshCollector:
    """Acumula triangulos en bruto por celda espacial antes de indexarlos y empacarlos."""

    def __init__(self, x0, y0, x1, y1, ox, oy):
        self.x0, self.y0, self.x1, self.y1 = x0, y0, x1, y1
        self.ox, self.oy = ox, oy
        self.dx = max(1.0, (x1 - x0) / CHUNK_GRID)
        self.dy = max(1.0, (y1 - y0) / CHUNK_GRID)
        self.buckets = [[] for _ in range(CHUNK_GRID * CHUNK_GRID)]

    def _cell_idx(self, x, y):
        i = max(0, min(CHUNK_GRID - 1, int((x - self.x0) / self.dx)))
        j = max(0, min(CHUNK_GRID - 1, int((y - self.y0) / self.dy)))
        return j * CHUNK_GRID + i

    def add_tri(self, p0, p1, p2, nrm, kind, col, flags=0, cell=None):
        """Agrega un triangulo con normal, tipo, color RGB de respaldo y banderas."""
        if cell is None:
            cx = (p0[0] + p1[0] + p2[0]) / 3.0
            cy = (p0[1] + p1[1] + p2[1]) / 3.0
            cell = self._cell_idx(cx, cy)
        self.buckets[cell].append((p0, p1, p2, nrm, kind, col, flags))

    def add_quad(self, p0, p1, p2, p3, nrm, kind, col, flags=0, cell=None):
        if cell is None:
            cx = (p0[0] + p1[0] + p2[0] + p3[0]) * 0.25
            cy = (p0[1] + p1[1] + p2[1] + p3[1]) * 0.25
            cell = self._cell_idx(cx, cy)
        b = self.buckets[cell]
        b.append((p0, p1, p2, nrm, kind, col, flags))
        b.append((p0, p2, p3, nrm, kind, col, flags))


def _opened_region(QLOOPS):
    """Reconstruye el poligono de huecos abiertos de la quebrada/zanja por paridad par/impar."""
    if not QLOOPS:
        return None
    polys = []
    for lp in QLOOPS:
        if len(lp) < 3:
            continue
        p = Polygon(lp)
        if not p.is_valid:
            p = p.buffer(0)
        if not p.is_empty and p.area > 0.01:
            polys.append(p)
    if not polys:
        return None
    # los anillos mas grandes primero: los de afuera suman y las islas adentro restan (paridad)
    polys.sort(key=lambda p: -p.area)
    acc = polys[0]
    for p in polys[1:]:
        acc = acc.symmetric_difference(p)
    if not acc.is_valid:
        acc = acc.buffer(0)
    return acc if not acc.is_empty else None


def _emit_terrain(mc, m):
    """Emite meseta, Costa Verde, acantilado, quebrada/zanja, puentes, rampas y canto de la maqueta."""
    X0, Y0, X1, Y1 = m.X0, m.Y0, m.X1, m.Y1
    LOW_Z, BASE_Z, BRIDGE_T = m.LOW_Z, m.BASE_Z, m.BRIDGE_T
    up_n = (0, 0, 127)
    dn_n = (0, 0, -127)

    # 1) Meseta (z = 0) y Costa Verde / Mar (z = LOW_Z), recortados por celda para culling limpio
    plat_geom = Polygon(m.PLAT) if len(m.PLAT) >= 3 else None
    if plat_geom is not None:
        if not plat_geom.is_valid:
            plat_geom = plat_geom.buffer(0)
        opened = _opened_region(m.QLOOPS)
        if opened is not None:
            plat_geom = plat_geom.difference(opened)
            if not plat_geom.is_valid:
                plat_geom = plat_geom.buffer(0)

    low_geom = Polygon(m.LOWPOLY) if len(m.LOWPOLY) >= 3 else None
    if low_geom is not None and not low_geom.is_valid:
        low_geom = low_geom.buffer(0)

    def emit_geom_in_cell(geom, z_val, col, cell_box, cell_idx):
        if geom is None or geom.is_empty:
            return
        sub = geom.intersection(cell_box)
        if sub.is_empty:
            return
        parts = list(sub.geoms) if hasattr(sub, "geoms") else [sub]
        for g in parts:
            if g.geom_type != "Polygon" or g.area < 1e-3:
                continue
            ext = list(g.exterior.coords)[:-1]
            holes = [list(r.coords)[:-1] for r in g.interiors]
            for a, b, c in _triangulate_poly(ext, holes):
                mc.add_tri((a[0], a[1], z_val), (b[0], b[1], z_val), (c[0], c[1], z_val),
                           up_n, 0, col, cell=cell_idx)

    for cj in range(CHUNK_GRID):
        cy0 = Y0 + cj * mc.dy
        cy1 = Y0 + (cj + 1) * mc.dy if cj < CHUNK_GRID - 1 else Y1
        for ci in range(CHUNK_GRID):
            cx0 = X0 + ci * mc.dx
            cx1 = X0 + (ci + 1) * mc.dx if ci < CHUNK_GRID - 1 else X1
            cbox = box(cx0, cy0, cx1, cy1)
            cidx = cj * CHUNK_GRID + ci
            emit_geom_in_cell(plat_geom, 0.0, m.GROUND, cbox, cidx)
            if low_geom is not None:
                mid_sea = m.is_sea((cx0 + cx1) * 0.5, (cy0 + cy1) * 0.5)
                emit_geom_in_cell(low_geom, LOW_Z, m.SEA_DEEP if mid_sea else m.LOW_GROUND, cbox, cidx)

    # 2) Acantilado (CLIFF_QUADS)
    for q, k, _, nrm in m.CLIFF_QUADS:
        if len(q) < 3:
            continue
        col = m.CLIFF_ROCK if k < 2 else m.CLIFF_SCREE
        p0 = q[0]
        for j in range(1, len(q) - 1):
            p1, p2 = q[j], q[j + 1]
            ux, uy, uz = p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]
            vx, vy, vz = p2[0] - p0[0], p2[1] - p0[1], p2[2] - p0[2]
            nx, ny, nz = uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx
            if nx * nrm[0] + ny * nrm[1] < 0 or nz < 0:
                nx, ny, nz = -nx, -ny, -nz
                p1, p2 = p2, p1
            mc.add_tri(p0, p1, p2, _pack_norm(nx, ny, max(0.0, nz)), 0, col)

    # 3) Celdas de quebrada y zanja (QCELLS), fusionadas por fila donde son coplanares (< 0.15 m)
    if m.QCELLS:
        rows = {}
        for (cx, cy), verts, col, _, _, zj in m.QCELLS:
            # verts: [(x, y-1, z10), (x+1, y-1, z11), (x+1, y, z01), (x, y, z00)]
            x_i = int(round(verts[0][0]))
            y_j = int(round(verts[3][1]))
            rows.setdefault((y_j, zj), []).append((x_i, verts[0][2], verts[1][2], verts[2][2], verts[3][2], col))
        for (y_j, zj), items in rows.items():
            items.sort(key=lambda it: it[0])
            k = 0
            n_it = len(items)
            while k < n_it:
                x_start, z10_a, z11_b, z01_b, z00_a, col0 = items[k]
                k2 = k + 1
                if abs(z10_a - z11_b) < 1e-4 and abs(z00_a - z01_b) < 1e-4 and abs(z10_a - z00_a) < 1e-4:
                    # tramo plano (fondo de zanja u horizontal)
                    while k2 < n_it and items[k2][0] == items[k2 - 1][0] + 1 and items[k2][5] == col0:
                        _, a10, a11, a01, a00, _ = items[k2]
                        if max(abs(a10 - z10_a), abs(a11 - z10_a), abs(a01 - z10_a), abs(a00 - z10_a)) > 0.12:
                            break
                        k2 += 1
                else:
                    # tramo en talud: fusionar si es casi lineal en x
                    while k2 < n_it and items[k2][0] == items[k2 - 1][0] + 1 and k2 - k < 16:
                        x_end = items[k2][0] + 1
                        span = x_end - x_start
                        z11_e, z01_e = items[k2][2], items[k2][3]
                        ok = True
                        for m_idx in range(k, k2 + 1):
                            xm = items[m_idx][0]
                            t0 = (xm - x_start) / span
                            t1 = (xm + 1 - x_start) / span
                            if (abs(items[m_idx][1] - (z10_a + (z11_e - z10_a) * t0)) > 0.15
                                    or abs(items[m_idx][2] - (z10_a + (z11_e - z10_a) * t1)) > 0.15
                                    or abs(items[m_idx][4] - (z00_a + (z01_e - z00_a) * t0)) > 0.15
                                    or abs(items[m_idx][3] - (z00_a + (z01_e - z00_a) * t1)) > 0.15):
                                ok = False
                                break
                        if not ok:
                            break
                        k2 += 1
                x_end = items[k2 - 1][0] + 1
                z11_e, z01_e = items[k2 - 1][2], items[k2 - 1][3]
                p0 = (float(x_start), float(y_j - 1), z10_a)
                p1 = (float(x_end), float(y_j - 1), z11_e)
                p2 = (float(x_end), float(y_j), z01_e)
                p3 = (float(x_start), float(y_j), z00_a)
                # normal del cuadrilatero hacia arriba
                nx = -((z11_e - z10_a) + (z01_e - z00_a)) * 0.5 / max(1.0, float(x_end - x_start))
                ny = -((z00_a - z10_a) + (z01_e - z11_e)) * 0.5
                mc.add_quad(p0, p1, p2, p3, _pack_norm(nx, ny, 1.0), 0, col0)
                k = k2

    # 4) Muros de la zanja (QWALLS)
    for _, a, b, ta, tb, za, zb, nrm in m.QWALLS:
        pn = _pack_norm(nrm[0], nrm[1], 0.0)
        mc.add_quad((a[0], a[1], za), (b[0], b[1], zb), (b[0], b[1], tb), (a[0], a[1], ta),
                    pn, 0, m.ZANJA_WALL, flags=1)

    # 5) Puentes (BRIDGES) y pilares (PIERS)
    for b in m.BRIDGES:
        col = m.ASPHALT if b["road"] else m.FOOT
        hw = m.bridge_half(b)
        for la, lb, rb, ra in m.bridge_quads(b):
            # tablero ligeramente por encima de 0 en los estribos para evitar z-fighting con la meseta
            mc.add_quad((la[0], la[1], 0.03), (lb[0], lb[1], 0.03),
                        (rb[0], rb[1], 0.03), (ra[0], ra[1], 0.03), up_n, 0, col)
            mx, my = (la[0] + rb[0]) * 0.5, (la[1] + rb[1]) * 0.5
            if m.quebrada_z(mx, my) < -0.5:
                mc.add_quad((ra[0], ra[1], -BRIDGE_T), (rb[0], rb[1], -BRIDGE_T),
                            (lb[0], lb[1], -BRIDGE_T), (la[0], la[1], -BRIDGE_T), dn_n, 0, m.WALL)
                for p1, p2, sgn in ((la, lb, -1), (rb, ra, -1)):
                    dx, dy = p2[0] - p1[0], p2[1] - p1[1]
                    if m.quebrada_z((p1[0] + p2[0]) * 0.5, (p1[1] + p2[1]) * 0.5) < -0.8:
                        # normal exterior de (la->lb) es (-dy, dx) y de (rb->ra) tambien (-dy, dx)
                        pn = _pack_norm(-dy, dx, 0.0)
                        mc.add_quad((p1[0], p1[1], -BRIDGE_T), (p2[0], p2[1], -BRIDGE_T),
                                    (p2[0], p2[1], 0.03), (p1[0], p1[1], 0.03), pn, 0, m.WALL, flags=1)
        for px, py in b["pts"][1:-1]:
            ring = [(px + hw * math.cos(2 * math.pi * i / 8), py + hw * math.sin(2 * math.pi * i / 8)) for i in range(8)]
            for i in range(1, 7):
                mc.add_tri((ring[0][0], ring[0][1], 0.03), (ring[i][0], ring[i][1], 0.03),
                           (ring[i + 1][0], ring[i + 1][1], 0.03), up_n, 0, col)

    for px, py, gz in m.PIERS:
        _emit_prism(mc, [(px - 1.2, py - 1.2), (px + 1.2, py - 1.2), (px + 1.2, py + 1.2), (px - 1.2, py + 1.2)],
                    gz, -BRIDGE_T, m.WALL, m.WALL, kind=0)

    # 6) Rampas en pendiente (RAMP_SEGS)
    for w, run, hw in m.RAMP_SEGS:
        col = m.ASPHALT if hw in m.ROAD_W else (m.CYCLE if hw == "cycleway" else m.FOOT)
        for a, b in zip(run, run[1:]):
            (xa, ya, za), (xb, yb, zb) = a, b
            L = math.hypot(xb - xa, yb - ya)
            if L < 0.05:
                continue
            ux, uy = (xb - xa) / L, (yb - ya) / L
            ext = min(w / 4.0, 1.0)
            xa, ya, xb, yb = xa - ux * ext, ya - uy * ext, xb + ux * ext, yb + uy * ext
            px, py = -uy * w * 0.5, ux * w * 0.5
            la, lb, rb, ra = (xa + px, ya + py), (xb + px, yb + py), (xb - px, yb - py), (xa - px, ya - py)
            dz = zb - za
            # normal perpendicular a la pendiente del tablero
            pn = _pack_norm(-ux * dz, -uy * dz, L)
            mc.add_quad((*la, za + 0.12), (*lb, zb + 0.12), (*rb, zb + 0.12), (*ra, za + 0.12), pn, 0, col)
            for p1, p2, z1, z2, nxy in ((la, lb, za, zb, (px, py)), (rb, ra, zb, za, (-px, -py))):
                t1, t2 = m.terrain_z(*p1), m.terrain_z(*p2)
                if z1 > t1 + 0.25 or z2 > t2 + 0.25:
                    wn = _pack_norm(nxy[0], nxy[1], 0.0)
                    mc.add_quad((*p1, min(z1, t1) - 0.5), (*p2, min(z2, t2) - 0.5),
                                (*p2, z2 + 0.12), (*p1, z1 + 0.12), wn, 0, m.WALL, flags=1)

    # 7) Canto de la maqueta en los 4 bordes exteriores (hasta BASE_Z)
    x_cuts = [X0 + i * mc.dx for i in range(1, CHUNK_GRID)]
    y_cuts = [Y0 + j * mc.dy for j in range(1, CHUNK_GRID)]
    edges = [(m.GEO_W[0], m.GEO_W[1], (0.0, -1.0), m.SLAB_L),
             (m.GEO_W[1], m.GEO_W[2], (1.0, 0.0), m.SLAB_R),
             (m.GEO_W[2], m.GEO_W[3], (0.0, 1.0), m.SLAB_L),
             (m.GEO_W[3], m.GEO_W[0], (-1.0, 0.0), m.SLAB_R)]
    for (ax, ay), (bx, by), nrm, col in edges:
        L = math.hypot(bx - ax, by - ay)
        n = max(2, int(L / 4.0))
        ts = {i / n for i in range(n + 1)}
        if abs(bx - ax) > 1e-6:
            for xc in x_cuts:
                t = (xc - ax) / (bx - ax)
                if 0.0 < t < 1.0:
                    ts.add(t)
        if abs(by - ay) > 1e-6:
            for yc in y_cuts:
                t = (yc - ay) / (by - ay)
                if 0.0 < t < 1.0:
                    ts.add(t)
        ts = sorted(ts)
        pts_e = [(ax + (bx - ax) * t, ay + (by - ay) * t) for t in ts]
        zs_e = [float(m.terrain_z(x, y)) for x, y in pts_e]
        pn = _pack_norm(nrm[0], nrm[1], 0.0)
        for i in range(len(pts_e) - 1):
            p1, p2 = pts_e[i], pts_e[i + 1]
            z1, z2 = zs_e[i], zs_e[i + 1]
            c_seg = m.SEA_CUT if m.is_sea((p1[0] + p2[0]) * 0.5, (p1[1] + p2[1]) * 0.5) else col
            mc.add_quad((p1[0], p1[1], BASE_Z), (p2[0], p2[1], BASE_Z),
                        (p2[0], p2[1], z2), (p1[0], p1[1], z1), pn, 3, c_seg, flags=1)


def _ensure_ccw(ring):
    a = 0.0
    for (x1, y1), (x2, y2) in zip(ring, ring[1:] + ring[:1]):
        a += x1 * y2 - x2 * y1
    return ring if a >= 0 else ring[::-1]


def _emit_prism(mc, ring, z0, z1, wall_col, roof_col, holes=None, apex=False, emit_bottom=False, kind=1):
    """Emite las caras verticales, el techo (o aguja) y opcionalmente la base de un prisma 3D."""
    if z1 <= z0 + 1e-4 or len(ring) < 3:
        return
    ring = _ensure_ccw(list(ring))
    if apex:
        cx = sum(p[0] for p in ring) / len(ring)
        cy = sum(p[1] for p in ring) / len(ring)
        top_p = (cx, cy, z1)
        for i in range(len(ring)):
            (x1, y1), (x2, y2) = ring[i], ring[(i + 1) % len(ring)]
            if abs(x2 - x1) + abs(y2 - y1) < 1e-4:
                continue
            p0, p1 = (x1, y1, z0), (x2, y2, z0)
            ux, uy, uz = x2 - x1, y2 - y1, 0.0
            vx, vy, vz = cx - x1, cy - y1, z1 - z0
            nx, ny, nz = uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx
            if nx * (y2 - y1) - ny * (x2 - x1) < 0:
                nx, ny, nz = -nx, -ny, -nz
            mc.add_tri(p0, p1, top_p, _pack_norm(nx, ny, max(0.0, nz)), kind, wall_col, flags=1)
        return

    # techo
    for a, b, c in _triangulate_poly(ring, holes):
        mc.add_tri((a[0], a[1], z1), (b[0], b[1], z1), (c[0], c[1], z1), (0, 0, 127), kind, roof_col)
    if emit_bottom:
        for a, b, c in _triangulate_poly(ring, holes):
            mc.add_tri((a[0], a[1], z0), (c[0], c[1], z0), (b[0], b[1], z0), (0, 0, -127), kind, wall_col)

    # paredes exteriores (ring antihorario -> normal exterior (dy, -dx))
    for i in range(len(ring)):
        (x1, y1), (x2, y2) = ring[i], ring[(i + 1) % len(ring)]
        dx, dy = x2 - x1, y2 - y1
        if math.hypot(dx, dy) < 1e-4:
            continue
        pn = _pack_norm(dy, -dx, 0.0)
        mc.add_quad((x1, y1, z0), (x2, y2, z0), (x2, y2, z1), (x1, y1, z1), pn, kind, wall_col, flags=1)

    # patios internos (anillos horarios -> (dy, -dx) apunta hacia adentro del patio)
    for hr in (holes or ()):
        if len(hr) < 3:
            continue
        # asegurar horario
        ha = sum(hr[i][0] * hr[(i + 1) % len(hr)][1] - hr[(i + 1) % len(hr)][0] * hr[i][1] for i in range(len(hr)))
        hr_cw = hr if ha <= 0 else hr[::-1]
        for i in range(len(hr_cw)):
            (x1, y1), (x2, y2) = hr_cw[i], hr_cw[(i + 1) % len(hr_cw)]
            dx, dy = x2 - x1, y2 - y1
            if math.hypot(dx, dy) < 1e-4:
                continue
            pn = _pack_norm(dy, -dx, 0.0)
            mc.add_quad((x1, y1, z0), (x2, y2, z0), (x2, y2, z1), (x1, y1, z1), pn, kind, wall_col, flags=1)


def _emit_estadio(mc, m, e, pts, h):
    """Emite el tazon escalonado y el techo anular del Estadio Nacional."""
    est = m.est
    rings, zs = est.estadio_geo(e, pts)
    rin, rout = est.estadio_roof_rings(e, pts)
    base = _ensure_ccw(pts[:-1])
    # fachada exterior hasta h (ESTADIO_TOP)
    for i in range(len(base)):
        (x1, y1), (x2, y2) = base[i], base[(i + 1) % len(base)]
        dx, dy = x2 - x1, y2 - y1
        if math.hypot(dx, dy) < 1e-4:
            continue
        mc.add_quad((x1, y1, 0.0), (x2, y2, 0.0), (x2, y2, h), (x1, y1, h),
                    _pack_norm(dy, -dx, 0.0), 1, est.EST_SKIN, flags=1)
    # muro bajo de la cancha y escalones del tazon
    n = len(rings[0])
    for i in range(n):
        j = (i + 1) % n
        (x1, y1), (x2, y2) = rings[0][i], rings[0][j]
        dx, dy = x2 - x1, y2 - y1
        # ring es antihorario -> hacia la cancha (adentro) es (-dy, dx)
        mc.add_quad((x1, y1, 0.0), (x2, y2, 0.0), (x2, y2, zs[0]), (x1, y1, zs[0]),
                    _pack_norm(-dy, dx, 0.0), 1, est.EST_RISER, flags=1)
    for k in range(1, len(rings)):
        zf, zt = zs[k - 1], zs[k]
        inn, out = rings[k - 1], rings[k]
        for i in range(n):
            j = (i + 1) % n
            mc.add_quad((*inn[i], zf), (*out[i], zf), (*out[j], zf), (*inn[j], zf),
                        (0, 0, 127), 1, est.EST_TREAD)
            (x1, y1), (x2, y2) = out[i], out[j]
            dx, dy = x2 - x1, y2 - y1
            mc.add_quad((x1, y1, zf), (x2, y2, zf), (x2, y2, zt), (x1, y1, zt),
                        _pack_norm(-dy, dx, 0.0), 1, est.EST_RISER, flags=1)
    # corredor superior entre el ultimo anillo de palcos y la fachada exterior
    for a, b, c in _triangulate_poly(base, [rings[-1][::-1]]):
        mc.add_tri((a[0], a[1], h), (b[0], b[1], h), (c[0], c[1], h), (0, 0, 127), 1, est.EST_TOPC)
    # anillo del techo
    rz = est.ESTADIO_ROOF_Z
    nr = len(rin)
    for i in range(nr):
        j = (i + 1) % nr
        mc.add_quad((*rin[i], rz), (*rout[i], rz), (*rout[j], rz), (*rin[j], rz), (0, 0, 127), 1, est.EST_ROOF)
        mc.add_quad((*rin[j], rz - 1.2), (*rout[j], rz - 1.2), (*rout[i], rz - 1.2), (*rin[i], rz - 1.2),
                    (0, 0, -127), 1, est.EST_ROOF)
        dx, dy = rout[j][0] - rout[i][0], rout[j][1] - rout[i][1]
        mc.add_quad((*rout[i], rz - 1.6), (*rout[j], rz - 1.6), (*rout[j], rz), (*rout[i], rz),
                    _pack_norm(dy, -dx, 0.0), 1, est.EST_ROOF, flags=1)
        dx2, dy2 = rin[j][0] - rin[i][0], rin[j][1] - rin[i][1]
        mc.add_quad((*rin[j], rz - 1.2), (*rin[i], rz - 1.2), (*rin[i], rz), (*rin[j], rz),
                    _pack_norm(-dy2, dx2, 0.0), 1, est.EST_ROOF, flags=1)


def _emit_buildings(mc, m):
    """Emite todos los edificios, sus partes OSM, estaciones, fichas y el Estadio Nacional."""
    est = m.est
    for e, pts, h, cx, cy, lvl in m.buildings:
        t = e["tags"]
        z_ground = m.BLD_Z.get(e["id"], 0.0 if lvl == "U" else m.LOW_Z)
        wall_col = m.osm_colour(t.get("building:colour")) or m.FACADES[int(m.rnd(e["id"], "fc") * len(m.FACADES))]
        roof_col = m.osm_colour(t.get("roof:colour")) or m.ROOFS[int(m.rnd(e["id"], "rf") * len(m.ROOFS))]
        if est.is_estadio(e):
            _emit_estadio(mc, m, e, pts, h)
            for q in m.PARTS.get(e["id"], ()):
                _emit_prism(mc, q["p"], max(q["z0"], h), q["z1"], wall_col, roof_col, emit_bottom=q["z0"] > h + 0.1)
            continue

        zt = est.ESTADIO_TOP if e["id"] in m.ON_ESTADIO else 0.0
        lm = m.ficha(e)
        if e["id"] in m.ZANJA_BLDS:
            _emit_prism(mc, pts[:-1], z_ground, z_ground + m.STATION_PLAT, wall_col, roof_col)
            _emit_prism(mc, m.station_roof(pts), z_ground + h - m.STATION_ROOF, z_ground + h,
                        (236, 236, 236), (236, 236, 236), emit_bottom=True)
            continue

        if h > zt:
            zb = max(zt, m.base_z(e, h)) if zt else m.base_z(e, h)
            holes = [hr[:-1] for hr in ([] if zb else m.holes_of(e))]
            _emit_prism(mc, pts[:-1], z_ground + zb, z_ground + h, wall_col, roof_col,
                        holes=holes, emit_bottom=(zb > 0.1))

        # partes: de ficha (parts o escena) o de OSM (PARTS)
        qs = []
        if lm and "parts" in lm:
            qs = lm["parts"](pts)
        elif lm and "escena" in lm:
            b_tmp = {"id": e["id"], "p": [], "h": h, "est": False, "t": t}
            lm["escena"](b_tmp, pts)
            for q in b_tmp.get("x", ()):
                fp = q["p"]
                qs.append({**q, "p": [(fp[i], fp[i + 1]) for i in range(0, len(fp), 2)]})
        elif e["id"] == est.ESTADIO_TORRE and m.EST:
            th = est.estadio_torre_h(e, h)
            _emit_prism(mc, pts[:-1], 0.0, th, est.EST_TORRE, est.EST_TORRE)
            qs = [dict(q, z0=max(q["z0"], est.ESTADIO_TORRE_Z)) for q in m.parts_of(e, pts)]
        elif e["id"] in m.PARTS:
            qs = [q for q in m.PARTS[e["id"]] if q["z1"] > zt]

        for q in qs:
            qz0 = max(zt, q["z0"]) if zt else q["z0"]
            _emit_prism(mc, q["p"], z_ground + qz0, z_ground + q["z1"], wall_col, roof_col,
                        apex=bool(q.get("apex")), emit_bottom=(qz0 > 0.1))


def _emit_trees(mc, m):
    """Emite copas 3D (octaedro de 4 caras) y troncos delgados para paralaje real de arboles."""
    for x, y, tid, lvl in m.trees:
        z0 = m.TREE_Z.get(tid, 0.0 if lvl == "U" else m.LOW_Z)
        r, h, k = m.tree_dims(tid)
        if k == "palma":
            col = m.PALM
        elif k == "pino":
            col = [(52, 96, 66), (60, 104, 70)][int(m.rnd(tid, "c") * 2)]
        elif k == "ficus":
            col = [(58, 104, 56), (64, 110, 62)][int(m.rnd(tid, "c") * 2)]
        else:
            col = [m.GRASS_DARK, (74, 120, 60), (96, 150, 70), (66, 112, 70)][int(m.rnd(tid, "c") * 4)]
        # r * S px en 2D equivale a r / sqrt(2) ~= 0.707 * r metros
        rx = r * (0.48 if k == "pino" else 0.56 if k == "palma" else 0.72)
        rz = r * (0.76 if k == "pino" else 0.45 if k == "palma" else 0.72)
        zc = z0 + h
        # tronco delgado (prisma triangular de 0.35 m de radio)
        tr_r = 0.35
        t_pts = [(x + tr_r * math.cos(2 * math.pi * i / 3), y + tr_r * math.sin(2 * math.pi * i / 3)) for i in range(3)]
        for i in range(3):
            (x1, y1), (x2, y2) = t_pts[i], t_pts[(i + 1) % 3]
            mc.add_quad((x1, y1, z0), (x2, y2, z0), (x2, y2, zc), (x1, y1, zc),
                        _pack_norm(y2 - y1, -(x2 - x1), 0.0), 2, (92, 64, 44))
        # copa en octaedro (6 vertices, 8 triangulos)
        top = (x, y, zc + rz)
        bot = (x, y, max(z0 + 0.3, zc - rz))
        ring = [(x + rx, y, zc), (x, y + rx, zc), (x - rx, y, zc), (x, y - rx, zc)]
        for i in range(4):
            a, b = ring[i], ring[(i + 1) % 4]
            mx, my = (a[0] + b[0]) * 0.5 - x, (a[1] + b[1]) * 0.5 - y
            mc.add_tri(a, b, top, _pack_norm(mx * rz, my * rz, rx * rx * 0.5), 2, col)
            mc.add_tri(b, a, bot, _pack_norm(mx * rz, my * rz, -rx * rx * 0.5), 2, col)


def _views_tiles_count(bbox, views_meta):
    """Maximo numero de tiles tocados por esta AABB 3D en cualquiera de las 8 vistas principales."""
    x0, y0, z0, x1, y1, z1 = bbox
    worst = 0
    for a, b, c, d, e, f, tw, th, grid in views_meta:
        u0 = min(a * x + c * y + e for x in (x0, x1) for y in (y0, y1))
        u1 = max(a * x + c * y + e for x in (x0, x1) for y in (y0, y1))
        v0 = min(b * x + d * y + f - 2.5 * z for x in (x0, x1) for y in (y0, y1) for z in (z0, z1))
        v1 = max(b * x + d * y + f - 2.5 * z for x in (x0, x1) for y in (y0, y1) for z in (z0, z1))
        c0 = max(0, min(grid - 1, math.floor(u0 / tw)))
        c1 = max(0, min(grid - 1, math.floor(u1 / tw)))
        r0 = max(0, min(grid - 1, math.floor(v0 / th)))
        r1 = max(0, min(grid - 1, math.floor(v1 / th)))
        worst = max(worst, (c1 - c0 + 1) * (r1 - r0 + 1))
    return worst


def _subdivide_bucket(tris, views_meta, depth=0):
    """Divide una lista de triangulos hasta que quepa en uint16 (<60k verts) y toque <= MAX_CHUNK_TILES tiles."""
    if not tris:
        return []
    xs = [p[0] for tri in tris for p in tri[:3]]
    ys = [p[1] for tri in tris for p in tri[:3]]
    zs = [p[2] for tri in tris for p in tri[:3]]
    bbox = (min(xs), min(ys), min(zs), max(xs), max(ys), max(zs))
    too_many_verts = len(tris) * 3 > MAX_CHUNK_VERTS
    too_many_tiles = _views_tiles_count(bbox, views_meta) > MAX_CHUNK_TILES
    if depth >= 4 or (not too_many_verts and not too_many_tiles) or len(tris) <= 32:
        return [(bbox, tris)]
    cx = (bbox[0] + bbox[3]) * 0.5
    cy = (bbox[1] + bbox[4]) * 0.5
    quads = [[], [], [], []]
    for tri in tris:
        mx = (tri[0][0] + tri[1][0] + tri[2][0]) / 3.0
        my = (tri[0][1] + tri[1][1] + tri[2][1]) / 3.0
        idx = (1 if mx >= cx else 0) + (2 if my >= cy else 0)
        quads[idx].append(tri)
    if sum(1 for q in quads if q) <= 1 and len(tris) > 64:
        # respaldo si todos los centroides caen en un cuadrante: partir por la mitad de la lista
        mid = len(tris) // 2
        return _subdivide_bucket(tris[:mid], views_meta, depth + 1) + _subdivide_bucket(tris[mid:], views_meta, depth + 1)
    out = []
    for q in quads:
        if q:
            out.extend(_subdivide_bucket(q, views_meta, depth + 1))
    return out


def _pack_chunk(tris, ox, oy):
    """Indexa vertices unicos de un chunk y devuelve (vertex_bytes, index_bytes, n_verts, n_tris)."""
    vmap = {}
    verts = []
    indices = []
    for p0, p1, p2, nrm, kind, col, flags in tris:
        nx, ny, nz = nrm
        r, g, b = int(col[0]), int(col[1]), int(col[2])
        tail = (nx, ny, nz, kind, r, g, b, flags)
        for p in (p0, p1, p2):
            key = (round(p[0], 3), round(p[1], 3), round(p[2], 3), *tail)
            vi = vmap.get(key)
            if vi is None:
                vi = len(verts)
                vmap[key] = vi
                verts.append((p[0] - ox, p[1] - oy, p[2], nx, ny, nz, kind, r, g, b, flags))
            indices.append(vi)
    v_dtype = np.dtype([("x", "<f4"), ("y", "<f4"), ("z", "<f4"),
                        ("nx", "i1"), ("ny", "i1"), ("nz", "i1"), ("kind", "i1"),
                        ("r", "u1"), ("g", "u1"), ("b", "u1"), ("flags", "u1")])
    va = np.array(verts, dtype=v_dtype)
    ia = np.array(indices, dtype="<u2")
    return va.tobytes(), ia.tobytes(), len(verts), len(tris)


def _views_affine_meta(m):
    """Calcula las constantes de encuadre de las 8 vistas principales para comprobar los tiles tocados."""
    out = []
    U, S, SZ, GRID = m.UPSCALE, m.S, m.SZ, m.GRID
    for hd in range(0, 360, 45):
        co, si = (1.0, 0.0) if hd == 0 else (math.cos(math.radians(hd)), math.sin(math.radians(hd)))
        geo = [(co * x - si * y, si * x + co * y) for x, y in m.GEO_W]
        corners = [((x - y) * S, -(x + y) * S / 2.0) for x, y in geo]
        minx = min(p[0] for p in corners)
        maxx = max(p[0] for p in corners)
        miny = min(p[1] for p in corners) - m.PAD_TOP
        maxy = max((x - y, -(x + y) * S / 2.0 - m.BASE_Z * SZ)[1] for x, y in geo) + 4
        W = int(math.ceil(maxx - minx)) + 8
        H = int(math.ceil(maxy - miny))
        ox, oy = -minx + 4, -miny
        tw = math.ceil(W / GRID) * U
        th = math.ceil(H / GRID) * U
        out.append((U * S * (co - si), U * -S / 2.0 * (co + si),
                    U * S * (-si - co), U * -S / 2.0 * (co - si),
                    U * ox, U * oy, tw, th, GRID))
    return out


def exportar(m):
    """Exporta OUT/mesh.bin a partir del estado cargado de motor.py (HEADING == 0) y devuelve metadata."""
    t0 = time.time()
    ox = (m.X0 + m.X1) * 0.5
    oy = (m.Y0 + m.Y1) * 0.5
    mc = _MeshCollector(m.X0, m.Y0, m.X1, m.Y1, ox, oy)
    _emit_terrain(mc, m)
    _emit_buildings(mc, m)
    _emit_trees(mc, m)

    views_meta = _views_affine_meta(m)
    chunks_raw = []
    for bucket in mc.buckets:
        if bucket:
            chunks_raw.extend(_subdivide_bucket(bucket, views_meta))

    # empaquetar payload alineado a 4 bytes y comprimirlo con zlib (deflate)
    n_chunks = len(chunks_raw)
    header2_size = 24  # 2 float64 (ox, oy) + 2 uint32 (n_chunks, reserved)
    dir_size = n_chunks * 48
    cur_off = header2_size + dir_size
    dir_entries = []
    blobs = []
    tot_verts = 0
    tot_tris = 0
    max_tiles = 0
    for bbox, tris in chunks_raw:
        max_tiles = max(max_tiles, _views_tiles_count(bbox, views_meta))
        vb, ib, nv, nt = _pack_chunk(tris, ox, oy)
        v_off = cur_off
        cur_off += len(vb)
        i_off = cur_off
        pad = (-len(ib)) & 3
        cur_off += len(ib) + pad
        blobs.append(vb)
        blobs.append(ib)
        if pad:
            blobs.append(b"\x00" * pad)
        dir_entries.append(struct.pack("<6f6I", *bbox, v_off, nv, i_off, nt * 3, 0, 0))
        tot_verts += nv
        tot_tris += nt

    payload = b"".join([struct.pack("<2d2I", ox, oy, n_chunks, 0), *dir_entries, *blobs])
    comp = zlib.compress(payload, 6)
    preamble = struct.pack("<4s3I", MAGIC, VERSION, 1, len(payload))
    data = preamble + comp
    os.makedirs(m.OUT, exist_ok=True)
    path = os.path.join(m.OUT, "mesh.bin")
    with open(path, "wb") as f:
        f.write(data)
    build = int(hashlib.md5(data).hexdigest()[:8], 16)
    kb = len(data) / 1024.0
    print(f"malla 3D: {path} ({n_chunks} chunks, {tot_verts} verts, {tot_tris} tris, max {max_tiles} tiles/chunk, {kb:.0f} KB gz / {len(payload) / 1024.0:.0f} KB raw, {time.time() - t0:.2f} s)", flush=True)
    return {"file": "mesh.bin", "build": build, "chunks": n_chunks, "verts": tot_verts, "tris": tot_tris, "bytes": len(data)}


def mesh_meta(out_dir):
    """Lee la metadata de OUT/mesh.bin si existe (para incluirla en manifest.json)."""
    path = os.path.join(out_dir, "mesh.bin")
    if not os.path.exists(path):
        return None
    with open(path, "rb") as f:
        data = f.read()
    if len(data) < 16:
        return None
    magic, ver, flags, raw_len = struct.unpack("<4s3I", data[:16])
    if magic != MAGIC or ver != VERSION:
        return None
    return {"file": "mesh.bin", "build": int(hashlib.md5(data).hexdigest()[:8], 16)}

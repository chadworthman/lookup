#!/usr/bin/env python3
"""Cut Natural Earth 1:10m coastlines, lakes and land borders into 5-degree tiles for the map (geo/v1/<lat>_<lon>.json).

Usage: python3 -I tools/geo-tiles.py <dir with ne_10m_coastline.json, ne_10m_lakes.json, ne_10m_admin_0_boundary_lines_land.json, ne_10m_land.json>
Each tile (geo/v1/<lat>_<lon>.json): {"c", "l", "b"} lines (coast, lake shores, borders) and {"L", "W"} areas (land, lake water),
each a list of flat lists x0, y0, dx1, dy1, ... in units of Q degrees from the tile's south-west corner (x east, y north). Areas are
rings clipped to the tile (closed; fill them even-odd: land, then lakes back to water). Natural Earth is public domain.
"""
import json, math, os, sys

Q = 0.005          # ~500 m
T = 5              # tile size, degrees
src = sys.argv[1]
out = os.path.join(os.path.dirname(__file__), '..', 'geo', 'v1')   # v1: tiles are cached for a year; a new format gets a new folder
os.makedirs(out, exist_ok=True)
tiles = {}

def lines(geom):
    t, c = geom['type'], geom['coordinates']
    if t == 'LineString': return [c]
    if t == 'MultiLineString': return c
    if t == 'Polygon': return c
    if t == 'MultiPolygon': return [r for p in c for r in p]
    return []

def add(kind, pts):
    # runs of points in one tile; the segment that crosses into the next tile is kept in both, so lines meet at the edge
    run, key = [], None
    for lon, lat in pts:
        k = (math.floor(lat / T) * T, math.floor(lon / T) * T)
        if key is not None and k != key:
            run.append((lon, lat))
            emit(kind, key, run)
            run = [run[-2]]
        key = k
        run.append((lon, lat))
    if key is not None: emit(kind, key, run)

def emit(kind, key, run):
    if len(run) < 2: return
    lat0, lon0 = key
    q = [(round((lon - lon0) / Q), round((lat - lat0) / Q)) for lon, lat in run]
    flat, last = [], None
    for x, y in q:
        if last is not None and (x, y) == last: continue
        if last is None: flat += [x, y]
        else: flat += [x - last[0], y - last[1]]
        last = (x, y)
    if len(flat) >= (6 if kind in 'LW' else 4): tiles.setdefault(key, {'c': [], 'l': [], 'b': [], 'L': [], 'W': []})[kind].append(flat)

for kind, name in [('c', 'ne_10m_coastline'), ('l', 'ne_10m_lakes'), ('b', 'ne_10m_admin_0_boundary_lines_land')]:
    with open(os.path.join(src, name + '.json')) as f:
        for feat in json.load(f)['features']:
            for ln in lines(feat['geometry']):
                add(kind, ln)

def clip(ring, x0, y0, x1, y1):
    # Sutherland-Hodgman against the tile's rectangle (lon x, lat y)
    def edge(pts, inside, cut):
        out = []
        for i, p in enumerate(pts):
            q = pts[i - 1]
            if inside(p):
                if not inside(q): out.append(cut(q, p))
                out.append(p)
            elif inside(q): out.append(cut(q, p))
        return out
    def at_x(x): return lambda a, b: (x, a[1] + (b[1] - a[1]) * (x - a[0]) / (b[0] - a[0]))
    def at_y(y): return lambda a, b: (a[0] + (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]), y)
    pts = ring
    for inside, cut in [(lambda p: p[0] >= x0, at_x(x0)), (lambda p: p[0] <= x1, at_x(x1)), (lambda p: p[1] >= y0, at_y(y0)), (lambda p: p[1] <= y1, at_y(y1))]:
        if not pts: break
        pts = edge(pts, inside, cut)
    return pts

def area(kind, ring):
    ring = [tuple(p[:2]) for p in ring]
    if ring and ring[0] == ring[-1]: ring = ring[:-1]
    if len(ring) < 3: return
    lons, lats = [p[0] for p in ring], [p[1] for p in ring]
    for la in range(math.floor(min(lats) / T) * T, math.floor(max(lats) / T) * T + 1, T):
        for lo in range(math.floor(min(lons) / T) * T, math.floor(max(lons) / T) * T + 1, T):
            c = clip(ring, lo, la, lo + T, la + T)
            if len(c) >= 3: emit(kind, (la, lo), c)

for kind, name in [('L', 'ne_10m_land'), ('W', 'ne_10m_lakes')]:
    with open(os.path.join(src, name + '.json')) as f:
        for feat in json.load(f)['features']:
            g = feat['geometry']
            polys = [g['coordinates']] if g['type'] == 'Polygon' else g['coordinates'] if g['type'] == 'MultiPolygon' else []
            for poly in polys:
                for ring in poly: area(kind, ring)

n = 0
for (lat, lon), t in tiles.items():
    with open(os.path.join(out, f'{lat}_{lon}.json'), 'w') as f:
        json.dump({k: v for k, v in t.items() if v}, f, separators=(',', ':'))
    n += 1
print(n, 'tiles')

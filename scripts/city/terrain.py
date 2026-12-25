"""Height raster of the town (``terrain/lod2-terrain.dat``), built with ``build.py`` and listed in the manifest.

Today the only source are the ground heights of the LoD2 buildings (CC BY 4.0, Bayerische Vermessungsverwaltung):
the ground height of a building is its lowest corner (metres above NHN, DHHN2016). Where no buildings stand
(meadows, river, tracks) the raster is interpolated from the nearest houses and therefore inexact. The file holds
only LoD2 data; tracks and waterways from OpenStreetMap are applied by the engine at runtime, never written here.

Reading is split from writing: a source turns its input into a :class:`Raster` on the grid of :func:`grid_extent`
(:func:`lod2_raster` for LoD2). A second source, e.g. the terrain model DGM1, writes the same raster and passes it
to :func:`build`; :func:`encode` does not care where the heights come from.

Standalone run (from the repository root), for checks without the whole build::

    python -m scripts.city.terrain --osm data/raw/map.osm --lod2 data/raw/schwabmuenchen-lod2.zip --out public/city

The file is not named ``lod2/terrain.bin``: the tests of the tiles treat every ``*.bin`` below ``public/city`` as a
tile.

Layout of the file (little-endian):

* ``4s`` magic ``SLTR``, ``B`` version, ``B`` raster step in metres, ``H`` reserved
* ``i`` base height in decimetres above NHN, ``i`` ``x0`` and ``i`` ``z0`` of the first node in metres,
  ``H`` nodes in ``x``, ``H`` nodes in ``z``
* ``h`` per node, row by row (``z`` outer, ``x`` inner): height in decimetres relative to the base; from version 2
  the difference to the node before in the same row (the first node of a row to 0)
* ``H`` number of tiles, then per tile ``h`` ``i``, ``h`` ``j``, ``H`` count and ``h`` per LoD2 building of the tile,
  in the order of ``lod2/x{i}z{j}.bin``: ground height of the building in decimetres relative to the base
"""

from __future__ import annotations

import argparse
import gzip
import json
import math
import struct
from collections.abc import Sequence
from dataclasses import dataclass
from pathlib import Path

import numpy as np

from .geo import EXTENT, STEPS_PER_METRE, TILE_SIZE, Extent
from .lod2 import Lod2Building, read_lod2
from .osm import read_osm
from .scene import Scene, build_scene
from .tiles import Tile, split_scene

MAGIC = b'SLTR'
#: 2: heights per row as differences to the node before (the first one to 0), so gzip finds repeats in hilly DGM1
VERSION = 2
HEADER = struct.Struct('<4sBBHiiiHH')
TERRAIN_FILE = 'terrain/lod2-terrain.dat'

#: Heights in the file are relative to this level (metres above NHN), close to the median of the town.
BASE = 552.0
#: Distance of the raster nodes in metres.
STEP = 10
#: Eight tiles around the step between Singold and station (``i`` -3 to 0, ``j`` -1 to 0), for quick checks.
SPIKE_TILES: tuple[Tile, ...] = tuple((i, j) for j in (-1, 0) for i in (-3, -2, -1, 0))
#: A building is an outlier when it differs by more than this from the median of its eight nearest neighbours.
OUTLIER_METRES = 3.0
NEIGHBOURS = 8
#: Interpolation: inverse distance weights over the nearest buildings, softened so a single house makes no spike.
#: Four neighbours and five metres keep the raster close to the houses (99 % within 0.94 m in the eight tiles); more
#: neighbours smooth more but pull the ground away from them.
NEAREST = 4
SOFTEN_METRES = 5.0


@dataclass(frozen=True)
class GroundPoint:
    """Ground height of one building at the centroid of its footprint (local metres, metres above NHN)."""

    id: str
    x: float
    z: float
    height: float


@dataclass
class Raster:
    """Heights in decimetres relative to :data:`BASE` at nodes ``(x0 + c * STEP, z0 + r * STEP)``."""

    x0: int
    z0: int
    heights: np.ndarray  # shape (rows along z, columns along x), int16


def tiles_extent(tiles: Sequence[Tile]) -> Extent:
    """Bounding rectangle of tiles in metres."""
    return Extent(
        min(i for i, _ in tiles) * TILE_SIZE,
        (max(i for i, _ in tiles) + 1) * TILE_SIZE,
        min(j for _, j in tiles) * TILE_SIZE,
        (max(j for _, j in tiles) + 1) * TILE_SIZE,
    )


def ground_points(lod2: Sequence[Lod2Building], extent: Extent = EXTENT) -> list[GroundPoint]:
    """All buildings whose footprint centroid lies in the extent, sorted by id."""
    points = []
    for building in lod2:
        centre = building.footprint.centroid
        if extent.x0 <= centre.x <= extent.x1 and extent.z0 <= centre.y <= extent.z1 and math.isfinite(building.ground):
            points.append(GroundPoint(building.id, centre.x, centre.y, building.ground))
    return sorted(points, key=lambda p: p.id)


def _nearest(xz: np.ndarray, targets: np.ndarray, count: int) -> tuple[np.ndarray, np.ndarray]:
    """Indices and distances of the ``count`` nearest points for every target, nearest first; ties by index."""
    indices = np.empty((len(targets), count), dtype=np.int64)
    distances = np.empty((len(targets), count))
    for start in range(0, len(targets), 512):
        block = targets[start : start + 512]
        d = np.hypot(block[:, None, 0] - xz[None, :, 0], block[:, None, 1] - xz[None, :, 1])
        order = np.argsort(d, axis=1, kind='stable')[:, :count]
        indices[start : start + len(block)] = order
        distances[start : start + len(block)] = np.take_along_axis(d, order, axis=1)
    return indices, distances


def clean(points: Sequence[GroundPoint]) -> tuple[np.ndarray, list[str]]:
    """Heights with outliers (underground garages, errors) replaced by the median of their neighbours.

    Returns the cleaned heights in the order of ``points`` and the ids of the outliers.
    """
    xz = np.array([(p.x, p.z) for p in points])
    heights = np.array([p.height for p in points])
    if len(points) <= NEIGHBOURS:
        return heights, []
    indices, _ = _nearest(xz, xz, NEIGHBOURS + 1)
    # The nearest point is the building itself (distance 0); a twin at the same place counts as a neighbour.
    neighbours = np.array([[k for k in row if k != n][:NEIGHBOURS] for n, row in enumerate(indices)])
    medians = np.median(heights[neighbours], axis=1)
    outlier = np.abs(heights - medians) > OUTLIER_METRES
    return np.where(outlier, medians, heights), [p.id for p, flag in zip(points, outlier, strict=True) if flag]


def build_raster(points: Sequence[GroundPoint], heights: np.ndarray, extent: Extent) -> Raster:
    """Interpolate between the houses on a :data:`STEP` grid over the extent, smooth lightly, round to decimetres."""
    columns = int((extent.x1 - extent.x0) // STEP) + 1
    rows = int((extent.z1 - extent.z0) // STEP) + 1
    xs = extent.x0 + np.arange(columns) * STEP
    zs = extent.z0 + np.arange(rows) * STEP
    nodes = np.array([(x, z) for z in zs for x in xs], dtype=float)
    xz = np.array([(p.x, p.z) for p in points])
    count = min(NEAREST, len(points))
    indices, distances = _nearest(xz, nodes, count)
    weights = 1.0 / (distances**2 + SOFTEN_METRES**2)
    grid = (np.sum(weights * heights[indices], axis=1) / np.sum(weights, axis=1)).reshape(rows, columns)
    # Light smoothing: one pass of a 3 x 3 binomial filter, the border repeats its edge.
    padded = np.pad(grid, 1, mode='edge')
    kernel = ((1, 2, 1), (2, 4, 2), (1, 2, 1))
    smooth = sum(kernel[a][b] * padded[a : a + rows, b : b + columns] for a in range(3) for b in range(3)) / 16
    return Raster(int(extent.x0), int(extent.z0), np.rint((smooth - BASE) * STEPS_PER_METRE).astype(np.int16))


def height_at(raster: Raster, x: float, z: float) -> float:
    """Height in metres relative to :data:`BASE` on the triangle mesh the engine draws.

    Every cell is split along the diagonal from ``(x0, z0)`` to ``(x1, z1)``; outside the raster the border repeats.
    Mirror of ``heightAt`` in ``frontend/src/engine/terrain.ts``.
    """
    rows, columns = raster.heights.shape
    u = min(max((x - raster.x0) / STEP, 0.0), columns - 1.0)
    v = min(max((z - raster.z0) / STEP, 0.0), rows - 1.0)
    c = min(int(u), columns - 2)
    r = min(int(v), rows - 2)
    fu, fv = u - c, v - r
    h00, h10 = float(raster.heights[r, c]), float(raster.heights[r, c + 1])
    h01, h11 = float(raster.heights[r + 1, c]), float(raster.heights[r + 1, c + 1])
    if fu >= fv:
        value = h00 + (h10 - h00) * fu + (h11 - h10) * fv
    else:
        value = h00 + (h11 - h01) * fu + (h01 - h00) * fv
    return value / STEPS_PER_METRE


def building_bases(
    scene: Scene, tiles: Sequence[Tile], extent: Extent, raster: Raster, outliers: Sequence[str], grounds: dict[str, float]
) -> dict[Tile, list[int]]:
    """Ground height (decimetres relative to the base) of every LoD2 building of the tiles, in tile order.

    A building stands on its own ground height; outliers stand on the raster instead.
    """
    skip = set(outliers)
    content = split_scene(scene, extent)
    result: dict[Tile, list[int]] = {}
    for tile in sorted(tiles):
        bases = []
        for building in content[tile].lod2 if tile in content else []:
            if building.lod2_id in skip or building.lod2_id not in grounds:
                metres = height_at(raster, building.cx / STEPS_PER_METRE, building.cz / STEPS_PER_METRE)
            else:
                metres = grounds[building.lod2_id] - BASE
            bases.append(int(round(metres * STEPS_PER_METRE)))
        result[tile] = bases
    return result


def encode(raster: Raster, bases: dict[Tile, list[int]]) -> bytes:
    """Bytes of the terrain file."""
    rows, columns = raster.heights.shape
    base_dm = int(round(BASE * STEPS_PER_METRE))
    out = bytearray(HEADER.pack(MAGIC, VERSION, STEP, 0, base_dm, raster.x0, raster.z0, columns, rows))
    heights = raster.heights.astype(np.int32)
    out += np.diff(heights, axis=1, prepend=0).astype('<i2').tobytes()
    out += struct.pack('<H', len(bases))
    for (i, j), values in sorted(bases.items()):
        out += struct.pack('<hhH', i, j, len(values))
        out += struct.pack(f'<{len(values)}h', *values)
    return bytes(out)


def decode(data: bytes) -> tuple[Raster, dict[Tile, list[int]]]:
    """Inverse of :func:`encode`; reference for the decoder of the engine."""
    magic, version, step, _, base_dm, x0, z0, columns, rows = HEADER.unpack_from(data)
    if magic != MAGIC or version not in (1, VERSION) or step != STEP or base_dm != int(round(BASE * STEPS_PER_METRE)):
        raise ValueError('not a terrain file of this version')
    offset = HEADER.size
    heights = np.frombuffer(data, dtype='<i2', count=rows * columns, offset=offset).reshape(rows, columns)
    if version >= 2:
        heights = np.cumsum(heights.astype(np.int32), axis=1)
    offset += rows * columns * 2
    (count,) = struct.unpack_from('<H', data, offset)
    offset += 2
    bases: dict[Tile, list[int]] = {}
    for _ in range(count):
        i, j, n = struct.unpack_from('<hhH', data, offset)
        offset += 6
        bases[(i, j)] = list(struct.unpack_from(f'<{n}h', data, offset))
        offset += 2 * n
    if offset != len(data):
        raise ValueError('trailing bytes')
    return Raster(x0, z0, heights.astype(np.int16)), bases


@dataclass
class TerrainResult:
    """Everything one run computes, kept in memory until written."""

    data: bytes
    raster: Raster
    points: list[GroundPoint]
    cleaned: np.ndarray
    outliers: list[str]
    bases: dict[Tile, list[int]]


def grid_extent(scene: Scene, extent: Extent = EXTENT, tiles: Sequence[Tile] | None = None) -> tuple[Extent, tuple[Tile, ...]]:
    """Extent of the raster and the tiles it covers: every tile of the town with content, unless ``tiles`` is given."""
    covered = tuple(sorted(tiles if tiles is not None else split_scene(scene, extent)))
    return tiles_extent(covered), covered


@dataclass
class Lod2Heights:
    """What the LoD2 source reads: ground points, their cleaned heights and the outliers."""

    points: list[GroundPoint]
    cleaned: np.ndarray
    outliers: list[str]


def lod2_raster(lod2: Sequence[Lod2Building], grid: Extent, extent: Extent = EXTENT) -> tuple[Raster, Lod2Heights]:
    """Source LoD2: the raster interpolated between the ground heights of the buildings."""
    points = ground_points(lod2, extent)
    cleaned, outliers = clean(points)
    return build_raster(points, cleaned, grid), Lod2Heights(points, cleaned, outliers)


def build(
    lod2: Sequence[Lod2Building],
    scene: Scene,
    tiles: Sequence[Tile] | None = None,
    extent: Extent = EXTENT,
    raster: Raster | None = None,
) -> TerrainResult:
    """Raster over the tiles and the ground height of the LoD2 buildings in the tiles.

    Without ``raster`` the heights come from the LoD2 buildings (:func:`lod2_raster`); another source passes its own
    raster on the grid of :func:`grid_extent`. The buildings always stand on their own LoD2 ground height.
    """
    grid, covered = grid_extent(scene, extent, tiles)
    own, heights = lod2_raster(lod2, grid, extent)
    raster = own if raster is None else raster
    grounds = {p.id: p.height for p in heights.points}
    bases = building_bases(scene, covered, extent, raster, heights.outliers, grounds)
    return TerrainResult(encode(raster, bases), raster, heights.points, heights.cleaned, heights.outliers, bases)


def summary(result: TerrainResult) -> dict[str, object]:
    """Check values of the run: percentiles of the ground heights, outliers and sizes."""
    heights = np.array([p.height for p in result.points])
    low, median, high = (round(float(v), 1) for v in np.percentile(heights, [1, 50, 99]))
    return {
        'buildings': len(result.points),
        'percentile1': low,
        'median': median,
        'percentile99': high,
        'outliers': len(result.outliers),
        'nodes': list(result.raster.heights.shape[::-1]),
        'raster_min': round(float(result.raster.heights.min()) / STEPS_PER_METRE + BASE, 1),
        'raster_max': round(float(result.raster.heights.max()) / STEPS_PER_METRE + BASE, 1),
        'buildings_in_tiles': sum(len(v) for v in result.bases.values()),
        'bytes': len(result.data),
        'gzip': len(gzip.compress(result.data, 9, mtime=0)),
    }


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description='Build only terrain/lod2-terrain.dat from the LoD2 ground heights (build.py writes it too).')
    parser.add_argument('--osm', required=True, type=Path, help='OpenStreetMap XML extract (map.osm)')
    parser.add_argument('--lod2', required=True, type=Path, help='LoD2 CityGML tiles: zip file or directory')
    parser.add_argument('--out', required=True, type=Path, help='output directory, e.g. public/city')
    parser.add_argument('--spike', action='store_true', help='only the eight tiles of the first step, not the whole town')
    args = parser.parse_args(argv)
    for path in (args.osm, args.lod2):
        if not path.exists():
            parser.error(f'input not found: {path}')
    lod2, _ = read_lod2(args.lod2)
    scene = build_scene(read_osm(args.osm), lod2, EXTENT)
    result = build(lod2, scene, SPIKE_TILES if args.spike else None)
    target = args.out / TERRAIN_FILE
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_bytes(result.data)
    print(json.dumps(summary(result), indent=1))
    return 0


if __name__ == '__main__':
    raise SystemExit(main())

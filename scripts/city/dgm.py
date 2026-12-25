"""Terrain model DGM1 of the Bayerische Vermessungsverwaltung (CC BY 4.0) as the source of the height raster.

The open data come as 1 km tiles (``{east km}_{north km}.tif``): GeoTIFF, uncompressed 32 bit floats, 1 m cells in
ETRS89 / UTM 32 (EPSG:25832), heights in metres above NHN, ``-9999`` where there is no value. They are read here with
numpy alone (no GDAL), see :func:`read_tile`.

:func:`dgm_raster` samples the model on the grid of ``terrain.grid_extent`` (10 m) as the mean of the 5 x 5 m around
each node and writes the same :class:`~scripts.city.terrain.Raster` the LoD2 source writes. Nodes outside the tiles or
without a value keep the LoD2 raster. DGM1 is bare earth: no buildings and no bridges, so a road under a railway bridge
lies in its cut. Buildings keep standing on their own LoD2 ground height, which matches DGM1 (same survey office).
"""

from __future__ import annotations

import struct
from collections.abc import Sequence
from dataclasses import dataclass
from pathlib import Path

import numpy as np
from pyproj import Transformer

from .geo import METRES_PER_DEG_LAT, METRES_PER_DEG_LON, ORIGIN_LAT, ORIGIN_LON, STEPS_PER_METRE
from .terrain import BASE, Raster

_TO_UTM = Transformer.from_crs(4326, 25832, always_xy=True)
NODATA = -9999.0
#: Each raster node is the mean of the DGM1 cells within this half width (metres) around it.
WINDOW = 2

_TYPES = {1: 'B', 2: 's', 3: 'H', 4: 'I', 5: 'II', 11: 'f', 12: 'd', 16: 'Q'}
_SIZES = {1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 11: 4, 12: 8, 16: 8}


@dataclass(frozen=True)
class DgmTile:
    """One tile: easting and northing of the upper left corner of its first cell, cell size, heights (NaN: none)."""

    east: float
    north: float
    cell: float
    heights: np.ndarray  # shape (rows from north to south, columns from west to east), float32


def _tags(data: bytes) -> tuple[str, dict[int, tuple[int, ...] | tuple[float, ...] | bytes]]:
    order = {b'II': '<', b'MM': '>'}.get(data[:2])
    if order is None or struct.unpack(order + 'H', data[2:4])[0] != 42:
        raise ValueError('not a classic TIFF file')
    offset = struct.unpack(order + 'I', data[4:8])[0]
    count = struct.unpack(order + 'H', data[offset : offset + 2])[0]
    tags: dict[int, tuple[int, ...] | tuple[float, ...] | bytes] = {}
    for k in range(count):
        entry = data[offset + 2 + 12 * k : offset + 14 + 12 * k]
        tag, kind, n = struct.unpack(order + 'HHI', entry[:8])
        if kind not in _TYPES:
            continue
        size = _SIZES[kind] * n
        raw = entry[8 : 8 + size] if size <= 4 else data[struct.unpack(order + 'I', entry[8:12])[0] :][:size]
        if kind == 2:
            tags[tag] = raw
        else:
            tags[tag] = struct.unpack(order + _TYPES[kind] * n if kind != 5 else order + 'II' * n, raw)
    return order, tags


def lzw_decode(data: bytes) -> bytes:
    """TIFF LZW (MSB first, codes grow one step early, 256 clear, 257 end), as in the TIFF 6.0 specification."""
    out = bytearray()
    table: list[bytes] = [bytes([k]) for k in range(256)] + [b'', b'']
    width = 9
    buffer = 0
    bits = 0
    previous: bytes | None = None
    for byte in data:
        buffer = (buffer << 8) | byte
        bits += 8
        while bits >= width:
            bits -= width
            code = (buffer >> bits) & ((1 << width) - 1)
            if code == 256:
                table = table[:258]
                width = 9
                previous = None
                continue
            if code == 257:
                return bytes(out)
            if previous is None:
                entry = table[code]
            elif code < len(table):
                entry = table[code]
                table.append(previous + entry[:1])
            else:
                entry = previous + previous[:1]
                table.append(entry)
            out += entry
            previous = entry
            if len(table) + 1 >= (1 << width) and width < 12:
                width += 1
        buffer &= (1 << bits) - 1
    return bytes(out)


def read_tile(path: Path) -> DgmTile:
    """Read one DGM1 tile: classic TIFF, one band of 32 bit floats in strips, uncompressed or LZW without predictor,
    GeoTIFF tie point and scale."""
    data = path.read_bytes()
    order, tags = _tags(data)
    width, height = int(tags[256][0]), int(tags[257][0])
    compression = tags.get(259, (1,))[0]
    plain = tags.get(258, (0,))[0] == 32 and tags.get(339, (1,))[0] == 3 and tags.get(277, (1,))[0] == 1
    if not plain or compression not in (1, 5) or tags.get(317, (1,))[0] != 1 or 322 in tags:
        raise ValueError(f'{path.name}: only single band 32 bit float TIFF in strips, uncompressed or LZW, is supported')
    offsets, counts = tags[273], tags[279]
    strips = [data[int(o) : int(o) + int(c)] for o, c in zip(offsets, counts, strict=True)]
    raw = b''.join(lzw_decode(strip) if compression == 5 else strip for strip in strips)
    heights = np.frombuffer(raw, dtype=np.dtype(order + 'f4'), count=width * height).reshape(height, width).astype(np.float32)
    heights = np.where(heights <= NODATA + 1, np.nan, heights)
    scale, tie = tags[33550], tags[33922]
    if abs(float(scale[0]) - float(scale[1])) > 1e-9:
        raise ValueError(f'{path.name}: cells are not square')
    cell = float(scale[0])
    east = float(tie[3]) - float(tie[0]) * cell
    north = float(tie[4]) + float(tie[1]) * cell
    return DgmTile(east, north, cell, heights)


def tile_paths(directory: Path) -> list[Path]:
    """The tiles of a directory, sorted; copies such as ``name (1).tif`` are skipped."""
    return sorted(p for p in directory.glob('*.tif') if '(' not in p.name)


def _local_to_utm(xs: np.ndarray, zs: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    lon = ORIGIN_LON + xs / METRES_PER_DEG_LON
    lat = ORIGIN_LAT - zs / METRES_PER_DEG_LAT
    east, north = _TO_UTM.transform(lon, lat)
    return np.asarray(east), np.asarray(north)


def dgm_raster(tiles: Sequence[DgmTile], fallback: Raster, step: int) -> tuple[Raster, dict[str, int]]:
    """DGM1 on the grid of ``fallback`` (same origin, step and size); nodes without DGM1 keep the fallback height."""
    rows, columns = fallback.heights.shape
    xs = fallback.x0 + np.arange(columns) * step
    zs = fallback.z0 + np.arange(rows) * step
    grid_x, grid_z = np.meshgrid(xs, zs)
    east, north = _local_to_utm(grid_x.ravel(), grid_z.ravel())
    values = np.full(east.shape, np.nan)
    for tile in tiles:
        size_rows, size_columns = tile.heights.shape
        col = np.floor((east - tile.east) / tile.cell).astype(int)
        row = np.floor((tile.north - north) / tile.cell).astype(int)
        inside = (col >= 0) & (col < size_columns) & (row >= 0) & (row < size_rows)
        if not inside.any():
            continue
        # Mean of the cells around the node; at the tile border the window is cut, missing values do not count
        valid = ~np.isnan(tile.heights)
        filled = np.where(valid, tile.heights, 0.0).astype(np.float64)
        summed = np.pad(filled, ((1, 0), (1, 0))).cumsum(0).cumsum(1)
        counted = np.pad(valid.astype(np.float64), ((1, 0), (1, 0))).cumsum(0).cumsum(1)
        r, c = row[inside], col[inside]
        r0, r1 = np.clip(r - WINDOW, 0, size_rows), np.clip(r + WINDOW + 1, 0, size_rows)
        c0, c1 = np.clip(c - WINDOW, 0, size_columns), np.clip(c + WINDOW + 1, 0, size_columns)
        total = summed[r1, c1] - summed[r0, c1] - summed[r1, c0] + summed[r0, c0]
        number = counted[r1, c1] - counted[r0, c1] - counted[r1, c0] + counted[r0, c0]
        mean = np.divide(total, number, out=np.full(total.shape, np.nan), where=number > 0)
        values[inside] = mean
    found = ~np.isnan(values)
    metres = np.where(found, values, fallback.heights.ravel() / STEPS_PER_METRE + BASE).reshape(rows, columns)
    # Leicht glätten wie die LoD2-Quelle (3 x 3 binomial, der Rand wiederholt sich): weniger Rauschen, kleinere Datei
    padded = np.pad(metres, 1, mode='edge')
    kernel = ((1, 2, 1), (2, 4, 2), (1, 2, 1))
    smooth = sum(kernel[a][b] * padded[a : a + rows, b : b + columns] for a in range(3) for b in range(3)) / 16
    dm = np.rint((smooth - BASE) * STEPS_PER_METRE).astype(np.int16)
    stats = {'dgm_nodes': int(found.sum()), 'dgm_fallback_nodes': int((~found).sum()), 'dgm_tiles': len(tiles)}
    return Raster(fallback.x0, fallback.z0, dm), stats

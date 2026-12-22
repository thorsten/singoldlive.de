"""Local coordinate system, extent and quantization shared by all parts of the pipeline.

The origin lies at 48.1785 N, 10.7625 E. ``x`` points east, ``z`` points south, both in metres. The projection is the
simple equirectangular one of the prototype; over the 4 km of the town its error stays far below the decimetre grid.
"""

from __future__ import annotations

import math
from dataclasses import dataclass

ORIGIN_LAT = 48.1785
ORIGIN_LON = 10.7625
METRES_PER_DEG_LON = 111320 * math.cos(math.radians(ORIGIN_LAT))
METRES_PER_DEG_LAT = 110574

#: Quantization step of all coordinates in the binary files: one decimetre.
STEPS_PER_METRE = 10

#: Edge length of a tile in metres.
TILE_SIZE = 400


@dataclass(frozen=True)
class Extent:
    """Axis-aligned rectangle in local metres."""

    x0: float
    x1: float
    z0: float
    z1: float


#: Extent of the city model (``feld`` in the prototype).
EXTENT = Extent(-2560, 1000, -2378, 2043)


def project(lon: float, lat: float) -> tuple[float, float]:
    """Convert WGS84 longitude/latitude to local ``(x, z)`` metres."""
    return ((lon - ORIGIN_LON) * METRES_PER_DEG_LON, (ORIGIN_LAT - lat) * METRES_PER_DEG_LAT)


def quantize(value: float) -> int:
    """Round metres to integer decimetres (Python rounding, like the prototype's ``d``)."""
    return int(round(value * STEPS_PER_METRE))


def tile_of(x_dm: int, z_dm: int) -> tuple[int, int]:
    """Tile index ``(i, j)`` of a point given in decimetres; tile ``(i, j)`` covers ``[i*400, (i+1)*400)`` metres."""
    step = TILE_SIZE * STEPS_PER_METRE
    return (x_dm // step, z_dm // step)


def tile_range(extent: Extent = EXTENT) -> tuple[range, range]:
    """Ranges of tile indices ``i`` (east) and ``j`` (south) that cover the extent."""
    return (
        range(math.floor(extent.x0 / TILE_SIZE), math.floor(extent.x1 / TILE_SIZE) + 1),
        range(math.floor(extent.z0 / TILE_SIZE), math.floor(extent.z1 / TILE_SIZE) + 1),
    )

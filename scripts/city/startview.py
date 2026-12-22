"""Tiles of the start view: the ground area the start camera of the prototype sees.

The camera is given like in ``starter/stadt.js``: target ``x, y, z``, distance, azimuth (0 = from the south,
90 = from the east) and elevation in degrees. Its view frustum (vertical field of view 30 degrees) is intersected with
the ground plane; every tile whose rectangle touches that footprint belongs to the start view.
"""

from __future__ import annotations

import math
from dataclasses import dataclass

from shapely.geometry import Polygon

from .tiles import Tile, tile_box

#: Vertical field of view of the engine camera in degrees.
FIELD_OF_VIEW = 30.0
#: Far plane of the engine camera in metres.
FAR = 9000.0


@dataclass(frozen=True)
class Camera:
    """A start camera of the prototype plus the screen aspect ratio it is shown at."""

    name: str
    target: tuple[float, float, float]
    distance: float
    azimuth: float
    elevation: float
    aspect: float

    def effective_distance(self) -> float:
        """Distance after the prototype's ``lage`` stretch for narrow screens."""
        return self.distance * max(1.0, min(1.9, 1.25 / self.aspect))


#: Start views of the prototype: desktop (16:9) and phone in portrait (9:19.5).
START_CAMERAS: tuple[Camera, ...] = (
    Camera('desktop', (10, 0, 5), 1010, 14, 34, 16 / 9),
    Camera('phone', (448, 0, -55), 290, 28, 32, 9 / 19.5),
)


def _sub(a: tuple[float, ...], b: tuple[float, ...]) -> tuple[float, float, float]:
    return (a[0] - b[0], a[1] - b[1], a[2] - b[2])


def _cross(a: tuple[float, float, float], b: tuple[float, float, float]) -> tuple[float, float, float]:
    return (a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0])


def _unit(a: tuple[float, float, float]) -> tuple[float, float, float]:
    length = math.sqrt(a[0] ** 2 + a[1] ** 2 + a[2] ** 2)
    return (a[0] / length, a[1] / length, a[2] / length)


def footprint(camera: Camera) -> Polygon:
    """Ground polygon (x/z metres) seen by the camera, rays above the horizon cut at the far plane."""
    r = camera.effective_distance()
    phi = math.radians(90 - camera.elevation)
    theta = math.radians(camera.azimuth)
    tx, ty, tz = camera.target
    position = (
        tx + r * math.sin(phi) * math.sin(theta),
        ty + r * math.cos(phi),
        tz + r * math.sin(phi) * math.cos(theta),
    )
    forward = _unit(_sub(camera.target, position))
    right = _unit(_cross(forward, (0.0, 1.0, 0.0)))
    up = _cross(right, forward)
    half_v = math.tan(math.radians(FIELD_OF_VIEW / 2))
    half_h = half_v * camera.aspect
    corners = []
    for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
        d = tuple(forward[k] + right[k] * half_h * sx + up[k] * half_v * sy for k in range(3))
        t = -position[1] / d[1] if d[1] < 0 else math.inf
        length = math.sqrt(sum(c * c for c in d))
        t = min(t, FAR / length)
        corners.append((position[0] + d[0] * t, position[2] + d[2] * t))
    return Polygon(corners).convex_hull


def start_tiles(available: list[Tile], cameras: tuple[Camera, ...] = START_CAMERAS) -> list[Tile]:
    """Tiles (out of ``available``) touched by the footprint of any start camera, sorted."""
    shapes = [footprint(c) for c in cameras]
    return sorted(t for t in available if any(tile_box(t).intersects(s) for s in shapes))

"""Writes counts and checksums of every tile, decoded with the Python reference (``decode_tile``).

The frontend decoder (frontend/src/engine/decode.ts) is tested against this file, so both readers of the format agree
on every tile. Usage: python -m scripts.city.digest public/city frontend/src/engine/city-digest.json
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

from scripts.city.scene import AREA_KINDS
from scripts.city.tiles import BUILDING_KINDS, WAY_KINDS, decode_tile


def _points(lines: list[list[tuple[int, int]]]) -> tuple[int, int]:
    return sum(len(line) for line in lines), sum(x + z for line in lines for x, z in line)


def digest(data: bytes) -> dict[str, int]:
    tile = decode_tile(data)
    out: dict[str, int] = {}
    buildings = tile.get('buildings', [])
    assert isinstance(buildings, list)
    out['buildings'] = len(buildings)
    out['kinds'] = sum(BUILDING_KINDS[b['kind']] for b in buildings)
    out['height'] = sum(b['height'] for b in buildings)
    out['anchor'] = sum(b['cx'] + 2 * b['cz'] for b in buildings)
    out['vertices'] = sum(x + 2 * z + 3 * y for b in buildings for x, z, y in b.get('vertices', []))
    out['faces'] = sum(len(b.get('faces', [])) for b in buildings)
    out['roofs'] = sum(1 for b in buildings for roof, _ in b.get('faces', []) if roof)
    out['indices'] = sum(i for b in buildings for _, indices in b.get('faces', []) for i in indices)
    out['rects'] = sum(mx + 2 * mz + 3 * w + 5 * d + 7 * a for b in buildings for mx, mz, w, d, a in b.get('rects', []))
    out['ringPoints'], out['ring'] = _points([b['ring'] for b in buildings if b.get('ring')])
    areas = tile.get('areas', [])
    assert isinstance(areas, list)
    out['areas'] = len(areas)
    out['areaKinds'] = sum(AREA_KINDS.index(kind) for kind, _ in areas)
    out['areaPoints'], out['areaSum'] = _points([ring for _, rings in areas for ring in rings])
    ways = tile.get('ways', [])
    assert isinstance(ways, list)
    out['ways'] = len(ways)
    out['wayKinds'] = sum(WAY_KINDS[kind] + width for kind, width, _ in ways)
    out['wayPoints'], out['waySum'] = _points([line for _, _, line in ways])
    platforms = tile.get('platforms', [])
    assert isinstance(platforms, list)
    out['platformPoints'], out['platformSum'] = _points(platforms)
    trees = tile.get('trees', [])
    assert isinstance(trees, list)
    out['trees'] = len(trees)
    out['treeSum'] = sum(x + 2 * z + 3 * size for x, z, size in trees)
    official = tile.get('official', [])
    assert isinstance(official, list)
    out['official'] = len(official)
    out['officialSum'] = sum(x + 2 * z + 3 * height + 5 * crown for x, z, height, crown in official)
    silos = tile.get('silos', [])
    chimneys = tile.get('chimneys', [])
    assert isinstance(silos, list) and isinstance(chimneys, list)
    out['silos'] = sum(x + 2 * z + 3 * r for x, z, r in silos)
    out['chimneys'] = sum(x + 2 * z for x, z in chimneys)
    trains = tile.get('trains', [])
    assert isinstance(trains, list)
    out['trainPoints'], out['trainSum'] = _points(trains)
    return out


def tile_files(city: Path) -> list[Path]:
    """All tile files; the path and road networks have their own formats and readers (scripts/city/paths.py and
    roads.py, engine/route/graph.ts and engine/traffic.ts)."""
    return sorted(p for p in city.rglob('*.bin') if p.name not in ('paths.bin', 'roads.bin'))


def main() -> None:
    city, target = Path(sys.argv[1]), Path(sys.argv[2])
    files = tile_files(city)
    result = {str(p.relative_to(city)): digest(p.read_bytes()) for p in files}
    lines = [f'{json.dumps(name)}: {json.dumps(result[name], sort_keys=True, separators=(",", ":"))}' for name in result]
    target.write_text('{\n' + ',\n'.join(lines) + '\n}\n', encoding='utf-8')
    print(f'{len(result)} files → {target}')


if __name__ == '__main__':
    main()

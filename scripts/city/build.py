"""Command line entry: build ``public/city`` from the OSM extract and the LoD2 zip.

Usage (from the repository root)::

    python -m scripts.city.build --osm data/raw/map.osm --lod2 data/raw/schwabmuenchen-lod2.zip --out public/city

Two runs on the same inputs produce byte-identical files: random numbers use a fixed seed, all lists are written in
a defined order, and nothing depends on the clock or the machine.
"""

from __future__ import annotations

import argparse
import gzip
import hashlib
import json
import sys
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

from . import addresses, places
from .paths import build_paths, encode_paths
from .binary import FORMAT_VERSION
from .geo import EXTENT, ORIGIN_LAT, ORIGIN_LON, STEPS_PER_METRE, TILE_SIZE, Extent
from .lod2 import GmlSource, read_lod2
from .osm import OsmData, read_osm
from .scene import Scene, build_scene
from .startview import START_CAMERAS, start_tiles
from .tiles import Tile, encode_lod2, encode_osm, encode_trains, split_scene, tile_box, tile_name

#: Licence and attribution per file set. LoD2 and OSM are never mixed in one file.
SETS: dict[str, dict[str, str]] = {
    'lod2': {
        'source': '3D-Gebäudemodelle (LoD2) der Bayerischen Vermessungsverwaltung',
        'license': 'CC BY 4.0',
        'licenseUrl': 'https://creativecommons.org/licenses/by/4.0/',
        'attribution': 'Bayerische Vermessungsverwaltung – www.geodaten.bayern.de',
        'modified': 'bearbeitet: umgerechnet in lokale Meter, auf Dezimeter gerundet, in Kacheln geteilt',
    },
    'osm': {
        'source': 'OpenStreetMap',
        'license': 'ODbL 1.0',
        'licenseUrl': 'https://opendatacommons.org/licenses/odbl/1-0/',
        'attribution': '© OpenStreetMap-Mitwirkende',
        'attributionUrl': 'https://www.openstreetmap.org/copyright',
        'modified': 'vereinfacht, auf Dezimeter gerundet, in Kacheln geteilt; Bäume teils ergänzt (gezeichnet)',
    },
}

TRAINS_FILE = 'osm/trains.bin'
PATHS_FILE = 'osm/paths.bin'
ADDRESS_FILES = {'lod2': 'addresses-lod2.json', 'osm': 'addresses-osm.json'}
PLACES_FILE = 'places-osm.json'
MANIFEST = 'manifest.json'


@dataclass
class OutputFile:
    """A written file with its set and checksum."""

    path: str
    set: str
    data: bytes

    @property
    def sha256(self) -> str:
        return hashlib.sha256(self.data).hexdigest()

    @property
    def gzip_size(self) -> int:
        return len(gzip.compress(self.data, 9, mtime=0))


@dataclass
class BuildResult:
    """Files and manifest of one build, kept in memory until written."""

    files: list[OutputFile] = field(default_factory=list)
    manifest: dict[str, Any] = field(default_factory=dict)
    scene: Scene | None = None


def _sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open('rb') as handle:
        for block in iter(lambda: handle.read(1 << 20), b''):
            digest.update(block)
    return digest.hexdigest()


def assemble(
    scene: Scene,
    extent: Extent,
    osm_input: dict[str, str],
    lod2_inputs: list[GmlSource],
    osm: OsmData | None = None,
) -> BuildResult:
    """Encode tiles, train paths, addresses and places and describe them in the manifest."""
    result = BuildResult(scene=scene)
    tiles = split_scene(scene, extent)
    tile_entries: list[dict[str, Any]] = []
    for tile, content in tiles.items():
        entry: dict[str, Any] = {'i': tile[0], 'j': tile[1], 'bounds': list(tile_box(tile).bounds)}
        entry['bounds'] = [int(v) for v in entry['bounds']]
        if content.lod2:
            path = f'lod2/{tile_name(tile)}.bin'
            result.files.append(OutputFile(path, 'lod2', encode_lod2(tile, content.lod2)))
            entry['lod2'] = path
        if content.has_osm():
            path = f'osm/{tile_name(tile)}.bin'
            result.files.append(OutputFile(path, 'osm', encode_osm(tile, content)))
            entry['osm'] = path
        if 'lod2' in entry or 'osm' in entry:
            tile_entries.append(entry)
    result.files.append(OutputFile(TRAINS_FILE, 'osm', encode_trains(scene.trains)))
    for set_name, entries in addresses.collect(tiles).items():
        meta = {'format': FORMAT_VERSION, 'set': set_name, **SETS[set_name]}
        result.files.append(OutputFile(ADDRESS_FILES[set_name], set_name, addresses.encode(entries, meta)))
    named = places.collect(osm, extent) if osm is not None else []
    meta = {'format': FORMAT_VERSION, 'set': 'osm', **SETS['osm']}
    meta['modified'] = 'Auswahl benannter Orte, Lage als Mittel der Punkte, auf Dezimeter gerundet'
    result.files.append(OutputFile(PLACES_FILE, 'osm', places.encode(named, meta)))
    path_stats: dict[str, int] = {}
    if osm is not None:
        network = build_paths(osm)
        path_stats = network.stats
        result.files.append(OutputFile(PATHS_FILE, 'osm', encode_paths(network)))
    result.files.sort(key=lambda f: f.path)

    available: list[Tile] = [(e['i'], e['j']) for e in tile_entries]
    start = start_tiles(available)
    sets: dict[str, Any] = {name: dict(info) for name, info in SETS.items()}
    sets['osm']['inputs'] = [osm_input]
    sets['lod2']['inputs'] = [{'name': s.name, 'sha256': s.sha256} for s in lod2_inputs]
    digest = hashlib.sha256()
    for f in result.files:
        digest.update(f'{f.path} {f.sha256}\n'.encode())
    result.manifest = {
        'format': FORMAT_VERSION,
        'dataVersion': digest.hexdigest()[:16],
        'dataDate': osm_input.get('latestTimestamp', '')[:10],
        'origin': {'lat': ORIGIN_LAT, 'lon': ORIGIN_LON, 'x': 'east', 'z': 'south', 'unit': 'm'},
        'quantization': 1 / STEPS_PER_METRE,
        'bounds': {'x0': extent.x0, 'x1': extent.x1, 'z0': extent.z0, 'z1': extent.z1},
        'tileSize': TILE_SIZE,
        'sets': sets,
        'files': [{'path': f.path, 'set': f.set, 'bytes': len(f.data), 'sha256': f.sha256} for f in result.files],
        'tiles': tile_entries,
        'startView': {
            'cameras': [
                {
                    'name': c.name,
                    'target': list(c.target),
                    'distance': c.distance,
                    'azimuth': c.azimuth,
                    'elevation': c.elevation,
                    'aspect': round(c.aspect, 4),
                }
                for c in START_CAMERAS
            ],
            'tiles': [list(t) for t in start],
        },
        'trains': TRAINS_FILE,
        'addresses': ADDRESS_FILES,
        'places': PLACES_FILE,
        **({'paths': PATHS_FILE} if path_stats else {}),
        'stats': dict(sorted({**scene.stats, **path_stats}.items())),
    }
    return result


def build(osm_path: Path, lod2_path: Path, extent: Extent = EXTENT) -> BuildResult:
    """Read both inputs and assemble all output files in memory."""
    osm = read_osm(osm_path)
    lod2, sources = read_lod2(lod2_path)
    scene = build_scene(osm, lod2, extent)
    osm_input = {'name': osm_path.name, 'sha256': _sha256_file(osm_path), 'latestTimestamp': osm.latest_timestamp}
    return assemble(scene, extent, osm_input, sources, osm)


def write(result: BuildResult, out: Path) -> None:
    """Replace the generated files in ``out`` (stale tiles are removed, other files are left alone)."""
    for sub in ('lod2', 'osm'):
        directory = out / sub
        if directory.is_dir():
            for stale in directory.glob('*.bin'):
                stale.unlink()
    for f in result.files:
        target = out / f.path
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(f.data)
    text = json.dumps(result.manifest, ensure_ascii=False, indent=1) + '\n'
    (out / MANIFEST).write_text(text, encoding='utf-8')


def summary(result: BuildResult) -> dict[str, int]:
    """Byte and gzip sizes: total, per set and for the start view tiles."""
    sizes: dict[str, int] = {'bytes': 0, 'gzip': 0}
    start = {tuple(t) for t in result.manifest['startView']['tiles']}
    start_paths = {
        e.get(s) for e in result.manifest['tiles'] if (e['i'], e['j']) in start for s in ('lod2', 'osm')
    } | {TRAINS_FILE}
    sizes['start_gzip'] = 0
    for f in result.files:
        g = f.gzip_size
        sizes['bytes'] += len(f.data)
        sizes['gzip'] += g
        sizes[f'{f.set}_bytes'] = sizes.get(f'{f.set}_bytes', 0) + len(f.data)
        sizes[f'{f.set}_gzip'] = sizes.get(f'{f.set}_gzip', 0) + g
        if f.path in start_paths:
            sizes['start_gzip'] += g
        if f.path.startswith('addresses'):
            sizes['addresses_gzip'] = sizes.get('addresses_gzip', 0) + g
    sizes['start_tiles'] = len(start)
    sizes['files'] = len(result.files)
    return sizes


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description='Build the city tiles (public/city) from OSM and LoD2.')
    parser.add_argument('--osm', required=True, type=Path, help='OpenStreetMap XML extract (map.osm)')
    parser.add_argument('--lod2', required=True, type=Path, help='LoD2 CityGML tiles: zip file or directory')
    parser.add_argument('--out', required=True, type=Path, help='output directory, e.g. public/city')
    args = parser.parse_args(argv)
    for path in (args.osm, args.lod2):
        if not path.exists():
            parser.error(f'input not found: {path}')
    result = build(args.osm, args.lod2)
    write(result, args.out)
    assert result.scene is not None
    for warning in result.scene.warnings:
        print(f'warning: {warning}', file=sys.stderr)
    print(json.dumps({'stats': result.manifest['stats'], 'sizes': summary(result)}, indent=1))
    return 0


if __name__ == '__main__':
    raise SystemExit(main())

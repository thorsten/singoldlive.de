"""Command line entry: build ``public/city`` from the OSM extract and the LoD2 zip.

Usage (from the repository root)::

    python -m scripts.city.build --osm data/raw/map.osm --lod2 data/raw/schwabmuenchen-lod2.zip --out public/city \
        [--gtfs data/raw/avv/GTFS_AVV.zip --report var/stops-report.md] [--pois-report var/pois-report.md] \
        [--trees data/raw/baeume/schwabmuenchen-baeume.gpkg --trees-report var/trees-report.md]

Without ``--gtfs`` the bus stops come from OSM alone and ``stops-avv.json`` is not written (no lines shown).
Without ``--trees`` no ``trees/`` tiles are written and the trees are drawn as in the prototype (``scene.py``).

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
from datetime import date
from pathlib import Path
from typing import Any

from . import addresses, busreport, dgm, gtfs, places, pois, stops, terrain, treereport, trees
from .paths import build_paths, encode_paths
from .roads import build_roads, encode_roads
from .binary import FORMAT_VERSION
from .geo import EXTENT, ORIGIN_LAT, ORIGIN_LON, STEPS_PER_METRE, TILE_SIZE, Extent
from .lod2 import GmlSource, read_lod2
from .osm import OsmData, read_osm
from .scene import Scene, build_scene
from .startview import START_CAMERAS, start_tiles
from .tiles import Tile, decode_tile, encode_lod2, encode_osm, encode_trains, encode_trees, encode_water, split_scene, tile_box, tile_name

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
    'trees': {
        'source': 'Einzelbäume der Bayerischen Vermessungsverwaltung',
        'license': 'CC BY 4.0',
        'licenseUrl': 'https://creativecommons.org/licenses/by/4.0/',
        'attribution': 'Bayerische Vermessungsverwaltung – www.geodaten.bayern.de',
        'modified': (
            'bearbeitet: umgerechnet in lokale Meter, auf Dezimeter gerundet, in Kacheln geteilt; Bäume im Grundriss eines '
            'Gebäudes weggelassen; Kronenradius aus der Höhe geschätzt, neben Häusern schmaler; Bodenhöhe aus dem Gelände'
        ),
    },
    'avv': {
        'source': 'Fahrplan des Augsburger Verkehrs- und Tarifverbunds (GTFS)',
        'license': 'CC BY 4.0',
        'licenseUrl': 'https://creativecommons.org/licenses/by/4.0/',
        'attribution': 'Augsburger Verkehrs- und Tarifverbund GmbH (AVV), CC BY 4.0, bearbeitet',
        'attributionUrl': 'https://www.avv-augsburg.de',
        'modified': 'Linien je Haltestelle zusammengefasst, Ziele ausgeschrieben, Lage auf Dezimeter gerundet',
    },
}

TRAINS_FILE = 'osm/trains.bin'
WATER_FILE = 'osm/water.bin'
TERRAIN_FILE = terrain.TERRAIN_FILE
#: The height raster (set ``lod2``, same licence and office), described in the manifest under ``terrain``: from the
#: terrain model DGM1 where its tiles reach, else from the ground heights of the LoD2 buildings.
TERRAIN_INFO_DGM = {
    'source': (
        'Digitales Geländemodell (DGM1) der Bayerischen Vermessungsverwaltung; außerhalb seiner Kacheln Bodenhöhen der '
        '3D-Gebäudemodelle (LoD2)'
    ),
    'license': SETS['lod2']['license'],
    'licenseUrl': SETS['lod2']['licenseUrl'],
    'attribution': SETS['lod2']['attribution'],
    'modified': 'bearbeitet: Mittel der 5 x 5 m um jeden Knoten, leicht geglättet (Raster 10 m, Dezimeter)',
}
TERRAIN_INFO = {
    'source': 'Bodenhöhen der 3D-Gebäudemodelle (LoD2) der Bayerischen Vermessungsverwaltung',
    'license': SETS['lod2']['license'],
    'licenseUrl': SETS['lod2']['licenseUrl'],
    'attribution': SETS['lod2']['attribution'],
    'modified': 'bearbeitet: Bodenhöhe je Gebäude, dazwischen berechnet (Raster 10 m, Dezimeter); an Wiesen, Fluss und Gleisen ungenau',
}
PATHS_FILE = 'osm/paths.bin'
ROADS_FILE = 'osm/roads.bin'
ADDRESS_FILES = {'lod2': 'addresses-lod2.json', 'osm': 'addresses-osm.json'}
PLACES_FILE = 'places-osm.json'
POIS_FILE = 'pois-osm.json'
STOP_FILES = {'osm': 'stops-osm.json', 'avv': 'stops-avv.json'}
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
    #: Places with opening hours (pois-osm.json) and what their check report needs; None without OSM data
    pois: pois.Pois | None = None
    #: Official single trees as read (extent plus margin) and the inputs of their report; None without ``--trees``
    trees: list[trees.OfficialTree] | None = None
    dgm_tiles: list[dgm.DgmTile] = field(default_factory=list)
    osm: OsmData | None = None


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
    terrain_data: bytes | None = None,
    feed: gtfs.Feed | None = None,
    gtfs_input: dict[str, str] | None = None,
    dgm_inputs: list[dict[str, str]] | None = None,
    trees_input: dict[str, str] | None = None,
) -> BuildResult:
    """Encode tiles, train paths, waterways, addresses, places, places with opening hours, bus stops and the height
    raster and describe them in the manifest."""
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
        if content.official:
            path = f'trees/{tile_name(tile)}.bin'
            result.files.append(OutputFile(path, 'trees', encode_trees(tile, content.official)))
            entry['trees'] = path
        if 'lod2' in entry or 'osm' in entry or 'trees' in entry:
            tile_entries.append(entry)
    result.files.append(OutputFile(TRAINS_FILE, 'osm', encode_trains(scene.trains, scene.underpasses)))
    result.files.append(OutputFile(WATER_FILE, 'osm', encode_water(scene.ways)))
    if terrain_data is not None:
        result.files.append(OutputFile(TERRAIN_FILE, 'lod2', terrain_data))
    for set_name, entries in addresses.collect(tiles).items():
        meta = {'format': FORMAT_VERSION, 'set': set_name, **SETS[set_name]}
        result.files.append(OutputFile(ADDRESS_FILES[set_name], set_name, addresses.encode(entries, meta)))
    named = places.collect(osm, extent) if osm is not None else []
    meta = {'format': FORMAT_VERSION, 'set': 'osm', **SETS['osm']}
    meta['modified'] = 'Auswahl benannter Orte, Lage als Mittel der Punkte, auf Dezimeter gerundet'
    result.files.append(OutputFile(PLACES_FILE, 'osm', places.encode(named, meta)))
    result.pois = pois.collect(osm, extent, named) if osm is not None else pois.Pois()
    meta = {'format': FORMAT_VERSION, 'set': 'osm', **SETS['osm']}
    meta['modified'] = (
        'Auswahl von Geschäften, Praxen und Einrichtungen mit Öffnungszeiten wie eingetragen; Lage als Punkt oder Mittel '
        'der Punkte, auf Dezimeter gerundet; Punkt und Gebäude mit demselben Namen zusammengefasst'
    )
    result.files.append(OutputFile(POIS_FILE, 'osm', pois.encode(result.pois, meta)))
    stop_files = _bus_stops(result, osm, extent, feed)
    path_stats: dict[str, int] = {}
    if osm is not None:
        network = build_paths(osm)
        path_stats = network.stats
        result.files.append(OutputFile(PATHS_FILE, 'osm', encode_paths(network)))
        roads = build_roads(osm)
        path_stats = {**path_stats, **roads.stats}
        result.files.append(OutputFile(ROADS_FILE, 'osm', encode_roads(roads)))
    result.files.sort(key=lambda f: f.path)

    available: list[Tile] = [(e['i'], e['j']) for e in tile_entries]
    start = start_tiles(available)
    has_trees = any('trees' in e for e in tile_entries)
    sets: dict[str, Any] = {
        name: dict(info) for name, info in SETS.items() if (name != 'avv' or 'avv' in stop_files) and (name != 'trees' or has_trees)
    }
    if has_trees:
        sets['trees']['inputs'] = [trees_input or {}]
    sets['osm']['inputs'] = [osm_input]
    if 'avv' in sets:
        sets['avv']['inputs'] = [gtfs_input or {}]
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
        'water': WATER_FILE,
        **({'terrain': _terrain_entry(result.files, dgm_inputs)} if terrain_data is not None else {}),
        'addresses': ADDRESS_FILES,
        'places': PLACES_FILE,
        'pois': POIS_FILE,
        **({'stops': stop_files} if stop_files else {}),
        **({'paths': PATHS_FILE} if path_stats else {}),
        **({'roads': ROADS_FILE} if path_stats else {}),
        'stats': dict(sorted({**scene.stats, **path_stats}.items())),
    }
    return result


def _bus_stops(result: BuildResult, osm: OsmData | None, extent: Extent, feed: gtfs.Feed | None) -> dict[str, str]:
    """Write stops-osm.json (stops with a sign) and, with a timetable, stops-avv.json; returns the written files."""
    if osm is None:
        return {}
    found = stops.collect(osm, extent)
    avv = gtfs.collect(feed, extent) if feed is not None else None
    if avv is not None:
        busreport.confirm(found.stops, avv)
    linked = busreport.link(found.stops, avv) if avv is not None else None
    meta = {'format': FORMAT_VERSION, 'set': 'osm', **SETS['osm']}
    meta['modified'] = 'Steige je Haltestelle zusammengefasst, Lage als Mittel der Steige, auf Dezimeter gerundet; ' + (
        'nur Haltestellen mit Linie im Fahrplan' if avv is not None else 'alle benannten Haltestellen (kein Fahrplan)'
    )
    result.files.append(OutputFile(STOP_FILES['osm'], 'osm', stops.encode(busreport.with_sign(found.stops, linked), meta)))
    if feed is None or avv is None:
        return {'osm': STOP_FILES['osm']}
    meta = {'format': FORMAT_VERSION, 'set': 'avv', **SETS['avv']}
    result.files.append(OutputFile(STOP_FILES['avv'], 'avv', gtfs.encode(avv, gtfs.validity(feed), meta)))
    return dict(STOP_FILES)


def _terrain_entry(files: list[OutputFile], dgm_inputs: list[dict[str, str]] | None = None) -> dict[str, Any]:
    """Manifest entry of the height raster: path, checksum, size and licence."""
    f = next(f for f in files if f.path == TERRAIN_FILE)
    info = TERRAIN_INFO_DGM if dgm_inputs else TERRAIN_INFO
    entry: dict[str, Any] = {'path': f.path, 'set': f.set, 'bytes': len(f.data), 'sha256': f.sha256, **info}
    if dgm_inputs:
        entry['inputs'] = dgm_inputs
    return entry


def build(
    osm_path: Path,
    lod2_path: Path,
    extent: Extent = EXTENT,
    gtfs_path: Path | None = None,
    dgm_dir: Path | None = None,
    trees_path: Path | None = None,
) -> BuildResult:
    """Read the inputs and assemble all output files in memory. With ``dgm_dir`` the height raster comes from DGM1,
    with ``trees_path`` (GeoPackage of the single trees) the official trees replace the drawn ones."""
    osm = read_osm(osm_path)
    lod2, sources = read_lod2(lod2_path)
    official = trees.read_trees(trees_path, extent, trees.CROP_MARGIN) if trees_path is not None else None
    scene = build_scene(osm, lod2, extent, official=official)
    osm_input = {'name': osm_path.name, 'sha256': _sha256_file(osm_path), 'latestTimestamp': osm.latest_timestamp}
    dgm_paths = dgm.tile_paths(dgm_dir) if dgm_dir is not None else []
    dgm_inputs = [{'name': p.name, 'sha256': _sha256_file(p)} for p in dgm_paths]
    heights = None
    dgm_tiles = [dgm.read_tile(p) for p in dgm_paths]
    if lod2:
        raster = None
        if dgm_paths:
            grid, _covered = terrain.grid_extent(scene, extent)
            fallback, _lod2_heights = terrain.lod2_raster(lod2, grid, extent)
            raster, dgm_stats = dgm.dgm_raster(dgm_tiles, fallback, terrain.STEP)
            scene.stats.update(dgm_stats)
        heights = terrain.build(lod2, scene, extent=extent, raster=raster)
    feed = gtfs.read_feed(gtfs_path) if gtfs_path is not None else None
    gtfs_input = {'name': gtfs_path.name, 'sha256': _sha256_file(gtfs_path)} if gtfs_path is not None else None
    trees_input = {'name': trees_path.name, 'sha256': _sha256_file(trees_path)} if trees_path is not None else None
    result = assemble(
        scene, extent, osm_input, sources, osm, None if heights is None else heights.data, feed, gtfs_input, dgm_inputs, trees_input
    )
    result.trees = official
    result.dgm_tiles = dgm_tiles
    result.osm = osm
    return result


def trees_report(result: BuildResult, source: str, extent: Extent = EXTENT) -> str:
    """Check report of the official single trees (treereport.report) for a build with ``--trees``."""
    assert result.scene is not None and result.trees is not None and result.osm is not None
    sizes = []
    for f in result.files:
        if f.path.startswith('trees/'):
            decoded = decode_tile(f.data)
            official = decoded.get('official', [])
            assert isinstance(official, list)
            tile = decoded['tile']
            assert isinstance(tile, tuple)
            sizes.append(treereport.TileSize((int(tile[0]), int(tile[1])), len(official), len(f.data)))
    return treereport.report(result.trees, result.scene, result.osm, result.dgm_tiles, sizes, source, extent)


def stops_report(osm_path: Path, gtfs_path: Path | None, today: date, extent: Extent = EXTENT) -> str:
    """Check report of the bus stops (busreport.report) for the given inputs."""
    feed = gtfs.read_feed(gtfs_path) if gtfs_path is not None else None
    avv = gtfs.collect(feed, extent) if feed is not None else None
    valid = gtfs.validity(feed) if feed is not None else None
    return busreport.report(stops.collect(read_osm(osm_path), extent), avv, feed, valid, today)


def write(result: BuildResult, out: Path) -> None:
    """Replace the generated files in ``out`` (stale tiles are removed, other files are left alone)."""
    for sub in ('lod2', 'osm', 'trees'):
        directory = out / sub
        if directory.is_dir():
            for stale in directory.glob('*.bin'):
                stale.unlink()
    if STOP_FILES['avv'] not in {f.path for f in result.files} and (out / STOP_FILES['avv']).is_file():
        # Without a timetable no lines: an old file would otherwise stay next to the new manifest
        (out / STOP_FILES['avv']).unlink()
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
        e.get(s) for e in result.manifest['tiles'] if (e['i'], e['j']) in start for s in ('lod2', 'osm', 'trees')
    } | {TRAINS_FILE, TERRAIN_FILE}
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
    parser.add_argument('--gtfs', type=Path, help='AVV timetable (GTFS zip); without it no lines are shown')
    parser.add_argument('--report', type=Path, help='write the check report of the bus stops (Markdown) here')
    parser.add_argument('--pois-report', type=Path, help='write the check report of the places with opening hours here')
    parser.add_argument('--dgm', type=Path, help='directory with DGM1 tiles (GeoTIFF); without it the raster comes from LoD2')
    parser.add_argument('--trees', type=Path, help='GeoPackage of the official single trees; without it the trees are drawn')
    parser.add_argument('--trees-report', type=Path, help='write the check report of the official trees (Markdown) here')
    parser.add_argument('--today', type=date.fromisoformat, default=None, help='date for the report (default: today)')
    args = parser.parse_args(argv)
    for path in (args.osm, args.lod2):
        if not path.exists():
            parser.error(f'input not found: {path}')
    if args.gtfs is not None and not args.gtfs.exists():
        print(f'warning: timetable not found: {args.gtfs}; bus stops without lines', file=sys.stderr)
        args.gtfs = None
    if args.dgm is not None and not dgm.tile_paths(args.dgm):
        print(f'warning: no DGM1 tiles in {args.dgm}; raster from LoD2', file=sys.stderr)
        args.dgm = None
    if args.trees is not None and not args.trees.is_file():
        print(f'warning: single trees not found: {args.trees}; trees drawn as before', file=sys.stderr)
        args.trees = None
    result = build(args.osm, args.lod2, gtfs_path=args.gtfs, dgm_dir=args.dgm, trees_path=args.trees)
    write(result, args.out)
    if args.report is not None:
        args.report.parent.mkdir(parents=True, exist_ok=True)
        args.report.write_text(stops_report(args.osm, args.gtfs, args.today or date.today()) + '\n', encoding='utf-8')
    if args.trees_report is not None and args.trees is not None:
        args.trees_report.parent.mkdir(parents=True, exist_ok=True)
        text = trees_report(result, args.trees.name)
        args.trees_report.write_text(text + '\n', encoding='utf-8')
    if args.pois_report is not None and result.pois is not None:
        args.pois_report.parent.mkdir(parents=True, exist_ok=True)
        text = pois.report(result.pois, result.manifest['dataDate'])
        args.pois_report.write_text(text + '\n', encoding='utf-8')
    assert result.scene is not None
    for warning in result.scene.warnings:
        print(f'warning: {warning}', file=sys.stderr)
    print(json.dumps({'stats': result.manifest['stats'], 'sizes': summary(result)}, indent=1))
    return 0


if __name__ == '__main__':
    raise SystemExit(main())

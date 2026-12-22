"""Runs the prototype pipeline of ``starter/`` on local raw data, for measuring on real devices (docs/PLAN.md phase 1).

The starter scripts stay untouched: their fixed paths are replaced in memory, then they run one after another in the
output directory. The result is a static page (``index.html``, ``stadt.js``, ``daten.json``) under ``<out>/seite``, with the
measurement overlay ``messung.js`` (frame rate, load time, memory) added to the copy of ``index.html``.

Usage: python -m scripts.prototype.build --osm data/raw/map.osm --lod2 data/raw/schwabmuenchen-lod2.zip --out var/prototype
"""

from __future__ import annotations

import argparse
import os
import shutil
import zipfile
from pathlib import Path

STARTER = Path(__file__).resolve().parents[2] / 'starter'


def _run(script: str, replacements: dict[str, str]) -> None:
    """Executes a starter script with its hard-coded paths replaced, in the current directory."""
    source = (STARTER / script).read_text(encoding='utf-8')
    for old, new in replacements.items():
        if old not in source:
            raise SystemExit(f'{script}: expected path {old!r} not found, starter changed?')
        source = source.replace(old, new)
    print(f'--- {script}', flush=True)
    exec(compile(source, str(STARTER / script), 'exec'), {'__name__': '__main__'})  # noqa: S102 - own repository code


def build(osm: Path, lod2: Path, out: Path) -> Path:
    out.mkdir(parents=True, exist_ok=True)
    gml = out / 'lod2'
    if gml.exists():
        shutil.rmtree(gml)
    gml.mkdir()
    with zipfile.ZipFile(lod2) as archive:
        for name in archive.namelist():
            if name.endswith('.gml'):
                (gml / Path(name).name).write_bytes(archive.read(name))
    page = out / 'seite'
    page.mkdir(exist_ok=True)

    previous = Path.cwd()
    os.chdir(out)
    try:
        _run('lies.py', {'/mnt/user-data/uploads/82d2745e-map.osm': str(osm)})
        _run('lod2.py', {'/home/claude/lod2/6*.gml': str(gml / '6*.gml'), '/home/claude/osm/lod2.pkl': 'lod2.pkl'})
        _run('baue.py', {})
    finally:
        os.chdir(previous)

    shutil.copyfile(STARTER / 'stadt.js', page / 'stadt.js')
    shutil.copyfile(Path(__file__).with_name('messung.js'), page / 'messung.js')
    html = (STARTER / 'index.html').read_text(encoding='utf-8')
    if '</body>' not in html:
        raise SystemExit('index.html: </body> not found, starter changed?')
    # Measurement overlay for phase 1, only in this copy
    html = html.replace('</body>', '<script src="messung.js"></script>\n</body>', 1)
    (page / 'index.html').write_text(html, encoding='utf-8')
    return page


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument('--osm', type=Path, required=True)
    parser.add_argument('--lod2', type=Path, required=True, help='zip with the six CityGML tiles')
    parser.add_argument('--out', type=Path, required=True)
    args = parser.parse_args()
    page = build(args.osm.resolve(), args.lod2.resolve(), args.out.resolve())
    print(f'Fertig: {page}')


if __name__ == '__main__':
    main()

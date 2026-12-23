"""The checksums for the frontend decoder must belong to the tiles in public/city (no raw data needed)."""

from __future__ import annotations

import json
from pathlib import Path

from scripts.city.digest import digest, tile_files

REPO = Path(__file__).resolve().parents[3]


def test_frontend_digest_matches_the_committed_tiles() -> None:
    city = REPO / 'public' / 'city'
    expected = json.loads((REPO / 'frontend' / 'src' / 'engine' / 'city-digest.json').read_text(encoding='utf-8'))
    files = [str(p.relative_to(city)) for p in tile_files(city)]
    assert sorted(expected) == files, 'run: python -m scripts.city.digest public/city frontend/src/engine/city-digest.json'
    for name in files:
        assert digest((city / name).read_bytes()) == expected[name], name

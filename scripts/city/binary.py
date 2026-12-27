"""Low-level encoding of the tile files: LEB128 varints, zigzag, delta-coded polylines, sections.

See ``FORMAT.md`` for the byte layout. :class:`Writer` and :class:`Reader` are exact inverses; the reader is the
reference for the decoder of the engine and is used by the tests.
"""

from __future__ import annotations

import struct
from collections.abc import Iterable, Sequence

MAGIC = b'SLCT'
FORMAT_VERSION = 1
HEADER = struct.Struct('<4sBBHhh')

#: Data set codes in the header.
SET_CODES = {'lod2': 1, 'osm': 2, 'trees': 3}


def zigzag(value: int) -> int:
    """Map a signed integer to an unsigned one (0, -1, 1, -2, ... become 0, 1, 2, 3, ...)."""
    return value * 2 if value >= 0 else -value * 2 - 1


def unzigzag(value: int) -> int:
    """Inverse of :func:`zigzag`."""
    return value >> 1 if value % 2 == 0 else -((value + 1) >> 1)


class Writer:
    """Append-only byte buffer with varint helpers."""

    def __init__(self) -> None:
        self.buffer = bytearray()

    def u8(self, value: int) -> None:
        if not 0 <= value <= 255:
            raise ValueError(f'u8 out of range: {value}')
        self.buffer.append(value)

    def uvar(self, value: int) -> None:
        """Unsigned LEB128 varint."""
        if value < 0:
            raise ValueError(f'negative varint: {value}')
        while True:
            byte = value & 0x7F
            value >>= 7
            if value:
                self.buffer.append(byte | 0x80)
            else:
                self.buffer.append(byte)
                return

    def svar(self, value: int) -> None:
        """Signed varint (zigzag, then LEB128)."""
        self.uvar(zigzag(value))

    def polyline(self, points: Sequence[tuple[int, int]], origin: tuple[int, int] = (0, 0)) -> None:
        """Point count, then deltas; the first point relative to ``origin``, every further one to its predecessor."""
        self.uvar(len(points))
        last = origin
        for x, z in points:
            self.svar(x - last[0])
            self.svar(z - last[1])
            last = (x, z)

    def bytes(self) -> bytes:
        return bytes(self.buffer)


class Reader:
    """Sequential reader over the bytes written by :class:`Writer`."""

    def __init__(self, data: bytes, offset: int = 0, end: int | None = None) -> None:
        self.data = data
        self.offset = offset
        self.end = len(data) if end is None else end

    def at_end(self) -> bool:
        return self.offset >= self.end

    def u8(self) -> int:
        if self.offset >= self.end:
            raise ValueError('unexpected end of data')
        value = self.data[self.offset]
        self.offset += 1
        return value

    def uvar(self) -> int:
        result, shift = 0, 0
        while True:
            byte = self.u8()
            result |= (byte & 0x7F) << shift
            if byte < 0x80:
                return result
            shift += 7

    def svar(self) -> int:
        return unzigzag(self.uvar())

    def polyline(self, origin: tuple[int, int] = (0, 0)) -> list[tuple[int, int]]:
        count = self.uvar()
        x, z = origin
        points = []
        for _ in range(count):
            x += self.svar()
            z += self.svar()
            points.append((x, z))
        return points


def header(set_name: str, tile: tuple[int, int]) -> bytes:
    """File header: magic, format version, set code, reserved, tile index ``i`` and ``j`` (little-endian)."""
    return HEADER.pack(MAGIC, FORMAT_VERSION, SET_CODES[set_name], 0, tile[0], tile[1])


def read_header(data: bytes) -> tuple[str, tuple[int, int]]:
    """Validate and parse the header; returns the set name and the tile index."""
    if len(data) < HEADER.size:
        raise ValueError('file too short')
    magic, version, set_code, _, i, j = HEADER.unpack_from(data)
    if magic != MAGIC:
        raise ValueError(f'bad magic {magic!r}')
    if version != FORMAT_VERSION:
        raise ValueError(f'unsupported format version {version}')
    names = {code: name for name, code in SET_CODES.items()}
    if set_code not in names:
        raise ValueError(f'unknown set code {set_code}')
    return names[set_code], (i, j)


def section(kind: int, count: int, payload: bytes) -> bytes:
    """A section: type byte, record count and payload length as varints, payload."""
    out = Writer()
    out.u8(kind)
    out.uvar(count)
    out.uvar(len(payload))
    return out.bytes() + payload


def iter_sections(data: bytes) -> Iterable[tuple[int, int, Reader]]:
    """Yield ``(type, count, reader over the payload)`` for every section after the header."""
    reader = Reader(data, HEADER.size)
    while not reader.at_end():
        kind = reader.u8()
        count = reader.uvar()
        length = reader.uvar()
        start = reader.offset
        if start + length > len(data):
            raise ValueError('section exceeds file')
        yield kind, count, Reader(data, start, start + length)
        reader.offset = start + length

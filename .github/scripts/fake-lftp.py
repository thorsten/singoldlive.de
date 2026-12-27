#!/usr/bin/env python3
"""Nachbau von lftp für .github/scripts/deploy-ftp-test.sh: kein Netz, der „Server“ ist ein Ordner.

Versteht nur, was deploy-ftp.sh schreibt: set, open, cd, get, put, mirror -R, !Befehl. Jede übertragene Datei steht
in FAKE_FTP_LOG. FAKE_FTP_FAIL=<Text> lässt den ersten Befehl scheitern, der den Text enthält (wie ein Abbruch der
Verbindung mitten im Upload); wie lftp mit cmd:fail-exit endet der Lauf dort mit Fehler.
Selbst gebaut; ob das echte lftp sich bei all-inkl genauso verhält, zeigt erst ein Deploy.
"""
import os
import re
import shlex
import shutil
import sys

root = os.environ['FAKE_FTP_ROOT']
log = open(os.environ['FAKE_FTP_LOG'], 'a')
fail = os.environ.get('FAKE_FTP_FAIL', '')
cwd = root


def remote(path):
    return os.path.normpath(os.path.join(cwd, path))


def send(local, target):
    os.makedirs(os.path.dirname(target), exist_ok=True)
    shutil.copyfile(local, target)
    log.write(os.path.relpath(target, root) + '\n')


def mirror(args):
    ignore_time = '--ignore-time' in args
    excludes = [re.compile(args[i + 1]) for i, arg in enumerate(args) if arg == '-x']
    skip = set()
    for i, arg in enumerate(args):
        if arg == '-x':
            skip.update((i, i + 1))
    plain = [arg for i, arg in enumerate(args) if i not in skip and not arg.startswith('-')]
    source, target = plain
    for folder, dirs, files in os.walk(source):
        dirs.sort()
        for name in sorted(files):
            local = os.path.join(folder, name)
            relative = os.path.relpath(local, source)
            # lftp prüft Muster gegen den Pfad relativ zur Quelle, Verzeichnisse mit / am Ende
            parts = relative.split(os.sep)
            paths = ['/'.join(parts[:k]) + '/' for k in range(1, len(parts))] + [relative]
            if any(pattern.search(path) for pattern in excludes for path in paths):
                continue
            there = os.path.join(remote(target), relative)
            if ignore_time and os.path.exists(there) and os.path.getsize(there) == os.path.getsize(local):
                continue
            send(local, there)


for line in open(sys.argv[sys.argv.index('-f') + 1]):
    line = line.strip()
    if line == '' or line.startswith('#') or line.startswith('!') or line.startswith('set '):
        continue
    if fail and fail in line:
        print(f'fake-lftp: Abbruch bei: {line[:80]}', file=sys.stderr)
        sys.exit(1)
    words = shlex.split(line)
    command, args = words[0], words[1:]
    if command == 'open':
        continue
    if command == 'cd':
        cwd = remote(args[0])
        os.makedirs(cwd, exist_ok=True)
    elif command == 'get':
        if not os.path.exists(remote(args[0])):
            sys.exit(1)
        shutil.copyfile(remote(args[0]), args[args.index('-o') + 1])
    elif command == 'put':
        if '-O' in args:
            base = args[args.index('-O') + 1]
            local = [arg for arg in args if arg not in ('-O', base)][0]
            send(local, os.path.join(remote(base), os.path.basename(local)))
        elif '-o' in args:
            send(args[0], remote(args[args.index('-o') + 1]))
        else:
            send(args[0], remote(os.path.basename(args[0])))
    elif command == 'mirror':
        mirror(args)
    else:
        print(f'fake-lftp: unbekannter Befehl {command}', file=sys.stderr)
        sys.exit(2)

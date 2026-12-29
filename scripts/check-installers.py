#!/usr/bin/env python3
"""Checks that the installers hold the same files as this checkout.

usage: check-installers.py <folder with the installers> <empty work folder>
Needs 7z and dpkg-deb, runs on Linux. Prints what differs, exits 1 if anything does.
"""
import hashlib
import json
import os
import re
import struct
import subprocess
import sys

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OWNER = 'Austin-Metke'
# Rewritten or left out by electron-builder
GENERATED = {'package.json', 'package-lock.json'}
IGNORED = {'.gitignore', '.jshintrc'}
errors = []


def run(*args, ok=(0,), **kwargs):
    code = subprocess.run(args, stdout=subprocess.DEVNULL, **kwargs).returncode
    if code not in ok:
        raise SystemExit(f'{args[0]} failed with {code} on {args[-1]}')


def find(folder, name):
    return [os.path.join(root, name) for root, _, files in os.walk(folder) if name in files]


def tracked(folder):
    out = subprocess.run(['git', 'ls-files', '-z', folder], cwd=REPO, check=True, capture_output=True).stdout
    return [name for name in out.decode().split('\0') if name]


def read(path):
    with open(path, 'rb') as f:
        return f.read()


def asar_files(path):
    """Contents of an asar archive: {name: bytes}"""
    data = read(path)
    header_size = struct.unpack('<I', data[4:8])[0]
    length = struct.unpack('<I', data[12:16])[0]
    header = json.loads(data[16:16 + length])
    start = 8 + header_size
    files = {}

    def walk(node, prefix):
        for name, entry in node['files'].items():
            full = prefix + name
            if 'files' in entry:
                walk(entry, full + '/')
            elif entry.get('unpacked'):
                files[full] = read(os.path.join(path + '.unpacked', full))
            elif 'offset' in entry:
                offset = start + int(entry['offset'])
                files[full] = data[offset:offset + entry['size']]
    walk(header, '')
    return files


def compare(label, name, packed):
    source = read(os.path.join(REPO, name))
    if packed is None:
        errors.append(f'{label}: {name} is missing')
    elif packed != source:
        crlf = packed.replace(b'\r\n', b'\n') == source.replace(b'\r\n', b'\n')
        errors.append(f'{label}: {name} differs' + (' (line endings only)' if crlf else ''))


def check(label, folder, version):
    asar = find(folder, 'app.asar')
    if len(asar) != 1:
        errors.append(f'{label}: expected one app.asar, found {len(asar)}')
        return
    resources = os.path.dirname(asar[0])
    files = asar_files(asar[0])
    packed_version = json.loads(files['package.json'])['version']
    if packed_version != version:
        errors.append(f'{label}: version {packed_version}, expected {version}')
    names = tracked('app')
    for name in names:
        inside = name[len('app/'):]
        if inside not in GENERATED and os.path.basename(name) not in IGNORED:
            compare(label, name, files.get(inside))
    extra = ['LICENSE'] + tracked('background-images') + [n for n in tracked('castscreenApp') if n.endswith('.apk')]
    for name in extra:
        path = os.path.join(resources, name)
        compare(label, name, read(path) if os.path.exists(path) else None)
    # The place the app looks for updates
    with open(os.path.join(resources, 'app-update.yml')) as f:
        update = f.read()
    if not re.search(rf'^owner: {OWNER}$', update, re.M):
        errors.append(f'{label}: looks for updates somewhere else:\n{update}')
    print(f'{label}: version {packed_version}, {len(names) + len(extra)} files compared, updates from {OWNER}')


def main():
    installers, work = map(os.path.abspath, sys.argv[1:3])
    version = json.loads(read(os.path.join(REPO, 'package.json')))['version']
    base = f'MZD-AIO-TI-{version}'
    expected = [f'MZD-AIO-TI-Setup-{version}.exe', f'{base}-mac-arm64.dmg', f'{base}-mac-x64.dmg',
                f'{base}-linux-x86_64.AppImage', f'{base}-linux-amd64.deb']
    for name in expected:
        path = os.path.join(installers, name)
        if not os.path.exists(path):
            errors.append(f'{name} is missing')
            continue
        out = os.path.join(work, name)
        os.makedirs(out)
        if name.endswith('.exe'):
            run('7z', 'x', '-y', f'-o{out}/setup', path)
            run('7z', 'x', '-y', f'-o{out}/app', find(out, 'app-64.7z')[0])
        elif name.endswith('.deb'):
            run('dpkg-deb', '-x', path, out)
        elif name.endswith('.AppImage'):
            os.chmod(path, 0o755)
            run(path, '--appimage-extract', cwd=out)
        else:
            # 7z skips the link to /Applications and reports that as an error
            run('7z', 'x', '-y', f'-o{out}', path, ok=(0, 2))
        check(name, out, version)
        with open(path, 'rb') as f:
            print('  sha256', hashlib.file_digest(f, 'sha256').hexdigest(), os.path.getsize(path), 'bytes')
        subprocess.run(['rm', '-rf', out], check=True)
    for error in errors:
        print('ERROR', error)
    sys.exit(1 if errors else 0)


if __name__ == '__main__':
    main()

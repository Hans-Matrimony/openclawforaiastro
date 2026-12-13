"""Build the offline village index from an LGD roster and Bharatmaps GeoParquet.

Requires pyarrow and shapely for the build only. The input directory contains
villages.06Dec2026.csv, districts.06Dec2026.csv and boundaries.parquet.
"""

import argparse
from collections import Counter, defaultdict
import csv
import gzip
import hashlib
import json
from pathlib import Path
import unicodedata

import pyarrow.parquet as parquet
import shapely

SOURCE_SHA256 = {
    'villages.06Dec2026.csv': '62d92088388215b6191838929cddaf591921c8937f2bda45c714009bfbbbaee6',
    'districts.06Dec2026.csv': '08ac67303317c0cd9b84becefadebca73209eefbf6f7e87a9876daff5dcb5f10',
    'boundaries.parquet': 'b9bc5ff0d88538e85a8b7a85507511b6808820cb095eac9da14685f1b40ea1b5',
}


def norm(value):
    text = unicodedata.normalize('NFKD', value).lower()
    return ' '.join(''.join(c if c.isalnum() else ' ' for c in text
                           if not unicodedata.category(c).startswith('M')).split())


def digest(path):
    with path.open('rb') as handle:
        return hashlib.file_digest(handle, 'sha256').hexdigest()


def csv_rows(path):
    with path.open(encoding='utf-8-sig', newline='') as handle:
        yield from csv.DictReader(handle)


def boundary_points(path, villages):
    coordinates = {}
    seen = set()
    duplicates = set()
    historical = {}
    states = {v[0]: v[3] for v in villages.values()}
    districts = {v[1]: v[4] for v in villages.values()}
    columns = ['vil_lgd', 'state_lgd', 'lgd_status', 'geometry', 'vilname11',
               'dist_lgd', 'dtname', 'sdtname']
    for batch in parquet.ParquetFile(path).iter_batches(batch_size=4096, columns=columns):
        rows = []
        for row in batch.to_pylist():
            code, state = row['vil_lgd'], row['state_lgd']
            if row['lgd_status'] == 'current' and code in villages and villages[code][0] == state:
                rows.append(row)
            elif row['lgd_status'] == 'not_in_lgd' and code not in villages and state in states:
                name = (row['vilname11'] or '').strip()
                district = districts.get(row['dist_lgd']) or (row['dtname'] or '').strip()
                if norm(name) and district:
                    historical[(code, norm(name), district)] = [code, name, None, None, states[state],
                                                                 district, [], [(row['sdtname'] or '').strip()]]
        shapes = shapely.from_wkb([r['geometry'] for r in rows], on_invalid='ignore')
        points = shapely.point_on_surface(shapes)
        inside = shapely.contains(shapes, points) & shapely.is_valid(shapes)
        for row, point, usable in zip(rows, points, inside, strict=True):
            code = row['vil_lgd']
            if code in seen:
                duplicates.add(code)
            seen.add(code)
            if usable and 6 <= point.y <= 38 and 67 <= point.x <= 99:
                coordinates[code] = [point.y, point.x]
    for code in duplicates:
        coordinates.pop(code, None)
    return coordinates, len(duplicates), historical


def build(source, out):
    village_file = source / 'villages.06Dec2026.csv'
    district_file = source / 'districts.06Dec2026.csv'
    boundary_file = source / 'boundaries.parquet'
    if any(digest(source / name) != expected for name, expected in SOURCE_SHA256.items()):
        raise ValueError('Source checksums differ from the reviewed snapshots')
    villages = {}
    for row in csv_rows(village_file):
        code = int(row['Village Code'])
        if code in villages:
            raise ValueError(f'Duplicate LGD village code {code}')
        names = [row[key].strip() for key in ('Village Name (In English)', 'Village Name (In Local)')]
        villages[code] = (int(row['State Code']), int(row['District Code']), names,
                          row['State Name(In English)'].strip(), row['District Name (In English)'].strip(),
                          row['Sub-District Name (In English)'].strip())
    points, duplicates, historical = boundary_points(boundary_file, villages)
    out.mkdir(parents=True, exist_ok=True)
    buckets = defaultdict(lambda: defaultdict(list))
    mapped_by_state = Counter()
    for code, (_, _, names, state, district, taluka) in sorted(villages.items()):
        aliases = {norm(name) for name in names if name and len(name) <= 160} - {''}
        if not aliases:
            raise ValueError(f'LGD village {code} has no indexable name')
        coordinates = points.get(code, [None, None])
        row = [code, names[0] or names[1], *coordinates, state, district, [], [taluka]]
        for alias in aliases:
            bucket = hashlib.sha256(alias.encode()).hexdigest()[:2]
            buckets[bucket][alias].append(row)
        if code in points:
            mapped_by_state[state] += 1
    # An invalidated or merged village can still be a user's birthplace. It
    # may prevent a guess for a namesake but can never supply coordinates.
    for (_, alias, _), row in sorted(historical.items()):
        buckets[hashlib.sha256(alias.encode()).hexdigest()[:2]][alias].append(row)

    manifest = {'lgd_snapshot': '2026-12-06',
                'source_sha256': SOURCE_SHA256,
                'villages': len(villages), 'districts': len({r['District Code'] for r in csv_rows(district_file)}),
                'mapped_villages': len(points), 'mapped_districts': len({villages[c][1] for c in points}),
                'mapped_by_state': dict(mapped_by_state), 'duplicate_boundary_codes': duplicates,
                'historical_name_records': len(historical), 'buckets': {}}
    for bucket, entries in sorted(buckets.items()):
        data = json.dumps(entries, ensure_ascii=False, separators=(',', ':'), sort_keys=True).encode()
        if len(data) > 2 * 1024 * 1024:
            raise ValueError(f'Expanded bucket {bucket} exceeds the runtime limit')
        packed = gzip.compress(data, compresslevel=6, mtime=0)
        (out / f'{bucket}.json.gz').write_bytes(packed)
        manifest['buckets'][bucket] = {'bytes': len(packed), 'expanded_bytes': len(data),
                                       'sha256': hashlib.sha256(packed).hexdigest()}
    (out / 'manifest.json').write_bytes((json.dumps(manifest, indent=2, sort_keys=True) + '\n').encode())
    print(json.dumps({k: v for k, v in manifest.items() if k != 'buckets'}))


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('source', type=Path)
    parser.add_argument('output', type=Path)
    args = parser.parse_args()
    build(args.source, args.output)

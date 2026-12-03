"""Build bounded exact-name fallback shards from source populated places.

Run offline; no network or production writes. Coordinates always come from a
PPL point, never an administrative centroid. Existing curated IDs are excluded.
"""
import argparse
from collections import defaultdict
import gzip
import hashlib
import json
import math
from pathlib import Path
import unicodedata
from zipfile import ZipFile

parser = argparse.ArgumentParser()
parser.add_argument('--source-dir', type=Path, required=True)
parser.add_argument('--assets-dir', type=Path, required=True)
args = parser.parse_args()
source, assets = args.source_dir, args.assets_dir
expected = '8e127f4b73a977c64d0ccdb7bed97a66b1300cf927c4ffe27935fd09970b41a5'
if hashlib.sha256((source / 'IN.zip').read_bytes()).hexdigest() != expected:
    raise ValueError('Review new source provenance before rebuilding')


def normalized(value):
    chars = (c for c in unicodedata.normalize('NFKD', value)
             if not unicodedata.category(c).startswith('M'))
    return ' '.join(''.join(c.lower() if c.isalnum() else ' ' for c in chars).split())


states = {r[0]: r[2] for line in (source / 'admin1CodesASCII.txt').read_text(encoding='utf-8').splitlines()
          if (r := line.split('\t'))[0].startswith('IN.')}
districts = {r[0]: r[2] for line in (source / 'admin2Codes.txt').read_text(encoding='utf-8').splitlines()
             if (r := line.split('\t'))[0].startswith('IN.')}
existing = set()
for name in ('india-places.json', 'india-supplemental-places.json', 'india-admin-centre-places.json'):
    existing.update(r[0] for r in json.loads((assets / name).read_text(encoding='utf-8')))
with ZipFile(source / 'IN.zip') as archive:
    parents = {tuple(r[10:13]): list(dict.fromkeys([r[1], r[2], *r[3].split(',')]))
               for line in archive.open('IN.txt')
               if (r := line.decode('utf-8').rstrip('\n').split('\t'))[7] == 'ADM3' and r[8] == 'IN'}
    buckets = defaultdict(lambda: defaultdict(list))
    count = 0
    for line in archive.open('IN.txt'):
        r = line.decode('utf-8').rstrip('\n').split('\t')
        if r[7] != 'PPL' or r[8] != 'IN' or r[17] != 'Asia/Kolkata' or int(r[0]) in existing:
            continue
        state = states.get('IN.' + r[10])
        district = districts.get('IN.' + r[10] + '.' + r[11])
        if not state or not district:
            continue
        lat, lon = float(r[4]), float(r[5])
        if not (math.isfinite(lat) and math.isfinite(lon) and -90 <= lat <= 90
                and -180 <= lon <= 180 and (lat, lon) != (0, 0)):
            raise ValueError('Invalid source point: ' + r[0])
        aliases = list(dict.fromkeys(a for a in [r[1], r[2], *r[3].split(',')]
                                    if a and not a.isdigit() and len(a) <= 90
                                    and not a.startswith(('http', 'www.'))))
        qualifiers = [p for p in parents.get(tuple(r[10:13]), []) if p and len(p) <= 90]
        row = [int(r[0]), r[1], lat, lon, state, district, aliases, qualifiers]
        for alias in sorted(set(normalized(a) for a in aliases) - {''}):
            buckets[hashlib.sha256(alias.encode()).hexdigest()[:2]][alias].append(row)
        count += 1

out = assets / 'india-settlement-shards'
out.mkdir(exist_ok=True)
manifest = {'source_sha256': expected, 'records': count, 'buckets': {},
            'administrative_centroids_used': 0, 'curated_ids_excluded': len(existing)}
for key, entries in sorted(buckets.items()):
    for rows in entries.values():
        rows.sort(key=lambda row: row[0])
    data = json.dumps(entries, ensure_ascii=False, separators=(',', ':'), sort_keys=True).encode()
    packed = gzip.compress(data, mtime=0)
    (out / (key + '.json.gz')).write_bytes(packed)
    manifest['buckets'][key] = {'sha256': hashlib.sha256(packed).hexdigest(),
                               'bytes': len(packed), 'expanded_bytes': len(data)}
(out / 'manifest.json').write_text(json.dumps(manifest, indent=2) + '\n', encoding='utf-8', newline='\n')
print(json.dumps({'records': count, 'buckets': len(buckets),
                  'gzip_bytes': sum(b['bytes'] for b in manifest['buckets'].values()),
                  'administrative_centroids_used': 0, 'production_writes': 0}))

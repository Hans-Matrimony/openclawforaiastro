"""Build exact populated-place records omitted by the population threshold.

Only a uniquely named PPL matching its own ADM3 parent is retained. Coordinates
come from the PPL record, never the administrative area's centre.
"""
import argparse
from collections import defaultdict
import hashlib
import json
import math
from pathlib import Path
from zipfile import ZipFile

parser = argparse.ArgumentParser()
parser.add_argument('--source-dir', type=Path, required=True)
parser.add_argument('--assets-dir', type=Path, required=True)
args = parser.parse_args()
source = args.source_dir
assets = args.assets_dir
digest = hashlib.sha256((source / 'IN.zip').read_bytes()).hexdigest()
if digest != '8e127f4b73a977c64d0ccdb7bed97a66b1300cf927c4ffe27935fd09970b41a5':
    raise ValueError('Source snapshot changed; review its provenance before rebuilding')
with ZipFile(source / 'IN.zip') as archive:
    rows = [line.decode('utf-8').rstrip('\n').split('\t') for line in archive.open('IN.txt')]
states = {r[0]: r[2] for line in (source / 'admin1CodesASCII.txt').read_text(encoding='utf-8').splitlines()
          if (r := line.split('\t'))[0].startswith('IN.')}
districts = {r[0]: r[2] for line in (source / 'admin2Codes.txt').read_text(encoding='utf-8').splitlines()
             if (r := line.split('\t'))[0].startswith('IN.')}
parents = {tuple(r[10:13]): r[2].casefold() for r in rows if r[7] == 'ADM3' and r[8] == 'IN'}
existing = set()
for name in ('india-places.json', 'india-supplemental-places.json'):
    existing.update(r[0] for r in json.loads((assets / name).read_text(encoding='utf-8')))
matches = defaultdict(list)
for r in rows:
    key = tuple(r[10:13])
    if (r[7] == 'PPL' and r[8] == 'IN' and r[17] == 'Asia/Kolkata'
            and int(r[14] or 0) < 500 and key[2]
            and parents.get(key) == r[2].casefold()):
        matches[key].append(r)
output = []
for key, candidates in matches.items():
    if len(candidates) != 1:
        continue
    r = candidates[0]
    state = states.get('IN.' + key[0])
    district = districts.get('IN.' + key[0] + '.' + key[1])
    if int(r[0]) in existing or not state or not district:
        continue
    latitude, longitude = float(r[4]), float(r[5])
    if not (math.isfinite(latitude) and math.isfinite(longitude)
            and -90 <= latitude <= 90 and -180 <= longitude <= 180
            and (latitude, longitude) != (0, 0)):
        raise ValueError('Invalid source point: ' + r[0])
    aliases = list(dict.fromkeys(a for a in [r[1], r[2], *r[3].split(',')]
                                if a and not a.isdigit() and len(a) <= 90
                                and not a.startswith(('http', 'www.'))))
    output.append([int(r[0]), r[1], latitude, longitude, state, district, aliases])
output.sort(key=lambda r: r[0])
payload = json.dumps(output, ensure_ascii=False, separators=(',', ':')) + '\n'
(assets / 'india-admin-centre-places.json').write_text(payload, encoding='utf-8', newline='\n')
print(json.dumps({'records': len(output), 'source_sha256': digest,
                  'output_sha256': hashlib.sha256(payload.encode()).hexdigest(),
                  'bytes': len(payload.encode()), 'administrative_centroids_used': 0}))

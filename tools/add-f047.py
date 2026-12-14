#!/usr/bin/env python3
"""F-047 (1933 to 1945): add the 43 chapter cards and 58 map sites to data/history.json (Build, 14 Dec 2026).

Jeffrey's ruling 1a (14 Dec): the new rows go on top of the data the site already has, read from Dataset's six move CSVs
(read back against the Master Sheet on 14 Dec: identical). CSV text is the Sheet's displayed text, so no date serials.
Safe to run again: earlier F-047 rows are removed first. Run it again after any full rebuild with sheet-to-history-v2.py,
which does not read these rows (their Legacy tab is not Events or Communities).

USAGE  python3 tools/add-f047.py MOVE_DIR [--json data/history.json]
"""
import csv, json, re, sys
from pathlib import Path

args = sys.argv[1:]
if not args: sys.exit(__doc__)
move = Path(args[0]); out = Path(args[args.index('--json') + 1]) if '--json' in args else Path('data/history.json')
CARD_TAB, SITE_TAB = 'Chapter Cards 1933 to 1945', 'Map Sites 1933 to 1945'
BANNED = re.compile(r'palestin|disputed|\bmyth', re.I)

def read(name):
    with open(move / name, encoding='utf-8-sig', newline='') as f:
        return list(csv.DictReader(f))

def num(v):
    v = (v or '').strip()
    return int(v) if re.fullmatch(r'-?\d+', v) else None

recs = [r for r in read('Records v1.csv') if r['Legacy tab'] in (CARD_TAB, SITE_TAB) and r['Status'] == 'LOCKED']
places = {p['Place ID']: p for p in read('Places.csv')}
figs = {}
for f in read('Figures v1.csv'):
    if f['Origin tab'] == SITE_TAB and f['Status'] == 'LOCKED' and f['Kind'] == 'Death toll at the site':
        figs[f['Record ID']] = f
links = {}
for l in read('Record Links.csv'):
    if l['Source tab'] == CARD_TAB and l['Linked ID'].startswith('MS-'):
        links.setdefault(l['Record ID'], []).append(l['Linked ID'])

d = json.loads(out.read_text(encoding='utf-8')); S = d['sheet']
new_ids = {r['ID'] for r in recs}
for k in ('events', 'cards', 'eraAssignment'):
    S[k] = [x for x in S[k] if x['id'] not in new_ids]
S['sites'] = []

cards = sorted([r for r in recs if r['Legacy tab'] == CARD_TAB], key=lambda r: int(r['Display order']))
sites = sorted([r for r in recs if r['Legacy tab'] == SITE_TAB], key=lambda r: r['ID'])
assert len(cards) == 43 and len(sites) == 58, (len(cards), len(sites))

need = set()
for r in cards + sites:
    for k in ('Card title', 'Card description', 'Card date'):
        assert not BANNED.search(r[k] or ''), (r['ID'], k)
    assert r['Card status'] == 'approved', r['ID']
    s, e = num(r['Start year']), num(r['End year'])
    assert s is not None and 1933 <= s <= 1945 and (e is None or s <= e <= 1945), (r['ID'], s, e)
    assert r['Place ID'] in places, (r['ID'], r['Place ID'])
    need.add(r['Place ID'])

have = {p['id'] for p in S['places']}
added_places = 0
for pid in sorted(need - have):
    p = places[pid]; lat, lon = float(p['Latitude']), float(p['Longitude'])
    assert -90 <= lat <= 90 and -180 <= lon <= 180, pid
    S['places'].append({'id': pid, 'historicalName': p['Historical name'], 'modernName': p['Modern equivalent'], 'role': p['Role'],
                        'lat': lat, 'lon': lon, 'landOfIsrael': p['Land of Israel?'].strip().lower() == 'yes',
                        **({'mapLabel': p['Map label']} if p['Map label'] else {})})
    added_places += 1

for r in cards:
    s, e = num(r['Start year']), num(r['End year'])
    S['events'].append({'id': r['ID'], 'startYear': s, 'endYear': e, 'dateDisplay': r['Display date'], 'placeId': r['Place ID'],
                        'movementIds': [], 'evidenceIds': [], 'hasCard': True})
    S['cards'].append({'id': r['ID'], 'recordId': r['ID'], 'type': 'Event', 'date': r['Card date'], 'title': r['Card title'],
                       'description': r['Card description'], 'status': 'approved', 'startYear': s, 'endYear': e, 'placeId': r['Place ID'],
                       **({'siteIds': links[r['ID']]} if r['ID'] in links else {})})
    S['eraAssignment'].append({'id': r['ID'], 'era': 8, 'runsPast': None})

for r in sites:
    s, e = num(r['Start year']), num(r['End year']); f = figs.get(r['ID'])
    fig = None
    if f:
        n = f['Figure'].replace(',', '').strip()
        assert n.isdigit(), (r['ID'], f['Figure'])
        fig = '{:,} {}'.format(int(n), f['Unit'].strip())
        assert not BANNED.search(fig)
    S['sites'].append({'id': r['ID'], 'type': r['Family'], 'kind': 'camp' if r['Family'] == 'Camp' else 'massacre',
                       'date': r['Card date'], 'title': r['Card title'], 'description': r['Card description'],
                       'status': 'approved', 'startYear': s, 'endYear': e, 'placeId': r['Place ID'], **({'figure': fig} if fig else {})})

d['timeline']['end'] = 1945
S['meta']['counts'].update({k: len(S[k]) for k in ('places', 'events', 'cards', 'eraAssignment', 'sites')})
S['meta']['f047'] = 'F-047 1933 to 1945 added 14 Dec 2026 from the Dataset move CSVs (tools/add-f047.py)'
out.write_text(json.dumps(d, ensure_ascii=False, indent=2), encoding='utf-8')
print(f'cards {len(cards)}, sites {len(sites)}, figures {sum(1 for x in S["sites"] if "figure" in x)}, new places {added_places}, timeline end 1945')

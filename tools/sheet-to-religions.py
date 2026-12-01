#!/usr/bin/env python3
"""Religions loader (3.8.0): reads the three anchor tabs of the Master Sheet export and writes data/religions.json for religions.html.

    python3 tools/sheet-to-religions.py EXPORT.xlsx [--out data/religions.json] [--dry-run]

Tabs and rows (Design to Build, 30 Nov; Jeffrey 30 Nov):
  * Judaism      : tab "Jewish Anchors", every LOCKED row.
  * Christianity : tab "Catholic Anchors", LOCKED rows whose Group is "Christianity". One gold layer; no branch colouring.
  * Islam        : tab "Islam Presence", LOCKED rows.
Rules:
  * Only LOCKED rows are written. Anything else is counted and skipped.
  * Every snapshot year is written, to the present day (Jeffrey 1 Dec, 3b: replaces the 1932 end and Design's rule that Jewish 1950 and 2000 must not show).
  * Each anchor keeps its own snapshot entries: [radius km, intensity]. Intensity 5 / 3 / 1 is the level; 0 means the presence ended.
    A year with no row for an anchor is left out: the page shows nothing for it there and never carries the previous year forward.
  * Written per anchor: id, name, latitude, longitude, snapshots. NOT written: notes, sources, source rules, provisional flags,
    "Country or area today" (orientation only), or any certainty wording.
  * The tabs are read by header name, never by column position. Problems are reported, never fixed.
Needs: python3, openpyxl. Never commit the export.
"""
import argparse, datetime, hashlib, json, sys
from pathlib import Path

END_YEAR = 9999   # Jeffrey 1 Dec (3b): bring everything to the present day; no 1932 cut-off
LAYERS = [
    # id, page name, tab, id column, name column, group required
    ('judaism', 'Judaism', 'Jewish Anchors', 'Anchor ID', 'Anchor name', None),
    ('christianity', 'Christianity', 'Catholic Anchors', 'Anchor ID', 'Anchor name', 'Christianity'),
    ('islam', 'Islam', 'Islam Presence', 'Place', 'Place', None),
]
NEED = ['Snapshot year', 'Latitude', 'Longitude', 'Radius km', 'Intensity', 'Status']


def num(v):
    if v is None or v == '':
        return None
    try:
        return float(v)
    except (TypeError, ValueError):
        return None


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('export')
    ap.add_argument('--out', default='data/religions.json')
    ap.add_argument('--dry-run', action='store_true')
    a = ap.parse_args()
    import openpyxl
    wb = openpyxl.load_workbook(a.export, read_only=True, data_only=True)
    out = {'note': 'Written by tools/sheet-to-religions.py from the Master Sheet. Only LOCKED rows; snapshot years up to %d.' % END_YEAR,
           'source': Path(a.export).name, 'sha256': hashlib.sha256(Path(a.export).read_bytes()).hexdigest()[:16],
           'written': datetime.date.today().isoformat(), 'end': END_YEAR, 'layers': []}
    problems = []
    for lid, name, tab, idcol, namecol, group in LAYERS:
        if tab not in wb.sheetnames:
            problems.append('missing tab: ' + tab)
            continue
        rows = list(wb[tab].iter_rows(values_only=True))
        head = [str(h).strip() if h is not None else '' for h in rows[0]]
        col = {h: i for i, h in enumerate(head) if h}
        for need in NEED + [idcol, namecol] + (['Group'] if group else []):
            if need not in col:
                problems.append('%s: no column "%s"' % (tab, need))
        if any(p.startswith(tab + ':') for p in problems):
            continue
        anchors, skipped, late = {}, 0, 0
        for n, r in enumerate(rows[1:], start=2):
            if not any(v not in (None, '') for v in r):
                continue
            if str(r[col['Status']] or '').strip() != 'LOCKED' or (group and str(r[col['Group']] or '').strip() != group):
                skipped += 1
                continue
            y, lat, lon, km, k = (num(r[col[c]]) for c in ('Snapshot year', 'Latitude', 'Longitude', 'Radius km', 'Intensity'))
            key = str(r[col[idcol]] or '').strip()
            if None in (y, lat, lon, km, k) or not key:
                problems.append('%s row %d: missing year, position, radius, intensity or %s' % (tab, n, idcol))
                continue
            if y > END_YEAR:
                late += 1
                continue
            if k not in (0, 1, 3, 5):
                problems.append('%s row %d: intensity %s is not 0, 1, 3 or 5' % (tab, n, k))
            a_ = anchors.setdefault(key, {'id': key, 'name': str(r[col[namecol]] or '').strip(), 'lat': lat, 'lon': lon, 's': {}})
            yk = str(int(y))
            if yk in a_['s']:
                problems.append('%s row %d: %s has two rows for %s' % (tab, n, key, yk))
            a_['s'][yk] = [km, k]
        years = sorted({int(y) for an in anchors.values() for y in an['s']})
        out['layers'].append({'id': lid, 'name': name, 'years': years, 'anchors': sorted(anchors.values(), key=lambda x: x['id'])})
        print('%-13s %4d anchors, %4d entries, years %s; skipped %d not LOCKED, %d after %d' % (
            name, len(anchors), sum(len(x['s']) for x in anchors.values()), years, skipped, late, END_YEAR))
    for p in problems:
        print('PROBLEM', p)
    if problems:
        sys.exit(1)
    if not a.dry_run:
        Path(a.out).write_text(json.dumps(out, ensure_ascii=False, separators=(',', ':')) + '\n')
        print('wrote', a.out)


if __name__ == '__main__':
    main()

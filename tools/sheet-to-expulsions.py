#!/usr/bin/env python3
"""Expulsions loader (3.8.0): reads Records v1 of the Master Sheet export and writes data/expulsions.json, the extra cards for expulsions.html.

    python3 tools/sheet-to-expulsions.py EXPORT.xlsx [--out data/expulsions.json] [--dry-run]

Rows (Jeffrey, 1 Dec: "wait for Dataset to add places, but add what you have"; later 3b: to the present day, no 1932 stop):
  * Records v1 rows whose Page is "Expulsions" and Status is LOCKED, any year.
  * The 23 Our History expulsion cards (Legacy event type "Expulsion") are NOT written here: the page takes them from data/history.json.
Written per card: id, type, title, date (from Start year: "733 BCE" or "1290"), startYear, placeId (when Dataset has added one), and
description (Card description when Dataset has written one; otherwise empty). Card status is written when present.
NEVER written: Internal notes, Note for Jeffrey, Display date wording (it can carry certainty words such as "debated"), evidence status,
sources, people-affected counts, modern country.
Problems are reported, never fixed. Needs: python3, openpyxl. Never commit the export.
"""
import argparse, datetime, hashlib, json, sys
from pathlib import Path

END_YEAR = 9999   # Jeffrey 1 Dec (3b): bring everything to the present day; no 1932 cut-off
NEED = ['ID', 'Type', 'Title', 'Page', 'Start year', 'Place ID', 'Status', 'Card title', 'Card description', 'Card status']


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('export')
    ap.add_argument('--out', default='data/expulsions.json')
    ap.add_argument('--dry-run', action='store_true')
    a = ap.parse_args()
    import openpyxl
    wb = openpyxl.load_workbook(a.export, read_only=True, data_only=True)
    rows = list(wb['Records v1'].iter_rows(values_only=True))
    head = [str(h).strip() if h is not None else '' for h in rows[0]]
    col = {h: i for i, h in enumerate(head) if h}
    miss = [c for c in NEED if c not in col]
    if miss:
        sys.exit('Records v1 has no column ' + ', '.join(miss))
    v = lambda r, c: r[col[c]]
    cards, late, problems = [], 0, []
    for n, r in enumerate(rows[1:], start=2):
        if str(v(r, 'Page') or '').strip() != 'Expulsions' or str(v(r, 'Status') or '').strip() != 'LOCKED':
            continue
        try:
            y = int(round(float(v(r, 'Start year'))))
        except (TypeError, ValueError):
            problems.append('row %d %s: no start year' % (n, v(r, 'ID')))
            continue
        if y > END_YEAR:
            late += 1
            continue
        c = {'id': str(v(r, 'ID')).strip(), 'type': str(v(r, 'Type') or 'Expulsion').strip(),
             'title': str(v(r, 'Card title') or v(r, 'Title') or '').strip(), 'date': ('%d BCE' % -y) if y < 0 else str(y),
             'startYear': y, 'endYear': None, 'placeId': (str(v(r, 'Place ID')).strip() or None) if v(r, 'Place ID') else None,
             'description': str(v(r, 'Card description') or '').strip(), 'status': str(v(r, 'Card status') or 'LOCKED').strip()}
        if not c['title']:
            problems.append('row %d %s: no title' % (n, c['id']))
            continue
        cards.append(c)
    cards.sort(key=lambda c: (c['startYear'], c['id']))
    for p in problems:
        print('PROBLEM', p)
    print('%d cards (%d with a place, %d with card text); %d after %d left out' % (
        len(cards), sum(1 for c in cards if c['placeId']), sum(1 for c in cards if c['description']), late, END_YEAR))
    if problems:
        sys.exit(1)
    if not a.dry_run:
        out = {'note': 'Written by tools/sheet-to-expulsions.py from Records v1 (Page = Expulsions, LOCKED, up to %d).' % END_YEAR,
               'source': Path(a.export).name, 'sha256': hashlib.sha256(Path(a.export).read_bytes()).hexdigest()[:16],
               'written': datetime.date.today().isoformat(), 'cards': cards}
        Path(a.out).write_text(json.dumps(out, ensure_ascii=False, indent=0) + '\n')
        print('wrote', a.out)


if __name__ == '__main__':
    main()

#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Split canonical book_data.json into app/src/book_index.json and app/public/chapters/<id>.json."""
import json
import os

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
SRC = os.path.join(ROOT, 'book_data.json')
IDX_OUT = os.path.join(ROOT, 'app', 'src', 'book_index.json')
CH_DIR = os.path.join(ROOT, 'app', 'public', 'chapters')


def main():
    with open(SRC, encoding='utf-8') as f:
        d = json.load(f)

    os.makedirs(CH_DIR, exist_ok=True)
    for fn in os.listdir(CH_DIR):
        if fn.endswith('.json'):
            os.remove(os.path.join(CH_DIR, fn))

    index_data = {k: v for k, v in d.items() if k != 'chapters'}
    index_data['chapters'] = []

    for ch in d['chapters']:
        meta = {k: v for k, v in ch.items() if k not in ('blocks', 'paragraphs')}
        meta['hasArabic'] = any(b.get('kind') == 'arabic' for b in ch.get('blocks', []))
        index_data['chapters'].append(meta)

        payload = {'id': ch['id'], 'blocks': ch.get('blocks', [])}
        with open(os.path.join(CH_DIR, f"{ch['id']}.json"), 'w', encoding='utf-8') as out:
            json.dump(payload, out, ensure_ascii=False, separators=(',', ':'))

    with open(IDX_OUT, 'w', encoding='utf-8') as out:
        json.dump(index_data, out, ensure_ascii=False, separators=(',', ':'))

    print(f"Wrote {IDX_OUT} and {len(index_data['chapters'])} chapter files in {CH_DIR}")


if __name__ == '__main__':
    main()

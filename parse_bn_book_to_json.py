#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Parse bn-source Bengali chapters + English archive metadata into book_data.json."""

import glob
import json
import os
import re

BASE = os.path.dirname(os.path.abspath(__file__))
BN_DIR = os.path.join(BASE, 'bn-source')
EN_MD = os.path.join(BASE, 'tagore-song-translations-2005-2020.md')

BN_DIGITS = str.maketrans('0123456789', '০১২৩৪৫৬৭৮৯')


def to_bn(n):
    return str(n).translate(BN_DIGITS)


def parse_file(path):
    txt = open(path, encoding='utf-8').read()
    parts = re.split(r'^===(?:CH\s*(\d+)|FRONT:(\w+))===\s*$', txt, flags=re.M)
    out = []
    for i in range(1, len(parts), 3):
        ch, fr, body = parts[i], parts[i + 1], parts[i + 2]
        out.append((int(ch) if ch else None, fr, body))
    return out


def blocks_of(body):
    lines = body.split('\n')
    blocks, i, sticky = [], 0, None
    while i < len(lines):
        ln = lines[i].rstrip()
        if not ln.strip():
            i += 1
            continue
        if ln.startswith('# '):
            blocks.append({'kind': 'title', 'text': ln[2:].strip()})
            i += 1
            sticky = None
            continue
        if ln.startswith('## '):
            blocks.append({'kind': 'subtitle', 'text': ln[3:].strip()})
            i += 1
            continue
        if ln.startswith('@label'):
            blocks.append({'kind': 'label', 'text': ln[6:].strip()})
            i += 1
            sticky = None
            continue
        if ln.startswith('@source'):
            blocks.append({'kind': 'source', 'text': ln[7:].strip()})
            i += 1
            sticky = None
            continue
        if ln.startswith('@orig'):
            blocks.append({'kind': 'orig'})
            i += 1
            continue

        matched_special = False
        for mk, kind in (('@roman', 'roman'), ('@ar', 'arabic')):
            if ln.startswith(mk):
                first = ln[len(mk):].strip()
                buf = [first] if first else []
                i += 1
                while i < len(lines) and lines[i].strip() and not lines[i].startswith('@'):
                    buf.append(lines[i].rstrip())
                    i += 1
                blocks.append({'kind': kind, 'lines': buf})
                sticky = kind
                matched_special = True
                break
        if matched_special:
            continue

        if ln.startswith('@v'):
            buf = [ln[3:].strip()]
            i += 1
            while i < len(lines) and lines[i].strip() and not lines[i].startswith('@'):
                buf.append(lines[i].strip())
                i += 1
            blocks.append({'kind': 'verse', 'lines': buf})
            sticky = 'verse'
            continue

        buf = [ln.strip()]
        i += 1
        while i < len(lines) and lines[i].strip() and not lines[i].startswith('@'):
            buf.append(lines[i].strip())
            i += 1
        keep = sticky and max(len(x) for x in buf) <= 120
        if keep:
            blocks.append({'kind': sticky, 'lines': buf})
        else:
            blocks.append({'kind': 'prose', 'text': '\n'.join(buf)})
            sticky = None
    return blocks


def load_orig_lines(num):
    p = os.path.join(BN_DIR, f'orig_bn_{num:02d}.txt')
    if not os.path.exists(p):
        return []
    raw = open(p, encoding='utf-8').read()
    return [line.rstrip() for line in raw.split('\n')]


def load_en_meta():
    """Extract English titles, transliterations, dates, and URLs from tagore-song-translations-2005-2020.md."""
    if not os.path.exists(EN_MD):
        return {}
    txt = open(EN_MD, encoding='utf-8').read()
    meta = {}
    pattern = re.compile(
        r'^##\s+(\d+)\.\s+(.+?)\s+—\s+[“"](.+?)[”"]\s*$',
        flags=re.M,
    )
    matches = list(pattern.finditer(txt))
    for idx, m in enumerate(matches):
        num = int(m.group(1))
        translit = m.group(2).strip()
        en_title = m.group(3).strip()
        start = m.end()
        end = matches[idx + 1].start() if idx + 1 < len(matches) else len(txt)
        section = txt[start:end]
        pub_m = re.search(r'\*\*Published:\*\*\s*(\S+)', section)
        url_m = re.search(r'\*\*Source:\*\*\s*(\S+)', section)
        meta[num] = {
            'transliteration': translit,
            'englishTitle': en_title,
            'publishedDate': pub_m.group(1).strip() if pub_m else '',
            'sourceUrl': url_m.group(1).strip() if url_m else '',
        }
    return meta


def flatten_paragraphs(blocks, orig_lines=None):
    """Produce plain text paragraphs array for word counting and schema compatibility."""
    paras = []
    for b in blocks:
        k = b['kind']
        if k in ('title', 'subtitle'):
            continue
        if k == 'orig':
            if orig_lines:
                txt = '\n'.join(l for l in orig_lines if l.strip())
                if txt:
                    paras.append(txt)
        elif k in ('verse', 'roman', 'arabic'):
            txt = '\n'.join(b['lines']).strip()
            if txt:
                paras.append(txt)
        elif k in ('prose', 'label', 'source'):
            txt = b.get('text', '').strip()
            if txt:
                paras.append(txt)
    return paras


def count_words(paragraphs):
    total = 0
    for p in paragraphs:
        total += len([w for w in re.split(r'\s+', p.strip()) if w])
    return total


def main():
    sel = json.load(open(os.path.join(BN_DIR, 'sel.json'), encoding='utf-8'))
    sel.sort(key=lambda x: x['published'])
    sel_urls = {i + 1: item.get('url', '') for i, item in enumerate(sel)}
    sel_dates = {i + 1: item.get('published', '')[:10] for i, item in enumerate(sel)}

    toc_pages_path = os.path.join(BN_DIR, 'toc_pages.json')
    toc_pages = json.load(open(toc_pages_path, encoding='utf-8')).get('pages', []) if os.path.exists(toc_pages_path) else []

    en_meta = load_en_meta()

    raw_chapters = {}
    front_blocks = []
    for path in sorted(glob.glob(os.path.join(BN_DIR, 'tr_*.md'))) + [os.path.join(BN_DIR, 'front.md')]:
        for ch, fr, body in parse_file(path):
            if ch:
                raw_chapters[ch] = blocks_of(body)
            else:
                front_blocks = blocks_of(body)

    chapters = []

    # 1. Preface (ভূমিকা)
    preface_title = next((b['text'] for b in front_blocks if b['kind'] == 'title'), 'ভূমিকা')
    preface_subtitle = next((b['text'] for b in front_blocks if b['kind'] == 'subtitle'), '')
    preface_body = [b for b in front_blocks if b['kind'] not in ('title', 'subtitle')]
    preface_paras = flatten_paragraphs(preface_body)
    preface_wc = count_words(preface_paras)
    p_start = toc_pages[0] if len(toc_pages) > 0 else 5
    p_end = (toc_pages[1] - 1) if len(toc_pages) > 1 else p_start + 4
    chapters.append({
        'id': 'intro',
        'number': 0,
        'kind': 'preface',
        'badge': 'ভূমিকা',
        'title': preface_title,
        'subtitle': preface_subtitle,
        'englishTitle': 'Preface — From Song to Song',
        'startPage': p_start,
        'endPage': max(p_start, p_end),
        'wordCount': preface_wc,
        'readTimeMinutes': max(1, round(preface_wc / 180)),
        'blocks': preface_body,
        'paragraphs': preface_paras,
    })

    # 2. Chapters 1..19
    sources_entries = []
    for n in range(1, 20):
        blocks = raw_chapters[n]
        title = next((b['text'] for b in blocks if b['kind'] == 'title'), f'অধ্যায় {to_bn(n)}')
        orig_raw = load_orig_lines(n)
        orig_clean = [l for l in orig_raw]
        has_orig = any(l.strip() for l in orig_clean)

        # Resolve @orig placeholders & preserve exact block order
        resolved_blocks = []
        source_text = ''
        for b in blocks:
            if b['kind'] == 'title':
                continue
            if b['kind'] == 'orig':
                if has_orig:
                    resolved_blocks.append({'kind': 'orig', 'lines': orig_clean})
                continue
            if b['kind'] == 'source':
                source_text = b['text']
                resolved_blocks.append(b)
                continue
            resolved_blocks.append(b)

        meta = en_meta.get(n, {})
        url = meta.get('sourceUrl') or sel_urls.get(n, '')
        pub_date = meta.get('publishedDate') or sel_dates.get(n, '')

        paras = flatten_paragraphs(resolved_blocks, orig_clean if has_orig else None)
        wc = count_words(paras)

        # toc_pages: [preface, ch1..ch19, appendix]
        s_page = toc_pages[n] if len(toc_pages) > n else (10 + n * 4)
        e_page = (toc_pages[n + 1] - 1) if len(toc_pages) > n + 1 else s_page + 3

        chapters.append({
            'id': f'chapter_{n}',
            'number': n,
            'kind': 'song',
            'badge': f'অধ্যায় {to_bn(n)}',
            'title': title,
            'subtitle': meta.get('englishTitle', ''),
            'transliteration': meta.get('transliteration', ''),
            'englishTitle': meta.get('englishTitle', ''),
            'publishedDate': pub_date,
            'sourceUrl': url,
            'startPage': s_page,
            'endPage': max(s_page, e_page),
            'wordCount': wc,
            'readTimeMinutes': max(1, round(wc / 180)),
            'blocks': resolved_blocks,
            'paragraphs': paras,
        })

        sources_entries.append({
            'number': n,
            'title': title,
            'englishTitle': meta.get('englishTitle', ''),
            'source': source_text.replace('সূত্র:', '').strip(),
            'publishedDate': pub_date,
            'url': url,
        })

    # 3. Appendix (পরিশিষ্ট — সূত্রপঞ্জি)
    app_blocks = [
        {
            'kind': 'prose',
            'text': 'এই বইয়ের প্রতিটি অধ্যায়ের মূল লেখা প্রথমে প্রকাশিত হয়েছিল «টেকনোলজি অফ দ্য হার্ট» ব্লগে (২০০৫–২০২০)। নিচে প্রতিটি গানের তারিখ, সূত্র ও ঠিকানা দেওয়া হলো, যাতে পাঠক মূল লেখাগুলো মিলিয়ে দেখতে পারেন।',
        },
        {
            'kind': 'sources_list',
            'items': sources_entries,
        },
        {
            'kind': 'prose',
            'text': 'সব লেখা একত্রে পড়তে: https://www.techofheart.one/',
        },
    ]
    app_paras = [app_blocks[0]['text']] + [
        f"{to_bn(s['number'])}. {s['title']} — {s['source']} {s['url']}".strip()
        for s in sources_entries
    ]
    app_wc = count_words(app_paras)
    a_start = toc_pages[20] if len(toc_pages) > 20 else 102
    chapters.append({
        'id': 'bibliography',
        'number': 20,
        'kind': 'appendix',
        'badge': 'পরিশিষ্ট',
        'title': 'সূত্রপঞ্জি',
        'subtitle': 'Sources & Archive Index (2005–2020)',
        'englishTitle': 'Sources & Archive Index',
        'startPage': a_start,
        'endPage': a_start + 3,
        'wordCount': app_wc,
        'readTimeMinutes': max(1, round(app_wc / 180)),
        'blocks': app_blocks,
        'paragraphs': app_paras,
    })

    total_pages = a_start + 3
    total_words = sum(c['wordCount'] for c in chapters)

    book = {
        'title': 'রবীন্দ্রনাথ ও সুফি',
        'subtitle': 'রবীন্দ্রনাথের গান ও তার ভাবানুবাদ',
        'englishTitle': 'Tagore Meets Sufi',
        'author': 'সাদিক মোহাম্মদ আলম',
        'compiler': 'সাদিক মোহাম্মদ আলম',
        'originalPoet': 'রবীন্দ্রনাথ ঠাকুর',
        'publisher': 'টেকনোলজি অফ দ্য হার্ট (techofheart.one)',
        'publicationDate': '২০২৬',
        'span': '২০০৫–২০২০',
        'totalSongs': 19,
        'totalPages': total_pages,
        'totalWords': total_words,
        'totalChapters': len(chapters),
        'description': '২০০৫ থেকে ২০২০ পর্যন্ত পনেরো বছরে সংকলিত রবীন্দ্রনাথ ঠাকুরের উনিশটি গান, তার ভাবানুবাদ এবং কুরআন, হাদিস ও সুফি ঐতিহ্যের আলোকে সাদিক মোহাম্মদ আলমের অন্তরঙ্গ পাঠ।',
        'chapters': chapters,
    }

    out_root = os.path.join(BASE, 'book_data.json')
    with open(out_root, 'w', encoding='utf-8') as f:
        json.dump(book, f, ensure_ascii=False, indent=2)

    app_src = os.path.join(BASE, 'app', 'src')
    os.makedirs(app_src, exist_ok=True)
    out_app = os.path.join(app_src, 'book_data.json')
    with open(out_app, 'w', encoding='utf-8') as f:
        json.dump(book, f, ensure_ascii=False, indent=2)

    print(f'Wrote {out_root} and {out_app}')
    print(f'Chapters: {len(chapters)} (preface + 19 songs + appendix), total words: {total_words}')


if __name__ == '__main__':
    main()

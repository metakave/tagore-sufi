#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Two-pass build: render with Word, read real page numbers from the PDF, rebuild the TOC."""
import json, os, re, subprocess, unicodedata
import fitz
import build as B

BASE = os.path.dirname(os.path.abspath(__file__))
DOCX = os.path.join(BASE, 'book.docx')
PDF  = os.path.join(BASE, 'book_w.pdf')


def skel(s):
    s = unicodedata.normalize('NFD', s)
    s = ''.join(ch for ch in s if '\u0980' <= ch <= '\u09ff')      # Bengali block only
    s = ''.join(ch for ch in s if unicodedata.category(ch) not in ('Mn', 'Mc'))
    return s


def word_pdf(docx, pdf):
    if os.path.exists(pdf):
        os.remove(pdf)
    script = f'''tell application "Microsoft Word"
  repeat with i from (count of documents) to 1 by -1
    if name of document i is "book.docx" then close document i saving no
  end repeat
  open POSIX file "{docx}"
  delay 2
  set d to active document
  save as d file name "{pdf}" file format format PDF
  delay 3
  close d saving no
end tell'''
    r = subprocess.run(['osascript', '-e', script], capture_output=True, text=True)
    if r.returncode:
        print('WORD ERR', r.stderr[:400])
    return os.path.exists(pdf)


TEAL = 0x144d3f

def find_pages(pdf):
    """Locate headings by their teal colour + display size (text-extraction safe)."""
    doc = fitz.open(pdf)
    cands = []
    for pno in range(doc.page_count):
        for blk in doc[pno].get_text('dict')['blocks']:
            if blk.get('type') != 0: continue
            for line in blk.get('lines', []):
                for sp in line.get('spans', []):
                    if sp['color'] == TEAL and 17 <= sp['size'] <= 24:
                        cands.append((pno + 1, round(sp['size'], 1)))
                        break
    doc.close()
    # order: TOC title (20pt), preface (22pt), 19 chapters (19pt), appendix (19pt)
    pages = sorted({p for p, _ in cands})
    seq = []
    for p, sz in cands:
        if p not in [x[0] for x in seq]:
            seq.append((p, sz))
    out = [x[0] for x in seq][1:]      # drop the সূচিপত্র title itself
    if len(out) != 21:
        print('   !! heading pages found:', len(out), out)
    return out, 0


def run():
    B.build(toc_pages=None, outfile=DOCX)
    assert word_pdf(DOCX, PDF), 'Word conversion failed'
    pages, npages = find_pages(PDF)
    print('pass1 pages:', pages, 'of', npages)

    for attempt in range(3):
        B.build(toc_pages=pages, outfile=DOCX)
        assert word_pdf(DOCX, PDF), 'Word conversion failed'
        pages2, npages2 = find_pages(PDF)
        print(f'verify #{attempt+1}:', 'OK' if pages2 == pages else f'changed -> {pages2}')
        pages, npages = pages2, npages2
        if pages2 == pages:
            break

    json.dump({'pages': pages, 'total': npages}, open(os.path.join(BASE, 'toc_pages.json'), 'w'))
    print('TOTAL PAGES', npages)
    return pages


if __name__ == '__main__':
    run()

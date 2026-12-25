#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Build the Bengali book 'রবীন্দ্রনাথ ও সুফি' as a .docx from the chapter markdown files."""
import re, glob, os
from docx import Document
from docx.shared import Mm, Pt, RGBColor
from docx.enum.text import WD_ALIGN_PARAGRAPH, WD_TAB_ALIGNMENT, WD_TAB_LEADER
from docx.enum.section import WD_SECTION
from docx.oxml.ns import qn
from docx.oxml import OxmlElement

BASE = os.path.dirname(os.path.abspath(__file__))
BN = str.maketrans('0123456789', '০১২৩৪৫৬৭৮৯')
def bn(n): return str(n).translate(BN)

FONT = 'Noto Serif Bengali'
HEADF = 'Noto Sans Bengali'
INK = RGBColor(0x1a, 0x1a, 0x1a)
GREY = RGBColor(0x6b, 0x6b, 0x6b)
ACCENT = RGBColor(0x14, 0x4d, 0x3f)   # deep teal, echoes the cover


# ---------- low level helpers ----------
def set_rfonts(el, name):
    """Force ascii/hAnsi/cs/eastAsia fonts on a run or style element."""
    rPr = el.get_or_add_rPr() if hasattr(el, 'get_or_add_rPr') else el
    rFonts = rPr.find(qn('w:rFonts'))
    if rFonts is None:
        rFonts = OxmlElement('w:rFonts'); rPr.append(rFonts)
    for a in ('w:ascii', 'w:hAnsi', 'w:cs', 'w:eastAsia'):
        rFonts.set(qn(a), name)


def style_run(run, size=None, bold=None, italic=None, color=None, font=FONT):
    run.font.name = font
    set_rfonts(run._element, font)
    if size:  run.font.size = Pt(size)
    if bold is not None: run.font.bold = bold
    if italic is not None: run.font.italic = italic
    if color is not None: run.font.color.rgb = color
    # complex-script size, otherwise Word ignores sz for Indic text
    rPr = run._element.get_or_add_rPr()
    if size:
        szCs = rPr.find(qn('w:szCs'))
        if szCs is None:
            szCs = OxmlElement('w:szCs'); rPr.append(szCs)
        szCs.set(qn('w:val'), str(int(size * 2)))
    return run


def para(doc, align=WD_ALIGN_PARAGRAPH.JUSTIFY, before=0, after=6, spacing=1.38,
         left=0, first=0, keep=False):
    p = doc.add_paragraph()
    pf = p.paragraph_format
    pf.alignment = align
    pf.space_before = Pt(before)
    pf.space_after = Pt(after)
    pf.line_spacing = spacing
    if left: pf.left_indent = Mm(left)
    if first: pf.first_line_indent = Mm(first)
    pf.keep_with_next = keep
    return p


def add_rich(p, text, size, bold=False, color=INK, italic=False):
    """Add text supporting **bold** inline markers."""
    for i, chunk in enumerate(re.split(r'\*\*(.+?)\*\*', text)):
        if not chunk: continue
        r = p.add_run(chunk)
        style_run(r, size=size, bold=(bold or i % 2 == 1), italic=italic, color=color)
    return p


def add_lines(p, lines, size, bold=False, color=INK, italic=False):
    for k, line in enumerate(lines):
        if k: p.add_run().add_break()
        add_rich(p, line, size, bold=bold, color=color, italic=italic)
    return p


def heading(doc, text, size=19, before=0, after=14, color=None):
    p = doc.add_paragraph(style='Heading 1')
    pf = p.paragraph_format
    pf.alignment = WD_ALIGN_PARAGRAPH.LEFT
    pf.space_before = Pt(before); pf.space_after = Pt(after)
    pf.line_spacing = 1.15
    pf.keep_with_next = True
    style_run(p.add_run(text), size=size, bold=True, color=(color or ACCENT), font=HEADF)
    return p


def field(p, instr, size=9, color=GREY):
    r = p.add_run(); style_run(r, size=size, color=color)
    f1 = OxmlElement('w:fldChar'); f1.set(qn('w:fldCharType'), 'begin')
    it = OxmlElement('w:instrText'); it.set(qn('xml:space'), 'preserve'); it.text = instr
    f2 = OxmlElement('w:fldChar'); f2.set(qn('w:fldCharType'), 'end')
    r._element.append(f1); r._element.append(it); r._element.append(f2)


def footer_page_number(section):
    f = section.footer
    p = f.paragraphs[0] if f.paragraphs else f.add_paragraph()
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    for r in list(p.runs): r._element.getparent().remove(r._element)
    field(p, ' PAGE ', size=9)


# ---------- document setup ----------
def new_doc():
    doc = Document()
    st = doc.styles['Normal']
    st.font.name = FONT
    st.font.size = Pt(11.5)
    set_rfonts(st.element, FONT)
    st.paragraph_format.line_spacing = 1.38
    st.paragraph_format.space_after = Pt(6)
    return doc


def setup_section(sec, cover=False):
    sec.page_width, sec.page_height = Mm(148), Mm(210)
    if cover:
        sec.left_margin = sec.right_margin = Mm(0)
        sec.top_margin = sec.bottom_margin = Mm(0)
        sec.header_distance = sec.footer_distance = Mm(0)
    else:
        sec.left_margin = sec.right_margin = Mm(17)
        sec.top_margin = Mm(18); sec.bottom_margin = Mm(16)
        sec.header_distance = Mm(9); sec.footer_distance = Mm(9)


# ---------- parsing ----------
def parse_file(path, tag=None):
    """Return list of chapter dicts: {num, title, blocks:[(kind, payload)]}"""
    txt = open(path).read()
    parts = re.split(r'^===(?:CH\s*(\d+)|FRONT:(\w+))===\s*$', txt, flags=re.M)
    out = []
    for i in range(1, len(parts), 3):
        ch, fr, body = parts[i], parts[i + 1], parts[i + 2]
        out.append((int(ch) if ch else None, fr, body))
    return out


def blocks_of(body):
    """Parse a chapter body into a list of (kind, payload)."""
    lines = body.split('\n')
    blocks, i, sticky = [], 0, None
    while i < len(lines):
        ln = lines[i].rstrip()
        if not ln.strip():
            i += 1; continue
        if ln.startswith('# '):
            blocks.append(('title', ln[2:].strip())); i += 1; sticky = None; continue
        if ln.startswith('## '):
            blocks.append(('subtitle', ln[3:].strip())); i += 1; continue
        if ln.startswith('@label'):
            blocks.append(('label', ln[6:].strip())); i += 1; sticky = None; continue
        if ln.startswith('@source'):
            blocks.append(('source', ln[7:].strip())); i += 1; sticky = None; continue
        if ln.startswith('@orig'):
            blocks.append(('orig', None)); i += 1; continue
        for mk, kind in (('@roman', 'roman'), ('@ar', 'arabic')):
            if ln.startswith(mk):
                first = ln[len(mk):].strip()
                buf = [first] if first else []
                i += 1
                while i < len(lines) and lines[i].strip() and not lines[i].startswith('@'):
                    buf.append(lines[i].rstrip()); i += 1
                blocks.append((kind, buf)); sticky = kind; break
        else:
            if ln.startswith('@v'):
                buf = [ln[3:].strip()]
                i += 1
                while i < len(lines) and lines[i].strip() and not lines[i].startswith('@'):
                    buf.append(lines[i].strip()); i += 1
                blocks.append(('verse', buf)); sticky = 'verse'; continue
            # prose paragraph: gather until blank line
            buf = [ln.strip()]; i += 1
            while i < len(lines) and lines[i].strip() and not lines[i].startswith('@'):
                buf.append(lines[i].strip()); i += 1
            # sticky verse-type only continues while the block still looks like verse
            keep = sticky and max(len(x) for x in buf) <= 120
            blocks.append((sticky if keep else 'prose', buf))
            if not keep:
                sticky = None
    return blocks


def orig_lines(num):
    p = os.path.join(BASE, f'orig_bn_{num:02d}.txt')
    if not os.path.exists(p): return []
    return [l.rstrip() for l in open(p).read().split('\n') if l.strip()]


# ---------- rendering ----------
def render_block(doc, kind, payload, num=None):
    if kind == 'label':
        p = para(doc, WD_ALIGN_PARAGRAPH.LEFT, before=10, after=5, spacing=1.1, keep=True)
        r = p.add_run(payload.upper() if payload.isascii() else payload)
        style_run(r, size=9.5, bold=True, color=ACCENT, font=HEADF)
    elif kind == 'verse':
        p = para(doc, WD_ALIGN_PARAGRAPH.LEFT, before=4, after=8, spacing=1.38, left=8)
        for k, line in enumerate(payload):
            if k: p.add_run().add_break()
            add_rich(p, line, 12)
    elif kind == 'roman':
        p = para(doc, WD_ALIGN_PARAGRAPH.LEFT, before=4, after=8, spacing=1.3, left=8)
        for k, line in enumerate(payload):
            if k: p.add_run().add_break()
            add_rich(p, line, 9.5, color=GREY, italic=True)
    elif kind == 'arabic':
        p = para(doc, WD_ALIGN_PARAGRAPH.RIGHT, before=6, after=8, spacing=1.7)
        jc = p._p.get_or_add_pPr()
        bidi = OxmlElement('w:bidi'); bidi.set(qn('w:val'), '1'); jc.append(bidi)
        for k, line in enumerate(payload):
            if k: p.add_run().add_break()
            add_rich(p, line, 14)
    elif kind == 'orig':
        ls = orig_lines(num) if num else []
        if ls:
            p = para(doc, WD_ALIGN_PARAGRAPH.LEFT, before=4, after=10, spacing=1.5, left=8)
            for k, line in enumerate(ls):
                if k: p.add_run().add_break()
                add_rich(p, line, 12.5)
    elif kind == 'source':
        p = para(doc, WD_ALIGN_PARAGRAPH.LEFT, before=10, after=0, spacing=1.15)
        add_rich(p, payload, 8.5, color=GREY, italic=True)
    else:  # prose
        text = '\n'.join(payload)
        if text.startswith('—'):
            p = para(doc, WD_ALIGN_PARAGRAPH.RIGHT, before=0, after=6, spacing=1.2)
            add_lines(p, payload, 10, color=GREY, italic=True)
        else:
            p = para(doc)
            add_lines(p, payload, 11.5)


# ---------- build ----------
SOURCES = []   # filled while rendering chapters, printed in the appendix

def chapter_urls():
    import json as _j
    p = os.path.join(BASE, 'sel.json')
    if not os.path.exists(p): p = os.path.join(BASE, '..', 'sel.json')
    sel = _j.load(open(p))
    sel.sort(key=lambda x: x['published'])
    return {i + 1: p['url'] for i, p in enumerate(sel)}

def build(toc_pages=None, outfile=None):
    chapters, front = {}, None
    for path in sorted(glob.glob(os.path.join(BASE, 'tr_*.md'))) + [os.path.join(BASE, 'front.md')]:
        for ch, fr, body in parse_file(path):
            if ch: chapters[ch] = blocks_of(body)
            else: front = blocks_of(body)

    doc = new_doc()
    # ---- cover ----
    sec = doc.sections[0]; setup_section(sec, cover=True)
    p = doc.add_paragraph(); p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    p.paragraph_format.space_after = Pt(0)
    p.add_run().add_picture(os.path.join(BASE, 'cover_a5.png'), width=Mm(148), height=Mm(210))

    # ---- body section ----
    sec2 = doc.add_section(WD_SECTION.NEW_PAGE)

    # ---- title page ----
    for _ in range(4): doc.add_paragraph()
    p = para(doc, WD_ALIGN_PARAGRAPH.CENTER, after=4, spacing=1.1)
    style_run(p.add_run('রবীন্দ্রনাথ ও সুফি'), size=30, bold=True, color=ACCENT, font=HEADF)
    p = para(doc, WD_ALIGN_PARAGRAPH.CENTER, before=6, after=30, spacing=1.2)
    style_run(p.add_run('রবীন্দ্রনাথের গান ও তার ভাবানুবাদ'), size=13, color=GREY)
    p = para(doc, WD_ALIGN_PARAGRAPH.CENTER, after=4)
    style_run(p.add_run('সাদিক মোহাম্মদ আলম'), size=15, bold=True)
    p = para(doc, WD_ALIGN_PARAGRAPH.CENTER, before=26, after=2)
    style_run(p.add_run('টেকনোলজি অফ দ্য হার্ট'), size=10.5, color=GREY)
    p = para(doc, WD_ALIGN_PARAGRAPH.CENTER, after=0)
    style_run(p.add_run('টেকঅফহার্ট ডট ওয়ান'), size=10.5, color=GREY)

    # ---- imprint ----
    doc.add_page_break()
    p = para(doc, WD_ALIGN_PARAGRAPH.LEFT, before=40, after=10)
    style_run(p.add_run('রবীন্দ্রনাথ ও সুফি'), size=11, bold=True)
    IMPRINT = [
        'রবীন্দ্রনাথের গান ও তার ভাবানুবাদ',
        'সাদিক মোহাম্মদ আলম',
        '',
        'প্রথম সংস্করণ: ২০২৬',
        'প্রকাশনা: টেকনোলজি অফ দ্য হার্ট (টেকঅফহার্ট ডট ওয়ান)',
        '',
        'এই বইয়ের লেখাগুলোর প্রথম প্রকাশ: টেকনোলজি অফ দ্য হার্ট-এ, ২০০৫–২০২০',
        'মূল গান: রবীন্দ্রনাথ ঠাকুর',
        'ভাবানুবাদ ও টীকা: সাদিক মোহাম্মদ আলম',
        'প্রচ্ছদ: লেখকের নিজস্ব সংকলন',
        '',
        '© সাদিক মোহাম্মদ আলম',
        'এই সংস্করণের বাংলা ভাবানুবাদ ও টীকা লেখকের নিজের।',
        'বইটির কোনো অংশ পুনর্মুদ্রণের আগে প্রকাশকের অনুমতি নেওয়া প্রয়োজন।',
    ]
    for line in IMPRINT:
        p = para(doc, WD_ALIGN_PARAGRAPH.LEFT, after=3, spacing=1.2)
        style_run(p.add_run(line), size=9.5, color=GREY)

    # ---- table of contents ----
    doc.add_page_break()
    p = para(doc, WD_ALIGN_PARAGRAPH.LEFT, after=14)
    style_run(p.add_run('সূচিপত্র'), size=20, bold=True, color=ACCENT, font=HEADF)

    toc = [('ভূমিকা', 'গান থেকে গানের দিকে')]
    for n in range(1, 20):
        title = next(payload for kind, payload in chapters[n] if kind == 'title')
        toc.append((f'অধ্যায় {bn(n)}', title))
    toc.append(('পরিশিষ্ট', 'সূত্রপঞ্জি'))

    for idx, (label, title) in enumerate(toc):
        p = para(doc, WD_ALIGN_PARAGRAPH.LEFT, before=0, after=2.5, spacing=1.05)
        p.paragraph_format.tab_stops.add_tab_stop(Mm(108), WD_TAB_ALIGNMENT.RIGHT, WD_TAB_LEADER.DOTS)
        style_run(p.add_run(label + '  '), size=9.5, color=GREY)
        style_run(p.add_run(title), size=10.5, bold=False)
        pg = ''
        if toc_pages and idx < len(toc_pages):
            pg = bn(toc_pages[idx])
        style_run(p.add_run('\t' + pg), size=9.5, color=GREY)

    # ---- preface ----
    doc.add_page_break()
    for kind, payload in front:
        if kind == 'title':
            heading(doc, payload, size=22, after=4)
        elif kind == 'subtitle':
            p = para(doc, WD_ALIGN_PARAGRAPH.LEFT, after=16, keep=True)
            style_run(p.add_run(payload), size=13, color=GREY)
        else:
            render_block(doc, kind, payload)

    # ---- chapters ----
    for n in range(1, 20):
        doc.add_page_break()
        blocks = chapters[n]
        title = next(payload for kind, payload in blocks if kind == 'title')
        p = para(doc, WD_ALIGN_PARAGRAPH.LEFT, before=6, after=2, spacing=1.0, keep=True)
        style_run(p.add_run('অধ্যায়  ' + bn(n)), size=9.5, bold=True, color=GREY, font=HEADF)
        heading(doc, f'{bn(n)}. {title}', size=19, after=14)
        mode = None
        for kind, payload in blocks:
            if kind == 'title': continue
            if kind == 'source':
                SOURCES.append((n, title, payload)); mode = None
                render_block(doc, kind, payload, num=n); continue
            if kind in ('verse', 'roman', 'orig', 'arabic'):
                mode = 'verse'
            elif kind in ('label', 'prose') and kind == 'label':
                mode = None
            elif kind == 'prose' and mode == 'verse':
                kind = 'verse'
            render_block(doc, kind, payload, num=n)

    # ---- appendix ----
    doc.add_page_break()
    p = para(doc, WD_ALIGN_PARAGRAPH.LEFT, before=6, after=12, keep=True)
    style_run(p.add_run('পরিশিষ্ট'), size=9.5, bold=True, color=GREY, font=HEADF)
    heading(doc, 'সূত্রপঞ্জি', size=19, after=12)
    p = para(doc, after=10)
    add_rich(p, 'এই বইয়ের প্রতিটি অধ্যায়ের মূল লেখা প্রথমে প্রকাশিত হয়েছিল «টেকনোলজি অফ দ্য হার্ট» ব্লগে। '
                'নিচে তারিখ ও ঠিকানা দেওয়া হলো, যাতে পাঠক মূল লেখাগুলো মিলিয়ে দেখতে পারেন।', 10.5)
    # urls from the md compiled earlier are appended by the caller via URLS list
    urls = chapter_urls()
    for n, title, payload in SOURCES:
        p = para(doc, WD_ALIGN_PARAGRAPH.LEFT, before=8, after=0, spacing=1.1)
        style_run(p.add_run(f'{bn(n)}. '), size=9.5, bold=True, color=ACCENT)
        style_run(p.add_run(title), size=10, bold=True)
        p2 = para(doc, WD_ALIGN_PARAGRAPH.LEFT, before=1, after=0, spacing=1.1, left=6)
        style_run(p2.add_run(payload.replace('সূত্র:', '').strip()), size=8.5, color=GREY)
        p3 = para(doc, WD_ALIGN_PARAGRAPH.LEFT, before=0, after=0, spacing=1.1, left=6)
        style_run(p3.add_run(urls.get(n, '')), size=8, color=GREY)
    p = para(doc, before=14, after=0)
    add_rich(p, 'সব লেখা একত্রে পড়তে: টেকঅফহার্ট ডট ওয়ান', 9.5, color=GREY)

    # ---- sections & footers (authoritative) ----
    s0, s1 = doc.sections[0], doc.sections[1]
    setup_section(s0, cover=True)
    setup_section(s1)
    f0 = s0.footer
    f0.is_linked_to_previous = False
    for p_ in f0.paragraphs:
        for r_ in list(p_.runs):
            r_._element.getparent().remove(r_._element)
    f1 = s1.footer
    f1.is_linked_to_previous = False
    footer_page_number(s1)

    cp = doc.core_properties
    cp.title = 'রবীন্দ্রনাথ ও সুফি'
    cp.author = 'সাদিক মোহাম্মদ আলম'
    cp.subject = 'রবীন্দ্রনাথের গান ও তার ভাবানুবাদ'
    cp.language = 'bn-BD'

    import json as _json
    out = outfile or os.path.join(BASE, 'book_pass1.docx')
    doc.save(out)
    return out, len(toc)


if __name__ == '__main__':
    out, n = build()
    print('pass1 ->', out, 'toc entries', n)

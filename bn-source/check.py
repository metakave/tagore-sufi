import re, glob
ALLOW = {'mp3','mp','http','https','www','techofheart','one','com','in','pdf','CH'}
bad={}
for fn in sorted(glob.glob('tr_*.md')+glob.glob('front.md')):
    lines=open(fn).read().split('\n')
    inroman=False
    for ln in lines:
        if ln.startswith('@roman') or ln.startswith('@ar'): inroman=True; continue
        if ln.startswith('@') or ln.startswith('==='): inroman=False
        if not ln.strip(): continue
        if ln.strip()=='@orig': continue
        if inroman: continue
        if ln.startswith('@label') or ln.startswith('@source') or ln.startswith('#'): continue
        for m in re.finditer(r"[A-Za-z][A-Za-z'’\-]+", ln):
            w=m.group()
            if w in ALLOW or w.lower() in ALLOW: continue
            bad.setdefault(w, []).append((fn, ln[:100]))
        for m in re.finditer(r'[\u0600-\u06FF\u4E00-\u9FFF\u0400-\u04FF\uAC00-\uD7AF]', ln):
            bad.setdefault('FOREIGN:'+m.group(), []).append((fn, ln[:100]))
if not bad: print('OK: no stray Latin words')
for w,o in sorted(bad.items()): print(f'{w:18s} x{len(o)}  {o[0][0]} :: {o[0][1]}')

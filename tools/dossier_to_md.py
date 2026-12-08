"""Convert the dossier HTML into GitHub-flavoured Markdown."""
import re, subprocess, sys
from bs4 import BeautifulSoup

src, out = sys.argv[1], sys.argv[2]
soup = BeautifulSoup(open(src, encoding='utf-8').read(), 'html.parser')
new = lambda tag, text=None, **kw: (lambda t: (t.append(text) if text is not None else None, t)[1])(soup.new_tag(tag, **kw))

# Images: point at the repo's own assets so the .md renders on GitHub.
for img in soup.find_all('img'):
    img['src'] = re.sub(r'^file://.*/assets/img/', 'assets/img/', img['src'])
    img['alt'] = img.get('alt') or 'NAVI image'

# Cover -> title block.
cover = soup.find(class_='cover')
title = new('h1', 'NAVI — Project Dossier')
sub = new('p'); sub.append(new('strong', 'Navigation Assistant for Visitor Interaction')); sub.append(' · Everything in one place · December 2026')
tag = new('p', cover.find(class_='tag').get_text(' ', strip=True))
meta = new('ul')
for d in cover.select('.meta div'):
    li = new('li'); b = d.find('b'); li.append(new('strong', b.get_text())); b.extract(); li.append(': ' + d.get_text(' ', strip=True)); meta.append(li)
img = cover.find('img'); img.extract()
cover.replace_with(title); title.insert_after(sub); sub.insert_after(tag); tag.insert_after(img); img.insert_after(meta)

# Contents -> linked list.
toc = soup.find(class_='toc')
ol = toc.find('ol'); ul = new('ul')
for sec in soup.select('section[id^=s]'):
    h2 = sec.find('h2'); num = h2.find(class_='num').get_text(); name = h2.get_text().replace(num, '', 1).strip()
    h2.clear(); h2.append(f'{num} · {name}')
    slug = re.sub(r'[^\w\- ]', '', f'{num} · {name}'.lower()).strip().replace(' ', '-')
    li = new('li'); li.append(new('a', f'{num} · {name}', href='#' + slug)); ul.append(li)
ol.replace_with(ul)

# Stat tiles -> bullet list.
for st in soup.find_all(class_='stats'):
    u = new('ul')
    for d in st.find_all('div', recursive=False):
        li = new('li'); li.append(new('strong', d.find('b').get_text())); li.append(' — ' + d.find('span').get_text()); u.append(li)
    st.replace_with(u)

# Architecture diagram -> numbered flow.
arch = soup.find(class_='arch')
if arch:
    o = new('ol')
    for d in arch.find_all('div', recursive=False):
        li = new('li'); li.append(new('strong', d.find('h4').get_text() + ' — ' + d.find('p').get_text()))
        li.append(': ' + d.find_all('p')[1].get_text() + ' (' + d.find('span').get_text() + ')'); o.append(li)
    links = [i.get_text() for i in arch.find_all('i')]
    p = new('p'); p.append(new('em', 'Links: ' + ' · '.join(l.rstrip(' →') for l in links)))
    arch.replace_with(o); o.insert_after(p)
for pb in soup.find_all(class_='pilotbar'):
    p = new('p'); p.append(new('strong', pb.get_text())); pb.replace_with(p)
for s in soup.find_all(class_='states'):
    p = new('p'); p.append(new('code', ' → '.join(x.get_text() for x in s.find_all('span')))); s.replace_with(p)

# Callouts -> blockquotes.
for c in soup.find_all(class_='callout'):
    c.name = 'blockquote'; c.attrs = {}

# Figures: keep image(s), caption as italic paragraph.
for f in soup.find_all('figure'):
    cap = f.find('figcaption'); p = new('p')
    for im in f.find_all('img'): p.append(im); p.append(' ')
    f.insert_before(p)
    if cap: c = new('p'); c.append(new('em', cap.get_text(' ', strip=True))); f.insert_before(c)
    f.decompose()

# The three-column "computed / estimated / absent" table reads better as three lists.
for t in soup.find_all('table', class_='three-col'):
    heads = [th.get_text() for th in t.find_all('th')]
    cells = [[li.get_text(' ', strip=True) for li in td.find_all('li')] for td in t.find_all('td')]
    frag = []
    for h, c in zip(heads, cells):
        p = new('p'); p.append(new('strong', h)); frag.append(p)
        u = new('ul')
        for item in c: u.append(new('li', item))
        frag.append(u)
    for x in frag: t.insert_before(x)
    t.decompose()
# Table cells that hold lists -> plain text joined by "; ".
for td in soup.find_all(['td', 'th']):
    for l in td.find_all(['ul', 'ol']):
        l.replace_with('; '.join(li.get_text(' ', strip=True) for li in l.find_all('li')))
# Key-value tables (no header row) need one for Markdown.
for t in soup.find_all('table'):
    if not t.find('thead'):
        thead = new('thead'); tr = new('tr'); tr.append(new('th', 'Item')); tr.append(new('th', 'Detail')); thead.append(tr); t.insert(0, thead)
    for th in t.select('tbody th'):
        th.name = 'td'; inner = list(th.contents); th.clear(); s = new('strong'); [s.append(x) for x in inner]; th.append(s)

for s in soup.find_all('style'): s.decompose()
body = str(soup.body)
md = subprocess.run(['pandoc', '-f', 'html', '-t', 'gfm-raw_html', '--wrap=none'], input=body, capture_output=True, text=True, check=True).stdout
md = re.sub(r'\n{3,}', '\n\n', md).strip() + '\n'
open(out, 'w', encoding='utf-8').write(md)
print(out, len(md.splitlines()), 'lines')

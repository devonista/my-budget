"""Dependency-free checks for the GitHub Pages export."""
from pathlib import Path
from html.parser import HTMLParser
from urllib.parse import urlsplit, unquote
from collections import Counter
import re
import json
import struct

ROOT = Path(__file__).resolve().parents[1]

class Page(HTMLParser):
    def __init__(self):
        super().__init__()
        self.ids = []
        self.refs = []
        self.tags = []
        self.credits_hidden = False
        self.inline_scripts = 0
        self.style_tags = 0
    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        self.tags.append((tag, a))
        if 'id' in a:
            self.ids.append(a['id'])
        if tag in ('script', 'img') and a.get('src'):
            self.refs.append(a['src'])
        if tag == 'link' and a.get('href'):
            self.refs.append(a['href'])
        if tag == 'script' and not a.get('src'):
            self.inline_scripts += 1
        if tag == 'style':
            self.style_tags += 1
        if a.get('data-glean-id') == 'credit-total':
            self.credits_hidden = 'hidden' in a

html = (ROOT / 'index.html').read_text()
css = (ROOT / 'assets/css/styles.css').read_text()
js = (ROOT / 'assets/js/app.js').read_text()
page = Page()
page.feed(html)
assert '<title>My Budget</title>' in html
assert 'Revan Quliyev' in html and 'personal-card-logo' in html
assert 'Mənim büdcəm' not in html
assert not page.inline_scripts and not page.style_tags
assert not [tag for tag, attrs in page.tags if tag in ('form', 'iframe')]
assert not [i for i, n in Counter(page.ids).items() if n > 1]
assert page.credits_hidden
assert all(x in page.ids for x in ['quickCredit','quickUtilities','quickGroceries','amount','date','expenseType','incomeType','editorRecordsList','printReport','credit'])
assert 'GleanBridge' not in js
assert "$('printReport').onclick=()=>window.print();" in js
assert "KEY='revan-personal-budget-v2'" in js
assert "indexedDB.open('revan-budget-local',1)" in js
assert not re.search(r'\b(fetch|XMLHttpRequest|WebSocket|sendBeacon)\s*\(', js)
assert '@page{size:auto !important}' in css
assert '[hidden]{display:none!important}' in css
assert 'minmax(0,1.12fr) minmax(0,.88fr)' in css
assert 'data:font' not in css
for ref in page.refs:
    assert not urlsplit(ref).scheme and not ref.startswith(('/', '//')), ref
    path = (ROOT / unquote(urlsplit(ref).path)).resolve()
    assert path.is_relative_to(ROOT) and path.is_file(), ref
for ref in re.findall(r'url\(([^)]+)\)', css):
    ref = ref.strip(' \"\'')
    assert not urlsplit(ref).scheme and not ref.startswith(('/', '//')), ref
    path = (ROOT / 'assets/css' / ref).resolve()
    assert path.is_relative_to(ROOT) and path.is_file(), ref
fonts = list((ROOT / 'assets/fonts').glob('*.woff'))
assert len(fonts) == 3
for font in fonts:
    data = font.read_bytes()
    assert data[:4] == b'wOFF'
    assert struct.unpack('>I', data[8:12])[0] == len(data), font.name
assert 'SIL OPEN FONT LICENSE Version 1.1' in (ROOT / 'assets/fonts/OFL.txt').read_text()
assert json.loads((ROOT / 'package.json').read_text())['name'] == 'my-budget'
assert (ROOT / '.github/workflows/pages.yml').is_file()
print('PASS: branding, unique IDs, local assets, all fonts, print, mobile layout, hidden summary, storage compatibility and no app network calls.')

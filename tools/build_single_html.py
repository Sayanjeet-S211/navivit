"""Pack the showcase, campus simulation and delivery viewer into a single file.

Usage: python tools/build_single_html.py <site_dir> <out.html>
The linked visitor application, reference pages and documents are separate.
"""
import base64
import json
import re
import sys
from pathlib import Path

SITE = Path(sys.argv[1])
OUT = Path(sys.argv[2])
LIVE = 'https://sayanjeet-s211.github.io/navivit/'
MIME = {'.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png', '.json': 'application/json', '.woff2': 'font/woff2'}


def b64(data: bytes) -> str:
    return base64.b64encode(data).decode('ascii')


def data_url(path: Path) -> str:
    return f'data:{MIME[path.suffix]};base64,' + b64(path.read_bytes())


def inline_images(text: str) -> str:
    return re.sub(
        r'(?<![\w/])assets/img/([A-Za-z0-9._-]+)',
        lambda match: data_url(SITE / 'assets/img' / match[1]),
        text,
    )


modules = ['main', 'data', 'delivery', 'motion-tour', 'drop-tour', 'delivery-parts', 'delivery-renderer', 'campus', 'graph', 'hud']
imports = {
    'navi-drop-catalog': 'data:text/javascript;base64,' + b64((SITE / 'app/js/drop-catalog.js').read_bytes()),
}
for module in modules:
    src = (SITE / f'assets/js/{module}.js').read_text(encoding='utf-8')
    src = re.sub(r"""(['"])\./([\w-]+)\.js\1""", lambda m: f"'navi-{m[2]}'", src)
    if module == 'drop-tour':
        src = src.replace('../../app/js/drop-catalog.js', 'navi-drop-catalog')
    if module == 'data':
        for private_field in ('TEAM', 'PARTS'):
            src = re.sub(rf'export const {private_field} = \[.*?^\];',
                         f'export const {private_field} = [];', src, count=1, flags=re.M | re.S)
    if module == 'graph':
        src = src.replace("'assets/data/campus.json'", repr(data_url(SITE / 'assets/data/campus.json')))
    imports[f'navi-{module}'] = 'data:text/javascript;base64,' + b64(inline_images(src).encode())

html = (SITE / 'index.html').read_text(encoding='utf-8')
css = inline_images((SITE / 'assets/css/site.css').read_text(encoding='utf-8'))
css = re.sub(r'\.\./\.\./app/fonts/([a-z0-9-]+\.woff2)',
             lambda match: data_url(SITE / 'app/fonts' / match[1]), css)
html = html.replace(
    '<link rel="stylesheet" href="assets/css/site.css">',
    f'<style>\n{css}\n</style>\n<script type="importmap">{json.dumps({"imports": imports})}</script>',
)
html = re.sub(r'<link rel="preload" href="assets/img/[^"]+"[^>]*>\n?', '', html)
mesh = b64((SITE / 'assets/data/f450-delivery.mesh.gz').read_bytes())
catalog = b64((SITE / 'assets/data/f450-delivery-shopping.csv').read_bytes())
html = html.replace('href="assets/data/f450-delivery-shopping.csv" download',
                    f'href="data:text/csv;base64,{catalog}" download="F450_Delivery_Shopping_List.csv"')
html = html.replace(
    '<script type="module" src="assets/js/main.js"></script>',
    f'<script type="application/octet-stream" id="delivery-mesh">{mesh}</script>\n'
    "<script type=\"module\">import 'navi-main';</script>",
)
html = html.replace(
    '<div class="team" id="team-grid"></div>',
    f'<div id="team-grid"><p><a href="{LIVE}#team">See team credits on the live site ↗</a></p></div>',
)
html = inline_images(html)
html = re.sub(r'href="(?!https?:|mailto:|data:|#)([^"]+)"', lambda m: f'href="{LIVE}{m[1]}"', html)
OUT.write_text(html, encoding='utf-8')
print(OUT, OUT.stat().st_size, 'bytes')

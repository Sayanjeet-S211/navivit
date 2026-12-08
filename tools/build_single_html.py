"""Pack the NAVI showcase site into one self-contained HTML file.

Usage: python tools/build_single_html.py <site_dir> <out.html>
"""
import base64, json, re, struct, sys
from pathlib import Path

SITE = Path(sys.argv[1])
OUT = Path(sys.argv[2])
LIVE = 'https://sayanjeet-s211.github.io/navivit/'
MIME = {'.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png', '.json': 'application/json'}


def b64(data: bytes) -> str:
    return base64.b64encode(data).decode('ascii')


def data_url(path: Path) -> str:
    return f'data:{MIME[path.suffix]};base64,' + b64(path.read_bytes())


def js_url(src: str) -> str:
    return 'data:text/javascript;base64,' + b64(src.encode('utf-8'))


def glb_json_only(path: Path) -> bytes:
    """A GLB holding only the JSON chunk (enough for the explode-vector reader)."""
    raw = path.read_bytes()
    jlen = struct.unpack_from('<I', raw, 12)[0]
    chunk = raw[20:20 + jlen]
    total = 12 + 8 + len(chunk)
    return struct.pack('<4sII', b'glTF', 2, total) + struct.pack('<I4s', len(chunk), b'JSON') + chunk


def inline_imgs(text: str) -> str:
    return re.sub(r'assets/img/([A-Za-z0-9._-]+)', lambda m: data_url(SITE / 'assets/img' / m.group(1)), text)


# ---- JS modules -> bare specifiers resolved through the import map ----
NAVI = ['main', 'data', 'cad', 'campus', 'graph', 'hud']
imports = {}
for name in NAVI:
    src = (SITE / f'assets/js/{name}.js').read_text(encoding='utf-8')
    src = re.sub(r"""(['"])\./(\w+)\.js\1""", lambda m: f"'navi-{m.group(2)}'", src)
    if name == 'graph':
        src = src.replace("'assets/data/campus.json'", repr(data_url(SITE / 'assets/data/campus.json')))
    if name == 'cad':
        src = src.replace("const MODEL_URL = 'navi_f450.glb';", "const MODEL_URL = window.__naviBlob('glb-main');")
        src = src.replace("const EXPLODED_URL = 'navi_f450_exploded.glb';", "const EXPLODED_URL = window.__naviBlob('glb-exploded');")
    src = inline_imgs(src)
    imports[f'navi-{name}'] = js_url(src)

three = SITE / 'vendor/three'
imports['three'] = js_url((three / 'three.module.min.js').read_text(encoding='utf-8'))
for f in sorted((three / 'addons').rglob('*.js')):
    src = f.read_text(encoding='utf-8').replace("'../utils/BufferGeometryUtils.js'", "'three/addons/utils/BufferGeometryUtils.js'")
    imports['three/addons/' + f.relative_to(three / 'addons').as_posix()] = js_url(src)

# ---- HTML ----
html = (SITE / 'index.html').read_text(encoding='utf-8')
css = inline_imgs((SITE / 'assets/css/site.css').read_text(encoding='utf-8'))
html = html.replace('<link rel="stylesheet" href="assets/css/site.css">', f'<style>\n{css}\n</style>')
html = re.sub(r'<link rel="preload" href="assets/img/[^"]+"[^>]*>\n?', '', html)
html = html.replace('content="assets/img/og.jpg"', f'content="{LIVE}assets/img/og.jpg"')
html = re.sub(r'<script type="importmap">.*?</script>',
              lambda m: '<script type="importmap">\n' + json.dumps({'imports': imports}) + '\n</script>', html, flags=re.S)

blobs = (
    '<script type="application/octet-stream" id="glb-main">' + b64((SITE / 'navi_f450.glb').read_bytes()) + '</script>\n'
    '<script type="application/octet-stream" id="glb-exploded">' + b64(glb_json_only(SITE / 'navi_f450_exploded.glb')) + '</script>\n'
    '<script>window.__naviBlob=function(id){var s=atob(document.getElementById(id).textContent),u=new Uint8Array(s.length);'
    'for(var i=0;i<s.length;i++)u[i]=s.charCodeAt(i);return URL.createObjectURL(new Blob([u],{type:"model/gltf-binary"}));};</script>\n'
)
html = html.replace('<script type="module" src="assets/js/main.js"></script>', blobs + "<script type=\"module\">import 'navi-main';</script>")
html = inline_imgs(html)

# Remaining relative links (app, documents, CAD downloads) point at the live site.
html = re.sub(r'href="(?!https?:|mailto:|data:|#)([^"]+)"', lambda m: f'href="{LIVE}{m.group(1)}"', html)
OUT.write_text(html, encoding='utf-8')
print(OUT, round(OUT.stat().st_size / 1e6, 2), 'MB')

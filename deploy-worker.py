#!/usr/bin/env python3
"""Redeploy Made With Love Crochet Worker from local site files.

Static assets (index.html / style.css / app.js / logo*.webp) are minified,
gzipped, base64-encoded and stored in the Cloudflare KV namespace
'mwl-assets' under versioned keys:  v<hash><path>#<chunk>
The Worker itself only carries the (minified) API code + a small asset
manifest, reads the chunks from KV via the ASSETS_KV binding, reassembles
and decompresses them, and caches them in memory per isolate.

Why: the old single-bundle deploy passed the whole site as one
`cloudflare execute --arguments-json` argument, which exceeds the OS
per-argument limit (MAX_ARG_STRLEN, 128 KiB). Every execute call made here
is kept under MAX_CALL_BYTES (~88 KB) by chunking/batching KV uploads.

AUTH_SECRET is generated fresh each deploy (never printed/stored), so
existing signed-in users must sign in again after deploy. RAZORPAY_* /
RESEND_API_KEY / EMAIL_FROM are passed through as bindings when present
in the environment.

Usage:
  python3 deploy-worker.py            # upload assets to KV + deploy Worker
  python3 deploy-worker.py --dry-run  # build everything, print sizes, no calls
"""
import base64
import gzip
import hashlib
import json
import os
import pathlib
import re
import secrets
import subprocess
import sys

ROOT = pathlib.Path('/home/hatch/workspace/made-with-love-crochet-site')
CLOUDFLARE = '/opt/hatch/bin/cloudflare'
KV_TITLE = 'mwl-assets'
WORKER_NAME = 'made-with-love-crochet'
# Hard ceiling for one `--arguments-json` argument. The OS limit for a
# single argv string is 128 KiB; stay well under it.
MAX_CALL_BYTES = 88_000
# Base64 characters per KV chunk value. Batches pack several chunks into
# one bulk-write call until MAX_CALL_BYTES would be exceeded.
CHUNK_CHARS = 60_000

ASSET_FILES = [
    ('index.html', 'text/html; charset=utf-8'),
    ('style.css', 'text/css; charset=utf-8'),
    ('app.js', 'text/javascript; charset=utf-8'),
    ('logo.webp', 'image/webp'),
    ('about-owner.webp', 'image/webp'),
    ('logo-512.webp', 'image/webp'),
    ('sitemap.xml', 'application/xml; charset=utf-8'),
    ('robots.txt', 'text/plain; charset=utf-8'),
]


def minify_js(data: bytes) -> bytes:
    """Terser if available; fall back to the original bytes.
    No --toplevel, so top-level names (onRequest, SECURITY_HEADERS)
    that the adapter relies on are preserved."""
    try:
        r = subprocess.run(['npx', '-y', 'terser', '--compress', '--mangle'],
                           input=data, capture_output=True, timeout=120)
        if r.returncode == 0 and r.stdout:
            return r.stdout
    except Exception:
        pass
    return data


def minify_css(data: bytes) -> bytes:
    t = data.decode()
    t = re.sub(r'/\*.*?\*/', '', t, flags=re.S)
    t = re.sub(r'\s+', ' ', t)
    t = re.sub(r'\s*([{}:;,>])\s*', r'\1', t)
    return t.encode()


def build_assets():
    """Return (version, manifest, kv_items).

    manifest: {path: {'t': content_type, 'n': chunk_count}}  (embedded in Worker)
    kv_items: [{'key': ..., 'value': base64_chunk}, ...]     (bulk-written to KV)
    version:  short content hash, so each deploy writes fresh keys and the
              Worker never mixes assets from two deploys.
    """
    prepared = {}
    for name, ctype in ASSET_FILES:
        data = (ROOT / name).read_bytes()
        if name == 'app.js':
            data = minify_js(data)
        elif name == 'style.css':
            data = minify_css(data)
        prepared['/' + name] = (ctype, data)

    digest = hashlib.sha256()
    for path in sorted(prepared):
        digest.update(path.encode())
        digest.update(prepared[path][1])
    version = digest.hexdigest()[:12]

    manifest = {}
    kv_items = []
    for path, (ctype, data) in prepared.items():
        b64 = base64.b64encode(gzip.compress(data, 9)).decode()
        chunks = [b64[i:i + CHUNK_CHARS]
                  for i in range(0, len(b64), CHUNK_CHARS)] or ['']
        manifest[path] = {'t': ctype, 'n': len(chunks)}
        for i, chunk in enumerate(chunks):
            kv_items.append({'key': f'v{version}{path}#{i}', 'value': chunk})
    return version, manifest, kv_items


def build_worker(version: str, manifest: dict) -> str:
    api = (ROOT / 'functions/api/[[path]].js').read_text()
    api = minify_js(api.encode()).decode()
    adapter = r'''
const ASSET_VERSION = __VERSION__;
const ASSET_MANIFEST = __MANIFEST__;
let assetCache = {};
async function asset(env, path) {
  if (assetCache[path]) return assetCache[path];
  const m = ASSET_MANIFEST[path];
  if (!m || !env.ASSETS_KV) return null;
  const parts = await Promise.all(
    Array.from({length: m.n}, (_, i) => env.ASSETS_KV.get(`v${ASSET_VERSION}${path}#${i}`)));
  if (parts.some(p => p == null)) return null;  // KV still propagating; retry next request
  const bytes = Uint8Array.from(atob(parts.join('')), c => c.charCodeAt(0));
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  const buf = await new Response(stream).arrayBuffer();
  assetCache[path] = {text: buf, type: m.t};
  return assetCache[path];
}
const CSP = "default-src 'self'; script-src 'self' https://checkout.razorpay.com https://cdn.razorpay.com; " +
 "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; " +
 "img-src 'self' https: data:; connect-src 'self' https://api.razorpay.com https://checkout.razorpay.com https://lumberjack.razorpay.com https://api.postalpincode.in https://nominatim.openstreetmap.org; " +
 "frame-src https://api.razorpay.com https://checkout.razorpay.com; form-action 'self' https://api.razorpay.com; " +
 "base-uri 'self'; frame-ancestors 'none'; object-src 'none'";
function secure(resp) { const h = new Headers(resp.headers);
 for (const [k, v] of Object.entries(SECURITY_HEADERS)) h.set(k, v);
 h.set('content-security-policy', CSP);
 return new Response(resp.body, {status: resp.status, statusText: resp.statusText, headers: h}); }
export default { async fetch(request, env, ctx) { const url = new URL(request.url);
 if (url.pathname.startsWith('/api/')) { const parts = url.pathname.slice(5).split('/').filter(Boolean).map(decodeURIComponent);
  return secure(await onRequest({request, env, params: {path: parts}, waitUntil: ctx && ctx.waitUntil ? ctx.waitUntil.bind(ctx) : undefined})); }
 let path = url.pathname === '/' ? '/index.html' : url.pathname;
 let a = await asset(env, path);
 if (!a && /\.[a-z0-9]+$/i.test(path) && ASSET_MANIFEST[path])
  return secure(new Response('Assets updating, please retry shortly.', {status: 503, headers: {'content-type': 'text/plain', 'retry-after': '5'}}));
 if (!a && /\.[a-z0-9]+$/i.test(path))
  return secure(new Response('Not found', {status: 404, headers: {'content-type': 'text/plain'}}));
 if (!a) { path = '/index.html'; a = await asset(env, path); }
 if (!a)
  return secure(new Response('Assets updating, please retry shortly.', {status: 503, headers: {'content-type': 'text/plain', 'retry-after': '5'}}));
 return secure(new Response(a.text, {headers: {'content-type': a.type, 'cache-control': 'public, max-age=60'}})); } };
'''
    adapter = adapter.replace('__VERSION__', json.dumps(version))
    adapter = adapter.replace('__MANIFEST__', json.dumps(manifest))
    return api + '\n' + adapter


def call_argument(code: str) -> str:
    arg = json.dumps({'code': code})
    if len(arg.encode()) > MAX_CALL_BYTES:
        raise SystemExit(
            f'execute call too large: {len(arg.encode())} bytes > {MAX_CALL_BYTES}')
    return arg


def run_execute(code: str, label: str):
    """Run one `cloudflare execute` call and return its parsed result."""
    arg = call_argument(code)
    out = subprocess.run([CLOUDFLARE, 'execute', '--arguments-json', arg],
                         capture_output=True, text=True, timeout=180)
    if out.returncode != 0:
        raise SystemExit(f'{label} failed (exit {out.returncode}):\n'
                         f'{out.stdout[:1000]}\n{out.stderr[:1000]}')
    try:
        payload = json.loads(out.stdout)
        text = payload['content'][0]['text']
        return json.loads(text)
    except Exception:
        raise SystemExit(f'{label}: could not parse execute output:\n'
                         f'{out.stdout[:1000]}\n{out.stderr[:500]}')


def find_or_create_namespace() -> str:
    code = """
async () => {
  const list = await cloudflare.request({method: 'GET',
    path: `/accounts/${accountId}/storage/kv/namespaces`, query: {per_page: 1000}});
  const found = (list.result || []).find(n => n.title === __TITLE__);
  if (found) return {id: found.id, created: false};
  const created = await cloudflare.request({method: 'POST',
    path: `/accounts/${accountId}/storage/kv/namespaces`, body: {title: __TITLE__}});
  return {id: created.result.id, created: true};
}
""".replace('__TITLE__', json.dumps(KV_TITLE))
    result = run_execute(code, 'KV namespace lookup')
    ns_id = result.get('id', '')
    if not re.fullmatch(r'[A-Za-z0-9_-]{8,64}', ns_id):
        raise SystemExit(f'unexpected KV namespace id: {ns_id!r}')
    print(f"KV namespace {KV_TITLE}: {ns_id} "
          f"({'created' if result.get('created') else 'existing'})")
    return ns_id


def upload_batches(kv_items):
    """Pack KV items into bulk-write batches under MAX_CALL_BYTES each."""
    template = """
async () => {
  const items = __ITEMS__;
  const r = await cloudflare.request({method: 'PUT',
    path: `/accounts/${accountId}/storage/kv/namespaces/__NS__/bulk`, body: items});
  return {success: r.success, count: items.length};
}
"""
    # Size batches with a worst-case (64-char) namespace id substituted,
    # so the real call can never exceed the estimate.
    sized = template.replace('__NS__', '0' * 64)
    batches, current = [], []
    for item in kv_items:
        trial = current + [item]
        code = sized.replace('__ITEMS__', json.dumps(trial))
        if current and len(json.dumps({'code': code}).encode()) > MAX_CALL_BYTES:
            batches.append(current)
            current = [item]
        else:
            current = trial
    if current:
        batches.append(current)
    return template, batches


def main():
    dry_run = '--dry-run' in sys.argv[1:]

    version, manifest, kv_items = build_assets()
    worker = build_worker(version, manifest)
    worker_b64 = base64.b64encode(gzip.compress(worker.encode(), 9)).decode()

    template, batches = upload_batches(kv_items)
    batch_sizes = [
        len(json.dumps({'code': template.replace('__NS__', '0' * 64)
                                        .replace('__ITEMS__', json.dumps(b))}).encode())
        for b in batches
    ]
    print(f'asset version: {version}')
    for path, m in manifest.items():
        print(f'  {path}: {m["n"]} chunk(s)')
    print(f'KV items: {len(kv_items)} in {len(batches)} bulk call(s), '
          f'argument sizes: {batch_sizes} (limit {MAX_CALL_BYTES})')
    print(f'worker code: {len(worker)} chars, gz+b64 {len(worker_b64)} chars')

    if dry_run:
        # Validate the final deploy call would also fit (bindings use a
        # placeholder namespace id of realistic length).
        code = deploy_code('0' * 32, worker_b64)
        print(f'final deploy call argument: {len(call_argument(code).encode())} bytes')
        print('dry run: no Cloudflare calls made')
        return

    ns_id = find_or_create_namespace()

    for i, batch in enumerate(batches, 1):
        code = (template.replace('__ITEMS__', json.dumps(batch))
                        .replace('__NS__', ns_id))
        result = run_execute(code, f'KV upload batch {i}/{len(batches)}')
        if not result.get('success'):
            raise SystemExit(f'KV upload batch {i} not successful: {result}')
        print(f'uploaded batch {i}/{len(batches)} ({result.get("count")} keys)')

    result = run_execute(deploy_code(ns_id, worker_b64), 'Worker deploy')
    print(json.dumps(result))


def deploy_code(ns_id: str, worker_b64: str) -> str:
    bindings = [
        {'type': 'd1', 'name': 'DB',
         'id': '14f0f85e-cbb1-4f55-8eac-43acf9f26c17'},
        {'type': 'kv_namespace', 'name': 'ASSETS_KV', 'namespace_id': ns_id},
        {'type': 'plain_text', 'name': 'ADMIN_EMAILS',
         'text': 'sunilkumarmekalaboina@gmail.com,madewithlovecrochet20@gmail.com'},
        {'type': 'secret_text', 'name': 'AUTH_SECRET',
         'text': secrets.token_urlsafe(48)},
    ]
    for key in ('RAZORPAY_KEY_ID', 'RAZORPAY_KEY_SECRET',
                'RAZORPAY_WEBHOOK_SECRET', 'RESEND_API_KEY'):
        if os.environ.get(key):
            bindings.append({'type': 'secret_text', 'name': key,
                             'text': os.environ[key]})
    if os.environ.get('EMAIL_FROM'):
        bindings.append({'type': 'plain_text', 'name': 'EMAIL_FROM',
                         'text': os.environ['EMAIL_FROM']})
    code = """
async () => {
  const metadata = {main_module: 'worker.js', compatibility_date: '2026-12-26',
                    bindings: __BINDINGS__};
  const form = new FormData();
  form.append('metadata', new Blob([JSON.stringify(metadata)],
              {type: 'application/json'}));
  const gz = Uint8Array.from(atob(__WORKER_B64__), c => c.charCodeAt(0));
  const workerCode = await new Response(
    new Blob([gz]).stream().pipeThrough(new DecompressionStream('gzip'))).text();
  form.append('worker.js',
              new Blob([workerCode], {type: 'application/javascript+module'}),
              'worker.js');
  const r = await cloudflare.request({method: 'PUT',
    path: `/accounts/${accountId}/workers/scripts/__WORKER__`, body: form});
  return {script: r.result.id};
}
"""
    return (code.replace('__BINDINGS__', json.dumps(bindings))
                .replace('__WORKER_B64__', json.dumps(worker_b64))
                .replace('__WORKER__', WORKER_NAME))


if __name__ == '__main__':
    main()

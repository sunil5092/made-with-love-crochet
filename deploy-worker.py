#!/usr/bin/env python3
"""Redeploy Made With Love Crochet Worker bundle from local site files.
AUTH_SECRET is generated fresh each deploy (never printed/stored) unless
RAZORPAY_* are present in the environment, in which case they are set as
secret bindings. Existing signed-in users must sign in again after deploy.
"""
import gzip, base64, json, subprocess, secrets, pathlib, os, sys, re

root = pathlib.Path('/home/hatch/workspace/made-with-love-crochet-site')
assets = {}
for name, ctype in [('index.html', 'text/html; charset=utf-8'),
                    ('style.css', 'text/css; charset=utf-8'),
                    ('app.js', 'text/javascript; charset=utf-8'),
                    ('logo.webp', 'image/webp'),
                    ('logo-512.webp', 'image/webp')]:
    data=(root/name).read_bytes()
    if name=='style.css':
        t=data.decode(); t=re.sub(r'/\*.*?\*/','',t,flags=re.S); t=re.sub(r'\s+',' ',t); t=re.sub(r'\s*([{}:;,>])\s*',r'\1',t); data=t.encode()
    assets['/' + name] = {'t': ctype, 'g': base64.b64encode(gzip.compress(data,9)).decode()}
api = (root / 'functions/api/[[path]].js').read_text()
worker = api + "\nconst ASSETS=" + json.dumps(assets) + ";\n" + r'''
let cache={};
async function asset(path){ if(cache[path]) return cache[path]; const a=ASSETS[path]; if(!a) return null;
 const bytes=Uint8Array.from(atob(a.g),c=>c.charCodeAt(0));
 const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
 const buf=await new Response(stream).arrayBuffer(); cache[path]={text:buf,type:a.t}; return cache[path]; }
const CSP="default-src 'self'; script-src 'self' https://checkout.razorpay.com https://cdn.razorpay.com; "+
 "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; "+
 "img-src 'self' https: data:; connect-src 'self' https://api.razorpay.com https://checkout.razorpay.com https://lumberjack.razorpay.com https://api.postalpincode.in https://nominatim.openstreetmap.org; "+
 "frame-src https://api.razorpay.com https://checkout.razorpay.com; form-action 'self' https://api.razorpay.com; "+
 "base-uri 'self'; frame-ancestors 'none'; object-src 'none'";
function secure(resp){ const h=new Headers(resp.headers);
 for(const [k,v] of Object.entries(SECURITY_HEADERS)) h.set(k,v);
 h.set('content-security-policy',CSP);
 return new Response(resp.body,{status:resp.status,statusText:resp.statusText,headers:h}); }
export default { async fetch(request, env, ctx){ const url=new URL(request.url);
 if(url.pathname.startsWith('/api/')){ const parts=url.pathname.slice(5).split('/').filter(Boolean).map(decodeURIComponent);
  return secure(await onRequest({request, env, params:{path:parts}, waitUntil: ctx && ctx.waitUntil ? ctx.waitUntil.bind(ctx) : undefined})); }
 let path=url.pathname==='/'?'/index.html':url.pathname; let a=await asset(path);
 if(!a && /\.[a-z0-9]+$/i.test(path)) return secure(new Response('Not found',{status:404,headers:{'content-type':'text/plain'}}));
 if(!a){ path='/index.html'; a=await asset(path); }
 return secure(new Response(a.text,{headers:{'content-type':a.type,'cache-control':'public, max-age=60'}})); } };
'''
bindings = [
    {'type': 'd1', 'name': 'DB', 'id': '14f0f85e-cbb1-4f55-8eac-43acf9f26c17'},
    {'type': 'plain_text', 'name': 'ADMIN_EMAILS',
     'text': 'sunilkumarmekalaboina@gmail.com,madewithlovecrochet20@gmail.com'},
    {'type': 'secret_text', 'name': 'AUTH_SECRET', 'text': secrets.token_urlsafe(48)},
]
for key in ('RAZORPAY_KEY_ID', 'RAZORPAY_KEY_SECRET', 'RAZORPAY_WEBHOOK_SECRET', 'RESEND_API_KEY'):
    if os.environ.get(key):
        bindings.append({'type': 'secret_text', 'name': key, 'text': os.environ[key]})
if os.environ.get('EMAIL_FROM'):
    bindings.append({'type': 'plain_text', 'name': 'EMAIL_FROM', 'text': os.environ['EMAIL_FROM']})
code = """
async () => {
 const metadata={main_module:'worker.js',compatibility_date:'2026-12-26',bindings:BINDINGS_JSON};
 const form=new FormData();
 form.append('metadata',new Blob([JSON.stringify(metadata)],{type:'application/json'}));
 const gz=Uint8Array.from(atob(WORKER_GZ_B64),c=>c.charCodeAt(0)); const workerCode=await new Response(new Blob([gz]).stream().pipeThrough(new DecompressionStream('gzip'))).text(); form.append('worker.js',new Blob([workerCode],{type:'application/javascript+module'}),'worker.js');
 const r=await cloudflare.request({method:'PUT',path:`/accounts/${accountId}/workers/scripts/made-with-love-crochet`,body:form});
 return {script:r.result.id};
}
""".replace('WORKER_GZ_B64', json.dumps(base64.b64encode(gzip.compress(worker.encode(),9)).decode())).replace('BINDINGS_JSON', json.dumps(bindings))
out = subprocess.run(['/opt/hatch/bin/cloudflare', 'execute', '--arguments-json',
                      json.dumps({'code': code})], capture_output=True, text=True, timeout=180)
print(out.stdout[:1000])
if out.stderr:
    print(out.stderr[:500], file=sys.stderr)

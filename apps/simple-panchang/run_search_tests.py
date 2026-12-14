# Runs search_tests.txt against the real app in headless Chrome (Open-Meteo mocked), prints failures.
# Usage: python3 run_search_tests.py <app-folder-served-at-http://localhost:8765/>   (serve it with: python3 -m http.server 8765)
import asyncio, json, re, datetime, sys
from playwright.async_api import async_playwright
TESTS=[]
for l in open(sys.argv[1] if len(sys.argv)>1 else 'search_tests.txt',encoding='utf-8'):
    l=l.rstrip('\n')
    if not l.strip() or l.startswith('#'): continue
    p=l.split('|'); TESTS.append((p[0],p[1] if len(p)>1 else '',p[2:]))
async def om(route):
    u=route.request.url; m=re.search(r'start_date=(\d{4}-\d{2}-\d{2})',u); d=m.group(1) if m else '2026-12-12'
    lat=re.search(r'latitude=([^&]*)',u); n=(lat.group(1).count(',')+1) if lat else 1
    one={'utc_offset_seconds':19800,'daily':{'time':[d],'sunrise':[d+'T07:12'],'sunset':[d+'T17:41']}}
    await route.fulfill(status=200, content_type='application/json', headers={'access-control-allow-origin':'*'}, body=json.dumps(one if n==1 else [one]*n))
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(executable_path='/usr/bin/google-chrome')
        ctx=await b.new_context(viewport={'width':390,'height':760})
        await ctx.route(re.compile(r'.*open-meteo\.com.*'), om)
        await ctx.route(re.compile(r'.*(googleapis|gstatic|bigdatacloud|nominatim).*'), lambda r: r.abort())
        pg=await ctx.new_page(); errs=[]; pg.on('pageerror',lambda e: errs.append(str(e)))
        await pg.clock.install(time=datetime.datetime.fromisoformat('2026-12-12T19:30:00+05:30'))
        await pg.goto('http://localhost:8765/index.html'); await pg.clock.run_for(8000); await pg.wait_for_timeout(300)
        await pg.evaluate("document.getElementById('pch-info-popup').hidden=true; localStorage.setItem('pch_voice_speak_v1','0')")
        await pg.evaluate("vsOpen()"); await pg.wait_for_timeout(400)
        fails=[]; out=[]
        for q,exp,nots in TESTS:
            await pg.fill('#vs-input', q); await pg.evaluate("vsSubmit()"); await pg.clock.run_for(1500); await pg.wait_for_timeout(80)
            a=await pg.evaluate("[...document.querySelectorAll('#vs-ans-inner .vs-card > .vs-line')].map(e=>e.innerText).join(' ')")
            u=await pg.evaluate("(document.querySelector('#vs-ans-inner .vs-understood')||{}).innerText||''")
            a=re.sub(r'\s+',' ',a)
            ok=(not exp or re.search(exp,a)) and not any(n and re.search(n,a) for n in nots)
            out.append({'q':q,'ok':bool(ok),'understood':u,'answer':a})
            if not ok: fails.append((q,exp,nots,a[:200]))
        json.dump(out,open('/tmp/search_results.json','w',encoding='utf-8'),ensure_ascii=False,indent=1)
        print('PASS %d / %d' % (len(TESTS)-len(fails),len(TESTS)))
        for f in fails: print('FAIL:',f[0],'| want:',f[1],'| not:',f[2],'\n      got:',f[3])
        if errs: print('PAGE ERRORS:',errs[:5])
        await b.close()
asyncio.run(main())

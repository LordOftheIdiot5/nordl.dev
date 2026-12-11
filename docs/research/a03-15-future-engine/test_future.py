from pathlib import Path
from hashlib import sha256, sha1
import json
from playwright.sync_api import sync_playwright
ROOT=Path(__file__).resolve().parent
FILE=ROOT/'future-engine.html'
checks=[];shots=[]
def check(label, condition):
    assert condition,label
    checks.append(label)
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path='/usr/bin/chromium')
    for width in (1440,390,320):
        page=browser.new_page(viewport={'width':width,'height':950},reduced_motion='reduce')
        errors=[];requests=[]
        page.on('pageerror',lambda e:errors.append(str(e)))
        page.on('request',lambda r:requests.append(r.url))
        page.goto(FILE.as_uri(),wait_until='load',timeout=10000)
        def test(label,condition):check(f'{width}: {label}',condition)
        test('five radar nodes',page.locator('#radar-map button').count()==5)
        test('initial selected evidence', 'Data-centre power' in page.locator('#evidence').inner_text())
        test('no horizontal overflow',page.evaluate('document.documentElement.scrollWidth <= innerWidth+1'))
        if width==1440:
            test('desktop persistent sidebar',page.locator('.side').is_visible())
        else:
            page.locator('.mobile summary').click();test('mobile menu opens',page.locator('.mobile nav').is_visible());page.locator('.mobile nav a[href="#radar"]').click();test('mobile menu closes',not page.locator('.mobile nav').is_visible())
        page.locator('[data-theme=grid]').focus();page.keyboard.press('Enter')
        test('keyboard radar selection',page.locator('[data-theme=grid]').get_attribute('aria-pressed')=='true' and 'Transformers' in page.locator('#evidence').inner_text())
        test('keyboard focus retained',page.evaluate('document.activeElement.dataset.theme')=='grid')
        test('timeline follows selection',page.locator('#events .event').count()==2 and 'Tender target' in page.locator('#events').inner_text())
        for i,label in enumerate(['Data-centre power','Transformers','Industrial capacity','Railway systems','Data-centre power','Transformers']):
            page.locator('#prompts button').nth(i).click();test('query '+str(i+1),label in page.locator('#answer').inner_text())
        page.locator('#query').fill('unrelated question');page.locator('#query-form button').click();test('unsupported query', 'Unsupported query' in page.locator('#answer').inner_text())
        page.locator('#theme-filter').select_option('all');page.locator('#stage-filter').select_option('Cancelled');test('cancelled filter',page.locator('#events .event').count()==1 and 'Competition cancelled' in page.locator('#events').inner_text())
        page.locator('#stage-filter').select_option('Planned');page.locator('#horizon').select_option('90');test('90-day horizon',page.locator('#events .event').count()==2)
        page.locator('#horizon').select_option('past');test('empty filtered timeline','No matching' in page.locator('#events').inner_text())
        page.locator('#stage-filter').select_option('all');page.locator('#horizon').select_option('all');test('all ten events',page.locator('#events .event').count()==10)
        page.locator('[data-graph="3"]').click();test('missing issuer edge','No legal-entity award' in page.locator('#graph-detail').inner_text())
        page.locator('[data-graph="4"]').click();test('financial evidence missing','No awarded legal entity' in page.locator('#graph-detail').inner_text())
        page.locator('#fraction').fill('80');page.locator('#load').fill('1500');test('scenario formula',page.locator('#result').inner_text()=='1,200 MW')
        page.locator('#fraction').fill('100');test('bounded sensitivity',page.locator('#sensitivity').inner_text().count('100%')==2)
        page.locator('#reset').click();test('scenario reset',page.locator('#result').inner_text()=='400 MW')
        page.locator('#state').select_option('stale');test('stale state','Stale simulation' in page.locator('#snapshot').inner_text())
        page.locator('#state').select_option('empty');test('unavailable evidence and graph','Unknown is not zero' in page.locator('#evidence').inner_text() and 'No graph evidence' in page.locator('#graph-detail').inner_text())
        test('unavailable search and timeline','No snapshot' in page.locator('#answer').inner_text() and 'No events' in page.locator('#events').inner_text())
        page.locator('#state').select_option('demo');page.locator('#theme-filter').select_option('selected');page.locator('[data-theme=power]').click();page.locator('#query').fill('');page.locator('#query-form button').click()
        page.evaluate('window.scrollTo(0,0)');page.wait_for_timeout(100)
        test('no overflow after interaction',page.evaluate('document.documentElement.scrollWidth <= innerWidth+1'))
        test('no script errors',not errors);test('no external network requests',not any(x.startswith(('http:','https:')) for x in requests))
        test('reduced motion',page.evaluate('getComputedStyle(document.documentElement).scrollBehavior')=='auto')
        shot=ROOT/f'future-{width}.png';page.screenshot(path=str(shot),animations='disabled',full_page=True);shots.append({'width':width,'file':shot.name,'sha256':sha256(shot.read_bytes()).hexdigest()})
        page.close()
    version=browser.version;browser.close()
raw=FILE.read_bytes();receipt={'scope':'Local Chromium file:// review; synthetic-only; no HTTP or CI','browser':version,'passed':len(checks),'checks':checks,'screenshots':shots,'source_sha256':sha256(raw).hexdigest(),'source_git_blob':sha1(b'blob '+str(len(raw)).encode()+b'\0'+raw).hexdigest(),'publicationAuthorized':False}
(ROOT/'receipt.json').write_text(json.dumps(receipt,indent=2)+'\n');print(json.dumps({k:v for k,v in receipt.items() if k!='checks'},indent=2))

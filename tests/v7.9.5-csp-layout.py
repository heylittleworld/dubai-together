"""Exercise the actual UI under the production local-server CSP, without cloud data or Internet."""
import pathlib, re, os, base64, json
from playwright.sync_api import sync_playwright
root=pathlib.Path(__file__).resolve().parents[1]
public=root/'public'
policy=re.search(r"res\.setHeader\('Content-Security-Policy', \"([^\"]+)\"\)",(root/'server.mjs').read_text()).group(1)
app=(public/'app.mjs').read_text()
app=app[:app.index('let refreshBusy = false;')]
app=app.replace("const cloud = Boolean(cloudFunctionUrl);","const cloud = false;").replace("const local = ['127.0.0.1', 'localhost', '[::1]'].includes(location.hostname);","const local = true;")
app=app.replace("const page = () => { const name = location.hash.slice(1).split('/')[0]; return pages.has(name) ? name : 'home'; };","let fixturePage='home'; const page=()=>fixturePage;")
app=app.replace('async function loadWeather() {','async function loadWeather() { return;')
app="import {initialTrip as initialTripForFixture} from './model.mjs';\n"+app+'''
const base=structuredClone(initialTripForFixture);
Object.assign(base.settings,{names:['Даша','Маша'],start:'2026-12-18',end:'2026-12-21',budget:250,personal:[200,100],rates:{AED:1,RUB:.04,USD:3.6725},ratesMode:'manual'});
const row=(id,title,amount,payer,share,category)=>({id,title,amount,payer,share,category,date:'2026-12-18',currency:'AED',rate:1,note:'',files:[]});
base.expenses=[row('e1','Ужин',200,0,75,'Еда'),row('e2','Такси',40,0,0,'Транспорт'),row('e3','Отель',60,1,100,'Проживание')];
state={slot:0,trip:base,joined:true};window.fixtureShow=p=>{fixturePage=p;render();};window.fixtureShow('home');
'''
# The fixture is loaded into an isolated blank tab; apply the server's CSP before
# re-rendering. This directly tests dynamically generated markup and CSSOM operations.
# Full navigation is intentionally not required (no server, cloud data or network).
modules={}
def uri(name):
 if name in modules:return modules[name]
 source=(public/name).read_text()
 source=re.sub(r"from '\./([^']+)'",lambda m:"from '"+uri(m[1])+"'",source)
 modules[name]='data:text/javascript;base64,'+base64.b64encode(source.encode()).decode()
 return modules[name]
app=re.sub(r"from '\./([^']+)'",lambda m:"from '"+uri(m[1])+"'",app)
app=app.replace("new URL('./', import.meta.url)","new URL('https://fixture.invalid/')")
img='data:image/png;base64,'+base64.b64encode((public/'icon-192.png').read_bytes()).decode()
app=app.replace('./icon-192.png',img)
html=(public/'index.html').read_text();html=re.sub(r'<script[^>]*>.*?</script>','',html,flags=re.S);html=re.sub(r'<link[^>]*>','',html).replace('./icon-192.png',img)
css=(public/'styles.css').read_text();css=css.replace('url("./dubai-skyline.webp")','url(data:image/webp;base64,'+base64.b64encode((public/'dubai-skyline.webp').read_bytes()).decode()+')')
with sync_playwright() as pw:
 browser=pw.chromium.launch(**({'executable_path':os.environ['CHROMIUM_PATH']} if os.environ.get('CHROMIUM_PATH') else {}),headless=True,args=['--no-sandbox','--disable-dev-shm-usage'])
 page=browser.new_page(viewport={'width':390,'height':844},device_scale_factor=1,is_mobile=True,has_touch=True,service_workers='block')
 errors=[];violations=[]
 page.on('pageerror',lambda e: errors.append(str(e)))
 page.on('console',lambda msg: violations.append(msg.text) if 'violat' in msg.text.lower() and 'style-src' in msg.text.lower() else None)
 page.route('**/*',lambda route:route.abort() if route.request.url.startswith(('http://','https://')) else route.continue_())
 page.set_content(html);page.add_style_tag(content=css);page.add_script_tag(type='module',content=app)
 page.wait_for_function("typeof window.fixtureShow==='function'",timeout=5000)
 # Confirm enforcement, not merely the presence of a policy: an inline style probe
 # must be blocked. CSSOM-based flexGrow assignments must continue to work.
 page.evaluate("""policy=>{const meta=document.createElement('meta');meta.httpEquiv='Content-Security-Policy';meta.content=policy.replace(/frame-ancestors[^;]*;?/,'');document.head.append(meta);const probe=document.createElement('div');probe.id='csp-probe';probe.setAttribute('style','width:42px');document.body.append(probe)}""",policy)
 page.wait_for_timeout(100)
 assert page.locator('#csp-probe').evaluate("e=>getComputedStyle(e).width!=='42px'"), 'CSP must block inline styles'
 assert violations, 'Expected a style-src violation for the probe'
 page.evaluate("document.querySelector('#csp-probe').remove()")
 violations.clear()
 page.evaluate("window.fixtureShow('home')")
 budget=page.locator('.budget-panel')
 assert budget.locator('.paid-track [data-paid]').evaluate_all('(es)=>es.map(e=>Number(e.dataset.paid))')==[21000,9000]
 assert budget.locator('.budget-person').count()==2
 assert budget.locator('progress').evaluate_all('(es)=>es.map(e=>[e.value,e.max])')==[[20000,20000],[9000,10000]]
 assert budget.locator('.budget-person .personal-limit-caption').all_text_contents()==['Сверх лимита 10 AED','Осталось 10 AED']
 assert not budget.locator('.payments-breakdown, .overall-budget-progress').count()
 assert not page.locator('.home-stack > .finance-limits').count()
 rendered=budget.locator('.paid-track').evaluate("""e=>({width:e.clientWidth,parts:[...e.children].map(c=>({
   width:c.getBoundingClientRect().width, background:getComputedStyle(c).backgroundImage, color:getComputedStyle(c).backgroundColor
 }))})""")
 assert all(p['background'].startswith('linear-gradient') for p in rendered['parts']),rendered
 assert rendered['parts'][0]['color']!=rendered['parts'][1]['color'],rendered
 assert abs(rendered['parts'][0]['width']/rendered['width']-.7)<.015,rendered
 for w in [320,375,390,430,768,1024,1440]:
  page.set_viewport_size({'width':w,'height':844});assert budget.evaluate('e=>e.scrollWidth<=e.clientWidth+1'),w
  assert page.evaluate('document.documentElement.scrollWidth<=document.documentElement.clientWidth+1'),w
 page.set_viewport_size({'width':390,'height':844})
 if os.environ.get('DUBAI_BUDGET_SCREENSHOT'):budget.screenshot(path=os.environ['DUBAI_BUDGET_SCREENSHOT'])
 page.evaluate("window.fixtureShow('expenses')")
 assert page.locator('.expense-stack > .panel > .section-head h2').all_text_contents()==[
  'Взаиморасчёты','Расходы поездки','Конвертер']
 detailed=page.locator('.budget-detailed')
 assert detailed.locator('.ledger-person').first.inner_text().startswith('Оплатила ')
 assert detailed.locator('progress').count()==2
 assert detailed.locator('.paid-track [data-paid]').evaluate_all('(es)=>es.map(e=>Number(e.dataset.paid))')==[21000,9000]
 assert page.locator('.converter-panel #convert-result').count()==1
 converter=page.locator('.converter-panel')
 assert converter.locator('button').count()==2
 assert ''.join(converter.locator('#convert-result').inner_text().split())=='2500'
 converter.locator('[data-action="converter-settings"]').click()
 settings=page.locator('dialog[open]')
 assert settings.locator('select[name="converter-source"]').input_value()=='online'
 assert settings.locator('[data-action="converter-refresh"]').count()==1
 assert settings.locator('.rates-attribution').count()==1
 settings.locator('select[name="converter-source"]').select_option('trip')
 assert 'Ручной' in converter.locator('#convert-rate-status').inner_text()
 settings.locator('#close-editor').click()
 detailed.locator('[data-action="limits-settings"]').click()
 assert settings.locator('input[name="budget"]').count()==0
 assert settings.locator('input[name^="personal"]').count()==2
 settings.locator('#close-editor').click()
 page.locator('[data-action="expense-view"][data-mode="categories"]').click()
 cat=page.locator('.finance-categories');assert cat.locator('.category-person-bar').count()==3
 def widths(category):
  bar=cat.locator(f'[data-cat="{category}"] .category-person-bar')
  return bar.evaluate('''b=>{const r=b.getBoundingClientRect();return {w:r.width,h:r.height,parts:[...b.children].map(p=>({w:p.getBoundingClientRect().width,c:getComputedStyle(p).backgroundColor,person:p.className}))}}''')
 food=widths('Еда'); assert food['h']>=7 and len(food['parts'])==2,food
 assert abs(food['parts'][0]['w']/food['w']-.75)<.015,food
 assert abs(food['parts'][1]['w']/food['w']-.25)<.015,food
 assert food['parts'][0]['c']!=food['parts'][1]['c'],food
 assert all(p['c']!='rgba(0, 0, 0, 0)' for p in food['parts']),food
 for category,person in [('Проживание','person-0'),('Транспорт','person-1')]:
  bar=widths(category);assert len(bar['parts'])==1 and bar['parts'][0]['person']==person and abs(bar['parts'][0]['w']-bar['w'])<1,bar
 assert cat.locator('[data-category-color]').evaluate_all('es=>es.every(e=>getComputedStyle(e).getPropertyValue("--category-chart-color").trim()!=="")')
 for w in [320,375,390,430,768,1024,1440]:
  page.set_viewport_size({'width':w,'height':844});assert cat.evaluate('e=>e.scrollWidth<=e.clientWidth+1'),w
  assert page.evaluate('document.documentElement.scrollWidth<=document.documentElement.clientWidth+1'),w
 page.set_viewport_size({'width':390,'height':844})
 if os.environ.get('DUBAI_CATEGORIES_SCREENSHOT'):cat.screenshot(path=os.environ['DUBAI_CATEGORIES_SCREENSHOT'])
 assert not violations,violations;assert not errors,errors
 print('PASS server CSP in isolated DOM fixture: visible 75/25 and 100/0 category bars, matching colors, glassy budget shares 70/30 and inline limits on home, payer only in the list and personal limits in expenses, 7 responsive widths, no JS or style CSP errors')
 browser.close()

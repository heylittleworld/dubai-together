import pathlib, re, base64, json, os
from playwright.sync_api import sync_playwright
root=pathlib.Path(__file__).resolve().parents[1]/'public'
modules={}
def uri(name):
 if name in modules:return modules[name]
 s=(root/name).read_text()
 s=re.sub(r"from '\./([^']+)'",lambda m:"from '"+uri(m[1])+"'",s)
 modules[name]='data:text/javascript;base64,'+base64.b64encode(s.encode()).decode();return modules[name]
s=(root/'app.mjs').read_text();s=re.sub(r"from '\./([^']+)'",lambda m:"from '"+uri(m[1])+"'",s)
s=s.replace("new URL('./', import.meta.url)","new URL('https://fixture.invalid/')").replace("const local = ['127.0.0.1', 'localhost', '[::1]'].includes(location.hostname);","const local = true;").replace('const cloud = Boolean(cloudFunctionUrl);','const cloud = false;')
s=s[:s.index('let refreshBusy = false;')]
s=s.replace("const page = () => { const name = location.hash.slice(1).split('/')[0]; return pages.has(name) ? name : 'home'; };","let fixturePage='home'; const page=()=>fixturePage;")
s=s.replace('async function loadWeather() {','async function loadWeather() { return;')
img='data:image/png;base64,'+base64.b64encode((root/'icon-192.png').read_bytes()).decode();s=s.replace('./icon-192.png',img)
s+="\n"+'''const base=structuredClone(initialTripForFixture);
base.settings={...base.settings,name:'Dubai Together',start:'2026-12-18',end:'2026-12-21',names:['Dashaa','Mashaa'],budget:4000,personal:[450,2000],rates:{AED:1,RUB:.0445,USD:3.6725},ratesMode:'manual'};
const record=(id,title,date)=>({id,title,date,note:'',files:[]});
base.expenses=[{...record('e1','Отель','2026-12-18'),currency:'RUB',amount:21000,rate:.0445,payer:0,share:50,category:'Проживание'},{...record('e2','Ресторан','2026-12-18'),currency:'AED',amount:100,rate:1,payer:1,share:50,category:'Еда'}];
base.route=[{...record('r1','Неоплаченный план','2026-12-18'),time:'10:00',address:'',link:'',price:200,travel:'',done:false}];
base.wish=[{...record('w1','Dubai Mall',''),category:'shopping',address:'Dubai',location:{lat:25.19705,lng:55.27871},reviews:[null,null],link:'',price:null}];
state={slot:0,trip:base,joined:true};window.fixtureShow=(p)=>{fixturePage=p;render();};window.fixtureOpenRecord=(type,id)=>openRecord(type,id);window.fixtureEdit=(type,id)=>openEditor(type,id);window.fixtureShow('home');
'''
s="import {initialTrip as initialTripForFixture} from '"+uri('model.mjs')+"';\n"+s
html=(root/'index.html').read_text();html=re.sub(r'<script[^>]*>.*?</script>','',html,flags=re.S);html=re.sub(r'<link[^>]*>','',html).replace('./icon-192.png',img)
css=(root/'styles.css').read_text();css=css.replace('url("./dubai-skyline.webp")','url(data:image/webp;base64,'+base64.b64encode((root/'dubai-skyline.webp').read_bytes()).decode()+')')
with sync_playwright() as pw:
 browser=pw.chromium.launch(**({'executable_path':os.environ['CHROMIUM_PATH']} if os.environ.get('CHROMIUM_PATH') else {}),headless=True,args=['--no-sandbox','--disable-dev-shm-usage'])
 page=browser.new_page(viewport={'width':390,'height':844},device_scale_factor=1,is_mobile=True,has_touch=True)
 page.route('**/*',lambda route:route.abort() if route.request.url.startswith(('http://','https://')) else route.continue_())
 errors=[];page.on('pageerror',lambda e: errors.append(str(e)))
 page.set_content(html);page.add_style_tag(content=css);page.add_style_tag(content=(root/'vendor/leaflet.css').read_text());page.add_script_tag(content=(root/'vendor/leaflet.js').read_text());page.add_script_tag(type='module',content=s)
 page.wait_for_function("typeof window.fixtureShow==='function'",timeout=5000)
 assert page.locator('.budget-panel').get_by_text('Прогноз на поездку').count()==0
 assert page.locator('.brand-icon img').evaluate('e=>e.complete && e.naturalWidth===192')
 # The dashboard contains compact limits. The limits editor stays in Expenses.
 budget=page.locator('.budget-panel')
 assert page.locator('.home-stack > .finance-limits').count()==0
 assert budget.locator('progress').count()==2
 assert budget.locator('.paid-track [data-paid]').evaluate_all('(es)=>es.map(e=>Number(e.dataset.paid))')==[51725,51725]
 assert budget.locator('.personal-limit-progress.over').count()==1
 assert budget.get_by_text('Сверх лимита',exact=False).count()==1
 for w in [320,375,390,430]:
  page.set_viewport_size({'width':w,'height':844});page.wait_for_timeout(70)
  assert budget.evaluate('e=>e.scrollWidth<=e.clientWidth+1')
  assert budget.locator('.budget-person').count()==2
 page.set_viewport_size({'width':390,'height':844})
 page.evaluate("window.fixtureShow('expenses')")
 limits=page.locator('.budget-detailed')
 assert limits.count()==1 and limits.locator('.budget-person progress').count()==2
 assert limits.locator('.ledger-person').first.inner_text().startswith('Оплатила ')
 assert limits.locator('progress').count()==2
 limits.scroll_into_view_if_needed()
 if os.environ.get('DUBAI_LIMITS_SCREENSHOT'): limits.screenshot(path=os.environ['DUBAI_LIMITS_SCREENSHOT'])
 limits.get_by_role('button',name='Настроить личные лимиты').click()
 assert page.locator('input[name="budget"]').count()==0
 assert page.locator('input[name="personal0"]').input_value()=='450'
 assert page.locator('input[name="personal1"]').input_value()=='2000'
 page.locator('#close-editor').click()
 page.evaluate("window.fixtureEdit('expenses','e1')")
 assert page.locator('select[name="share"]').input_value()=='50'
 assert page.locator('select[name="share"] option').count()==3
 page.locator('#close-editor').click()
 page.evaluate("window.fixtureOpenRecord('wish','w1')")
 nav=page.locator('.place-view-actions .navigator-button')
 assert nav.count()==1
 assert nav.evaluate('e=>{const s=getComputedStyle(e);return s.textDecorationLine==="none"&&e.getBoundingClientRect().height>=44&&["flex","inline-flex"].includes(s.display);}')
 assert nav.get_attribute('href').startswith('https://')
 page.locator('#close-editor').click()
 print('PASS dashboard limits, responsive cards, settings, simplified expense ownership, styled navigator link',flush=True)
 page.evaluate("window.fixtureShow('expenses')")
 assert page.locator('.settlement-row').count()==2
 for w in [320,375,390,430]:
  page.set_viewport_size({'width':w,'height':844});page.wait_for_timeout(100)
  dims=page.evaluate('''() => {let filters=document.querySelector('.finance-history .chips').getBoundingClientRect();let card=document.querySelector('.finance-history .ledger-entry').getBoundingClientRect();return {w:document.documentElement.clientWidth,scroll:document.documentElement.scrollWidth,gap:card.top-filters.bottom};}''')
  assert dims['scroll']<=dims['w']+1,dims;assert dims['gap']>=9,dims
  print('PASS mobile width and filter gap',w,dims,flush=True)
 page.set_viewport_size({'width':390,'height':844})
 page.locator('[data-action="expense-view"][data-mode="categories"]').click()
 cat=page.locator('.finance-categories');assert cat.count()==1
 assert cat.locator('.donut-seg').count()==2
 assert cat.locator('.category-person-bar').count()==2
 assert cat.locator('.category-person-bar').evaluate_all('''bars=>bars.every(b=>{const parts=[...b.children];return b.getBoundingClientRect().height>=7&&parts.length===2&&parts.every(p=>p.getBoundingClientRect().width>0&&getComputedStyle(p).backgroundColor!=='rgba(0, 0, 0, 0)')&&Math.abs(parts.reduce((w,p)=>w+p.getBoundingClientRect().width,0)-b.getBoundingClientRect().width)<1})''')
 for person in ['0','1']:
  page.locator(f'[data-action="category-person"][data-mode="{person}"]').click()
  assert page.locator(f'[data-action="category-person"][data-mode="{person}"]').get_attribute('aria-pressed')=='true'
  assert cat.locator('.category-row').count()==2, 'both shared categories belong to both participants'
  assert cat.locator('.category-person-bar').count()==0
  assert ['Dashaa','Mashaa'][int(person)] in cat.locator('.category-donut').get_attribute('aria-label')
  segment=cat.locator('.donut-seg[data-cat="Еда"]');segment.scroll_into_view_if_needed()
  point=segment.evaluate("""e=>{const dash=parseFloat(e.getAttribute('stroke-dasharray')),start=-parseFloat(e.getAttribute('stroke-dashoffset'));const p=e.getPointAtLength(start+dash/2).matrixTransform(e.getScreenCTM());return {x:p.x,y:p.y};}""")
  page.touchscreen.tap(point['x'],point['y'])
  assert cat.locator('.category-row[data-cat="Еда"]').get_attribute('aria-expanded')=='true'
  assert '50 AED' in cat.locator('.category-own-share').inner_text()
  assert '100 AED' in cat.locator('.category-items .record-value').inner_text()
  cat.locator('.category-row[data-cat="Еда"]').click();assert cat.locator('.category-items').count()==0
  cat.locator('.donut-seg[data-cat="Еда"]').press('Enter');assert cat.locator('.category-items').count()==1
  cat.locator('.category-row[data-cat="Еда"]').click()
 page.locator('[data-action="category-person"][data-mode="all"]').click()
 assert cat.locator('.category-person-bar').count()==2
 cat.locator('.category-row[data-cat="Проживание"]').click();assert cat.locator('.category-items').count()==1
 for w in [320,375,390,430,768,1024,1440]:
  page.set_viewport_size({'width':w,'height':844});page.wait_for_timeout(70)
  assert cat.evaluate('e=>e.scrollWidth<=e.clientWidth+1'),w
  assert page.evaluate('document.documentElement.scrollWidth<=document.documentElement.clientWidth+1'),w
 cat.locator('.category-row[data-cat="Проживание"]').click()
 page.set_viewport_size({'width':390,'height':844});cat.scroll_into_view_if_needed()
 if os.environ.get('DUBAI_CATEGORIES_SCREENSHOT'):cat.screenshot(path=os.environ['DUBAI_CATEGORIES_SCREENSHOT'])
 print('PASS category donut taps, keyboard, both participant filters, correct personal share, expansion and 7 viewport widths',flush=True)
 page.set_viewport_size({'width':390,'height':844});page.locator('.settlement-row[data-currency="AED"]').click()
 assert page.locator('select[name="payer"]').input_value()=='0';assert page.locator('select[name="currency"]').input_value()=='AED';assert page.locator('input[name="apply-AED"]').is_checked()
 assert page.locator('#close-editor').evaluate('''b=>{let s=b.querySelector('svg'),x=b.getBoundingClientRect(),y=s.getBoundingClientRect();return Math.abs(x.x+x.width/2-y.x-y.width/2)<1 && Math.abs(x.y+x.height/2-y.y-y.height/2)<1;}''')
 page.locator('#close-editor').click();page.locator('.settlement-row[data-currency="RUB"]').click()
 assert page.locator('select[name="payer"]').input_value()=='1';assert page.locator('select[name="currency"]').input_value()=='RUB';assert page.locator('input[name="apply-RUB"]').is_checked()
 page.locator('#close-editor').click();print('PASS debt directions/currencies and centered close',flush=True)
 page.locator('#settlement').scroll_into_view_if_needed()
 page.evaluate("window.fixtureShow('map')");page.wait_for_function("window.L?.version==='1.9.4' && !!document.querySelector('.leaflet-marker-pane .leaflet-marker-icon')",timeout=5000)
 print('PASS offline browser fixture with real Leaflet library and map marker; tiles intentionally blocked',flush=True)
 print('JS errors:',errors,flush=True);assert not errors,errors
 browser.close()

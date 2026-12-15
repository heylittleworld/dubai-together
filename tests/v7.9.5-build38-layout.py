"""Build 38: isolated Chromium fixture, real UI and Leaflet bytes, strict server CSP. No cloud data or Internet."""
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
# In the fixture only, replace the actual PUT with a validated in-memory commit.
app=app.replace("state = await api('trip', 'PUT', { rev: state.rev, trip: next });", "state={...state,trip:next,rev:state.rev+1};")
app="import {initialTrip as initialTripForFixture} from './model.mjs';\n"+app+'''
const base=structuredClone(initialTripForFixture);
Object.assign(base.settings,{names:['Dashaa','Mashaa'],start:'2026-12-18',end:'2026-12-21',budget:250,personal:[200,100],rates:{AED:1,RUB:.04,USD:3.6725},ratesMode:'manual'});
const row=(id,title,amount,payer,share,category)=>({id,title,amount,payer,share,category,date:'2026-12-18',currency:'AED',rate:1,note:'',files:[]});
base.expenses=[row('11111111-1111-4111-8111-111111111111','Ужин',200,0,70,'Еда'),row('22222222-2222-4222-8222-222222222222','Такси',40,0,0,'Транспорт'),row('33333333-3333-4333-8333-333333333333','Отель',60,1,100,'Проживание')];
for(let i=0;i<10;i++)base.expenses.push(row('44444444-4444-4444-8444-'+String(i).padStart(12,'0'),'Кофе '+i,1.01,0,50,'Еда'));
const photo={url:'https://upload.wikimedia.org/wikipedia/commons/a/a0/Fixture.jpg',artist:'Fixture',license:'CC0',licenseUrl:'https://creativecommons.org/publicdomain/zero/1.0/',source:'https://commons.wikimedia.org/wiki/File:Fixture.jpg'};
const place=(id,title,location)=>({id,title,location,date:'',note:'Длинное описание места. '.repeat(60),files:[],address:'Дубай',link:'',price:null,category:'landmark',reviews:[null,null],photo});
base.wish=[place('55555555-5555-4555-8555-555555555555','Тестовое место',{lat:25.19,lng:55.27}),place('66666666-6666-4666-8666-666666666666','Место без координат',undefined)];
state={slot:0,trip:base,joined:true,rev:1};window.fixtureShow=p=>{fixturePage=p;render();app.scrollTop=0;};window.fixtureTrip=()=>structuredClone(trip());window.fixtureOpenExpense=(id)=>openEditor('expenses',id,{date:today()});window.fixtureOpenPlace=(id)=>openRecord('wish',id);window.fixtureShow('home');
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
 def fixture_route(route):
  u=route.request.url
  if 'upload.wikimedia.org' in u:route.fulfill(status=200,content_type='image/webp',body=(public/'dubai-skyline.webp').read_bytes())
  elif 'tile.openstreetmap' in u:route.fulfill(status=200,content_type='image/png',body=(public/'icon-192.png').read_bytes())
  elif u.startswith(('http://','https://')):route.abort()
  else:route.continue_()
 page.route('**/*',fixture_route)
 page.set_content(html);page.evaluate("Object.defineProperty(window,'localStorage',{value:{data:new Map(),getItem(k){return this.data.get(k)??null},setItem(k,v){this.data.set(k,String(v))},removeItem(k){this.data.delete(k)}}})");page.add_style_tag(content=css);page.add_style_tag(content=(public/'vendor/leaflet.css').read_text());page.add_script_tag(content=(public/'vendor/leaflet.js').read_text());page.add_script_tag(type='module',content=app)
 page.wait_for_function("typeof window.fixtureShow==='function'",timeout=5000)
 # Confirm enforcement, not merely the presence of a policy: an inline style probe
 # must be blocked. CSSOM-based flexGrow assignments must continue to work.
 page.evaluate("""policy=>{const meta=document.createElement('meta');meta.httpEquiv='Content-Security-Policy';meta.content=policy.replace(/frame-ancestors[^;]*;?/,'');document.head.append(meta);const probe=document.createElement('div');probe.id='csp-probe';probe.setAttribute('style','width:42px');document.body.append(probe)}""",policy)
 page.wait_for_timeout(100)
 assert page.locator('#csp-probe').evaluate("e=>getComputedStyle(e).width!=='42px'"), 'CSP must block inline styles'
 assert violations, 'Expected a style-src violation for the probe'
 page.evaluate("document.querySelector('#csp-probe').remove()")
 violations.clear()

 page.evaluate("window.fixtureShow('expenses')")
 assert page.locator('.report-currency').count()==1 and page.locator('.budget-detailed .currency-switch').count()==0
 assert page.locator('.categories-filter .participant-filter .person-avatar').count()==2
 assert page.locator('.categories-filter [data-mode="0"]').get_attribute('aria-label')=='Dashaa'
 old=page.evaluate('fixtureTrip()');page.locator('.report-currency [data-mode=RUB]').click();assert 'RUB' in page.locator('.budget-total strong').inner_text()
 page.evaluate("window.fixtureShow('home')");assert 'RUB' in page.locator('.budget-total strong').inner_text()
 page.evaluate("window.fixtureShow('expenses')");page.locator('.report-currency [data-mode=AED]').click();assert page.evaluate('fixtureTrip()')==old
 page.locator('.categories-filter [data-mode="0"]').click();assert page.locator('.categories-filter [data-mode="0"]').get_attribute('aria-pressed')=='true'
 page.locator('[data-action=expense-view][data-mode=categories]').click();assert page.locator('.finance-categories .participant-filter').count()==2
 for w in [320,375,390,430,768,1440]:
  page.set_viewport_size({'width':w,'height':844});assert page.evaluate('document.documentElement.scrollWidth <= innerWidth+1'),w
  assert page.locator('.categories-filter').evaluate('e=>e.scrollWidth<=e.clientWidth+1'),w
  assert page.locator('.budget-detailed').evaluate('e=>e.scrollWidth<=e.clientWidth+1'),w
 page.set_viewport_size({'width':390,'height':844})
 page.locator('[data-action=expense-view][data-mode=list]').click();page.locator('.categories-filter [data-mode=all]').click()
 assert page.evaluate('document.scrollingElement.scrollHeight<=innerHeight+1')
 assert not page.locator('.masthead').is_visible();page.locator('#app').evaluate('e=>e.scrollTop=e.scrollHeight');assert page.locator('#app').evaluate('e=>e.scrollTop')>0
 assert page.evaluate('scrollY')==0
 page.evaluate("fixtureShow('home')");assert page.locator('.masthead').is_visible()
 page.evaluate("fixtureShow('route')");assert not page.locator('.masthead').is_visible()
 page.evaluate("fixtureShow('expenses')");assert not page.locator('.masthead').is_visible()
 assert page.locator('.expense-browser').evaluate("e=>e.getBoundingClientRect().top-document.querySelector('.budget-detailed .budget-people').getBoundingClientRect().bottom>=12")
 page.locator('#app').evaluate('e=>e.scrollTop=0')
 if os.environ.get('DUBAI_PREVIEW_DIR'):page.screenshot(path=os.path.join(os.environ['DUBAI_PREVIEW_DIR'],'expenses.png'))
 page.evaluate("fixtureOpenExpense('11111111-1111-4111-8111-111111111111')")
 d=page.locator('dialog[open]');assert d.locator('[name=share]').input_value()=='70';assert d.locator('[name=ownership]').input_value()=='shared'
 assert '140 AED' in d.locator('[data-allocation-person="0"]').inner_text()
 d.locator('[name=share]').fill('63.25');assert '126,5 AED' in d.locator('[data-allocation-person="0"]').inner_text()
 d.locator('[name=ownership]').select_option('first');assert d.locator('[name=share]').input_value()=='100'
 d.locator('[name=ownership]').select_option('shared');assert d.locator('[name=share]').input_value()=='63.25'
 d.locator('[name=share]').fill('70');d.locator('[name=share]').scroll_into_view_if_needed()
 for w,h in [(320,568),(375,667),(390,844),(430,932),(768,768),(1440,900)]:
  page.set_viewport_size({'width':w,'height':h})
  d.locator('#edit-form').evaluate('e=>e.scrollTop=e.scrollHeight')
  box=d.bounding_box(); save=d.locator('button[type=submit]').bounding_box()
  assert box['y']>=-1 and box['y']+box['height']<=h+1,(w,h,box)
  assert save['y']>=box['y'] and save['y']+save['height']<=box['y']+box['height']+1,(w,h,box,save)
  assert d.locator('#edit-form').evaluate('e=>e.scrollHeight<=e.clientHeight+1||e.scrollTop>0'),(w,h)
 page.set_viewport_size({'width':390,'height':844})
 if os.environ.get('DUBAI_PREVIEW_DIR'):page.screenshot(path=os.path.join(os.environ['DUBAI_PREVIEW_DIR'],'allocation.png'))
 d.locator('button[type=submit]').click();d.wait_for(state='hidden',timeout=8000)
 check=page.evaluate('fixtureTrip()');assert check['expenses'][0]['share']==70;assert check['settings']['personal']==[200,100]
 page.evaluate("window.fixtureShow('map')");assert not page.locator('.masthead').is_visible();page.locator('.leaflet-container').wait_for(timeout=10000)
 assert page.locator('.map-floating-top').bounding_box()['y']<=15
 page.locator('[data-action=map-presentation][data-mode=list]').click();assert page.locator('#trip-map').count()==0
 assert page.locator('#map-collection-items').is_visible();assert page.locator('[data-id="wish:66666666-6666-4666-8666-666666666666"]').is_visible()
 if os.environ.get('DUBAI_PREVIEW_DIR'):page.screenshot(path=os.path.join(os.environ['DUBAI_PREVIEW_DIR'],'list.png'))
 page.locator('[data-id="wish:55555555-5555-4555-8555-555555555555"]').click();sheet=page.locator('#map-sheet');assert sheet.get_attribute('data-view')=='place'
 assert sheet.locator('.navigator-button').get_attribute('data-navigator')=='yandexnavi://build_route_on_map?lat_to=25.19&lon_to=55.27'
 assert 'yandex.ru/maps/' in sheet.locator('.navigator-button').get_attribute('href')
 initial_height=sheet.bounding_box()['height'];handle=sheet.locator('.place-drag-handle');rect=handle.bounding_box()
 page.mouse.move(rect['x']+rect['width']/2,rect['y']+rect['height']/2);page.mouse.down();page.mouse.move(rect['x']+rect['width']/2,rect['y']-160,steps=8);page.mouse.up()
 assert 'is-expanded' in sheet.get_attribute('class'),sheet.get_attribute('class');assert sheet.bounding_box()['height']>initial_height
 assert sheet.locator('.map-selection-content .place-photo img').first.evaluate('e=>getComputedStyle(e).objectFit')=='contain'
 assert sheet.locator('.map-selection-content').evaluate('e=>e.scrollHeight>e.clientHeight')
 assert sheet.locator('.map-selection-footer').is_visible()
 if os.environ.get('DUBAI_PREVIEW_DIR'):page.screenshot(path=os.path.join(os.environ['DUBAI_PREVIEW_DIR'],'place.png'))
 rect=handle.bounding_box();page.mouse.move(rect['x']+rect['width']/2,rect['y']+rect['height']/2);page.mouse.down();page.mouse.move(rect['x']+rect['width']/2,rect['y']+160,steps=8);page.mouse.up();assert 'is-expanded' not in sheet.get_attribute('class')
 sheet.locator('[data-action=map-dismiss]').click();assert page.locator('#map-collection-items').is_visible()
 page.evaluate("window.fixtureShow('home');window.fixtureShow('map')");assert page.locator('[data-action=map-presentation][data-mode=list]').get_attribute('aria-pressed')=='true'
 page.locator('[data-action=map-presentation][data-mode=map]').click();page.locator('.leaflet-container').wait_for(timeout=10000)
 assert page.locator('#trip-map').count()==1
 # Check a short dialog and long record can both reach their last element.
 page.evaluate("fixtureShow('home')");page.locator('[data-action=converter-settings]').click()
 d=page.locator('dialog[open]');page.set_viewport_size({'width':320,'height':400});d.locator('#edit-form').evaluate('e=>e.scrollTop=e.scrollHeight')
 box=d.bounding_box();last=d.locator('.converter-trip-settings .actions button').last.bounding_box()
 assert last['y']+last['height']<=box['y']+box['height']+1,(box,last)
 d.locator('#close-editor').click();page.set_viewport_size({'width':390,'height':844})
 assert not errors,errors;assert not violations,violations
 print('PASS isolated Chromium fixture with production CSP and actual Leaflet: 6 widths, avatar filters, report currency, fixed scroll, home-only header, budget gap, bounded dialogs, 70/30 preservation and custom split preview, map/list, photo expansion, drag gestures; no JS or style CSP errors')
 browser.close()

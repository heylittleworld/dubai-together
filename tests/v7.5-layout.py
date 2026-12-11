import json,base64,re,pathlib,os
from playwright.sync_api import sync_playwright
root=pathlib.Path(__file__).resolve().parents[1]
modules={}
def uri(name):
 if name in modules:return modules[name]
 s=(root/name).read_text()
 s=re.sub(r"from '\./([^']+)'",lambda m:"from '"+uri(m[1])+"'",s)
 modules[name]='data:text/javascript;base64,'+base64.b64encode(s.encode()).decode();return modules[name]
s=(root/'app.js').read_text();s=re.sub(r"from '\./([^']+)'",lambda m:"from '"+uri(m[1])+"'",s)
s=s.replace("new URL('./', import.meta.url)","new URL('https://fixture.invalid/')").replace("const local = ['127.0.0.1', 'localhost', '[::1]'].includes(location.hostname);","const local = true;").replace('const cloud = Boolean(cloudFunctionUrl);','const cloud = false;')
s=s[:s.index("setInterval(refresh, cloud ? 15_000 : 4000);")]
s=s.replace("const page = () => pages.has(location.hash.slice(1)) ? location.hash.slice(1) : 'home';","let fixturePage='home'; const page=()=>fixturePage;")
s=s.replace("async function loadWeather() {","async function loadWeather() { return;")
# The production source is retained except for external connections, startup and fixture page selection.
s+='''
const base=structuredClone(initialTripForFixture);
base.settings={...base.settings,name:'Dubai Together',start:'2026-12-18',end:'2026-12-21',names:['Dashaa','Mashaa'],budget:5000,personal:[2500,2500],rates:{AED:1,RUB:.0445,USD:3.6725},ratesMode:'auto',ratesUpdatedAt:'2026-12-11'};
const record=(id,title,date)=>({id,title,date,note:'',files:[]});
base.expenses=[{...record('e1','Билеты','2026-12-11'),currency:'RUB',amount:37372,rate:.0445,payer:1,share:50,category:'Перелёт'},{...record('e2','Продукты','2026-12-11'),currency:'AED',amount:250,rate:1,payer:1,share:50,category:'Еда'},{...record('e3','Сувениры','2026-12-11'),currency:'USD',amount:100,rate:3.6725,payer:0,share:50,category:'Покупки'}];
base.route=[{...record('r1','Музей будущего','2026-12-18'),time:'10:00',address:'Dubai',link:'',price:null,travel:'',done:false},{...record('r2','Прогулка по набережной','2026-12-18'),time:'14:30',address:'',link:'',price:null,travel:'',done:false}];
state={slot:0,trip:base,joined:true};window.fixtureShow=(p)=>{fixturePage=p;render();};window.fixtureShow('home');
'''
s="import {initialTrip as initialTripForFixture} from '"+uri('model.js')+"';\n"+s
html=(root/'index.html').read_text();html=re.sub(r'<script[^>]*>.*?</script>','',html,flags=re.S);html=re.sub(r'<link[^>]*>','',html)
css=(root/'styles.css').read_text()
css=css.replace('url("./dubai-skyline.webp")','url(data:image/webp;base64,'+base64.b64encode((root/'dubai-skyline.webp').read_bytes()).decode()+')')
with sync_playwright() as pw:
 browser=pw.chromium.launch(**({'executable_path':os.environ['CHROMIUM_PATH']} if os.environ.get('CHROMIUM_PATH') else {}),headless=True,args=['--no-sandbox'])
 page=browser.new_page(viewport={'width':390,'height':844},device_scale_factor=1,is_mobile=True,has_touch=True)
 errors=[];page.on('pageerror',lambda e: errors.append(str(e)))
 page.set_content(html);page.add_style_tag(content=css);page.add_script_tag(type='module',content=s)
 page.wait_for_function("typeof window.fixtureShow==='function'",timeout=5000)
 for w in [320,375,390,430]:
  page.set_viewport_size({'width':w,'height':844})
  for section in ['home','route','expenses','profile']:
   page.evaluate('(section)=>window.fixtureShow(section)',section)
   page.wait_for_timeout(70)
   result=page.evaluate('''() => ({width:document.documentElement.clientWidth,scrollWidth:document.documentElement.scrollWidth,currencies:document.querySelectorAll('.currency-switch').length,events:[...document.querySelectorAll('.club-event')].map(e=>getComputedStyle(e).borderRadius),expenses:[...document.querySelectorAll('.ledger-entry')].map(e=>getComputedStyle(e).borderRadius),panels:[...document.querySelectorAll('.expense-stack>.panel')].map(e=>({x:e.getBoundingClientRect().x,w:e.getBoundingClientRect().width,y:e.getBoundingClientRect().y,h:e.getBoundingClientRect().height})),buttonSizes:[...document.querySelectorAll('.currency-switch .chip')].map(e=>({w:e.getBoundingClientRect().width,h:e.getBoundingClientRect().height}))})''')
   assert result['scrollWidth']<=result['width']+1,(w,section,result)
   if section=='expenses':
    assert result['currencies']==1;assert len(set(round(p['w'],1) for p in result['panels']))==1;assert len(set(round(p['x'],1) for p in result['panels']))==1;assert all(r=='23px' for r in result['expenses']);assert all(abs((b['y']-a['y']-a['h'])-14)<1 for a,b in zip(result['panels'],result['panels'][1:]));assert all(b['h']<=30 for b in result['buttonSizes']);page.locator('.converter-details summary').click(); assert page.locator('#convert-result').inner_text(); assert page.evaluate('document.documentElement.scrollWidth<=document.documentElement.clientWidth+1');
   else: assert result['currencies']==0
   if section=='route':assert result['events'] and all(r=='23px' for r in result['events'])
   print('PASS',w,section,result['buttonSizes'],flush=True)
 assert not errors,errors
 browser.close()

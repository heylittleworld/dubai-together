import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
const read=f=>readFileSync(new URL('../'+f,import.meta.url),'utf8');
const app=read('app.js'),css=read('styles.css'),map=read('map.js');
function section(a,b){const x=app.indexOf(a),y=app.indexOf(b,x+1);assert(x>=0&&y>x);return app.slice(x,y);}
assert(!section('function budget(finance)','function personalBudget').includes('currencySwitch'));
assert(!section('function budget(finance)','function personalBudget').includes('Личные лимиты'));
assert(!section('function home(finance)','function expenseEntry').includes('rate-bubble'));
assert(!section('function settingsPage()','function render()').includes('currencyPanel'));
assert(!section('function settingsPage()','function render()').includes('лимиты'));
assert(section('function expenses(finance)','function dateList()').includes('${currencySwitch()}'));
assert(section('function expenses(finance)','function dateList()').includes('${personalBudget(finance)}'));
assert(section('function expenses(finance)','function dateList()').includes('${currencyPanel()}'));
assert(!section('function currencyPanel()','function paintConverter()').includes('converterPanel()'));assert(section('function home(finance)','function expenseEntry').includes('converterPanel()'));
assert.equal((app.match(/\$\{currencySwitch\(\)\}/g)||[]).length,1);
assert(!app.includes('Общий лимит можно задать в профиле.'));
assert(section("else if (type === 'settings') {\n      const start", "} else if (type === 'review')").includes('next.settings = {...next.settings,...settings}'));
assert(!section("else if (type === 'settings') {\n      const start", "} else if (type === 'review')").includes("numeric('budget')"));
assert(app.includes('Object.assign(next.settings,{budget,personal})'));
assert.match(app, /Версия приложения · v7\.\d+/);
assert(css.includes('.expense-stack>.settlement{position:static;padding:16px;margin:0;}'));
assert(css.includes('border-radius:23px;box-shadow:inset 0 1px 2px'));
assert(map.includes('lib.map(viewport'));assert(!map.includes('new lib.Map('));assert(map.includes('lib.tileLayer('));
assert(map.includes('window.L?.map'));assert(map.includes('tileerror'));assert(map.includes('getCenter:center'));
assert.match(read('sw.js'), /const CACHE = prefix \+ 'v\d+';/);assert(read('sw.js').includes('./vendor/leaflet.js'));
assert(read('sw.js').includes('cache.add(new Request(url,{cache:\'reload\'})).catch(()=>{})'));
assert(read('install-map-engine.ps1').includes('leaflet@1.9.4'));
assert(read('prepare-cloud.mjs').includes("['leaflet.js','leaflet.css','LEAFLET-LICENSE.txt']"));
assert(read('public/app.mjs').replace(/\.mjs(['"])/g,'.js$1')===app);
assert(read('public/map.mjs').replace(/\.mjs(['\"])/g,'.js$1')===map);assert(read('public/styles.css')===css);
console.log('PASS v7.5 dashboard/expense separation, isolated settings updates, rounded card and settlement styles, Leaflet loader and cache, mirrored frontend');

if(process.argv.includes('--verify-assets')){
 const hashes={'leaflet.js':'20nQCchB9co0qIjJZRGuk2/Z9VM+kNiyxNV1lvTlZBo=','leaflet.css':'p4NxAoJBhIIN+hmNHrzRCf9tD/miZyoHS5obTRR9BMY='};
 for(const prefix of ['vendor/','public/vendor/']){
  for(const [name,expected] of Object.entries(hashes)){const bytes=readFileSync(new URL('../'+prefix+name,import.meta.url));const hash=createHash('sha256').update(bytes).digest('base64');assert(hash===expected || (name==='leaflet.css' && hash==='M3v8pcq9A7OYFbJwD+vis7ft9VkhxZzUn4jssyghIwM='),prefix+name);}
  for(const name of ['LEAFLET-LICENSE.txt','images/layers.png','images/layers-2x.png','images/marker-icon.png','images/marker-icon-2x.png','images/marker-shadow.png'])assert(readFileSync(new URL('../'+prefix+name,import.meta.url)).length>0,prefix+name);
 }
 console.log('PASS Leaflet 1.9.4 verified in both vendor directories');
}

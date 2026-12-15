import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash,randomUUID} from 'node:crypto';
import {initialTrip,finances,forecast,expenseEquivalent} from '../public/model.mjs';
import {searchWeb} from '../smart-search.mjs';
import {makeDraft} from '../assistant-ai.mjs';
const read=(f,encoding='utf8')=>readFileSync(new URL('../'+f,import.meta.url),encoding);
const app=read('public/app.mjs');
const extract=(a,b)=>{const i=app.indexOf(a),j=app.indexOf(b,i+1);assert(i>=0&&j>i);return app.slice(i,j);};
const trip=structuredClone(initialTrip);
trip.settings={...trip.settings,names:['Даша','Маша'],rates:{AED:1,RUB:.0445,USD:3.6725},budget:1000,personal:[500,500]};
const record=(title,amount,currency,payer)=>({id:randomUUID(),title,date:'2026-12-18',amount,currency,payer,share:50,rate:trip.settings.rates[currency],category:'Проживание',note:'',files:[]});
trip.route=[{id:randomUUID(),price:200,share:50}];
const f0=finances(trip,'AED');assert.equal(f0.total,0);assert.equal(forecast(trip).pending.reduce((a,b)=>a+b,0),20000);
const args={trip:()=>trip,expenseEquivalent,finances,avatar:()=>'',displayCurrency:()=> 'AED',missingFX:a=>Object.keys(a).length>0,panel:(_,body)=>body,iconBadge:()=>'',paidBreakdown:()=>'',exchangeWarning:a=>Object.keys(a).length?'NO_RATE':'',subtotal:(v,e,a)=>Object.keys(a).length&&!v?'NO_RATE':String(v),displayMinor:v=>String(v),fils:v=>String(v),toFils:(v,r)=>v*r*100,escape:String,displayedTotal:v=>String(v),button:()=>''};
const ui=new Function(...Object.keys(args),extract('function spendingTrack','function paidBreakdown')+extract('function budget(finance)','// Public weather')+'\nreturn {budget,personalBudget,overallBudgetProgress};')(...Object.values(args));
assert(ui.overallBudgetProgress(f0).includes('До общего лимита осталось 100000'));
assert(!ui.budget(f0).includes('Общий лимит'));
assert(!ui.budget(f0).includes('Прогноз на поездку'));assert(!ui.budget(f0).includes('Ещё запланировано'));assert(!ui.personalBudget(f0).includes('прогноз'));
trip.expenses=[record('Отель',21000,'RUB',0),record('Еда',100,'AED',1)];
const f=finances(trip,'RUB');assert.equal(f.debts.RUB,1050000);assert.equal(f.debts.AED,-5000);
const handler=extract("    if (action === 'edit') {","    if (action === 'review')");
const rows=extract('const debtRows =','const direction =');
const chosen=(payer,currency)=>{let picked;const result=new Function('action','id','type','date','food','trip','finances','currencies','control','openEditor','notify',rows+handler)( 'edit','', 'transfers','',undefined,()=>trip,finances,['AED','RUB','USD'],{dataset:{payer,currency}},(_,__,preset)=>{picked=preset;},()=>{});return picked;};
assert.deepEqual(chosen('0','AED'),{date:'',title:'Взаиморасчёт',payer:0,currency:'AED',defaultDebt:'AED'});
assert.deepEqual(chosen('1','RUB'),{date:'',title:'Взаиморасчёт',payer:1,currency:'RUB',defaultDebt:'RUB'});
assert.equal(chosen('0','RUB'),undefined);
assert(app.includes('class="settlement-row"')&&app.includes('data-payer="${payer}" data-currency="${currency}"'));
const css=read('public/styles.css');assert(css.includes('.finance-history .chips { margin-bottom:11px; }'));assert(css.includes('place-items: center;'));assert(app.includes('M17.8 19.2 16 11'));
for(const prefix of ['', 'public/']) {
 const map=read(prefix+(prefix?'map.mjs':'map.js'));
 for(const name of ['leaflet.css','leaflet.js']){const hash=createHash('sha256').update(read(prefix+'vendor/'+name,null)).digest('base64');assert(map.includes('sha256-'+hash));}
 assert(Number(/const CACHE = prefix \+ 'v(\d+)'/.exec(read(prefix+'sw.js'))?.[1])>=29);assert(read(prefix+'sw.js').includes('favicon-32.png'));
 for(const [name,size] of [['icon-192.png',192],['icon-512.png',512],['apple-touch-icon.png',180],['favicon-32.png',32]]){const png=read(prefix+name,null);assert.equal(png.readUInt32BE(16),size);assert.equal(png.readUInt32BE(20),size);}
 assert(read(prefix+'index.html').includes('favicon-32.png'));
}
assert(read('.gitattributes').includes('vendor/leaflet.css text eol=lf'));
console.log('PASS merged UI: actual-only budget, two-currency debt direction presets, icons, pinned Leaflet bytes, cache and asset dimensions');
const originalFetch=globalThis.fetch, originalWarn=console.warn;const keys=['BRAVE_SEARCH_API_KEY','YANDEX_ASSISTANT_API_KEY','YANDEX_VISION_FOLDER_ID'];const saved=Object.fromEntries(keys.map(k=>[k,process.env[k]]));
const urls=[],logs=[];let mode='retry';
try {
 process.env.BRAVE_SEARCH_API_KEY=' test-token ';delete process.env.YANDEX_ASSISTANT_API_KEY;delete process.env.YANDEX_VISION_FOLDER_ID;
 console.warn=(...v)=>logs.push(v);
 globalThis.fetch=async (input,opts)=>{const u=new URL(input);assert.equal(u.hostname,'api.search.brave.com');assert.equal(opts.headers['X-Subscription-Token'],'test-token');urls.push(u);if(mode==='fail'||mode==='retry'&&u.searchParams.has('count'))return Response.json({error:{code:'VALIDATION',detail:'private body text',meta:{errors:[{loc:['query','count'],input:'test-token'}]}}},{status:422});return Response.json({web:{results:[{title:'Fixture official',url:'https://example.com',description:'Fixture only'}]}});};
 assert.equal((await searchWeb('  Dubai\u200b Mall   opening hours ')).length,1);assert.equal(urls.length,2);assert.equal(urls[0].searchParams.get('q'),'Dubai Mall opening hours');assert(!urls[1].searchParams.has('count'));
 assert(!JSON.stringify(logs).includes('test-token'));assert(!JSON.stringify(logs).includes('private body text'));assert(JSON.stringify(logs).includes('VALIDATION'));
 mode='ok';let response=await makeDraft('Сколько стоит подняться на Бурж халифа','2026-12-18',trip,0,{mode:'auto'});assert.equal(response.sources.length,1);assert.equal(urls.at(-1).searchParams.get('q'),'Burj Khalifa At The Top official tickets prices');
 response=await makeDraft('Во сколько открывается Dubai Mall','2026-12-18',trip,0,{mode:'auto'});assert.equal(response.sources.length,1);assert.equal(urls.at(-1).searchParams.get('q'),'Dubai Mall official opening hours');
 const count=urls.length;response=await makeDraft('Маша private booking','2026-12-18',trip,0,{mode:'web'});assert.match(response.reply,/без личных данных/);assert.equal(urls.length,count);
 await makeDraft('Сколько стоит такси до Дубай Молл','2026-12-18',trip,0,{mode:'auto'});assert.equal(urls.length,count);
 mode='fail';await assert.rejects(searchWeb('public tourist question'),error=>error.upstreamStatus===422&&error.message.includes('VALIDATION')&&!error.message.includes('private body text'));
 console.log('PASS mock Brave 422 retry, normalized public query, safe diagnostics, tourist intent and private-query rejection');
} finally {globalThis.fetch=originalFetch;console.warn=originalWarn;for(const k of keys){if(saved[k]===undefined)delete process.env[k];else process.env[k]=saved[k];}}

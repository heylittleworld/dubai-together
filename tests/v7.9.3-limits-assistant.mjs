import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import {initialTrip, finances, toFils, expenseEquivalent, validPlaceCategory} from '../public/model.mjs';
import {makeDraft} from '../assistant-ai.mjs';
const read=f=>readFileSync(new URL('../'+f,import.meta.url),'utf8');
const app=read('public/app.mjs');
const extract=(a,b)=>{const i=app.indexOf(a), j=app.indexOf(b,i+1); assert(i>=0&&j>i);return app.slice(i,j);};
const trip=structuredClone(initialTrip);
Object.assign(trip.settings,{names:['Даша','Маша'],personal:[100,100],budget:500,start:'2026-12-18',end:'2026-12-21',rates:{AED:1,RUB:.04,USD:3.6725}});
const item=(title,amount,payer,share,extra={})=>({id:randomUUID(),title,date:'2026-12-18',currency:'AED',amount,rate:1,payer,share,category:'Еда',note:'',files:[],...extra});
trip.expenses=[item('Обед',120,0,50),item('Покупка',20,1,100)];
trip.bookings=[{...item('Оплаченный отель',30,1,100),kind:'Отель',paid:true},{...item('Будущая бронь',400,0,50),paid:false}];
trip.route=[{title:'План',price:1000,share:50,date:'2026-12-18'}];
const f=finances(trip);assert.deepEqual(f.shares,[11000,6000]);assert.equal(f.total,17000);
const ui=new Function('format','trip','finances','displayCurrency','missingFX','panel','iconBadge','avatar','escape','displayMinor','toFils','button','exchangeWarning','subtotal','displayedTotal',
  extract('function spendingTrack','const daysBetween')+extract('function budget(finance','// Public weather')+'\nreturn budget;')
  ({format:n=>String(n)},()=>trip,finances,()=> 'RUB',x=>Object.keys(x).length>0,(_,body)=>body,()=>'',()=>'',String,(n,c)=>`${n/100} ${c}`,toFils,()=>'',()=> '',String,(n)=>`${n/100} RUB`);
const html=ui(finances(trip,'RUB'),true);
assert.match(html,/Личный лимит/);
assert.equal((html.match(/<progress/g)||[]).length,trip.settings.personal.filter(cap=>cap>0).length+(trip.settings.budget>0?1:0));
assert.doesNotMatch(html,/Прогноз/);
assert(app.includes('${budget(finance,true)}'));assert(!app.includes('Лимиты и доли'));assert(app.includes('share: numeric(\'share\')'));assert(app.includes('class="btn subtle navigator-button"'));assert(read('public/styles.css').includes('.actions .navigator-button'));assert(app.includes("field.value = assistantText = ''"));
console.log('PASS personal limits: exact financial burden, paid bookings only, no transfers/plans, exceeded/unset/missing FX, preserve historical allocation, navigator styling, composer clearing');
const oldFetch=globalThis.fetch;const oldEnv={...process.env};let calls=0;
try {
  process.env.YANDEX_ASSISTANT_API_KEY='mock';process.env.YANDEX_VISION_FOLDER_ID='mock';process.env.GEOAPIFY_API_KEY='mock';process.env.BRAVE_SEARCH_API_KEY='mock';
  globalThis.fetch=async()=>{calls++;throw Error('direct data intents must not use a provider');};
  const ask=(prompt,opts={mode:'auto'})=>makeDraft(prompt,'2026-12-18',trip,0,opts);
  let r=await ask('Насколько мы приблизились к лимиту?');assert.match(r.reply,/Даша: 110\.00 AED/);assert.match(r.reply,/превышение 10\.00 AED/);assert.match(r.reply,/Маша: 60\.00 AED/);assert.match(r.reply,/осталось 40\.00 AED/);
  r=await ask('Сколько я сейчас должна Маше?');assert.match(r.reply,/задолженност/);assert.equal(calls,0);
  const tomorrow=new Date(Date.parse(new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Dubai'}).format(new Date()))+86400000).toISOString().slice(0,10);
  trip.route.push({title:'Музей завтра',date:tomorrow,time:'13:00'});trip.bookings.push({title:'Отель завтра',kind:'Отель',date:tomorrow,time:'12:00',paid:false});
  r=await ask('Что у нас запланировано на завтра?');assert.match(r.reply,/Музей завтра/);assert.match(r.reply,/Заселение: Отель завтра/);assert(r.reply.indexOf('12:00')<r.reply.indexOf('13:00'));assert.equal(calls,0);
  let mode='ambiguous'; const requests=[];
  const place=(name,lat,lon,formatted,category)=>({properties:{name,lat,lon,formatted,category}});
  globalThis.fetch=async (input,opts)=>{
    const u=new URL(input);requests.push(u);
    if(u.hostname==='api.geoapify.com')return Response.json({features:mode==='ambiguous'?[place('Fixture Park North',25.1,55.1,'North address','leisure.park'),place('Fixture Park South',25.2,55.2,'South address','leisure.park')]:[place('Fixture Park North',25.1,55.1,'North address','leisure.park')]});
    if(u.hostname.endsWith('wikipedia.org'))return Response.json({query:{pages:[]}});
    if(u.hostname==='api.search.brave.com')return Response.json({error:{code:'VALIDATION'}},{status:422});
    throw Error('Unexpected mocked endpoint '+u.hostname);
  };
  r=await ask('Добавь Fixture Park в коллекцию');assert.equal(r.places.length,2);assert.equal(r.drafts,undefined);assert.equal(r.places[0].category,'park');
  mode='chosen';r=await ask('Fixture Park North',{mode:'place-details',context:{location:{lat:25.1,lng:55.1}}});assert.deepEqual(r.place.location,{lat:25.1,lng:55.1});assert.equal(r.place.address,'North address');assert.equal(r.place.category,'park');assert.equal(r.place.photo,undefined);
  r=await ask('Fixture Park North',{mode:'place-details',context:{location:{lat:25.2,lng:55.2}}});assert.equal(r.place,undefined);
  r=await ask('Сколько стоит Ferrari World?');assert.equal(r.mode,'web');assert.match(r.reply,/Актуальные сведения не подтверждены/);assert(!r.reply.includes('422'));assert(r.retryable);assert(requests.some(u=>u.hostname==='api.search.brave.com'&&u.searchParams.get('q')==='Ferrari World Abu Dhabi official tickets prices'));
  console.log('PASS assistant: exact read-only finances and limits, plans plus bookings, ambiguous place selection, verified coordinate preservation, no fabricated photos, tourist query and friendly web error');
} finally {globalThis.fetch=oldFetch;for(const k of Object.keys(process.env))if(!(k in oldEnv))delete process.env[k];Object.assign(process.env,oldEnv);}

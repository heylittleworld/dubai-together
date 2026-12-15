import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {initialTrip,validTrip,foreignReviewChanged,finances} from '../model.js';
import {locationFromLink,validLocation} from '../map.js';
import {makeDraft} from '../assistant-ai.mjs';
import {randomUUID} from 'node:crypto';
const src=readFileSync(new URL('../app.js',import.meta.url),'utf8');
const collections=['expenses','transfers','route','bookings','wish'];
const locationOf=item=>validLocation(item.location)?item.location:locationFromLink(item.mapUrl||item.link);
const foodItem=item=>item.food===true;
// This helper extraction test does not render icons; category rendering is covered by v7.7-place-categories.
const markerCategory=item=>({category:item.category||'favorite',categoryIcon:'fixture'});
const extract=(start,end)=>src.slice(src.indexOf(start),src.indexOf(end,src.indexOf(start)));
const helpers=new Function('collections','locationOf','foodItem','markerCategory',extract('function searchRecords(t, query)','function openGlobalSearch()')+extract('function allMapMarkers(t)','function mapMarkers()')+'\nreturn {searchRecords,duplicateExpenses,allMapMarkers};')(collections,locationOf,foodItem,markerCategory);
const trip=structuredClone(initialTrip);trip.settings.names=['Dashaa','Mashaa'];
const point={lat:25.198,lng:55.271},wishId=randomUUID(),routeId=randomUUID(),expenseId=randomUUID();
const wish={id:wishId,title:'Museum of the Future',address:'Dubai',link:'',note:'Проверить билет',date:'',files:[],price:100,location:point,reviews:[null,null]};
const route={id:routeId,title:'Экскурсия',date:'2026-12-19',time:'13:00',address:'Dubai',link:'',note:'',files:[],price:100,travel:'',done:false,wishId};
const expense={id:expenseId,title:'Билет в музей',date:'2026-12-19',amount:100,rate:1,currency:'AED',category:'Развлечения',payer:0,share:50,routeId,note:'',files:[{id:randomUUID(),name:'ticket.pdf'}]};
trip.wish.push(wish);trip.route.push(route);trip.expenses.push(expense);assert(validTrip(trip));
assert.equal(helpers.searchRecords(trip,'TICKET.PDF')[0].item.id,expenseId);
assert.equal(helpers.searchRecords(trip,'museum dubai')[0].item.id,wishId);
assert.equal(helpers.searchRecords(trip,'not-found').length,0);
assert.equal(helpers.duplicateExpenses(trip,{...expense,id:randomUUID()}).length,1);
assert.equal(helpers.duplicateExpenses(trip,{...expense,id:randomUUID(),routeId:'',amount:101}).length,0);
const markers=helpers.allMapMarkers(trip);assert.equal(markers.length,1);assert.equal(markers[0].refs.length,1);assert.deepEqual(markers[0].point,point);
const second=structuredClone(trip);second.wish.push({...wish,id:randomUUID(),title:'Other place',location:{lat:25.25,lng:55.35}});assert.equal(helpers.allMapMarkers(second).length,2);
assert.equal(finances(trip).total,10000);
const before=structuredClone(trip),local=structuredClone(trip),remote=structuredClone(trip);
const a=randomUUID(),b=randomUUID();local.settings.avatars={0:'data:image/jpeg;base64,AAAA'};remote.settings.avatars={1:'data:image/jpeg;base64,BBBB'};local.settings.checklist={[a]:{title:'Паспорт',done:false}};remote.settings.checklist={[b]:{title:'Зарядка',done:true}};
const mergePart=extract('function mergeTrips(base, mine, remote, prefer = \'local\')','function paintSync()');
const equalPart=extract('const canonical =','let offlineKey');
const merge=new Function('collections','validTrip',equalPart+mergePart+'\nreturn mergeTrips;')(collections,validTrip);
const merged=merge(before,local,remote);assert.equal(merged.conflicts.length,0);assert(validTrip(merged.trip));assert.equal(Object.keys(merged.trip.settings.avatars).length,2);assert.equal(Object.keys(merged.trip.settings.checklist).length,2);
const bad=structuredClone(merged.trip);bad.settings.avatars[0]='javascript:alert(1)';assert(!validTrip(bad));
const altered=structuredClone(trip);altered.wish[0].reviews[1]={verdict:'Стоит того',rating:5,comment:'',priority:true};assert(validTrip(altered));assert(foreignReviewChanged(trip,altered,0));assert(!foreignReviewChanged(trip,altered,1));
console.log('PASS v7 local search, duplicate detection, linked map markers, concurrent avatar/checklist merge, validation, private review priority');
const oldFetch=globalThis.fetch;const keys=['YANDEX_ASSISTANT_API_KEY','YANDEX_VISION_FOLDER_ID','BRAVE_SEARCH_API_KEY','GEOAPIFY_API_KEY'];const env=Object.fromEntries(keys.map(k=>[k,process.env[k]]));
let responseValue,queries=[],modelRequests=[];
const sample={type:'expenses',title:'Кофе',date:'2026-12-19',amount:20,currency:'AED',payer:0,share:50,category:'Еда',note:'',reply:'Проверь',targetId:'',fieldsToChange:[]};
try {
 for(const k of keys)process.env[k]='test-only';
 globalThis.fetch=async (url,options={})=>{const u=new URL(url);let value;
  if(u.hostname==='ai.api.cloud.yandex.net'){const request=JSON.parse(options.body);modelRequests.push(request);value={choices:[{message:{content:request.response_format?JSON.stringify(responseValue):'Проверенные тестовые источники [1]'}}]};}
  else if(u.hostname==='api.search.brave.com'){queries.push(u.searchParams.get('q'));value={web:{results:[{title:'Test source',url:'https://example.com/info',description:'Test snippet'}]}};}
  else if(u.hostname==='api.geoapify.com'){queries.push(u.searchParams.get('text'));value={features:[{properties:{name:'Example Cafe',formatted:'Dubai, UAE',lat:25.2,lon:55.3,city:'Dubai'}}]};}
  else throw Error('unexpected '+u.hostname);
  return new Response(JSON.stringify(value),{status:200});};
 responseValue={reply:'Два черновика',searchTool:'none',searchQuery:'',drafts:[sample,{...sample,title:'Такси',amount:60,category:'Транспорт'}]};
 let r=await makeDraft('Два расхода','2026-12-19',merged.trip,0,{mode:'auto'});assert.equal(r.drafts.length,2);assert.equal(r.drafts[1].data.amount,60);assert.equal(queries.length,0);assert(!modelRequests[0].messages[0].content.includes('data:image/jpeg'));
 responseValue={reply:'Ищу',searchTool:'web',searchQuery:'Dubai Museum official ticket price',drafts:[]};r=await makeDraft('Сколько стоит?','2026-12-19',trip,0,{mode:'auto'});assert.equal(r.sources.length,1);assert.equal(queries.at(-1),responseValue.searchQuery);
 responseValue={reply:'Ищу',searchTool:'places',searchQuery:'Example Cafe Dubai',drafts:[]};r=await makeDraft('Найди кафе рядом','2026-12-19',trip,0,{mode:'auto'});assert.equal(r.places[0].title,'Example Cafe');assert.equal(queries.at(-1),responseValue.searchQuery);
 responseValue={reply:'Ищу',searchTool:'web',searchQuery:'Dashaa private booking',drafts:[]};const count=queries.length;r=await makeDraft('Личные данные','2026-12-19',trip,0,{mode:'auto'});assert.equal(queries.length,count);assert(r.reply.includes('без личных данных'));
 responseValue={reply:'Проверка',searchTool:'none',searchQuery:'',drafts:[null,{...sample,amount:-10},sample]};r=await makeDraft('Черновики','2026-12-19',trip,0,{mode:'auto'});assert.equal(r.drafts.length,1);assert.equal(r.drafts[0].data.amount,20);
 console.log('PASS v7 AI automatic tool selection, multiple drafts, provider mocks, private query rejection, invalid draft filtering');
} finally {globalThis.fetch=oldFetch;for(const k of keys){if(env[k]===undefined)delete process.env[k];else process.env[k]=env[k];}}

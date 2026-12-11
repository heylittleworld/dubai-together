import assert from 'node:assert/strict';
import {searchPlaces,searchWeb} from '../smart-search.mjs';
import {makeDraft} from '../assistant-ai.mjs';
import {initialTrip,validTrip,validPlacePhoto} from '../public/model.mjs';
const original=globalThis.fetch; const trip=structuredClone(initialTrip);trip.settings.names=['Dashaa','Mashaa'];trip.settings.start='2026-12-18';trip.settings.end='2026-12-21';
const id='00000000-0000-4000-8000-000000000001';trip.expenses=[{id,title:'Lunch',date:'2026-12-18',note:'',files:[],amount:100,currency:'AED',rate:1,payer:0,share:50,category:'Еда'}];assert(validTrip(trip));
const photo={url:'https://upload.wikimedia.org/wikipedia/commons/thumb/a/a0/Example.jpg/640px-Example.jpg',source:'https://commons.wikimedia.org/wiki/File:Example.jpg',artist:'Test photographer',license:'CC BY-SA 4.0',licenseUrl:'https://creativecommons.org/licenses/by-sa/4.0/'};assert(validPlacePhoto(photo));assert(!validPlacePhoto({...photo,url:'javascript:alert(1)'}));
let answer;let aiBody;globalThis.fetch=async (url,options={})=>{const u=new URL(url);let data;
if(u.hostname==='en.wikipedia.org')data={query:{pages:[{title:'Burj Khalifa',index:1,fullurl:'https://en.wikipedia.org/wiki/Burj_Khalifa',description:'Skyscraper',pageimage:'Example.jpg',coordinates:[{lat:25.197,lng:55.274,lon:55.274}]}]}};
else if(u.hostname==='commons.wikimedia.org')data={query:{pages:[{title:'File:Example.jpg',imageinfo:[{thumburl:photo.url,descriptionurl:photo.source,extmetadata:{Artist:{value:'<b>Test photographer</b>'},LicenseShortName:{value:photo.license},LicenseUrl:{value:photo.licenseUrl}}}]}]}};
else if(u.hostname==='api.geoapify.com'){assert.equal(u.searchParams.get('apiKey'),'fake-geo');data={features:[{properties:{name:'Example Cafe',formatted:'Dubai, UAE',lat:25.2,lon:55.3,city:'Dubai'}}]};}
else if(u.hostname==='api.search.brave.com'){assert.equal(options.headers['X-Subscription-Token'],'fake-brave');data={web:{results:[{title:'Official source',url:'https://example.com',description:'A test result'},{title:'Unsafe',url:'javascript:alert(1)'}]}};}
else if(u.hostname==='ai.api.cloud.yandex.net'){aiBody=JSON.parse(options.body);data={choices:[{message:{content:JSON.stringify(answer)}}]};}else throw Error('unexpected URL '+url);return new Response(JSON.stringify(data),{status:200});};
try {
 delete process.env.GEOAPIFY_API_KEY;let r=await searchPlaces('Burj Khalifa');assert.equal(r.results[0].title,'Burj Khalifa');assert.deepEqual(r.results[0].photo,photo);assert(validPlacePhoto(r.results[0].photo));
 process.env.GEOAPIFY_API_KEY='fake-geo';r=await searchPlaces('Example Cafe');assert.equal(r.results[0].location.lng,55.3);assert.equal(r.results[0].address,'Dubai, UAE');assert(!r.results[0].link.includes('fake-geo'));r=await searchPlaces('Burj Khalifa','wiki');assert(r.results[0].photo);
 process.env.BRAVE_SEARCH_API_KEY='fake-brave';assert.equal((await searchWeb('test')).length,1);assert.equal((await makeDraft('test','2026-12-18',trip,0,{mode:'web'})).sources.length,1);
 delete process.env.YANDEX_ASSISTANT_API_KEY;let a=await makeDraft('Сколько мы потратили?','2026-12-18',trip,0);assert(a.reply.includes('100.00 AED'));assert(a.reply.includes('50.00 AED'));
 process.env.YANDEX_ASSISTANT_API_KEY='fake-ai';process.env.YANDEX_VISION_FOLDER_ID='fake-folder';
 answer={type:'expenses',title:'Dinner',date:'2026-12-18',amount:240,currency:'AED',payer:1,share:50,category:'Еда',note:'',reply:'Review',targetId:'',fieldsToChange:[]};a=await makeDraft('Add dinner','2026-12-18',trip,0,{context:{page:'expenses'}});assert.equal(a.data.payer,1);assert.equal(a.data.amount,240);assert(aiBody.messages[0].content.includes('Lunch'));assert(aiBody.messages[0].content.includes('finance'));assert(aiBody.messages[0].content.includes('expenses'));
 answer={...answer,targetId:id,fieldsToChange:['amount','payer'],amount:110,payer:0};a=await makeDraft('Edit Lunch','2026-12-18',trip,0);assert.equal(a.targetId,id);assert.deepEqual(a.patch,{amount:110,payer:0});assert.equal(a.data.title,'Lunch');assert.equal(trip.expenses[0].amount,100);
 answer={...answer,targetId:'missing'};a=await makeDraft('Edit missing','2026-12-18',trip,0);assert(!a.targetId);
 answer={...answer,targetId:'',amount:-100};a=await makeDraft('Bad expense','2026-12-18',trip,0);assert(!a.type);
 console.log('PASS provider mocks, licensed photo metadata, URL safety, web search, deterministic finance response, contextual AI draft, validated edit and rejection of invalid records');
} finally {globalThis.fetch=original;for(const k of ['GEOAPIFY_API_KEY','BRAVE_SEARCH_API_KEY','YANDEX_ASSISTANT_API_KEY','YANDEX_VISION_FOLDER_ID'])delete process.env[k];}

import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {makeDraft} from '../assistant-ai.mjs';
const trip={settings:{names:['Dashaa','Mashaa']},route:[{id:'event-1',title:'Абу-Даби',date:'2026-12-20'}],wish:[],bookings:[]};
const old=globalThis.fetch, key=process.env.GEOAPIFY_API_KEY;
try {
 process.env.GEOAPIFY_API_KEY='mock';
 globalThis.fetch=async url=>{const u=new URL(url);assert.equal(u.hostname,'api.geoapify.com');assert.equal(u.searchParams.get('text'),'Abu Dhabi');return new Response(JSON.stringify({features:[{properties:{name:'Abu Dhabi',formatted:'Abu Dhabi, UAE',lat:24.45,lon:54.38}}]}));};
 const r=await makeDraft('Отметь Абу даби на карте','2026-12-18',trip,0,{mode:'auto'});
 assert.equal(r.drafts[0].targetId,'event-1');assert.deepEqual(r.drafts[0].patch.location,{lat:24.45,lng:54.38});assert(r.reply.includes('сохрани'));assert(!trip.route[0].location);
 const empty={...trip,route:[]};const n=await makeDraft('Отметь Абу-Даби на карте','2026-12-18',empty,0,{mode:'auto'});assert.equal(n.drafts[0].type,'wish');
 globalThis.fetch=async()=>{throw Error('offline')};const e=await makeDraft('Отметь Абу-Даби на карте','2026-12-18',trip,0,{mode:'auto'});assert(!e.drafts);assert(e.reply.includes('не сохранена'));
}finally{globalThis.fetch=old;if(key===undefined)delete process.env.GEOAPIFY_API_KEY;else process.env.GEOAPIFY_API_KEY=key;}
const src=readFileSync(new URL('../app.js',import.meta.url),'utf8');const itinerary=src.slice(src.indexOf('function itinerary()'),src.indexOf('function bookings()'));assert(!itinerary.includes('planNavigation'));assert(!src.includes('class="home-tools"'));assert(!src.includes('${checklistPanel()}'));assert(src.includes('class="converter-grid"'));assert(src.includes('class="map-wishlist"'));
console.log('PASS v7.3 map action draft, geocoding failure, existing event link, simplified navigation and converter structure');

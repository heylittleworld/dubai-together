
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { initialTrip, placeKey } from '../public/model.mjs';
import { makeDraft } from '../assistant-ai.mjs';
import { handle } from '../yandex-function/handler.mjs';

const trip = structuredClone(initialTrip);
trip.settings.start = '2026-12-18';
trip.settings.end = '2026-12-21';
assert.equal(placeKey('Бурдж-Халифу'), placeKey('Burj Khalifa'));
assert.notEqual(placeKey('Ferrari World'), placeKey('Dubai Mall'));
const ferrari = { name:'Ferrari World', lat:24.4838, lon:54.607, category:'entertainment' };
const mall = { name:'Dubai Mall', lat:25.1975, lon:55.2792, category:'commercial.shopping_mall' };
const burj = { name:'Burj Khalifa', lat:25.1972, lon:55.2742, category:'tourism.sights' };
const restaurant = { name:'Nearby restaurant fixture', lat:25.103, lon:55.173, category:'catering.restaurant' };
const ownerToken = 'a'.repeat(43);
const accounts = [{}];
const sessions = [{ hash:createHash('sha256').update(ownerToken).digest('hex'), slot:0, expires:Date.now()+60000 }];
let limitRejections = 0, legacy = true, databasePermissionDenied = false, lookupFailed = false;
const buckets = [];
Object.assign(process.env, { DUBAI_DB_MODE:'shared', DUBAI_APP_ORIGIN:'https://test.invalid', SUPABASE_URL:'https://supabase.invalid',
  SUPABASE_PUBLISHABLE_KEY:'sb_publishable_test', DUBAI_DATABASE_KEY:'b'.repeat(43), GEOAPIFY_API_KEY:'fake-geo-key', YANDEX_ASSISTANT_API_KEY:'' });
const fetchReal = globalThis.fetch;
globalThis.fetch = async (input, config) => {
  const url = new URL(input);
  if (url.hostname === 'supabase.invalid') {
    const { p_operation, p_args } = JSON.parse(config.body);
    if (p_operation === 'state_read') return Response.json({ version:1,payload:{trip,rev:0,accounts,sessions} });
    if (p_operation === 'limit_take') {
      buckets.push(p_args.key);
      if (databasePermissionDenied) return Response.json({ code:'42501' },{status:403});
      if (legacy && p_args.key.startsWith('places:')) {
        limitRejections++;
        return Response.json({ code:'22023', message:'Invalid Dubai Together limit' },{status:400});
      }
      return Response.json(true);
    }
  }
  if (url.hostname === 'api.geoapify.com') {
    if (lookupFailed) return Response.json({}, {status:429});
    if (url.pathname === '/v2/places') {
      assert(url.searchParams.get('filter').startsWith('circle:55.17,25.1,'));
      return Response.json({features:[{properties:restaurant}]});
    }
    assert.equal(url.searchParams.get('filter'),'countrycode:ae');
    const lookup=new Map([['Ferrari World',ferrari],['Dubai Mall',mall],['Burj Khalifa',burj]]);
    const place=lookup.get(url.searchParams.get('text'));
    return Response.json({features:place?[{properties:place}]:[]});
  }
  if (url.hostname.endsWith('wikipedia.org')) return Response.json({ query:{pages:[]} });
  throw Error('Unexpected mocked endpoint: '+url.hostname);
};
try {
  const search = async () => {
    const answer=await handle({httpMethod:'POST',queryStringParameters:{route:'places'},headers:{origin:'https://test.invalid',
      'content-type':'application/json','x-dubai-request':'1','x-dubai-session':ownerToken},body:JSON.stringify({query:'Dubai Mall'})});
    return { status:answer.statusCode,data:JSON.parse(answer.body),headers:answer.headers };
  };
  assert.equal((await search()).data.results[0].category,'shopping');
  assert.equal(limitRejections,1);
  assert.deepEqual(buckets,['places:0','assistant:0']);
  legacy=false;
  assert.equal((await search()).headers['X-Dubai-Release'],'7.8');
  assert.equal(buckets.at(-1),'places:0');
  databasePermissionDenied=true;
  const length=buckets.length;
  assert.equal((await search()).status,502);
  assert.equal(buckets.length,length+1);
  databasePermissionDenied=false;

  const ask = prompt=>makeDraft(prompt,'2026-12-18',trip,0,{mode:'auto'});
  const ferrariDraft=(await ask('Добавь Феррари парк в места к посещению')).drafts[0];
  assert.equal(ferrariDraft.data.category,'entertainment');
  assert.deepEqual(ferrariDraft.data.location,{lat:ferrari.lat,lng:ferrari.lon});
  assert.equal((await ask('Добавь Дубай Молл')).drafts[0].data.title,'Dubai Mall');
  assert.equal((await ask('Добавь Бурдж-Халифу в планы на второй день')).drafts[0].planDate,'2026-12-19');
  trip.wish.push({ id:'existing',title:'Dubai Mall',location:{lat:mall.lat,lng:mall.lon} });
  assert.equal((await ask('Добавь Дубай Молл')).existingPlaceId,'existing');
  trip.bookings.push({ kind:'Отель',title:'Test Hotel',location:{lat:25.1,lng:55.17} });
  assert.equal((await ask('Найди ресторан рядом с нашим отелем')).places[0].category,'restaurant');
  lookupFailed=true;
  const partial=await ask('Добавь Феррари парк в места к посещению');
  assert.equal(partial.drafts[0].data.location,undefined);
  assert.match(partial.reply,/Координаты подтвердить не удалось/);
} finally { globalThis.fetch=fetchReal; }
console.log('PASS v7.8 legacy/current rate-limit RPC, UAE place lookup, draft enrichment, duplicates, nearby food and no invented location.');


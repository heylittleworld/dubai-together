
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
  if (url.hostname.endsWith('wikipedia.org')) return Response.json({query:{pages:lookupFailed?[]:[
    {title:'Ferrari World',description:'Amusement park in Abu Dhabi',index:1,fullurl:'https://en.wikipedia.org/wiki/Ferrari_World',
      coordinates:[{lat:ferrari.lat,lon:ferrari.lon}],pageimage:'Ferrari World logo.svg',pageprops:{wikibase_item:'Q673656'}},
  ]}});
  if (url.hostname === 'www.wikidata.org') return Response.json({claims:{P18:[{mainsnak:{datavalue:{value:'Ferrari park.jpg'}}}]}});
  if (url.hostname === 'commons.wikimedia.org') return Response.json({query:{pages:[{title:'File:Ferrari park.jpg',
    imageinfo:[{thumburl:'https://thumb.wikimedia.org/wikipedia/commons/thumb/f/example/Ferrari_park.jpg/960px-Ferrari_park.jpg',
      descriptionurl:'https://commons.wikimedia.org/wiki/File:Ferrari_park.jpg',mime:'image/jpeg',
      extmetadata:{Artist:{value:'Photographer'},LicenseShortName:{value:'CC BY-SA 3.0'},LicenseUrl:{value:'https://creativecommons.org/licenses/by-sa/3.0/'}}}]}]}});
  if (url.hostname === 'thumb.wikimedia.org') return new Response(null,{headers:{'content-type':'image/jpeg','content-length':'4830'}});
  if (url.hostname === 'ai.api.cloud.yandex.net') return Response.json({choices:[{message:{content:JSON.stringify({
    searchTool:'places',searchQuery:'Ferrari World',reply:'Нашёл место',drafts:[
      {type:'wish',title:'Феррари парк'},
      {type:'route',title:'Ferrari World',date:'2026-12-19'},
    ],
  })}}]});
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
  const headers=(await search()).headers;
  assert.equal(headers['X-Dubai-Release'],'7.9.3');
  assert.equal(headers['X-Dubai-Build'],'29');
  assert.equal(buckets.at(-1),'places:0');
  databasePermissionDenied=true;
  const length=buckets.length;
  assert.equal((await search()).status,502);
  assert.equal(buckets.length,length+1);
  databasePermissionDenied=false;

  const ask = prompt=>makeDraft(prompt,'2026-12-18',trip,0,{mode:'auto'});
  const ferrariDraft=(await ask('Добавь Феррари парк в места к посещению')).drafts[0];
  assert.equal(ferrariDraft.data.category,'entertainment');
  assert.equal(ferrariDraft.data.photo.artist,'Photographer');
  assert.match(ferrariDraft.data.note,/Amusement park/);
  process.env.YANDEX_ASSISTANT_API_KEY='mock';
  process.env.YANDEX_VISION_FOLDER_ID='mock';
  const combined=await ask('Можешь добавить в вишлист Феррари парк?');
  assert.equal(combined.drafts.length,1);
  assert.equal(combined.drafts[0].type,'wish');
  assert.equal(combined.drafts[0].data.photo.license,'CC BY-SA 3.0');
  assert.equal(combined.places,undefined);
  assert.equal(combined.drafts[0].planDate,undefined);
  const scheduled=await ask('Можешь добавить посещение Феррари на второй день?');
  assert.equal(scheduled.drafts.length,1);
  assert.equal(scheduled.drafts[0].planDate,'2026-12-19');
  assert.deepEqual(ferrariDraft.data.location,{lat:ferrari.lat,lng:ferrari.lon});
  assert.equal((await ask('Добавь Дубай Молл')).drafts[0].data.title,'Dubai Mall');
  assert.equal((await ask('Добавь Бурдж-Халифу в планы на второй день')).drafts[0].planDate,'2026-12-19');
  trip.wish.push({ id:'existing',title:'Dubai Mall',location:{lat:mall.lat,lng:mall.lon} });
  assert.equal((await ask('Добавь Дубай Молл')).existingPlaceId,'existing');
  trip.bookings.push({ kind:'Отель',title:'Test Hotel',location:{lat:25.1,lng:55.17} });
  assert.equal((await ask('Найди ресторан рядом с нашим отелем')).places[0].category,'restaurant');
  lookupFailed=true;
  const partial=await ask('Сохрани Неизвестный объект в коллекцию');
  assert.equal(partial.drafts[0].data.location,undefined);
  assert.match(partial.reply,/Координаты подтвердить не удалось/);
} finally { globalThis.fetch=fetchReal; }
console.log('PASS v7.8 legacy/current rate-limit RPC, UAE place lookup, draft enrichment, duplicates, nearby food and no invented location.');


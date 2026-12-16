import { placeName, placeKey, validPlacePhoto, validPlaceCategory } from './public/model.mjs';

const fail = (status, message) => Object.assign(new Error(message), {status});
const clean = (x,n=250) => typeof x === 'string' ? x.slice(0,n) : '';
const safeUrl = x => {try {const u=new URL(x);return u.protocol==='https:'?u.href:'';}catch{return '';}};
async function request(url, options={}) {
  const r=await fetch(url,{...options,signal:AbortSignal.timeout(9000),redirect:'error'});
  if(!r.ok) throw Object.assign(fail(502,'Провайдер поиска ответил HTTP '+r.status+'.'),{upstreamStatus:r.status});
  return r.json();
}
// Explicit, user-triggered search only. Geoapify uses OSM; Wikimedia is a separate open reference source.
const wikiHeaders={'User-Agent':'DubaiTogether/7.8 (personal travel planner; https://github.com/heylittleworld/dubai-together)'};
const wikiQuery=(host,params)=>{const u=new URL('https://'+host+'/w/api.php');for(const [k,v] of Object.entries(params))u.searchParams.set(k,v);return u;};
const plain=x=>clean(String(x||'').replace(/<[^>]*>/g,'').replace(/&amp;/g,'&').replace(/&quot;/g,'"'),250);
const rasterTypes = new Set(['image/jpeg','image/png','image/webp']);
async function commonsPhotos(pages){
  const names=[...new Set(pages.map(p=>p.pageimage).filter(x=>typeof x==='string'&&x.length<240
    && /\.(?:jpe?g|png|webp)$/i.test(x) && !/\b(?:logo|flag|diagram)\b/i.test(x.replace(/_/g,' '))))];
  if(!names.length)return new Map();
  try{
    const data=await request(wikiQuery('commons.wikimedia.org',{action:'query',titles:names.map(n=>'File:'+n).join('|'),prop:'imageinfo',iiprop:'url|size|extmetadata|mime',iiurlwidth:'640',format:'json',formatversion:'2'}),{headers:wikiHeaders});
    return new Map((data.query?.pages||[]).flatMap(p=>{
      const info=p.imageinfo?.[0],m=info?.extmetadata||{},license=plain(m.LicenseShortName?.value),artist=plain(m.Artist?.value),url=safeUrl(info?.thumburl),source=safeUrl(info?.descriptionurl),licenseUrl=safeUrl(m.LicenseUrl?.value);
      const photo={url,source,artist,license,licenseUrl};
      if (!validPlacePhoto(photo) || (info.mime && !rasterTypes.has(info.mime))) return [];
      if (Number(info.size)>0 && Number(info.size)<=2*1024*1024) {
        const original={...photo,url:safeUrl(info.url)};
        if (validPlacePhoto(original)) photo.originalUrl=original.url;
      }
      return [[p.title.replace(/^File:/,'').replace(/_/g,' '),photo]];
    }));
  }catch{return new Map();}
}

const placeCategoryRules = [
  ['cafe', /\bcatering\.cafe\b/, { amenity: ['cafe'] }],
  ['restaurant', /\bcatering\.(?:restaurant|fast_food)\b/, { amenity: ['restaurant', 'fast_food', 'food_court'] }],
  ['viewpoint', /\btourism\.viewpoint\b/, { tourism: ['viewpoint'] }],
  ['museum', /\b(?:entertainment\.museum|tourism\.museum|entertainment\.culture\.gallery)\b/, { tourism: ['museum', 'gallery'] }],
  ['hotel', /\baccommodation\.hotel\b/, { tourism: ['hotel', 'motel', 'resort'] }],
  ['shopping', /^commercial(?:\.|$)/, { shop: ['mall', 'department_store', 'supermarket'] }],
  ['beach', /\b(?:beach|natural\.sand\.beach)\b/, { natural: ['beach'] }],
  ['wellness', /\b(?:healthcare|service|leisure|sport)\.(?:spa|wellness)\b/, { leisure: ['spa'], amenity: ['spa'], shop: ['massage'] }],
  ['park', /\bleisure\.(?:park|garden)\b/, { leisure: ['park', 'garden', 'nature_reserve'] }],
  ['entertainment', /\b(?:entertainment|leisure\.amusement)\b/, { tourism: ['theme_park', 'zoo', 'aquarium'], amenity: ['cinema', 'theatre'] }],
  ['transport', /^(?:public_transport|airport)(?:\.|$)/, { public_transport: ['station', 'stop_position', 'platform'], railway: ['station', 'halt', 'tram_stop'], amenity: ['bus_station', 'ferry_terminal'], aeroway: ['aerodrome', 'terminal'] }],
  ['landmark', /\btourism\.(?:sights|attraction)\b/, { tourism: ['attraction'], historic: ['monument', 'memorial', 'castle', 'archaeological_site'] }],
];

function geoapifyCategory(properties) {
  const reported = [properties.category, ...(Array.isArray(properties.categories) ? properties.categories : [])];
  const tags = properties.datasource?.raw || {};
  // Prefer specific OSM tags to a broader provider category such as tourism.sights.
  return placeCategoryRules.find(([, , match]) =>
    Object.entries(match).some(([key, values]) => values.includes(tags[key])))?.[0]
    || placeCategoryRules.find(([, match]) => reported.some(value => typeof value === 'string' && match.test(value)))?.[0];
}

const inEmirates = point => point && Number.isFinite(point.lat) && Number.isFinite(point.lng)
  && point.lat >= 22.5 && point.lat <= 26.2 && point.lng >= 51.4 && point.lng <= 56.6;
function geoResult(feature) {
  const p = feature.properties || {};
  const category = geoapifyCategory(p);
  return { ...(category ? { category } : {}), title: clean(p.name || p.address_line1 || p.formatted),
    address: clean(p.formatted), location: { lat:p.lat, lng:p.lon },
    link: 'https://www.openstreetmap.org/?mlat='+encodeURIComponent(p.lat)+'&mlon='+encodeURIComponent(p.lon),
    source: 'https://www.openstreetmap.org/copyright', area: clean(p.district || p.suburb || p.city,80) };
}
const geoProvider = 'Geoapify / OpenStreetMap';
const referenceProvider = 'Wikipedia / Wikimedia Commons';
const wikiCategories = [
  ['shopping', /shopping (?:mall|cent(?:er|re))|торговый центр/i],
  ['entertainment', /theme park|amusement park|парк аттракционов/i],
  ['restaurant', /\brestaurant\b|ресторан/i], ['cafe', /\bcaf[eé]\b|кафе/i],
  ['landmark', /skyscraper|tower|monument|небоскрёб|небоскреб|башня/i],
  ['museum', /museum|gallery|музей|галерея/i],
  ['beach', /beach|пляж/i], ['hotel', /hotel|отель/i], ['park', /public park|городской парк/i],
  ['viewpoint', /observation deck|viewpoint|смотровая площадка/i], ['transport', /metro station|railway station|airport|станция метро|аэропорт/i], ['wellness', /\bspa\b|wellness|спа/i],
];
const referenceCache = new Map();

async function referencePlaces(query, photoOnly) {
  const normalized = placeName(query);
  const language = /[а-яё]/i.test(normalized) ? 'ru' : 'en';
  const params = { action:'query', generator:'search', gsrsearch: normalized, gsrnamespace:'0', gsrlimit:'6',
    prop:'coordinates|info|description|pageimages|pageprops', ppprop:'wikibase_item', piprop:'name', pilicense:'free', inprop:'url', format:'json', formatversion:'2' };
  const host = language + '.wikipedia.org';
  const data = await request(wikiQuery(host,params), { headers:wikiHeaders });
  const pages = (data.query?.pages || []).filter(page => photoOnly || inEmirates({lat:page.coordinates?.[0]?.lat,lng:page.coordinates?.[0]?.lon}));
  const photos = await commonsPhotos(pages);
  return { provider: referenceProvider + (photoOnly ? ' · лицензированные фотографии' : ' · справочные места'), results:
    pages.sort((a,b)=>a.index-b.index).map(p => {
      const [category] = wikiCategories.find(([, match]) => match.test(p.description || '')) || [];
      const photo = photos.get(String(p.pageimage || '').replace(/_/g,' '));
      return { title:clean(p.title), address:'', link:safeUrl(p.fullurl), source:safeUrl(p.fullurl), note:clean(p.description,1000),
        ...(category ? {category} : {}), ...(photo ? {photo} : {}),
        ...(p.pageprops?.wikibase_item ? {entity:p.pageprops.wikibase_item} : {}),
        ...(p.coordinates?.[0] ? {location:{lat:p.coordinates[0].lat,lng:p.coordinates[0].lon}} : {}) };
    }).filter(p => p.title && p.link && (!photoOnly || p.photo)) };
}

async function cachedReference(query, photoOnly) {
  const key = String(photoOnly) + ':' + placeKey(query);
  const saved = referenceCache.get(key);
  if (saved && saved.expires > Date.now()) return saved.result;
  const result = referencePlaces(query, photoOnly);
  if (referenceCache.size >= 100) referenceCache.delete(referenceCache.keys().next().value);
  referenceCache.set(key, { result, expires: Date.now() + 15 * 60 * 1000 });
  try { return await result; } catch (error) { referenceCache.delete(key); throw error; }
}

export async function searchPlaces(query, provider='auto') {
  if(typeof query!=='string'||!query.trim()||query.length>200)throw fail(400,'Введите название места до 200 символов.');
  if (provider === 'wiki') return cachedReference(query, true);
  query = placeName(query);
  const key=process.env.GEOAPIFY_API_KEY;
  if (key) {
    try {
      const u=new URL('https://api.geoapify.com/v1/geocode/search');
      for(const [k,v] of Object.entries({text:query,filter:'countrycode:ae',limit:'6',lang:'en',apiKey:key}))u.searchParams.set(k,v);
      const data=await request(u);
      const results=(data.features||[]).slice(0,6).map(geoResult).filter(p=>p.title&&inEmirates(p.location));
      if(results.length || provider==='geoapify') return {provider:geoProvider,results};
    } catch (error) {
      if(provider==='geoapify') throw error;
      console.warn('Dubai Together Geoapify search unavailable', {status:error.upstreamStatus || error.status, kind:error.name});
    }
  } else if (provider === 'geoapify') {
    throw fail(503,'Серверный поиск Geoapify пока не подключён.');
  }
  try {
    const fallback = await cachedReference(query, false);
    return { ...fallback, fallback: true };
  } catch (error) {
    console.warn('Dubai Together reference search unavailable', { status:error.upstreamStatus || error.status, kind:error.name });
    throw fail(502,'Географический поиск сейчас недоступен. Geoapify и справочный поиск не вернули результат.');
  }
}

async function entityPhotos(entity) {
  if (!/^Q\d+$/.test(entity || '')) return [];
  const data = await request(wikiQuery('www.wikidata.org',{
    action:'wbgetclaims',entity,property:'P18',format:'json',
  }),{headers:wikiHeaders});
  const files=(data.claims?.P18||[]).filter(claim=>claim.rank!=='deprecated')
    .map(claim=>({pageimage:claim.mainsnak?.datavalue?.value})).slice(0,4);
  return [...(await commonsPhotos(files)).values()];
}

async function verifiedPhoto(photos,deadline=Date.now()+10000) {
  for (const candidate of photos.filter(validPlacePhoto)) {
    const {originalUrl,...photo}=candidate;
    for (const url of new Set([photo.url,originalUrl].filter(Boolean))) {
      if(Date.now()>=deadline)return;
      try {
        const response=await fetch(url,{headers:wikiHeaders,method:'HEAD',redirect:'error',signal:AbortSignal.timeout(Math.max(1,Math.min(3500,deadline-Date.now())))});
        if(response.ok && rasterTypes.has(response.headers.get('content-type')?.split(';')[0])
          && Number(response.headers.get('content-length'))<=2*1024*1024) return {...photo,url};
      } catch { /* the next verified Commons candidate may still be available */ }
    }
  }
}

// Optional reference/photo lookup must never discard the already found coordinates.
async function beforeDeadline(promise,deadline,fallback) {
  let timer;
  try {return await Promise.race([Promise.resolve(promise).catch(()=>fallback),new Promise(resolve=>{timer=setTimeout(()=>resolve(fallback),Math.max(0,deadline-Date.now()));})]);}
  finally {clearTimeout(timer);}
}
export async function placeWithPhoto(place) {
  const {entity, photo:initial, ...result}=place;
  const deadline=Date.now()+12000;
  let same;
  const initialVerified=await verifiedPhoto([initial],deadline);
  if(!initialVerified && Date.now()<deadline) {
    const reference=await beforeDeadline(cachedReference(place.title,false),deadline,null);
    same=reference?.results?.find(item=>placeKey(item.title)===placeKey(place.title) && item.location && place.location
      && Math.hypot(item.location.lat-place.location.lat,item.location.lng-place.location.lng)<0.012);
  }
  const inferred = new Map([
    ['Ferrari World','entertainment'],['Dubai Mall','shopping'],['Burj Khalifa','landmark'],
    ['Museum of the Future','museum'],['Ain Dubai','entertainment'],
  ]).get(placeName(place.title));
  result.title = same?.title || placeName(place.title);
  result.note = same?.note || place.note || '';
  result.category = inferred || (validPlaceCategory(place.category) && place.category!=='other' ? place.category : same?.category)
    || wikiCategories.find(([,match])=>match.test(result.title))?.[0] || 'other';
  let photo=initialVerified;
  if(!photo && Date.now()<deadline)photo=await verifiedPhoto([same?.photo],deadline);
  if(!photo && Date.now()+1000<deadline){const candidates=await beforeDeadline(entityPhotos(same?.entity || entity),deadline,[]);photo=await verifiedPhoto(candidates,deadline);}
  return photo ? {...result,photo} : result;
}

export async function nearbyRestaurants(point) {
  if (!inEmirates(point)) throw fail(400, 'У отеля нет точки в ОАЭ.');
  const key = process.env.GEOAPIFY_API_KEY;
  if (!key) throw fail(503, 'Для поиска ресторанов рядом с отелем нужен подключённый Geoapify.');
  const center = point.lng + ',' + point.lat;
  const url = new URL('https://api.geoapify.com/v2/places');
  for (const [k,v] of Object.entries({ categories:'catering.restaurant', filter:'circle:'+center+',2000',
    bias:'proximity:'+center, limit:'6', lang:'en', apiKey:key })) url.searchParams.set(k,v);
  const data = await request(url);
  return { provider:geoProvider, results:(data.features || []).slice(0,6).map(geoResult).filter(p=>p.title && inEmirates(p.location)) };
}

// Keep only a public, bounded query; never include private trip context or a full provider response in logs.
function normalizedWebQuery(value) {
  if (typeof value !== 'string') return '';
  return value.normalize('NFKC').replace(/[\p{Cc}\p{Cf}]/gu,' ').replace(/\s+/gu,' ').trim();
}
const braveFields = new Set(['q','count','offset','country','search_lang','ui_lang','safesearch','freshness','result_filter','spellcheck','text_decorations','X-Subscription-Token']);
const braveCodes = new Set(['VALIDATION','INVALID_PARAMETER','INVALID_REQUEST','SUBSCRIPTION_TOKEN_INVALID','SUBSCRIPTION_TOKEN_MISSING','SUBSCRIPTION_TOKEN_EXPIRED','QUOTA_LIMITED','RATE_LIMITED','INTERNAL','FORBIDDEN','UNAUTHORIZED','NOT_FOUND']);
async function braveRequest(query, key, minimal = false) {
  const url = new URL('https://api.search.brave.com/res/v1/web/search');
  url.searchParams.set('q',query);
  if (!minimal) url.searchParams.set('count','8');
  const response = await fetch(url,{headers:{Accept:'application/json','X-Subscription-Token':key},signal:AbortSignal.timeout(9000),redirect:'error'});
  if (response.ok) return response.json();
  let code = '', fields = [], upstreamId = '';
  try {
    const body = await response.json();
    const error = body?.error;
    if (braveCodes.has(error?.code)) code = error.code;
    if (typeof error?.id==='string' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(error.id)) upstreamId = error.id;
    const details = Array.isArray(error?.meta?.errors) ? error.meta.errors : [];
    fields = [...new Set(details.flatMap(item=>Array.isArray(item?.loc)?item.loc.filter(field=>braveFields.has(field)):[]))];
  } catch { /* No untrusted response content enters logs or user messages. */ }
  console.warn('Dubai Together Brave Search rejected request',{status:response.status,code:code||'UNKNOWN',fields,upstreamId,queryLength:[...query].length,wordCount:query.split(' ').length,minimal});
  const hint = response.status===422 ? 'Проверь параметры или подписку Brave Search; в журнале функции сохранён код ошибки.'
    : response.status===401 || response.status===403 ? 'Проверь серверный ключ и доступ Brave Search.'
    : response.status===429 ? 'Лимит Brave Search исчерпан; повтори позже.' : 'Попробуй повторить позже.';
  throw Object.assign(fail(502,'Brave Search: HTTP '+response.status+(code?' · '+code:'')+'. '+hint),{upstreamStatus:response.status,upstreamCode:code});
}

export async function searchWeb(query) {
  const key=process.env.BRAVE_SEARCH_API_KEY?.trim();
  if(!key) throw fail(503,'Для веб-поиска нужен серверный BRAVE_SEARCH_API_KEY.');
  const publicPhrase=normalizedWebQuery(query);
  if(!publicPhrase || [...publicPhrase].length>200 || publicPhrase.split(' ').length>50) throw fail(400,'Для веб-поиска нужна короткая публичная фраза до 200 символов.');
  let data;
  try { data=await braveRequest(publicPhrase,key); }
  catch(error) {
    // The documented minimal request only contains q. Retry validation errors once, not auth or rate-limit failures.
    if (error.upstreamStatus!==422) throw error;
    data=await braveRequest(publicPhrase,key,true);
  }
  return (data.web?.results||[]).slice(0,8).map(x=>({title:clean(x.title),url:safeUrl(x.url),snippet:clean(x.description,1200)})).filter(x=>x.url);
}

import { placeName, placeKey } from './public/model.mjs';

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
async function commonsPhotos(pages){
  const names=[...new Set(pages.map(p=>p.pageimage).filter(x=>typeof x==='string'&&x.length<240))];
  if(!names.length)return new Map();
  try{
    const data=await request(wikiQuery('commons.wikimedia.org',{action:'query',titles:names.map(n=>'File:'+n).join('|'),prop:'imageinfo',iiprop:'url|extmetadata|mime',iiurlwidth:'640',format:'json',formatversion:'2'}),{headers:wikiHeaders});
    return new Map((data.query?.pages||[]).flatMap(p=>{
      const info=p.imageinfo?.[0],m=info?.extmetadata||{},license=plain(m.LicenseShortName?.value),artist=plain(m.Artist?.value),url=safeUrl(info?.thumburl),source=safeUrl(info?.descriptionurl),licenseUrl=safeUrl(m.LicenseUrl?.value);
      if(!url||!source||new URL(url).hostname!=='upload.wikimedia.org'||new URL(source).hostname!=='commons.wikimedia.org'||!(/^(?:CC BY(?:-SA)? [1-4]\.[0-9]|CC0|Public domain)/i.test(license))||!artist||(!licenseUrl&&!/^Public domain/i.test(license)))return [];
      return [[p.title.replace(/^File:/,'').replace(/_/g,' '),{url,source,artist,license,licenseUrl}]];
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
  ['landmark', /skyscraper|tower|monument|небоскрёб|небоскреб|башня/i],
  ['museum', /museum|gallery|музей|галерея/i],
  ['beach', /beach|пляж/i], ['hotel', /hotel|отель/i], ['park', /public park|городской парк/i],
];
const referenceCache = new Map();

async function referencePlaces(query, photoOnly) {
  const normalized = placeName(query);
  const language = /[а-яё]/i.test(normalized) ? 'ru' : 'en';
  const params = { action:'query', generator:'search', gsrsearch: normalized, gsrnamespace:'0', gsrlimit:'6',
    prop:'coordinates|info|description|pageimages', piprop:'name', pilicense:'free', inprop:'url', format:'json', formatversion:'2' };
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

export async function placeWithPhoto(place) {
  if (place.photo) return place;
  try {
    const {results} = await cachedReference(place.title, false);
    const same = results.find(item => placeKey(item.title) === placeKey(place.title) && item.photo
      && Math.hypot(item.location.lat-place.location.lat,item.location.lng-place.location.lng) < 0.012);
    return same ? { ...place, photo:same.photo, category:place.category || same.category } : place;
  } catch { return place; }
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

export async function searchWeb(query) {
  if(!process.env.BRAVE_SEARCH_API_KEY) throw fail(503,'Для веб-поиска нужен серверный BRAVE_SEARCH_API_KEY.');
  const u=new URL('https://api.search.brave.com/res/v1/web/search');u.searchParams.set('q',query);u.searchParams.set('count','5');
  const data=await request(u,{headers:{Accept:'application/json','X-Subscription-Token':process.env.BRAVE_SEARCH_API_KEY}});
  return (data.web?.results||[]).slice(0,5).map(x=>({title:clean(x.title),url:safeUrl(x.url),snippet:clean(x.description,600)})).filter(x=>x.url);
}

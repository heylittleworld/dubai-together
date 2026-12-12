const fail = (status, message) => Object.assign(new Error(message), {status});
const clean = (x,n=250) => typeof x === 'string' ? x.slice(0,n) : '';
const safeUrl = x => {try {const u=new URL(x);return u.protocol==='https:'?u.href:'';}catch{return '';}};
async function request(url, options={}) {
  const r=await fetch(url,{...options,signal:AbortSignal.timeout(9000),redirect:'error'});
  if(!r.ok) throw fail(502,'Сервис поиска временно недоступен (HTTP '+r.status+').');
  return r.json();
}
// Explicit, user-triggered search only. Geoapify uses OSM; Wikimedia is a separate open reference source.
const wikiHeaders={'User-Agent':'DubaiTogether/6.0 (personal travel planner; https://github.com/heylittleworld/dubai-together)'};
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

export async function searchPlaces(query, provider='auto') {
  if(typeof query!=='string'||!query.trim()||query.length>200)throw fail(400,'Введите название места до 200 символов.');
  query=query.trim();
  const aliases={'абу даби':'Abu Dhabi','абу-даби':'Abu Dhabi','дубай молл':'Dubai Mall','дубай-молл':'Dubai Mall','бурдж халифа':'Burj Khalifa','бурдж-халифа':'Burj Khalifa','музей будущего':'Museum of the Future','дубай марина':'Dubai Marina'};
  query=aliases[query.toLocaleLowerCase('ru')]||query;
  const key=process.env.GEOAPIFY_API_KEY;
  if(key && provider!=='wiki'){
    try{
    const u=new URL('https://api.geoapify.com/v1/geocode/search');
    for(const [k,v] of Object.entries({text:query,filter:'countrycode:ae',bias:'proximity:55.2708,25.2048',limit:'6',lang:'en',apiKey:key}))u.searchParams.set(k,v);
    const data=await request(u);
    const result={provider:'Geoapify / OpenStreetMap',results:(data.features||[]).slice(0,6).map(f=>{
      const p=f.properties||{};const category=geoapifyCategory(p);return { ...(category ? {category} : {}), title:clean(p.name||p.address_line1||p.formatted),address:clean(p.formatted),location:{lat:p.lat,lng:p.lon},link:'https://www.openstreetmap.org/?mlat='+encodeURIComponent(p.lat)+'&mlon='+encodeURIComponent(p.lon),source:'https://www.openstreetmap.org/copyright',note:'Данные: Geoapify / OpenStreetMap',area:clean(p.district||p.suburb||p.city,80)};
    }).filter(p=>p.title&&Number.isFinite(p.location.lat)&&Number.isFinite(p.location.lng))};
    if(result.results.length||provider!=='auto')return result;
    }catch(error){if(provider!=='auto')throw error;console.warn('Geoapify search failed; trying reference search',error.status||error.name);}
  }
  const u=new URL('https://en.wikipedia.org/w/api.php');
  for(const [k,v] of Object.entries({action:'query',generator:'search',gsrsearch:query+( /abu dhabi/i.test(query)?'':' Dubai'),gsrlimit:'6',prop:'coordinates|info|description|pageimages',piprop:'name',pilicense:'free',inprop:'url',format:'json',formatversion:'2'}))u.searchParams.set(k,v);
  const data=await request(u, {headers:wikiHeaders});
  const pages=data.query?.pages||[];const photos=await commonsPhotos(pages);
  return {provider:'Wikipedia / Wikimedia Commons (справочные статьи, не каталог заведений)',results:pages.sort((a,b)=>a.index-b.index).map(p=>({title:clean(p.title),address:'',link:safeUrl(p.fullurl),source:safeUrl(p.fullurl),note:clean(p.description,1000),...(photos.has(String(p.pageimage||'').replace(/_/g,' '))?{photo:photos.get(String(p.pageimage).replace(/_/g,' '))}:{}),...(p.coordinates?.[0]?{location:{lat:p.coordinates[0].lat,lng:p.coordinates[0].lon}}:{})})).filter(p=>p.title&&p.link)};
}
export async function searchWeb(query) {
  if(!process.env.BRAVE_SEARCH_API_KEY) throw fail(503,'Для веб-поиска нужен серверный BRAVE_SEARCH_API_KEY.');
  const u=new URL('https://api.search.brave.com/res/v1/web/search');u.searchParams.set('q',query);u.searchParams.set('count','5');
  const data=await request(u,{headers:{Accept:'application/json','X-Subscription-Token':process.env.BRAVE_SEARCH_API_KEY}});
  return (data.web?.results||[]).slice(0,5).map(x=>({title:clean(x.title),url:safeUrl(x.url),snippet:clean(x.description,600)})).filter(x=>x.url);
}

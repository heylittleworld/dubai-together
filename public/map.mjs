import { tracestrackTileKey } from './config.mjs';

const limit=85.051128;
const dubai={lat:25.198,lng:55.271};
const colors={bookings:'#a67444',route:'#7954ad',wish:'#42816a',food:'#ad527a',expenses:'#ad527a',transfers:'#a68232',selected:'#7954ad'};
const paths={bookings:'M3 19V5m18 14v-7H3m0 4h18M10 8h7a4 4 0 0 1 4 4M6 9h1',route:'M7 3v4m10-4v4M3 10h18M5 5h14v16H5z',wish:'M20 5c-3-3-7-1-8 2-1-3-5-5-8-2-5 5 2 11 8 15 6-4 13-10 8-15z',food:'M4 3v6a3 3 0 0 0 6 0V3M7 3v18m13 0V3c-3 1-5 4-5 9h5',expenses:'M3 6h18v13H3zm0 2h17m0 4h-5v4h5',transfers:'M3 8h17m-4-4 4 4-4 4m5 4H4m4-4-4 4 4 4',selected:'M5 12l4 4 10-10'};
const element=(tag,className)=>Object.assign(document.createElement(tag),{className});
export function validLocation(point) {
  return point && Number.isFinite(point.lat) && Number.isFinite(point.lng)
    && Math.abs(point.lat) <= limit && Math.abs(point.lng) <= 180;
}

export function locationFromLink(link) {
  if (!link) return null;
  try {
    const url = new URL(link);
    const coordinates = /(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)/;
    const google = /^(?:www\.)?google\.[a-z.]+$/i.test(url.hostname) && url.pathname.startsWith('/maps');
    let pairs = [];
    if (google) {
      const embedded = url.pathname.match(/!3d(-?[\d.]+)!4d(-?[\d.]+)/);
      pairs = [embedded, url.searchParams.get('query')?.match(coordinates), url.searchParams.get('q')?.match(coordinates)];
      if (!url.pathname.includes('/place/')) pairs.push(url.pathname.match(/@(-?[\d.]+),(-?[\d.]+)/));
    } else if (['www.openstreetmap.org', 'openstreetmap.org'].includes(url.hostname)) {
      pairs = [[null, url.searchParams.get('mlat'), url.searchParams.get('mlon')]];
    }
    for (const pair of pairs) {
      if (!pair?.[1] || !pair[2]) continue;
      const point = { lat: Number(pair[1]), lng: Number(pair[2]) };
      if (validLocation(point)) return point;
    }
  } catch {}
  return null;
}


export function markerData(markers){return {type:'FeatureCollection',features:markers.filter(m=>validLocation(m.point)).map(m=>({type:'Feature',geometry:{type:'Point',coordinates:[m.point.lng,m.point.lat]},properties:{key:m.key,kind:m.type,title:m.title,...(m.category ? {category:m.category} : {})}}))};}
export function rasterStyle(){return {version:8,sources:{osm:{type:'raster',tiles:['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],tileSize:256,maxzoom:19,attribution:'© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>'}},layers:[{id:'background',type:'background',paint:{'background-color':'#e5e9e9'}},{id:'osm',type:'raster',source:'osm',paint:{'raster-fade-duration':0}}]};}
// Leaflet uses DOM raster tiles instead of WebGL. This avoids dependence on GPU context creation.
let loading;
// Both verified CSS line-ending variants: Git LF and upstream CRLF. JS remains pinned.
const ASSET_HASH={js:'sha256-20nQCchB9co0qIjJZRGuk2/Z9VM+kNiyxNV1lvTlZBo=',css:'sha256-M3v8pcq9A7OYFbJwD+vis7ft9VkhxZzUn4jssyghIwM= sha256-p4NxAoJBhIIN+hmNHrzRCf9tD/miZyoHS5obTRR9BMY='};
function loadAsset(kind,url){return new Promise((resolve,reject)=>{
  const node=element(kind==='css'?'link':'script','');
  if(kind==='css'){node.rel='stylesheet';node.href=url;}else node.src=url;
  node.integrity=ASSET_HASH[kind];node.crossOrigin='anonymous';
  const done=error=>{clearTimeout(timer);node.onload=node.onerror=null;if(error){node.remove();reject(Error('Не удалось загрузить Leaflet '+kind));}else resolve();};
  const timer=setTimeout(()=>done(true),8000);node.onload=()=>done(false);node.onerror=()=>done(true);document.head.append(node);
});}
function loadLibrary(){
  if(window.L?.map)return Promise.resolve(window.L);
  if(loading)return loading;
  // CSS first: a partial script load must not leave the map unstyled on retry.
  loading=(async()=>{for(const kind of ['css','js']){const file='leaflet.'+kind;await loadAsset(kind,new URL('./vendor/'+file,import.meta.url).href);}if(!window.L?.map)throw Error('Leaflet API недоступен');return window.L;})().catch(e=>{loading=null;throw e;});return loading;
}
const ll=p=>[p.lat,p.lng];
const point=p=>({lat:p.lat,lng:((p.lng+180)%360+360)%360-180});
export function mountMap(root,{markers=[],selection,view,pick,onMarker,onView,onPoint}={}){
  const viewport=element('div','leaflet-viewport'),controls=element('div','map-z-controls'),status=element('div','map-engine-status');
  status.setAttribute('role','status');root.append(viewport,controls,status);
  let map,lib,tiles,observer,dead=false,initializing=false,currentView=view,fitPending=!view&&!pick,tileLoaded=0,errors=0;
  const pins=new Map(),all=()=>pick?[]:markers.filter(m=>validLocation(m.point));
  function show(message,retry=false){status.textContent=message;status.hidden=!message;status.classList.toggle('can-retry',retry);if(retry){const button=element('button','map-retry');button.type='button';button.textContent='Повторить';button.onclick=()=>map?reloadTiles():void init();status.append(button);}}
  const control=(label,symbol,fn)=>{const b=element('button','map-control');b.type='button';b.title=label;b.setAttribute('aria-label',label);b.textContent=symbol;b.onclick=fn;controls.append(b);return b;};
  const center=()=>map?point(map.getCenter()):null;
  function focus(p,z=15){if(!validLocation(p))return;fitPending=false;currentView={center:p,zoom:z};if(map)map.setView(ll(p),z,{animate:false});}
  function fit(){if(!map){fitPending=true;return;}if(!viewport.clientWidth||!viewport.clientHeight){fitPending=true;return;}fitPending=false;const items=all();if(!items.length){focus(dubai,12);return;}if(items.length===1){focus(items[0].point,15);return;}const h=viewport.clientHeight;map.fitBounds(lib.latLngBounds(items.map(m=>ll(m.point))),{paddingTopLeft:[32,Math.min(150,h*.23)],paddingBottomRight:[52,Math.min(155,h*.23)],maxZoom:15,animate:false});}
  function paint(){if(!map||dead)return;const next=new Map(all().map(m=>[m.key,m]));for(const [key,entry] of pins){if(!next.has(key)){entry.marker.remove();pins.delete(key);}}
    for(const [key,m] of next){let entry=pins.get(key);const icon=()=>lib.divIcon({className:'dt-map-pin leaflet-trip-pin'+(m.categoryIcon?' place-pin place-color-'+m.category:''),html:m.categoryIcon || `<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="${colors[m.type]||colors.wish}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[m.type]||paths.wish}"/></svg>`,iconSize:[38,38],iconAnchor:[19,19]});
      if(!entry){const marker=lib.marker(ll(m.point),{icon:icon(),title:m.title,keyboard:true}).addTo(map);entry={marker,item:m};pins.set(key,entry);marker.on('click',()=>onMarker?.(pins.get(key)?.item));}
      else{if(entry.item.point.lat!==m.point.lat||entry.item.point.lng!==m.point.lng)entry.marker.setLatLng(ll(m.point));if(entry.item.type!==m.type||entry.item.category!==m.category)entry.marker.setIcon(icon());entry.item=m;}
      const el=entry.marker.getElement();if(el){el.title=m.title;el.setAttribute('aria-label',m.title);}
    }
  }

  function reloadTiles(layerIndex = 0) {
    if (!map) return;
    tileLoaded = 0;
    errors = 0;
    show('Загружаем карту…');
    tiles?.remove();
    const source = rasterStyle().sources.osm;
    const providers = [
      ...(tracestrackTileKey ? [[
        'https://tile.tracestrack.com/en/{z}/{x}/{y}@1x.webp?key=' + encodeURIComponent(tracestrackTileKey),
        ' · <a href="https://www.tracestrack.com/">Tracestrack</a>',
      ]] : []),
      ['https://tile.openstreetmap.de/{z}/{x}/{y}.png', ' · <a href="https://www.openstreetmap.de/">OSM DE</a>'],
      [source.tiles[0], ''],
    ];
    const [url, provider] = providers[layerIndex];
    tiles = lib.tileLayer(url, {
      maxNativeZoom: source.maxzoom, maxZoom: 19, keepBuffer: 2, updateWhenIdle: true,
      attribution: source.attribution + provider,
      referrerPolicy: 'strict-origin-when-cross-origin',
    });
    tiles.on('loading', () => { tileLoaded = 0; errors = 0; });
    tiles.on('tileload', () => { tileLoaded++; show(''); });
    tiles.on('tileerror', () => {
      if (++errors >= 3 && !tileLoaded) show('Подложка не загружается. Метки остаются доступными.', true);
    });
    tiles.on('load', () => {
      if (tileLoaded) show('');
      else if (errors && layerIndex+1 < providers.length) {
        queueMicrotask(() => { if (!dead && !tileLoaded) reloadTiles(layerIndex+1); });
      } else if (errors) show('Подложка недоступна.', true);
    });
    tiles.addTo(map);
  }

  control('Приблизить','+',()=>map?.zoomIn());control('Отдалить','−',()=>map?.zoomOut());
  if(!pick){const b=control('Показать все видимые точки','Все',fit);b.classList.add('fit-all');b.innerHTML='<span>⌖</span>Все';}
  control('Перезагрузить подложку','↻',()=>map?reloadTiles():void init());
  if(pick){const marker=element('div','picker-center-marker');marker.setAttribute('aria-hidden','true');marker.innerHTML='<svg viewBox="0 0 40 52" width="40" height="52"><path d="M20 50C13 35 2 28 2 20a18 18 0 1 1 36 0c0 8-11 15-18 30Z" fill="#9273c6" stroke="white" stroke-width="2"/><circle cx="20" cy="20" r="6" fill="white"/></svg>';root.append(marker);}
  function resize(){if(!map||dead)return;map.invalidateSize({pan:false,debounceMoveend:true});if(fitPending)fit();}
  async function init(){if(dead||initializing||map)return;initializing=true;try{show('Загружаем карту…');lib=await loadLibrary();if(dead)return;const v=currentView;map=lib.map(viewport,{zoomControl:false,attributionControl:true,minZoom:3,maxZoom:19,worldCopyJump:true,preferCanvas:false,zoomAnimation:true,fadeAnimation:false,markerZoomAnimation:true,inertia:true,touchZoom:true,scrollWheelZoom:true});map.setView(ll(validLocation(v?.center)?v.center:validLocation(selection)?selection:dubai),v?.zoom??(pick?15:12),{animate:false});
    map.on('moveend',()=>{if(dead)return;currentView={center:center(),zoom:map.getZoom(),bearing:0};onView?.(currentView);});
    if(onPoint&&!pick)map.on('contextmenu',e=>{const p=point(e.latlng);if(validLocation(p))onPoint(p);});
    if(typeof ResizeObserver==='function'){observer=new ResizeObserver(resize);observer.observe(viewport);}window.addEventListener?.('resize',resize);
    reloadTiles();paint();resize();if(fitPending)fit();
  }catch(e){if(!dead){console.warn('Dubai Together map initialization:',e?.name,e?.message);try{map?.remove();}catch{}map=null;tiles=null;observer?.disconnect();window.removeEventListener?.('resize',resize);pins.clear();show('Не удалось открыть карту. Сохранённые места доступны в списке.',true);}}finally{initializing=false;}}
  void init();
  return {destroy(){dead=true;observer?.disconnect();window.removeEventListener?.('resize',resize);for(const e of pins.values())e.marker.remove();pins.clear();map?.remove();map=null;},setPoint(p){if(validLocation(p))focus(p);},focus,getCenter:center,fit,setView(v){if(v&&validLocation(v.center))focus(v.center,v.zoom);},setMarkers(next){const before=JSON.stringify(markerData(all()));markers=next;if(before!==JSON.stringify(markerData(all())))paint();}};
}

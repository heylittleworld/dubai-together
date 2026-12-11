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


export function markerData(markers){return {type:'FeatureCollection',features:markers.filter(m=>validLocation(m.point)).map(m=>({type:'Feature',geometry:{type:'Point',coordinates:[m.point.lng,m.point.lat]},properties:{key:m.key,kind:m.type,title:m.title}}))};}
export function rasterStyle(){return {version:8,sources:{osm:{type:'raster',tiles:['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],tileSize:256,maxzoom:19,attribution:'© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>'}},layers:[{id:'background',type:'background',paint:{'background-color':'#e5e9e9'}},{id:'osm',type:'raster',source:'osm',paint:{'raster-fade-duration':0}}]};}
let loading;
function loadLibrary(){
  if(window.maplibregl)return Promise.resolve(window.maplibregl);
  if(loading)return loading;
  loading=new Promise((resolve,reject)=>{
    const link=element('link','');link.rel='stylesheet';link.href=new URL('./vendor/maplibre-gl.css',import.meta.url).href;document.head.append(link);
    const script=element('script','');script.src=new URL('./vendor/maplibre-gl.js',import.meta.url).href;
    const timer=setTimeout(()=>{script.remove();reject(Error('Библиотека карты не загрузилась'));},15000);
    script.onload=()=>{clearTimeout(timer);window.maplibregl?resolve(window.maplibregl):reject(Error('Библиотека карты недоступна'));};
    script.onerror=()=>{clearTimeout(timer);script.remove();reject(Error('Библиотека карты недоступна'));};document.head.append(script);
  }).catch(e=>{loading=null;throw e;});return loading;
}
const ll=p=>[p.lng,p.lat];
const point=p=>({lat:p.lat,lng:p.lng});
const blank=()=>({version:8,sources:{},layers:[{id:'background',type:'background',paint:{'background-color':'#e5e8eb'}}]});
// A small private trip has few points: native DOM markers avoid dependence on tile/style readiness.
export function mountMap(root,{markers=[],selection,view,pick,onMarker,onView,onPoint}={}){
  const viewport=element('div','maplibre-viewport'), controls=element('div','map-z-controls'), status=element('div','map-engine-status');
  status.setAttribute('role','status');root.append(viewport,controls,status);
  let map,lib,dead=false,currentView=view,styleMode=0,observer,styleTimer,down,timer,ready=false;
  const pins=new Map();const all=()=>pick?[]:markers.filter(m=>validLocation(m.point));
  const show=message=>{status.textContent=message;status.hidden=!message;};
  const control=(label,symbol,fn)=>{const b=element('button','map-control');b.type='button';b.title=label;b.setAttribute('aria-label',label);b.textContent=symbol;b.onclick=fn;controls.append(b);return b;};
  const center=()=>map?point(map.getCenter()):null;
  function focus(p,z=15){if(!validLocation(p))return;currentView={center:p,zoom:z};if(map)map.jumpTo({center:ll(p),zoom:z,bearing:0,pitch:0});}
  function fit(){if(!map)return;const items=all();if(!items.length){focus(dubai,11.5);return;}if(items.length===1){focus(items[0].point,14);return;}const bounds=new lib.LngLatBounds();items.forEach(m=>bounds.extend(ll(m.point)));const height=viewport.clientHeight;const padding=height>420?{top:Math.min(155,height*.25),bottom:Math.min(135,height*.22),left:35,right:48}:25;map.fitBounds(bounds,{padding,maxZoom:14.5,duration:0,bearing:0,pitch:0});}
  function paint(){if(!map||dead)return;const next=new Map(all().map(m=>[m.key,m]));for(const [key,entry] of pins){if(!next.has(key)){entry.marker.remove();pins.delete(key);}}
    for(const [key,m] of next){let entry=pins.get(key);if(!entry){const b=element('button','dt-map-pin');b.type='button';b.onclick=e=>{e.stopPropagation();const item=pins.get(key)?.item;if(item)onMarker?.(item);};entry={button:b,marker:new lib.Marker({element:b,anchor:'center'}).setLngLat(ll(m.point)).addTo(map),item:m};pins.set(key,entry);}else if(entry.item.point.lat!==m.point.lat||entry.item.point.lng!==m.point.lng)entry.marker.setLngLat(ll(m.point));entry.item=m;entry.button.title=m.title;entry.button.setAttribute('aria-label',m.title);entry.button.style.setProperty('--pin',colors[m.type]||colors.wish);entry.button.innerHTML=`<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[m.type]||paths.wish}"/></svg>`;}
  }
  // Raster first: no vector glyph downloads or rotation, predictable on mobile Safari.
  const styles=[rasterStyle(),'https://tiles.openfreemap.org/styles/positron'];
  function style(i){if(!map)return;styleMode=i;ready=false;show('Загружаем подложку…');clearTimeout(styleTimer);map.setStyle(styles[i],{diff:false});styleTimer=setTimeout(()=>{if(!ready)show('Подложка пока недоступна · сохранённые метки остаются видимыми');},12000);}
  control('Приблизить','+',()=>map?.zoomIn());control('Отдалить','−',()=>map?.zoomOut());
  if(!pick){const b=control('Показать все видимые точки','Все',fit);b.classList.add('fit-all');b.innerHTML='<span>⌖</span>Все';}
  control('Сменить подложку','◫',()=>style((styleMode+1)%styles.length));
  if(pick){const marker=element('div','picker-center-marker');marker.setAttribute('aria-hidden','true');marker.innerHTML='<svg viewBox="0 0 40 52" width="40" height="52"><path d="M20 50C13 35 2 28 2 20a18 18 0 1 1 36 0c0 8-11 15-18 30Z" fill="#9273c6" stroke="white" stroke-width="2"/><circle cx="20" cy="20" r="6" fill="white"/></svg>';root.append(marker);}
  async function init(){try{show('Загружаем карту…');lib=await loadLibrary();if(dead)return;const v=currentView;map=new lib.Map({container:viewport,style:blank(),center:ll(validLocation(v?.center)?v.center:validLocation(selection)?selection:dubai),zoom:v?.zoom??(pick?15:11.5),bearing:0,pitch:0,minZoom:3,maxZoom:19,maxPitch:0,renderWorldCopies:false,attributionControl:{compact:true},dragRotate:false,touchPitch:false,fadeDuration:0,maxTileCacheSize:160});
    map.dragRotate?.disable();map.touchZoomRotate?.disableRotation();map.keyboard?.disableRotation?.();
    map.on('style.load',()=>{if(dead)return;ready=true;clearTimeout(styleTimer);show('');if(styleMode===1){for(const l of map.getStyle().layers||[]){if(l.type==='symbol'&&l.layout?.['text-field']&&['place','poi','transportation_name'].includes(l['source-layer'])){try{map.setLayoutProperty(l.id,'text-field',['coalesce',['get','name:en'],['get','name_en'],['get','name'],'']);}catch{}}}}paint();});
    map.on('idle',()=>{if(!dead&&map.areTilesLoaded())show('');});
    map.on('moveend',()=>{if(dead)return;const p=center();currentView={center:p,zoom:map.getZoom(),bearing:0};onView?.(currentView);});
    map.on('error',e=>{if(e.sourceId)show('Часть подложки недоступна · попробуйте другую подложку');});
    map.on('webglcontextlost',()=>show('Графика недоступна · откройте карту повторно'));
    if(onPoint&&!pick){viewport.addEventListener('pointerdown',e=>{clearTimeout(timer);if(!e.isPrimary||e.target.closest('button')){down=null;return;}down={x:e.clientX,y:e.clientY};timer=setTimeout(()=>{if(!down||dead)return;const r=viewport.getBoundingClientRect();const p=map.unproject([down.x-r.left,down.y-r.top]);down=null;onPoint(point(p));},650);});viewport.addEventListener('pointermove',e=>{if(down&&Math.hypot(e.clientX-down.x,e.clientY-down.y)>8){clearTimeout(timer);down=null;}});for(const ev of ['pointerup','pointercancel','pointerleave'])viewport.addEventListener(ev,()=>{clearTimeout(timer);down=null;});}
    observer=new ResizeObserver(()=>map?.resize());observer.observe(viewport);style(0);paint();if(!v&&!pick)fit();
  }catch(e){if(!dead)show('Карта недоступна. Сохранённые места можно открыть из списка.');}}
  void init();
  return {destroy(){dead=true;clearTimeout(timer);clearTimeout(styleTimer);observer?.disconnect();for(const e of pins.values())e.marker.remove();pins.clear();map?.remove();},setPoint(p){if(validLocation(p))focus(p);},focus,getCenter:center,fit,setView(v){if(v&&validLocation(v.center))focus(v.center,v.zoom);},setMarkers(next){const before=JSON.stringify(markerData(all()));markers=next;if(before!==JSON.stringify(markerData(all())))paint();}};
}

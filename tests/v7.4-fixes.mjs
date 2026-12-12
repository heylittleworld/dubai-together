import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import {initialTrip, finances, validTrip, validPlacePhoto, toFils} from '../model.js';
import {mountMap, validLocation, locationFromLink} from '../map.js';
const src=readFileSync(new URL('../app.js',import.meta.url),'utf8');
const extract=(a,b)=>{const start=src.indexOf(a),end=src.indexOf(b,start);assert(start>=0&&end>start);return src.slice(start,end);};
const locationOf=item=>validLocation(item.location)?item.location:locationFromLink(item.mapUrl||item.link);
const mapHelpers=new Function('locationOf','foodItem','markerCategory',extract('function allMapMarkers(t)','function mapMarkers()')+'return {allMapMarkers,countMapCollection};')(locationOf,item=>!!item.food,item=>({category:item.category||'favorite'}));
const trip=structuredClone(initialTrip);const point={lat:25.198,lng:55.271};
const base=title=>({id:randomUUID(),title,date:'',note:'',files:[],address:'',link:''});
trip.wish=[{...base('Museum'),location:point,price:null},{...base('Museum'),location:point,price:null},{...base('Cafe'),price:null}];
trip.bookings=[{...base('Hotel'),location:{lat:25.12,lng:55.2},kind:'Отель'},{...base('Flight'),location:point,kind:'Авиабилет'}];
trip.route=[{...base('Abu Dhabi'),location:{lat:24.45,lng:54.38}}];
trip.expenses=[{...base('Coffee'),location:point}];
assert.equal(mapHelpers.allMapMarkers(trip).length,2);assert.equal(mapHelpers.countMapCollection(trip),3);assert.equal(mapHelpers.allMapMarkers(trip)[1].refs.length,2);assert(mapHelpers.allMapMarkers(trip).every(m=>['wish','bookings'].includes(m.section)));
// Countdown boundaries in the trip's local calendar, including December 18 and 22.
const dayCount=n=>String(n),daysBetween=(a,b)=>(Date.parse(b)-Date.parse(a))/86400000;
const widget=new Function('daysBetween','dayCount','iconBadge','icon','weatherHTML','escape',extract('function tripWidgets(','function home(')+'return tripWidgets;')(daysBetween,dayCount,()=>'',()=>'',()=>'',String);
const settings={start:'2026-12-18',end:'2026-12-21'};
for(const [date,status] of [['2026-12-11','7'],['2026-12-18','День 1 из 4'],['2026-12-21','День 4 из 4'],['2026-12-22','Завершена']])assert(widget(settings,daysBetween(date,settings.start),'4 дня',date).includes(status));
assert(src.includes("timeZone: 'Asia/Dubai'"));
// Correct AED conversion, original transaction rates and USD settlement remain unchanged on changing display rates.
const parseRates=new Function(extract('function ratePayload(','const converterCacheKey =')+'return ratePayload;')();
const fx=parseRates({result:'success',base_code:'USD',rates:{AED:3.6725,RUB:90},time_last_update_unix:1760000000});
assert.equal(fx.rates.USD,3.6725);assert.equal(fx.rates.RUB,3.6725/90);assert.equal(fx.ratesMode,'auto');
assert.throws(()=>parseRates({result:'success',base_code:'EUR',rates:{AED:3.6,RUB:90},time_last_update_unix:1760000000}));assert.throws(()=>parseRates({result:'success',base_code:'USD',rates:{AED:3.6,RUB:0},time_last_update_unix:1760000000}));
const ledger=structuredClone(initialTrip);ledger.settings.rates={AED:1,RUB:.04,USD:3.6725};
const expense={id:randomUUID(),title:'Dinner',date:'2026-12-18',note:'',files:[],currency:'AED',amount:734.5,rate:1,payer:0,share:50,category:'Еда'};ledger.expenses=[expense];
ledger.transfers=[{id:randomUUID(),title:'Settlement',date:'2026-12-18',note:'',files:[],amount:100,currency:'USD',rate:3.6725,payer:1}];
assert(validTrip(ledger));assert.equal(finances(ledger).debts.AED,36725);assert.equal(finances(ledger).legacyUnapplied[ledger.transfers[0].id],10000);assert.equal(toFils(100,3.6725),36725);assert.equal(finances(ledger).total,73450);const old=finances(ledger);Object.assign(ledger.settings,fx);assert(validTrip(ledger));assert.deepEqual(finances(ledger),old);assert.equal(ledger.transfers[0].rate,3.6725);
const currencyHelpers=new Function('appRoot','currencies','localStorage','trip','money',extract('const displayCurrencyKey','function currencySwitch()')+'return {displayCurrency,fils};')({pathname:'/'},['AED','RUB','USD'],{getItem:()=> 'USD'},()=>ledger,(v,c)=>({v,c}));assert.equal(currencyHelpers.fils(36725).c,'USD');assert.equal(currencyHelpers.fils(36725).v,100);
// Actual photo markup uses an image placeholder and authenticated blob fetch, not the filename.
const photoMarkup=new Function('validPlacePhoto','escape','external',extract('const placePhoto =','let photoUrls =')+'return recordPhoto;')(validPlacePhoto, value=>String(value).replaceAll('"','&quot;'),()=> '');
const thumbnail=photoMarkup({title:'Hotel',files:[{id:'image-id',name:'hotel.jpg'}]});
assert(thumbnail.includes('data-photo-ids="[&quot;image-id&quot;]"'));
assert(!thumbnail.includes('hotel.jpg'));
assert(src.includes("apiFetch('attachments/' + id)"));
assert(src.includes('await photoUrl(id)'));
assert(src.includes('picker-confirm'));assert(src.includes('pointPicker?.getCenter?.()'));assert(!src.includes('mapView.setView(mapCamera)'));
// Leaflet contract with simulated DOM: markers, camera, filter, error and cleanup. No real network/tiles.
class Node {constructor(){this.children=[];this.style={setProperty(){}};this.classList={add(){},toggle(){}};this.clientWidth=390;this.clientHeight=700;}append(...nodes){this.children.push(...nodes);}setAttribute(){}addEventListener(){} }
const instances=[],livePins=[],tileLayers=[];
class MapMock {constructor(options){this.options=options;this.events={};instances.push(this);}on(k,fn){this.events[k]=fn;return this;}getCenter(){return this.c;}getZoom(){return this.z;}setView(coords,z){this.c={lat:coords[0],lng:coords[1]};this.z=z;this.events.moveend?.();return this;}fitBounds(b){this.fit=b;this.c={lat:b[0][0],lng:b[0][1]};return this;}invalidateSize(){return this;}remove(){this.removed=true;} }
class Marker {constructor(coords,opts){this.element=new Node();this.coords=coords;this.options=opts;this.events={};livePins.push(this);}setLatLng(x){this.coords=x;return this;}setIcon(x){this.icon=x;return this;}getElement(){return this.element;}addTo(m){this.map=m;return this;}on(k,fn){this.events[k]=fn;return this;}remove(){this.removed=true;}}
class Tiles {constructor(){this.events={};tileLayers.push(this);}on(k,fn){this.events[k]=fn;return this;}addTo(m){this.map=m;return this;}remove(){this.removed=true;}}
globalThis.window={L:{map:(_,o)=>new MapMock(o),marker:(coords,o)=>new Marker(coords,o),divIcon:o=>o,latLngBounds:x=>x,tileLayer:()=>new Tiles()}};globalThis.document={createElement:()=>new Node()};globalThis.ResizeObserver=class{observe(){}disconnect(){}};
const root=new Node(),a={key:'a',point:{lat:25,lng:55},type:'wish',title:'A'},b={key:'b',point:{lat:24,lng:54},type:'bookings',title:'B'};
let selected;const map=mountMap(root,{markers:[a,b],onMarker:m=>selected=m});await new Promise(r=>setTimeout(r,0));assert.equal(instances.length,1);assert.equal(livePins.length,2);assert(instances[0].options.touchZoom);assert.deepEqual(livePins[0].coords,[25,55]);livePins[0].events.click();assert.equal(selected.key,'a');
// Tiles failing must not delete existing markers.
for(let i=0;i<3;i++)tileLayers[0].events.tileerror();assert(root.children[2].textContent.includes('Подложка не загружается'));assert.equal(livePins.filter(x=>!x.removed).length,2);tileLayers[0].events.tileload();assert(root.children[2].hidden);
map.focus(a.point,15);const position=map.getCenter();map.setMarkers([b]);assert.equal(instances.length,1);assert.deepEqual(map.getCenter(),position);assert.equal(livePins.filter(x=>!x.removed).length,1);map.setMarkers([a,b]);assert.equal(livePins.filter(x=>!x.removed).length,2);map.destroy();assert(livePins.every(x=>x.removed));assert(instances[0].removed);
const picker=mountMap(new Node(),{selection:a.point,pick:()=>{}});await new Promise(r=>setTimeout(r,0));assert.deepEqual(picker.getCenter(),a.point);picker.focus(b.point);assert.deepEqual(picker.getCenter(),b.point);picker.destroy();
console.log('PASS v7.4 collection count, map scope, trip dates, currency conversion and historical rates, photo markup, picker center and persistent marker lifecycle (mock Leaflet)');

import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {initialTrip, validTrip} from '../model.js';
const src=readFileSync(new URL('../app.js',import.meta.url),'utf8');
const part=src.slice(src.indexOf('// Offline First:'),src.indexOf('function notify(text)'));
const tests=`
const base=structuredClone(initialTrip);
const row=(id,title,amount=10)=>({id,title,date:'2026-12-18',note:'',files:[],amount,currency:'AED',rate:1,payer:0,share:50,category:'Еда'});
const a=row('00000000-0000-4000-8000-000000000001','A'), b=row('00000000-0000-4000-8000-000000000002','B');
const mine=structuredClone(base), theirs=structuredClone(base);mine.expenses.push(a);theirs.expenses.push(b);
let m=mergeTrips(base,mine,theirs);assert.equal(m.conflicts.length,0);assert.equal(m.trip.expenses.length,2);assert(validTrip(m.trip));
const edited=structuredClone(mine), edited2=structuredClone(mine);edited.expenses[0].amount=20;edited2.expenses[0].amount=30;assert(mergeTrips(mine,edited,edited2).conflicts.length);
const removed=structuredClone(mine);removed.expenses=[];assert(mergeTrips(mine,removed,edited).conflicts.length);assert.equal(mergeTrips(mine,removed,mine).trip.expenses.length,0);
const p=structuredClone(base);p.wish.push({id:'00000000-0000-4000-8000-000000000003',title:'Cafe',date:'',note:'',files:[],address:'',link:'',price:null,reviews:[null,null]});
const p1=structuredClone(p),p2=structuredClone(p);p1.wish[0].reviews[0]={verdict:'Стоит того',rating:5,comment:''};p2.wish[0].reviews[1]={verdict:'Стоит того',rating:4,comment:''};m=mergeTrips(p,p1,p2);assert.equal(m.conflicts.length,0);assert.equal(m.trip.wish[0].reviews[1].rating,4);
const preferServer=mergeTrips(mine,edited,{...edited2,expenses:[...edited2.expenses,b]},'server');
assert.equal(preferServer.conflicts.length,1);
assert.deepEqual(preferServer.trip.expenses.map(x=>x.amount),[30,10]);
const keepLocalAddition=mergeTrips(mine,{...edited,expenses:[...edited.expenses,b]},edited2,'server');
assert.deepEqual(keepLocalAddition.trip.expenses.map(x=>x.amount),[30,10]);
const visit=(id,date)=>({id,date,title:'Visit',note:'',files:[],time:'12:00',address:'',link:'',price:null,travel:'',done:false,wishId:p.wish[0].id});
const routeOne={...p,route:[visit('00000000-0000-4000-8000-000000000004','2026-12-18')]};
const routeTwo={...p,route:[visit('00000000-0000-4000-8000-000000000005','2026-12-19')]};
assert.equal(mergeTrips(p,routeOne,routeTwo).conflicts.length,0);
routeTwo.route[0].date='2026-12-18';
assert(mergeTrips(p,routeOne,routeTwo).conflicts.length);
// Mock network/storage, exercise actual sync routine and persistence across failed requests.
let remote={slot:0,rev:2,trip:theirs,joined:true};let fail=true;let writesCount=0;
api=async(path,method,payload)=>{if(fail)throw new TypeError('network');if(method==='PUT'){assert.equal(payload.rev,remote.rev);remote={...remote,rev:remote.rev+1,trip:structuredClone(payload.trip)};writesCount++;}return structuredClone(remote);};
offlineStorage=async(mode,value)=>{if(mode==='put')stored=structuredClone(value);return stored;};paintSync=()=>{};offlineKey='test';offlineDoc={base:{slot:0,rev:1,trip:base},local:mine};showLocal();
await syncOffline();assert(pendingOffline());assert.equal(state.trip.expenses.length,1);fail=false;await syncOffline();assert(!pendingOffline());assert.equal(state.trip.expenses.length,2);assert.equal(writesCount,1);assert.equal(stored.base.rev,3);
await syncOffline();assert.equal(writesCount,1);
// A second local edit while a PUT is in flight must survive its response.
const earlier=structuredClone(remote.trip);let next=structuredClone(earlier);next.expenses[0].amount=25;offlineDoc={base:structuredClone(remote),local:next};showLocal();let once=true;
api=async(path,method,payload)=>{if(method==='PUT'){if(once){once=false;let changed=structuredClone(offlineDoc.local);changed.expenses[1].amount=55;await persistOffline({base:offlineDoc.base,local:changed});showLocal();}remote={...remote,rev:remote.rev+1,trip:structuredClone(payload.trip)};}return structuredClone(remote);};await syncOffline();assert(!pendingOffline());assert.equal(remote.trip.expenses[1].amount,55);
// A queued attachment is persisted before going online, uploaded once and its id replaced before PUT.
const local=structuredClone(remote.trip);const tmp='00000000-0000-4000-8000-000000000033',actual='00000000-0000-4000-8000-000000000034';local.expenses[0].files.push({id:tmp,name:'receipt.pdf'});
offlineDoc={base:structuredClone(remote),local,uploads:[{id:tmp,name:'receipt.pdf',mime:'application/pdf',blob:new Blob(['receipt'],{type:'application/pdf'})}]};showLocal();let uploaded=0;
api=async(path,method,payload)=>{if(path==='attachments'){assert(payload instanceof File);assert.equal(payload.name,'receipt.pdf');uploaded++;return {id:actual,name:payload.name};}if(method==='PUT'){assert(payload.trip.expenses[0].files.some(f=>f.id===actual));assert(!payload.trip.expenses[0].files.some(f=>f.id===tmp));remote={...remote,rev:remote.rev+1,trip:structuredClone(payload.trip)};}return structuredClone(remote);};await syncOffline();assert.equal(uploaded,1);assert(!pendingOffline());assert.equal(offlineDoc.uploads.length,0);assert.equal(offlineDoc.fileCache[0].id,actual);await syncOffline();assert.equal(uploaded,1);
console.log('PASS offline attachment queue, upload before PUT, local file retained after upload, no repeat upload');
console.log('PASS independent additions, edit/edit and delete/edit conflicts, separate reviews, network retry, no duplicate PUT, in-flight edit');
`;
const fn=new Function('assert','initialTrip','validTrip',`return (async()=>{let state,stored,api;const navigator={onLine:true},document={hidden:true},dialog={open:false};const render=()=>{};${part}\n${tests}})()`);await fn(assert,initialTrip,validTrip);

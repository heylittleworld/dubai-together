import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
const dir=await mkdtemp(join(tmpdir(),'dubai-v7-test-'));
const child=spawn(process.execPath,['server.mjs'],{cwd:new URL('../',import.meta.url),env:{...process.env,DUBAI_DATA_DIR:dir,DUBAI_HOST:'127.0.0.1',DUBAI_PORT:'0',DUBAI_TLS_CERT:'',DUBAI_TLS_KEY:'',YANDEX_ASSISTANT_API_KEY:'',GEOAPIFY_API_KEY:'',BRAVE_SEARCH_API_KEY:''},stdio:['ignore','pipe','pipe']});
let origin;
try {
 origin=await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(new Error('Server did not start')),8000);child.once('error',e=>{clearTimeout(timer);reject(e)});child.once('exit',code=>{clearTimeout(timer);reject(new Error('Server exit '+code))});child.stdout.on('data',d=>{const m=String(d).match(/http:\/\/127\.0\.0\.1:\d+/);if(m){clearTimeout(timer);resolve(m[0]);}});});
 const request=async(path,method='GET',body,cookie)=>{const r=await fetch(origin+path,{method,headers:{...(cookie?{Cookie:cookie}:{}),...(method==='GET'?{}:{'X-Dubai-Request':'1','Content-Type':'application/json'})},...(body!==undefined?{body:JSON.stringify(body)}:{})});return {status:r.status,data:await r.json(),cookie:r.headers.get('set-cookie')?.split(';')[0]};};
 assert.equal((await request('/api/session')).data.setup,true);
 const owner=await request('/api/setup','POST',{login:'test-owner',password:'only-test-password-2026'});assert.equal(owner.status,200);assert(owner.cookie);
 const invitation=await request('/api/invite','POST',{},owner.cookie);assert.equal(invitation.status,200);
 const guest=await request('/api/join','POST',{login:'test-guest',password:'only-test-password-2026',invite:invitation.data.invite});assert.equal(guest.status,200);
 const trip=structuredClone(owner.data.trip),id=randomUUID();trip.settings.avatars={0:'data:image/jpeg;base64,AAAA'};trip.settings.checklist={[id]:{title:'Паспорт',done:false}};
 const saved=await request('/api/trip','PUT',{rev:owner.data.rev,trip},owner.cookie);assert.equal(saved.status,200);
 const received=await request('/api/trip','GET',undefined,guest.cookie);assert.equal(received.data.trip.settings.avatars[0],trip.settings.avatars[0]);assert.equal(received.data.trip.settings.checklist[id].title,'Паспорт');
 const update=structuredClone(received.data.trip);update.settings.checklist[id].done=true;update.settings.avatars[1]='data:image/jpeg;base64,BBBB';
 const saved2=await request('/api/trip','PUT',{rev:received.data.rev,trip:update},guest.cookie);assert.equal(saved2.status,200);
 assert.equal((await request('/api/trip','GET',undefined,owner.cookie)).data.trip.settings.checklist[id].done,true);
 assert.equal((await request('/api/trip','PUT',{rev:owner.data.rev,trip},owner.cookie)).status,409);
 const invalid=structuredClone(saved2.data.trip);invalid.settings.avatars[0]='javascript:alert(1)';assert.equal((await request('/api/trip','PUT',{rev:saved2.data.rev,trip:invalid},owner.cookie)).status,400);
 const html=await (await fetch(origin+'/')).text();assert(html.includes('global-search-button'));
 const script=await (await fetch(origin+'/app.mjs')).text();assert(script.includes('function openGlobalSearch'));assert(script.includes('map-world'));
 console.log('PASS local HTTP: two authenticated accounts, shared avatar/checklist persistence, stale update rejection, invalid avatar rejection, new static assets');
} finally {child.kill();await new Promise(resolve=>{if(child.exitCode!==null)resolve();else child.once('exit',resolve);});await rm(dir,{recursive:true,force:true});}

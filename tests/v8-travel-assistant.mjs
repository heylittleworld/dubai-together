import assert from 'node:assert/strict';
import {makeDraft} from '../assistant-ai.mjs';
import {initialTrip} from '../public/model.mjs';
const trip=structuredClone(initialTrip);
trip.settings.names=['Даша','Маша'];
process.env.YANDEX_ASSISTANT_API_KEY='mock';
process.env.YANDEX_VISION_FOLDER_ID='mock';
process.env.BRAVE_SEARCH_API_KEY='mock';
const original=globalThis.fetch;
let requests=[], phase='general';
const completion=content=>Response.json({choices:[{message:{content}}]});
const ask=(prompt,history=[])=>makeDraft(prompt,'2026-12-18',trip,0,{mode:'auto',history});
try {
 globalThis.fetch=async (url,opts)=>{
  const u=new URL(url);requests.push({u,body:opts.body&&JSON.parse(opts.body)});
  if(u.hostname==='api.search.brave.com'){
   if(phase==='failure')return Response.json({error:{code:'RATE_LIMITED'}},{status:429});
   return Response.json({web:{results:[{title:'Fixture',url:'https://example.com',description:'Fixture only'}]}});
  }
  assert.equal(u.hostname,'ai.api.cloud.yandex.net');
  const b=JSON.parse(opts.body);
  if(b.response_format){
   if(phase==='malformed')return completion('invalid JSON');
   if(phase==='followup')return completion(JSON.stringify({reply:'',searchTool:'web',searchQuery:'Dubai metro tickets official prices',drafts:[]}));
   return completion(JSON.stringify({reply:'Тестовый ответ с практическими шагами.',searchTool:'none',searchQuery:'',drafts:[]}));
  }
  return completion('Тестовый содержательный ответ без неподтверждённой цены.');
 };
 let r=await ask('Как пользоваться метро в Дубае?');assert.match(r.reply,/практическими/);assert.equal(requests.length,1);
 phase='failure';r=await ask('Сколько стоит Ferrari World?');assert.match(r.reply,/содержательный/);assert.match(r.reply,/Актуальные сведения не подтверждены/);assert(!r.searchUrl);
 phase='followup';requests=[];const history=Array.from({length:12},(_,i)=>({role:i%2?'assistant':'user',content:'Метро '+i}));r=await ask('А сколько это стоит?',history);assert.equal(r.sources.length,1);assert.match(r.reply,/содержательный/);assert.equal(requests[0].body.messages.length,14);assert.equal(requests[2].body.messages.length,14);assert.match(requests[2].body.messages.at(-1).content,/А сколько это стоит/);
 phase='malformed';r=await ask('Как попросить позднее выселение?');assert.match(r.reply,/содержательный/);assert(!r.drafts);
 console.log('PASS general conversation, failed web search fallback, contextual follow-up, source synthesis, malformed JSON fallback');
}finally{globalThis.fetch=original;}

import assert from 'node:assert/strict';
import {makeDraft,explicitRecordRequest} from '../assistant-ai.mjs';
import {initialTrip} from '../public/model.mjs';
const trip=structuredClone(initialTrip);
trip.settings.names=['Даша','Маша'];
trip.bookings.push({id:'h',kind:'Отель',title:'Fixture Hotel',address:'Al Barsha',location:{lat:25.1,lng:55.2}});
process.env.YANDEX_ASSISTANT_API_KEY='mock';
process.env.YANDEX_VISION_FOLDER_ID='mock';
process.env.BRAVE_SEARCH_API_KEY='mock';
const original=globalThis.fetch;
const requests=[];let phase='translation';
const completion=x=>Response.json({choices:[{message:{content:typeof x==='string'?x:JSON.stringify(x)}}]});
const ask=(prompt,history=[])=>makeDraft(prompt,'2026-12-18',trip,0,{mode:'auto',history});
try{
 for(const q of ['Как попросить на Английском номер с красивым видом?','Где недорого поесть рядом с нашим отелем?','А сколько она стоит?','Как добавить расход?','Можно ли сохранить место?'])assert.equal(explicitRecordRequest(q),false,q);
 for(const q of ['Добавь этот ресторан на карту','Можешь добавить в вишлист Феррари парк?','Запиши расход 150 AED','Мы поели на 150 AED, платила я'])assert.equal(explicitRecordRequest(q),true,q);
 globalThis.fetch=async (url,opts)=>{
  const u=new URL(url);const b=opts.body?JSON.parse(opts.body):null;requests.push({u,b});
  if(u.hostname==='api.search.brave.com'){
   if(phase==='price')return Response.json({error:{code:'RATE_LIMITED'}},{status:429});
   assert.match(u.searchParams.get('q'),/Al Barsha/);
   return Response.json({web:{results:[{title:'Fixture restaurants',url:'https://example.com/food',description:'Fixture only'}]}});
  }
  assert.equal(u.hostname,'ai.api.cloud.yandex.net');
  if(b.response_format){
   assert.equal(b.response_format.json_schema.name,'travel_chat');
   assert(!('drafts' in b.response_format.json_schema.schema.properties));
   if(phase==='translation')return completion({reply:'Could we have a room with a nice view, please?',searchTool:'none',searchQuery:''});
   if(phase==='bad-model')return completion({reply:'Координаты подтвердить не удалось.',searchTool:'none',searchQuery:'',drafts:[{type:'wish',title:'Фраза'}]});
   if(phase==='price'){assert.match(JSON.stringify(b.messages),/NOL/);return completion({reply:'Ориентировочная цена карты требует проверки.',searchTool:'web',searchQuery:'Dubai NOL Silver card RTA price'});}
   assert.match(b.messages[0].content,/Al Barsha/);
   return completion({reply:'',searchTool:'places',searchQuery:'Dubai Al Barsha inexpensive restaurants',drafts:[{type:'wish',title:'Fixture'}]});
  }
  if(phase==='price')return completion('Ориентировочно 25 AED, не проверено сегодня.');
  if(phase==='bad-model')return completion('Could we have a room with a nice view, please?');
  assert.match(JSON.stringify(b.messages),/Fixture Hotel/);
  return completion('Рассмотрите недорогие кафе в Al Barsha [1].');
 };
 let r=await ask('Как попросить на Английском номер с красивым видом?');assert.match(r.reply,/Could we/);assert.equal(requests.length,1);assert(!r.drafts&&!r.places);
 phase='bad-model';r=await ask('Как попросить номер с красивым видом?');assert.match(r.reply,/Could we/);assert(!r.drafts&&!r.places);
 phase='food';r=await ask('Где недорого поесть рядом с нашим отелем?');assert.match(r.reply,/Al Barsha/);assert(r.sources.length);assert(!r.drafts&&!r.places);
 phase='price';r=await ask('А сколько она стоит?',[{role:'assistant',content:'Карта NOL Silver'}]);assert.match(r.reply,/25 AED/);assert.match(r.reply,/Актуальные сведения не подтверждены/);assert(!r.drafts);
 assert(requests.every(x=>['api.search.brave.com','ai.api.cloud.yandex.net'].includes(x.u.hostname)));
 console.log('PASS translation, malicious/misclassified draft ignored, restaurant recommendations with hotel context, NOL follow-up and unverified price fallback, explicit actions');
}finally{globalThis.fetch=original;}

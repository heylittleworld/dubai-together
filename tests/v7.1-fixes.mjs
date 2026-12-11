import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {searchPlaces} from '../smart-search.mjs';
const src=readFileSync(new URL('../app.js',import.meta.url),'utf8');
const extract=(a,b)=>{const x=src.indexOf(a),y=src.indexOf(b,x);assert(x>=0&&y>x);return src.slice(x,y);};
const escapePart=extract('const escape =','const button =');
const safePart=extract('const safeHttp =','const locationOf =').split('\n').slice(0,2).join('\n');
// Only evaluate the actual pure helper implementations; no browser/storage or real API credentials.
const escapeLine=escapePart.split('\n')[0];
const helpers=new Function(escapeLine+'\n'+safePart+'\n'+extract('function readableError(value)','async function apiFetch(')+extract('function chatMarkup(value)','function chatRows(rows)')+'\nreturn {readableError,chatMarkup,assistantPayload};')();
const text='Общая база недоступна.';
const corrupted=new TextDecoder('windows-1251').decode(new TextEncoder().encode(text));
assert.equal(helpers.readableError(corrupted),text);
assert.equal(helpers.readableError(text),text);
assert.equal(helpers.readableError('HTTP 429'),'HTTP 429');
const html=helpers.chatMarkup('### Заголовок\n1. **Такси**\n\n2. *Метро*\n\n[Сайт](https://example.com/)\nhttps://example.org/\n<img src=x onerror=alert(1)>\n[опасная](javascript:alert(1))');
assert(html.includes('<h4>Заголовок</h4>'));assert(html.includes('<ol><li><strong>Такси</strong></li><li><em>Метро</em></li></ol>'));assert(html.includes('href="https://example.com/"'));assert(html.includes('href="https://example.org/"'));assert(!html.includes('<img'));assert(!html.includes('href="javascript:'));
const request=helpers.assistantPayload('Я'.repeat(1000),{page:'home'},Array.from({length:6},()=>({title:'Я'.repeat(250),address:'Я'.repeat(250)})),Array.from({length:4},()=>({role:'assistant',content:'Я'.repeat(20000)})));
assert(new TextEncoder().encode(JSON.stringify(request)).length<=11000);assert.equal(request.mode,'auto');
const old=globalThis.fetch,key=process.env.GEOAPIFY_API_KEY;let seen='';
try{process.env.GEOAPIFY_API_KEY='test';globalThis.fetch=async url=>{const u=new URL(url);if(u.hostname==='api.geoapify.com'){seen=u.searchParams.get('text');return new Response(JSON.stringify({features:[{properties:{name:'Dubai Mall',formatted:'Dubai, UAE',lat:25.198,lon:55.279}}]}),{status:200});}throw Error('unexpected');};
const result=await searchPlaces('Дубай молл');assert.equal(seen,'Dubai Mall');assert.equal(result.results[0].title,'Dubai Mall');
}finally{globalThis.fetch=old;if(key===undefined)delete process.env.GEOAPIFY_API_KEY;else process.env.GEOAPIFY_API_KEY=key;}
const sql=readFileSync(new URL('../fix-v7.1-supabase.sql',import.meta.url),'utf8');assert(sql.includes('(ocr|assistant|files|places):'));assert(!/DROP TABLE|TRUNCATE|DELETE FROM/i.test(sql));
const expenses=extract('function expenses(finance)','function dateList()');assert(!expenses.includes('aria-label="Виды расходов"'));assert(expenses.includes('${fullHistory}'));
console.log('PASS v7.1 safe formatted chat, Windows-1251 error recovery, request size, Russian place alias, migration scope, unified expense view');

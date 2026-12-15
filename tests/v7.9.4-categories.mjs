import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {initialTrip,categories,currencies,categorySpending,finances} from '../public/model.mjs';
const read=f=>readFileSync(new URL('../'+f,import.meta.url),'utf8');
const trip=structuredClone(initialTrip);
trip.settings.rates={AED:1,RUB:.0444731,USD:3.6725};
trip.settings.names=['Даша','Маша'];
let id=0;
const expense=(category,amount,payer,share,currency='AED',rate=trip.settings.rates[currency])=>({id:String(++id),title:category,date:'2026-12-18',category,amount,payer,share,currency,rate,note:'',files:[]});
const get=(rows,cat)=>rows.find(row=>row.category===cat);
const verify=(t,currency)=>{
  const before=structuredClone(t), f=finances(t,currency), rows=categorySpending(t,currency);
  assert.equal(rows.reduce((sum,row)=>sum+row.total,0),f.total,'combined chart equals finances');
  for(const i of [0,1]) assert.equal(rows.reduce((sum,row)=>sum+row.persons[i],0),f.shares[i],'individual chart equals financial burden');
  for(const row of rows){
    assert.equal(row.total,row.persons[0]+row.persons[1]);
    for(const i of [0,1]){assert(Number.isSafeInteger(row.persons[i])&&row.persons[i]>=0);if(!row.items.some(e=>e.original[i]>0))assert.equal(row.persons[i],0);}
  }
  const missing={};for(const row of rows)for(const m of row.unconverted)for(const [c,a] of Object.entries(m))missing[c]=(missing[c]||0)+a;
  assert.deepEqual(missing,f.unconverted,'original currencies with missing FX retained exactly');
  assert.deepEqual(t,before,'read-only');return rows;
};
assert.deepEqual(verify(trip,'AED'),[]);
trip.expenses=[expense('Еда',200,0,50),expense('Покупки',30,1,100),expense('Транспорт',40,0,0),expense('Еда',1.01,1,50),expense('Развлечения',100,1,63.25)];
trip.bookings=[{...expense('Проживание',50,1,undefined),paid:true},{...expense('Перелёт',800,0,50),paid:false}];
trip.route=[{id:'planned',title:'План',price:1000,share:50,date:'2026-12-18'}];
let rows=verify(trip,'AED');
assert.deepEqual(get(rows,'Еда').persons,[10051,10050]);
assert.deepEqual(get(rows,'Покупки').persons,[3000,0]);
assert.deepEqual(get(rows,'Транспорт').persons,[0,4000]);
assert.deepEqual(get(rows,'Развлечения').persons,[6325,3675]);
assert.deepEqual(get(rows,'Проживание').persons,[2500,2500]);
assert(!get(rows,'Перелёт'));assert.equal(get(rows,'Проживание').items[0].type,'bookings');
trip.transfers=[{...expense('Другое',30,1,50),allocations:[{currency:'AED',debtMinor:3000,paidMinor:3000}]}];
assert.deepEqual(verify(trip,'AED'),rows,'transfers cannot change categories');
trip.expenses.push(expense('Перелёт',21000,0,50,'RUB',.042));
assert.deepEqual(get(verify(trip,'RUB'),'Перелёт').persons,[1050000,1050000]);
assert.deepEqual(get(verify(trip,'AED'),'Перелёт').persons,[44100,44100]);
trip.settings.rates.RUB=.031;
assert.deepEqual(get(verify(trip,'AED'),'Перелёт').persons,[44100,44100],'historical rate preserved');
trip.expenses.push(expense('Другое',123.45,0,0,'USD',0));
rows=verify(trip,'AED');assert.deepEqual(get(rows,'Другое').unconverted,[{},{USD:12345}]);
assert.deepEqual(get(rows,'Другое').persons,[0,0]);
trip.settings.rates.USD=0;verify(trip,'USD');
// Deterministic stress cases with fractional conversion and fractional splits.
let seed=29;const random=n=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed%n;};
for(let run=0;run<180;run++){
  const t=structuredClone(initialTrip);t.settings.rates={AED:1,RUB:.0444731,USD:3.6725};
  t.expenses=Array.from({length:1+random(75)},()=>{
    const currency=currencies[random(3)];return expense(categories[random(categories.length)],(1+random(100000))/100,random(2),[0,50,100,63.25,12.37][random(5)],currency,currency==='AED'?1:random(17)===0?0:currency==='RUB'?.04391:3.6725);
  });
  for(const currency of currencies)verify(t,currency);
}
const app=read('public/app.mjs');assert.equal(app.replace(/\.mjs(['"])/g,'.js$1'),read('app.js'));
assert.equal(read('public/model.mjs'),read('model.js'));assert.equal(read('public/styles.css'),read('styles.css'));
for(const prefix of ['', 'public/'])assert(Number(/const CACHE = prefix \+ 'v(\d+)'/.exec(read(prefix+'sw.js'))?.[1])>=30);
assert.match(app,/Версия приложения · v7\.9\.\d+ · сборка (?:3[0-9]|[4-9]\d)/);
console.log('PASS categories: actual shares, legacy split, exact totals in all currencies, historical FX, missing FX by owner, paid bookings only, no transfers/plans, 540 deterministic rounding scenarios, mirrored frontend and current cache');

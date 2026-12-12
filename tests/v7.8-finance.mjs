import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {initialTrip, finances, forecast, settlementMinor, validTrip} from '../public/model.mjs';

const trip=structuredClone(initialTrip);
trip.settings.rates={AED:1,RUB:.0444731,USD:3.6725};
const base=()=>({id:randomUUID(),title:'Fixture',date:'2026-12-18',note:'',files:[]});
const expense=(currency,amount,payer=0,share=50)=>({...base(),currency,amount,payer,share,rate:trip.settings.rates[currency],category:'Проживание'});
const transfer=(currency,payer,allocations)=>({...base(),currency,payer,allocations,
  amount:allocations.reduce((sum,row)=>sum+row.paidMinor,0)/100,rate:trip.settings.rates[currency]});
const debt=(rub,aed=0,usd=0)=>assert.deepEqual(finances(trip).debts,{RUB:rub,AED:aed,USD:usd});
const part=(currency,debtMinor,paidMinor=debtMinor,rate=1,full=true)=>({currency,debtMinor,paidMinor,rate,full});

trip.expenses=[expense('RUB',21000)];
assert.equal(finances(trip,'RUB').total,2100000);
assert.deepEqual(finances(trip,'RUB').shares,[1050000,1050000]);
debt(1050000);
const first=trip.expenses[0];
trip.expenses.push(expense('RUB',1000,1),expense('AED',150,1,25),expense('USD',.03,0),
  expense('AED',10,1,0),expense('USD',7,0,100));
debt(1000000,-3750,1);
assert.deepEqual(finances(trip,'USD').paid.map(Math.round),[26133,5568]);
assert.equal(finances(trip,'USD').shares.reduce((a,b)=>a+b,0).toFixed(4),finances(trip,'USD').total.toFixed(4));

trip.transfers=[transfer('RUB',1,[part('RUB',250000,250000,1,false)])];
debt(750000,-3750,1);
const savedTotal=finances(trip).total;
const both=transfer('AED',1,[part('RUB',750000,33355,.0444731),part('USD',1,4,3.6725)]);
assert.equal(settlementMinor(750000,.0444731),33355);
assert.equal(settlementMinor(5,.3),2);
assert.equal(settlementMinor(19,.25,true),76);
trip.transfers.push(both,transfer('AED',0,[part('AED',3750)]));
assert(validTrip(trip));
debt(0);
assert.equal(finances(trip).total,savedTotal);
const frozen=structuredClone(trip.transfers);
Object.assign(trip.settings.rates,{RUB:.032,USD:3.5});
debt(0);
assert.deepEqual(trip.transfers,frozen);
assert.equal(finances(trip).total,savedTotal);

trip.transfers.splice(1,1);
debt(750000,0,1);
trip.expenses[0]={...first,amount:22000};
debt(800000,0,1);
trip.expenses=trip.expenses.filter(row=>row.id!==first.id);
debt(-300000,0,1);
trip.expenses=[expense('RUB',21000)];
trip.transfers=[{...base(),currency:'AED',amount:200,rate:1,payer:1}];
debt(1050000);
assert.equal(finances(trip).legacyUnapplied[trip.transfers[0].id],20000);
trip.transfers.push({...base(),currency:'RUB',amount:500,rate:.032,payer:1});
debt(1000000);
assert(validTrip(trip));
trip.transfers.push(transfer('AED',1,[part('RUB',5,9,.5)]));
assert(!validTrip(trip));
trip.transfers.pop();
trip.route=[{id:'one',price:12,share:50}];
assert.equal(forecast(trip).pending.reduce((a,b)=>a+b,0),1200);
console.log('PASS v7.8 exact source amounts, currency balances, personal shares and pennies, partial/full and cross-currency allocations, legacy transfers, edits and deletes.');

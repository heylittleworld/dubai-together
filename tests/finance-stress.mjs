// Независимый стресс-тест финансовой логики Dubai Together.
// Проверяем пограничные случаи, не покрытые существующими тестами.
import {randomUUID} from 'node:crypto';
import {initialTrip, finances, forecast, expenseTotals, toFils, settlementMinor, validTrip, validTransferChanges, minor} from '../public/model.mjs';
const results = [];
function check(name, actual, expected) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  results.push({name, ok, actual, expected});
  if (!ok) console.log(`FAIL  ${name}\n  expected: ${JSON.stringify(expected)}\n  actual:   ${JSON.stringify(actual)}`);
  else console.log(`ok    ${name}`);
}

// Хелперы
const base = () => ({id: randomUUID(), title: 'T', date: '2026-12-18', note: '', files: []});
const expense = (currency, amount, payer=0, share=50, rate=null) => ({
  ...base(), currency, amount, payer, share,
  rate: rate ?? (currency === 'AED' ? 1 : 0.05),
  category: 'Еда'
});

// 1. Проверка инварианта: shares[0] + shares[1] == total (в целевой валюте)
// для разных пропорций и валют.
{
  const trip = structuredClone(initialTrip);
  trip.settings.rates = {AED:1, RUB:0.05, USD:3.67};
  trip.expenses = [
    expense('AED', 100, 0, 50),
    expense('AED', 100, 0, 70),
    expense('AED', 100, 0, 30),
    expense('AED', 100, 0, 100),
    expense('AED', 100, 0, 0),
    expense('AED', 100, 0, 33.33),
    expense('AED', 100, 0, 66.67),
    expense('AED', 100, 0, 50.5),
  ];
  for (const cur of ['AED','RUB','USD']) {
    const f = finances(trip, cur);
    const sum = f.shares[0] + f.shares[1];
    check(`invariant shares sum = total (${cur})`, sum, f.total);
  }
}

// 2. Проверка долей 50/50 на нечётной сумме.
{
  const trip = structuredClone(initialTrip);
  trip.settings.rates = {AED:1, RUB:0.05, USD:3.67};
  trip.expenses = [expense('AED', 1.01, 0, 50)]; // 101 fils
  const f = finances(trip, 'AED');
  // firstShare(101, 50) = floor((101*5000+5000)/10000) = floor(51) = 51
  // second = 50
  check('50/50 на 101 fils: first=51, second=50', f.shares, [51, 50]);
  check('50/50 на 101 fils: сумма = 101', f.shares[0]+f.shares[1], 101);
}

// 3. Проверка пропорции 70/30 на сумме, где 70% не делится нацело.
{
  const trip = structuredClone(initialTrip);
  trip.settings.rates = {AED:1, RUB:0.05, USD:3.67};
  trip.expenses = [expense('AED', 1.00, 0, 70)]; // 100 fils
  const f = finances(trip, 'AED');
  // firstShare(100, 70) = floor((100*7000+5000)/10000) = floor(70.5) = 70
  check('70/30 на 100 fils: first=70, second=30', f.shares, [70, 30]);
}

// 4. Проверка 100/0 и 0/100
{
  const trip = structuredClone(initialTrip);
  trip.settings.rates = {AED:1, RUB:0.05, USD:3.67};
  trip.expenses = [
    expense('AED', 100, 0, 100),  // только первый платит свою долю
    expense('AED', 100, 1, 0),    // только второй платит свою долю (payer=1, share=0 → first=0, second=100)
  ];
  const f = finances(trip, 'AED');
  // Расход 1: payer=0, share=100 → debts[AED] += 100*100 - 100*100 = 0. paid[0] += 10000. shares=[10000, 0]
  // Расход 2: payer=1, share=0   → debts[AED] += 0 - 0 = 0.     paid[1] += 10000. shares=[0, 10000]
  check('100/0 + 0/100: нет долгов', f.debts.AED, 0);
  check('100/0 + 0/100: paid = [10000, 10000]', f.paid, [10000, 10000]);
}

// 5. Проблема float-точности minor(): 1.005 * 100 = 100.49999... → Math.round = 100 (не 101)
{
  const m = minor(1.005);
  check('minor(1.005) округление', m, 101);
}

// 6. Проблема float: 2.005 → 200 вместо 201
{
  const m = minor(2.005);
  console.log(`  minor(2.005) = ${m}`);
  check('minor(2.005) округление', m, 201);
}

// 7. minor(0.29) — должен быть 29
{
  const m = minor(0.29);
  console.log(`  minor(0.29) = ${m}`);
  check('minor(0.29) округление', m, 29);
}

// 8. cross-currency: изменение текущего курса НЕ должно влиять на существующие расходы
// (исторический курс хранится в item.rate).
{
  const trip = structuredClone(initialTrip);
  trip.settings.rates = {AED:1, RUB:0.05, USD:3.67};
  trip.expenses = [
    expense('RUB', 1000, 0, 50, 0.05), // 1000 RUB, rate 0.05 → 50 AED
  ];
  const before = finances(trip, 'AED');
  // Меняем текущий курс RUB
  trip.settings.rates.RUB = 0.10;
  const after = finances(trip, 'AED');
  check('исторический курс сохранён (total AED)', after.total, before.total);
  check('исторический курс сохранён (paid[0])', after.paid[0], before.paid[0]);
}

// 9. НО: изменение текущего курса влияет на отображение в другой валюте.
{
  const trip = structuredClone(initialTrip);
  trip.settings.rates = {AED:1, RUB:0.05, USD:3.67};
  trip.expenses = [
    expense('AED', 100, 0, 50), // 100 AED
  ];
  const f1 = finances(trip, 'RUB'); // 100 AED / 0.05 = 2000 RUB
  trip.settings.rates.RUB = 0.10;
  const f2 = finances(trip, 'RUB'); // 100 AED / 0.10 = 1000 RUB
  check('смена текущего курса RUB меняет отображение AED→RUB', f2.total, 100000); // 1000 RUB
  check('  но расходы в AED остались теми же (paid[0])', f2.paid[0], 100000);
}

// 10. Платёж в валюте X не должен автоматически гасить долг в валюте Y (new allocations).
{
  const trip = structuredClone(initialTrip);
  trip.settings.rates = {AED:1, RUB:0.05, USD:3.67};
  trip.expenses = [
    expense('AED', 100, 0, 50), // debts[AED] = 5000 (50 AED = 5000 fils)
    expense('RUB', 1000, 0, 50, 0.05), // debts[RUB] = 50000 (500 RUB = 50000 коп)
  ];
  const f1 = finances(trip);
  check('две валюты, два долга', f1.debts, {AED: 5000, RUB: 50000, USD: 0});

  // The participant who owes 50 AED returns it in AED.
  trip.transfers = [{
    ...base(), currency: 'AED', amount: 50, rate: 1, payer: 1,
    allocations: [{currency: 'AED', debtMinor: 5000, paidMinor: 5000, rate: 1, full: true}]
  }];
  check('full payment fixture validates',validTrip(trip),true);
  const f2 = finances(trip);
  check('после платежа 50 AED: AED-долг = 0', f2.debts.AED, 0);
  check('после платежа 50 AED: RUB-долг не изменился', f2.debts.RUB, 50000);
}

// A partial payment reduces only the explicitly allocated amount.
{
  const trip = structuredClone(initialTrip);
  trip.expenses = [expense('AED',100)];
  const before = structuredClone(trip);
  const payment = {...base(),currency:'AED',amount:30,rate:1,payer:1,
    allocations:[{currency:'AED',debtMinor:3000,paidMinor:3000,rate:1,full:false}]};
  trip.transfers=[payment];
  check('partial fixture validates',validTrip(trip),true);
  check('valid partial payment',validTransferChanges(before,trip),true);
  check('50 − 30 AED = 20 AED',finances(trip).debts.AED,2000);
  check('payments do not affect expenses',finances(trip).total,10000);
  payment.payer=0;
  check('reverse direction rejected',validTransferChanges(before,trip),false);
  payment.payer=1;
  payment.allocations[0].full=true;
  check('partial amount mislabeled full rejected',validTransferChanges(before,trip),false);
  payment.allocations[0].full=false;
  payment.allocations[0].debtMinor=5000;
  check('mismatched allocation rejected',validTrip(trip),false);
  payment.allocations[0].debtMinor=3000;
  const historical=structuredClone(trip);
  trip.expenses[0].amount=40;
  check('editing expenses keeps recorded payments',validTransferChanges(historical,trip),true);
  check('historical payment retained as money already sent',finances(trip).debts.AED,-1000);
  trip.transfers=[];
  check('deleting payment recomputes debt',finances(trip).debts.AED,2000);
}
{
  const trip=structuredClone(initialTrip);
  trip.expenses=[expense('RUB',2000)];
  const before=structuredClone(trip);
  trip.transfers=[{...base(),currency:'AED',amount:20,rate:1,payer:1,
    allocations:[{currency:'RUB',debtMinor:40000,paidMinor:2000,rate:.05,full:false}]}];
  check('cross-currency partial fixture validates',validTrip(trip),true);
  check('cross-currency payment is accepted',validTransferChanges(before,trip),true);
  check('1000 − 400 RUB = 600 RUB',finances(trip).debts.RUB,60000);
  trip.transfers[0].allocations[0].currency='USD';
  check('currency without debt rejected',validTransferChanges(before,trip),false);
}

// 13. Двойное включение: бронь с paid=true и amount > 0 должна учитываться ОДИН раз.
{
  const trip = structuredClone(initialTrip);
  trip.settings.rates = {AED:1, RUB:0.05, USD:3.67};
  trip.expenses = [];
  trip.bookings = [{
    ...base(),
    kind: 'Отель', date: '2026-12-18', end: '2026-12-19',
    time: '', address: '', reference: '', link: '', luggage: '',
    paid: true, paidDate: '2026-12-10',
    amount: 100, currency: 'AED', rate: 1, payer: 0, share: 50, category: 'Проживание'
  }];
  const f = finances(trip, 'AED');
  check('бронь paid=true: total = 10000 (один раз)', f.total, 10000);
  check('бронь paid=true: paid[0] = 10000', f.paid[0], 10000);
}

// 14. Forecast НЕ должен включать оплаченные брони
{
  const trip = structuredClone(initialTrip);
  trip.settings.rates = {AED:1, RUB:0.05, USD:3.67};
  trip.bookings = [{
    ...base(),
    kind: 'Отель', date: '2026-12-18', end: '2026-12-19',
    time: '', address: '', reference: '', link: '', luggage: '',
    paid: true, paidDate: '2026-12-10',
    amount: 100, currency: 'AED', rate: 1, payer: 0, share: 50, category: 'Проживание'
  }, {
    ...base(),
    kind: 'Авиабилет', date: '2026-12-18', end: '2026-12-18',
    time: '', address: '', reference: '', link: '', luggage: '',
    paid: false,
    amount: 200, currency: 'AED', rate: 1, payer: 0, share: 50, category: 'Перелёт'
  }];
  const fc = forecast(trip, 'AED');
  // Оплаченная бронь (100) в расходы. Неоплаченная (200) в forecast.
  // forecast.pending = [10000, 10000] (50/50 от 200)
  check('forecast: только неоплаченные брони', fc.pending, [10000, 10000]);
}

// 15. Route item с price конвертируется в forecast. Если есть expense с routeId, то route исключается.
{
  const trip = structuredClone(initialTrip);
  trip.settings.rates = {AED:1, RUB:0.05, USD:3.67};
  const routeId = randomUUID();
  trip.route = [{
    ...base(), date: '2026-12-18', time: '10:00', address: 'Dubai', link: '',
    price: 50, share: 50, travel: '', done: false, wishId: ''
  }];
  // Без расхода — price в forecast
  let fc = forecast(trip, 'AED');
  check('forecast: route с price 50, без расхода', fc.pending, [2500, 2500]);

  // Добавим expense, связанный с route
  trip.expenses = [{
    ...base(), currency: 'AED', amount: 60, rate: 1, payer: 0, share: 50,
    category: 'Развлечения', routeId: trip.route[0].id
  }];
  fc = forecast(trip, 'AED');
  check('forecast: route с expense исключён', fc.pending, [0, 0]);
}

// Legacy booking without a share uses the 50/50 default.
{
  const trip = structuredClone(initialTrip);
  trip.settings.rates = {AED:1, RUB:0.05, USD:3.67};
  trip.bookings = [{
    ...base(),
    kind: 'Отель', date: '2026-12-18', end: '2026-12-19',
    time: '', address: '', reference: '', link: '', luggage: '',
    paid: false,
    amount: 100, currency: 'AED', rate: 1, payer: 0, share: undefined, category: 'Проживание'
  }];
  const fc = forecast(trip, 'AED');
  check('legacy booking defaults to equal shares',fc.pending,[5000,5000]);
  trip.bookings[0].share=25;
  check('explicit share is retained',forecast(trip).pending,[2500,7500]);
}

// Rate unavailable: retain original values and exact entries in the selected currency.
{
  const trip = structuredClone(initialTrip);
  trip.expenses=[expense('AED',100),expense('RUB',30)];
  const f=finances(trip,'RUB');
  check('exact RUB subtotal when conversion is unavailable',f.total,3000);
  check('AED retained separately',f.unconverted,{AED:10000});
  check('daily totals use selected currency',expenseTotals(trip.expenses,'RUB',{RUB:.05}).total,203000);
  trip.route=[{id:'one',price:100}];
  check('forecast retains unconverted original',forecast(trip,'RUB').unconverted,{AED:10000});
}
{
  const trip=structuredClone(initialTrip);
  trip.expenses=[expense('AED',100),expense('RUB',1000)];
  const legacy={...base(),currency:'AED',amount:20,rate:1,payer:1};
  trip.transfers=[legacy];
  check('ambiguous legacy payment left for review',finances(trip).legacyUnapplied[legacy.id],2000);
  trip.transfers.push({...base(),currency:'RUB',amount:500,rate:.05,payer:1,
    allocations:[{currency:'RUB',debtMinor:50000,paidMinor:50000,rate:1,full:true}]});
  check('explicit payment does not retroactively allocate legacy transfer',finances(trip).debts.AED,5000);
  trip.expenses[1].date='2026-12-19';
  check('later expense cannot invalidate a previously unambiguous payment',finances(trip).debts.AED,3000);
}
check('toFils and settlement round decimal half-up', [toFils(1.005,1),settlementMinor(201,.5)],[101,101]);
check('invalid inputs do not produce Infinity or NaN',[minor(Infinity),toFils(100,0),settlementMinor(100,0,true)],[null,null,null]);

// Display totals remain equal after rounding across mixed currencies.
{
  const trip = structuredClone(initialTrip);
  trip.settings.rates = {AED:1, RUB:0.0444731, USD:3.6725};
  trip.expenses = [
    expense('RUB', 21000, 0, 50, 0.0444731),
    expense('USD', 100, 0, 50, 3.6725),
    expense('AED', 50, 1, 30),
  ];
  const f = finances(trip, 'AED');
  const paidSum = f.paid[0] + f.paid[1];
  const sharesSum = f.shares[0] + f.shares[1];
  console.log(`  paid sum = ${paidSum}, shares sum = ${sharesSum}, total = ${f.total}`);
  console.log(`  diff paid - total = ${paidSum - f.total}`);
  console.log(`  diff shares - total = ${sharesSum - f.total}`);
  check('both displayed splits sum exactly to the total',[paidSum,sharesSum],[f.total,f.total]);
}

// The maximum transaction uses the actual finance split, not a copied formula.
{
  const trip=structuredClone(initialTrip);
  trip.expenses=[expense('AED',1000000)];
  const f=finances(trip);
  check('maximum transaction splits exactly',f.shares,[50000000,50000000]);
  check('maximum transaction conserves the total',f.shares[0]+f.shares[1],f.total);
}

// 20. settlementMinor с очень большой суммой (близко к Number.MAX_SAFE_INTEGER)
{
  // 9_007_199_254_740_991 — max safe integer
  // settlementMinor должна вернуть Number (теряет точность выше 2^53)
  const result = settlementMinor(9007199254740991, 1);
  console.log(`  settlementMinor(max_safe_int, 1) = ${result}`);
  check('settlementMinor на грани safe int', result, 9007199254740991);
}

// 21. Передача с allocation в валюте, которой нет в списке currencies — невалидна?
// (не можем проверить без модификации currencies)

// 22. Пересчёт бюджета после удаления расхода
{
  const trip = structuredClone(initialTrip);
  trip.settings.rates = {AED:1, RUB:0.05, USD:3.67};
  trip.expenses = [
    expense('AED', 100, 0, 50),
    expense('AED', 200, 0, 50),
    expense('AED', 300, 0, 50),
  ];
  const f1 = finances(trip, 'AED');
  check('до удаления: total = 60000', f1.total, 60000);

  // Удалим второй расход
  trip.expenses.splice(1, 1);
  const f2 = finances(trip, 'AED');
  check('после удаления среднего: total = 40000', f2.total, 40000);
}

// 23. Редактирование расхода: изменение суммы должно пересчитать долги
{
  const trip = structuredClone(initialTrip);
  trip.settings.rates = {AED:1, RUB:0.05, USD:3.67};
  trip.expenses = [expense('AED', 100, 0, 50)];
  const f1 = finances(trip);
  check('до правки: debts.AED = 5000', f1.debts.AED, 5000);

  trip.expenses[0].amount = 200;
  const f2 = finances(trip);
  check('после правки amount 100→200: debts.AED = 10000', f2.debts.AED, 10000);
}

// 24. Конфликт одновременного редактирования: server-side проверяет rev
// (это в server.mjs, не в model.mjs)

// 25. Большой стресс: 1000 расходов в смешанных валютах
{
  const trip = structuredClone(initialTrip);
  trip.settings.rates = {AED:1, RUB:0.05, USD:3.67};
  const currencies = ['AED', 'RUB', 'USD'];
  const rates = {AED:1, RUB:0.05, USD:3.67};
  trip.expenses = [];
  for (let i = 0; i < 1000; i++) {
    const cur = currencies[i % 3];
    trip.expenses.push(expense(cur, 10 + i, i % 2, 30 + (i % 5) * 10, rates[cur]));
  }
  const f = finances(trip, 'AED');
  // Проверим, что нет NaN/Infinity
  const valid = Number.isFinite(f.total) && Number.isFinite(f.paid[0]) && Number.isFinite(f.paid[1])
    && Number.isFinite(f.shares[0]) && Number.isFinite(f.shares[1]);
  check('стресс 1000 расходов: все значения конечны', valid, true);
  // Проверим инвариант
  const sum = f.shares[0] + f.shares[1];
  const closeEnough = sum === f.total;
  check('стресс 1000 расходов: инвариант shares ≈ total', closeEnough, true);
}

// 26. Пустой trip
{
  const trip = structuredClone(initialTrip);
  trip.settings.rates = {AED:1, RUB:0.05, USD:3.67};
  const f = finances(trip, 'AED');
  check('пустой trip: всё ноль', f, {
    paid: [0, 0], shares: [0, 0], debts: {AED:0, RUB:0, USD:0},
    total: 0, byCategory: {}, legacyUnapplied: {},
    estimatedCategories: {}, estimatedPaid: [false, false], estimatedShares: [false, false],
    estimated: false, unconverted: {}
  });
}

// 27. negative amounts — валидируются ли?
{
  const trip = structuredClone(initialTrip);
  trip.settings.rates = {AED:1, RUB:0.05, USD:3.67};
  trip.expenses = [expense('AED', -100, 0, 50)];
  console.log(`  expense с amount=-100: validTrip = ${validTrip(trip)}`);
  check('negative amount невалиден', validTrip(trip), false);
}

// 28. amount=0 — невалиден (number(v.amount, 0.01, ...))
{
  const trip = structuredClone(initialTrip);
  trip.settings.rates = {AED:1, RUB:0.05, USD:3.67};
  trip.expenses = [expense('AED', 0, 0, 50)];
  console.log(`  expense с amount=0: validTrip = ${validTrip(trip)}`);
  check('amount=0 невалиден', validTrip(trip), false);
}

// 29. share вне [0,100]
{
  const trip = structuredClone(initialTrip);
  trip.settings.rates = {AED:1, RUB:0.05, USD:3.67};
  trip.expenses = [expense('AED', 100, 0, 150)];
  check('share=150 невалиден', validTrip(trip), false);
}

// 30. Передача allocations[] с пустым массивом — невалидна (длина > 0)
{
  const trip = structuredClone(initialTrip);
  trip.settings.rates = {AED:1, RUB:0.05, USD:3.67};
  trip.transfers = [{
    ...base(), currency: 'AED', amount: 100, rate: 1, payer: 0,
    allocations: []
  }];
  check('пустой allocations невалиден', validTrip(trip), false);
}

// Итог
const failed = results.filter(r => !r.ok);
console.log(`\n=== ИТОГ: ${results.length - failed.length}/${results.length} проверок прошли ===`);
if (failed.length) {
  process.exitCode = 1;
  console.log('Провалены:');
  for (const f of failed) console.log('  - ' + f.name);
}

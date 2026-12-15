const poiAliases = {
  'абу даби': 'Abu Dhabi', 'дубай молл': 'Dubai Mall', 'бурдж халифа': 'Burj Khalifa',
  'бурдж халифу': 'Burj Khalifa', 'музей будущего': 'Museum of the Future', 'дубай марина': 'Dubai Marina',
  'феррари парк': 'Ferrari World', 'парк феррари': 'Ferrari World', 'феррари ворлд': 'Ferrari World',
  'ferrari world abu dhabi': 'Ferrari World',
};
export function placeName(value) {
  const title = String(value || '').trim();
  const key = title.toLowerCase().replace(/[-–]+/g,' ').replace(/\s+/g,' ');
  return Object.hasOwn(poiAliases,key) ? poiAliases[key] : title;
}
export function placeKey(value) {
  return placeName(value).normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,'');
}

export const currencies = ['AED', 'RUB', 'USD'];
export const placeCategories = ['shopping', 'landmark', 'restaurant', 'cafe', 'viewpoint', 'beach', 'museum', 'entertainment', 'park', 'photo', 'transport', 'wellness', 'hotel', 'favorite', 'other'];
export const validPlaceCategory = value => placeCategories.includes(value);

export const categories = ['Проживание', 'Перелёт', 'Транспорт', 'Еда', 'Развлечения', 'Покупки', 'Другое'];

export const initialTrip = {
  settings: { name: 'Dubai Together', start: '', end: '', names: ['Я', 'Подруга'], budget: 0, personal: [0, 0], rates: { AED: 1, RUB: 0, USD: 0 } },
  expenses: [], transfers: [], route: [], bookings: [], wish: [],
};

function decimal(value) {
  const match = /^(\d+)(?:\.(\d+))?(?:e([+-]?\d+))?$/i.exec(String(value).trim().replace(/^\./,'0.'));
  if (!match || !Number.isFinite(Number(value))) return null;
  const [, whole, fraction = '', exponent = '0'] = match;
  const places = fraction.length - Number(exponent);
  if (Math.abs(places) > 400) return null;
  return [BigInt(whole + fraction) * 10n ** BigInt(Math.max(-places,0)), 10n ** BigInt(Math.max(places,0))];
}

function rounded(numerator, divisor) {
  const result = Number((numerator * 2n + divisor) / (divisor * 2n));
  return Number.isSafeInteger(result) ? result : null;
}

export function toFils(amount, rate) {
  const a = decimal(amount), r = decimal(rate);
  return a && r?.[0] ? rounded(a[0] * r[0] * 100n, a[1] * r[1]) : null;
}

export function allExpenses(trip) {
  return [...trip.expenses, ...trip.bookings.filter(item => item.paid && item.amount > 0)];
}

export const minor = amount => toFils(amount, 1);

function firstShare(total, share) {
  // Shares are entered in hundredths of one percent. The second share gets the remainder.
  return Math.floor((total * minor(share ?? 50) + 5000) / 10000);
}

// Keep twelve decimal places of a minor unit until a display total is finalized.
const displayScale = 1_000_000_000_000n;
// Expenses plus bookings can contribute up to 2,000 entries to one display total.
const maxDisplayEntry = BigInt(Number.MAX_SAFE_INTEGER) * displayScale / 2000n;
function expenseScaled(item, currency, rates) {
  const amount = minor(item.amount);
  if (amount === null) return null;
  if (item.currency === currency || amount === 0) return BigInt(amount) * displayScale;
  const historic = decimal(item.rate), current = decimal(rates?.[currency]);
  if (!historic?.[0] || !current?.[0]) return null;
  const scaled = BigInt(amount) * historic[0] * current[1] * displayScale / (historic[1] * current[0]);
  return scaled <= maxDisplayEntry ? scaled : null;
}

function displayParts(values, target = rounded(values.reduce((sum,value)=>sum+value,0n),displayScale)) {
  const result = values.map(value=>Number(value / displayScale));
  const order = values.map((value,i)=>({i,rest:value % displayScale}))
    .sort((a,b)=>a.rest===b.rest ? a.i-b.i : a.rest>b.rest ? -1 : 1);
  for (let i=0, left=target-result.reduce((sum,value)=>sum+value,0); i<left; i++) result[order[i].i]++;
  return result;
}

export function expenseEquivalent(item, currency, rates) {
  const scaled = expenseScaled(item,currency,rates);
  return scaled === null ? null : rounded(scaled,displayScale);
}

export function expenseTotals(items, currency, rates) {
  const unconverted = {};
  let sum = 0n, estimated = false;
  for (const item of items) {
    const value = expenseScaled(item, currency, rates);
    if (value === null) unconverted[item.currency] = (unconverted[item.currency] || 0) + minor(item.amount);
    else { sum += value; estimated ||= item.currency !== currency && item.amount > 0; }
  }
  return {total:rounded(sum,displayScale), estimated, unconverted};
}

export function finances(trip, currency = 'AED') {
  const paid = [0n, 0n];
  const shares = [0n, 0n];
  const byCategory = {};
  const estimatedCategories = {};
  const estimatedPaid = [false,false];
  const estimatedShares = [false,false];
  const debts = Object.fromEntries(currencies.map(code => [code, 0]));
  const legacyUnapplied = {}, unconverted = {};
  const rates = trip.settings.rates;
  const expenses = allExpenses(trip);
  for (const item of expenses) {
    const total = minor(item.amount);
    const first = firstShare(total, item.share);
    debts[item.currency] += (item.payer === 0 ? total : 0) - first;
    const displayed = expenseScaled(item, currency, rates);
    if (displayed === null) {
      unconverted[item.currency] = (unconverted[item.currency] || 0) + total;
      continue;
    }
    paid[item.payer] += displayed;
    if (item.currency === currency) {
      shares[0] += BigInt(first) * displayScale;
      shares[1] += BigInt(total - first) * displayScale;
    } else {
      const convertedFirst = displayed * BigInt(first) / BigInt(total);
      shares[0] += convertedFirst;
      shares[1] += displayed - convertedFirst;
      estimatedCategories[item.category] = true;
      estimatedPaid[item.payer] = true;
      estimatedShares[0] ||= first > 0;
      estimatedShares[1] ||= total > first;
    }
    byCategory[item.category] = (byCategory[item.category] || 0n) + displayed;
  }
  const datedExpenses = expenses.slice().sort((a,b)=>(a.paidDate || a.date).localeCompare(b.paidDate || b.date));
  const historical = Object.fromEntries(currencies.map(code=>[code,0]));
  let index = 0;
  for (const item of trip.transfers.filter(item => !item.allocations)
    .sort((a,b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id))) {
    while (index < datedExpenses.length && (datedExpenses[index].paidDate || datedExpenses[index].date) <= item.date) {
      const row = datedExpenses[index++];
      const total = minor(row.amount);
      historical[row.currency] += (row.payer === 0 ? total : 0) - firstShare(total,row.share);
    }
    const sign = item.payer === 0 ? 1 : -1;
    const amount = minor(item.amount);
    // Later expenses and explicitly allocated transfers cannot make an old allocation unambiguous.
    const possible = currencies.filter(code => -sign * historical[code] > 0);
    const applied = possible.length === 1 && possible[0] === item.currency
      ? Math.min(amount, -sign * historical[item.currency]) : 0;
    historical[item.currency] += sign * applied;
    debts[item.currency] += sign * applied;
    if (applied < amount) legacyUnapplied[item.id] = amount - applied;
  }
  for (const item of trip.transfers) {
    const sign = item.payer === 0 ? 1 : -1;
    for (const part of item.allocations || []) debts[part.currency] += sign * part.debtMinor;
  }
  const categoryNames = Object.keys(byCategory);
  const categoryTotals = displayParts(Object.values(byCategory));
  return { paid:displayParts(paid), shares:displayParts(shares), debts, total:rounded(paid[0]+paid[1],displayScale),
    byCategory:Object.fromEntries(categoryNames.map((name,i)=>[name,categoryTotals[i]])), legacyUnapplied,
    estimatedCategories, estimatedPaid, estimatedShares,
    estimated: Object.keys(estimatedCategories).length > 0, unconverted };
}

// Read-only category analysis. Use the same historical conversion and source-currency
// split as finances(), then allocate display pennies across categories per person.
// This keeps the person filters and combined chart exactly equal to the budget totals.
export function categorySpending(trip, currency = 'AED') {
  const rates = trip.settings.rates;
  const entries = [
    ...trip.expenses.map(item => ({ item, type: 'expenses' })),
    ...trip.bookings.filter(item => item.paid && item.amount > 0).map(item => ({ item, type: 'bookings' })),
  ];
  const groups = new Map();
  for (const {item, type} of entries) {
    const total = minor(item.amount);
    if (!total) continue;
    const first = firstShare(total, item.share);
    const original = [first, total - first];
    const category = categories.includes(item.category) ? item.category : 'Другое';
    if (!groups.has(category)) groups.set(category, {
      category, raw: [0n, 0n], estimated: [false, false], unconverted: [{}, {}], items: [],
    });
    const row = groups.get(category);
    row.items.push({item, type, original});
    const displayed = expenseScaled(item, currency, rates);
    if (displayed === null) {
      original.forEach((value,i)=>{
        if (value) row.unconverted[i][item.currency] = (row.unconverted[i][item.currency] || 0) + value;
      });
      continue;
    }
    const convertedFirst = item.currency === currency ? BigInt(first) * displayScale
      : displayed * BigInt(first) / BigInt(total);
    row.raw[0] += convertedFirst;
    row.raw[1] += displayed - convertedFirst;
    original.forEach((value,i)=>{ row.estimated[i] ||= item.currency !== currency && value > 0; });
  }
  const rows = [...groups.values()];
  const targets = displayParts([0,1].map(i=>rows.reduce((sum,row)=>sum+row.raw[i],0n)));
  // Allocate the rounded person totals across their categories, not the payers.
  const amounts = [0,1].map(i=>displayParts(rows.map(row=>row.raw[i]),targets[i]));
  return rows.map(({raw,...row},index)=>{
    const persons = amounts.map(column=>column[index]);
    return {...row, persons, total:persons[0]+persons[1]};
  });
}

export function forecast(trip, currency = 'AED') {
  const recorded = new Set(trip.expenses.map(item => item.routeId).filter(Boolean));
  const route = trip.route.filter(item => !recorded.has(item.id));
  const bookings = trip.bookings.filter(item => !item.paid);
  const pending = [0n, 0n], unconverted = {};
  let estimated = false;
  const add = (item, share) => {
    const total = minor(item.amount);
    if (!total) return;
    const displayed = expenseScaled(item, currency, trip.settings.rates);
    if (displayed === null) {
      unconverted[item.currency] = (unconverted[item.currency] || 0) + total;
      return;
    }
    const first = firstShare(total, share);
    const convertedFirst = displayed * BigInt(first) / BigInt(total);
    pending[0] += convertedFirst;
    pending[1] += displayed - convertedFirst;
    estimated ||= item.currency !== currency;
  };
  for (const item of route) if (item.price != null) add({amount:item.price, currency:'AED', rate:1}, item.share);
  for (const item of bookings) if (item.amount > 0) add(item, item.share);
  return { pending:displayParts(pending), estimated, unconverted,
    unknown: route.filter(item => item.price == null).length
      + bookings.filter(item => item.amount === 0 && !item.free).length };
}

// Calculate one rounded minor-unit conversion with the exact decimal string of the agreed rate.
export function settlementMinor(amount, rate, reverse = false) {
  const ratio = decimal(rate);
  if (!Number.isSafeInteger(amount) || amount < 0 || !ratio?.[0]) return null;
  const [factor, divisor] = reverse ? [ratio[1],ratio[0]] : ratio;
  return rounded(BigInt(amount) * factor, divisor);
}


const str = (v, max = 250) => typeof v === 'string' && v.length <= max;
const number = (v, min, max) => typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;
const date = v => {
  if (v === '') return true;
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const d = new Date(v + 'T00:00:00Z');
  return Number.isFinite(+d) && d.toISOString().slice(0, 10) === v;
};
const time = v => v === '' || (typeof v === 'string' && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(v));
const url = v => {
  if (v === '') return true;
  if (!str(v, 1200)) return false;
  try { return ['http:', 'https:'].includes(new URL(v).protocol); } catch { return false; }
};
const id = v => typeof v === 'string' && /^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i.test(v);
const person = v => v === 0 || v === 1;
const money = v => number(v.amount, 0.01, 1_000_000) && currencies.includes(v.currency)
  && (v.currency === 'AED' ? v.rate === 1 : number(v.rate, 0.000001, 1000));
const allocations = v => v.allocations === undefined || Array.isArray(v.allocations)
  && v.allocations.length > 0 && v.allocations.length <= currencies.length
  && new Set(v.allocations.map(part => part?.currency)).size === v.allocations.length
  && v.allocations.every(part => part && currencies.includes(part.currency)
    && Number.isSafeInteger(part.debtMinor) && number(part.debtMinor, 1, 200_000_000_000)
    && Number.isSafeInteger(part.paidMinor) && number(part.paidMinor, 1, 100_000_000)
    && number(part.rate, 1e-9, 1e9) && typeof part.full === 'boolean'
    && (part.currency === v.currency
      ? part.rate === 1 && part.debtMinor === part.paidMinor
      : part.full ? settlementMinor(part.debtMinor, part.rate) === part.paidMinor
        : settlementMinor(part.paidMinor, part.rate, true) === part.debtMinor))
  && v.allocations.reduce((sum, part) => sum + part.paidMinor, 0) === minor(v.amount);
const split = (v, legacy = false) => person(v.payer) && (legacy && v.share === undefined || number(v.share, 0, 100)) && categories.includes(v.category);
const files = v => Array.isArray(v) && v.length <= 6 && v.every(f => f && id(f.id) && str(f.name));
const location = point => point === undefined || point && number(point.lat, -85.051128, 85.051128) && number(point.lng, -180, 180);
const estimate = v => v === null || number(v, 0, 1_000_000);
const source = v => (v.source === undefined || url(v.source)) && (v.checked === undefined || date(v.checked));
const reviews = v => v === undefined || (Array.isArray(v) && v.length === 2 && v.every(r => r === null || (
  r && ['', 'Стоит того', 'Не стоит', 'Под вопросом'].includes(r.verdict) && Number.isInteger(r.rating)
    && number(r.rating, 0, 5) && str(r.comment, 1000) && (r.priority===undefined||typeof r.priority==='boolean')
)));
export function validPlacePhoto(p) {
  if(!p||typeof p!=='object'||!str(p.url,1200)||!str(p.source,1200)||!str(p.artist,250)||!p.artist||!str(p.license,100)||!str(p.licenseUrl,1200))return false;
  try {const u=new URL(p.url),source=new URL(p.source);return ['https://upload.wikimedia.org','https://thumb.wikimedia.org'].includes(u.origin)&&!u.username&&!u.password&&u.pathname.startsWith('/wikipedia/commons/')&&(p.stored===undefined||typeof p.stored==='boolean')&&source.protocol==='https:'&&source.hostname==='commons.wikimedia.org'&&/^(?:CC BY(?:-SA)? [1-4]\.[0-9]|CC0|Public domain)/i.test(p.license)&&(!p.licenseUrl? /^Public domain/i.test(p.license):new URL(p.licenseUrl).protocol==='https:');}catch{return false;}
}
const record = v => v && id(v.id) && str(v.title) && !!v.title.trim() && date(v.date) && location(v.location)
  && str(v.note, 2000) && files(v.files) && (v.photo===undefined||validPlacePhoto(v.photo));
const rows = (items, validate) => Array.isArray(items) && items.length <= 1000
  && new Set(items.map(item => item?.id)).size === items.length
  && items.every(item => record(item) && validate(item));

export function fileIds(trip) {
  return [...new Set(['expenses', 'transfers', 'route', 'bookings', 'wish']
    .flatMap(type => trip[type].flatMap(item => item.files.map(file => file.id.toLowerCase()))))];
}

export function foreignReviewChanged(before, after, slot) {
  const previous = new Map(before.wish.map(place => [place.id, place]));
  const other = 1 - slot;
  return after.wish.some(place => {
    const earlier = previous.get(place.id)?.reviews?.[other] || null;
    const current = place.reviews?.[other] || null;
    return earlier?.verdict !== current?.verdict || earlier?.rating !== current?.rating || earlier?.comment !== current?.comment || Boolean(earlier?.priority)!==Boolean(current?.priority);
  });
}

export function validTransferChanges(before, after) {
  const old = new Map(before.transfers.map(item=>[item.id,item]));
  const stable = [], changed = [];
  for (const item of after.transfers) {
    if (!item.allocations) { stable.push(item); continue; }
    const prior = old.get(item.id);
    const replace = [], keep = [];
    for (const part of item.allocations) {
      const earlier = prior?.allocations?.find(entry=>entry.currency===part.currency);
      const same = earlier && item.payer===prior.payer && item.currency===prior.currency
        && ['rate','paidMinor','debtMinor','full'].every(key=>earlier[key]===part[key]);
      (same ? keep : replace).push(part);
    }
    stable.push({...item,allocations:keep});
    if (replace.length) changed.push({...item,allocations:replace});
  }
  if (!changed.length) return true;
  const {debts} = finances({...after,transfers:stable});
  for (const item of changed) {
    const sign = item.payer === 0 ? 1 : -1;
    for (const part of item.allocations) {
      const limit = -sign * debts[part.currency];
      if (part.debtMinor > limit || (part.full ? part.debtMinor !== limit : part.debtMinor === limit)) return false;
      debts[part.currency] += sign * part.debtMinor;
    }
  }
  return true;
}

export function validTrip(trip) {
  const s = trip?.settings;
  return !!s && str(s.name, 80) && !!s.name.trim() && date(s.start) && date(s.end)
    && (!s.start || !s.end || s.start <= s.end) && number(s.budget, 0, 10_000_000)
    && Array.isArray(s.names) && s.names.length === 2 && s.names.every(n => str(n, 45) && !!n.trim())
    && (s.personal === undefined || Array.isArray(s.personal) && s.personal.length === 2 && s.personal.every(n => number(n, 0, 10_000_000)))
    && (s.avatars===undefined||s.avatars&&typeof s.avatars==='object'&&!Array.isArray(s.avatars)&&Object.entries(s.avatars).every(([k,v])=>['0','1'].includes(k)&&str(v,100000)&&(v===''||/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(v))))
    && (s.checklist===undefined||s.checklist&&typeof s.checklist==='object'&&!Array.isArray(s.checklist)&&Object.keys(s.checklist).length<=200&&Object.entries(s.checklist).every(([k,v])=>id(k)&&(v===null||v&&str(v.title,150)&&!!v.title.trim()&&typeof v.done==='boolean')))
    && s.rates?.AED === 1 && ['RUB', 'USD'].every(c => s.rates[c] === 0 || number(s.rates[c], 0.000001, 1000))
    && rows(trip.expenses, v => !!v.date && money(v) && split(v) && (!v.routeId || id(v.routeId)))
    && rows(trip.transfers, v => !!v.date && money(v) && person(v.payer) && allocations(v))
    && rows(trip.route, v => !!v.date && time(v.time) && str(v.address) && url(v.link)
      && (v.endTime === undefined || time(v.endTime) && (!v.endTime || !!v.time && v.endTime >= v.time))
      && estimate(v.price) && (v.share === undefined || number(v.share, 0, 100))
      && (!v.wishId || id(v.wishId)) && source(v) && str(v.travel, 80) && typeof v.done === 'boolean'
      && (v.food === undefined || typeof v.food === 'boolean'))
    && rows(trip.bookings, v => ['Отель', 'Авиабилет', 'Трансфер', 'Экскурсия', 'Другое'].includes(v.kind)
      && date(v.end) && (!v.date || !v.end || v.date <= v.end) && time(v.time) && (v.endTime === undefined || time(v.endTime))
      && str(v.address) && str(v.reference) && url(v.link) && (v.mapUrl === undefined || url(v.mapUrl)) && str(v.luggage)
      && typeof v.paid === 'boolean' && (v.paidDate === undefined || date(v.paidDate))
      && (v.free === undefined || typeof v.free === 'boolean') && split(v,true)
      && (v.amount !== 0 ? !v.free && money(v) : (!v.paid || v.free) && currencies.includes(v.currency) && v.rate === 1))
    && rows(trip.wish, v => str(v.address) && url(v.link) && estimate(v.price) && source(v)
      && (v.area === undefined || str(v.area, 80)) && (v.food === undefined || typeof v.food === 'boolean') && (v.category === undefined || validPlaceCategory(v.category)) && reviews(v.reviews));
}

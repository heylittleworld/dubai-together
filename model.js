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

export function toFils(amount, rate) {
  return Math.round((Number(amount) * Number(rate) + Number.EPSILON) * 100);
}

export function allExpenses(trip) {
  return [...trip.expenses, ...trip.bookings.filter(item => item.paid && item.amount > 0)];
}

// Mirrors toFils() rounding: EPSILON corrects IEEE 754 truncation of .005 etc.
// Without this, minor(1.005)=100 while toFils(1.005,1)=101 — see audit F1.1.
export const minor = amount => Math.round((Number(amount) + Number.EPSILON) * 100);

function firstShare(total, share) {
  // Shares are entered in hundredths of one percent. The second share gets the remainder.
  // Guard against undefined/NaN share so forecast() cannot poison the budget — see audit F1.4.
  const safe = Number.isFinite(share) ? share : 50;
  return Math.floor((total * Math.round(safe * 100) + 5000) / 10000);
}

// Returns 0 (instead of Infinity/NaN) when the display currency has no rate yet — see audit F1.2.
export function expenseEquivalent(item, currency, rates) {
  if (item.currency === currency) return minor(item.amount);
  const rate = rates[currency];
  if (!rate) return 0;
  return minor(item.amount) * item.rate / rate;
}

export function finances(trip, currency = 'AED') {
  const paid = [0, 0];
  const shares = [0, 0];
  const byCategory = {};
  const estimatedCategories = {};
  const estimatedPaid = [false,false];
  const estimatedShares = [false,false];
  const debts = Object.fromEntries(currencies.map(code => [code, 0]));
  const legacyUnapplied = {};
  const rates = trip.settings.rates;
  const expenses = allExpenses(trip);
  for (const item of expenses) {
    const total = minor(item.amount);
    const first = firstShare(total, item.share);
    debts[item.currency] += (item.payer === 0 ? total : 0) - first;
    const displayed = expenseEquivalent(item, currency, rates);
    paid[item.payer] += displayed;
    if (item.currency === currency) {
      shares[0] += first;
      shares[1] += total - first;
    } else {
      shares[0] += displayed * first / total;
      shares[1] += displayed * (total - first) / total;
      estimatedCategories[item.category] = true;
      estimatedPaid[item.payer] = true;
      estimatedShares[0] ||= first > 0;
      estimatedShares[1] ||= total > first;
    }
    byCategory[item.category] = (byCategory[item.category] || 0) + displayed;
  }
  for (const item of trip.transfers) {
    const sign = item.payer === 0 ? 1 : -1;
    for (const part of item.allocations || []) debts[part.currency] += sign * part.debtMinor;
  }
  for (const item of trip.transfers.filter(item => !item.allocations)
    .sort((a,b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id))) {
    const sign = item.payer === 0 ? 1 : -1;
    const amount = minor(item.amount);
    // Older transfers never specified a target currency. Match only a same-currency debt.
    const possible = currencies.filter(code => -sign * debts[code] > 0);
    const applied = possible.length === 1 && possible[0] === item.currency
      ? Math.min(amount, Math.max(0, -sign * debts[item.currency])) : 0;
    debts[item.currency] += sign * applied;
    if (applied < amount) legacyUnapplied[item.id] = amount - applied;
  }
  return { paid, shares, debts, total: paid[0] + paid[1], byCategory, legacyUnapplied,
    estimatedCategories, estimatedPaid, estimatedShares,
    estimated: expenses.some(item => item.currency !== currency) };
}

export function forecast(trip, currency = 'AED') {
  const recorded = new Set(trip.expenses.map(item => item.routeId).filter(Boolean));
  const route = trip.route.filter(item => !recorded.has(item.id));
  const bookings = trip.bookings.filter(item => !item.paid);
  const pending = [0, 0];
  const add = (item, share) => {
    const total = minor(item.amount);
    if (!total) return;
    const first = firstShare(total, share);
    const displayed = expenseEquivalent(item, currency, trip.settings.rates);
    pending[0] += displayed * first / total;
    pending[1] += displayed * (total - first) / total;
  };
  for (const item of route) if (item.price != null) add({amount:item.price, currency:'AED', rate:1}, item.share ?? 50);
  for (const item of bookings) if (item.amount > 0) add(item, item.share);
  return { pending, estimated: route.some(item => item.price > 0 && currency !== 'AED')
    || bookings.some(item => item.amount > 0 && item.currency !== currency),
    unknown: route.filter(item => item.price == null).length
      + bookings.filter(item => item.amount === 0 && !item.free).length };
}

// Calculate one rounded minor-unit conversion with the exact decimal string of the agreed rate.
export function settlementMinor(amount, rate, reverse = false) {
  const [decimal, exponent = '0'] = String(rate).toLowerCase().split('e');
  const [whole, fraction = ''] = decimal.split('.');
  let numerator = BigInt(whole + fraction);
  const places = fraction.length - Number(exponent);
  const denominator = 10n ** BigInt(Math.max(0, places));
  if (places < 0) numerator *= 10n ** BigInt(-places);
  const [factor, divisor] = reverse ? [denominator, numerator] : [numerator, denominator];
  return Number((BigInt(amount) * factor * 2n + divisor) / (divisor * 2n));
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
const split = v => person(v.payer) && number(v.share, 0, 100) && categories.includes(v.category);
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
      && (v.free === undefined || typeof v.free === 'boolean') && split(v)
      && (v.amount !== 0 ? !v.free && money(v) : (!v.paid || v.free) && currencies.includes(v.currency) && v.rate === 1))
    && rows(trip.wish, v => str(v.address) && url(v.link) && estimate(v.price) && source(v)
      && (v.area === undefined || str(v.area, 80)) && (v.food === undefined || typeof v.food === 'boolean') && (v.category === undefined || validPlaceCategory(v.category)) && reviews(v.reviews));
}

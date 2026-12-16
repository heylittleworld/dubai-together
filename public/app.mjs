import { placeKey, placeCategories, validPlaceCategory, categories, currencies, finances, categorySpending, expenseEquivalent, expenseTotals, validTransferChanges, minor, settlementMinor, toFils, validTrip, validPlacePhoto } from './model.mjs';
import { bookingDraft, isFood, planDraft } from './import.mjs';
import { cloudFunctionUrl } from './config.mjs';
import { locationFromLink, mountMap, validLocation } from './map.mjs';
import { localAssistant } from './assistant-input.mjs';

const appRoot = new URL('./', import.meta.url);
const cloud = Boolean(cloudFunctionUrl);
const local = ['127.0.0.1', 'localhost', '[::1]'].includes(location.hostname);
const sessionKey = 'dubai-together-session:' + appRoot.pathname;
// Persist cloud sessions across PWA restarts; migrate an existing tab session.
let memorySession = '';
function readSession() {
  try { const token = localStorage.getItem(sessionKey); if (token) return token; } catch {}
  try { const token = sessionStorage.getItem(sessionKey); if (token) { storeSession(token); return token; } } catch {}
  return memorySession;
}
function storeSession(token) {
  memorySession = token;
  try { localStorage.setItem(sessionKey, token); } catch {}
  try { sessionStorage.setItem(sessionKey, token); } catch {}
}
function clearSession() {
  memorySession = '';
  clearPhotoUrls();
  try { localStorage.removeItem(sessionKey); } catch {}
  try { sessionStorage.removeItem(sessionKey); } catch {}
}

const maxAttachmentMb = cloud ? 2 : 8;
const maxImportMb = cloud ? 2 : 7;

const app = document.querySelector('#app');
const nav = document.querySelector('#nav');
const masthead = document.querySelector('.masthead');
const profile = document.querySelector('#profile-label');
const assistantButton = document.querySelector('#assistant-button');
const dialog = document.querySelector('#editor');
const form = document.querySelector('#edit-form');
const toast = document.querySelector('#toast');
const viewport = window.visualViewport;
const tabs = [
  ['home', 'home', 'Поездка'], ['route', 'calendar', 'Планы'], ['map', 'map', 'Карта'], ['expenses', 'wallet', 'Расходы'],
];
const iconPaths = {
  home: 'M3 10l9-7 9 7v10H15v-6H9v6H3z',
  calendar: 'M7 3v4m10-4v4M3 10h18M5 5h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2zm3 10h1m6 0h1',
  bed: 'M3 18V5m18 13v-6H3m0 4h18M10 8h7a4 4 0 0 1 4 4M6 9h1',
  wallet: 'M20 8H5a2 2 0 0 1 0-4h13v4M3 6v12a2 2 0 0 0 2 2h15V8m0 4h-5a2 2 0 0 0 0 4h5',
  plane: 'M17.8 19.2 16 11l3.5-3.5C21 6 21.5 4 21 3c-1-.5-3 0-4.5 1.5L13 8 4.8 6.2c-.5-.1-.9.1-1.1.5l-.3.5c-.2.5-.1 1 .3 1.3L9 12l-2 3H4l-1 1 3 2 2 3 1-1v-3l3-2 3.5 5.3c.3.4.8.5 1.3.3l.5-.2c.4-.3.6-.7.5-1.2z',
  pin: 'M20 10c0 5-8 11-8 11s-8-6-8-11a8 8 0 1 1 16 0zM12 7a3 3 0 1 0 0 6 3 3 0 1 0 0-6z',
  navigation: 'M3 11 21 3l-8 18-3-7-7-3z',
  map: 'm3 6 6-3 6 3 6-3v15l-6 3-6-3-6 3zm6-3v15m6-12v15',
  transfer: 'M3 8h17m-4-4 4 4-4 4m5 4H4m4-4-4 4 4 4',
  settings: 'm10 3-.8 2.6-2 .9-2.6-.7-2 3.4 1.9 1.9v2l-1.9 1.9 2 3.4 2.6-.7 2 .9.8 2.4h4l.8-2.4 2-.9 2.6.7 2-3.4-1.9-1.9v-2l1.9-1.9-2-3.4-2.6.7-2-.9L14 3zm2 6a3 3 0 1 1 0 6 3 3 0 0 1 0-6z',
  car: 'M4 17v3m16-3v3M5 10l2-5h10l2 5m-15 0h16l1 7H3zm3 3h2m6 0h2',
  food: 'M4 3v6a3 3 0 0 0 6 0V3M7 3v18m13 0V3c-3 1-5 4-5 9h5',
  shop: 'M5 8h14l2 13H3zm4 0V6a3 3 0 0 1 6 0v2',
  spark: 'M12 2c1 6 4 9 10 10-6 1-9 4-10 10-1-6-4-9-10-10 6-1 9-4 10-10z',
  list: 'M8 6h13M8 12h13M8 18h13M3 6h1m-1 6h1m-1 6h1', pie: 'M12 3v9h9A9 9 0 0 0 12 3zM21 15a9 9 0 1 1-12-12', heart: 'M20 5c-3-3-7-1-8 2-1-3-5-5-8-2-5 5 2 11 8 15 6-4 13-10 8-15z', clock: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zm0 4v5l3 2',
  sun: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 2v3m0 14v3M2 12h3m14 0h3M5 5l2 2m10 10 2 2M5 19l2-2M17 7l2-2', cloud: 'M6 18a4 4 0 0 1-1-8 7 7 0 0 1 13-1 4.5 4.5 0 0 1 0 9z', rain: 'M6 15a4 4 0 0 1-1-8 7 7 0 0 1 13-1 4.5 4.5 0 0 1 0 9zM8 18l-1 3m6-3-1 3m6-3-1 3', moon: 'M20 15a8.5 8.5 0 0 1-11-11 9 9 0 1 0 11 11z', info: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zm0 8v5m0-8h.01',
  plus: 'M12 5v14M5 12h14', check: 'm5 12 4 4 10-10',
  arrow: 'm9 6 6 6-6 6', close: 'm6 6 12 12M18 6 6 18',
};
/* Lucide SVGs (https://lucide.dev), revision bc3f40176b3c9a1a1a926652a1c4de414d8d6356.
ISC License

Copyright (c) 2026 Lucide Icons and Contributors

Permission to use, copy, modify, and/or distribute this software for any
purpose with or without fee is hereby granted, provided that the above
copyright notice and this permission notice appear in all copies.

THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES
WITH REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF
MERCHANTABILITY AND FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR
ANY SPECIAL, DIRECT, INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES
WHATSOEVER RESULTING FROM LOSS OF USE, DATA OR PROFITS, WHETHER IN AN
ACTION OF CONTRACT, NEGLIGENCE OR OTHER TORTIOUS ACTION, ARISING OUT OF
OR IN CONNECTION WITH THE USE OR PERFORMANCE OF THIS SOFTWARE.

The MIT License (MIT) (for shopping-bag, derived from Feather)

Copyright (c) 2013-present Cole Bemis

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
*/
const lucideIcons = {
  'shopping-bag': '<path d="M16 10a4 4 0 0 1-8 0" /><path d="M3.103 6.034h17.794" /><path d="M3.4 5.467a2 2 0 0 0-.4 1.2V20a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6.667a2 2 0 0 0-.4-1.2l-2-2.667A2 2 0 0 0 17 2H7a2 2 0 0 0-1.6.8z" />',
  'landmark': '<path d="M10 18v-7" /><path d="M11.119 2.205a2 2 0 0 1 1.762 0l7.84 3.846A.5.5 0 0 1 20.5 7h-17a.5.5 0 0 1-.22-.949z" /><path d="M14 18v-7" /><path d="M18 18v-7" /><path d="M3 22h18" /><path d="M6 18v-7" />',
  'utensils': '<path d="M3 2v7c0 1.1.9 2 2 2h4a2 2 0 0 0 2-2V2" /><path d="M7 2v20" /><path d="M21 15V2a5 5 0 0 0-5 5v6c0 1.1.9 2 2 2zm0 0v7" />',
  'coffee': '<path d="M10 2v2" /><path d="M14 2v2" /><path d="M16 8a1 1 0 0 1 1 1v8a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4V9a1 1 0 0 1 1-1h14a4 4 0 1 1 0 8h-1" /><path d="M6 2v2" />',
  'binoculars': '<path d="M10 10h4" /><path d="M19 7V4a1 1 0 0 0-1-1h-2a1 1 0 0 0-1 1v3" /><path d="M20 21a2 2 0 0 0 2-2v-3.851c0-1.39-2-2.962-2-4.829V8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v11a2 2 0 0 0 2 2z" /><path d="M22 16H2" /><path d="M4 21a2 2 0 0 1-2-2v-3.851c0-1.39 2-2.962 2-4.829V8a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v11a2 2 0 0 1-2 2z" /><path d="M9 7V4a1 1 0 0 0-1-1H6a1 1 0 0 0-1 1v3" />',
  'tree-palm': '<path d="M13 8c0-2.76-2.46-5-5.5-5S2 5.24 2 8h2l1-1 1 1h4" /><path d="M13 7.14A5.82 5.82 0 0 1 16.5 6c3.04 0 5.5 2.24 5.5 5h-3l-1-1-1 1h-3" /><path d="M5.89 9.71c-2.15 2.15-2.3 5.47-.35 7.43l4.24-4.25.7-.7.71-.71 2.12-2.12c-1.95-1.96-5.27-1.8-7.42.35" /><path d="M11 15.5c.5 2.5-.17 4.5-1 6.5h4c2-5.5-.5-12-1-14" />',
  'palette': '<path d="M12 22a1 1 0 0 1 0-20 10 9 0 0 1 10 9 5 5 0 0 1-5 5h-2.25a1.75 1.75 0 0 0-1.4 2.8l.3.4a1.75 1.75 0 0 1-1.4 2.8z" /><circle cx="13.5" cy="6.5" r=".5" fill="currentColor" /><circle cx="17.5" cy="10.5" r=".5" fill="currentColor" /><circle cx="6.5" cy="12.5" r=".5" fill="currentColor" /><circle cx="8.5" cy="7.5" r=".5" fill="currentColor" />',
  'ferris-wheel': '<circle cx="12" cy="12" r="2" /><path d="M12 2v4" /><path d="m6.8 15-3.5 2" /><path d="m20.7 7-3.5 2" /><path d="M6.8 9 3.3 7" /><path d="m20.7 17-3.5-2" /><path d="m9 22 3-8 3 8" /><path d="M8 22h8" /><path d="M18 18.7a9 9 0 1 0-12 0" />',
  'trees': '<path d="M10 10v.2A3 3 0 0 1 8.9 16H5a3 3 0 0 1-1-5.8V10a3 3 0 0 1 6 0" /><path d="M7 16v6" /><path d="M13 19v3" /><path d="M12 19h8.3a1 1 0 0 0 .7-1.7L18 14h.3a1 1 0 0 0 .7-1.7L16 9h.2a1 1 0 0 0 .8-1.7L13 3l-1.4 1.5" />',
  'camera': '<path d="M13.997 4a2 2 0 0 1 1.76 1.05l.486.9A2 2 0 0 0 18.003 7H20a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2h1.997a2 2 0 0 0 1.759-1.048l.489-.904A2 2 0 0 1 10.004 4z" /><circle cx="12" cy="13" r="3" />',
  'train-front': '<path d="M8 3.1V7a4 4 0 0 0 8 0V3.1" /><path d="m9 15-1-1" /><path d="m15 15 1-1" /><path d="M9 19c-2.8 0-5-2.2-5-5v-4a8 8 0 0 1 16 0v4c0 2.8-2.2 5-5 5Z" /><path d="m8 19-2 3" /><path d="m16 19 2 3" />',
  'sparkles': '<path d="M11.017 2.814a1 1 0 0 1 1.966 0l1.051 5.558a2 2 0 0 0 1.594 1.594l5.558 1.051a1 1 0 0 1 0 1.966l-5.558 1.051a2 2 0 0 0-1.594 1.594l-1.051 5.558a1 1 0 0 1-1.966 0l-1.051-5.558a2 2 0 0 0-1.594-1.594l-5.558-1.051a1 1 0 0 1 0-1.966l5.558-1.051a2 2 0 0 0 1.594-1.594z" /><path d="M20 2v4" /><path d="M22 4h-4" /><circle cx="4" cy="20" r="2" />',
  'bed-double': '<path d="M2 20v-8a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v8" /><path d="M4 10V6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v4" /><path d="M12 4v6" /><path d="M2 18h20" />',
  'heart': '<path d="M2 9.5a5.5 5.5 0 0 1 9.591-3.676.56.56 0 0 0 .818 0A5.49 5.49 0 0 1 22 9.5c0 2.29-1.5 4-3 5.5l-5.492 5.313a2 2 0 0 1-3 .019L5 15c-1.5-1.5-3-3.2-3-5.5" />',
  'map-pin': '<path d="M20 10c0 4.993-5.539 10.193-7.399 11.799a1 1 0 0 1-1.202 0C9.539 20.193 4 14.993 4 10a8 8 0 0 1 16 0" /><circle cx="12" cy="10" r="3" />',
};
const icon = name => `<svg class="ui-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"
  stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${lucideIcons[name] || `<path d="${iconPaths[name] || iconPaths.spark}"/>`}</svg>`;
const categoryVisual = {
  Проживание: ['bed', 'peach'], Перелёт: ['plane', 'lilac'], Транспорт: ['car', 'mint'],
  Еда: ['food', 'pink'], Развлечения: ['spark', 'yellow'], Покупки: ['shop', 'peach'], Другое: ['spark', 'blue'],
};
const iconBadge = (name, tone = 'lilac') => `<span class="icon-badge tone-${tone}">${icon(name)}</span>`;
const labels = { expenses: 'Расход', transfers: 'Перевод', route: 'Событие', bookings: 'Бронирование', wish: 'Место' };
const kinds = ['Отель', 'Авиабилет', 'Трансфер', 'Экскурсия', 'Другое'];
const bookingCategory = { Отель: 'Проживание', Авиабилет: 'Перелёт', Трансфер: 'Транспорт', Экскурсия: 'Развлечения', Другое: 'Другое' };
const format = new Intl.NumberFormat('ru-RU', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
const displayDate = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long', weekday: 'short', timeZone: 'UTC' });
let state;
let edit;
let section = 'days';
let selectedDay = '';
let foodOnly = false;
let expenseMode = 'all';
let expenseView = 'list';
let categoryPerson = 'all';
let expandedCategory = '';
let toastTimer;
let writes = 0;
let inviteLink = '';
let mapView;
let pointPicker;
let activePin = '';
let mapFilter = 'all';
let mapPresentation = 'map';
try { if (localStorage.getItem('dubai-together-map-view:'+appRoot.pathname)==='list') mapPresentation='list'; } catch {}
let placeExpanded = false;
function setMapPresentation(mode) {
  mapPresentation=mode;
  try { localStorage.setItem('dubai-together-map-view:'+appRoot.pathname,mode); } catch {}
}
let mapCamera;
let placeResults=[];
let assistantHistory=[];
let mapPreview=null;
let assistantBatch=null;
let assistantRecentPlaces=[];
let assistantRequest, assistantResult, assistantFailure;
let assistantText = '';
const escape = value => String(value ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
const money = (value, currency = 'AED') => `${format.format(value)} ${currency}`;
const displayCurrencyKey = 'dubai-together-display-currency:' + appRoot.pathname;
function displayCurrency(){try{const c=localStorage.getItem(displayCurrencyKey);if(currencies.includes(c))return c;}catch{}return 'AED';}
const fils = value => {const c=displayCurrency(), rate=trip()?.settings.rates[c];return rate ? money(value / 100 / rate,c) : 'Курс недоступен';};
function currencySwitch(){return `<div class="currency-switch" aria-label="Валюта отображения">${currencies.map(c=>`<button type="button" class="chip" data-action="display-currency" data-mode="${c}" aria-pressed="${displayCurrency()===c}">${c}</button>`).join('')}</div>`;}
function ratePayload(data){const a=Number(data?.rates?.AED),r=Number(data?.rates?.RUB),stamp=Number(data?.time_last_update_unix);if(data?.result!=='success'||data.base_code!=='USD'||!(a>0&&a<=1000&&r>0&&a/r>=.000001&&a/r<=1000)||!Number.isFinite(stamp)||stamp<=0)throw Error('Не удалось получить корректный курс');return {rates:{AED:1,USD:a,RUB:a/r},ratesUpdatedAt:new Date(stamp*1000).toISOString(),ratesMode:'auto'};}
const converterCacheKey = 'dubai-together-online-rates:' + appRoot.pathname;
const converterModeKey = converterCacheKey + ':mode';
const quoteLifetime = 24 * 60 * 60 * 1000;
const quoteRetryDelay = 5 * 60 * 1000;
let cachedQuote, quoteRequest, quoteError = '', lastQuoteAttempt = 0;
let manualConverter = false;
try {
  const saved = JSON.parse(localStorage.getItem(converterCacheKey) || 'null');
  if (saved && Number.isFinite(saved.fetchedAt) && saved.fetchedAt <= Date.now()) {
    cachedQuote = { ...ratePayload(saved.response), fetchedAt: saved.fetchedAt };
  }
  manualConverter = localStorage.getItem(converterModeKey) === 'manual';
} catch { /* The converter can still use the trip's saved rates. */ }

function fetchOnlineQuote(force = false) {
  if (quoteRequest) return quoteRequest;
  if (!navigator.onLine) return Promise.resolve(null);
  if (!force && cachedQuote && Date.now() - cachedQuote.fetchedAt < quoteLifetime) return Promise.resolve(cachedQuote);
  if (!force && Date.now() - lastQuoteAttempt < quoteRetryDelay) return Promise.resolve(null);
  lastQuoteAttempt = Date.now();
  quoteRequest = (async () => {
    try {
      const result = await fetch('https://open.er-api.com/v6/latest/USD', { signal: AbortSignal.timeout(12000) });
      if (!result.ok) throw Error('Сервис курсов недоступен');
      const payload = await result.json();
      const quote = ratePayload(payload);
      const response = { result: payload.result, base_code: payload.base_code,
        rates: { AED: payload.rates.AED, RUB: payload.rates.RUB }, time_last_update_unix: payload.time_last_update_unix };
      cachedQuote = { ...quote, fetchedAt: Date.now() };
      try { localStorage.setItem(converterCacheKey, JSON.stringify({ response, fetchedAt: cachedQuote.fetchedAt })); } catch {}
      quoteError = '';
      return cachedQuote;
    } catch (error) {
      quoteError = 'Сервис курсов недоступен';
      throw Error(quoteError, { cause: error });
    } finally { quoteRequest = null; paintConverter(); }
  })();
  return quoteRequest;
}

let ratesPending = false;
async function refreshRates(force = false) {
  if (!state?.trip || ratesPending || document.hidden || !navigator.onLine) return false;
  const settings = trip().settings;
  if (!force && (settings.ratesMode !== 'auto' || Date.now() - Date.parse(settings.ratesUpdatedAt || 0) < quoteLifetime || dialog.open || writes)) return false;
  ratesPending = true;
  const initialSession = readSession(), initialRates = structuredClone(settings.rates), initialMode = settings.ratesMode;
  try {
    const quote = await fetchOnlineQuote(force);
    if (!quote || !state?.trip || readSession() !== initialSession || (!force && trip().settings.ratesMode !== 'auto')) return false;
    const { rates, ratesUpdatedAt, ratesMode } = quote;
    if (!force && settings.ratesUpdatedAt === ratesUpdatedAt) return false;
    await changeTrip(next => {
      if (!equal(next.settings.rates, initialRates) || next.settings.ratesMode !== initialMode) throw Error('Курсы уже изменились. Повторите обновление.');
      Object.assign(next.settings, { rates, ratesUpdatedAt, ratesMode });
    });
    return true;
  } finally { ratesPending = false; }
}
function rateSummary(){const r=trip().settings.rates;return [r.RUB>0?'1 AED ≈ '+money(1/r.RUB,'RUB'):'',r.USD>0?'1 USD ≈ '+money(r.USD,'AED'):''].filter(Boolean).join(' · ')||'Курсы не заданы';}
const day = value => value ? displayDate.format(new Date(value + 'T00:00:00Z')) : '';
const today = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Dubai' }).format(new Date());
const trip = () => state.trip;
const pages = new Set([...tabs.map(([id]) => id), 'profile', 'map', 'bookings']);
const page = () => { const name = location.hash.slice(1).split('/')[0]; return pages.has(name) ? name : 'home'; };
const button = (label, action, style = '', data = '') => `<button type="button" class="btn ${style}" data-action="${action}" ${data}>${escape(label)}</button>`;
const actionData = (type, id = '') => `data-type="${type}" data-id="${id}"`;
const safeHttp = value => { try { return ['http:', 'https:'].includes(new URL(value).protocol) ? value : ''; } catch { return ''; } };
const external = (url, label) => safeHttp(url) ? `<a href="${escape(url)}" target="_blank" rel="noopener noreferrer">${escape(label)}</a>` : '';
function navigationTargets(point, address = '') {
  if (validLocation(point)) {
    const coords = `${point.lat},${point.lng}`;
    return { native: `yandexnavi://build_route_on_map?lat_to=${encodeURIComponent(point.lat)}&lon_to=${encodeURIComponent(point.lng)}`,
      web: `https://yandex.ru/maps/?mode=routes&rtext=${encodeURIComponent('~'+coords)}&rtt=auto` };
  }
  const query = String(address || '').trim();
  return query ? { native: '', web: 'https://yandex.ru/maps/?text='+encodeURIComponent(query) } : null;
}
function navigatorButton(point, address = '') {
  const target = navigationTargets(point, address);
  return target ? `<a class="btn subtle navigator-button" href="${escape(target.web)}"${target.native ? ` data-navigator="${escape(target.native)}"` : ''} target="_blank" rel="noopener noreferrer">${icon('navigation')}<span>В навигаторе</span></a>` : '';
}
// Launch only on an explicit tap. A hidden page means the OS took over;
// otherwise offer the HTTPS route after a short grace period.
document.addEventListener('click', event => {
  const link = event.target.closest('a[data-navigator]');
  if (!link || event.defaultPrevented || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || event.button !== 0) return;
  if (!/Android|iPhone|iPad|iPod/i.test(navigator.userAgent) && !(navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) return;
  event.preventDefault();
  let timer;
  const cleanup = () => { clearTimeout(timer); document.removeEventListener('visibilitychange', hidden); window.removeEventListener('pagehide', cleanup); };
  const hidden = () => { if (document.hidden) cleanup(); };
  document.addEventListener('visibilitychange', hidden);
  window.addEventListener('pagehide', cleanup, { once:true });
  timer = setTimeout(() => { cleanup(); if (!document.hidden) window.location.assign(link.href); }, 2000);
  try { window.location.assign(link.dataset.navigator); } catch { cleanup(); window.location.assign(link.href); }
});
const placePhoto = item => validPlacePhoto(item?.photo) ? `<figure class="place-photo"><img src="${escape(item.photo.url)}" alt="${escape(item.title||'Место')}" loading="lazy" referrerpolicy="no-referrer">${photoCredit(item.photo)}</figure>` : '';
const photoCredit = photo => `<figcaption>${escape(photo.artist)} · ${external(photo.licenseUrl,photo.license)||escape(photo.license)} · ${external(photo.source,'Wikimedia Commons')}</figcaption>`;
const isImageFile=f=>/\.(?:jpe?g|png|webp|heic|heif)$/i.test(f?.name||'');
function recordPhoto(item) {
  const files = (item?.files || []).filter(isImageFile).reverse();
  if (!files.length) return placePhoto(item);
  return `<figure class="place-photo attached-photo">
    <img data-photo-ids="${escape(JSON.stringify(files.map(file => file.id)))}" alt="${escape(item.title || 'Фото')}" hidden>
    <div class="photo-fallback"><span class="meta" role="status">Загружаем фото…</span>
      <button type="button" class="btn subtle" data-action="photo-retry" hidden>Повторить загрузку</button></div>
    ${item.photo?.stored && validPlacePhoto(item.photo) ? photoCredit(item.photo) : ''}
    ${validPlacePhoto(item.photo) ? `<div class="photo-source-fallback" hidden>${placePhoto(item)}</div>` : ''}
  </figure>`;
}

async function normalizePhotoBlob(blob) {
  const head = new Uint8Array(await blob.slice(0, 16).arrayBuffer());
  const signature = (a,b) => String.fromCharCode(...head.slice(a,b));
  const mime = head[0] === 255 && head[1] === 216 ? 'image/jpeg'
    : head[0] === 137 && signature(1,4) === 'PNG' ? 'image/png'
    : signature(0,4) === 'RIFF' && signature(8,12) === 'WEBP' ? 'image/webp'
    : signature(4,8) === 'ftyp' ? (/avif|avis/.test(signature(8,16)) ? 'image/avif' : 'image/heic') : '';
  if (mime) return blob.type === mime ? blob : new Blob([blob], { type: mime });

  // Older exports may contain the textual representation, rather than decoded bytes.
  let text = (await blob.text()).trim();
  if (text.startsWith('"') && text.endsWith('"')) {
    try { text = JSON.parse(text); } catch { text = ''; }
  }
  if (typeof text === 'string') {
    text = text.replace(/^data:image\/[\w.+-]+;base64,/i,'').replace(/\s/g,'');
    if (/^\\x(?:[\da-f]{2}){8,}$/i.test(text)) {
      return normalizePhotoBlob(new Blob([Uint8Array.from(text.slice(2).match(/.{2}/g), pair => parseInt(pair,16))]));
    }
    if (text.length > 32 && /^[A-Za-z0-9+/_-]+={0,2}$/.test(text)) {
      try {
        const bytes = Uint8Array.from(atob(text.replace(/-/g,'+').replace(/_/g,'/')), ch => ch.charCodeAt(0));
        if (bytes.length < blob.size) return normalizePhotoBlob(new Blob([bytes]));
      } catch { /* Report the invalid payload below. */ }
    }
  }
  throw Error('Файл не является читаемым фото');
}

async function withPhotoTimeout(processPhoto) {
  let timer;
  const limit = new Promise((_,reject)=>{
    timer=setTimeout(()=>reject(Error('Фото обрабатывается слишком долго. Попробуй файл меньшего размера.')),8000);
  });
  try { return await Promise.race([processPhoto(),limit]); }
  finally { clearTimeout(timer); }
}

async function downloadPlacePhoto(photo) {
  const maxBytes = maxAttachmentMb*1024*1024;
  const response = await fetch(photo.url, {credentials:'omit', redirect:'error',
    referrerPolicy:'no-referrer',signal:AbortSignal.timeout(7000)});
  const type = response.headers.get('content-type')?.split(';')[0];
  const extensions = {'image/jpeg':'jpg','image/png':'png','image/webp':'webp'};
  if (!response.ok || !extensions[type] || !response.body || Number(response.headers.get('content-length'))>maxBytes) return null;
  const reader = response.body.getReader();
  const chunks = [];
  let size = 0;
  try {
    for (;;) {
      const {done,value} = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size>maxBytes) { await reader.cancel(); return null; }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  const blob = await normalizePhotoBlob(new Blob(chunks,{type}));
  if (blob.type!==type) return null;
  const url = URL.createObjectURL(blob);
  try {
    const image = new Image();
    image.src = url;
    await withPhotoTimeout(()=>image.decode());
  } finally { image.removeAttribute('src'); URL.revokeObjectURL(url); }
  return new File([blob],'Wikimedia Commons.'+extensions[type],{type});
}

let photoUrls = new Map();
const placeThumbnails = new Map();
const thumbnailObserver = typeof IntersectionObserver === 'function' ? new IntersectionObserver(entries => {
  for (const {target, isIntersecting} of entries) if (isIntersecting) {
    thumbnailObserver.unobserve(target);
    void showPlaceThumbnail(target.querySelector('img[data-thumbnail-ids]'));
  }
}, { rootMargin:'65px' }) : null;

async function showPlaceThumbnail(img) {
  if (!img?.isConnected) return;
  const ids = JSON.parse(img.dataset.thumbnailIds);
  for (const id of ids) {
    if (!placeThumbnails.has(id)) {
      placeThumbnails.set(id, (async () => {
        const original = new Image();
        original.src = await photoUrl(id);
        await withPhotoTimeout(()=>original.decode());
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = 112;
        const size = Math.min(original.naturalWidth,original.naturalHeight);
        canvas.getContext('2d').drawImage(original,(original.naturalWidth-size)/2,(original.naturalHeight-size)/2,size,size,0,0,112,112);
        const thumb = await new Promise(resolve => canvas.toBlob(resolve,'image/jpeg',.80));
        if (!thumb) throw Error('Миниатюра недоступна');
        return URL.createObjectURL(thumb);
      })().catch(error => { placeThumbnails.delete(id); throw error; }));
    }
    try {
      const url = await placeThumbnails.get(id);
      if (!img.isConnected) return;
      img.src = url;
      await withPhotoTimeout(()=>img.decode());
      img.hidden = false;
      img.parentElement.classList.add('has-thumbnail');
      return;
    } catch { /* Keep the category icon if no original is available. */ }
  }
}

function hydratePlaceThumbnails(root) {
  for (const img of root.querySelectorAll('.map-remote-thumbnail')) {
    const reveal=()=>{img.hidden=!(img.complete&&img.naturalWidth>0);};
    img.addEventListener('load',reveal,{once:true});img.addEventListener('error',reveal,{once:true});reveal();
  }
  for (const img of root.querySelectorAll('img[data-thumbnail-ids]')) {
    if (thumbnailObserver) thumbnailObserver.observe(img.parentElement);
    else void showPlaceThumbnail(img);
  }
}
let photoPending = new Map();
function clearPhotoUrls() {
  for (const url of photoUrls.values()) URL.revokeObjectURL(url);
  photoUrls.clear();
  photoPending.clear();
  for (const thumbnail of placeThumbnails.values()) thumbnail.then(URL.revokeObjectURL, () => {});
  placeThumbnails.clear();
  thumbnailObserver?.disconnect();
}

async function photoUrl(id) {
  if (photoUrls.has(id)) return photoUrls.get(id);
  if (photoPending.has(id)) return photoPending.get(id);
  const session = readSession();
  const promise = (async () => {
    let blob;
    const queued = offlineDoc?.uploads?.find(file => file.id === id)?.blob;
    const cached = offlineDoc?.fileCache?.find(file => file.id === id)?.blob;
    if (queued) blob = await normalizePhotoBlob(queued);
    if (!blob && cached) blob = await normalizePhotoBlob(cached).catch(() => undefined);
    if (!blob) {
      blob = await normalizePhotoBlob(await (await apiFetch('attachments/' + id)).blob());
      if (offlineDoc && offlineKey) {
        const fetched = blob;
        await locked(async () => {
          if (offlineDoc && readSession() === session) await persistOffline({
            ...offlineDoc, fileCache: [...(offlineDoc.fileCache || []).filter(file => file.id !== id), { id, blob: fetched }],
          });
        }).catch(() => {});
      }
    }
    if (readSession() !== session) throw Error('Сессия изменена');
    const url = URL.createObjectURL(blob);
    photoUrls.set(id,url);
    return url;
  })().finally(() => { if (photoPending.get(id) === promise) photoPending.delete(id); });
  photoPending.set(id,promise);
  return promise;
}

async function hydratePhoto(img) {
  if (img.dataset.loading) return;
  img.dataset.loading = '1';
  const fallback = img.nextElementSibling;
  const message = fallback.querySelector('[role=status]');
  const retry = fallback.querySelector('button');
  const source = img.parentElement.querySelector('.photo-source-fallback');
  retry.hidden = true;
  message.textContent = 'Загружаем фото…';
  let missing = true;
  for (const id of JSON.parse(img.dataset.photoIds)) {
    try {
      const url = await photoUrl(id);
      if (!img.isConnected) return;
      img.src = url;
      await withPhotoTimeout(()=>img.decode());
      img.hidden = false;
      delete img.dataset.photoError;
      fallback.hidden = true;
      if (source) source.hidden = true;
      return;
    } catch (error) { missing &&= error.status === 404; }
  }
  if (!img.isConnected) return;
  delete img.dataset.loading;
  img.dataset.photoError = 'true';
  img.hidden = true;
  img.removeAttribute('src');
  if (source) source.hidden = false;
  message.textContent = !navigator.onLine ? 'Фото ещё не скачано на это устройство'
    : missing ? 'Исходного вложения нет на сервере' : 'Фото не удалось загрузить';
  retry.hidden = missing && navigator.onLine;
}

function hydratePhotos(root) {
  for (const img of root.querySelectorAll('img[data-photo-ids]')) void hydratePhoto(img);
}
const fileLinks = files => files?.length ? `<div class="files">${files.map(file => cloud
  ? `<button type="button" class="file-link" data-action="download" data-id="${escape(file.id)}" data-name="${escape(file.name)}">${escape(file.name)}</button>`
  : `<a href="/api/attachments/${escape(file.id)}">${escape(file.name)}</a>`).join('')}</div>` : '';
const note = item => item.note ? `<p class="detail">${escape(item.note)}</p>` : '';
const sorted = items => [...items].sort((a, b) => ((a.date || '9999') + (a.time || '99')).localeCompare((b.date || '9999') + (b.time || '99')));
const totalPrice = item => item.price == null ? 'Цена уточняется' : item.price === 0 ? 'Бесплатно' : money(item.price);
const research = query => 'https://www.google.com/search?q=' + encodeURIComponent(query);
const maps = query => 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(query);
const locationOf = item => validLocation(item.location) ? item.location : locationFromLink(item.mapUrl || item.link);
const mapLink = (type, item) => (locationOf(item)||(type==='expenses'&&item.routeId&&locationOf(trip().route.find(x=>x.id===item.routeId)||{})))
  ? button('На карте', 'map-show', 'subtle', actionData(type, item.id))
  : button('Отметить на карте', 'map-edit', 'subtle', actionData(type, item.id));
const rowButton = (item, type, content) => `<button type="button" class="record-row" data-action="record"
  ${actionData(type, item.id)}>${content}<span class="row-arrow">${icon('arrow')}</span></button>`;

function readableError(value){
  const text=String(value||'');if(!/[РС][\u0400-\u045f\u00a0-\u00bf]/u.test(text))return text;
  try{const decoder=new TextDecoder('windows-1251'), reverse=new Map();for(let i=0;i<256;i++)reverse.set(decoder.decode(Uint8Array.of(i)),i);const bytes=Uint8Array.from([...text].map(c=>{if(!reverse.has(c))throw Error();return reverse.get(c);}));const fixed=new TextDecoder('utf-8',{fatal:true}).decode(bytes);return fixed;}catch{return text;}
}
async function apiFetch(path, method = 'GET', value) {
  const headers = method === 'GET' ? {} : { 'X-Dubai-Request': '1' };
  const url = cloud ? new URL(cloudFunctionUrl) : new URL('/api/' + path, appRoot);
  if (cloud) {
    if (url.protocol !== 'https:') throw new Error('В настройках нужен HTTPS-адрес облачной функции.');
    url.searchParams.set('route', path);
    const token = readSession();
    if (token) headers['X-Dubai-Session'] = token;
  }
  let body;
  if (value instanceof File) {
    headers['Content-Type'] = value.type;
    headers['X-File-Name'] = encodeURIComponent(value.name);
    body = value;
  } else if (value !== undefined) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(value);
  }
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), ['session','trip'].includes(path) ? 8000 : 65000);
  let response;
  try {
    response = await fetch(url, { method, headers, body, credentials: cloud ? 'omit' : 'same-origin', cache: 'no-store', signal:controller.signal });
  } catch (error) {
    throw Error(!navigator.onLine ? 'Нет интернета'
      : error.name === 'AbortError' ? 'Сервер не ответил вовремя' : 'Нет связи с сервером', { cause: error });
  } finally { clearTimeout(timeout); }
  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    const messages = { 413: 'Файл превышает лимит сервера.', 504: 'Сервер не успел обработать запрос.' };
    throw Object.assign(new Error(`${readableError(data.error) || messages[response.status] || 'Сервер не смог обработать запрос.'} (HTTP ${response.status})`),
      { status: response.status, data });
  }
  return response;
}

async function api(path, method, value) {
  const data = await (await apiFetch(path, method, value)).json();
  if (cloud && data.token) {
    storeSession(data.token);
    delete data.token;
  }
  return data;
}

// Offline First: store a server baseline and the latest local draft atomically.
const collections = ['expenses','transfers','route','bookings','wish'];
const canonical = x => Array.isArray(x)?x.map(canonical):x&&typeof x==='object'?Object.fromEntries(Object.keys(x).sort().map(k=>[k,canonical(x[k])])):x;
const equal = (a,b) => JSON.stringify(canonical(a)) === JSON.stringify(canonical(b));
let offlineKey = '', offlineDoc = null, offlineDB, offlineError = '', syncBusy = false, syncTask = null;
let localQueue = Promise.resolve();
let recovery=null;
function locked(fn) { const result = localQueue.then(fn); localQueue = result.catch(() => {}); return result; }
function openOfflineDB() {
  if (!offlineDB) offlineDB = new Promise((resolve,reject) => {
    const request = indexedDB.open('dubai-together-offline',1);
    request.onupgradeneeded = () => request.result.createObjectStore('trips');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  return offlineDB;
}
async function offlineStorage(mode, value, key=offlineKey) {
  const db = await openOfflineDB();
  return new Promise((resolve,reject) => {
    const tx = db.transaction('trips', mode === 'get' ? 'readonly' : 'readwrite');
    const store = tx.objectStore('trips');
    const req = mode === 'get' ? store.get(key) : mode === 'delete' ? store.delete(key) : store.put(value,key);
    tx.oncomplete = () => resolve(req.result);
    tx.onerror = tx.onabort = () => reject(tx.error || new Error('Локальное хранилище недоступно.'));
  });
}
async function initOffline() {
  offlineDoc = null; offlineKey = ''; offlineError = '';
  const token = cloud && readSession();
  if (!token) return;
  try {
    const bytes = await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token));
    offlineKey = appRoot.pathname + ':' + [...new Uint8Array(bytes)].map(x=>x.toString(16).padStart(2,'0')).join('');
    const cached = await offlineStorage('get');
    if (cached?.base?.trip && validTrip(cached.local) && validTrip(cached.base.trip)) offlineDoc = cached;
  } catch { offlineKey = ''; offlineError = 'Локальное хранилище недоступно'; }
}
const pendingOffline = () => !!offlineDoc && !equal(offlineDoc.base.trip,offlineDoc.local);
const referencedFiles = t => new Set(collections.flatMap(k=>t[k].flatMap(r=>r.files.map(f=>f.id))));
async function persistOffline(doc) {
  const refs=referencedFiles(doc.local);
  const cache=(doc.fileCache??offlineDoc?.fileCache??[]).filter(f=>refs.has(f.id));
  let bytes=0;const kept=cache.slice().reverse().filter(f=>{bytes+=f.blob.size;return bytes<=48*1024*1024;}).reverse();
  doc={...doc,fileCache:kept,uploads:(doc.uploads??offlineDoc?.uploads??[]).filter(f=>refs.has(f.id))};
  await offlineStorage('put',doc);
  offlineDoc = doc;
}
function showLocal() { state = { ...offlineDoc.base, trip: structuredClone(offlineDoc.local) }; }
function mergeTrips(base, mine, remote, prefer = 'local') {
  const conflicts = [];
  function pick(b,l,r,path,deep=false) {
    if (equal(l,b)) return r;
    if (equal(r,b) || equal(l,r)) return l;
    if (deep && b && l && r && [b,l,r].every(x=>typeof x==='object'&&!Array.isArray(x))) {
      const out = Object.create(null);
      for (const k of new Set([...Object.keys(b),...Object.keys(l),...Object.keys(r)])) {
        const v=pick(b[k],l[k],r[k],path+'.'+k,true); if(v!==undefined) out[k]=v;
      }
      return out;
    }
    if (deep && [b,l,r].every(x=>Array.isArray(x)&&x.length===2) && /\.(reviews|names|personal)$/.test(path)) {
      return [0,1].map(i=>pick(b[i],l[i],r[i],path+'.'+i,true));
    }
    conflicts.push(path); return prefer === 'server' ? r : l;
  }
  const normalizedSettings=t=>({...t.settings,avatars:t.settings.avatars||{},checklist:t.settings.checklist||{}});
  const result = {...remote,settings:pick(normalizedSettings(base),normalizedSettings(mine),normalizedSettings(remote),'settings',true)};
  for(const k of ['avatars','checklist'])if(!base.settings[k]&&!mine.settings[k]&&!remote.settings[k])delete result.settings[k];
  for(const type of collections) {
    const [b,l,r]=[base,mine,remote].map(t=>new Map(t[type].map(x=>[x.id,x])));
    result[type]=[];
    for(const id of new Set([...r.keys(),...l.keys(),...b.keys()])) {
      const bv=b.get(id),lv=l.get(id),rv=r.get(id);
      // Financial records are atomic: don't combine an amount from one edit with a rate from another.
      let value;
      if(type==='wish' && bv && lv && rv) {
        const strip=x=>Object.fromEntries(Object.entries(x).filter(([k])=>k!=='reviews'));
        value=pick(strip(bv),strip(lv),strip(rv),type+': '+(lv.title||id));
        value={...value,reviews:pick(bv.reviews||[null,null],lv.reviews||[null,null],rv.reviews||[null,null],type+'.reviews',true)};
      } else value=pick(bv,lv,rv,type+': '+(lv?.title||rv?.title||bv?.title||id));
      if(value!==undefined) result[type].push(value);
    }
  }
  for(const [type,field] of [['expenses','routeId'],['route','wishId']]) {
    const ids=result[type].filter(x=>x[field]).map(x=>type==='route' ? x[field]+':'+x.date : x[field]);
    if(new Set(ids).size!==ids.length) conflicts.push(type+': повторная связанная запись');
  }
  if(!validTrip(result)) conflicts.push('Проверьте объединённые данные');
  return {trip:result,conflicts};
}
function paintSync() {
  let el=document.querySelector('#sync-status');
  if(!state?.trip || !cloud || (navigator.onLine && !pendingOffline() && !offlineError && offlineKey)) { el?.remove(); return; }
  if(!el) { el=document.createElement('div'); el.id='sync-status'; el.className='sync-status'; app.before(el); }
  const pending=pendingOffline();
  const label=offlineError || (!navigator.onLine ? (pending?'Офлайн · изменения сохранены':'Офлайн · локальная копия') : syncBusy?'Синхронизация…':pending?'Изменения ожидают отправки':offlineKey?'Синхронизировано':'Только онлайн');
  el.dataset.status=offlineError?'error':!navigator.onLine||pending?'pending':syncBusy?'busy':'ok';
  el.innerHTML=`<span class="sync-dot"></span><span>${escape(label)}</span>${pending||offlineError?'<button type="button" data-action="sync-retry">Повторить</button>':''}${pending?'<button type="button" data-action="sync-export">Копия</button>':''}${offlineError.startsWith('Сессия истекла')?'<button type="button" data-action="sync-login">Войти снова</button>':''}${pending&&offlineError.startsWith('Конфликт')?'<button type="button" data-action="sync-server">Разрешить конфликт</button>':''}`;
}
function exportOffline() {
  if(!offlineDoc) return;
  const blob=new Blob([JSON.stringify({server:offlineDoc.base,local:offlineDoc.local},null,2)],{type:'application/json'});
  const url=URL.createObjectURL(blob), a=document.createElement('a'); a.href=url; a.download='DubaiTogether-local-backup.json'; a.click(); setTimeout(()=>URL.revokeObjectURL(url),1000);
}
async function flushUploads(key){
  while(key===offlineKey && offlineDoc?.uploads?.length){
    const pending=await locked(async()=>offlineDoc?.uploads?.[0]);
    if(!pending)return;
    const saved=await api('attachments','POST',new File([pending.blob],pending.name,{type:pending.mime}));
    await locked(async()=>{
      if(key!==offlineKey||!offlineDoc)return;
      const local=structuredClone(offlineDoc.local);
      for(const type of collections)for(const record of local[type])record.files=record.files.map(f=>f.id===pending.id?saved:f);
      await persistOffline({base:offlineDoc.base,local,uploads:offlineDoc.uploads.filter(f=>f.id!==pending.id),fileCache:[...(offlineDoc.fileCache||[]),{id:saved.id,blob:pending.blob}]});showLocal();if(!dialog.open&&!document.hidden)render();
    });
  }
}
let photoCacheTask;
function cacheSyncedPlacePhotos() {
  if (photoCacheTask || !offlineDoc || !navigator.onLine) return;
  const key = offlineKey;
  const cached = new Set((offlineDoc.fileCache||[]).map(file=>file.id));
  const ids = offlineDoc.local.wish.slice(-16).reverse().filter(place=>place.photo?.stored)
    .flatMap(place=>(place.files||[]).filter(isImageFile).slice(-1).map(file=>file.id))
    .filter(id=>!cached.has(id));
  photoCacheTask = (async()=>{
    for (const id of ids) {
      if (key!==offlineKey || !navigator.onLine) break;
      await photoUrl(id).catch(()=>{});
    }
  })().finally(()=>{photoCacheTask=undefined;});
}

function syncOffline() {
  if(syncTask) return syncTask;
  if(!offlineKey || !offlineDoc || !navigator.onLine || !state?.trip) return Promise.resolve();
  const key=offlineKey;
  syncTask=(async()=>{
    syncBusy=true; paintSync();
    try {
      // GET latest first, then compare-and-swap PUT using the existing server revision.
      await flushUploads(key);
      for(let attempt=0;attempt<3;attempt++) {
        await flushUploads(key);
        const remote=await api('trip');
        const snapshot=await locked(async()=>{
          if(key!==offlineKey||!offlineDoc||!state?.trip) return null;
          if(remote.slot!==offlineDoc.base.slot) throw new Error('Сменился аккаунт; локальная копия не отправлена.');
          if(offlineDoc.uploads?.length)return {retry:true};
          const captured=structuredClone(offlineDoc);
          const merged=mergeTrips(captured.base.trip,captured.local,remote.trip);
          if(merged.conflicts.length) throw new Error('Конфликт: '+merged.conflicts.slice(0,2).join(', ')+'. Копия сохранена.');
          return {captured,merged};
        });
        if(!snapshot) return;
        if(snapshot.retry)continue;
        let saved=remote;
        if(!equal(snapshot.merged.trip,remote.trip)) {
          try { saved=await api('trip','PUT',{rev:remote.rev,trip:snapshot.merged.trip}); }
          catch(error) { if(error.status===409) continue; throw error; }
        }
        await locked(async()=>{
          if(key!==offlineKey||!offlineDoc||!state?.trip) return;
          // Edits made while the request was in flight are preserved and remain pending.
          const latest=mergeTrips(snapshot.captured.local,offlineDoc.local,saved.trip);
          if(latest.conflicts.length) throw new Error('Конфликт новых изменений. Локальная копия сохранена.');
          await persistOffline({base:saved,local:latest.trip});
          const changed=!equal(state.trip,latest.trip)||state.rev!==saved.rev;
          showLocal(); offlineError='';
          if(changed&&!dialog.open&&!document.hidden&&!app.querySelector('#place-results:not(:empty)')&&!app.contains(document.activeElement)) render();
        });
        if(!pendingOffline()) { cacheSyncedPlacePhotos(); return; }
      }
      if(pendingOffline()) offlineError='Изменения ожидают синхронизации';
    } catch(error) {
      offlineError=error.status===401?'Сессия истекла · сохраните локальную копию':error.status||String(error.message).startsWith('Конфликт')?error.message:(error.message || 'Нет связи с сервером')+' · локальная копия';
    } finally {syncBusy=false;paintSync();}
  })().finally(()=>{syncTask=null;});
  return syncTask;
}

function notify(text) {
  toast.textContent = text;
  toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toast.hidden = true; }, 4600);
}

const displayMinor = (value, currency = displayCurrency()) => money(Math.round(value) / 100, currency);
const displayedTotal = (value, estimated) => (estimated ? '≈ ' : '') + displayMinor(value);
const missingFX = amounts => Object.keys(amounts).length > 0;
const originalTotals = amounts => Object.entries(amounts).map(([code,amount])=>displayMinor(amount,code)).join(' · ');
const exchangeWarning = amounts => missingFX(amounts)
  ? `<p class="meta">Курс недоступен · отдельно ${escape(originalTotals(amounts))}</p>` : '';
const subtotal = (value, estimated, amounts) => !value && missingFX(amounts)
  ? 'Курс недоступен' : displayedTotal(value,estimated);
const dayMoney = summary => [summary.total || !missingFX(summary.unconverted) ? displayedTotal(summary.total,summary.estimated) : '',
  missingFX(summary.unconverted) ? originalTotals(summary.unconverted)+' (курс недоступен)' : ''].filter(Boolean).join(' · ');
const debtRows = finance => currencies.filter(code => finance.debts[code]).map(currency => ({
  currency, amount: Math.abs(finance.debts[currency]), payer: finance.debts[currency] > 0 ? 1 : 0,
}));
const direction = payer => trip().settings.names[payer] + ' → ' + trip().settings.names[1-payer];
function debtEquivalent(rows) {
  const active = displayCurrency(), rates = trip().settings.rates;
  if (!rows.length || !rates[active] || rows.some(row => !rates[row.currency])) return '';
  const total = rows.reduce((sum, row) => sum + (row.payer === rows[0].payer ? 1 : -1)
    * row.amount * rates[row.currency] / rates[active], 0);
  return displayedTotal(Math.abs(total), true);
}

function settlementCard(finance) {
  const rows = debtRows(finance);
  const mixed = new Set(rows.map(row => row.payer)).size > 1;
  return panel(iconBadge('transfer', 'yellow')+'Взаиморасчёты', `
    ${rows.length ? `<ul class="settlement-balances">${rows.map(({currency, amount, payer}) => `
      <li><button type="button" class="settlement-row" data-action="edit" data-type="transfers" data-payer="${payer}" data-currency="${currency}" aria-label="Записать перевод: ${escape(direction(payer))} ${displayMinor(amount,currency)}">
        <span class="settlement-direction">${avatar(trip().settings.names[payer],payer)}<span>${escape(direction(payer))}</span>${avatar(trip().settings.names[1-payer],1-payer)}</span>
        <strong>${displayMinor(amount,currency)}</strong><span class="row-arrow">${icon('arrow')}</span></button></li>`).join('')}</ul>` : '<p>Вы рассчитались</p>'}
    ${rows.length>1 && debtEquivalent(rows) ? `<p class="meta">${mixed?'Справочная разница':'Справочный эквивалент'} · ${debtEquivalent(rows)}</p>` : ''}
    ${trip().transfers.length ? `<details><summary>История переводов</summary>${sorted(trip().transfers).reverse().map(item => expenseEntry(item, 'transfers', finance.legacyUnapplied[item.id])).join('')}</details>` : ''}`, button('Записать перевод', 'edit', 'subtle', actionData('transfers')), 'settlement', 'settlement');
}

function header(title, actions = '') {
  return `<div class="section-head"><h1>${title}</h1><div class="actions">${actions}</div></div>`;
}

function panel(title, content, action = '', extraClass = '', id = '') {
  return `<section${id ? ` id="${escape(id)}"` : ''} class="panel ${extraClass}"><div class="section-head"><h2>${title}</h2>${action}</div>${content}</section>`;
}

// User-selected photos stay on this device. No remote image requests.
function avatarKey(i) {
  const settings = trip().settings;
  return 'dubai-together-avatar-v1:' + appRoot.pathname + ':' + JSON.stringify([settings.name, settings.start, settings.names[i], i]);
}
function avatarPhoto(i) {
  try { const shared=trip().settings.avatars; const src = shared&&Object.hasOwn(shared,String(i))?shared[i]:localStorage.getItem(avatarKey(i)); return /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(src || '') ? src : ''; } catch { return ''; }
}
function avatar(name, i) {
  const src = avatarPhoto(i);
  return `<span class="person-avatar person-${i}" aria-hidden="true">${src ? `<img src="${src}" alt="">` : escape(name.trim().charAt(0).toUpperCase())}</span>`;
}
function avatarSettings() {
  return `<div class="avatar-settings">${trip().settings.names.map((name,i)=>`<div class="avatar-setting person-${i}">${avatar(name,i)}<strong>${escape(name)}</strong><label class="avatar-upload">Выбрать фото<input type="file" accept="image/*" data-avatar-slot="${i}" aria-label="Фото ${escape(name)}"></label>${avatarPhoto(i)?`<button type="button" class="btn subtle" data-action="remove-avatar" data-id="${i}">Удалить фото</button>`:''}</div>`).join('')}</div><p class="meta">Новые фото сохраняются в общей поездке. Старые локальные фото выбери повторно для синхронизации.</p>`;
}
async function saveAvatar(file, i) {
  if (!file || ![0,1].includes(i)) return;
  if (file.size > 20*1024*1024) throw new Error('Фото слишком большое (до 20 МБ).');
  const key = avatarKey(i);
  const url = URL.createObjectURL(file);
  try {
    const img = new Image(); img.src = url;
    await withPhotoTimeout(()=>img.decode());
    const size = Math.min(img.naturalWidth,img.naturalHeight);
    if (!size) throw new Error('Не удалось открыть фото.');
    const canvas = document.createElement('canvas'); canvas.width=canvas.height=256;
    canvas.getContext('2d').drawImage(img,(img.naturalWidth-size)/2,(img.naturalHeight-size)/2,size,size,0,0,256,256);
    if (!state?.trip || key !== avatarKey(i)) return;
    const photo=canvas.toDataURL('image/jpeg',.72);if(photo.length>100000)throw new Error('Фото слишком большое после сжатия.');
    await changeTrip(next=>{next.settings.avatars={...(next.settings.avatars||{}),[i]:photo};});notify('Фото сохранено');
  } finally { URL.revokeObjectURL(url); }
}

// A participant's economic share is distinct from the cash paid at checkout.
function spendingTrack(amounts, percentages, label = '') {
  return `<div class="paid-track" ${label ? `role="img" aria-label="${escape(label)}"` : 'aria-hidden="true"'}>${amounts.map((amount,i)=>amount>0
    ? `<span class="person-${i}" data-paid="${amount}">${percentages[i]>=9 ? percentages[i]+'%' : ''}</span>` : '').join('')}</div>`;
}

const daysBetween = (start, end) => Math.round((Date.parse(end) - Date.parse(start)) / 86400000);
const dayPlural = new Intl.PluralRules('ru');
const dayCount = number => `${number} ${{ one: 'день', few: 'дня', many: 'дней' }[dayPlural.select(number)]}`;
function tripDates() {
  const { start, end } = trip().settings;
  if (!start) return '';
  const short = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long', timeZone: 'UTC' });
  const first = new Date(start + 'T00:00:00Z');
  if (!end || end === start) return short.format(first);
  const last = new Date(end + 'T00:00:00Z');
  return short.formatRange ? short.formatRange(first, last) : short.format(first) + ' — ' + short.format(last);
}

function budget(finance, detailed = false, content = '') {
  const { names, personal } = trip().settings;
  const { total, shares, estimatedShares, unconverted } = finance;
  const actual = displayCurrency() === 'AED' ? finance : finances(trip(),'AED');
  const incomplete = missingFX(actual.unconverted);
  const firstPercent = total ? Math.round(shares[0] / total * 100) : 0;
  const percentages = [firstPercent, total ? 100 - firstPercent : 0];
  const trackLabel = total ? names.map((name,i)=>name+' · '+percentages[i]+'%').join(', ') : '';
  return panel(iconBadge('wallet') + (detailed ? 'Расходы поездки' : 'Бюджет поездки'), `<div class="budget-cards budget-total">
    <div>${detailed ? '<span class="meta">Фактические расходы</span>' : ''}<strong>${subtotal(total,finance.estimated,unconverted)}</strong></div>
    </div>
    ${spendingTrack(shares,percentages,trackLabel ? 'Доли расходов: '+trackLabel : '')}
    <div class="budget-people">${names.map((name,i)=>`<div class="budget-person person-${i}">
      <div class="budget-person-head">${avatar(name,i)}<span class="person-name">${escape(name)}</span>
        <strong>${total || !missingFX(unconverted) ? displayedTotal(shares[i],estimatedShares[i]) : '—'}</strong>
      </div>
      ${budgetLimit('Личный лимит',actual.shares[i],toFils(personal?.[i]||0,1),actual.estimatedShares[i],incomplete,
        {detailed, label:'Лимит '+name})}
    </div>`).join('')}</div>
    ${exchangeWarning(unconverted)}${content}`,
    detailed ? button('Лимиты','limits-settings','subtle','aria-label="Настроить личные лимиты"') : '',
    detailed ? 'budget-panel budget-detailed' : 'budget-panel');
}

// Budget progress uses actual shares in the currency in which the limits are set.
function budgetLimit(title, spent, cap, estimated, incomplete, { detailed = false, label = title } = {}) {
  if (!cap) return '';
  const limit = displayMinor(cap,'AED');
  if (incomplete) return detailed ? `<div class="budget-limit"><p class="personal-limit-caption">${title} · ${limit}</p>
    <p class="personal-limit-caption">Прогресс недоступен без курса</p></div>` : '<p class="personal-limit-caption">Лимит: нужен курс</p>';
  const remaining = cap - spent;
  const percent = spent / cap * 100;
  const tone = remaining < 0 ? 'over' : percent >= 70 ? 'near' : 'ok';
  const approx = estimated ? '≈ ' : '';
  const limitValue = displayCurrency()==='AED' ? limit : approx+format.format(spent/100)+' / '+limit;
  return `<div class="budget-limit">
    ${detailed ? `<div class="budget-limit-head"><span>${title}</span><strong>${limitValue}</strong></div>` : ''}
    <progress class="personal-limit-progress ${tone}" value="${Math.min(spent,cap)}" max="${cap}" aria-label="${escape(label)}"></progress>
    <p class="personal-limit-caption ${tone}">${detailed ? `<strong>${approx}${Math.round(percent)}%</strong> · ` : ''}${remaining < 0 ? 'Сверх лимита' : 'Осталось'} <strong>${approx}${displayMinor(Math.abs(remaining),'AED')}</strong></p>
  </div>`;
}

// Public weather only: no trip records or personal data leave the app.
const weatherKey = 'dubai-together-weather-v1';
const weatherTTL = 30 * 60 * 1000;
let weatherCache = null, weatherPending = false, weatherAttempt = 0;
try { weatherCache = JSON.parse(localStorage.getItem(weatherKey) || 'null'); } catch {}
function weatherGlyph(code, isDay = true) {
  return code === 0 ? (isDay ? 'sun' : 'moon') : code >= 51 ? 'rain' : 'cloud';
}
function weatherData() {
  return weatherCache && Number.isFinite(weatherCache.savedAt) && Array.isArray(weatherCache.days) ? weatherCache : null;
}
function weatherHTML(date = '') {
  const data = weatherData();
  if (!data) return date ? '' : `${iconBadge('cloud','yellow')}<span><small>Погода в Дубае</small><strong>Нет данных</strong></span>`;
  const stale = Date.now() - data.savedAt > weatherTTL;
  const entry = data.days.find(d => d.date === (date || today()));
  if (date && !entry) return '';
  const stamp = new Intl.DateTimeFormat('ru-RU',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',timeZone:'Asia/Dubai'}).format(new Date(data.savedAt));
  const range = entry ? `${Math.round(entry.min)}…${Math.round(entry.max)}°` : 'Нет прогноза';
  if (date) return `<span class="day-weather" title="${escape('Прогноз Open-Meteo · '+stamp+(stale?' · сохранённый':''))}">${icon(weatherGlyph(entry.code))}${escape(range)}${stale?' · кэш':''}</span>`;
  return `${iconBadge(weatherGlyph(entry?.code ?? 3),'yellow')}<span><small>Дубай · ${stale?'сохранённый прогноз':'сегодня'}</small><strong>${escape(range)}</strong><small class="weather-stamp">${escape(stamp)} · <a href="https://open-meteo.com/" target="_blank" rel="noopener noreferrer">Open-Meteo</a></small></span>`;
}
function paintWeather() {
  app.querySelectorAll('[data-weather]').forEach(node => { node.innerHTML = weatherHTML(node.dataset.weather); node.hidden = !!node.dataset.weather && !node.innerHTML; });
}
async function loadWeather() {
  if (!state?.trip || document.hidden || !navigator.onLine || weatherPending || (weatherData() && Date.now()-weatherCache.savedAt<weatherTTL) || Date.now()-weatherAttempt<60000) return;
  weatherPending=true; weatherAttempt=Date.now();
  const controller=new AbortController(); const timer=setTimeout(()=>controller.abort(),9000);
  try {
    const url='https://api.open-meteo.com/v1/forecast?latitude=25.2048&longitude=55.2708&daily=weather_code,temperature_2m_max,temperature_2m_min&timezone=Asia%2FDubai&forecast_days=16';
    const response=await fetch(url,{signal:controller.signal,credentials:'omit',referrerPolicy:'no-referrer'});
    if (!response.ok) throw new Error('weather');
    const {daily:d}=await response.json();
    const days=d.time.map((date,i)=>({date,min:d.temperature_2m_min[i],max:d.temperature_2m_max[i],code:d.weather_code[i]})).filter(x=>/^\d{4}-\d{2}-\d{2}$/.test(x.date)&&Number.isFinite(x.min)&&Number.isFinite(x.max)&&Number.isFinite(x.code));
    if (!days.length) throw new Error('empty weather');
    weatherCache={savedAt:Date.now(),days};
    try { localStorage.setItem(weatherKey,JSON.stringify(weatherCache)); } catch {}
  } catch {} finally { clearTimeout(timer); weatherPending=false; paintWeather(); }
}
function tripWidgets(settings, until, duration, currentDate) {
  const total=settings.start&&settings.end?daysBetween(settings.start,settings.end)+1:0;
  const active=until!==null&&until<=0&&(!settings.end||currentDate<=settings.end);
  const status=until===null?'Указать даты':until>0?dayCount(until):active?`День ${1-until}${total?' из '+total:''}`:'Завершена';
  const caption=until===null||until>0?'До поездки':active?'Мы в поездке!':'Наша поездка';
  return `<div class="trip-widgets"><div class="trip-mini countdown-mini">${iconBadge('plane','lilac')}<span><small>${caption}</small><strong>${escape(status)}</strong>${duration?`<small>${escape(duration)} вместе</small>`:''}</span></div><div class="trip-mini weather-mini" data-weather="">${weatherHTML()}</div></div>`;
}

function home(finance) {
  const debts = debtRows(finance);
  const mixed = new Set(debts.map(row => row.payer)).size > 1;
  const settings = trip().settings;
  const currentDate = today();
  const next = sorted(trip().route).filter(item => !item.done && item.date >= currentDate).slice(0, 3);
  const until = settings.start ? daysBetween(currentDate, settings.start) : null;
  const duration = settings.end && settings.start ? dayCount(daysBetween(settings.start, settings.end) + 1) : '';
  const links = [
    ['route', 'Планы', 'Маршрут по дням', 'calendar', 'lilac', trip().route.length],
    ['wish', 'Карта', 'Места и отель', 'pin', 'mint', countMapCollection(trip())],
    ['bookings', trip().bookings.length===1&&trip().bookings[0].kind==='Отель'?'Отель':'Брони', 'Отель, билеты и другое', 'bed', 'peach', trip().bookings.length],
    ['expenses', 'Расходы', 'Покупки и оплаты', 'wallet', 'pink', trip().expenses.length + trip().bookings.filter(item => item.paid && item.amount > 0).length],
  ];
  return `<div class="home-scene"><div class="trip-heading skyline"><div class="hero-kicker"><span>OUR TRIP</span></div><h1>${escape(settings.name)} <span class="hero-heart">${icon('heart')}</span></h1>
    ${settings.start ? `<p class="trip-date">${icon('calendar')}${escape(tripDates())}${duration ? `<span>${duration}</span>` : ''}</p>`
    : '<a href="#profile">Задать даты поездки</a>'}</div>
    ${tripWidgets(settings, until, duration, currentDate)}
    <div class="sections home-stack">
      <div class="trip-shortcuts">${links.map(([id, title, caption, glyph, tone, count]) => id==='bookings'&&count===1?`<button type="button" class="shortcut tone-${tone}" data-action="record" ${actionData('bookings',trip().bookings[0].id)}>${iconBadge(glyph,tone)}<strong>${title}</strong><b>${count}</b></button>`:`<a href="#${id === 'wish' ? 'map' : id}" ${id === 'wish' ? 'data-action="route-section" data-mode="map-all"' : ''} class="shortcut tone-${tone}">
        ${iconBadge(glyph, tone)}<strong>${title}</strong><b>${count}</b></a>`).join('')}</div>
      ${budget(finance)}
      ${converterPanel()}

      <a class="balance-card" href="#expenses/settlement">${iconBadge('transfer', 'yellow')}<span><strong>Взаиморасчёты</strong>
        <small>${escape(!debts.length?'Вы рассчитались':mixed?'Взаимные задолженности':direction(debts[0].payer))}</small></span>
        ${debts.length&&!mixed ? `<b>${debts.length===1 ? displayMinor(debts[0].amount,debts[0].currency) : debtEquivalent(debts)||'Подробности'}</b>` : ''}
        ${icon('arrow')}</a>
      ${panel(iconBadge('calendar') + 'Ближайшие планы', next.length ? next.map(item => rowButton(item, 'route',
        `${iconBadge('calendar')}<span class="record-copy"><strong>${escape(item.title)}</strong><span>${day(item.date)}${item.time ? ' · ' + escape(item.time) : ''}</span></span>`)).join('')
        : '<p class="empty">Предстоящих событий пока нет.</p>', '<a href="#route">Все планы</a>')}
    </div></div>`;
}

const shortLedgerDate = new Intl.DateTimeFormat('ru-RU', { day: '2-digit', month: '2-digit', timeZone: 'UTC' });
function expenseEntry(item, type, unapplied = 0) {
  const transfer = type === 'transfers';
  const booking = type === 'bookings';
  const names = trip().settings.names;
  const value = expenseEquivalent(item,displayCurrency(),trip().settings.rates);
  const converted = transfer || item.currency === displayCurrency() ? '' : value === null
    ? 'Курс недоступен' : displayedTotal(value,true);
  const detail = transfer ? `${names[item.payer]} → ${names[1 - item.payer]}`
    : `Оплатила ${names[item.payer]} · ${item.category}`;
  const entryDate = booking ? item.paidDate : item.date;
  return `<article class="ledger-entry compact-ledger">
    <button class="record-row" type="button" data-action="${booking ? 'record' : 'edit'}" ${actionData(type, item.id)}>
      ${transfer ? iconBadge('transfer', 'yellow') : iconBadge(...(categoryVisual[item.category] || categoryVisual.Другое))}
      <span class="record-copy"><strong>${escape(item.title)}${booking ? ' · Бронь' : ''}</strong>
        <span class="ledger-person person-${item.payer}"><i></i>${escape(detail)}${entryDate ? ' · ' + shortLedgerDate.format(new Date(entryDate + 'T00:00:00Z')) : ''}</span>
        ${!transfer ? `<span>${escape((item.share===0||item.share===100) ? "Личный · "+names[item.share===100?0:1] : "Совместный")}</span>` : ''}
      </span><span class="record-value"><strong>${money(item.amount, item.currency)}</strong>
        ${converted ? `<small>${converted}</small>` : ''}</span>
    </button>
    ${transfer && item.allocations ? `<p class="meta settlement-history-line">Погашено: ${item.allocations.map(part=>displayMinor(part.debtMinor,part.currency)).join(' · ')}</p>` : ''}
    ${unapplied ? `<p class="meta settlement-history-line">Без указанной валюты долга · ${displayMinor(unapplied,item.currency)}</p>` : ''}
    ${note(item)}${fileLinks(item.files)}
    </article>`;
}

// Actual expenses by category and financial owner, not the person who paid.
const categoryChartColors = {
  Проживание:'#d9a88d', Перелёт:'#9e76cf', Транспорт:'#72b3a0', Еда:'#d975a1',
  Развлечения:'#c8ab59', Покупки:'#df8c67', Другое:'#7c9fca',
};
function categoriesBreakdown(finance, peopleFilter = '') {
  const names = trip().settings.names;
  const currency = displayCurrency();
  const person = categoryPerson === 'all' ? null : Number(categoryPerson);
  const people = person === null ? [0,1] : [person];
  const mergeMissing = maps => {
    const result = {};
    for (const map of maps) for (const [code,value] of Object.entries(map)) result[code]=(result[code]||0)+value;
    return result;
  };
  const rows = categorySpending(trip(),currency).map(row=>({
    ...row, value:people.reduce((sum,i)=>sum+row.persons[i],0),
    approx:people.some(i=>row.estimated[i]), unconvertedForFilter:mergeMissing(people.map(i=>row.unconverted[i])),
    visibleItems:row.items.filter(entry=>person===null || entry.original[person]>0),
  })).filter(row=>row.visibleItems.length).sort((a,b)=>b.value-a.value || a.category.localeCompare(b.category,'ru'));
  const total = person===null ? finance.total : finance.shares[person];
  const unconverted = mergeMissing(rows.map(row=>row.unconvertedForFilter));
  const partial = missingFX(unconverted);
  const name = person===null ? 'Обе' : names[person];
  const percentLabel = value => {
    const pct = total ? value/total*100 : 0;
    return pct>0 && pct<1 ? '<1%' : Math.round(pct)+'%';
  };
  let offset=0;
  const radius=54, circumference=2*Math.PI*radius;
  const segments = rows.filter(row=>row.value>0 && total>0).map(row=>{
    const dash=row.value/total*circumference;
    const start=offset;offset+=dash;
    const label=row.category+' · '+percentLabel(row.value)+' · '+displayedTotal(row.value,row.approx);
    return `<circle cx="70" cy="70" r="${radius}" fill="none" stroke="${categoryChartColors[row.category]}"
      class="donut-seg" stroke-width="16" stroke-dasharray="${dash} ${Math.max(0,circumference-dash)}" stroke-dashoffset="${-start}"
      data-action="category-toggle" data-cat="${escape(row.category)}" role="button" tabindex="0" aria-label="${escape(label)}" aria-expanded="${expandedCategory===row.category}"><title>${escape(label)}</title></circle>`;
  }).join('');
  const donut=total>0 ? `<div class="categories-donut-wrap"><svg class="category-donut" viewBox="0 0 140 140" role="group" aria-label="${escape('Расходы по категориям · '+name)}">
    <circle cx="70" cy="70" r="${radius}" fill="none" stroke="var(--line,#eee6f5)" stroke-width="16"/>
    <g transform="rotate(-90 70 70)">${segments}</g>
    <g pointer-events="none"><text x="70" y="65" text-anchor="middle" class="donut-total">${rows.length}</text>
    <text x="70" y="83" text-anchor="middle" class="donut-unit">${{one:'категория',few:'категории',many:'категорий'}[dayPlural.select(rows.length)]}</text></g>
  </svg></div>` : '';
  const legend=rows.map(row=>{
    const [glyph,tone]=categoryVisual[row.category]||categoryVisual.Другое;
    const isOpen=expandedCategory===row.category;
    const barLabel=names.map((n,i)=>n+': '+displayedTotal(row.persons[i],row.estimated[i])).join(' · ');
    const bar=person===null&&row.total?`<span class="category-person-bar" role="img" aria-label="${escape(barLabel)}" title="${escape(barLabel)}">${row.persons.map((amount,i)=>amount>0?`<span class="person-${i}" data-share="${amount}"></span>`:'').join('')}</span>`:'';
    const value=dayMoney({total:row.value,estimated:row.approx,unconverted:row.unconvertedForFilter});
    const items=isOpen?`<div class="category-items">${row.visibleItems.slice().sort((a,b)=>(b.item.paidDate||b.item.date||'').localeCompare(a.item.paidDate||a.item.date||'')).map(entry=>`<div class="category-item">${person===null?'':`<p class="category-own-share">Доля ${escape(names[person])} · ${escape(displayMinor(entry.original[person],entry.item.currency))} <small>Полная покупка ниже</small></p>`}${expenseEntry(entry.item,entry.type)}</div>`).join('')}</div>`:'';
    return `<div class="category-row-expandable tone-${tone} ${isOpen?'is-open':''}" data-category-color="${categoryChartColors[row.category]}">
      <button type="button" class="category-row" data-action="category-toggle" data-cat="${escape(row.category)}" aria-expanded="${isOpen}">
        ${iconBadge(glyph,tone)}<span class="category-row-info"><span class="category-row-head"><strong>${escape(row.category)}</strong><b class="category-amount${missingFX(row.unconvertedForFilter) ? ' is-partial' : ''}">${escape(value)}</b></span>
        <span class="category-row-meta"><span class="category-pct">${total&&row.value?escape(percentLabel(row.value)):row.value===0&&!missingFX(row.unconvertedForFilter)?'0%':'—'}</span>${bar}</span></span>
      </button>${items}</div>`;
  }).join('');
  return `<div class="finance-categories categories-breakdown${donut ? ' has-donut' : ''}">
    ${peopleFilter}${donut}
    ${partial?`<p class="meta categories-fx">Курс недоступен: ${escape(originalTotals(unconverted))}</p>`:''}
    <div class="categories-legend">${legend||'<p class="empty">В этой подборке пока нет расходов.</p>'}</div>
  </div>`;
}

function expenseHistory() {
  const modes = [['all', 'Все'], ['shared', 'Совместные'], ['personal', 'Личные']];
  const entries = [
    ...trip().expenses.map(item => ({ ...item, type: 'expenses' })),
    ...trip().bookings.filter(item => item.paid && item.amount > 0).map(item => ({ ...item, date: item.paidDate || item.date, type: 'bookings' })),
  ];
  const history = sorted(entries).reverse();
  const filtered = history.filter(item => {
    const share = item.share ?? 50;
    const shared = share > 0 && share < 100;
    const owned = categoryPerson === 'all' || (categoryPerson === '0' ? share > 0 : share < 100);
    return owned && (expenseMode === 'all' || (expenseMode === 'shared' ? shared : !shared));
  });
  const filters = modes.map(([value, name]) => `<button type="button" class="chip" data-action="expense-mode" data-mode="${value}" aria-pressed="${expenseMode === value}">${name}</button>`).join('');
  const possibleDuplicates = filtered.filter(item=>history.some(other=>other.id!==item.id && other.date===item.date
    && other.currency===item.currency && Math.round(other.amount*100)===Math.round(item.amount*100)));
  return `<div class="finance-history">
    <div class="chips expense-kind-filter" role="group" aria-label="Тип расходов">${filters}</div>
    ${filtered.length ? filtered.map(item=>expenseEntry(item,item.type)).join('') : '<p class="empty">В этой подборке пока нет расходов.</p>'}
    ${possibleDuplicates.length ? `<details class="expense-duplicates"><summary>Возможные дубли</summary>
      <p class="meta">Совпадают день, валюта и сумма. Это могут быть разные покупки.</p>
      ${possibleDuplicates.map(item=>expenseEntry(item,item.type)).join('')}
    </details>` : ''}
  </div>`;
}

function expenseBrowser(finance) {
  const names = trip().settings.names;
  const views = [['list','Список'],['categories','По категориям']];
  const people = [['all','Обе'],['0',names[0]],['1',names[1]]];
  const peopleFilter = `<div class="chips categories-filter" role="group" aria-label="Участницы">${people.map(([mode,label])=>
    `<button type="button" class="chip${mode==='all'?'':' participant-filter person-'+mode}" data-action="category-person" data-mode="${mode}" aria-label="${escape(label)}" title="${escape(label)}" aria-pressed="${categoryPerson===mode}">${mode==='all'?'Обе':avatar(label,Number(mode))}</button>`).join('')}</div>`;
  return `<div class="expense-browser">
    <div class="plan-tabs expense-views" role="group" aria-label="Представление расходов">${views.map(([mode,label])=>
      `<button type="button" class="chip" data-action="expense-view" data-mode="${mode}" aria-pressed="${expenseView===mode}">${label}</button>`).join('')}</div>
    ${expenseView==='categories' ? categoriesBreakdown(finance,peopleFilter) : peopleFilter+expenseHistory()}
  </div>`;
}

function expenses(finance) {
  const content = expenseBrowser(finance);
  return header('Расходы',`<div class="report-currency"><span class="finance-currency-label">Валюта отчёта</span>${currencySwitch()}</div>`) + `<div class="sections expense-stack">
      ${settlementCard(finance)}
      ${budget(finance,true,content)}
      ${converterPanel()}
    </div>`;
}

function dateList() {
  const { start, end } = trip().settings;
  if (!start) return [];
  const dates = [];
  const cursor = new Date(start + 'T00:00:00Z');
  for (let i = 0; i < (end ? 60 : 4); i++) {
    const iso = cursor.toISOString().slice(0, 10);
    if (end && iso > end) break;
    dates.push(iso);
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return dates;
}

const foodItem = item => item.food ?? isFood(item.title);
const bookingVisual = item => categoryVisual[bookingCategory[item.kind]] || categoryVisual.Другое;
const placeVisuals = {
  shopping: ['shopping-bag', 'ТЦ / Шопинг', 'Шопинг'],
  landmark: ['landmark', 'Достопримечательность', 'Достоприм.'],
  restaurant: ['utensils', 'Ресторан', 'Ресторан'],
  cafe: ['coffee', 'Кафе', 'Кафе'],
  viewpoint: ['binoculars', 'Смотровая площадка', 'Смотровая'],
  beach: ['tree-palm', 'Пляж', 'Пляж'],
  museum: ['palette', 'Музей / Галерея', 'Музей'],
  entertainment: ['ferris-wheel', 'Развлечения', 'Досуг'],
  park: ['trees', 'Парк / Прогулка', 'Парк'],
  photo: ['camera', 'Фотолокация', 'Фото'],
  transport: ['train-front', 'Транспорт', 'Транспорт'],
  wellness: ['sparkles', 'Спа / Отдых', 'Спа'],
  hotel: ['bed-double', 'Отель', 'Отель'],
  favorite: ['heart', 'Избранное', 'Избранное'],
  other: ['map-pin', 'Другое', 'Другое'],
};
// A place without a saved category keeps its legacy heart in every view.
const categoryOf = item => validPlaceCategory(item?.category) ? item.category : 'favorite';
const placeIcon = item => icon(placeVisuals[categoryOf(item)][0]);
const placeBadge = item => `<span class="icon-badge place-color-${categoryOf(item)}">${placeIcon(item)}</span>`;
const placeLabel = item => validPlaceCategory(item?.category) ? placeVisuals[item.category][1] : 'Место';
const routeVisual = item => foodItem(item) ? categoryVisual.Еда : (item.address || item.wishId) ? ['pin', 'mint'] : ['calendar', 'lilac'];
function dayEntries(date) {
  const entries = trip().route.filter(item => item.date === date).map(item => ({item, type:'route', time:item.time, endTime:item.endTime, visual:routeVisual(item)}));
  for (const item of trip().bookings) {
    if (item.date === date) entries.push({item, type:'bookings', time:item.time, endTime:item.end === date ? item.endTime : '', visual:bookingVisual(item), phase:'start'});
    if (item.end === date && item.end !== item.date) entries.push({item, type:'bookings', time:item.endTime, visual:bookingVisual(item), phase:'end'});
  }
  return entries.sort((a,b) => (a.time || '99:99').localeCompare(b.time || '99:99'));
}
function timelineItem(entry) {
  const {item,type,time,endTime,visual,phase} = entry;
  const [glyph,tone] = visual;
  const booking = type === 'bookings';
  const place = !booking && trip().wish.find(place => place.id === item.wishId);
  const linked = !booking ? trip().expenses.filter(expense => expense.routeId === item.id) : [];
  const cost = booking ? (item.free ? 'Бесплатно' : item.amount ? money(item.amount,item.currency) : 'Цена уточняется') : linked.length ? 'Факт · ' + dayMoney(expenseTotals(linked,displayCurrency(),trip().settings.rates)) : totalPrice(item);
  const heading = booking && item.kind === 'Отель' ? (phase === 'end' ? 'Выезд из отеля' : 'Заселение') : booking && item.kind === 'Авиабилет' ? (phase === 'end' ? 'Прилёт' : 'Вылет') : item.title;
  const secondary = booking ? (heading !== item.title ? item.title : item.address || item.kind) : (item.address || place?.title || '');
  return `<li class="club-timeline-row ${place ? 'place-color-' + categoryOf(place) : 'tone-' + tone}">
    <div class="club-time"><span>${time ? escape(time) : '—'}</span>${endTime ? `<small>${escape(endTime)}</small>` : ''}</div>
    <div class="club-event ${item.done ? 'is-visited' : ''}">
      <button class="club-event-main" type="button" data-action="record" ${actionData(type,item.id)}>${place ? placeBadge(place) : iconBadge(glyph,tone)}<span class="club-event-copy"><strong>${escape(heading)}</strong>${secondary ? `<small>${escape(secondary)}</small>` : ''}</span>${icon('arrow')}</button>
      ${recordPhoto(item)||(!item.photoHidden?recordPhoto(place):'')}${booking ? `<div class="club-event-tags"><span class="club-tag tone-${item.paid ? 'mint' : tone}">${icon(item.paid ? 'check' : 'calendar')}${item.paid ? 'Оплачено' : 'Бронь'}</span></div>` : `<button class="club-visit" type="button" data-action="done" ${actionData('route',item.id)} aria-pressed="${!!item.done}">${icon(item.done ? 'check' : 'clock')}${item.done ? 'Посетили' : 'Отметить посещение'}</button>`}
    </div></li>`;
}

function placeEntry(item) {
  const placed = trip().route.find(event => event.wishId === item.id);
  return `<article class="club-place place-color-${categoryOf(item)}">${recordPhoto(item)}<button type="button" data-action="record" ${actionData('wish',item.id)} class="club-place-main">${placeBadge(item)}<span><small>${escape(item.area ? placeLabel(item) + ' · ' + item.area : placeLabel(item))}</small><strong>${escape(item.title)}</strong>${item.address ? `<small>${escape(item.address)}</small>` : ''}</span>${icon('arrow')}</button>
    <div class="club-place-footer">${placed ? `<span class="club-tag tone-mint">${icon('calendar')}${escape(day(placed.date))}</span>` : button('В планы','plan-place','subtle',actionData('wish',item.id))}</div></article>`;
}

function itinerary() {
  const dates = [...new Set([...dateList(), ...trip().route.map(item => item.date), ...trip().bookings.flatMap(item => [item.date,item.end]).filter(Boolean)])].sort();
  if (!dates.includes(selectedDay)) selectedDay = dates.includes(today()) ? today() : dates[0] || '';
  const dayIndex = dates.length > 7 ? `<label class="field day-select">День поездки
    <select id="plan-day">${dates.map(date => `<option value="${date}" ${date === selectedDay ? 'selected' : ''}>${day(date)}</option>`).join('')}</select></label>`
    : dates.length ? `<div class="trip-days" aria-label="Дни поездки">${dates.map(date =>
      `<button class="day-tile" type="button" data-action="choose-day" data-date="${date}" aria-pressed="${date === selectedDay}">
      <span>${day(date).split(',')[0]}</span><strong>${Number(date.slice(8))}</strong><span class="day-dots" aria-label="${dayEntries(date).length} записей">${dayEntries(date).slice(0,4).map(entry => `<i class="tone-${entry.visual[1]}"></i>`).join('') || '<i class="no-event"></i>'}</span></button>`).join('')}</div>` : '';
  const timeline = selectedDay ? (() => {
    const date = selectedDay;
    const records = trip().expenses;
    const paidToday = [...records.filter(expense => expense.date === date),
      ...trip().bookings.filter(booking => booking.paid && booking.paidDate === date)];
    const totals = paidToday.length ? ['Потрачено · '+dayMoney(expenseTotals(paidToday,displayCurrency(),trip().settings.rates))] : [];
    const entries = dayEntries(date);
    return `<section class="day" id="day-${date}" tabindex="-1"><div class="panel club-day-panel">
      <div class="section-head"><div class="day-title"><h2>${day(date)}</h2><p class="meta">${entries.length} событий</p></div><div class="day-head-pills"><span class="day-number">${dates.indexOf(date)+1} / ${dates.length}</span><span data-weather="${escape(date)}" ${weatherHTML(date)?'':'hidden'}>${weatherHTML(date)}</span></div></div>
      ${totals.length ? `<ul class="day-money">${totals.map(total=>`<li>${escape(total)}</li>`).join('')}</ul>` : ''}
      ${entries.length ? `<ol class="club-timeline">${entries.map(timelineItem).join('')}</ol>` : `<div class="club-empty-day">${iconBadge('calendar')}<div><strong>День для новых впечатлений</strong><small>Добавьте первое событие или место из вишлиста.</small></div></div>`}
      ${button('+ Добавить событие', 'add-menu', 'subtle day-add', actionData('route') + ` data-date="${date}"`)}
    </div></section>`;
  })() : '<p class="panel">Добавь событие с датой или укажи даты поездки в профиле.</p>';
  const datesLabel = tripDates();
  return `<div class="section-head plans-heading"><h1>Планы</h1>
    ${datesLabel ? `<p>${icon('calendar')}${escape(datesLabel)}</p>` : ''}</div>
    <div class="sections">${dayIndex}${timeline}</div>`;
}

function bookings() {
  return header('Брони', button('Из фото', 'import', 'subtle', actionData('bookings'))) +
    `<div class="sections">${trip().bookings.length ? sorted(trip().bookings).map(item => {
      const [glyph,tone] = bookingVisual(item);
      const price = item.free ? 'Бесплатно' : item.amount ? money(item.amount,item.currency) : 'Цена уточняется';
      const dateTile = (date,time,label) => `<span class="booking-date-tile"><small>${label}</small><strong>${date ? escape(day(date)) : 'Не указано'}</strong>${time ? `<span>${escape(time)}</span>` : ''}</span>`;
      return `<article class="club-booking tone-${tone}">${recordPhoto(item)}<button type="button" class="club-booking-button" data-action="record" ${actionData('bookings',item.id)}>
        <span class="booking-cover">${iconBadge(glyph,tone)}<span class="booking-kind">${escape(item.kind)}</span><span class="booking-cover-art">${icon(glyph)}</span><span class="booking-cover-arrow">${icon('arrow')}</span></span>
        <span class="club-booking-content"><strong class="booking-name">${escape(item.title)}</strong>${item.address ? `<small class="booking-address">${icon('pin')}${escape(item.address)}</small>` : ''}
          <span class="booking-dates">${dateTile(item.date,item.time,item.kind==='Отель'?'Заезд':item.kind==='Авиабилет'?'Вылет':'Начало')}${item.end || item.endTime ? dateTile(item.end,item.endTime,item.kind==='Отель'?'Выезд':item.kind==='Авиабилет'?'Прилёт':'Окончание') : ''}</span>
          <span class="booking-ticket-footer"><strong>${price}</strong><span class="club-tag tone-${item.paid?'mint':tone}">${icon(item.paid?'check':'calendar')}${item.paid?'Оплачено':'Бронь'}</span></span>
        </span></button></article>`;
    }).join('') : `<section class="panel empty-card">${iconBadge('bed','peach')}<h2>Пока без бронирований</h2><p class="empty">Здесь будут отель, рейсы и другие брони.</p>${button('Добавить бронь','add-menu','subtle',actionData('bookings'))}</section>`}</div>`;
}

// One local index: includes associated filenames; no network needed.
function searchRecords(t, query) {
  const terms=String(query).toLocaleLowerCase('ru').trim().split(/\s+/).filter(Boolean);
  if(!terms.length)return [];
  return collections.flatMap(type=>t[type].filter(item=>{
    const hay=[item.title,item.address,item.note,item.category,item.kind,item.date,item.amount,item.currency,...(item.files||[]).map(f=>f.name)].filter(v=>v!=null).join(' ').toLocaleLowerCase('ru');
    return terms.every(q=>hay.includes(q));
  }).map(item=>({type,item}))).slice(0,100);
}
function duplicateExpenses(t,record){
  return [...t.expenses,...t.bookings.filter(b=>b.paid&&b.amount>0).map(b=>({...b,date:b.paidDate||b.date}))].filter(x=>x.id!==record.id&&((record.routeId&&x.routeId===record.routeId)||(x.date===record.date&&x.currency===record.currency&&Math.round(x.amount*100)===Math.round(record.amount*100))));
}
function openGlobalSearch(){
  edit={type:'global-search'};document.querySelector('#editor-title').textContent='Поиск по поездке';
  form.innerHTML=`<label class="field">Что найти?<input name="query" type="search" placeholder="Отель, ужин, документ…" autocomplete="off"></label><div id="global-results" aria-live="polite"><p class="meta">Поиск по локально сохранённым данным.</p></div>`;showEditor();form.elements.query.focus();
}
function paintGlobalSearch(){
  const q=form.elements.query.value.trim(),out=form.querySelector('#global-results');
  if(!q){out.innerHTML='<p class="meta">Введите название, сумму, дату или адрес.</p>';return;}
  const found=searchRecords(trip(),q);
  out.innerHTML=(found.length?found.map(({type,item})=>rowButton(item,type,`${iconBadge(({expenses:'wallet',transfers:'transfer',bookings:'bed',route:'calendar',wish:'pin'})[type])}<span class="record-copy"><strong>${escape(item.title)}</strong><small>${escape(labels[type])} · ${escape(item.address||item.date||'')}</small></span>${icon('arrow')}`)).join(''):'')||'<p class="empty">Ничего не найдено.</p>';
}
const markerCategory = item => ({ category: categoryOf(item), categoryIcon: placeIcon(item) });

function allMapMarkers(t) {
  const entries=[];
  for(const type of ['bookings','wish'])for(const item of t[type]){
    if(type==='bookings'&&item.kind!=='Отель')continue;
    const point=locationOf(item);if(!point)continue;
    const food=type==='wish'&&foodItem(item);
    const ref={key:type+':'+item.id,id:item.id,section:type,type:food?'food':type,title:item.title,date:item.date,address:item.address,point,...(type === 'wish' ? markerCategory(item) : {})};
    const existing=entries.find(x=>Math.abs(x.point.lat-point.lat)<0.00015&&Math.abs(x.point.lng-point.lng)<0.00015&&x.title.trim().toLowerCase()===item.title.trim().toLowerCase());
    if(existing)existing.refs.push(ref);else entries.push({...ref,refs:[ref]});
  }return entries;
}
function countMapCollection(t){
  const mapped=allMapMarkers(t);const names=new Set(mapped.map(x=>x.title.trim().toLowerCase()));
  const unlocated=new Set([...t.wish,...t.bookings.filter(b=>b.kind==='Отель')].filter(x=>!locationOf(x)&&!names.has(x.title.trim().toLowerCase())).map(x=>x.title.trim().toLowerCase()));
  return mapped.length+unlocated.size;
}
function mapMarkers() {
  const markers = allMapMarkers(trip()).flatMap(marker => {
    if (mapFilter === 'all') return [marker];
    const ref = marker.refs.find(entry => entry.section === mapFilter || entry.type === mapFilter);
    // Keep the shared pin key; show the matching place visual in the Places filter.
    return ref ? [{ ...ref, key: marker.key, refs: marker.refs }] : [];
  });
  return mapPreview && mapFilter === 'all' ? [...markers, mapPreview] : markers;
}
function mapMarkerByKey(key){return mapMarkers().find(m=>m.key===key||m.refs.some(r=>r.key===key));}
let mapPlaceCategory = '';
let mapCollectionOpen = false;
function mapCollection() {
  const savedCategory = item => validPlaceCategory(item.category) ? item.category : 'uncategorized';
  const places = trip().wish.filter(item => !mapPlaceCategory || savedCategory(item) === mapPlaceCategory);
  const options = [['', 'Все категории'], ...placeCategories.map(id => [id, placeVisuals[id][1]])];
  if (mapPlaceCategory === 'uncategorized' || trip().wish.some(item => savedCategory(item) === 'uncategorized')) {
    options.push(['uncategorized', 'Без категории']);
  }
  return `<div class="map-wishlist">
    <select id="map-place-category" aria-label="Категория мест">${options.map(([id,label]) => `<option value="${id}" ${mapPlaceCategory === id ? 'selected' : ''}>${label}</option>`).join('')}</select>
    ${places.map(item => mapCollectionRow('wish', item)).join('') || '<p class="meta">Нет мест в этой категории.</p>'}
    ${button('Добавить место','add-menu','subtle',actionData('wish'))}</div>`;
}


function mapCollectionRow(type, item, key = type + ':' + item.id) {
  const visual = type === 'wish' ? placeBadge(item) : iconBadge('bed', 'peach');
  const files = (item.files || []).filter(isImageFile).reverse();
  return `<button type="button" class="map-place" data-action="map-pin" data-id="${escape(key)}">
    <span class="map-collection-visual">${files.length ? `<img data-thumbnail-ids="${escape(JSON.stringify(files.map(file=>file.id)))}" alt="" hidden>` : validPlacePhoto(item.photo)?`<img class="map-remote-thumbnail" hidden src="${escape(item.photo.url)}" alt="" referrerpolicy="no-referrer">`:''}${visual}</span>
    <span><strong>${escape(item.title)}</strong><small>${escape([type === 'wish' ? placeLabel(item) : labels[type],item.address].filter(Boolean).join(' · '))}</small></span></button>`;
}

function mapCollectionBody() {
  const listMode=mapPresentation==='list';
  const markers = mapMarkers();
  const linked = new Set(allMapMarkers(trip()).flatMap(marker => marker.refs.map(ref => ref.key)));
  const missing = ['bookings', 'wish'].flatMap(type => trip()[type]
    .filter(item => (type !== 'bookings' || item.kind === 'Отель') && !linked.has(type + ':' + item.id))
    .map(item => ({ type, item })));
  const legacy = trip().route.filter(item => locationOf(item) && !trip().wish.some(place =>
    place.id === item.wishId || place.title.trim().toLowerCase() === item.title.trim().toLowerCase()));
  const markerRows = markers.map(marker => mapCollectionRow(marker.section,
    marker.preview || trip()[marker.section].find(item => item.id === marker.id), marker.key)).join('');
  return `${listMode?`<p class="map-list-heading">${countMapCollection(trip())} мест в коллекции</p>`:`<button type="button" class="map-sheet-toggle" data-action="map-collection-toggle" aria-expanded="${mapCollectionOpen}" aria-controls="map-collection-items">
      ${icon('arrow')}<span>${markers.length} меток · ${countMapCollection(trip())} мест в коллекции</span></button>`}
    <div id="map-collection-items" class="map-collection-items" ${listMode||mapCollectionOpen ? '' : 'hidden'}>
      ${mapFilter === 'wish' ? mapCollection() : markerRows || '<p class="meta">Добавьте координаты в карточке места или удерживайте точку на карте.</p>'}
      ${mapFilter !== 'bookings' && legacy.length ? `<p class="meta">Места из прежних планов</p>${legacy.map(item => button('Сохранить ' + item.title, 'route-to-place', 'subtle', actionData('route',item.id))).join('')}` : ''}
      ${mapFilter !== 'wish' && missing.length ? `<p class="meta">Без координат</p>${missing.filter(({type}) => mapFilter === 'all' || mapFilter === type)
        .map(({type,item}) => mapCollectionRow(type,item)).join('')}` : ''}
    </div>`;
}

function placeActions(item, onMap = false) {
  const point = locationOf(item);
  const planned = trip().route.some(event => event.wishId === item.id);
  return `<div class="actions place-view-actions">
      ${planned ? '<span class="club-tag tone-mint">В планах</span>' : button('В планы','plan-place','primary',actionData('wish',item.id))}
      ${!onMap && point ? button('На карте','map-show','subtle',actionData('wish',item.id)) : ''}
      ${navigatorButton(point, item.address)}
      ${button('Изменить','edit','subtle',actionData('wish',item.id))}
    </div>`;
}

function placeDetails(item, onMap = false) {
  return `${onMap ? '' : `<p class="place-category-label">${placeBadge(item)}${escape(placeLabel(item))}</p>`}
    ${recordPhoto(item)}${item.address ? `<p class="meta">${escape(item.address)}</p>` : ''}${note(item)}
    ${onMap ? '' : placeActions(item)}`;
}

function placeHandle(action, expanded=false) {
  return `<button type="button" class="place-drag-handle" data-action="${action}" aria-expanded="${expanded}" aria-label="${expanded?'Свернуть карточку':'Развернуть карточку'}"><span></span></button>`;
}
function setPlaceExpanded(expanded) {
  placeExpanded=expanded;
  const sheet=app.querySelector('#map-sheet[data-view="place"]');
  if(!sheet)return;
  sheet.classList.toggle('is-expanded',expanded);
  const handle=sheet.querySelector('.place-drag-handle');
  handle?.setAttribute('aria-expanded',String(expanded));
  handle?.setAttribute('aria-label',expanded?'Свернуть карточку':'Развернуть карточку');
}
function setRecordExpanded(expanded) {
  dialog.classList.toggle('place-record-expanded',expanded);
  const handle=dialog.querySelector('.place-drag-handle');
  handle?.setAttribute('aria-expanded',String(expanded));
  handle?.setAttribute('aria-label',expanded?'Свернуть карточку':'Развернуть карточку');
}
let sheetGesture=null, suppressHandleClickUntil=0;
document.addEventListener('pointerdown',event=>{
  const handle=event.target.closest?.('.place-drag-handle') || (!event.target.closest?.('button,a,input,select,textarea') && event.target.closest?.('.map-selection-head, .place-record .dialog-header')?.parentElement.querySelector('.place-drag-handle'));
  if(!handle||!event.isPrimary||event.button!==0)return;
  sheetGesture={handle,id:event.pointerId,y:event.clientY,x:event.clientX};
  handle.setPointerCapture?.(event.pointerId);
});
document.addEventListener('pointerup',event=>{
  const g=sheetGesture;if(!g||g.id!==event.pointerId)return;sheetGesture=null;
  const dy=event.clientY-g.y,dx=event.clientX-g.x;
  if(Math.abs(dy)<30||Math.abs(dy)<Math.abs(dx))return;
  suppressHandleClickUntil=performance.now()+500;
  if(g.handle.dataset.action==='map-sheet-expand')setPlaceExpanded(dy<0);
  else setRecordExpanded(dy<0);
});
document.addEventListener('pointercancel',event=>{if(sheetGesture?.id===event.pointerId)sheetGesture=null;});
function mapSelection() {
  const marker = mapMarkerByKey(activePin);
  if (marker) return marker;
  const [type,id] = activePin.split(':');
  if (!['wish','bookings'].includes(type)) return null;
  const item = trip()[type].find(record => record.id === id);
  return item && !locationOf(item) ? { key: activePin, section: type, id, title: item.title } : null;
}

function paintMapSheet(focus = false) {
  const sheet = app.querySelector('#map-sheet');
  if (!sheet) return;
  const selected = mapSelection();
  if (!selected) {activePin = '';placeExpanded=false;}
  sheet.classList.toggle('is-expanded',Boolean(selected&&placeExpanded));
  sheet.dataset.view = selected ? 'place' : 'collection';
  if (!selected) {
    thumbnailObserver?.disconnect();
    sheet.innerHTML = mapCollectionBody();
    if (mapCollectionOpen || mapPresentation==='list') hydratePlaceThumbnails(sheet);
    if (focus) sheet.querySelector('.map-sheet-toggle')?.focus({ preventScroll: true });
    return;
  }
  const item = selected.preview || trip()[selected.section].find(record => record.id === selected.id);
  const isPlace = selected.section === 'wish';
  const actions = selected.preview
    ? `${placePhoto(item)}<p class="meta">${escape(item.address || '')}</p><div class="actions">
      ${button('В вишлист','map-preview-save','primary')}${button('В планы','map-preview-plan','subtle')}
      ${navigatorButton(item.location, item.address)}</div>`
    : isPlace ? placeDetails(item, true)
    : `${recordPhoto(item)}${note(item)}<div class="actions place-view-actions">
      ${button('Открыть бронь','record','subtle',actionData('bookings',item.id))}
      ${selected.point ? navigatorButton(selected.point, item.address)
        : button('Отметить на карте','map-edit','subtle',actionData('bookings',item.id))}</div>`;
  thumbnailObserver?.disconnect();
  sheet.innerHTML = `${placeHandle('map-sheet-expand',placeExpanded)}<div class="map-selection-head">
      <button type="button" class="icon-button" data-action="map-dismiss" aria-label="Закрыть карточку места">${icon('close')}</button>
      ${isPlace ? placeBadge(item) : iconBadge('bed','peach')}
      <div><h3>${escape(item.title)}</h3><p class="meta">${escape(isPlace ? placeLabel(item) : 'Бронирование')}</p></div>
    </div><div class="map-selection-content">${actions}</div>
    ${isPlace && !selected.preview ? `<div class="map-selection-footer">${placeActions(item, true)}</div>` : ''}`;
  hydratePhotos(sheet);
  if (focus) sheet.querySelector('[data-action="map-dismiss"]')?.focus({ preventScroll: true });
}

function mapPage() {
  const filters = [['all','Все'],['bookings','Отель'],['wish','Места']];
  const listMode=mapPresentation==='list';
  return `<section class="map-world${listMode?' map-list-mode':''}">${listMode?'':'<div id="trip-map" class="interactive-map"></div>'}${!listMode&&!navigator.onLine ? '<p class="map-offline-label">Офлайн · доступны сохранённые метки, подложка может отсутствовать</p>' : ''}
    <div class="map-floating-top"><div class="map-title-row"><h1>Карта</h1><div class="actions">${button('Найти место','map-search','subtle')}${listMode?'':`<button type="button" class="btn subtle" data-action="map-locate" aria-label="Моё местоположение" title="Моё местоположение">${icon('pin')} Я</button>`}</div></div><div class="plan-tabs map-view-switch" role="group" aria-label="Отображение мест">${[['map','На карте'],['list','Списком']].map(([mode,label])=>`<button type="button" class="chip" data-action="map-presentation" data-mode="${mode}" aria-pressed="${mapPresentation===mode}">${icon(mode==='map'?'map':'list')}${label}</button>`).join('')}</div><div class="map-filter-bar">${filters.map(([id,label]) => `<button class="chip" data-action="map-filter-chip" data-mode="${id}" aria-pressed="${mapFilter===id}">${label}</button>`).join('')}</div></div>
    <div class="map-floating-bottom"><section id="map-sheet" class="map-sheet" aria-label="Места на карте"></section></div></section>`;
}
function selectMapMarker(marker, move) {
  if (!marker) return;
  if(activePin!==marker.key)placeExpanded=false;
  activePin = marker.key;
  if (move && marker.point) mapView?.focus(marker.point);
  paintMapSheet(move);
}

function openMapSearch(){
  edit={type:'map-search'};document.querySelector('#editor-title').textContent='Найти место';
  form.innerHTML=`<label class="field">Название или адрес<input name="query" required maxlength="200" placeholder="Например, кафе в Dubai Marina"></label><div id="map-local-results"></div><div id="photo-results" aria-live="polite"></div><p class="form-error" role="alert" hidden></p>${editActions('<button type="submit" class="btn primary">Найти</button>')}`;showEditor();
}
function checklistPanel(){const tasks=Object.entries(trip().settings.checklist||{}).filter(([,v])=>v!==null);return panel(iconBadge('check','mint')+'Чек-лист',`<div class="checklist-items">${tasks.map(([id,t])=>`<div class="checklist-row"><button type="button" class="chip" data-action="checklist-toggle" data-id="${id}" aria-pressed="${t.done}">${icon(t.done?'check':'plus')}</button><span class="${t.done?'task-done':''}">${escape(t.title)}</span>${button('×','checklist-delete','subtle',`data-id="${id}"`)}</div>`).join('')||'<p class="meta">Добавьте вещи и задачи для поездки.</p>'}</div><form id="checklist-form" class="inline-tool"><input name="title" maxlength="150" required placeholder="Новая задача" aria-label="Новая задача"><button class="btn primary" type="submit">+</button></form>`);}
let converterFields = { amount: '100', from: 'AED', to: 'RUB' };
const quoteDate = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Dubai' });
function converterPanel() {
  const options = selected => currencies.map(c => `<option ${c===selected ? 'selected' : ''}>${c}</option>`).join('');
  const action = `<button type="button" class="btn subtle converter-gear" data-action="converter-settings"
    aria-label="Настройки конвертера" title="Настройки конвертера">${icon('settings')}</button>`;
  return panel(iconBadge('transfer','yellow')+'Конвертер',`<div class="converter-pair">
    <div class="converter-value"><select id="convert-from" aria-label="Исходная валюта">${options(converterFields.from)}</select>
      <input id="convert-amount" aria-label="Исходная сумма" type="number" inputmode="decimal" min="0" step="0.01" value="${escape(converterFields.amount)}"></div>
    <button type="button" class="chip convert-swap" data-action="convert-swap" aria-label="Поменять валюты местами">${icon('transfer')}</button>
    <div class="converter-value"><select id="convert-to" aria-label="Валюта результата">${options(converterFields.to)}</select>
      <output id="convert-result" class="convert-result" aria-label="Результат конвертации" aria-live="polite"></output></div>
    </div><p id="convert-rate-status" class="meta converter-rate" role="status"></p>`,action,'home-converter converter-panel');
}

function openConverterSettings() {
  const settings = trip().settings;
  edit = {type:'converter-settings'};
  document.querySelector('#editor-title').textContent = 'Настройки конвертера';
  form.innerHTML = `<div class="converter-settings">
    ${select('Курс конвертера','converter-source',manualConverter?'trip':'online',[['online','Автоматически'],['trip','Ручной курс поездки']])}
    <p class="meta" data-quote-detail role="status"></p>
    <div class="actions">${button('Обновить онлайн-курс','converter-refresh','subtle')}</div>
    <a class="rates-attribution" href="https://www.exchangerate-api.com" target="_blank" rel="noopener noreferrer">Rates by ExchangeRate-API</a>
    <div class="converter-trip-settings">
      <h3>Курс поездки</h3><p class="meta">${escape(rateSummary())}</p>
      <div class="actions">${button('Изменить вручную','currency-settings','subtle')}
        ${settings.ratesMode==='auto' ? button('Выключить авто','disable-auto-rates','subtle') : button('Включить авто','refresh-rates','subtle')}</div>
    </div><p class="form-error" role="alert" hidden></p>
  </div>`;
  showEditor();
  paintConverter();
}

function paintConverter() {
  const amount = app.querySelector('#convert-amount');
  if (!state?.trip) return;
  const usingQuote = !manualConverter && cachedQuote;
  const rates = usingQuote ? cachedQuote.rates : trip().settings.rates;
  const status = !navigator.onLine ? 'Офлайн' : manualConverter ? 'Ручной' : quoteRequest ? 'Обновляем'
    : !usingQuote || quoteError || Date.now()-cachedQuote.fetchedAt>=quoteLifetime ? 'Сохранённый курс' : 'Автокурс';
  if (amount) {
    const from = app.querySelector('#convert-from').value, to = app.querySelector('#convert-to').value;
    converterFields = { amount: amount.value, from, to };
    const rate = rates[from] > 0 && rates[to] > 0 ? rates[from]/rates[to] : null;
    const value = Number(amount.value);
    const output = app.querySelector('#convert-result');
    output.textContent = rate && amount.value !== '' && Number.isFinite(value) && value>=0 ? format.format(value*rate) : '—';
    const rateLabel = rate ? '1 '+from+' ≈ '+rate.toLocaleString('ru-RU',{maximumSignificantDigits:5})+' '+to : 'Курс недоступен';
    app.querySelector('#convert-rate-status').textContent = status+' · '+rateLabel;
  }
  if (dialog.open && edit?.type==='converter-settings') {
    form.querySelector('[data-quote-detail]').textContent = quoteRequest ? 'Обновляем онлайн-курс…' : cachedQuote
      ? 'Онлайн-курс получен '+quoteDate.format(cachedQuote.fetchedAt)+' · Дубай'
      : 'Онлайн-курс пока не получен';
    form.querySelector('[data-action="converter-refresh"]').disabled = !navigator.onLine || Boolean(quoteRequest);
  }
}
form.addEventListener('change', event => {
  if (event.target.name !== 'converter-source' || edit?.type !== 'converter-settings') return;
  manualConverter = event.target.value === 'trip';
  try { localStorage.setItem(converterModeKey, manualConverter ? 'manual' : 'auto'); } catch {}
  if (!manualConverter) void updateDashboardQuote().catch(()=>{});
  paintConverter();
});
function updateDashboardQuote(force = false) {
  if (!state?.trip || !navigator.onLine || (manualConverter && !force)) return Promise.resolve(null);
  const run = fetchOnlineQuote(force);
  paintConverter();
  return run;
}
function settingsPage() {
  const settings = trip().settings;
  const share = state.joined ? '<p>Оба аккаунта подключены. Изменения синхронизируются при подключении к серверу.</p>' :
    `<p>Приглашение можно использовать один раз в течение 24 часов.</p>${inviteLink ? `
      <label class="field">Ссылка<input id="invite-link" readonly value="${escape(inviteLink)}"></label>
      ${button('Скопировать', 'copy-invite', 'subtle')}
      ${local && !cloud ? '<p class="meta">Этот адрес доступен только на текущем компьютере. Для другого телефона используйте опубликованное приложение.</p>' : ''}
    ` : ''}`;
  return header('Профиль', button('Выйти', 'logout', 'subtle')) + `<div class="sections">
    ${panel(iconBadge('calendar','lilac') + 'Даты и участницы', `<p>${escape(settings.names.join(' и '))}</p>`, button('Настроить', 'settings', 'subtle'))}
    ${panel(iconBadge('heart','pink') + 'Аватарки', avatarSettings())}
    ${panel('Версия приложения · v8.1 · сборка 40',`<p class="meta">Обновление оболочки не удаляет локальные записи.</p>${button('Проверить обновления','check-update','subtle')}`)}
    ${panel(iconBadge('heart','pink') + 'Общий доступ', share, !state.joined && state.slot === 0 ? button('Создать приглашение', 'invite', 'primary') : '')}
    <details class="panel budget-details"><summary>Установить на телефон</summary><p>На iPhone в Safari выбери «Поделиться» → «На экран Домой». На Android в Chrome открой меню браузера и выбери установку приложения.</p></details>
    </div>`;
}

function render() {
  const keepMap = Boolean(state?.trip && page() === 'map' && mapPresentation==='map' && mapView && app.querySelector('#trip-map'));
  if (!keepMap) { mapView?.destroy(); mapView = undefined; }
  nav.hidden = !state?.trip;
  masthead.hidden = Boolean(state?.trip && page() !== 'home');
  const name = state?.trip?.settings.names[state.slot] || '';
  profile.innerHTML = state?.trip ? avatar(name,state.slot) : '';
  profile.setAttribute('aria-label', 'Профиль');
  assistantButton.hidden = !state?.trip;
  document.querySelector('#global-search-button').hidden = !state?.trip;
  document.querySelector('.brand-icon').innerHTML = '<img src="./icon-192.png" alt="" draggable="false">';
  assistantButton.innerHTML = icon('spark') + '<span>Помощник</span>';assistantButton.setAttribute('aria-label','Помощник');
  document.querySelector('#close-editor').innerHTML = icon('close');
  profile.className = state?.trip ? 'person-' + state.slot : '';
  paintSync();
  if (!state?.trip) { delete app.dataset.section; return renderAuth(); }
  const currentPage = page();
  app.dataset.section = currentPage;
  const finance = finances(trip(), displayCurrency());
  const activeTab = currentPage;
  nav.innerHTML = `<div class="dock-row"><div class="nav-tabs">${tabs.map(([id, glyph, label]) => `<a href="#${id}" ${id === activeTab ? 'aria-current="page"' : ''}>${icon(glyph)}${label}</a>`).join('')}</div>
    <button class="dock-add" type="button" data-action="quick-add" aria-label="Добавить">${icon('plus')}</button></div>`;
  if (keepMap) {
    const next = document.createElement('template'); next.innerHTML = mapPage();
    for (const selector of ['.map-floating-top','.map-floating-bottom']) {
      const old = app.querySelector(selector), fresh = next.content.querySelector(selector);
      if(old && fresh) { const wasOpen=old.querySelector('details')?.open; old.replaceWith(fresh); if(wasOpen && fresh.querySelector('details'))fresh.querySelector('details').open=true; }
    }
    mapView.setMarkers?.(mapMarkers());hydratePhotos(app);
    paintMapSheet();
    return;
  }
  app.innerHTML = { home, expenses, route: itinerary, map: mapPage, bookings, profile: settingsPage }[currentPage](finance);
  if (currentPage === 'home' || currentPage === 'route') void loadWeather();
  paintConverter();hydratePhotos(app);
  app.querySelectorAll('.paid-track [data-paid]').forEach(segment => { segment.style.flexGrow = segment.dataset.paid; });
  app.querySelectorAll('.category-person-bar [data-share]').forEach(segment => { segment.style.flexGrow = segment.dataset.share; });
  app.querySelectorAll('[data-category-color]').forEach(row => { row.style.setProperty('--category-chart-color', row.dataset.categoryColor); });
  if (currentPage === 'map' && mapPresentation==='list') paintMapSheet();
  if (currentPage === 'map' && mapPresentation==='map') {
    const markers = mapMarkers();
    mapView = mountMap(document.querySelector('#trip-map'), {
      markers, view: mapCamera, onMarker: marker => selectMapMarker(marker, false), onPoint: point=>openEditor('wish',undefined,{location:point}),
      onView: view => { mapCamera = view; },
    });
    paintMapSheet();
  }
}

const inviteToken = () => location.hash.match(/^#invite=([\w-]{43})$/)?.[1];

function renderAuth() {
  const invite = inviteToken();
  const mode = invite ? 'join' : state?.setup ? 'setup' : 'login';
  const title = { setup: 'Создать поездку', join: 'Присоединиться к поездке', login: 'Войти в поездку' }[mode];
  app.innerHTML = `<div class="hero hero-small"><div class="hero-content"><h1>Dubai, together.</h1><p>Планы и бюджет путешествия вдвоём</p></div></div>
    <section class="panel auth"><div class="section-head"><h2>${title}</h2></div>
    <form id="auth" data-mode="${mode}">
      <label class="field">Имя для входа<input name="login" autocomplete="username" minlength="2" maxlength="80" required></label>
      <label class="field">Пароль<input name="password" type="password" minlength="10" maxlength="128" autocomplete="${mode === 'login' ? 'current-password' : 'new-password'}" required></label>
      ${mode === 'setup' && state.setupCodeRequired ? '<label class="field">Код первичной настройки<input name="setupCode" type="password" maxlength="250" required></label>' : ''}
      ${mode === 'login' ? '' : '<p class="meta">Пароль от 10 символов. Имя в поездке можно изменить в профиле.</p>'}
      <p class="form-error" role="alert" hidden></p>
      <button class="btn primary">${title}</button>
    </form></section>`;
}

const field = (label, name, value = '', type = 'text', attrs = '') =>
  `<label class="field">${escape(label)}<input name="${name}" type="${type}" value="${escape(value)}" ${attrs}></label>`;
const select = (label, name, value, options) => `<label class="field">${escape(label)}<select name="${name}">${options.map(option => {
  const [key, text] = Array.isArray(option) ? option : [option, option];
  return `<option value="${escape(key)}" ${String(key) === String(value) ? 'selected' : ''}>${escape(text)}</option>`;
}).join('')}</select></label>`;
const textarea = (label, name, value, limit) => `<label class="field">${label}<textarea name="${name}" maxlength="${limit}">${escape(value)}</textarea></label>`;
const checkbox = (label, name, value) => `<label class="field check"><input type="checkbox" name="${name}" ${value ? 'checked' : ''}>${label}</label>`;
const pair = (a, b, style = '') => `<div class="grid form-pair ${style}">${a}${b}</div>`;
const editorGroup = (name, body, tone = '') => body
  ? `<details class="editor-extra ${tone}"><summary>${name}</summary><div class="editor-group-body">${body}</div></details>` : '';
const editActions = content => `<div class="actions editor-actions">${content}</div>`;
const maxMoney = 'min="0" max="1000000" step="0.01"';
const formatRate = rate => new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 8 }).format(rate);
const comments = v => v.reviews?.[state.slot] || {};
const daysFrom = (start, delta) => {
  const date = new Date(start + 'T00:00:00Z');
  date.setUTCDate(date.getUTCDate() + delta);
  return date.toISOString().slice(0, 10);
};

function locationFields(item, type) {
  const point=locationOf(item);
  return `<div class="location-settings">${type==='bookings'?field('Ссылка на точку','mapUrl',item.mapUrl,'url','maxlength="1200"'):''}
    <div class="location-summary"><span class="meta" data-point-label>${point?pointLabel(point):'Точка пока не указана'}</span>${button('Убрать точку','map-clear','subtle')}</div>
    ${button('Найти координаты по названию','geocode-record','subtle')}<div class="geocode-results" aria-live="polite"></div>
    <details class="location-picker"><summary>Выбрать точку на большой карте</summary><div class="picker-full"><div class="picker-header"><strong>Выбрать точку</strong>${button('Назад','picker-cancel','subtle')}</div><div class="interactive-map editor-map"></div><p class="meta">Передвиньте карту под маркером и подтвердите точку.</p>${button('Подтвердить точку','picker-confirm','primary')}</div></details></div>`;
}

const pointLabel = point => `Метка · ${point.lat.toFixed(5)}, ${point.lng.toFixed(5)}`;

// Keep the stored allocation when editing a historical non-standard expense.
function expenseOwnership(item,names) {
  const value=item.share ?? 50;
  const ownership=value===100?'first':value===0?'second':'shared';
  return `<div class="expense-allocation">${select('Для кого расход','ownership',ownership,[['shared','Совместный · для обеих'],['first','Личный · '+names[0]],['second','Личный · '+names[1]]])}
    <div class="allocation-details" ${ownership==='shared'?'':'hidden'}>
      <label class="field">Доля ${escape(names[0])}, %<input name="share" type="number" min="0" max="100" step="any" required inputmode="decimal" value="${escape(value)}"></label>
      <div class="allocation-people" aria-live="polite">${names.map((name,i)=>`<div class="person-${i}">${avatar(name,i)}<span>${escape(name)}<strong data-allocation-person="${i}"></strong></span></div>`).join('')}</div>
      <div class="paid-track allocation-track" aria-hidden="true"><span class="person-0"></span><span class="person-1"></span></div>
    </div></div>`;
}
function paintAllocation() {
  const share=form.elements.share, ownership=form.elements.ownership;
  if(!share || !ownership)return;
  const details=form.querySelector('.allocation-details');
  details.hidden=ownership.value!=='shared';
  const percent=share.valueAsNumber;
  const amount=form.elements.amount?.valueAsNumber;
  const currency=form.elements.currency?.value||'AED';
  if(!Number.isFinite(percent)||percent<0||percent>100||!share.validity.valid){
    details.querySelectorAll('[data-allocation-person]').forEach(el=>el.textContent='—');return;
  }
  const pcts=[percent,100-percent];
  const parts=Number.isFinite(amount)&&amount>=0&&amount<=1000000 ? finances({settings:trip().settings,expenses:[{amount,currency,rate:1,payer:0,share:percent,category:'Другое',date:today()}],bookings:[],transfers:[]},currency).shares : null;
  details.querySelectorAll('[data-allocation-person]').forEach((el,i)=>el.textContent=format.format(pcts[i])+'%'+(parts?' · '+displayMinor(parts[i],currency):''));
  details.querySelectorAll('.allocation-track span').forEach((el,i)=>{el.style.flexGrow=String(pcts[i]);el.hidden=pcts[i]===0;});
}
function changeOwnership() {
  const share=form.elements.share, ownership=form.elements.ownership;
  if(!share||!ownership)return;
  if(ownership.value==='shared')share.value=String(edit.sharedAllocation??50);
  else {if(!form.querySelector('.allocation-details').hidden&&share.validity.valid)edit.sharedAllocation=Number(share.value);share.value=ownership.value==='first'?'100':'0';}
  paintAllocation();
}

function paymentFields(type, item) {
  const names = trip().settings.names;
  const booking = type === 'bookings';
  const transfer = type === 'transfers';
  const amount = pair(field('Сумма', 'amount', item.amount, 'number', booking ? maxMoney : 'required min="0.01" max="1000000" step="0.01"'),
    select('Валюта', 'currency', item.currency || 'AED', currencies));
  const rate = field('Курс к AED', 'rate', item.rate, 'number', 'min="0.000001" max="1000" step="any"');
  const payer = `<fieldset class="payer-picker"><legend>${transfer ? 'Кто перевела' : 'Кто заплатила'}</legend><div class="payer-options">${names.map((name,i)=>`<label class="person-${i}"><input type="radio" name="payer" value="${i}" ${(item.payer ?? state.slot) === i ? 'checked' : ''}><span>${avatar(name,i)}<strong>${escape(name)}</strong>${icon('check')}</span></label>`).join('')}</div></fieldset>`;
  const split = transfer ? '' : expenseOwnership(item,names);
  const details = booking ? pair(payer, split) + checkbox('Бесплатно', 'free', item.free) + field('Дата оплаты', 'paidDate', item.paidDate, 'date')
    : split;
  return `<div class="money-input">${amount}</div>` + rate + (booking ? checkbox('Уже оплачено', 'paid', item.paid) : payer) + (type === 'expenses' ? details : editorGroup(booking ? 'Детали оплаты' : 'Для кого расход', details, 'editor-money'));
}

function transferFields(item) {
  const payer = item.payer ?? state.slot;
  const legacy = Boolean(item.id && !item.allocations);
  return pair(select('Кто переводит', 'payer', String(payer), trip().settings.names.map((name,i)=>[String(i),name])),
    select('Валюта перевода', 'currency', item.currency || 'AED', currencies))
    + (legacy ? field('Сумма старого перевода', 'legacy-amount', item.amount, 'number', maxMoney)
      + checkbox('Указать, какие долги погасил перевод', 'allocate-legacy', false) : '')
    + '<div data-transfer-allocation></div><p data-transfer-total class="meta" aria-live="polite"></p>';
}

function transferAvailability() {
  const payer = Number(form.elements.payer.value);
  const { debts } = finances({...trip(),transfers:trip().transfers.filter(t=>t.id!==edit.id)});
  return Object.fromEntries(currencies.map(code=>[code,Math.max(0,debts[code]*(payer===0?-1:1))]));
}

function paintTransferFields(initial = false) {
  const {item} = edit;
  const currency = form.elements.currency.value;
  const current = form.querySelector('[data-transfer-allocation]');
  const legacy = form.elements['allocate-legacy'];
  if (legacy) {
    for (const name of ['payer','currency','legacy-amount']) form.elements[name].disabled = !legacy.checked && name !== 'legacy-amount';
    form.elements['legacy-amount'].disabled = legacy.checked;
  }
  if (legacy && !legacy.checked) {
    current.innerHTML = '';
    form.querySelector('[data-transfer-total]').textContent = 'Распределение старого перевода сохранится как было.';
    return;
  }
  const transferPayer = Number(form.elements.payer.value);
  const available = transferAvailability();
  const rates = trip().settings.rates;
  const saved = new Map((item.allocations||[]).map(part=>[part.currency,part]));
  const rows = currencies.filter(code=>available[code] || saved.has(code) && transferPayer===item.payer);
  current.innerHTML = `<p class="meta">${escape(direction(transferPayer))}</p>` + rows.map(code=>{
    const same = code===currency;
    const existing = initial ? saved.get(code) : null;
    const enabled = Boolean(existing || code===item.defaultDebt && available[code]);
    const full = existing?.full ?? true;
    const rate = same ? 1 : existing?.rate || (rates[code] && rates[currency] ? rates[code]/rates[currency] : '');
    return `<fieldset class="transfer-allocation" data-debt="${code}">
      ${checkbox('Погасить '+displayMinor(available[code],code),'apply-'+code,enabled)}
      <div data-allocation-fields ${enabled?'':'hidden'}>
        ${select('Погашение','mode-'+code,full?'full':'partial',[['full','Полное'],['partial','Частичное']])}
        ${!same ? field('Курс · '+currency+' за 1 '+code,'fx-'+code,rate,'number','min="0.000000001" max="1000000000" step="any"') : ''}
        <div data-partial ${full?'hidden':''}>${field('Сумма перевода, '+currency,'paid-'+code,existing ? existing.paidMinor/100 : '', 'number',maxMoney)}</div>
        <p class="meta" data-part-result></p>
      </div></fieldset>`;
  }).join('') + (rows.length?'':'<p class="meta">Для этого направления нет задолженности.</p>');
  paintTransferTotal();
}

function transferParts() {
  const available = transferAvailability();
  const currency = form.elements.currency.value;
  return [...form.querySelectorAll('[data-debt]')].flatMap(row=>{
    const code = row.dataset.debt;
    if (!form.elements['apply-'+code].checked) return [];
    const full = form.elements['mode-'+code].value==='full';
    const rate = code===currency ? 1 : Number(form.elements['fx-'+code].value);
    const original = edit.original?.allocations?.find(part=>part.currency===code);
    const sameTransfer = currency===edit.original?.currency && Number(form.elements.payer.value)===edit.original?.payer;
    const unchanged = sameTransfer && original && full===original.full && rate===original.rate
      && (full || minor(form.elements['paid-'+code].value)===original.paidMinor);
    if (unchanged) return [{...original,row}];
    const validRate = Number.isFinite(rate) && rate>=1e-9 && rate<=1e9;
    const paidMinor = full ? (validRate ? settlementMinor(available[code],rate) : 0) : minor(form.elements['paid-'+code].value);
    const debtMinor = full ? available[code] : (validRate ? settlementMinor(paidMinor,rate,true) : 0);
    if (!validRate || !Number.isSafeInteger(paidMinor) || paidMinor<1 || paidMinor>1e8
        || !Number.isSafeInteger(debtMinor) || debtMinor<1 || debtMinor>available[code]) {
      return [{row,error:'Проверь сумму и курс. Погашение должно быть в пределах долга.'}];
    }
    if (!full && debtMinor === available[code]) return [{row,error:'Эта сумма покрывает весь долг. Выбери полное погашение.'}];
    return [{row,currency:code,paidMinor,debtMinor,rate,full}];
  });
}

function paintTransferTotal() {
  const parts = transferParts();
  const currency = form.elements.currency.value;
  for (const row of form.querySelectorAll('[data-debt]')) {
    const code = row.dataset.debt;
    const enabled = form.elements['apply-'+code].checked;
    row.querySelector('[data-allocation-fields]').hidden = !enabled;
    row.querySelector('[data-partial]').hidden = form.elements['mode-'+code].value==='full';
    const part = parts.find(part=>part.row===row);
    row.querySelector('[data-part-result]').textContent = !part ? '' : part.error
      || displayMinor(part.paidMinor,currency)+' → погашает '+displayMinor(part.debtMinor,code);
  }
  const total = parts.reduce((sum,part)=>sum+(part.paidMinor||0),0);
  form.querySelector('[data-transfer-total]').textContent = total ? 'Фактический перевод · '+displayMinor(total,currency) : '';
}

function expenseCategories(selected) {
  return `<fieldset class="category-picker"><legend>Категория</legend><div class="category-options">
    ${categories.map(category => {
      const [glyph, tone] = categoryVisual[category];
      return `<label class="tone-${tone}"><input type="radio" name="category" value="${escape(category)}" ${selected === category ? 'checked' : ''}>
        <span>${icon(glyph)}${escape(category)}</span></label>`;
    }).join('')}</div></fieldset>`;
}

function quickExpenseFields(item){return paymentFields('expenses',{...item,currency:item.currency||'AED',share:item.share??50})+expenseCategories(item.category||'Другое')+field('Что купили?','title',item.title,'text','required maxlength="250" placeholder="Например, кофе"')+editorGroup('Дата и заметка',field('Дата','date',item.date||today(),'date','required')+textarea('Заметка','note',item.note,2000));}
function placeCategoryPicker(selected) {
  return `<fieldset class="category-picker place-category-picker"><legend>Категория</legend><div class="category-options">
    ${placeCategories.map(id => {
      const [glyph, caption, short] = placeVisuals[id];
      return `<label class="place-color-${id}"><input type="radio" name="placeCategory" value="${id}" aria-label="${caption}" ${selected === id ? 'checked' : ''}>
        <span>${icon(glyph)}${short}</span></label>`;
    }).join('')}</div></fieldset>`;
}

function createFields(type, item) {
  const names = trip().settings.names;
  if (type === 'settings') {
    const settings = trip().settings;
    if(item.currencyOnly)return `<p class="meta">Курс указывается в AED за 1 единицу валюты. Существующие операции не пересчитываются.</p>`+pair(...currencies.slice(1).map(currency=>field(`AED за 1 ${currency}`,currency,settings.rates[currency]||'','number','min="0.000001" max="1000" step="any"')));
    if(item.limitsOnly)return pair(...names.map((name,i)=>field(`Личный лимит · ${name}, AED`,'personal'+i,settings.personal?.[i]||'','number','min="0" max="10000000" step="0.01"')));
    return field('Название поездки', 'name', settings.name, 'text', 'required maxlength="80"') +
      pair(field('Начало', 'start', settings.start, 'date'), field('Конец', 'end', settings.end, 'date')) +
      pair(field('Имя первой участницы', 'name0', names[0], 'text', 'required maxlength="45"'),
        field('Имя второй участницы', 'name1', names[1], 'text', 'required maxlength="45"'));
  }
  if (type === 'review') {
    const mine = comments(item);
    return select('Мнение', 'verdict', mine.verdict || '', [['', 'Без отметки'], 'Стоит того', 'Не стоит', 'Под вопросом']) +
      select('Оценка', 'rating', mine.rating || 0, [[0, 'Без оценки'], ...[1, 2, 3, 4, 5].map(i => [i, `${i} из 5`])]) +
      checkbox('Обязательно посетить','priority',mine.priority)+textarea('Комментарий', 'comment', mine.comment, 1000);
  }
  if (type === 'wish') {
    const retained = (item.files || []).map(file =>
      `<input type="hidden" name="keep-${escape(file.id)}" value="1">`).join('');
    return field('Название', 'title', item.title, 'text', 'required maxlength="250"')
      + placeCategoryPicker(item.category ?? (item.id ? undefined : 'other'))
      + field('Адрес','address',item.address,'text','maxlength="250"')
      + locationFields(item, type) + textarea('Заметка', 'note', item.note, 2000)
      + recordPhoto(item) + retained
      + '<label class="field">Фото (одно)<input type="file" name="files" accept="image/*"></label>'
      + checkbox('Убрать существующее фото', 'remove-route-photo', false);
  }
  if(type==='route'){const retained=(item.files||[]).map(f=>`<input type="hidden" name="keep-${escape(f.id)}" value="1">`).join('');return field('Название','title',item.title,'text','required maxlength="250"')+pair(field('День','date',item.date||today(),'date','required'),field('Время','time',item.time,'time'))+(item.wishId?`<p class="meta">${escape(trip().wish.find(w=>w.id===item.wishId)?.address||'Место из коллекции')}</p>`:'')+textarea('Заметка','note',item.note,2000)+recordPhoto(item)+retained+`<label class="field">Фото события (одно)<input type="file" name="files" accept="image/jpeg,image/png,image/webp,image/heic,image/heif"></label>`+checkbox('Убрать существующее фото','remove-route-photo',!!item.photoHidden);}
  let html = field(type === 'wish' ? 'Название места' : 'Название', 'title', item.title, 'text', 'required maxlength="250"');
  if (type === 'expenses') html = expenseCategories(item.category || 'Другое') + html;
  if (type === 'bookings') {
    html += select('Тип', 'kind', item.kind || kinds[0], kinds);
    html += pair(field('Дата начала', 'date', item.date, 'date'), field('Дата окончания', 'end', item.end, 'date'), 'form-dates');
    const times = pair(field('Время начала', 'time', item.time, 'time'), field('Время окончания', 'endTime', item.endTime, 'time'), 'form-dates');
    html += item.time || item.endTime ? times : editorGroup('Время', times);
  } else if (type === 'route') {
    html += pair(field('День', 'date', item.date, 'date', 'required'), field('Время начала', 'time', item.time, 'time'), 'form-dates');
  } else if (type !== 'wish') {
    html += field('Дата', 'date', item.date || today(), 'date', 'required');
  }
  if (type === 'wish' || type === 'route') {
    html += pair(field('Оценка на двоих, AED', 'price', item.price, 'number', maxMoney),
      checkbox('Место для еды', 'food', item.food ?? isFood(item.title || '')));
  }
  if (type === 'transfers') html += transferFields(item);
  if (['expenses', 'bookings'].includes(type)) html += paymentFields(type, item);
  if (['wish','bookings'].includes(type)) {
    html += field('Адрес', 'address', item.address, 'text', 'maxlength="250"');
    html += locationFields(item, type);
  }
  let details = '';
  if(validPlacePhoto(item.photo))html+=placePhoto(item)+checkbox('Оставить фотографию','keep-photo',true);
  if (type === 'bookings') details += field('Ссылка на бронь', 'link', item.link, 'url', 'maxlength="1200"');
  if (type === 'wish') details += field('Район', 'area', item.area, 'text', 'maxlength="80"');
  if (type === 'route' || type === 'wish') details += pair(field('Цена проверена', 'checked', item.checked, 'date'),
    field('Ссылка на источник цены', 'source', item.source, 'url', 'maxlength="1200"'));
  if (type === 'route') details += pair(field('Время окончания', 'endTime', item.endTime, 'time'), field('Время в дороге', 'travel', item.travel, 'text', 'maxlength="80"'));
  if (type === 'bookings') details += pair(field('Номер брони или рейса', 'reference', item.reference, 'text', 'maxlength="250"'), field('Багаж', 'luggage', item.luggage, 'text', 'maxlength="250"'));
  html += editorGroup('Детали записи', details + textarea('Заметка', 'note', item.note, 2000));
  const files = (item.files || []).map(file => checkbox('Оставить ' + escape(file.name), 'keep-' + file.id, true)).join('');
  return html + editorGroup('Вложения' + (item.files?.length ? ' · ' + item.files.length : ''),
    files + `<label class="field">Фото или PDF до ${maxAttachmentMb} МБ<input type="file" name="files" multiple accept="image/jpeg,image/png,image/webp,image/heic,image/heif,application/pdf"></label>`);
}

function setRate(useDefault) {
  const currency = form.elements.currency;
  const rate = form.elements.rate;
  if (!currency || !rate) return;
  rate.readOnly = currency.value === 'AED';
  rate.parentElement.hidden = rate.readOnly;
  if (rate.readOnly || useDefault || !rate.value) rate.value = trip().settings.rates[currency.value] || '';
}

function setBookingLabels() {
  if (!form.elements.kind) return;
  const hotel = form.elements.kind.value === 'Отель';
  const flight = form.elements.kind.value === 'Авиабилет';
  const names = hotel ? ['Дата заезда', 'Заезд с', 'Дата выезда', 'Выезд до']
    : flight ? ['Дата вылета', 'Вылет', 'Дата прилёта', 'Прилёт']
    : ['Дата начала', 'Время начала', 'Дата окончания', 'Время окончания'];
  for (const [i, fieldName] of ['date', 'time', 'end', 'endTime'].entries()) {
    form.elements[fieldName].parentElement.firstChild.textContent = names[i];
  }
  form.elements.luggage.parentElement.hidden = !flight;
}

function openEditor(type, id, preset = {}) {
  const key = type === 'review' ? 'wish' : type;
  const existing = id ? trip()[key]?.find(item => item.id === id) : undefined;
  if (id && !existing) return notify('Запись уже удалена.');
  pointPicker?.destroy();pointPicker=undefined;
  const item = existing ? (preset.assistantPatch ? {...existing,...preset.assistantPatch} : existing) : preset;
  edit = { type, id, item, original: key === 'settings' ? trip().settings : existing, files: new Map(), point: locationOf(item) };
  document.querySelector('#editor-title').textContent = type === 'settings' ? (item.currencyOnly?'Курсы валют':item.limitsOnly?'Лимиты расходов':'Настройки поездки')
    : type === 'review' ? 'Моё мнение · ' + item.title : labels[type];
  const source = preset.importText ? `<p class="meta">Проверь даты, адрес и сумму перед сохранением. Цену можно добавить позже.</p>
    <details><summary>Исходный текст</summary><pre class="import-original">${escape(preset.importText)}</pre></details>` : '';
  form.innerHTML = source + (preset.quick ? `<p class="meta">Сегодня · AED по умолчанию · можно изменить валюту и тип расхода</p>` : '') + (preset.quick&&type==='expenses'?quickExpenseFields(item):createFields(type, item)) + `<p class="form-error" role="alert" hidden></p>`
    + editActions('<button class="btn primary" type="submit">Сохранить</button>' +
      (id && type !== 'review' ? button('Удалить', 'delete', 'danger') : ''));
  form.dataset.editorType = preset.quick ? 'quick-expense' : type;
  setRate(false);
  setBookingLabels();
  paintAllocation();
  if (type === 'transfers') paintTransferFields(true);
  if (type === 'wish' && !id && validPlacePhoto(item.photo) && !(item.files||[]).some(isImageFile)) {
    const hint = document.createElement('p');
    hint.className = 'meta';
    hint.setAttribute('role','status');
    hint.textContent = 'Готовим фото к сохранению…';
    form.querySelector('.place-photo')?.after(hint);
    edit.sourcePhoto = downloadPlacePhoto(item.photo).catch(()=>null).then(file=>{
      hint.textContent = file ? 'Фото сохранится вместе с местом.' : 'Не удалось скачать фото. Ссылка на источник останется в карточке.';
      return file;
    });
  }
  const picker = form.querySelector('.location-picker');
  picker?.addEventListener('toggle', () => {
    if(!picker.open){pointPicker?.destroy();pointPicker=undefined;return;}
    if(pointPicker)return;
    pointPicker = mountMap(picker.querySelector('.editor-map'), {
      selection: edit.pickerStart||edit.point,
      pick: point => { edit.point = point;edit.pointCleared=false;form.querySelector('[data-point-label]').textContent = pointLabel(point); },
    });
  });
  showEditor();hydratePhotos(form);
  if(preset.quick)form.elements.amount?.focus();
  if (preset.showMap && picker) { picker.open = true; picker.scrollIntoView({ block: 'nearest' }); }
}

function showEditor() {
  if(edit?.type!=='assistant' && form.dataset.editorType==='assistant')delete form.dataset.editorType;
  const isPlace=edit?.type==='record'&&form.dataset.editorType==='place-record';
  dialog.classList.toggle('place-record',isPlace);
  dialog.classList.remove('place-record-expanded');
  dialog.querySelector('.place-drag-handle')?.remove();
  if(isPlace)dialog.querySelector('.dialog-header').insertAdjacentHTML('beforebegin',placeHandle('place-record-expand'));
  dialog.scrollTop = 0;
  form.scrollTop = 0;
  if (!dialog.open) { dialog.showModal(); if(document.activeElement?.id==='close-editor')document.activeElement.blur(); }
  dialog.scrollTop = 0;
  form.scrollTop = 0;
  adjustSheetForKeyboard();
}

function hotelFacts(item,amount,payment){const tile=(label,date,time)=>`<div><small>${label}</small><strong>${date?escape(day(date)):'Не указано'}</strong>${time?`<span>${escape(time)}</span>`:''}</div>`;return `<section class="hotel-facts"><div class="hotel-kicker">${iconBadge('bed','peach')}<span><small>Наш отель</small><strong>${escape(item.title)}</strong></span></div><div class="hotel-dates">${tile('Заезд',item.date,item.time)}${tile('Выезд',item.end,item.endTime)}</div>${item.address?`<p>${icon('pin')} ${escape(item.address)}</p>`:''}${item.reference?`<p class="meta">Номер брони · ${escape(item.reference)}</p>`:''}<p class="meta">${escape([amount,payment].filter(Boolean).join(' · '))}</p></section>`;}
function openRecord(type, id) {
  const item = trip()[type]?.find(record => record.id === id);
  if (!item) return notify('Запись уже удалена.');
  edit = { type: 'record' };
  form.dataset.editorType='record';
  document.querySelector('#editor-title').textContent = item.title;
  const isBooking = type === 'bookings';
  if (type === 'wish') {
    form.dataset.editorType='place-record';
    form.innerHTML = placeDetails(item);
    showEditor();
    hydratePhotos(form);
    return;
  }
  const isRoute = type === 'route';
  const linkedPlace=isRoute&&trip().wish.find(w=>w.id===item.wishId);
  const when = [day(item.date), item.time, item.end ? day(item.end) : '', item.endTime].filter(Boolean).join(' · ');
  const amount = isBooking && item.amount ? money(item.amount, item.currency) : isBooking
    ? (item.free ? 'Бесплатно' : 'Цена уточняется') : ['expenses','transfers'].includes(type)?money(item.amount,item.currency):totalPrice(item);
  const payment = isBooking && item.paid ? ['Оплачено', day(item.paidDate)].filter(Boolean).join(' · ') : '';
  const info = [when, isRoute?'':amount, payment, item.address, item.reference ? 'Номер ' + item.reference : '',
    item.luggage ? 'Багаж: ' + item.luggage : '', item.travel ? 'В дороге ' + item.travel : ''].filter(Boolean);

  const navLink = isBooking ? external(item.link, 'Открыть бронь') : external(item.link, 'Открыть ссылку');
  form.innerHTML = `${linkedPlace ? `<p class="place-category-label">${placeBadge(linkedPlace)}${escape(placeLabel(linkedPlace))}</p>` : ''}
    ${recordPhoto(item)||(!item.photoHidden?recordPhoto(linkedPlace):'')||(isBooking&&item.kind==='Отель'?'<div class="hotel-photo-placeholder">'+iconBadge('bed','peach')+'<span>Фото отеля можно добавить при редактировании</span></div>':'')}
    ${isBooking&&item.kind==='Отель'?hotelFacts(item,amount,payment):`<div class="record-facts">${info.map(line => `<p>${escape(line)}</p>`).join('')}</div>`}
    ${note(item)}${fileLinks(isBooking||isRoute?(item.files||[]).filter(f=>!isImageFile(f)):item.files)}
    <div class="actions record-links">${isBooking?mapLink(type,item):''}${isRoute?'':navLink}</div>
    <p class="form-error" role="alert" hidden></p>`
    + editActions(button('Изменить', 'edit', 'primary', actionData(type, id)));

  showEditor();hydratePhotos(form);
}

function openContextAdd() {
  const current = page();
  if (current === 'expenses') return openEditor('expenses', undefined, {date:today()});
  if (current === 'map') return openEditor('wish', undefined, {showMap:true});
  if (current === 'bookings') return openAddMenu('bookings');
  if (current === 'route' && section === 'wish') return openEditor('wish', undefined, { food: foodOnly });
  if (current === 'route') return openAddMenu('route', selectedDay);
  openAddMenu('');
}

function adjustSheetForKeyboard() {
  const typing = dialog.open && dialog.contains(document.activeElement)
    && document.activeElement.matches('input:not([type=checkbox]), textarea');
  const inset = typing && viewport && viewport.scale < 1.05
    ? Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop) : 0;
  dialog.style.setProperty('--keyboard-inset', inset + 'px');
}
viewport?.addEventListener('resize', adjustSheetForKeyboard);
viewport?.addEventListener('scroll', adjustSheetForKeyboard);
dialog.addEventListener('focusin', adjustSheetForKeyboard);
dialog.addEventListener('focusout', () => requestAnimationFrame(adjustSheetForKeyboard));

function openAddMenu(type, date = '') {
  edit = { type: 'add-menu' };
  document.querySelector('#editor-title').textContent = type === 'bookings' ? 'Добавить бронь' : type === 'route' ? 'Добавить план' : 'Что добавить?';
  const data = actionData(type) + ` data-date="${date}"`;
  const items = type
    ? button('Вручную', 'edit', 'primary', data) + button('Из документа', 'import', 'subtle', data)+(type==='route'?button('Из вишлиста','wish-picker','subtle',`data-date="${escape(date)}"`):'')
    : button('Расход', 'edit', 'primary', actionData('expenses')) + button('План', 'add-menu', 'subtle', actionData('route') + ` data-date="${selectedDay}"`)
      + button('Бронь', 'add-menu', 'subtle', actionData('bookings')) + button('Место', 'edit', 'subtle', actionData('wish'));
  form.innerHTML = `<div class="add-options">${items}</div>`;
  showEditor();
}

function savedPlace(title) {
  const key = placeKey(title);
  return key ? trip().wish.find(item => placeKey(item.title) === key) : undefined;
}

function openFoundPlace(found, { planDate, fromMap = false } = {}) {
  const existing = savedPlace(found.title);
  if (existing) {
    if (planDate === undefined) { openRecord('wish',existing.id); return; }
    if (trip().route.some(event => event.wishId === existing.id && (!planDate || event.date === planDate))) {
      notify('Это место уже есть в расписании.'); return;
    }
    openEditor('route',undefined,{...existing,id:undefined,wishId:existing.id,date:planDate||selectedDay||trip().settings.start||today()});
    return;
  }
  openEditor('wish',undefined,found);
  edit.mapPreviewSave = fromMap;
  edit.planAfterSave = planDate !== undefined;
  edit.linkedPlanDate = planDate;
}

function assistantHistoryKey(){return offlineKey?'dubai-assistant:'+offlineKey:'';}
function loadAssistantHistory(){try{const key=assistantHistoryKey(),rows=key?JSON.parse(localStorage.getItem(key)||'[]'):assistantHistory;return Array.isArray(rows)?rows.filter(x=>['user','assistant'].includes(x?.role)&&typeof x.content==='string').slice(-40):[];}catch{return [];}}
function storeAssistantHistory(){try{const key=assistantHistoryKey();if(key)localStorage.setItem(key,JSON.stringify(assistantHistory.slice(-40)));}catch{}}
function enrichAssistantDraft(d) {
  if (!d?.data || d.targetId || !['route','wish'].includes(d.type)) return d;
  const match=assistantRecentPlaces.find(p=>placeKey(p.title)===placeKey(d.data.title) && validLocation(p.location)
    && (!validLocation(d.data.location)||Math.hypot(p.location.lat-d.data.location.lat,p.location.lng-d.data.location.lng)<.012));
  if (!match) return d;
  return {...d,data:{...match,...d.data,location:d.data.location||match.location,address:d.data.address||match.address,
    category:validPlaceCategory(d.data.category)&&d.data.category!=='other'?d.data.category:match.category,
    photo:d.data.photo||match.photo,note:d.data.note||match.note}};
}
function mergeAssistantDrafts(incoming) {
  const fresh=incoming.filter(d=>['bookings','route','wish','expenses','transfers'].includes(d.type)&&d.data).map(enrichAssistantDraft);
  const geoKey=d=>d.targetId?d.type+':id:'+d.targetId:d.type==='wish'?'wish:'+placeKey(d.data.title):d.type==='route'?'route:'+placeKey(d.data.title)+':'+(d.data.date||d.planDate||''):'';
  const keys=new Set(fresh.map(geoKey).filter(Boolean));
  const prior=(assistantBatch?.drafts||[]).filter(d=>!keys.has(geoKey(d)));
  const unique=[];const seen=new Set();
  for(const d of fresh){const key=geoKey(d);if(key&&seen.has(key))continue;if(key)seen.add(key);unique.push(d);}
  return [...prior,...unique].slice(-8);
}
function chatMarkup(value){
  function inline(line){
    const pattern=/\*\*([^*\n]+)\*\*|`([^`\n]+)`|\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)|(https?:\/\/[^\s<>"']+)|\*([^*\n]+)\*/g;
    let out='',cursor=0;
    for(const match of line.matchAll(pattern)){
      out+=escape(line.slice(cursor,match.index));cursor=match.index+match[0].length;
      if(match[1])out+='<strong>'+escape(match[1])+'</strong>';
      else if(match[2])out+='<code>'+escape(match[2])+'</code>';
      else if(match[3])out+=external(match[4],match[3])||escape(match[0]);
      else if(match[5]){const url=match[5].replace(/[.,;:!?]+$/,'');out+=(external(url,url)||escape(url))+escape(match[5].slice(url.length));}
      else out+='<em>'+escape(match[6])+'</em>';
    }
    return out+escape(line.slice(cursor));
  }
  const lines=String(value||'').split(/\r?\n/);let out='',list='';
  const end=()=>{if(list){out+='</'+list+'>';list='';}};
  for(const line of lines){
    if(!line.trim())continue;
    const m=line.match(/^\s*(?:(\d+)\. |[-*] )(.*)$/);
    if(m){const tag=m[1]?'ol':'ul';if(list!==tag){end();out+='<'+tag+(m[1]&&Number(m[1])!==1?' start="'+Math.min(99999,Number(m[1]))+'"':'')+'>';list=tag;}out+='<li>'+inline(m[2])+'</li>';continue;}
    end();const heading=line.match(/^#{1,6}\s+(.*)$/);out+=heading?'<h4>'+inline(heading[1])+'</h4>':'<p>'+inline(line)+'</p>';
  }end();return out;
}
function assistantPayload(prompt,context,recentPlaces,history){
  const request={prompt,mode:'auto',context:{...context,recentPlaces:recentPlaces.slice(0,6).map((p,i)=>({n:i+1,title:String(p.title||'').slice(0,160),address:String(p.address||'').slice(0,160)}))},history:history.slice(-12).map(x=>({role:x.role,content:x.content.slice(0,1000)}))};
  const size=()=>new TextEncoder().encode(JSON.stringify(request)).length;
  while(size()>11000&&request.history.length)request.history.shift();
  while(size()>11000&&request.context.recentPlaces.length)request.context.recentPlaces.pop();
  return request;
}
function chatRows(rows){return rows.map(x=>`<div class="chat-${x.role==='user'?'user':'assistant'}">${x.role==='user'?escape(x.content):chatMarkup(x.content)}</div>`).join('');}
function scrollChat(){const log=form.querySelector('.assistant-log');if(log)requestAnimationFrame(()=>{log.scrollTop=log.scrollHeight;});}
function assistantDraftButtons() {
  const drafts=assistantBatch?.drafts;
  return drafts?.length ? `<div class="assistant-batch"><strong>${drafts.length===1?'Готовый черновик':'Черновики · проверяй по одному'}</strong>
    ${drafts.map((d,i)=>`<article class="smart-result"><strong>${escape(d.data.title)}</strong>${d.data.address?`<small>${escape(d.data.address)}</small>`:''}
      <small>${escape([labels[d.type],validPlaceCategory(d.data.category)?placeLabel(d.data):'',validLocation(d.data.location)?'Координаты найдены':d.type==='wish'?'Координаты не подтверждены':''].filter(Boolean).join(' · '))}</small>
      ${d.type==='wish' && !d.targetId ? (placePhoto(d.data)||'<small>Подтверждённое фото не найдено</small>') : ''}
      ${button('Открыть черновик','assistant-batch-review','subtle',`data-id="${i}"`)}</article>`).join('')}
    ${button('Очистить черновики','assistant-batch-clear','subtle')}</div>` : '';
}

function paintAssistant() {
  if (!dialog.open || edit?.type !== 'assistant') return;
  const result = assistantResult;
  const answer = form.querySelector('#assistant-answer');
  const submit = form.querySelector('.chat-send');
  submit.disabled = Boolean(assistantRequest);
  submit.textContent = assistantRequest ? '…' : '↑';
  form.querySelector('.assistant-history').innerHTML = chatRows(result ? assistantHistory.slice(0,-1) : assistantHistory);
  answer.hidden = false;
  if (assistantRequest) answer.innerHTML = '<p role="status">Готовлю ответ…</p>';
  else if (assistantFailure) answer.innerHTML = `<p>${escape(assistantFailure.message)}</p>
    ${button('Повторить отправку','assistant-retry','subtle')}${assistantDraftButtons()}`;
  else if (!result) {
    answer.innerHTML = assistantDraftButtons();
    answer.hidden = !answer.innerHTML;
  } else {
    const stale = pendingOffline() ? '<p class="meta">Есть локальные изменения, которых ещё нет на сервере.</p>' : '';
    const draft = edit.draft;
    answer.innerHTML = stale + chatMarkup(result.reply || (draft ? draft.data.title : 'Уточни, какую запись нужно добавить.'));
    if(draft) answer.innerHTML += `<strong>${escape(draft.data.title)}</strong>${button(draft.targetId?'Проверить изменения':'Проверить и сохранить','assistant-review','primary')}`;
    if (result.retryable) answer.innerHTML += button('Повторить поиск','assistant-retry-result','subtle');
    if (result.searchUrl) answer.innerHTML += `<div class="actions">${external(result.searchUrl,'Открыть публичный поиск в браузере')}</div>`;
    if (result.places?.length) answer.innerHTML += `<div class="smart-sources">${result.places.map((p,i)=>`<article class="smart-result">
      ${placePhoto(p)}<strong>${escape(p.title)}</strong><small>${escape(p.address||p.note||'')}</small>${external(p.link,'Источник')}
      ${button(result.planDate !== undefined ? 'В планы' : 'В коллекцию','assistant-place-result','subtle',`data-id="${i}"`)}</article>`).join('')}</div>`;
    if (result.existingPlaceId) answer.innerHTML += button('Открыть место','record','subtle',actionData('wish',result.existingPlaceId));
    if (result.sources?.length) answer.innerHTML += `<div class="smart-sources">${result.sources.map((x,i)=>`<article class="smart-result">
      ${external(x.url,(i+1)+'. '+x.title)}<small>${escape(x.snippet||'')}</small></article>`).join('')}</div>`;
    answer.innerHTML += assistantDraftButtons();
  }
  scrollChat();
}

function openAssistant(type = '', recordId='') {
  assistantHistory=loadAssistantHistory();
  edit = { type: 'assistant', context: {page:page(),day:selectedDay,...(recordId?{recordType:type,recordId}:{})} };
  if (assistantResult?.type && assistantResult.data) edit.draft = enrichAssistantDraft(assistantResult);
  document.querySelector('#editor-title').textContent = 'Помощник';
  form.dataset.editorType='assistant';
  form.innerHTML = `<div class="assistant-toolbar">${button('Очистить историю','assistant-clear-history','subtle')}</div>
    <div class="assistant-log" role="log" aria-live="polite">
      <div class="assistant-history"></div><div id="assistant-answer" class="assistant-answer" hidden></div></div>
    <div class="assistant-composer"><textarea name="prompt" rows="2" maxlength="1000" required placeholder="Напиши сообщение…" aria-label="Сообщение">${escape(assistantText)}</textarea>
      <button class="btn primary chat-send" type="submit" aria-label="Отправить">↑</button></div>`;
  showEditor();
  paintAssistant();
}

async function sendAssistant(prompt, context, history) {
  if (assistantRequest || !prompt) return;
  const job = { prompt, context, history, session:readSession(), slot:state.slot };
  assistantRequest = job;
  assistantResult = assistantFailure = undefined;
  if (edit?.type === 'assistant') edit.draft = null;
  paintAssistant();
  try {
    let result;
    if (navigator.onLine && !assistantConsent) throw Error('Подтверди отправку данных облачному помощнику, отправив сообщение ещё раз.');
    if (navigator.onLine) result = await api('assistant','POST',assistantPayload(prompt,context,assistantRecentPlaces,history));
    else {
      const localDraft = localAssistant(prompt, trip().settings.start || today());
      if (!localDraft.type || !localDraft.data || ['expenses','transfers','help'].includes(localDraft.type)) {
        throw Error('Нет интернета. Сообщение сохранено.');
      }
      result = { ...localDraft, mode:'quick', reply:'Офлайн · черновик по тексту. Внешние сведения не проверены.' };
    }
    if (assistantRequest !== job || readSession() !== job.session || state?.slot !== job.slot) return;
    if(result.places?.length) assistantRecentPlaces=result.places.slice(0,6);
    if (Array.isArray(result.drafts) && result.drafts.length) assistantBatch={drafts:mergeAssistantDrafts(result.drafts)};
    if(result.retryable) result.retryJob={prompt,context,history};
    assistantResult = result;
    if(edit?.type==='assistant') edit.draft = ['bookings','route','wish','expenses','transfers'].includes(result.type) && result.data ? enrichAssistantDraft(result) : null;
    assistantHistory.push({role:'assistant',content:[String(result.reply||result.data?.title||''),...(result.places||[]).map((p,i)=>`${i+1}. ${p.title} · ${p.address||''}`),...(result.sources||[]).map((x,i)=>`${i+1}. ${x.title} · ${x.url}`)].join('\n').slice(0,20000)});
    assistantHistory=assistantHistory.slice(-40);
    storeAssistantHistory();
  } catch (error) {
    if (assistantRequest === job) assistantFailure = { ...job, message: error.message || 'Не удалось получить ответ.' };
  } finally {
    if (assistantRequest === job) { assistantRequest = undefined; paintAssistant(); }
  }
}

let assistantConsent = false;
function submitAssistant(event) {
  event.preventDefault();
  const field = form.elements.prompt;
  const prompt = field.value.trim();
  if (assistantRequest || !prompt) return;
  if (navigator.onLine && !assistantConsent) {
    if (!confirm('Разрешить отправку сообщений и нужных данных поездки облачному помощнику Yandex AI на время работы приложения? Для поиска названия мест могут передаваться поисковым сервисам.')) return;
    assistantConsent = true;
  }
  const prior = assistantHistory.slice();
  assistantHistory.push({role:'user',content:prompt});
  assistantHistory=assistantHistory.slice(-40);
  storeAssistantHistory();
  field.value = assistantText = '';
  void sendAssistant(prompt,edit.context,prior);
}

function openImport(target, original = '', date = '') {
  edit = { type: 'import', target };
  document.querySelector('#editor-title').textContent = target === 'route' ? 'Импорт плана' : 'Импорт бронирования';
  form.innerHTML = `<label class="field">Фото, скриншот или одностраничный PDF до ${maxImportMb} МБ<input name="image" type="file" accept="image/png,image/jpeg,application/pdf"></label>
    <p class="meta">Перед отправкой файла в Яндекс приложение попросит подтверждение.</p>
    ${target === 'route' ? field('Дата по умолчанию', 'date', date || selectedDay || trip().settings.start || today(), 'date', 'required') : ''}
    ${editorGroup('Вставить текст', textarea('Текст из документа или переписки', 'raw', original, 12000))}
    <p class="form-error" role="alert" hidden></p>`
    + editActions('<button class="btn primary" type="submit">Подготовить черновик</button>');
  if (original) form.querySelector('.editor-extra').open = true;
  showEditor();
}

function routeReview(rows, original, date) {
  edit = { type: 'import-review', rows, original, date };
  const rowFields = rows.map((row, i) => `<fieldset class="import-row">
    <legend>${i + 1}. ${escape(row.title)}</legend>
    ${checkbox('Включить в маршрут', 'include' + i, true)}
    ${field('Название', 'title' + i, row.title, 'text', 'maxlength="250"')}
    ${pair(field('Дата', 'date' + i, row.date, 'date'), field('Время', 'time' + i, row.time, 'time'))}
    ${pair(field('Окончание', 'end' + i, row.endTime, 'time'), field('Оценка на двоих, AED', 'price' + i, row.price, 'number', maxMoney))}
    ${checkbox('Еда', 'food' + i, row.food)}
    </fieldset>`).join('');
  document.querySelector('#editor-title').textContent = 'Проверьте события';
  form.innerHTML = `<p class="meta">Отметьте нужные строки. Пустое время оставит событие без времени.</p>${rowFields}
    <p class="form-error" role="alert" hidden></p>
    <div class="actions"><button type="submit" class="btn primary">Добавить в маршрут</button>${button('К исходному тексту', 'import-back', 'subtle')}</div>`;
}

async function submitImport(event) {
  event.preventDefault();
  const active = edit;
  const values = new FormData(form);
  const submit = form.querySelector('[type=submit]');
  submit.disabled = true;
  try {
    if (active.type === 'import') {
      let raw = String(values.get('raw') || '').trim();
      const image = values.get('image');
      if (!raw && image?.size) {
        if (image.size > maxImportMb * 1024 * 1024) throw new Error(`Файл должен быть не больше ${maxImportMb} МБ.`);
        if (!confirm('Отправить выбранный файл в Yandex Vision для распознавания текста?')) return;
        submit.textContent = 'Распознаём…';
        raw = (await api('recognize', 'POST', image)).text;
        form.elements.raw.value = raw;
      }
      if (!raw) throw new Error('Выберите файл или вставьте текст.');
      if (active.target === 'route') {
        const rows = planDraft(raw, values.get('date'), trip().settings.start);
        if (!rows.length) throw new Error('Событий не найдено. Проверьте текст.');
        routeReview(rows, raw, values.get('date'));
      } else {
        dialog.close();
        openEditor('bookings', undefined, { ...bookingDraft(raw, trip().settings.start || today()), importText: raw });
      }
      return;
    }
    const rows = active.rows.flatMap((row, i) => {
      if (!values.has('include' + i)) return [];
      const title = values.get('title' + i).trim();
      const date = values.get('date' + i);
      const time = values.get('time' + i);
      const endTime = values.get('end' + i);
      if (!title || !date) throw new Error('Укажите название и дату в строке ' + (i + 1) + '.');
      if (endTime && (!time || endTime < time)) throw new Error('Проверьте время в строке ' + (i + 1) + '.');
      const price = values.get('price' + i);
      return [{ id: randomId(), title, date, time, endTime, price: price === '' ? null : Number(price), share: 50,
        food: values.has('food' + i), note: '', files: [], address: '', link: '', source: '', checked: '', travel: '', done: false }];
    });
    if (!rows.length) throw new Error('Выберите хотя бы одно событие.');
    await changeTrip(next => { next.route.push(...rows); });
    dialog.close();
    notify('Добавлено в маршрут · ' + rows.length);
  } catch (error) { showError(form, error); }
  finally {
    submit.disabled = false;
    if (active.type === 'import') submit.textContent = 'Подготовить черновик';
  }
}

function showError(container, error) {
  const element = container.querySelector('.form-error');
  if(!element){notify(error.message||'Не удалось выполнить действие.');return;}
  element.textContent = error.message || 'Не удалось сохранить. Проверьте подключение.';
  element.hidden = false;
}

async function changeTrip(update,newUploads=[]) {
  writes++;
  try {
    if (cloud && offlineKey && offlineDoc) {
      await locked(async()=>{
        // Re-run the edit on the newest local state if a sync completed during form handling.
        const draft=structuredClone(trip()); update(draft);
        if(!validTrip(draft)) throw new Error('Проверьте данные.');
        if(!validTransferChanges(trip(),draft)) throw Error('Остаток долга изменился. Открой перевод заново и проверь сумму.');
        await persistOffline({base:offlineDoc.base,local:draft,uploads:[...(offlineDoc.uploads||[]),...newUploads]}); showLocal();
      });
      offlineError=''; render(); void syncOffline(); return;
    }
    const next=structuredClone(trip()); update(next);
    if(!validTrip(next)) throw new Error('Проверьте даты, суммы и обязательные поля.');
    if(!validTransferChanges(trip(),next)) throw Error('Остаток долга изменился. Открой перевод заново и проверь сумму.');
    state = await api('trip', 'PUT', { rev: state.rev, trip: next });
    render();
  } catch (error) {
    if (error.status === 409 && error.data?.trip) {
      state = error.data;
      render();
    }
    throw error;
  } finally { writes--; }
}

function unchanged(key, id, original, type) {
  const latest = key === 'settings' ? trip().settings : trip()[key].find(item => item.id === id);
  if (type === 'review' && latest) {
    return equal(latest.reviews?.[state.slot],original.reviews?.[state.slot]);
  }
  return equal(latest,original);
}

async function compressTripPhoto(file) {
  if (!file.type.startsWith('image/')) return file;
  const url = URL.createObjectURL(file);
  const image = new Image();
  const resize = async () => {
    image.src = url;
    await image.decode();
    const scale = Math.min(1,1400/Math.max(image.naturalWidth,image.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1,Math.round(image.naturalWidth*scale));
    canvas.height = Math.max(1,Math.round(image.naturalHeight*scale));
    canvas.getContext('2d').drawImage(image,0,0,canvas.width,canvas.height);
    return new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',.76));
  };
  try {
    const blob = await withPhotoTimeout(()=>resize().catch(()=>{throw Error('Не удалось открыть фото. Попробуй JPG или PNG.');}));
    if (!blob || blob.size>maxAttachmentMb*1024*1024) throw Error('Фото слишком большое. Попробуй файл меньшего размера.');
    return new File([blob],file.name.replace(/\.[^.]+$/,'')+'.jpg',{type:'image/jpeg'});
  } finally { image.removeAttribute('src'); URL.revokeObjectURL(url); }
}
async function saveEditor(event) {
  event.preventDefault();
  const submit = form.querySelector('[type=submit]');
  submit.disabled = true;
  const draft = edit;
  const { type, id, item, original } = draft;
  const key = type === 'review' ? 'wish' : type;
  const data = new FormData(form);
  const text = name => String(data.get(name) || '').trim();
  const numeric = name => Number(text(name));
  const optional = name => text(name) === '' ? null : numeric(name);
  const fields = names => Object.fromEntries(names.map(name => [name, text(name)]));
  try {
    let update, sourcePhotoFailed = false;const newUploads=[];
    if (!unchanged(key, id, original, type)) throw new Error('Эта запись изменилась в другом окне. Откройте её заново.');
    if (type === 'settings'&&item.currencyOnly){const rates={AED:1,RUB:numeric('RUB'),USD:numeric('USD')};update=next=>{Object.assign(next.settings,{rates,ratesMode:'manual',ratesUpdatedAt:new Date().toISOString()});};}
    else if (type === 'settings'&&item.limitsOnly){const personal=[numeric('personal0'),numeric('personal1')];update=next=>{next.settings.personal=personal;};}
    else if (type === 'settings') {
      const start = text('start');
      const end = text('end') || (start ? daysFrom(start, 3) : '');
      if ((end && !start) || (start && end < start)) throw new Error('Проверьте начало и конец поездки.');
      const settings = { name: text('name'), start, end, names: [text('name0'), text('name1')] };
      update = next => { next.settings = {...next.settings,...settings}; };
    } else if (type === 'review') {
      const review = { verdict: text('verdict'), rating: numeric('rating'), comment: text('comment'), priority:data.has('priority') };
      const slot = state.slot;
      update = next => {
        const place = next.wish.find(place => place.id === id);
        place.reviews ||= [null, null];
        place.reviews[slot] = review.verdict || review.rating || review.comment || review.priority ? review : null;
      };
    } else {
      const record = { id: id || randomId(), ...fields(['title', 'note', 'date']), files: [] };
      if (type === 'transfers') {
        if (item.id && !item.allocations && !data.has('allocate-legacy')) {
          Object.assign(record,{amount:numeric('legacy-amount'),currency:item.currency,rate:item.rate,payer:item.payer});
        } else {
          const currency = text('currency');
          const parts = transferParts();
          if (!parts.length) throw Error('Выбери задолженность для погашения.');
          if (parts.some(part=>part.error)) throw Error(parts.find(part=>part.error).error);
          const allocations = parts.map(({row,...part})=>part);
          const total = allocations.reduce((sum,part)=>sum+part.paidMinor,0);
          if (total>1e8) throw Error('Максимальная сумма перевода — 1 000 000.');
          Object.assign(record,{amount:total/100,currency,rate:item.currency===currency && item.rate || trip().settings.rates[currency] || 1,payer:numeric('payer'),allocations});
        }
      }
      if (['expenses', 'bookings'].includes(type)) {
        const amount = numeric('amount');
        const currency = text('currency');
        const rate = amount ? numeric('rate') : 1;
        if (amount > 0 && !rate) throw new Error('Укажите курс к AED для этой записи.');
        if (form.elements.share && (!form.elements.share.validity.valid || text('share')==='')) throw Error('Укажите долю от 0 до 100%.');
        Object.assign(record, { amount, currency, rate, payer: numeric('payer'), share: numeric('share') });
      }
      if (type === 'expenses') {Object.assign(record, { category: text('category'), routeId: item.routeId || '' });if(validLocation(draft.point))record.location=draft.point;}
      if(type==='transfers'&&validLocation(draft.point))record.location=draft.point;
      if(['expenses','transfers'].includes(type)&&!draft.pointCleared&&!draft.point){const pt=locationFromLink(text('link'));if(pt)record.location=pt;}
      if (['route', 'wish', 'bookings'].includes(type)) Object.assign(record, fields(['address', 'link']));
      if(['route','wish'].includes(type)){record.link=item.link||'';record.address=type==='route'?(trip().wish.find(w=>w.id===item.wishId)?.address||item.address||''):(text('address'));}
      if (['route', 'wish', 'bookings'].includes(type)) {
        if(validPlacePhoto(item.photo)&&(data.has('keep-photo')||['route','wish'].includes(type)&&!data.has('remove-route-photo')&&!data.getAll('files').some(f=>f.size))) record.photo=item.photo;
        const mapUrl = type === 'bookings' ? text('mapUrl') : text('link');
        const fromLink = locationFromLink(mapUrl);
        const point = draft.point || (draft.pointCleared ? null : fromLink);
        if (point) record.location = point;
        if (type === 'bookings') record.mapUrl = mapUrl;
      }
      if (type === 'wish' || type === 'route') Object.assign(record, fields(['source', 'checked']), { price: optional('price') });
      if (type === 'wish' || type === 'route') record.food = data.has('food');
      if (type === 'wish') Object.assign(record, {area:item.area||'',reviews:item.reviews||[null,null],price:item.price??null,food:!!item.food,source:item.source||'',checked:item.checked||''});
      if (type === 'wish') {
        const category = data.get('placeCategory');
        if (validPlaceCategory(category)) {
          record.category = category;
          record.food = category === 'cafe' || category === 'restaurant';
        }
      }
      if (type === 'route') {
        Object.assign(record, {time:text('time'),endTime:item.endTime||'',travel:item.travel||'',done:!!item.done,wishId:item.wishId||'',share:item.share??50,price:item.price??null,food:!!item.food,source:item.source||'',checked:item.checked||''});
        if(record.endTime&&(!record.time||record.endTime<record.time))record.endTime='';
        if (record.endTime && (!record.time || record.endTime < record.time)) throw new Error('Укажите время начала перед окончанием.');
      }
      if (type === 'bookings') {
        Object.assign(record, fields(['time', 'endTime', 'end', 'kind', 'reference', 'luggage']),
          { paid: data.has('paid'), free: data.has('free'), category: bookingCategory[text('kind')] });
        if (record.paid) record.paidDate = text('paidDate') || today();
        if (record.paid && !record.amount && !record.free) throw new Error('Укажите сумму оплаченной брони или отметьте, что она бесплатная.');
        if (record.amount && record.free) throw new Error('У бесплатной брони оставьте сумму пустой.');
      }
      if(type==='expenses' && !id){const matches=duplicateExpenses(trip(),record);if(matches.length&&!confirm('Возможный дубль: '+matches.map(x=>x.title+' · '+money(x.amount,x.currency)).join('; ')+'\nСохранить отдельную покупку?'))return;}
      let selected = data.getAll('files').filter(file => file.size);
      if(['route','bookings','wish'].includes(type))selected=await Promise.all(selected.map(file=>compressTripPhoto(file)));
      if (type==='wish' && draft.sourcePhoto && !selected.length && !data.has('remove-route-photo')) {
        const file = await draft.sourcePhoto;
        if (file) {
          selected.push(file);
          record.photo = {...item.photo,stored:true};
        } else {
          record.photo = {...item.photo,stored:false};
          sourcePhotoFailed = true;
        }
      }
      if(type==='route')record.photoHidden=!!data.has('remove-route-photo')&&!selected.length;
      const inherited = (item.files || []).filter(file => data.has('keep-' + file.id)&&!(['route','wish'].includes(type)&&(selected.length||data.has('remove-route-photo'))&&/\.(jpe?g|png|webp|heic|heif)$/i.test(file.name)));
      if(['route','wish'].includes(type)&&selected.length>1)throw Error('Выберите только одно фото');
      if (inherited.length + selected.length > 6 || selected.some(file => file.size > maxAttachmentMb * 1024 * 1024)) {
        throw new Error(`Можно прикрепить до 6 файлов по ${maxAttachmentMb} МБ.`);
      }
      if(selected.length && !navigator.onLine && !(cloud&&offlineKey&&offlineDoc)) throw new Error('Локальное хранилище недоступно. Для вложений нужен интернет.');
      for (const [index, file] of selected.entries()) {
        const cacheKey = [index, file.name, file.size, file.lastModified].join('/');
        if(cloud&&offlineKey&&offlineDoc){
          const mime=file.type||'';
          if(!['application/pdf','image/jpeg','image/png','image/webp','image/heic','image/heif'].includes(mime))throw new Error('Выберите PDF, JPG, PNG, WebP или HEIC.');
          const temp={id:randomId(),name:file.name.slice(0,200)||'Вложение'};
          newUploads.push({...temp,mime,blob:file});record.files.push(temp);
        }else{
          if (!draft.files.has(cacheKey)) draft.files.set(cacheKey, await api('attachments', 'POST', file));
          record.files.push(draft.files.get(cacheKey));
        }
      }
      record.files.unshift(...inherited);
      update = next => {
        if (type === 'wish' && !id && next.wish.some(item => placeKey(item.title) && placeKey(item.title) === placeKey(record.title))) {
          throw new Error('Место с таким названием уже есть в коллекции.');
        }
        if (type === 'expenses' && !id && record.routeId && next.expenses.some(expense => expense.routeId === record.routeId)) {
          throw new Error('Оплата этого события уже записана.');
        }
        if (type === 'route' && !id && record.wishId && next.route.some(event => event.wishId === record.wishId && event.date === record.date)) {
          throw new Error('Место уже добавлено в маршрут.');
        }
        next[key] = id ? next[key].map(entry => entry.id === id ? record : entry) : [...next[key], record];
      };
    }
    await changeTrip(next=>{if(!unchanged(key,id,original,type))throw new Error('Запись обновилась. Откройте её заново.');update(next);},newUploads);
    if(draft.batchDraft&&assistantBatch){assistantBatch.drafts=assistantBatch.drafts.filter(d=>d!==draft.batchDraft);if(assistantBatch.drafts.length&&!draft.planAfterSave)openAssistant();else{if(!assistantBatch.drafts.length)assistantBatch=null;dialog.close();}}else dialog.close();
    if(draft.mapPreviewSave){mapPreview=null;activePin='';if(page()==='map')render();}
    if(draft.planAfterSave){const place=trip().wish.find(w=>w.title===text('title'));if(place)openEditor('route',undefined,{...place,id:undefined,wishId:place.id,date:draft.linkedPlanDate||selectedDay||trip().settings.start||today()});}
    notify(sourcePhotoFailed ? 'Место сохранено · фото по ссылке' : newUploads.length && pendingOffline() ? 'Фото сохранено на устройстве · ожидает отправки' : 'Сохранено');
  } catch (error) { showError(form, error); }
  finally { submit.disabled = false; }
}

function randomId() {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = bytes[6] & 15 | 64;
  bytes[8] = bytes[8] & 63 | 128;
  const hex = [...bytes].map(value => value.toString(16).padStart(2, '0')).join('');
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-');
}

form.addEventListener('input', event => { if (edit?.type==='assistant' && event.target.name==='prompt') assistantText=event.target.value; if(edit?.type==='global-search'&&event.target.name==='query')paintGlobalSearch(); });
form.addEventListener('input', event => {
  if (edit?.type === 'transfers' && /^(?:fx|paid)-/.test(event.target.name)) paintTransferTotal();
  if (['amount','share'].includes(event.target.name)) paintAllocation();
});
form.addEventListener('change', event => {
  if (edit?.type === 'transfers') {
    if (['payer','currency','allocate-legacy'].includes(event.target.name)) paintTransferFields();
    else if (/^(?:mode|apply)-/.test(event.target.name)) paintTransferTotal();
  }
  if (event.target.name === 'currency') {setRate(true);paintAllocation();}
  if (event.target.name === 'ownership') changeOwnership();
  if (event.target.name === 'placeCategory' && edit?.type === 'wish') edit.categoryChosen = true;
  if (event.target.name === 'kind') setBookingLabels();
  if (event.target.name === 'mapUrl' || event.target.name === 'link' && edit?.type !== 'bookings') {
    const point = locationFromLink(event.target.value);
    if (!point) return;
    edit.point = point;
    edit.pointCleared = false;
    const label = form.querySelector('[data-point-label]');
    if (label) label.textContent = pointLabel(point);
    pointPicker?.setPoint(point);
  }
});
form.addEventListener('submit', event => {
  if (edit?.type === 'assistant') return submitAssistant(event);
  if(edit?.type==='global-search'){event.preventDefault();return paintGlobalSearch();}
  if(edit?.type==='map-search'){event.preventDefault();const q=form.elements.query.value.trim();const mapped=allMapMarkers(trip());const matches=[...mapped,...trip().wish.filter(w=>!mapped.some(m=>m.refs.some(r=>r.key==='wish:'+w.id))).map(w=>({...w,key:'wish:'+w.id}))].filter(m=>[m.title,m.address].join(' ').toLowerCase().includes(q.toLowerCase()));form.querySelector('#map-local-results').innerHTML=matches.map(m=>button(m.title,'map-search-local','subtle',`data-id="${escape(m.key)}"`)).join('');if(!navigator.onLine){form.querySelector('#photo-results').textContent='Офлайн · поиск только по сохранённым точкам';return;}const active=edit,output=form.querySelector('#photo-results'),submit=form.querySelector('[type=submit]');form.querySelector('.form-error').hidden=true;submit.disabled=true;output.textContent='Ищем…';(async()=>{try{const result=await api('places','POST',{query:form.elements.query.value.trim(),provider:'auto'});if(edit!==active||!dialog.open)return;placeResults=result.results||[];output.innerHTML=placeResults.length?'<p class="meta">'+escape(result.provider||'')+'</p>'+placeResults.map((p,i)=>`<article class="smart-result"><strong>${escape(p.title)}</strong><small>${escape(p.address||'')}</small>${validLocation(p.location)?button('На карте','map-result-preview','subtle',`data-id="${i}"`):''}${validLocation(p.location)?button('Сохранить место','place-result','subtle',`data-id="${i}"`):''}</article>`).join(''):'<p>Ничего не найдено.</p>'+external(maps(q),'Искать в Google Maps');}catch(e){if(edit===active){output.innerHTML=external(maps(q),'Искать в Google Maps');showError(form,e);}}finally{submit.disabled=false;}})();return;}
  if(edit?.type==='record-photo'){
    event.preventDefault();const activeEdit=edit,submit=form.querySelector('[type=submit]'),output=form.querySelector('#photo-results');submit.disabled=true;output.textContent='Ищем…';
    (async()=>{try{const result=await api('places','POST',{query:form.elements.query.value.trim(),provider:'wiki'});if(edit!==activeEdit||!dialog.open)return;placeResults=(result.results||[]).filter(x=>validPlacePhoto(x.photo));output.innerHTML=placeResults.length?placeResults.map((p,i)=>`<article class="smart-result">${placePhoto(p)}<strong>${escape(p.title)}</strong>${button('Использовать фото','choose-record-photo','subtle',`data-id="${i}"`)}</article>`).join(''):'<p>Подходящих фото с проверенной лицензией не найдено.</p>';}catch(error){if(edit===activeEdit)output.textContent=error.message;}finally{submit.disabled=false;}})();return;
  }
  if (edit?.type === 'import' || edit?.type === 'import-review') return submitImport(event);
  return saveEditor(event);
});
form.addEventListener('paste', event => {
  if (edit?.type !== 'import') return;
  const file = [...event.clipboardData.files].find(item => ['image/png', 'image/jpeg'].includes(item.type));
  if (!file) return;
  event.preventDefault();
  const data = new DataTransfer();
  data.items.add(file);
  form.elements.image.files = data.files;
  form.elements.image.focus();
});
document.querySelector('#close-editor').addEventListener('click', () => {
  const picker=form.querySelector('.location-picker[open]');if(picker){delete edit.pickerStart;picker.open=false;return;}if (edit?.type==='assistant' || !form.querySelector('[type=submit]')?.disabled) dialog.close();
});
dialog.addEventListener('cancel', event => {
  const picker=form.querySelector('.location-picker[open]');if(picker){event.preventDefault();delete edit.pickerStart;picker.open=false;return;}if (edit?.type!=='assistant' && form.querySelector('[type=submit]')?.disabled) event.preventDefault();
});
dialog.addEventListener('close', () => {
  if (dialog.open) return;
  if(document.activeElement instanceof HTMLElement&&!document.activeElement.matches('input,textarea,select'))document.activeElement.blur();
  pointPicker?.destroy();
  pointPicker = undefined;
  delete form.dataset.editorType;
  dialog.classList.remove('place-record','place-record-expanded');
  dialog.querySelector('.place-drag-handle')?.remove();
});

app.addEventListener('submit', async event => {
  const target = event.target;
  event.preventDefault();
  if(target.id==='checklist-form'){const title=String(new FormData(target).get('title')||'').trim();if(!title)return;try{await changeTrip(next=>{const list=next.settings.checklist||{};if(Object.keys(list).length>=200)throw new Error('Лимит списка — 200 записей.');next.settings.checklist={...list,[randomId()]:{title,done:false}};});}catch(e){notify(e.message);}return;}
  if (target.id === 'place-search') {
    const query = new FormData(target).get('query').trim();
    if (!query) return;
    const output=target.parentElement.querySelector('#place-results'); const submit=target.querySelector('[type=submit]');
    submit.disabled=true; output.textContent='Ищем…';
    try {if(safeHttp(query)){output.textContent='';openEditor('wish',undefined,{link:query,location:locationFromLink(query)});return;}
      const result=await api('places','POST',{query,provider:new FormData(target).get('provider')}); placeResults=result.results||[];
      output.innerHTML='<p class="meta">'+escape(result.provider)+'</p>'+ (placeResults.length?placeResults.map((p,i)=>`<article class="smart-result">${placePhoto(p)}<strong>${escape(p.title)}</strong><small>${escape(p.address||p.note||'')}</small><div class="actions">${external(p.link,'Источник')}${button('В вишлист','place-result','subtle',`data-id="${i}"`)}</div></article>`).join(''):'<p>Ничего не найдено.</p>')+external(maps(query),'Открыть Google Maps');
    } catch(error){output.innerHTML='<p>'+escape(error.message)+'</p>'+external(maps(query),'Открыть Google Maps');} finally {submit.disabled=false;}
    return;
  }
  if (target.id !== 'auth') return;
  const submit = target.querySelector('button');
  submit.disabled = true;
  try {
    const fields = Object.fromEntries(new FormData(target));
    const authenticated = await api(target.dataset.mode, 'POST', { ...fields, invite: inviteToken() });
    if(recovery && authenticated.slot!==recovery.doc.base.slot){storeSession(recovery.token);throw new Error('Войдите под тем же аккаунтом, чтобы восстановить локальные изменения.');}
    state=authenticated;
    if(cloud && state?.trip){
      const old=recovery;await initOffline();
      if(old){
        if(!offlineKey){storeSession(old.token);state={setup:false};throw new Error('Не удалось восстановить локальную базу.');}
        try{await persistOffline(old.doc);}catch(error){storeSession(old.token);offlineKey=old.key;offlineDoc=old.doc;state={setup:false};throw error;}
        recovery=null;showLocal();void syncOffline();
      }else if(offlineKey){try{await persistOffline({base:state,local:state.trip,uploads:[]});}catch{offlineKey='';offlineError='Локальное хранилище недоступно';}}
    }
    history.replaceState(null, '', '#home');
    render();
    void updateDashboardQuote().catch(() => {});
  } catch (error) { showError(target, error); }
  finally { submit.disabled = false; }
});

app.addEventListener('input',event=>{if(event.target.id==='convert-amount')paintConverter();});
app.addEventListener('change', event => {
  if(['convert-amount','convert-from','convert-to'].includes(event.target.id)){paintConverter();return;}
  if (event.target.matches('[data-avatar-slot]')) { void saveAvatar(event.target.files?.[0], Number(event.target.dataset.avatarSlot)).catch(error=>notify(error.message || 'Не удалось сохранить фото')); return; }
  const { id, value } = event.target;
  if (id === 'plan-day') selectedDay = value;
  else if (id === 'map-filter') { mapFilter = value; activePin = ''; }
  else if (id === 'map-place-category') mapPlaceCategory = value === 'uncategorized' || validPlaceCategory(value) ? value : '';
  else return;
  render();
  document.getElementById(id)?.focus({ preventScroll: true });
});

async function actions(event) {
  const control = event.target.closest('button[data-action], a[data-action="route-section"], .donut-seg[data-action="category-toggle"]');
  if (!control || !state?.trip || control.disabled) return;
  if (control.matches('a')) {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
  }
  const { action, type, id, date, mode, food } = control.dataset;
  try {
    if (action === 'remove-avatar' && ['0','1'].includes(id)) { await changeTrip(next=>{next.settings.avatars={...(next.settings.avatars||{}),[id]:''};});localStorage.removeItem(avatarKey(Number(id)));return; }
    if (action === 'converter-settings') { openConverterSettings(); return; }
    if (action === 'converter-refresh') {
      if (await updateDashboardQuote(true)) notify('Онлайн-курс обновлён');
      return;
    }
    if(action==='convert-swap'){const a=app.querySelector('#convert-from'),b=app.querySelector('#convert-to');[a.value,b.value]=[b.value,a.value];paintConverter();return;}
    if (action === 'assistant') openAssistant(type);
    if (action === 'record-assistant') openAssistant(type,id);
    if (action === 'place-result') { const found=placeResults[Number(id)]; if(found) openFoundPlace(found); return; }
    if (action === 'record') openRecord(type, id);
    if(action==='record-photo'){
      const item=trip()[type]?.find(r=>r.id===id);if(!item)return;
      edit={type:'record-photo',recordType:type,recordId:id,original:item};
      document.querySelector('#editor-title').textContent='Фото места';
      form.innerHTML=`<p class="meta">Проверь, что изображение относится именно к этому месту. Источник: Wikimedia Commons.</p><label class="field">Название<input name="query" value="${escape(item.title)}" maxlength="200" required></label><div id="photo-results" aria-live="polite"></div><p class="form-error" role="alert" hidden></p>${editActions('<button type="submit" class="btn primary">Найти фото</button>')}`;showEditor();
    }
    if(action==='choose-record-photo'){
      if(edit?.type!=='record-photo')return;const found=placeResults[Number(id)],target=edit;
      if(!validPlacePhoto(found?.photo)||!confirm('Использовать эту фотографию для записи?'))return;
      await changeTrip(next=>{const record=next[target.recordType].find(r=>r.id===target.recordId);if(!equal(record,target.original))throw new Error('Запись изменилась. Открой её заново.');record.photo=found.photo;});openRecord(target.recordType,target.recordId);
    }
    if (action === 'quick-add') openContextAdd();
    if(action==='global-search') openGlobalSearch();
    if(action==='search-checklist'){dialog.close();location.hash='profile';setTimeout(()=>document.querySelector('#checklist-form')?.scrollIntoView({block:'center'}),80);return;}
    if (action === 'photo-retry') {
      const img = control.closest('.attached-photo').querySelector('img[data-photo-ids]');
      void hydratePhoto(img);
      return;
    }
    if(action==='map-search') openMapSearch();
    if(action==='map-result-preview'){const p=placeResults[Number(id)];if(p&&validLocation(p.location)){setMapPresentation('map');placeExpanded=false;mapPreview={key:'preview',id:'preview',section:'wish',type:'wish',title:p.title,address:p.address,point:p.location,refs:[],preview:p,...markerCategory(p)};mapFilter='all';activePin='preview';mapCamera={center:p.location,zoom:16};dialog.close();render();mapView?.focus(p.location,16);}return;}
    if(action==='map-preview-plan'){if(mapPreview?.preview)openFoundPlace(mapPreview.preview,{planDate:'',fromMap:true});return;}
    if(action==='map-preview-save'){if(mapPreview?.preview)openFoundPlace(mapPreview.preview,{fromMap:true});return;}
    if(action==='map-locate'){if(!navigator.geolocation)throw new Error('Геолокация недоступна');navigator.geolocation.getCurrentPosition(p=>{if(page()==='map')mapView?.focus({lat:p.coords.latitude,lng:p.coords.longitude},15);},()=>notify('Не удалось получить местоположение'),{timeout:8000,maximumAge:60000});return;}
    if(action==='checklist-toggle'||action==='checklist-delete'){if(action==='checklist-delete'&&!confirm('Удалить задачу?'))return;await changeTrip(next=>{const item=next.settings.checklist?.[id];if(!item)return;next.settings.checklist={...next.settings.checklist,[id]:action==='checklist-delete'?null:{...item,done:!item.done}};});return;}
    if(action==='map-search-local'){mapFilter='all';const m=mapMarkerByKey(id);placeExpanded=false;if(m){dialog.close();activePin=m.key;mapCamera={center:m.point,zoom:15};render();mapView?.focus(m.point,15);}else if(trip().wish.some(w=>'wish:'+w.id===id)){dialog.close();activePin=id;render();}return;}
    if(action==='map-spend'){const m=mapMarkerByKey(id);if(m)openEditor('expenses',undefined,{quick:true,date:today(),title:m.title,location:m.point,category:m.type==='food'?'Еда':'Другое'});}
    if (action === 'map-presentation') {if(!['map','list'].includes(mode)||mode===mapPresentation)return;setMapPresentation(mode);activePin='';placeExpanded=false;mapPreview=null;render();return;}
    if (action === 'map-sheet-expand') {if(performance.now()<suppressHandleClickUntil||!mapSelection())return;setPlaceExpanded(!placeExpanded);return;}
    if (action === 'place-record-expand') {if(performance.now()>=suppressHandleClickUntil)setRecordExpanded(!dialog.classList.contains('place-record-expanded'));return;}
    if (action === 'map-dismiss') { activePin = '';placeExpanded=false; mapCollectionOpen = true; if (mapPreview) { mapPreview = null; render(); } paintMapSheet(true); return; }
    if (action === 'map-collection-toggle') { mapCollectionOpen = !mapCollectionOpen; paintMapSheet(true); return; }
    if(action==='map-filter-chip'){mapFilter=mode;mapPreview=null;activePin='';placeExpanded=false;render();}
    if (action === 'add-menu') openAddMenu(type || '', date);
    if (action === 'choose-day') {
      selectedDay = date;
      render();
      app.querySelector('[data-action="choose-day"][aria-pressed="true"]')?.focus({ preventScroll: true });
    }
    if(action==='assistant-clear-history'){
      if(assistantRequest || !confirm('Очистить локальную историю диалога?'))return;
      assistantHistory=[];assistantRecentPlaces=[];assistantBatch=null;assistantResult=assistantFailure=undefined;
      storeAssistantHistory();paintAssistant();return;
    }
    if (action === 'assistant-retry') {
      const job = assistantFailure;
      if(job) void sendAssistant(job.prompt,job.context,job.history);
      return;
    }
    if (action === 'assistant-retry-result') { const job=assistantResult?.retryJob; if(job)void sendAssistant(job.prompt,job.context,job.history);return; }
    if (action === 'assistant-place-result') {
      const result = assistantResult;
      const place = result?.places?.[Number(id)];
      if (place) {
        control.disabled=true;
        let enriched=place;
        try {
          if(navigator.onLine && assistantConsent && validLocation(place.location) && (!validPlacePhoto(place.photo) || !validPlaceCategory(place.category) || place.category==='other')) {
            const response=await api('assistant','POST',{prompt:place.title,mode:'place-details',context:{location:place.location}});
            if(response.place && validLocation(response.place.location) && Math.hypot(response.place.location.lat-place.location.lat,response.place.location.lng-place.location.lng)<.012) enriched={...place,...response.place,address:response.place.address||place.address};
          }
        } catch { /* the already verified coordinates remain usable */ }
        if(dialog.open && edit?.type==='assistant' && assistantResult===result)openFoundPlace(enriched,{planDate:result.planDate});
        control.disabled=false;
      }
      return;
    }
    if(action==='assistant-batch-clear'){assistantBatch=null;paintAssistant();return;}
    if(action==='assistant-batch-review'){
      const d=assistantBatch?.drafts[Number(id)];
      if(!d)return;
      if(d.targetId&&!trip()[d.type]?.some(x=>x.id===d.targetId))throw new Error('Запись уже удалена.');
      if(d.type==='wish'&&!d.targetId) {
        const existing = savedPlace(d.data.title);
        openFoundPlace(d.data,{planDate:d.planDate});
        if(!existing || (d.planDate!==undefined && edit?.type==='route')) edit.batchDraft=d;else{assistantBatch.drafts=assistantBatch.drafts.filter(x=>x!==d);}
      } else {
        openEditor(d.type,d.targetId,d.targetId?{assistantPatch:d.patch}:d.data);
        edit.batchDraft=d;
      }
      return;
    }
    if (action === 'assistant-review' && edit?.draft) {
      const { type: draftType, data, targetId, patch, planDate } = edit.draft;
      if (assistantResult) assistantResult={reply:assistantResult.reply};
      if(draftType==='wish'&&!targetId)openFoundPlace(data,{planDate});else openEditor(draftType, targetId, targetId?{assistantPatch:patch}:data);
    }
    if(action==='geocode-record'){if(!edit||!['wish','bookings'].includes(edit.type))return;if(!navigator.onLine)throw Error('Для поиска координат нужен интернет. Можно выбрать точку вручную.');const draft=edit,query=[form.elements.title?.value,form.elements.address?.value].filter(Boolean).join(' ').trim();if(!query)throw Error('Укажите название или адрес');const output=form.querySelector('.geocode-results');control.disabled=true;output.textContent='Ищем координаты…';try{const result=await api('places','POST',{query,provider:'auto'});if(edit!==draft||!dialog.open)return;draft.locationCandidates=(result.results||[]).filter(p=>validLocation(p.location));output.innerHTML=draft.locationCandidates.length?draft.locationCandidates.slice(0,8).map((p,i)=>`<article class="smart-result"><strong>${escape(p.title)}</strong><small>${escape(p.address||'')}</small>${validPlaceCategory(p.category) ? `<small>${escape(placeLabel(p))}</small>` : ''}${button('Проверить на карте','geocode-candidate','subtle',`data-id="${i}"`)}</article>`).join(''):'<p class="meta">Координаты не найдены. Уточните адрес или выберите точку вручную.</p>';}catch(e){if(edit===draft)output.textContent=e.message||'Поиск недоступен';}return;}
    if(action==='geocode-candidate'){const result=edit?.locationCandidates?.[Number(id)];const p=result?.location;if(!validLocation(p))return;
      if (edit.type === 'wish' && !edit.categoryChosen && !validPlaceCategory(edit.item.category) && validPlaceCategory(result.category)) {
        const category = form.elements.placeCategory;
        if (category) category.value = result.category;
      }
      edit.pickerStart=p;edit.pickerResult=result;const picker=form.querySelector('.location-picker');picker.open=true;pointPicker?.setPoint(p);return;}
    if(action==='picker-cancel'){delete edit.pickerStart;delete edit.pickerResult;form.querySelector('.location-picker').open=false;return;}
    if(action==='picker-confirm'){const p=pointPicker?.getCenter?.();if(!validLocation(p))throw Error('Карта ещё загружается');edit.point=p;edit.pointCleared=false;
      const chosen=edit.pickerResult;
      if (chosen?.address && Math.hypot(p.lat-chosen.location.lat,p.lng-chosen.location.lng) < .001) { edit.resolvedAddress=chosen.address; if(form.elements.address)form.elements.address.value=chosen.address; }
      delete edit.pickerResult;delete edit.pickerStart;form.querySelector('[data-point-label]').textContent=pointLabel(p);form.querySelector('.location-picker').open=false;return;}
    if (action === 'map-clear') {
      edit.point = null;
      edit.pointCleared = true;
      const link = form.elements[edit.type === 'bookings' ? 'mapUrl' : 'link'];
      if (link && locationFromLink(link.value)) link.value = '';
      form.querySelector('[data-point-label]').textContent = 'Выберите точку на полноэкранной карте.';
      pointPicker?.setPoint(null);
    }
    if (action === 'map-edit') openEditor(type, id, { showMap: true });
    if (action === 'map-show') {
      if (dialog.open) dialog.close();
      setMapPresentation('map');placeExpanded=false;
      mapFilter = 'all';
      activePin = type + ':' + id;
      const marker = mapMarkerByKey(activePin);
      if (page() === 'map' && marker) {mapCamera={center:marker.point,zoom:15};render();mapView?.focus(marker.point,15);}
      else if (marker) { mapCamera = { center: marker.point, zoom: 15 }; location.hash = 'map'; }
    }
    if (action === 'map-pin') {
      const marker = mapMarkerByKey(id);
      if (marker) selectMapMarker(marker, true);
      else { activePin = id;placeExpanded=false;paintMapSheet(true); }
      return;
    }
    if (action === 'download') {
      control.disabled = true;
      let file=offlineDoc?.uploads?.find(f=>f.id===id)?.blob||offlineDoc?.fileCache?.find(f=>f.id===id)?.blob;
      if(!file){file=await (await apiFetch('attachments/' + id)).blob();if(offlineDoc&&offlineKey){const blob=file;await locked(async()=>{if(offlineDoc)await persistOffline({...offlineDoc,fileCache:[...(offlineDoc.fileCache||[]).filter(f=>f.id!==id),{id,blob}]});}).catch(()=>{});}}
      const url = URL.createObjectURL(file);
      const link = document.createElement('a');
      link.href = url;
      link.download = control.dataset.name;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 30_000);
    }
    if(action==='display-currency'){if(currencies.includes(mode)){try{localStorage.setItem(displayCurrencyKey,mode);}catch{}render();}return;}
    if(action==='refresh-rates'){if(!navigator.onLine)throw Error('Нет интернета. Используются сохранённые курсы.');control.disabled=true;if(await refreshRates(true)){if(edit?.type==='converter-settings')openConverterSettings();notify('Автообновление курса поездки включено');}return;}
    if(action==='limits-settings'){openEditor('settings',undefined,{limitsOnly:true});return;}
    if(action==='currency-settings'){openEditor('settings',undefined,{currencyOnly:true});return;}
    if(action==='disable-auto-rates'){await changeTrip(next=>{next.settings.ratesMode='manual';});if(edit?.type==='converter-settings')openConverterSettings();notify('Автообновление выключено');return;}
    if(action==='check-update'){ await updateShell(); return; }
    if (action === 'settings') openEditor('settings');
    if (action === 'import') openImport(type, '', date);
    if (action === 'import-back') openImport('route', edit.original, edit.date);
    if (action === 'edit') {
      const preset = { date: date || (type === 'route' ? trip().settings.start || today() : '') };
      if (food === 'true') preset.food = true;
      if (!id && type === 'transfers') {
        const debts = debtRows(finances(trip()));
        const selected = debts.find(row=>String(row.payer)===control.dataset.payer && row.currency===control.dataset.currency);
        if (control.dataset.currency && !selected) { notify('Задолженность изменилась. Выбери актуальную строку.'); return; }
        const first = selected || debts[0];
        Object.assign(preset,{title:'Взаиморасчёт', ...(first ? {payer:first.payer,currency:first.currency,defaultDebt:first.currency} : {})});
      }
      openEditor(type, id, preset);
    }
    if (action === 'review') openEditor('review', id);
    if (action === 'route-section') {
      if(mode==='wish'||mode==='map-all'){mapFilter=mode==='wish'?'wish':'all';activePin='';mapPreview=null;if(page()!=='map')location.hash='map';else render();return;}
      section = 'days';
      if (page() !== 'route') location.hash = 'route';
      else render();
    }
    if (action === 'food-filter') { foodOnly = !foodOnly; render(); }
    if (action === 'expense-mode') { expenseMode = mode; render(); }
    if (action === 'expense-view') {
      if (!['list','categories'].includes(mode) || expenseView===mode) return;
      expenseView=mode; render();
      if (event.detail===0) app.querySelector(`.expense-views [data-mode="${mode}"]`)?.focus({preventScroll:true});
      return;
    }
    if (action === 'category-person') {
      if (!['all','0','1'].includes(mode) || categoryPerson===mode) return;
      categoryPerson=mode; expandedCategory=''; render();
      if (event.detail===0) app.querySelector(`.categories-filter [data-mode="${mode}"]`)?.focus({preventScroll:true});
      return;
    }
    if (action === 'category-toggle') {
      const cat=control.getAttribute('data-cat');
      if (!categories.includes(cat)) return;
      expandedCategory=expandedCategory===cat?'':cat; render();
      const row=[...app.querySelectorAll('.category-row[data-cat]')].find(el=>el.dataset.cat===cat);
      if (event.type==='keydown'||event.detail===0) row?.focus({preventScroll:true});
      if (expandedCategory) row?.scrollIntoView({block:'nearest'});
      return;
    }
    if(action==='route-to-place'){const item=trip().route.find(x=>x.id===id);if(!item)return;openEditor('wish',undefined,{...item,id:undefined,date:'',location:locationOf(item),reviews:[null,null]});return;}
    if(action==='wish-picker'){edit={type:'wish-picker'};document.querySelector('#editor-title').textContent='Выбрать место';form.innerHTML=trip().wish.map(w=>button(w.title,'plan-place','subtle',actionData('wish',w.id)+` data-date="${escape(date||selectedDay)}"`)).join('')||'<p class="meta">Коллекция пока пуста.</p>';showEditor();return;}
    if (action === 'plan-place') {
      const place = trip().wish.find(item => item.id === id);
      if(!place)return;const { title, price, address, link, source, checked, note, files, photo } = place;
      openEditor('route', undefined, { title, price, address, link, source, checked, note, files, photo,
        location: locationOf(place), food: foodItem(place), wishId: id, date: date || selectedDay || trip().settings.start || today() });
    }
    if (action === 'route-spend') {
      const item = trip().route.find(item => item.id === id);
      openEditor('expenses', undefined, { title: item.title, amount: item.price, share: item.share, routeId: id, date: item.date, category: foodItem(item) ? 'Еда' : 'Другое' });
    }
    if (action === 'done') {
      control.disabled = true;
      await changeTrip(next => {
        const item = next.route.find(item => item.id === id);
        if (item) item.done = !item.done;
      });
    }
    if (action === 'delete' && confirm('Удалить эту запись из общей поездки?')) {
      control.disabled = true;
      if (!unchanged(edit.type, edit.id, edit.original)) throw new Error('Эта запись изменилась. Откройте её заново.');
      await changeTrip(next => { next[edit.type] = next[edit.type].filter(item => item.id !== edit.id); });
      dialog.close();
      notify('Запись удалена');
    }
    if (action === 'invite') {
      control.disabled = true;
      const { invite } = await api('invite', 'POST');
      inviteLink = new URL('#invite=' + invite, appRoot).href;
      render();
      document.querySelector('#invite-link').select();
    }
    if (action === 'copy-invite') {
      const input = document.querySelector('#invite-link');
      input.select();
      if (navigator.clipboard) {
        await navigator.clipboard.writeText(inviteLink);
        notify('Ссылка скопирована');
      }
    }
    if(action==='sync-login'){if(syncTask)await syncTask;recovery={key:offlineKey,doc:offlineDoc,token:readSession()};state={setup:false};if(dialog.open)dialog.close();render();return;}
    if (action === 'sync-retry') { void syncOffline(); return; }
    if (action === 'sync-export') { exportOffline(); return; }
    if (action === 'sync-server') {
      if (!confirm('Для спорных полей использовать версию сервера? Независимые локальные изменения сохранятся.')) return;
      if (syncTask) await syncTask;
      const snapshot=offlineDoc, key=offlineKey;
      const remote=await api('trip');
      await locked(async()=>{
        if (key!==offlineKey || snapshot!==offlineDoc) throw Error('Пока шла проверка, данные изменились. Повтори действие.');
        const resolved=mergeTrips(snapshot.base.trip,snapshot.local,remote.trip,'server');
        if (!validTrip(resolved.trip) || !validTransferChanges(remote.trip,resolved.trip)
          || resolved.conflicts.some(path=>path.includes('повторная связанная запись'))) {
          throw Error('Конфликт требует ручной правки. Скачай копию и проверь дубли или спорный перевод.');
        }
        await offlineStorage('put',snapshot,key+':conflict-backup');
        exportOffline();
        await persistOffline({base:remote,local:resolved.trip});
        showLocal(); offlineError='';
      });
      render(); void syncOffline(); return;
    }
    if (action === 'logout') {
      if(pendingOffline()) throw new Error('Сначала синхронизируйте изменения или сохраните локальную копию. Выход заблокирован, чтобы не потерять записи.');
      if(syncTask) await syncTask;
      try { await api('logout', 'POST'); } catch(error) { if(error.status!==401) throw error; }
      if(offlineKey) await offlineStorage('delete').catch(()=>{});
      try{if(assistantHistoryKey())localStorage.removeItem(assistantHistoryKey());}catch{}
      offlineDoc=null; offlineKey=''; offlineError='';
      if (cloud) clearSession();else clearPhotoUrls();
      assistantConsent=false;assistantHistory=[];assistantBatch=null;assistantRecentPlaces=[];assistantRequest=assistantResult=assistantFailure=undefined;assistantText='';placeResults=[];mapPreview=null;mapCamera=null;mapFilter='all';activePin='';
      inviteLink = '';
      state = { setup: false };
      history.replaceState(null, '', appRoot.pathname);
      render();
    }
  } catch (error) {
    if (dialog.open) showError(form, error);
    else notify(error.message || 'Не удалось выполнить действие.');
  } finally { control.disabled = false; }
}

document.addEventListener('click', actions);
document.addEventListener('keydown', event=>{
  const segment=event.target.closest?.('.donut-seg[data-action="category-toggle"]');
  if (segment && ['Enter',' '].includes(event.key)) { event.preventDefault(); void actions(event); }
});
window.addEventListener('hashchange', () => {
  render();
  if (location.hash === '#expenses/settlement') document.getElementById('settlement')?.scrollIntoView();
  else app.scrollTo(0, 0);
});

let shellUpdating = false;
function unsavedOnScreen() {
  return dialog.open || writes || syncTask || assistantRequest || Boolean(assistantText.trim())
    || Boolean(document.querySelector('#checklist-form input[name=title]')?.value.trim());
}

async function updateShell() {
  if (shellUpdating) return;
  if (!navigator.onLine) throw Error('Для обновления нужен интернет.');
  if (unsavedOnScreen()) { notify('Заверши текущий ввод или дождись синхронизации, затем повтори обновление.'); return; }
  const registration = await navigator.serviceWorker?.getRegistration();
  if (!registration) throw Error('Service Worker недоступен.');
  shellUpdating = true;
  try {
    await registration.update();
    const worker = registration.waiting || registration.installing;
    if (worker) {
      notify('Подготавливаем обновление…');
      await new Promise((resolve,reject)=>{
        const timeout=setTimeout(()=>finish(Error('Обновление ещё загружается. Попробуй позже.')),25000);
        const finish=error=>{
          clearTimeout(timeout);
          worker.removeEventListener('statechange',check);
          error ? reject(error) : resolve();
        };
        const check=()=>{
          if (worker.state==='installed') {
            if (unsavedOnScreen()) return finish(Error('Обновление готово. Заверши текущий ввод и повтори.'));
            worker.postMessage({type:'activate-shell'});
          } else if (worker.state==='activated') finish();
          else if (worker.state==='redundant') finish(Error('Не удалось установить обновление.'));
        };
        worker.addEventListener('statechange',check);
        check();
      });
    }
    if (unsavedOnScreen()) { notify('Обновление готово. Заверши текущий ввод и повтори.'); return; }
    location.reload();
  } finally { shellUpdating=false; }
}

let refreshBusy = false;
async function refresh() {
  if (refreshBusy || !navigator.onLine || !state?.trip || dialog.open || writes || document.hidden || app.contains(document.activeElement) && document.activeElement.matches('input:not([readonly])')) return;
  if(cloud && offlineKey && offlineDoc) { void syncOffline(); return; }
  const previous = state;
  refreshBusy=true;
  try {
    const next = await api('trip');
    if (state !== previous || dialog.open || writes) return;
    if (next.rev !== state.rev || next.joined !== state.joined) {
      state = next;
      render();
    }
  } catch (error) {
    if (error.status === 401 && state === previous && !writes) { if (cloud) clearSession(); state = { setup: false }; render(); }
  } finally { refreshBusy=false; }
}

let refreshTimer;
function scheduleRefresh() {
  clearTimeout(refreshTimer);
  if (!document.hidden && navigator.onLine) refreshTimer=setTimeout(async()=>{
    await refresh();
    scheduleRefresh();
  },cloud ? 15_000 : 4000);
}
scheduleRefresh();
document.addEventListener('visibilitychange', () => { if (!document.hidden) void refresh(); scheduleRefresh(); });
document.addEventListener('visibilitychange', () => { if (!document.hidden) {void loadWeather();void refreshRates().catch(()=>{});} });
window.addEventListener('online', () => {
  scheduleRefresh(); void refresh();
  paintSync();
  for (const img of document.querySelectorAll('img[data-photo-error]')) void hydratePhoto(img);
  if (bootFailed) void connectTrip();
  void loadWeather();
  void syncOffline();
  void updateDashboardQuote(true).catch(() => {});
  void refreshRates().catch(() => {});
});
window.addEventListener('offline', () => { scheduleRefresh(); paintSync(); paintConverter(); });
let lastDubaiDate=today();
setInterval(() => { if (state?.trip && ['home','route'].includes(page())) {const date=today();if(date!==lastDubaiDate&&!dialog.open){lastDubaiDate=date;render();}void loadWeather();void refreshRates().catch(()=>{});} }, 60000);
let bootFailed = false, connecting = false;
async function connectTrip() {
 if (connecting) return;
 connecting = true;
 try {
  if (!local && !cloud) throw new Error('Для этой копии приложения ещё не задан адрес Yandex Cloud Functions.');
  if(cloud) await initOffline();
  if(offlineDoc) { showLocal(); render(); void syncOffline(); }
  else {
    state = await api('session');
    if (cloud && !state?.trip) clearSession();
    if(cloud && offlineKey && state?.trip) { try { await persistOffline({base:state,local:state.trip}); } catch { offlineKey=''; offlineError='Локальное хранилище недоступно'; } }
    render();
    if (offlineDoc) cacheSyncedPlacePhotos();
  }
  bootFailed = false;
  void updateDashboardQuote().catch(() => {});
  void refreshRates().catch(() => {});
 } catch (error) {
  bootFailed = true;
  app.innerHTML = `<section class="panel"><h1>Поездку пока не удалось открыть</h1><p>${escape(error.message)}</p>
    <button type="button" id="retry-trip" class="btn primary">Повторить подключение</button></section>`;
  app.querySelector('#retry-trip').onclick = event => { event.currentTarget.disabled = true; void connectTrip(); };
 } finally { connecting = false; }
}
await connectTrip();
if ('serviceWorker' in navigator) navigator.serviceWorker.register(new URL('./sw.js', appRoot),{updateViaCache:'none'}).then(reg=>{reg.addEventListener('updatefound',()=>{const worker=reg.installing;if(!worker||!navigator.serviceWorker.controller)return;worker.addEventListener('statechange',()=>{if(worker.state==='installed')notify('Доступна новая версия · Профиль → Проверить обновления');});});}).catch(() => {});

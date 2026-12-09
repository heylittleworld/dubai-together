const months = [
  /^(янв|jan)/i, /^(фев|feb)/i, /^(мар|mar)/i, /^(апр|apr)/i, /^(ма[йя]|may)/i, /^(июн|jun)/i,
  /^(июл|jul)/i, /^(авг|aug)/i, /^(сен|sep)/i, /^(окт|oct)/i, /^(ноя|nov)/i, /^(дек|dec)/i,
];
const linesOf = text => text.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
const clock = /(?:^|[\s(])([01]?\d|2[0-3])\s*:\s*([0-5]\d)(?:\s*([ap])\.?m\.?)?(?!\d)/i;
const foodWords = /кафе|ресторан|кофейн|завтрак|обед|ужин|перекус|пекарн|bistro|cafe|café|restaurant|breakfast|lunch|dinner|coffee|bakery|food court/i;
export const isFood = title => foodWords.test(title);

function isoDate(year, month, day) {
  const iso = [year, month, day].map((value, i) => String(value).padStart(i ? 2 : 4, '0')).join('-');
  const date = new Date(iso + 'T00:00:00Z');
  return Number.isFinite(+date) && date.toISOString().slice(0, 10) === iso ? iso : '';
}

function readDate(line, year) {
  let match = line.match(/(?<!\d)(20\d{2})[-/.](\d{1,2})[-/.](\d{1,2})(?!\d)/);
  if (match) return isoDate(match[1], match[2], match[3]);
  match = line.match(/(?<![\d:])(\d{1,2})[./-](\d{1,2})[./-](20\d{2}|\d{2})(?![\d:])/);
  if (match) return isoDate(match[3].length === 2 ? '20' + match[3] : match[3], match[2], match[1]);
  match = line.match(/(?<!\d)(\d{1,2})\s+([a-zа-яё]{3,12})\.?\s*(20\d{2})?/iu);
  if (match) {
    const index = months.findIndex(month => month.test(match[2]));
    if (index >= 0) return isoDate(match[3] || year, index + 1, match[1]);
  }
  match = line.match(/([a-z]{3,9})\s+(\d{1,2})(?:,?\s+(20\d{2}))?(?!\d)/i);
  if (match) {
    const index = months.findIndex(month => month.test(match[1]));
    if (index >= 0) return isoDate(match[3] || year, index + 1, match[2]);
  }
  return '';
}

function readTime(line, pattern = clock) {
  const match = line.match(pattern);
  if (!match) return '';
  let hours = Number(match[1]);
  if (match[3]) hours = hours % 12 + (match[3].toLowerCase() === 'p' ? 12 : 0);
  return String(hours).padStart(2, '0') + ':' + match[2];
}

function readPrice(line) {
  const currencies = 'AED|USD|RUB|DHS|د\.إ|₽|\\$';
  const amount = '(\\d{1,3}(?:[ ,.]\\d{3})+(?:[.,]\\d{1,2})?|\\d+(?:[.,]\\d{1,2})?)';
  const after = line.match(new RegExp(amount + '\\s*(' + currencies + ')(?=$|[^a-z])', 'i'));
  const before = !after && line.match(new RegExp('(' + currencies + ')\\s*' + amount, 'i'));
  const currency = (after?.[2] || before?.[1] || '').toUpperCase();
  if (!currency) return {};
  const raw = (after?.[1] || before[2]).replace(/\s/g, '');
  const decimal = raw.match(/[,.](\d{1,2})$/);
  const digits = decimal ? raw.slice(0, decimal.index).replace(/[,.]/g, '') + '.' + decimal[1] : raw.replace(/[,.]/g, '');
  const value = Number(digits);
  return value > 0 && value <= 1_000_000 ? { amount: value, currency: ({ '$': 'USD', '₽': 'RUB', DHS: 'AED', 'د.إ': 'AED' })[currency] || currency } : {};
}

export function bookingDraft(text, seedDate) {
  const lines = linesOf(text);
  const year = seedDate.slice(0, 4);
  const flights = [...new Set(text.match(/\b[A-Z][A-Z\d]\s?\d{2,4}\b/g) || [])].map(number => number.replace(' ', ''));
  const flight = /авиабилет|посадочный|рейс|вылет|boarding pass|flight|departure/i.test(text) || flights.length > 0;
  const hotel = /отель|гостиниц|размещени|заезд|выезд|check.?in|check.?out|hotel|resort|apartments/i.test(text);
  const kind = flight ? 'Авиабилет' : hotel ? 'Отель' : /трансфер|transfer/i.test(text) ? 'Трансфер' : /экскурс|tour/i.test(text) ? 'Экскурсия' : 'Другое';
  const dates = [...new Set(lines.map(line => readDate(line, year)).filter(Boolean))].sort();
  const departures = lines.find(line => /вылет|departure|заезд|check.?in/i.test(line) && /:\s*\d/.test(line));
  const time = (departures ? readTime(departures) : '') || lines.map(line => readTime(line)).find(Boolean) || '';
  const costLines = lines.filter(line => /итого|всего|к оплате|оплачено|сумма|total|amount|price|paid|grand total/i.test(line));
  const prices = costLines.map(readPrice).filter(price => price.amount);
  const price = prices.length && prices.every(candidate => candidate.amount === prices[0].amount && candidate.currency === prices[0].currency) ? prices[0] : {};
  const hotelLine = lines.find(line => /hotel|resort|apartments|гостиница|отель/i.test(line) && line.length > 8 && !/hotel booking|hotel name|бронирование отел/i.test(line));
  const codeLine = lines.find(line => /(?:PNR|booking (?:reference|number)|reservation (?:number|code)|номер брони|код бронирования)\s*[:#№-]?\s*[A-Z0-9-]{4,}/i.test(line));
  const code = codeLine?.match(/(?:PNR|booking (?:reference|number)|reservation (?:number|code)|номер брони|код бронирования)\s*[:#№-]?\s*([A-Z0-9-]{4,})/i)?.[1];
  const baggage = lines.find(line => /baggage|luggage|багаж/i.test(line) && /\d/.test(line));
  const address = lines.find(line => /^(?:адрес|address)\s*[:–-]/i.test(line));
  return {
    kind, title: flight ? (flights.length ? 'Рейс ' + flights.join(' / ') : '') : hotelLine?.replace(/^(?:отель|hotel)\s*[:–-]\s*/i, '').slice(0, 250) || '',
    date: dates[0] || '', end: dates[1] || '', time, reference: (code || flights.join(' / ')).slice(0, 250),
    luggage: baggage?.slice(0, 250) || '', address: address?.replace(/^[^:–-]+[:–-]\s*/, '').slice(0, 250) || '', ...price,
  };
}

export function planDraft(text, seedDate, tripStart) {
  const year = seedDate.slice(0, 4);
  const events = [];
  let date = seedDate;
  for (const raw of linesOf(text).slice(0, 100)) {
    const line = raw.replace(/^[\s•·*–—-]+/, '');
    const parsedDate = readDate(line, year);
    if (parsedDate) date = parsedDate;
    const index = line.match(/^(?:день|day)\s+([1-9]\d?)(?!\d)/i);
    if (index) {
      const start = new Date((tripStart || seedDate) + 'T00:00:00Z');
      start.setUTCDate(start.getUTCDate() + Number(index[1]) - 1);
      date = start.toISOString().slice(0, 10);
      continue;
    }
    if (/^(?:план(?: на день)?|маршрут|itinerary|schedule)\s*:?$/i.test(line)) continue;
    const heading = line.match(/^(?:\S+[, ]+)?(?:20\d{2}-\d{1,2}-\d{1,2}|\d{1,2}[./]\d{1,2}[./](?:20)?\d{2}|\d{1,2}\s+[a-zа-яё]+\.?(?:\s+20\d{2})?)\s*[:.]?$/iu);
    if (heading) continue;
    const time = readTime(line);
    const endTime = time ? readTime(line, /[–—-]\s*([01]?\d|2[0-3])\s*:\s*([0-5]\d)(?:\s*([ap])\.?m\.?)?(?!\d)/i) : '';
    let title = time ? line.replace(/(?:^|[\s(])[0-2]?\d\s*:\s*[0-5]\d(?:\s*[ap]\.?m\.?)?(?:\s*[–—-]\s*\d{1,2}:[0-5]\d(?:\s*[ap]\.?m\.?)?)?/i, ' ') : line;
    title = title.trim().replace(/^[-\s,.:;–—)]+|[-\s,;–—]+$/g, '').slice(0, 250);
    if (!title) continue;
    const price = readPrice(line);
    events.push({ date, time, endTime, title, food: isFood(title), price: price.currency === 'AED' ? price.amount : null });
  }
  return events.slice(0, 25);
}

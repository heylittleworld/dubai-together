import { bookingDraft, isFood, planDraft } from './import.mjs';
import { currencies } from './model.mjs';

const kinds = ['Отель', 'Авиабилет', 'Трансфер', 'Экскурсия', 'Другое'];
const iso = value => {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return '';
  const date = new Date(value + 'T00:00:00Z');
  return Number.isFinite(+date) && date.toISOString().slice(0, 10) === value ? value : '';
};
const time = value => typeof value === 'string' && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value) ? value : '';
const text = (value, limit = 250) => typeof value === 'string' ? value.trim().slice(0, limit) : '';

export function normalizeAssistantDraft(value, date) {
  const type = value?.type;
  const reply = text(value?.reply, 600);
  if (!['bookings', 'route', 'wish'].includes(type)) return { reply };
  const data = {
    title: text(value.title), address: text(value.address), note: text(value.note, 1000),
    food: value.food === true || isFood(text(value.title)),
  };
  if (!data.title) return { reply: reply || 'Напиши название места или бронирования.' };
  if (type !== 'wish') {
    const from = iso(value.date);
    Object.assign(data, { date: from || (type === 'route' ? iso(date) : ''), time: time(value.time), endTime: time(value.endTime) });
  }
  const currency = currencies.includes(value.currency) ? value.currency : 'AED';
  const amount = typeof value.amount === 'number' && Number.isFinite(value.amount) && value.amount >= 0 && value.amount <= 1_000_000
    ? Math.round(value.amount * 100) / 100 : null;
  if (type === 'bookings') {
    const end = iso(value.end);
    Object.assign(data, { kind: kinds.includes(value.kind) ? value.kind : 'Другое',
      end: end && (!data.date || end >= data.date) ? end : '', amount: amount ?? '', currency, free: amount === 0 });
  } else {
    if (data.endTime && (!data.time || data.endTime < data.time)) data.endTime = '';
    data.price = currency === 'AED' ? amount : null;
    if (amount !== null && currency !== 'AED') data.note = [data.note, `Оценка из запроса: ${amount} ${currency}`].filter(Boolean).join('\n');
  }
  return { type, data, reply };
}

function localGuide(prompt) {
  if (/приглаш|подруг|доступ/i.test(prompt)) return 'В «Профиль → Общий доступ» нажми «Создать приглашение». Отправь ссылку, когда будешь готова.';
  if (/карт|локац|точк/i.test(prompt)) return 'В карточке места выбери «Метка». Коснись карты и сохрани запись. Все сохранённые точки будут в разделе «Карта».';
  if (/скриншот|распозна|pdf/i.test(prompt)) return 'Открой «Брони» или «Маршрут» → «Из скриншота». Выбери PNG, JPG или одностраничный PDF до 2 МБ.';
  if (/долг|взаиморасч|расход|бюджет/i.test(prompt)) return 'Добавь покупку в «Расходы» и укажи, кто оплатила. Долг отображается в сводке, а перевод можно записать в «Взаиморасчётах».';
  return 'Можно написать «Добавь бронь…», «Запланируй…» или «Добавь в вишлист…». Для плана укажи день и время, если они уже известны.';
}

export function localAssistant(prompt, date) {
  if (/^\s*(?:как|где|что |зачем|кто |почему|объясни|помоги)/i.test(prompt)) return { reply: localGuide(prompt) };
  const prefix = /^\s*(?:пожалуйста,?\s*)?(?:добавь|запиши|запланируй|внеси|сохрани)(?:те)?\s*/i;
  if (!prefix.test(prompt)) return { reply: localGuide(prompt) };
  const raw = prompt.replace(prefix, '');
  const type = /^(?:в\s+вишлист|место|ресторан|кафе)(?=\s|:|$)/i.test(raw) ? 'wish'
    : /бронь|бронирование|отел[ьяе]|hotel|гостиниц|авиабилет|рейс|трансфер/i.test(raw) ? 'bookings' : 'route';
  const clean = raw.replace(/^(?:(?:бронь|бронирование|отел[ьяе]|рейс|место|в\s+вишлист)(?=\s|:|$)\s*[:–—]?\s*)+/i, '');
  if (type === 'bookings') {
    const booking = bookingDraft(raw + '\n' + clean, date);
    if (booking.kind === 'Другое' && /отел|гостиниц/i.test(raw)) booking.kind = 'Отель';
    const dateRange = raw.match(/(?<!\d)(\d{1,2})\s*[–—-]\s*(\d{1,2})\s+(января|февраля|марта|апреля|мая|июня|июля|августа|сентября|октября|ноября|декабря)(?:\s+(20\d{2}))?/i);
    if (dateRange) {
      const month = ['января','февраля','марта','апреля','мая','июня','июля','августа','сентября','октября','ноября','декабря']
        .indexOf(dateRange[3].toLowerCase()) + 1;
      const toIso = day => iso([dateRange[4] || date.slice(0,4), month, day].map(part => String(part).padStart(2,'0')).join('-'));
      booking.date = toIso(dateRange[1]);
      booking.end = toIso(dateRange[2]);
    }
    const money = raw.match(/(\d{1,6}(?:[.,]\d{1,2})?)\s*(AED|USD|RUB)(?![a-z])/i);
    const title = clean.split(/\s+(?:с\s+\d|на\s+\d|с\s+\d{4}-|за\s+\d|\d{4}-|\d{1,2}\.\d{1,2}\.)/i)[0].trim();
    return normalizeAssistantDraft({ ...booking, type, title: booking.kind === 'Авиабилет' && booking.title ? booking.title : title || booking.title,
      ...(money ? { amount: Number(money[1].replace(',', '.')), currency: money[2].toUpperCase() } : {}) }, date);
  }
  const event = planDraft(clean, date, date)[0];
  if (!event) return { reply: 'Укажи название места или события.' };
  return normalizeAssistantDraft({ ...event, type, amount: event.price }, date);
}

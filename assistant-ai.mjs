import { localAssistant, normalizeAssistantDraft } from './public/assistant-input.mjs';

const schema = {
  type: 'object',
  properties: {
    type: { type: 'string', enum: ['bookings', 'route', 'wish', 'help'] },
    reply: { type: 'string' }, title: { type: 'string' }, address: { type: 'string' }, note: { type: 'string' },
    kind: { type: 'string', enum: ['Отель', 'Авиабилет', 'Трансфер', 'Экскурсия', 'Другое'] },
    date: { type: 'string' }, end: { type: 'string' }, time: { type: 'string' }, endTime: { type: 'string' },
    amount: { type: ['number', 'null'] }, currency: { type: 'string', enum: ['AED', 'RUB', 'USD'] },
    food: { type: 'boolean' },
  },
  additionalProperties: false,
};
schema.required = Object.keys(schema.properties);
const failure = (status, message) => Object.assign(new Error(message), { status });
const instruction = `Ты помощник Dubai Together. Из запроса пользователя извлеки одну новую запись для брони, плана или вишлиста.
Это запись внутри приложения, а не покупка, перевод денег, внешнее бронирование или изменение существующей записи.
Ответ строго по JSON-схеме. Для вопроса верни type help и краткую подсказку. Внизу есть Поездка, Планы, Брони и Расходы.
В Планах есть «По дням», «Места» с фильтром еды и «Карта». Импорт из скриншота находится через «+ Бронь» и «+ План».
Профиль открывается по инициалу в правом верхнем углу. Приглашение находится в Профиле.
Даты YYYY-MM-DD, время HH:mm. Пустая строка для неизвестных данных, null для неизвестной цены. Не придумывай цену и адрес,
не подставляй даты без явного указания пользователя. Бюджет и планы по умолчанию в AED. Не проси и не воспроизводи пароли,
данные карт и коды первичной настройки. Отвечай по-русски.`;

export function assistantConfigured() {
  return Boolean(process.env.YANDEX_ASSISTANT_API_KEY && process.env.YANDEX_VISION_FOLDER_ID);
}

export async function makeDraft(prompt, date) {
  if (!assistantConfigured()) return { ...localAssistant(prompt, date), mode: 'quick' };
  const folder = process.env.YANDEX_VISION_FOLDER_ID;
  const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Dubai' }).format(new Date());
  try {
    const response = await fetch('https://ai.api.cloud.yandex.net/v1/chat/completions', {
      method: 'POST',
      headers: { Authorization: 'Api-Key ' + process.env.YANDEX_ASSISTANT_API_KEY, 'Content-Type': 'application/json',
        'x-folder-id': folder, 'x-data-logging-enabled': 'false' },
      redirect: 'error',
      signal: AbortSignal.timeout(17_000),
      body: JSON.stringify({
        model: 'gpt://' + folder + '/yandexgpt-5.1', temperature: 0.1, max_tokens: 520,
        messages: [{ role: 'system', content: instruction + '\nСегодня в Дубае: ' + today + '. Начало поездки: ' + date },
          { role: 'user', content: prompt }],
        response_format: { type: 'json_schema', json_schema: { name: 'travel_draft', strict: true, schema } },
      }),
    });
    if (!response.ok) throw failure(502, 'ИИ-помощник сейчас недоступен. Проверь подключение Yandex AI Studio.');
    const result = await response.json();
    const content = result.choices?.[0]?.message?.content;
    if (typeof content !== 'string') throw failure(502, 'ИИ не вернул черновик. Попробуй сформулировать запрос короче.');
    return { ...normalizeAssistantDraft(JSON.parse(content), date), mode: 'ai' };
  } catch (error) {
    if (error.status) throw error;
    throw failure(502, 'ИИ-помощник не ответил. Можно повторить запрос или заполнить короткую форму.');
  }
}

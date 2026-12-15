import { searchPlaces } from '../smart-search.mjs';
import { createHash, randomBytes, randomUUID, scryptSync, timingSafeEqual } from 'node:crypto';
import { initialTrip, validTrip, validTransferChanges, fileIds, foreignReviewChanged } from '../public/model.mjs';
import { recognizeImage, validFileSignature } from '../vision.mjs';
import { assistantConfigured, makeDraft } from '../assistant-ai.mjs';
import { filesExist, pruneLimits, readFile, readState, saveFile, takeLimit, takePlaceLimit, writeState } from './supabase.mjs';

const newState = () => ({ trip: structuredClone(initialTrip), rev: 0, accounts: [], sessions: [], invitation: null });
const token = () => randomBytes(32).toString('base64url');
const hash = value => createHash('sha256').update(value).digest('hex');
const tokenPattern = /^[\w-]{43}$/;
const uuidPattern = /^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i;
const initialCodeError = 'Для первого аккаунта нужен код первичной настройки.';
const stale = 'Другая участница сохранила изменения. Проверьте обновлённые данные.';
const sessionLifetime = 30 * 24 * 60 * 60 * 1000;
const allowedTypes = new Map([['application/pdf', '.pdf'], ['image/jpeg', '.jpg'], ['image/png', '.png'],
  ['image/webp', '.webp'], ['image/heic', '.heic'], ['image/heif', '.heif']]);
const imageTypes = ['application/pdf', 'image/jpeg', 'image/png'];
const failure = (status, message) => Object.assign(new Error(message), { status });
const json = (body, statusCode = 200) => ({ statusCode, headers: { 'Content-Type': 'application/json; charset=utf-8' }, body: JSON.stringify(body) });
const same = (value, expected) => timingSafeEqual(Buffer.from(hash(value)), Buffer.from(hash(expected)));
const expose = (state, slot) => ({ slot, rev: state.rev, trip: state.trip, joined: state.accounts.length === 2 });
const session = (state, key) => tokenPattern.test(key) && state.sessions.find(item => item.hash === hash(key) && item.expires > Date.now());
const snapshot = async () => {
  const row = await readState();
  return { version: row.version, state: row.payload || newState() };
};

async function update(change) {
  for (let attempt = 0; attempt < 5; attempt++) {
    const { state, version } = await snapshot();
    const result = await change(state);
    if (await writeState(version, state)) return result;
  }
  throw failure(503, 'Поездка сейчас обновляется. Повторите действие.');
}

function requestBody(event, max) {
  if (typeof event.body !== 'string' || Buffer.byteLength(event.body) > Math.ceil(max * 4 / 3) + 4) {
    throw failure(413, 'Превышен допустимый размер.');
  }
  const contents = Buffer.from(event.body, event.isBase64Encoded ? 'base64' : 'utf8');
  if (contents.length > max) throw failure(413, 'Превышен допустимый размер.');
  return contents;
}

function requestJson(event, headers, max = 4096) {
  if (headers['content-type']?.split(';')[0] !== 'application/json') throw failure(415, 'Ожидается JSON.');
  const contents = requestBody(event, max);
  try { return JSON.parse(contents.toString()) || {}; }
  catch { throw failure(400, 'Не удалось прочитать данные.'); }
}

async function authenticate(event, headers, action, previous) {
  const source = event.requestContext?.identity?.sourceIp || 'unknown';
  if (Math.random() < 0.02) await pruneLimits();
  if (!await takeLimit('auth:' + hash(source), 10, 60)) throw failure(429, 'Слишком много попыток. Попробуйте через минуту.');
  const { login, password, invite, setupCode } = requestJson(event, headers);
  const name = typeof login === 'string' ? login.trim().toLowerCase() : '';
  if (name.length < 2 || name.length > 80 || typeof password !== 'string' || password.length < 10 || password.length > 128) {
    throw failure(400, 'Введите имя для входа (от 2 символов) и пароль (от 10 символов).');
  }
  if (action === 'setup') {
    const expected = process.env.DUBAI_SETUP_CODE;
    if (!expected || expected.length < 24 || typeof setupCode !== 'string' || !same(setupCode, expected)) throw failure(403, initialCodeError);
  }
  return update(state => {
    let slot;
    if (action === 'login') {
      const account = state.accounts.find(item => item.login === name);
      const candidate = scryptSync(password, account?.salt || 'unknown-user-salt', 64);
      if (!account || !timingSafeEqual(candidate, Buffer.from(account.hash, 'hex'))) throw failure(401, 'Проверьте имя и пароль.');
      slot = account.slot;
    } else {
      slot = action === 'setup' ? 0 : 1;
      if (slot === 0 && state.accounts.length) throw failure(403, 'Первый аккаунт уже создан.');
      if (slot === 1 && (state.accounts.length !== 1 || !state.invitation || state.invitation.expires <= Date.now()
        || typeof invite !== 'string' || state.invitation.hash !== hash(invite))) throw failure(403, 'Приглашение истекло или уже использовано.');
      if (state.accounts.some(item => item.login === name)) throw failure(409, 'Это имя уже занято.');
      const salt = token();
      state.accounts.push({ slot, login: name, salt, hash: scryptSync(password, salt, 64).toString('hex') });
      if (slot === 1) state.invitation = null;
    }
    const key = token();
    const prior = tokenPattern.test(previous) ? hash(previous) : '';
    const valid = state.sessions.filter(item => item.expires > Date.now() && item.hash !== prior);
    state.sessions = [...valid.filter(item => item.slot !== slot), ...valid.filter(item => item.slot === slot).slice(-9),
      { hash: hash(key), slot, expires: Date.now() + sessionLifetime }];
    return json({ ...expose(state, slot), token: key });
  });
}

function requireSession(state, key) {
  const user = session(state, key);
  if (!user) throw failure(401, 'Войдите в поездку.');
  return user;
}

async function routeRequest(event, headers, method) {
  const route = event.queryStringParameters?.route;
  const key = headers['x-dubai-session'] || '';
  if (method !== 'GET' && headers['x-dubai-request'] !== '1') throw failure(403, 'Недопустимый запрос.');
  if (method === 'POST' && ['setup', 'login', 'join'].includes(route)) return authenticate(event, headers, route, key);

  const { state } = await snapshot();
  const active = session(state, key);
  if (method === 'GET' && route === 'session') return json(active
    ? expose(state, active.slot) : { setup: state.accounts.length === 0, setupCodeRequired: true });
  if (!active) throw failure(401, 'Войдите в поездку.');
  if (method === 'GET' && route === 'trip') return json(expose(state, active.slot));
  if (method === 'POST' && route === 'places') { const {query,provider}=requestJson(event,headers); if(typeof query!=='string'||!query.trim()||query.length>200) throw failure(400,'Введите название места.'); if(!await takePlaceLimit(active.slot)) throw failure(429,'Лимит поиска мест.'); return json(await searchPlaces(query.trim(),provider)); }
  if (method === 'POST' && route === 'assistant') {
    const { prompt, mode, context, history } = requestJson(event, headers, 12000);
    if (typeof prompt !== 'string' || !prompt.trim() || prompt.length > 1000) throw failure(400, 'Опиши задачу в 1000 символах или короче.');
    if ((assistantConfigured() || ['web','places','auto','place-details'].includes(mode)) && !await takeLimit('assistant:' + active.slot, 16, 3600)) {
      throw failure(429, 'Лимит помощника исчерпан. Попробуй позже или открой форму добавления.');
    }
    const date = state.trip.settings.start || new Date().toISOString().slice(0, 10);
    return json(await makeDraft(prompt.trim(), date, state.trip, active.slot, {mode,context,history}));
  }

  if (method === 'POST' && route === 'logout') {
    return update(next => {
      next.sessions = next.sessions.filter(item => item.hash !== hash(key));
      return json({});
    });
  }
  if (method === 'POST' && route === 'invite') {
    return update(next => {
      const user = requireSession(next, key);
      if (user.slot !== 0 || next.accounts.length !== 1) throw failure(409, 'Оба аккаунта уже созданы.');
      const invite = token();
      next.invitation = { hash: hash(invite), expires: Date.now() + 86_400_000 };
      return json({ invite });
    });
  }
  if (method === 'PUT' && route === 'trip') {
    const { rev, trip } = requestJson(event, headers, 950_000);
    if (!validTrip(trip) || !Number.isSafeInteger(rev)) throw failure(400, 'Проверьте даты, суммы и обязательные поля.');
    if (!await filesExist(fileIds(trip))) throw failure(400, 'Вложение не найдено.');
    for (let attempt = 0; attempt < 5; attempt++) {
      const { state: next, version } = await snapshot();
      const user = requireSession(next, key);
      if (next.rev !== rev) return json({ ...expose(next, user.slot), error: stale }, 409);
      if (!validTransferChanges(next.trip,trip)) throw failure(422, 'Конфликт: изменился остаток задолженности. Проверь перевод.');
      if (foreignReviewChanged(next.trip, trip, user.slot)) throw failure(403, 'Можно редактировать только своё мнение.');
      next.trip = trip;
      next.rev++;
      if (await writeState(version, next)) return json(expose(next, user.slot));
    }
    throw failure(503, 'Поездка сейчас обновляется. Повторите действие.');
  }
  if (method === 'POST' && route === 'recognize') {
    const mime = headers['content-type'];
    if (!imageTypes.includes(mime)) throw failure(415, 'Для распознавания нужен PNG, JPG или одностраничный PDF.');
    const contents = requestBody(event, 2 * 1024 * 1024);
    if (!contents.length) throw failure(400, 'Выберите файл.');
    if (!validFileSignature(contents,mime)) throw failure(415, 'Содержимое файла не соответствует формату.');
    if (!await takeLimit('ocr:' + active.slot, 12, 3600)) throw failure(429, 'Лимит распознавания. Попробуйте позже или вставьте текст.');
    return json({ text: await recognizeImage(contents, mime, active.slot) });
  }
  if (method === 'POST' && route === 'attachments') {
    const mime = headers['content-type'];
    if (!allowedTypes.has(mime)) throw failure(415, 'Выберите PDF, JPG, PNG, WebP или HEIC.');
    const contents = requestBody(event, 2 * 1024 * 1024);
    if (!contents.length) throw failure(400, 'Файл пуст.');
    if (!validFileSignature(contents,mime)) throw failure(415, 'Содержимое файла не соответствует формату.');
    let name;
    try { name = decodeURIComponent(headers['x-file-name'] || '').slice(0, 200); }
    catch { throw failure(400, 'Некорректное имя файла.'); }
    name ||= 'Вложение' + allowedTypes.get(mime);
    if (!await takeLimit('files:' + active.slot, 30, 3600)) throw failure(429, 'Слишком много вложений. Попробуйте позже.');
    const id = randomUUID();
    await saveFile({ id, name, mime, contents: contents.toString('base64') });
    return json({ id, name }, 201);
  }
  const attachmentId = typeof route === 'string' && route.startsWith('attachments/') ? route.slice(12) : '';
  if (method === 'GET' && uuidPattern.test(attachmentId)) {
    const file = await readFile(attachmentId);
    if (file) return { statusCode: 200, headers: { 'Content-Type': file.mime }, isBase64Encoded: true, body: file.contents };
  }
  throw failure(404, 'Данные не найдены.');
}

export async function handle(event) {
  const headers = Object.fromEntries(Object.entries(event.headers || {}).map(([key, value]) => [key.toLowerCase(), value]));
  const allowedOrigin = process.env.DUBAI_APP_ORIGIN;
  const originOK = allowedOrigin && headers.origin === allowedOrigin;
  const baseHeaders = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', Vary: 'Origin', 'X-Dubai-Release': '7.9.3', 'X-Dubai-Build': '29' };
  if (originOK) baseHeaders['Access-Control-Allow-Origin'] = allowedOrigin;
  try {
    if (!originOK) throw failure(403, 'Адрес приложения не разрешён.');
    const method = event.httpMethod || event.requestContext?.httpMethod;
    if (method === 'OPTIONS') return {
      statusCode: 204, body: '', headers: { ...baseHeaders,
        'Access-Control-Allow-Methods': 'GET, POST, PUT, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type, X-Dubai-Request, X-Dubai-Session, X-File-Name',
        'Access-Control-Max-Age': '600' },
    };
    const response = await routeRequest(event, headers, method);
    return { ...response, headers: { ...baseHeaders, ...response.headers } };
  } catch (error) {
    if (!error.status || error.status >= 500) console.error('Dubai Together API failure', {route: ['session','trip','assistant','places','attachments','recognize','login','invite','setup','join','logout'].includes(event.queryStringParameters?.route) ? event.queryStringParameters.route : 'other', status: error.status || 500, kind: error.name, operation: error.operation, dbCode: error.dbCode, upstreamStatus: error.upstreamStatus});
    const response = json({ error: error.status ? error.message : 'Ошибка сервера.' }, error.status || 500);
    return { ...response, headers: { ...baseHeaders, ...response.headers } };
  }
}

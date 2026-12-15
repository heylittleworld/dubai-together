import { searchPlaces } from './smart-search.mjs';
import { createServer } from 'node:http';
import { createServer as createHttpsServer } from 'node:https';
import { randomBytes, randomUUID, createHash, scryptSync, timingSafeEqual } from 'node:crypto';
import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { initialTrip, validTrip, validTransferChanges, fileIds, foreignReviewChanged } from './public/model.mjs';
import { recognizeImage, validFileSignature } from './vision.mjs';
import { makeDraft } from './assistant-ai.mjs';

const dataDirectory = process.env.DUBAI_DATA_DIR || join(import.meta.dirname, 'local-data');
mkdirSync(dataDirectory, { recursive: true });
const db = new DatabaseSync(join(dataDirectory, 'trip.sqlite'));
db.exec(`PRAGMA journal_mode = WAL;
  CREATE TABLE IF NOT EXISTS trip (id INTEGER PRIMARY KEY, rev INTEGER NOT NULL, data TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS people (slot INTEGER PRIMARY KEY, login TEXT UNIQUE NOT NULL, salt TEXT NOT NULL, hash TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY, slot INTEGER NOT NULL, expires INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS invitation (id INTEGER PRIMARY KEY, token TEXT NOT NULL, expires INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS attachments (id TEXT PRIMARY KEY, name TEXT NOT NULL, mime TEXT NOT NULL, contents BLOB NOT NULL);`);
db.prepare('INSERT OR IGNORE INTO trip VALUES (1, 0, ?)').run(JSON.stringify(initialTrip));

const secret = () => randomBytes(32).toString('base64url');
const digest = value => createHash('sha256').update(value).digest('hex');
const lifetime = 60 * 60 * 24 * 30;
const tls = process.env.DUBAI_TLS_CERT && process.env.DUBAI_TLS_KEY;
const secure = Boolean(tls || process.env.DUBAI_SECURE_COOKIE === '1');
const cookie = (value, age) => `dubai_session=${value}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${age}${secure ? '; Secure' : ''}`;
const tripRow = () => db.prepare('SELECT rev, data FROM trip WHERE id = 1').get();
const peopleCount = () => db.prepare('SELECT COUNT(*) AS count FROM people').get().count;
const shareInfo = () => ({ joined: peopleCount() === 2 });
const current = (slot, row = tripRow()) => ({ slot, rev: row.rev, trip: JSON.parse(row.data), ...shareInfo() });
const sessionToken = req => req.headers.cookie?.match(/(?:^|;\s*)dubai_session=([\w-]{43})(?:;|$)/)?.[1];
const session = token => token && db.prepare('SELECT slot FROM sessions WHERE token = ? AND expires > ?').get(digest(token), Date.now());
const attempts = new Map();
const fileTypes = new Map([['application/pdf', '.pdf'], ['image/jpeg', '.jpg'], ['image/png', '.png'],
  ['image/webp', '.webp'], ['image/heic', '.heic'], ['image/heif', '.heif']]);
const assets = new Map([
  ['/', ['index.html', 'text/html; charset=utf-8']],
  ['/index.html', ['index.html', 'text/html; charset=utf-8']],
  ['/app.mjs', ['app.mjs', 'text/javascript; charset=utf-8']],
  ['/model.mjs', ['model.mjs', 'text/javascript; charset=utf-8']],
  ['/import.mjs', ['import.mjs', 'text/javascript; charset=utf-8']],
  ['/map.mjs', ['map.mjs', 'text/javascript; charset=utf-8']],
  ['/assistant-input.mjs', ['assistant-input.mjs', 'text/javascript; charset=utf-8']],
  ['/config.mjs', ['config.mjs', 'text/javascript; charset=utf-8']],
  ['/vendor/leaflet.js', ['vendor/leaflet.js', 'text/javascript; charset=utf-8']],
  ['/vendor/leaflet.css', ['vendor/leaflet.css', 'text/css; charset=utf-8']],
  ['/vendor/images/layers.png', ['vendor/images/layers.png', 'image/png']],
  ['/vendor/images/layers-2x.png', ['vendor/images/layers-2x.png', 'image/png']],
  ['/vendor/images/marker-icon.png', ['vendor/images/marker-icon.png', 'image/png']],
  ['/vendor/images/marker-icon-2x.png', ['vendor/images/marker-icon-2x.png', 'image/png']],
  ['/vendor/images/marker-shadow.png', ['vendor/images/marker-shadow.png', 'image/png']],
  ['/styles.css', ['styles.css', 'text/css; charset=utf-8']],
  ['/sw.js', ['sw.js', 'text/javascript; charset=utf-8']],
  ['/manifest.webmanifest', ['manifest.webmanifest', 'application/manifest+json']],
  ['/icon.svg', ['icon.svg', 'image/svg+xml']],
  ['/favicon-32.png', ['favicon-32.png', 'image/png']],
  ['/icon-192.png', ['icon-192.png', 'image/png']],
  ['/icon-512.png', ['icon-512.png', 'image/png']],
  ['/apple-touch-icon.png', ['apple-touch-icon.png', 'image/png']],
  ['/dubai-skyline.webp', ['dubai-skyline.webp', 'image/webp']],
]);
const host = process.env.DUBAI_HOST || '127.0.0.1';
const publicHost = process.env.DUBAI_PUBLIC_HOST?.toLowerCase();
const loopback = ['127.0.0.1', '::1', '::ffff:127.0.0.1'];
const localAuthority = /^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/i;

function problem(status, message) {
  return Object.assign(new Error(message), { status });
}

function send(res, status, data, headers = {}) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers });
  res.end(JSON.stringify(data));
}

async function body(req, limit = 3 * 1024 * 1024) {
  if (Number(req.headers['content-length']) > limit) throw problem(413, 'Превышен допустимый размер.');
  const chunks = [];
  let bytes = 0;
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    bytes += chunk.length;
    if (bytes > limit) throw problem(413, 'Превышен допустимый размер.');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

async function json(req, limit) {
  if (req.headers['content-type']?.split(';')[0] !== 'application/json') throw problem(415, 'Ожидается JSON.');
  try { return JSON.parse((await body(req, limit)).toString()); }
  catch (error) { throw error.status ? error : problem(400, 'Не удалось прочитать данные.'); }
}

function authLimit(req) {
  const now = Date.now();
  for (const [key, value] of attempts) if (value.until < now) attempts.delete(key);
  const key = req.socket.remoteAddress;
  if (attempts.size > 2000 && !attempts.has(key)) throw problem(429, 'Попробуйте войти позже.');
  const attempt = attempts.get(key) || { count: 0, until: now + 60_000 };
  if (++attempt.count > 10) throw problem(429, 'Слишком много попыток. Попробуйте через минуту.');
  attempts.set(key, attempt);
}

async function auth(req, res, action) {
  authLimit(req);
  const { login, password, invite } = (await json(req, 4096)) || {};
  const normalized = typeof login === 'string' ? login.trim().toLowerCase() : '';
  if (normalized.length < 2 || normalized.length > 80 || typeof password !== 'string' || password.length < 10 || password.length > 128) {
    throw problem(400, 'Введите имя для входа (от 2 символов) и пароль (от 10 символов).');
  }
  let slot;
  if (action === 'login') {
    const user = db.prepare('SELECT * FROM people WHERE login = ?').get(normalized);
    const candidate = scryptSync(password, user?.salt || 'unknown-user-salt', 64);
    if (!user || !timingSafeEqual(candidate, Buffer.from(user.hash, 'hex'))) throw problem(401, 'Проверьте имя и пароль.');
    slot = user.slot;
  } else {
    slot = action === 'setup' ? 0 : 1;
    const count = peopleCount();
    if (slot === 0) {
      if (count !== 0) throw problem(403, 'Первый аккаунт уже создан.');
      if (!loopback.includes(req.socket.remoteAddress) || !localAuthority.test(req.headers.host)) {
        throw problem(403, 'Первый аккаунт создаётся на компьютере, где запущен сервер.');
      }
    }
    if (slot === 1) {
      const active = db.prepare('SELECT token FROM invitation WHERE id = 1 AND expires > ?').get(Date.now());
      if (count !== 1 || typeof invite !== 'string' || !active || active.token !== digest(invite)) {
        throw problem(403, 'Приглашение истекло или уже использовано.');
      }
    }
    if (db.prepare('SELECT 1 FROM people WHERE login = ?').get(normalized)) throw problem(409, 'Это имя уже занято.');
    const salt = secret();
    const hash = scryptSync(password, salt, 64).toString('hex');
    db.exec('BEGIN');
    try {
      db.prepare('INSERT INTO people VALUES (?, ?, ?, ?)').run(slot, normalized, salt, hash);
      if (slot === 1) db.exec('DELETE FROM invitation');
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }
  const token = secret();
  db.prepare('DELETE FROM sessions WHERE expires <= ?').run(Date.now());
  const previous = sessionToken(req);
  if (previous) db.prepare('DELETE FROM sessions WHERE token = ?').run(digest(previous));
  db.prepare('INSERT INTO sessions VALUES (?, ?, ?)').run(digest(token), slot, Date.now() + lifetime * 1000);
  send(res, 200, current(slot), { 'Set-Cookie': cookie(token, lifetime) });
}

async function request(req, res) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: blob: https://tile.openstreetmap.org https://tile.openstreetmap.de https://tile.tracestrack.com https://upload.wikimedia.org https://thumb.wikimedia.org; connect-src 'self' https://api.open-meteo.com https://open.er-api.com https://upload.wikimedia.org https://thumb.wikimedia.org; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
  const authority = req.headers.host?.toLowerCase() || '';
  if (!localAuthority.test(authority) && authority !== publicHost) {
    throw problem(403, 'Этот адрес не настроен для поездки.');
  }
  const path = new URL(req.url, 'http://localhost').pathname;
  const method = req.method;
  if (!path.startsWith('/api/')) {
    const asset = assets.get(path);
    if (!asset || !['GET', 'HEAD'].includes(method)) throw problem(404, 'Страница не найдена.');
    const contents = readFileSync(join(import.meta.dirname, 'public', asset[0]));
    res.writeHead(200, { 'Content-Type': asset[1], 'Cache-Control': 'no-cache' });
    res.end(method === 'HEAD' ? undefined : contents);
    return;
  }
  if (method !== 'GET' && req.headers['x-dubai-request'] !== '1') throw problem(403, 'Недопустимый запрос.');
  const token = sessionToken(req);
  const user = session(token);
  if (path === '/api/session' && method === 'GET') return send(res, 200, user ? current(user.slot) : { setup: peopleCount() === 0 });
  if (method === 'POST' && ['/api/setup', '/api/login', '/api/join'].includes(path)) return auth(req, res, path.slice(5));
  if (!user) throw problem(401, 'Войдите в поездку.');
  if (path === '/api/logout' && method === 'POST') {
    db.prepare('DELETE FROM sessions WHERE token = ?').run(digest(token));
    return send(res, 200, {}, { 'Set-Cookie': cookie('', 0) });
  }
  if (path === '/api/invite' && method === 'POST') {
    if (user.slot !== 0 || peopleCount() !== 1) throw problem(409, 'Оба аккаунта уже созданы.');
    const invite = secret();
    db.prepare('INSERT OR REPLACE INTO invitation VALUES (1, ?, ?)').run(digest(invite), Date.now() + 86_400_000);
    return send(res, 200, { invite });
  }
  if (path === '/api/trip' && method === 'GET') return send(res, 200, current(user.slot));
  if (path === '/api/places' && method === 'POST') { const {query,provider}=await json(req,4096); if(typeof query!=='string'||!query.trim()||query.length>200) throw problem(400,'Введите название места.'); return send(res,200,await searchPlaces(query.trim(),provider)); }
  if (path === '/api/assistant' && method === 'POST') {
    const { prompt, mode, context, history } = await json(req, 12000);
    if (typeof prompt !== 'string' || !prompt.trim() || prompt.length > 1000) throw problem(400, 'Опиши задачу в 1000 символах или короче.');
    const date = JSON.parse(tripRow().data).settings.start || new Date().toISOString().slice(0, 10);
    return send(res, 200, await makeDraft(prompt.trim(), date, JSON.parse(tripRow().data), user.slot, {mode,context,history}));
  }
  if (path === '/api/recognize' && method === 'POST') {
    const mimeType = req.headers['content-type'];
    if (!['image/png', 'image/jpeg', 'application/pdf'].includes(mimeType)) {
      throw problem(415, 'Для распознавания нужен скриншот PNG, JPG или одностраничный PDF.');
    }
    const image = await body(req, 7 * 1024 * 1024);
    if (!image.length) throw problem(400, 'Выберите скриншот.');
    if (!validFileSignature(image,mimeType)) throw problem(415, 'Содержимое файла не соответствует формату.');
    return send(res, 200, { text: await recognizeImage(image, mimeType, user.slot) });
  }
  if (path === '/api/trip' && method === 'PUT') {
    const { rev, trip } = (await json(req)) || {};
    if (!validTrip(trip) || !Number.isSafeInteger(rev)) throw problem(400, 'Проверьте даты, суммы и обязательные поля.');
    const row = tripRow();
    if (row.rev !== rev) return send(res, 409, { ...current(user.slot, row), error: 'Другая участница сохранила изменения. Проверьте обновлённые данные.' });
    if (foreignReviewChanged(JSON.parse(row.data), trip, user.slot)) throw problem(403, 'Можно редактировать только своё мнение.');
    if (!validTransferChanges(JSON.parse(row.data),trip)) throw problem(422, 'Конфликт: изменился остаток задолженности. Проверь перевод.');
    const attachmentExists = db.prepare('SELECT 1 FROM attachments WHERE id = ?');
    if (fileIds(trip).some(id => !attachmentExists.get(id))) throw problem(400, 'Вложение не найдено.');
    const updated = db.prepare('UPDATE trip SET rev = rev + 1, data = ? WHERE id = 1 AND rev = ?').run(JSON.stringify(trip), rev);
    if (!updated.changes) return send(res, 409, { ...current(user.slot), error: 'Другая участница сохранила изменения. Проверьте обновлённые данные.' });
    return send(res, 200, current(user.slot));
  }
  if (path === '/api/attachments' && method === 'POST') {
    const mime = req.headers['content-type'];
    if (!fileTypes.has(mime)) throw problem(415, 'Выберите PDF, JPG, PNG, WebP или HEIC.');
    let name;
    try { name = decodeURIComponent(req.headers['x-file-name'] || '').slice(0, 200); }
    catch { throw problem(400, 'Некорректное имя файла.'); }
    const contents = await body(req, 8 * 1024 * 1024);
    if (!contents.length) throw problem(400, 'Файл пуст.');
    if (!validFileSignature(contents,mime)) throw problem(415, 'Содержимое файла не соответствует формату.');
    const id = randomUUID();
    name ||= 'Вложение' + fileTypes.get(mime);
    db.prepare('INSERT INTO attachments VALUES (?, ?, ?, ?)').run(id, name, mime, contents);
    return send(res, 201, { id, name });
  }
  const attachmentId = path.match(/^\/api\/attachments\/([a-f\d-]{36})$/)?.[1];
  if (attachmentId && method === 'GET') {
    const file = db.prepare('SELECT * FROM attachments WHERE id = ?').get(attachmentId);
    if (file) {
      res.writeHead(200, { 'Content-Type': file.mime, 'Cache-Control': 'no-store',
        'Content-Disposition': "attachment; filename*=UTF-8''" + encodeURIComponent(file.name).replace(/['()]/g, c => '%' + c.charCodeAt(0).toString(16)) });
      return res.end(file.contents);
    }
  }
  throw problem(404, 'Данные не найдены.');
}

const handler = (req, res) => request(req, res).catch(error => {
  if (!error.status) console.error(error.message);
  if (!res.headersSent) send(res, error.status || 500, { error: error.status ? error.message : 'Ошибка сервера.' });
  else res.end();
});
const server = tls
  ? createHttpsServer({ cert: readFileSync(process.env.DUBAI_TLS_CERT), key: readFileSync(process.env.DUBAI_TLS_KEY) }, handler)
  : createServer(handler);
server.listen(Number(process.env.DUBAI_PORT || 4178), host, () => {
  const displayHost = host.includes(':') ? `[${host}]` : host;
  console.log(`Dubai Together — ${tls ? 'https' : 'http'}://${displayHost}:${server.address().port}`);
});

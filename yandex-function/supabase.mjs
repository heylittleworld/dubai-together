const statePath = 'dubai_together_state?id=eq.1';
const filesPath = 'dubai_together_files';

function sharedMode() {
  const mode = process.env.DUBAI_DB_MODE || 'dedicated';
  if (!['shared', 'dedicated'].includes(mode)) throw Object.assign(new Error('Неизвестный режим базы Dubai Together.'), { status: 503 });
  return mode === 'shared';
}

async function request(path, { method = 'GET', body, representation = false, shared = false } = {}) {
  const url = process.env.SUPABASE_URL;
  const key = shared ? process.env.SUPABASE_PUBLISHABLE_KEY : process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) throw Object.assign(new Error('Supabase ещё не подключён.'), { status: 503 });

  const headers = { apikey: key, 'Content-Type': 'application/json' };
  if (!key.startsWith('sb_secret_') && !key.startsWith('sb_publishable_')) headers.Authorization = 'Bearer ' + key;
  if (representation) headers.Prefer = 'return=representation';
  const operation = shared ? body?.p_operation : undefined;
  let response;
  try {
    response = await fetch(new URL('/rest/v1/' + path, url), {
      method, headers, body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(7000), redirect: 'error',
    });
  } catch (error) {
    throw Object.assign(new Error(error.name === 'TimeoutError' ? 'Общая база не ответила вовремя.' : 'Нет связи с общей базой.'), { status: 502, operation });
  }
  if (!response.ok) {
    const data = await response.json().catch(() => null);
    const dbCode = typeof data?.code === 'string' && /^[A-Z0-9]{5,8}$/.test(data.code) ? data.code : undefined;
    const message = operation === 'limit_take' ? 'Не удалось проверить лимит запроса.'
      : [401,403].includes(response.status) ? 'Функция не получила доступ к базе Dubai Together.' : 'Общая база недоступна.';
    throw Object.assign(new Error(message), { status: 502, dbCode, operation, upstreamStatus: response.status });
  }
  const text = await response.text();
  return text ? JSON.parse(text) : null;
}

function scopedRequest(operation, args = {}) {
  const key = process.env.DUBAI_DATABASE_KEY;
  if (!key || !/^[\w-]{43}$/.test(key) || !process.env.SUPABASE_PUBLISHABLE_KEY?.startsWith('sb_publishable_')) {
    throw Object.assign(new Error('Укажите отдельные ключи для общей базы Dubai Together.'), { status: 503 });
  }
  return request('rpc/dubai_together_shared', { method: 'POST', shared: true, body: { p_key: key, p_operation: operation, p_args: args } });
}

export async function readState() {
  const row = sharedMode() ? await scopedRequest('state_read') : (await request(statePath + '&select=version,payload'))[0];
  if (!row) throw Object.assign(new Error('Сначала создайте таблицы Dubai Together в Supabase.'), { status: 503 });
  return row;
}

export async function writeState(version, payload) {
  if (sharedMode()) return scopedRequest('state_write', { version, payload });
  const changed = await request(statePath + '&version=eq.' + version + '&select=version', {
    method: 'PATCH', body: { version: version + 1, payload }, representation: true,
  });
  return changed.length === 1;
}

export function takeLimit(key, max, seconds) {
  if (sharedMode()) return scopedRequest('limit_take', { key, max, seconds });
  return request('rpc/dubai_together_take_limit', {
    method: 'POST', body: { limit_key: key, max_hits: max, window_seconds: seconds },
  });
}

export async function takePlaceLimit(slot) {
  try {
    return await takeLimit('places:' + slot, 30, 3600);
  } catch (error) {
    // Older shared RPC definitions reject places before the counter is touched.
    // Reuse the supported assistant bucket with its stricter limit in that case.
    if (!(error.operation === 'limit_take' && error.upstreamStatus === 400 && error.dbCode === '22023')) throw error;
    console.warn('Dubai Together: legacy places allowlist; using the assistant limit');
    return takeLimit('assistant:' + slot, 16, 3600);
  }
}

export function pruneLimits() {
  if (sharedMode()) return scopedRequest('limit_prune');
  const cutoff = new Date(Date.now() - 3_600_000).toISOString();
  return request('dubai_together_limits?expires_at=lt.' + encodeURIComponent(cutoff), { method: 'DELETE' });
}

export async function filesExist(ids) {
  for (let i = 0; i < ids.length; i += 100) {
    const batch = ids.slice(i, i + 100);
    if (sharedMode()) {
      if (!await scopedRequest('file_exists', { ids: batch })) return false;
      continue;
    }
    const found = await request(filesPath + '?select=id&id=in.(' + batch.join(',') + ')');
    if (found.length !== batch.length) return false;
  }
  return true;
}

export function saveFile(file) {
  return sharedMode() ? scopedRequest('file_write', file) : request(filesPath, { method: 'POST', body: file });
}

export async function readFile(id) {
  return sharedMode() ? scopedRequest('file_read', { id }) : (await request(filesPath + '?id=eq.' + id + '&select=name,mime,contents'))[0];
}

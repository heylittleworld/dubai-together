const statePath = 'dubai_together_state?id=eq.1';
const filesPath = 'dubai_together_files';

async function request(path, { method = 'GET', body, representation = false } = {}) {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) throw Object.assign(new Error('Supabase ещё не подключён.'), { status: 503 });

  const headers = { apikey: key, 'Content-Type': 'application/json' };
  if (!key.startsWith('sb_secret_')) headers.Authorization = 'Bearer ' + key;
  if (representation) headers.Prefer = 'return=representation';
  const response = await fetch(new URL('/rest/v1/' + path, url), {
    method, headers, body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(7000),
  });
  if (!response.ok) throw Object.assign(new Error('Общая база недоступна.'), { status: 502 });
  const text = await response.text();
  return text ? JSON.parse(text) : null;
}

export async function readState() {
  const [row] = await request(statePath + '&select=version,payload');
  if (!row) throw Object.assign(new Error('Сначала создайте таблицы Dubai Together в Supabase.'), { status: 503 });
  return row;
}

export async function writeState(version, payload) {
  const changed = await request(statePath + '&version=eq.' + version + '&select=version', {
    method: 'PATCH', body: { version: version + 1, payload }, representation: true,
  });
  return changed.length === 1;
}

export function takeLimit(key, max, seconds) {
  return request('rpc/dubai_together_take_limit', {
    method: 'POST', body: { limit_key: key, max_hits: max, window_seconds: seconds },
  });
}

export function pruneLimits() {
  const cutoff = new Date(Date.now() - 3_600_000).toISOString();
  return request('dubai_together_limits?expires_at=lt.' + encodeURIComponent(cutoff), { method: 'DELETE' });
}

export async function filesExist(ids) {
  for (let i = 0; i < ids.length; i += 100) {
    const batch = ids.slice(i, i + 100);
    const found = await request(filesPath + '?select=id&id=in.(' + batch.join(',') + ')');
    if (found.length !== batch.length) return false;
  }
  return true;
}

export function saveFile(file) {
  return request(filesPath, { method: 'POST', body: file });
}

export async function readFile(id) {
  const [file] = await request(filesPath + '?id=eq.' + id + '&select=name,mime,contents');
  return file;
}

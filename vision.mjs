const failure = (status, message) => Object.assign(new Error(message), { status });
const recent = new Map();
const running = new Set();

export async function recognizeImage(contents, mimeType, slot) {
  const key = process.env.YANDEX_VISION_API_KEY;
  const folder = process.env.YANDEX_VISION_FOLDER_ID;
  if (!key || !folder) throw failure(503, 'Облачное распознавание ещё не подключено. Можно вставить текст из документа.');
  const now = Date.now();
  const attempts = (recent.get(slot) || []).filter(time => time > now - 60 * 60 * 1000);
  if (running.has(slot) || attempts.length >= 12) throw failure(429, 'Лимит распознавания. Попробуйте позже или вставьте текст.');
  recent.set(slot, [...attempts, now]);
  running.add(slot);
  try {
    const response = await fetch('https://ai.api.cloud.yandex.net/ocr/v1/recognizeText', {
      method: 'POST',
      headers: {
        Authorization: 'Api-Key ' + key, 'x-folder-id': folder,
        'x-data-logging-enabled': 'false', 'Content-Type': 'application/json',
      },
      signal: AbortSignal.timeout(20_000),
      body: JSON.stringify({ mimeType, languageCodes: ['ru', 'en'], model: 'page', content: contents.toString('base64') }),
    });
    if (response.status === 400 || response.status === 413) throw failure(422, 'Не удалось прочитать файл. Попробуйте обрезать скриншот до нужного фрагмента.');
    if (!response.ok) throw failure(502, 'Yandex Vision OCR сейчас недоступен. Попробуйте позже или вставьте текст.');
    const data = await response.json();
    const text = data.result?.textAnnotation?.fullText?.trim();
    if (!text) throw failure(422, 'На скриншоте не удалось найти текст.');
    return text.slice(0, 12000);
  } catch (error) {
    if (error.status) throw error;
    throw failure(502, 'Не удалось соединиться с сервисом распознавания. Попробуйте позже или вставьте текст.');
  } finally { running.delete(slot); }
}

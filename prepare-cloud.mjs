import { spawnSync } from 'node:child_process';
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const endpoint = process.argv[2] ? new URL(process.argv[2]) : null;
if (endpoint && (endpoint.protocol !== 'https:' || endpoint.hostname !== 'functions.yandexcloud.net'
  || !/^\/[a-z\d]+$/i.test(endpoint.pathname) || endpoint.search || endpoint.hash || endpoint.username || endpoint.password)) {
  throw new Error('Укажите HTTPS-ссылку на функцию без параметров.');
}

const root = import.meta.dirname;
const output = join(root, 'dist');
const pages = join(output, 'pages');
await mkdir(pages, { recursive: true });
const assets = ['styles.css', 'manifest.webmanifest', 'icon.svg',
  'icon-192.png', 'icon-512.png', 'apple-touch-icon.png'];
await Promise.all(assets.map(asset => copyFile(join(root, 'public', asset), join(pages, asset))));
for (const file of ['index.html', 'sw.js', 'app.mjs', 'model.mjs', 'import.mjs', 'map.mjs', 'assistant-input.mjs']) {
  const content = await readFile(join(root, 'public', file), 'utf8');
  await writeFile(join(pages, file.replace(/\.mjs$/, '.js')), content.replace(/\b(app|model|import|config|map|assistant-input)\.mjs\b/g, '$1.js'));
}
await writeFile(join(pages, '.nojekyll'), '');
await writeFile(join(pages, 'config.js'), `export const cloudFunctionUrl = ${JSON.stringify(endpoint?.href || '')};\n`);

const archive = join(output, 'yandex-function.zip');
const staging = join(output, 'function-source');
await Promise.all(['yandex-function', 'public'].map(path => mkdir(join(staging, path), { recursive: true })));
const files = ['yandex-function/index.js', 'yandex-function/handler.mjs', 'yandex-function/supabase.mjs',
  'public/model.mjs', 'public/import.mjs', 'public/assistant-input.mjs', 'vision.mjs', 'assistant-ai.mjs'];
await Promise.all(files.map(file => copyFile(join(root, file), join(staging, file))));
await writeFile(join(staging, 'index.js'), "module.exports = require('./yandex-function/index.js');\n");
const entries = ['index.js', ...files];
const command = process.platform === 'win32' ? ['tar.exe', ['-a', '-cf', archive, ...entries]] : ['zip', ['-q', archive, ...entries]];
const result = spawnSync(command[0], command[1], { cwd: staging, stdio: 'inherit' });
if (result.error || result.status !== 0) throw result.error || new Error('Не удалось создать ZIP функции.');

console.log('GitHub Pages:', pages);
console.log('Yandex Cloud Functions:', archive);
console.log('Точка входа: index.handler');
if (!endpoint) console.log('Перед публикацией Pages повторите сборку с HTTPS-адресом функции.');

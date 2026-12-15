import { copyFile, cp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, posix } from 'node:path';

const serverOnly = process.argv.includes('--server-only');
const endpointArg=process.argv.slice(2).find(arg=>arg!=='--server-only');
const endpoint = endpointArg ? new URL(endpointArg) : null;
if (endpoint && (endpoint.protocol !== 'https:' || endpoint.hostname !== 'functions.yandexcloud.net'
  || !/^\/[a-z\d]+$/i.test(endpoint.pathname) || endpoint.search || endpoint.hash || endpoint.username || endpoint.password)) {
  throw new Error('Укажите HTTPS-ссылку на функцию без параметров.');
}

const root = import.meta.dirname;
const output = join(root, 'dist');
const pages = join(output, 'pages');
if(!serverOnly){
const tileKey = process.env.DUBAI_MAP_BROWSER_KEY || '';
if (tileKey && !/^[A-Za-z0-9._~-]{6,160}$/.test(tileKey)) throw new Error('Некорректный публичный ключ растровых тайлов.');
await mkdir(join(pages, 'vendor'), { recursive: true });
await Promise.all(['leaflet.js','leaflet.css','LEAFLET-LICENSE.txt'].map(file=>copyFile(join(root,'public','vendor',file),join(pages,'vendor',file))));
await cp(join(root,'public','vendor','images'),join(pages,'vendor','images'),{recursive:true});
const assets = ['styles.css', 'manifest.webmanifest', 'icon.svg', 'dubai-skyline.webp',
  'icon-192.png', 'icon-512.png', 'apple-touch-icon.png', 'favicon-32.png'];
await Promise.all(assets.map(asset => copyFile(join(root, 'public', asset), join(pages, asset))));
for (const file of ['index.html', 'sw.js', 'app.mjs', 'model.mjs', 'import.mjs', 'map.mjs', 'assistant-input.mjs']) {
  const content = await readFile(join(root, 'public', file), 'utf8');
  await writeFile(join(pages, file.replace(/\.mjs$/, '.js')), content.replace(/\b(app|model|import|config|map|assistant-input)\.mjs\b/g, '$1.js'));
}
await writeFile(join(pages, '.nojekyll'), '');
await writeFile(join(pages, 'config.js'), `export const cloudFunctionUrl = ${JSON.stringify(endpoint?.href || '')};\nexport const tracestrackTileKey = ${JSON.stringify(tileKey)};\n`);
}

// Each module keeps its own scope. The editor build uses only Node's built-ins and these named imports.
const bundled = new Map();
const blocks = [];
async function bundle(file) {
  if (bundled.has(file)) {
    const completed = bundled.get(file);
    if (!completed) throw new Error('Циклический импорт в ' + file);
    return completed;
  }
  bundled.set(file, null);
  let code = await readFile(join(root, file), 'utf8');
  const imports = [...code.matchAll(/^import\s+\{([^}]+)\}\s+from\s+'([^']+)';[ \t]*$/gm)];
  for (const [statement, names, specifier] of imports) {
    const source = specifier.startsWith('node:') ? `require(${JSON.stringify(specifier)})`
      : await bundle(posix.normalize(posix.join(posix.dirname(file), specifier)));
    code = code.replace(statement, `const { ${names.trim().replace(/\s+as\s+/g, ': ')} } = ${source};`);
  }
  const exports = [];
  code = code.replace(/^export\s+(?=(?:async\s+)?(?:function|const)\s+(\w+))/gm, (_, name) => {
    exports.push(name);
    return '';
  });
  if (/^(?:import|export)\s/m.test(code)) throw new Error('Неподдерживаемый импорт или экспорт в ' + file);
  const id = 'part' + blocks.length;
  blocks.push(`// ${file}\nconst ${id} = (() => {\n${code.trim()}\nreturn { ${exports.join(', ')} };\n})();`);
  bundled.set(file, id);
  return id;
}

const handler = await bundle('yandex-function/handler.mjs');
const functionDirectory = join(output, 'yandex-function');
await mkdir(functionDirectory, { recursive: true });
const editorFile = join(functionDirectory, 'index.js');
await writeFile(editorFile, `// Dubai Together. Вставьте этот файл целиком в редактор Yandex Cloud Functions.\n'use strict';\n\n${blocks.join('\n\n')}\n\nexports.handler = ${handler}.handle;\n`);

if(!serverOnly)console.log('GitHub Pages:', pages);
console.log('Редактор Yandex Cloud Functions:', editorFile);
console.log('Точка входа: index.handler');
if (!endpoint&&!serverOnly) console.log('Перед публикацией Pages повторите сборку с HTTPS-адресом функции.');

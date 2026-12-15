const scope = self.registration.scope;
const prefix = 'dubai-together-shell-' + new URL(scope).pathname + '-';
const CACHE = prefix + 'v32';
const SHELL = ['./', './index.html', './styles.css', './app.mjs', './model.mjs', './import.mjs', './config.mjs', './map.mjs', './assistant-input.mjs',
  './manifest.webmanifest', './icon.svg', './icon-192.png', './icon-512.png', './apple-touch-icon.png', './favicon-32.png', './dubai-skyline.webp']
  .map(path => new URL(path, scope).href);

const MAP_ASSETS = ['./vendor/leaflet.js','./vendor/leaflet.css'].map(path=>new URL(path,scope).href);
self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(async cache=>{await cache.addAll(SHELL.map(url=>new Request(url,{cache:'reload'})));await Promise.all(MAP_ASSETS.map(url=>cache.add(new Request(url,{cache:'reload'})).catch(()=>{})));}));
});
self.addEventListener('message', event => {
  if (event.data?.type === 'activate-shell') event.waitUntil(self.skipWaiting());
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys
    .filter(key => (key.startsWith(prefix) || (new URL(scope).pathname === '/' && /^dubai-together-shell-v\d+$/.test(key))) && key !== CACHE && key !== prefix + 'v31')
    .map(key => caches.delete(key)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || !url.href.startsWith(scope) || ![...SHELL,...MAP_ASSETS].includes(url.origin + url.pathname)) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const cached = await cache.match(url.origin + url.pathname);
    return cached || fetch(event.request);
  })());
});

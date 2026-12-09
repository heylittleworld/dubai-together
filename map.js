const tileSize = 256;
const limit = 85.051128;
const dubai = { lat: 25.198, lng: 55.271 };
const maxZoom = 19;
const minZoom = 4;
const clamp = (n, low, high) => Math.min(high, Math.max(low, n));
const radians = Math.PI / 180;
const markerColors = { bookings: '#7850a5', route: '#28775b', wish: '#ac5545', food: '#b97324', selected: '#163e33' };
const element = (tag, className) => Object.assign(document.createElement(tag), { className });

export function validLocation(point) {
  return point && Number.isFinite(point.lat) && Number.isFinite(point.lng)
    && Math.abs(point.lat) <= limit && Math.abs(point.lng) <= 180;
}

export function locationFromLink(link) {
  if (!link) return null;
  try {
    const url = new URL(link);
    const coordinates = /(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)/;
    const google = /^(?:www\.)?google\.[a-z.]+$/i.test(url.hostname) && url.pathname.startsWith('/maps');
    let pairs = [];
    if (google) {
      const embedded = url.pathname.match(/!3d(-?[\d.]+)!4d(-?[\d.]+)/);
      pairs = [embedded, url.searchParams.get('query')?.match(coordinates), url.searchParams.get('q')?.match(coordinates)];
      if (!url.pathname.includes('/place/')) pairs.push(url.pathname.match(/@(-?[\d.]+),(-?[\d.]+)/));
    } else if (['www.openstreetmap.org', 'openstreetmap.org'].includes(url.hostname)) {
      pairs = [[null, url.searchParams.get('mlat'), url.searchParams.get('mlon')]];
    }
    for (const pair of pairs) {
      if (!pair?.[1] || !pair[2]) continue;
      const point = { lat: Number(pair[1]), lng: Number(pair[2]) };
      if (validLocation(point)) return point;
    }
  } catch {}
  return null;
}

function project(point, zoom) {
  const scale = tileSize * 2 ** zoom;
  const sin = Math.sin(clamp(point.lat, -limit, limit) * radians);
  return { x: (point.lng + 180) / 360 * scale, y: (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * scale };
}

function unproject(x, y, zoom) {
  const scale = tileSize * 2 ** zoom;
  return { lat: clamp(Math.atan(Math.sinh(Math.PI * (1 - 2 * y / scale))) / radians, -limit, limit),
    lng: ((x / scale * 360 % 360 + 360) % 360 + 180) % 360 - 180 };
}

function viewFor(markers, width, height) {
  if (!markers.length) return { center: dubai, zoom: 12 };
  if (markers.length === 1) return { center: markers[0].point, zoom: 15 };
  const points = markers.map(marker => project(marker.point, 0));
  const minX = Math.min(...points.map(point => point.x));
  const maxX = Math.max(...points.map(point => point.x));
  const minY = Math.min(...points.map(point => point.y));
  const maxY = Math.max(...points.map(point => point.y));
  const scale = Math.min((width - 100) / Math.max(maxX - minX, 0.00001), (height - 110) / Math.max(maxY - minY, 0.00001));
  return { center: unproject((minX + maxX) / 2, (minY + maxY) / 2, 0), zoom: clamp(Math.floor(Math.log2(Math.max(1, scale))), minZoom, 15) };
}

export function mountMap(root, { markers = [], selection, pick, onMarker, onView } = {}) {
  const viewport = element('div', 'map-viewport');
  viewport.tabIndex = 0;
  viewport.setAttribute('role', 'group');
  viewport.setAttribute('aria-label', pick ? 'Выбор точки на карте Дубая' : 'Интерактивная карта Дубая');
  const layer = element('div', 'map-layer');
  const tiles = element('div', 'map-tiles');
  const pins = element('div', 'map-pins');
  layer.append(tiles, pins);
  viewport.append(layer);
  const attribution = element('a', 'map-attribution');
  attribution.href = 'https://www.openstreetmap.org/copyright';
  attribution.target = '_blank';
  attribution.rel = 'noopener noreferrer';
  attribution.textContent = '© OpenStreetMap contributors';
  const controls = element('div', 'map-z-controls');
  const control = (label, symbol, handler) => {
    const button = element('button', 'map-control');
    button.type = 'button';
    button.setAttribute('aria-label', label);
    button.title = label;
    button.textContent = symbol;
    button.addEventListener('click', handler);
    controls.append(button);
    return button;
  };
  let pending = selection;
  let width = 0;
  let height = 0;
  let zoom = 12;
  let center = selection || dubai;
  let drag;
  let anchored = false;
  let zoomEvents = 0;
  const visible = new Map();
  const previous = new Map();
  const viewMarkers = () => pick && pending ? [{ key: 'selected', point: pending, type: 'selected', title: 'Выбранная точка' }] : markers;

  function draw() {
    if (!width || !height) return;
    const centerAt = project(center, zoom);
    const left = centerAt.x - width / 2;
    const top = centerAt.y - height / 2;
    const n = 2 ** zoom;
    const currentTiles = new Set();
    for (let y = Math.max(0, Math.floor(top / tileSize)); y <= Math.min(n - 1, Math.floor((top + height) / tileSize)); y++) {
      for (let x = Math.floor(left / tileSize); x <= Math.floor((left + width) / tileSize); x++) {
        const key = zoom + '/' + x + '/' + y;
        currentTiles.add(key);
        let tile = visible.get(key);
        if (!tile) {
          tile = element('img', 'map-tile');
          tile.alt = '';
          tile.draggable = false;
          tile.referrerPolicy = 'strict-origin-when-cross-origin';
          tile.src = 'https://tile.openstreetmap.org/' + zoom + '/' + ((x % n + n) % n) + '/' + y + '.png';
          visible.set(key, tile);
          tiles.append(tile);
        }
        tile.style.transform = `translate(${Math.round(x * tileSize - left)}px, ${Math.round(y * tileSize - top)}px)`;
      }
    }
    for (const [key, node] of visible) if (!currentTiles.has(key)) { node.remove(); visible.delete(key); }
    const currentPins = new Set();
    for (const marker of viewMarkers()) {
      const point = project(marker.point, zoom);
      const x = point.x - left;
      const y = point.y - top;
      if (x < -25 || y < -25 || x > width + 25 || y > height + 25) continue;
      currentPins.add(marker.key);
      let button = previous.get(marker.key);
      if (!button) {
        button = element('button', 'map-pin');
        button.type = 'button';
        button.setAttribute('aria-label', marker.title);
        button.title = marker.title;
        button.style.setProperty('--pin', markerColors[marker.type]);
        if (marker.key === 'selected') button.disabled = true;
        else button.addEventListener('click', () => onMarker?.(marker));
        previous.set(marker.key, button);
        pins.append(button);
      }
      button.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px) translate(-50%, -50%)`;
    }
    for (const [key, node] of previous) if (!currentPins.has(key)) { node.remove(); previous.delete(key); }
    onView?.({ center, zoom });
  }

  function fit() {
    ({ center, zoom } = viewFor(viewMarkers(), width, height));
    draw();
  }
  function scale(change, x = width / 2, y = height / 2) {
    const next = clamp(zoom + change, minZoom, maxZoom);
    if (next === zoom) return;
    const projected = project(center, zoom);
    const factor = 2 ** (next - zoom);
    center = unproject((projected.x + x - width / 2) * factor - x + width / 2,
      (projected.y + y - height / 2) * factor - y + height / 2, next);
    zoom = next;
    draw();
  }
  function pan(dx, dy) {
    const at = project(center, zoom);
    center = unproject(at.x - dx, at.y - dy, zoom);
    draw();
  }
  control('Приблизить', '+', () => scale(1));
  control('Отдалить', '−', () => scale(-1));
  control('Показать все точки', '◎', fit);
  if (pick) control('Выбрать центр карты', '✓', () => { pending = center; pick(center); draw(); });
  root.append(viewport, controls, attribution);

  viewport.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0 || event.target.closest('button')) return;
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY, dx: 0, dy: 0 };
    viewport.setPointerCapture(event.pointerId);
  });
  viewport.addEventListener('pointermove', event => {
    if (drag?.id !== event.pointerId) return;
    drag.dx = event.clientX - drag.x;
    drag.dy = event.clientY - drag.y;
    layer.style.transform = `translate(${drag.dx}px, ${drag.dy}px)`;
  });
  viewport.addEventListener('pointerup', event => {
    if (drag?.id !== event.pointerId) return;
    const { dx, dy } = drag;
    drag = undefined;
    layer.style.transform = '';
    if (Math.hypot(dx, dy) > 5) { pan(dx, dy); return; }
    if (!pick) return;
    const rect = viewport.getBoundingClientRect();
    const at = project(center, zoom);
    pending = unproject(at.x + event.clientX - rect.left - width / 2, at.y + event.clientY - rect.top - height / 2, zoom);
    pick(pending);
    draw();
  });
  viewport.addEventListener('pointercancel', () => { drag = undefined; layer.style.transform = ''; });
  viewport.addEventListener('wheel', event => {
    if (!event.ctrlKey && !event.metaKey) return;
    event.preventDefault();
    if (performance.now() - zoomEvents < 75) return;
    zoomEvents = performance.now();
    const rect = viewport.getBoundingClientRect();
    scale(Math.sign(-event.deltaY), event.clientX - rect.left, event.clientY - rect.top);
  }, { passive: false });
  viewport.addEventListener('keydown', event => {
    if (event.target !== viewport) return;
    const controls = { '+': () => scale(1), '-': () => scale(-1), ArrowLeft: () => pan(65, 0),
      ArrowRight: () => pan(-65, 0), ArrowUp: () => pan(0, 65), ArrowDown: () => pan(0, -65), Home: fit };
    if (controls[event.key]) { event.preventDefault(); controls[event.key](); }
  });
  const observer = new ResizeObserver(() => {
    ({ width, height } = viewport.getBoundingClientRect());
    if (!width || !height) return;
    if (!anchored) { anchored = true; fit(); } else draw();
  });
  observer.observe(viewport);
  return {
    destroy: () => observer.disconnect(),
    setPoint(point) {
      pending = point;
      if (point) { center = point; zoom = 15; }
      draw();
    },
    focus(point, level = 15) { anchored = true; center = point; zoom = level; draw(); },
  };
}

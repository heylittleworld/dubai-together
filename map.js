const tileSize = 256;
const limit = 85.051128;
const dubai = { lat: 25.198, lng: 55.271 };
const maxZoom = 19;
const minZoom = 4;
const clamp = (n, low, high) => Math.min(high, Math.max(low, n));
const radians = Math.PI / 180;
const markerColors = { bookings: '#7850a5', route: '#28775b', wish: '#ac5545', food: '#b97324', selected: '#163e33', expenses:'#ac527e', transfers:'#9a7633' };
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

export function mountMap(root, { markers = [], selection, view, pick, onMarker, onView, onPoint } = {}) {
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
  let zoom = view?.zoom || 12;
  let center = view?.center || selection || dubai;
  let gesture;
  let frame=0;
  let destroyed=false;
  let anchored = Boolean(view);
  let zoomEvents = 0;
  const visible = new Map();
  const previous = new Map();
  const pointers = new Map();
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
    const candidates=viewMarkers();
    let displayed=candidates;
    if(!pick&&zoom<16){
      const groups=[];
      for(const m of candidates){const pt=project(m.point,zoom);const group=groups.find(g=>Math.hypot(g.x-pt.x,g.y-pt.y)<42);if(group)group.items.push(m);else groups.push({x:pt.x,y:pt.y,items:[m]});}
      displayed=groups.map(g=>g.items.length===1?g.items[0]:{key:'cluster:'+g.items.map(m=>m.key).sort().join('|'),type:'selected',cluster:g.items.length,title:g.items.length+' мест — приблизить',point:unproject(g.items.reduce((a,m)=>a+project(m.point,zoom).x,0)/g.items.length,g.items.reduce((a,m)=>a+project(m.point,zoom).y,0)/g.items.length,zoom)});
    }
    for (const marker of displayed) {
      const point = project(marker.point, zoom);
      const world = tileSize * n;
      const x = width / 2 + ((point.x - centerAt.x + world * 1.5) % world - world / 2);
      const y = point.y - top;
      if (x < -25 || y < -25 || x > width + 25 || y > height + 25) continue;
      currentPins.add(marker.key);
      let button = previous.get(marker.key);
      if (!button) {
        button = element('button', 'map-pin');
        button.type = 'button';
        button.setAttribute('aria-label', marker.title);
        button.title = marker.title;
        const paths={bookings:'M3 19V5m18 14v-7H3m0 4h18M10 8h7a4 4 0 0 1 4 4M6 9h1',route:'M7 3v4m10-4v4M3 10h18M5 5h14v16H5z',wish:'M20 5c-3-3-7-1-8 2-1-3-5-5-8-2-5 5 2 11 8 15 6-4 13-10 8-15z',food:'M4 3v6a3 3 0 0 0 6 0V3M7 3v18m13 0V3c-3 1-5 4-5 9h5',expenses:'M3 6h18v13H3zm0 2h17m0 4h-5v4h5',transfers:'M3 8h17m-4-4 4 4-4 4m5 4H4m4-4-4 4 4 4',selected:'M5 12l4 4 10-10'};
        button.innerHTML=`<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[marker.type]||paths.wish}"/></svg>`;
        button.style.setProperty('--pin', markerColors[marker.type]);
        if(marker.cluster){button.classList.add('map-cluster');button.textContent=String(marker.cluster);button.addEventListener('click',()=>{center=marker.point;zoom=Math.min(maxZoom,zoom+2);draw();});}
        else if (marker.key === 'selected') button.disabled = true;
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

  function pointerPoint(event) {
    const rect = viewport.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  }
  function midpoint() {
    const [a, b] = pointers.values();
    return b ? { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, span: Math.max(12, Math.hypot(a.x - b.x, a.y - b.y)) }
      : { ...a, span: 0 };
  }
  function beginGesture(canPick) {
    const start = midpoint();
    gesture = { start, current: start, center: project(center, zoom), zoom, factor: 1, canPick, started:performance.now() };
    viewport.classList.add('map-moving');
    layer.style.transformOrigin = `${start.x}px ${start.y}px`;
  }
  function updateGesture() {
    const now = midpoint();
    const { start } = gesture;
    gesture.current = now;
    gesture.factor = start.span && now.span ? clamp(now.span / start.span, 2 ** (minZoom - zoom), 2 ** (maxZoom - zoom)) : 1;
    const dx = now.x - start.x;
    const dy = now.y - start.y;
    if (Math.hypot(dx, dy) > 6 || start.span) gesture.canPick = false;
    if (!gesture.canPick && !frame) frame=requestAnimationFrame(()=>{frame=0;if(!gesture||destroyed)return;const {start,current,factor}=gesture;layer.style.transform=`translate3d(${current.x-start.x}px, ${current.y-start.y}px, 0) scale(${factor})`;});
  }
  function finishGesture(allowPick) {
    const { start, current, factor, center: saved, zoom: from, canPick, started } = gesture;
    gesture = undefined;
    if(frame){cancelAnimationFrame(frame);frame=0;}
    viewport.classList.remove('map-moving');
    layer.style.transform = '';
    if (!canPick) {
      zoom = clamp(from + Math.round(Math.log2(factor)), minZoom, maxZoom);
      const step = 2 ** (zoom - from);
      center = unproject((saved.x + start.x - width / 2) * step - current.x + width / 2,
        (saved.y + start.y - height / 2) * step - current.y + height / 2, zoom);
    } else if (allowPick && (pick||onPoint&&performance.now()-started>550)) {
      const point=unproject(saved.x + current.x - width / 2, saved.y + current.y - height / 2, zoom);
      if(pick){pending=point;pick(pending);}else onPoint(point);
    }
    draw();
  }
  viewport.addEventListener('pointerdown', event => {
    if (event.button !== 0 || pointers.size >= 2 || event.target.closest('button')) return;
    if (gesture) finishGesture(false);
    pointers.set(event.pointerId, pointerPoint(event));
    viewport.setPointerCapture(event.pointerId);
    beginGesture(pointers.size === 1);
  });
  viewport.addEventListener('pointermove', event => {
    if (!pointers.has(event.pointerId)) return;
    pointers.set(event.pointerId, pointerPoint(event));
    updateGesture();
  });
  function release(event, allowPick) {
    if (!pointers.has(event.pointerId)) return;
    if (allowPick) {
      pointers.set(event.pointerId, pointerPoint(event));
      updateGesture();
    }
    finishGesture(allowPick);
    pointers.delete(event.pointerId);
    if (pointers.size) beginGesture(false);
  }
  viewport.addEventListener('pointerup', event => release(event, true));
  viewport.addEventListener('pointercancel', event => release(event, false));
  viewport.addEventListener('lostpointercapture', event => release(event, false));
  viewport.addEventListener('contextmenu', event=>{if(onPoint&&!event.target.closest('button'))event.preventDefault();});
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
    destroy: () => {destroyed=true;observer.disconnect();if(frame)cancelAnimationFrame(frame);},
    setPoint(point) {
      pending = point;
      if (point) { center = point; zoom = 15; }
      draw();
    },
    focus(point, level = 15) { anchored = true; center = point; zoom = level; draw(); },
  };
}

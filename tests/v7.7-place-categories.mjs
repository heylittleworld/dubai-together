
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { initialTrip, placeCategories, validTrip } from '../public/model.mjs';
import { markerData } from '../public/map.mjs';
import { searchPlaces } from '../smart-search.mjs';

const trip = structuredClone(initialTrip);
const legacy = { id: randomUUID(), title: 'Saved place', date: '', note: '', files: [], address: '',
  link: '', price: null, reviews: [null, null], location: { lat: 25.2, lng: 55.3 } };
trip.wish.push(legacy);
assert(validTrip(trip));
assert.equal(placeCategories.length, 15);
assert.equal(new Set(placeCategories).size, 15);
for (const category of placeCategories) {
  legacy.category = category;
  assert(validTrip(trip), category);
}
legacy.category = 'toString';
assert(!validTrip(trip));
delete legacy.category;

const marker = { key: legacy.id, type: 'wish', title: legacy.title, point: legacy.location };
assert.notDeepEqual(markerData([{ ...marker, category: 'favorite' }]), markerData([{ ...marker, category: 'cafe' }]));

const source = readFileSync(new URL('../public/app.mjs', import.meta.url), 'utf8');
const merge = source.slice(source.indexOf('function mergeTrips('), source.indexOf('function mergeTrips(') + source.slice(source.indexOf('function mergeTrips(')).indexOf('\n}\n') + 2);
const mergeTrips = new Function('equal', 'validTrip', 'collections', merge + ';return mergeTrips')(
  (a, b) => JSON.stringify(a) === JSON.stringify(b), validTrip, ['wish', 'route', 'expenses', 'bookings', 'transfers']);
const offline = structuredClone(trip), remote = structuredClone(trip);
offline.wish[0].category = 'cafe';
remote.wish[0].reviews[1] = { verdict: 'Стоит того', rating: 5, comment: '' };
const merged = mergeTrips(trip, offline, remote);
assert.deepEqual(merged.conflicts, []);
assert.equal(merged.trip.wish[0].category, 'cafe');
assert.equal(merged.trip.wish[0].reviews[1].rating, 5);

const owner = 'a'.repeat(43), guest = 'b'.repeat(43);
const hash = value => createHash('sha256').update(value).digest('hex');
let state = { version: 1, payload: { trip, rev: 0, accounts: [{}, {}], invitation: null,
  sessions: [owner, guest].map((token, slot) => ({ hash: hash(token), slot, expires: Date.now() + 60000 })) } };
const fixtures = [
  { category: 'catering.restaurant.italian' },
  { category: 'tourism.sights', datasource: { raw: { tourism: 'viewpoint' } } },
  { categories: ['accommodation', 'accommodation.hotel'] },
  { datasource: { raw: { amenity: 'cafe' } } },
  { category: 'commercial.shopping_mall' },
  { result_type: 'city' },
];
const stubFetch = async (input, request) => {
  const url = new URL(input);
  if (url.hostname === 'api.geoapify.com') {
    return Response.json({ features: fixtures.map((fixture, index) => ({ properties: {
      ...fixture, name: 'Result ' + index, formatted: 'Dubai', lat: 25, lon: 55,
    } })) });
  }
  assert.equal(url.hostname, 'supabase.invalid');
  if (url.pathname.endsWith('/rpc/dubai_together_shared')) {
    const { p_operation, p_args } = JSON.parse(request.body);
    if (p_operation === 'state_read') return Response.json(state);
    if (p_operation === 'state_write') {
      assert.equal(p_args.version, state.version);
      state = { version: p_args.version + 1, payload: p_args.payload };
      return Response.json(true);
    }
    if (p_operation === 'limit_take') return Response.json(true);
  }
  // Also exercise default deployment mode if no shared adapter is in this checkout.
  if (url.pathname.endsWith('/dubai_together_state')) {
    if (request.method === 'PATCH') {
      state = JSON.parse(request.body);
      return Response.json([{ version: state.version }]);
    }
    return Response.json([state]);
  }
  if (url.pathname.endsWith('/rpc/dubai_together_take_limit')) return Response.json(true);
  throw Error('Unexpected mocked endpoint: ' + url.pathname);
};

Object.assign(process.env, {
  GEOAPIFY_API_KEY: 'test-key', DUBAI_APP_ORIGIN: 'https://app.invalid',
  DUBAI_DB_MODE: 'shared', SUPABASE_URL: 'https://supabase.invalid', SUPABASE_SECRET_KEY: 'test-key',
  SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test', DUBAI_DATABASE_KEY: 'c'.repeat(43),
});
const realFetch = globalThis.fetch;
globalThis.fetch = stubFetch;
try {
  const expected = ['restaurant', 'viewpoint', 'hotel', 'cafe', 'shopping', undefined];
  assert.deepEqual((await searchPlaces('Dubai', 'geoapify')).results.map(place => place.category), expected);
  const { handle } = await import('../yandex-function/handler.mjs');
  const request = async (route, method, session, body) => {
    const response = await handle({ httpMethod: method, queryStringParameters: { route }, headers: {
      origin: 'https://app.invalid', 'x-dubai-session': session, 'x-dubai-request': '1',
      'content-type': 'application/json',
    }, body: JSON.stringify(body) });
    return { status: response.statusCode, data: JSON.parse(response.body) };
  };
  const lookup = await request('places', 'POST', owner, { query: 'Dubai', provider: 'geoapify' });
  assert.equal(lookup.status, 200);
  assert.deepEqual(lookup.data.results.map(place => place.category), expected);
  assert.equal((await request('trip', 'PUT', owner, { trip: offline, rev: 0 })).status, 200);
  const received = await request('trip', 'GET', guest);
  assert.equal(received.data.trip.wish[0].category, 'cafe');
  received.data.trip.wish[0].category = 'hotel';
  assert.equal((await request('trip', 'PUT', guest, { trip: received.data.trip, rev: received.data.rev })).status, 200);
  assert.equal((await request('trip', 'GET', owner)).data.trip.wish[0].category, 'hotel');
} finally {
  globalThis.fetch = realFetch;
}
console.log('PASS v7.7 place categories, legacy records, marker invalidation, offline merge, Geoapify metadata and round-trip for two cloud sessions (mocked transport).');


import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const root = new URL('../', import.meta.url);
const sw = readFileSync(new URL('sw.js', root), 'utf8');
const shell = [...sw.matchAll(/'\.\/([^']*)',?\n/g)].map((m) => m[1]);
const CACHE = sw.match(/^const CACHE = '([^']+)';$/m)[1];

/** Runs sw.js against stand-ins. `names` are the caches already on the origin. */
function startWorker(names = []) {
  const handlers = {};
  const seen = { added: [], asked: [], names: new Set(names) };
  const cache = { addAll: async (requests) => { seen.added = requests; }, put: () => {} };
  runInNewContext(sw, {
    self: {
      addEventListener: (type, fn) => { handlers[type] = fn; },
      skipWaiting: () => {},
      clients: { claim: () => {} },
      location: { origin: 'https://x.test' }
    },
    caches: {
      open: async () => cache,
      match: async () => undefined,
      keys: async () => [...seen.names],
      delete: async (name) => seen.names.delete(name)
    },
    URL,
    fetch: async (_req, init) => { seen.asked.push(init?.cache); return { ok: false }; },
    Request: class { constructor(url, init) { this.url = url; this.cache = init?.cache; } }
  });
  const run = async (type, event = {}) => {
    let done;
    handlers[type]({ ...event, waitUntil: (p) => { done = p; }, respondWith: (p) => { done = p; } });
    await done;
  };
  return { seen, run };
}

test('every precached path exists', () => {
  assert.ok(shell.includes('index.html'));
  for (const p of shell.filter(Boolean)) {
    assert.doesNotThrow(() => readFileSync(new URL(p, root)), `sw.js precaches missing ${p}`);
  }
});

test('what the service worker stores is never an unchecked copy of the browser cache', async () => {
  const { seen, run } = startWorker();
  await run('install');
  assert.equal(seen.added.length, shell.length);
  for (const r of seen.added) assert.equal(r.cache, 'reload', `${r.url ?? r} may come from the browser cache`);

  await run('fetch', { request: { method: 'GET', url: 'https://x.test/?x=1' } });
  assert.deepEqual(seen.asked, ['no-cache'], 'a page outside SHELL is stored without asking the server');
});

/** Caches of the other games on the same origin, one of them named like this one. */
const OTHERS = ['flash-v8', 'racc-v5', 'physique-flash-v3', 'deonto-flash-2026.09.07.3', 'my-english-flash-v1'];

test('a new build deletes the old caches of this game and no other', async () => {
  assert.match(CACHE, /^english-flash-/, 'the old caches are found by this prefix');
  const { seen, run } = startWorker([...OTHERS, 'english-flash-v1', 'english-flash-v3', 'english-flash-2026.12.25.1', CACHE]);
  await run('activate');
  assert.deepEqual([...seen.names], [...OTHERS, CACHE]);
});

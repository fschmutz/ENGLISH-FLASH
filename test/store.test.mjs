import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { createStore, recordKey, KEYS } from '../js/store.js';
import { LINES } from '../js/lines.js';
import { STAGES, STAGE_MODES } from '../js/levels.js';
import { isUnlocked } from '../js/progress.js';
import { fakeStorage } from './fake-page.mjs';

const NAME = 'Zed';
const OLD_PLAYER = 'english-flash-player';
const root = new URL('../', import.meta.url);
const read = (f) => readFileSync(new URL(f, root), 'utf8');
const dump = (storage) => JSON.stringify([...storage.data]);

test('the game keeps three things on the device: records, success rates, the parent switch', () => {
  const s = fakeStorage();
  const store = createStore(() => s);
  store.sync({ records: { 'routine:moyen': 420, 'L2:tenses:expert': 90, 'mix:facile': 0 }, levels: { 1: 92, 2: 40 } });
  store.saveFree(true);
  assert.deepEqual(Object.fromEntries(s.data), {
    'english-flash-records': '{"routine:moyen":420,"L2:tenses:expert":90}',
    'english-flash-levels': '{"1":92,"2":40}',
    'english-flash-free': '1'
  });
  assert.deepEqual(store.sync(), { records: { 'routine:moyen': 420, 'L2:tenses:expert': 90 }, levels: { 1: 92, 2: 40 } });
  assert.equal(store.isFree(), true);
  store.saveFree(false);
  assert.equal(store.isFree(), false);
});

test('no writer lets a name through, whatever it is given', () => {
  const given = [
    NAME, { name: NAME }, [NAME], { [NAME]: 5 }, { [NAME]: { [NAME]: 5 } },
    { [NAME]: { 'routine:moyen': 1, 1: 90 } }, { 'routine:moyen': NAME, 1: NAME, 'mix:facile': 5, 2: 5 }
  ];
  const s = fakeStorage();
  const store = createStore(() => s);
  assert.deepEqual(Object.keys(store).sort(), ['isFree', 'saveFree', 'sync'], 'a new writer needs a line below');
  for (const v of given) {
    store.saveFree(v);
    store.sync({ records: v, levels: v });
  }
  assert.ok(s.written.some(([k]) => k === KEYS.records) && s.written.some(([k]) => k === KEYS.levels));
  for (const [k, v] of s.written) assert.ok(!`${k}${v}`.includes(NAME), `${k} was given a name: ${v}`);
});

test('what an earlier version stored loses its names and keeps the best of each table', () => {
  const s = fakeStorage({
    'english-flash-player': JSON.stringify({ name: NAME }),
    'english-flash-records': JSON.stringify({
      [NAME]: { 'routine:moyen': 900, 'L2:tenses:moyen': 0, 'mix:expert': 70 },
      Zoe: { 'routine:moyen': 300, 'L2:tenses:moyen': 55 },
      1: { 'free:facile': 12 }
    }),
    'english-flash-levels': JSON.stringify({ [NAME]: { 1: 86, 2: 30 }, Zoe: { 1: 40, 2: 85 }, 1: { 3: 20 } }),
    'english-flash-free': '1'
  });
  const records = { 'routine:moyen': 900, 'mix:expert': 70, 'L2:tenses:moyen': 55, 'free:facile': 12 };
  const levels = { 1: 86, 2: 85, 3: 20 };
  assert.deepEqual(createStore(() => s).sync(), { records, levels });
  assert.equal(createStore(() => s).isFree(), true);
  for (const n of [1, 2, 3]) assert.ok(isUnlocked(levels, n), `level ${n} was open and is closed now`);
  assert.ok(!isUnlocked(levels, 4));

  assert.ok(!s.data.has(OLD_PLAYER), 'the player entry is still there');
  assert.doesNotMatch(dump(s), /Zed|Zoe/);
  assert.deepEqual(JSON.parse(s.data.get(KEYS.records)), records);
  assert.deepEqual(JSON.parse(s.data.get(KEYS.levels)), levels);
  const writes = s.written.length;
  assert.deepEqual(createStore(() => s).sync(), { records, levels });
  assert.equal(s.written.length, writes, 'a second visit writes nothing');
});

test('an entry that cannot be read is cleaned too', () => {
  for (const bad of [`{"${NAME}":`, `"${NAME}"`, `["${NAME}"]`, 'null', '7', `{"${NAME}":null}`, `{"${NAME}":9}`, '{"1":900,"2":-4}']) {
    const s = fakeStorage({ [OLD_PLAYER]: bad, [KEYS.records]: bad, [KEYS.levels]: bad });
    assert.deepEqual(createStore(() => s).sync(), { records: {}, levels: {} }, bad);
    assert.ok(!dump(s).includes(NAME), dump(s));
  }
});

test('no tab loses a better result, and what a later build adds is left alone', () => {
  const s = fakeStorage({
    [KEYS.records]: '{"L7:false-friends2:tresDur":80,"routine:moyen":500}', [KEYS.levels]: '{"1":90,"7":88}'
  });
  const store = createStore(() => s);
  assert.deepEqual(store.sync({ records: { 'routine:moyen': 1, 'poss:facile': 7 }, levels: { 1: 5, 2: 60 } }), {
    records: { 'L7:false-friends2:tresDur': 80, 'routine:moyen': 500, 'poss:facile': 7 }, levels: { 1: 90, 2: 60, 7: 88 }
  });
});

test('tabs that watch each other settle, whatever order their scores came in', () => {
  const data = new Map();
  const events = [];
  const open = () => {
    const tab = { best: {} };
    tab.store = createStore(() => ({
      getItem: (k) => data.get(k) ?? null,
      removeItem: (k) => { if (data.delete(k)) events.push(tab); },
      setItem: (k, v) => { if (data.get(k) !== v) { data.set(k, v); events.push(tab); } }
    }));
    return tab;
  };
  const tabs = [open(), open(), open()];
  const scores = [{ 'time:moyen': 9, 'routine:moyen': 50 }, { 'routine:moyen': 70, 'mix:facile': 3 }, { 'mix:facile': 8, 'time:moyen': 2 }];
  tabs.forEach((tab, i) => { tab.best = tab.store.sync({ records: scores[i], levels: { [i + 1]: 50 } }); });
  let handled = 0;
  while (events.length) {
    assert.ok(++handled < 50, 'the tabs keep answering each other');
    const writer = events.shift();
    for (const tab of tabs) if (tab !== writer) tab.best = tab.store.sync(tab.best);
  }
  for (const tab of tabs) {
    assert.deepEqual(tab.best, { records: { 'time:moyen': 9, 'routine:moyen': 70, 'mix:facile': 8 }, levels: { 1: 50, 2: 50, 3: 50 } });
  }
});

test('every level, drill and difficulty of the page can be saved', () => {
  const diffs = [...read('index.html').matchAll(/data-diff="([^"]+)"/g)].map((m) => m[1]);
  assert.equal(diffs.length, 3);
  const records = {};
  for (const { n } of STAGES) {
    for (const m of STAGE_MODES[n]) for (const d of diffs) records[recordKey(n, m.key, d)] = Object.keys(records).length + 1;
  }
  assert.equal(recordKey(1, 'routine', 'moyen'), 'routine:moyen');
  assert.equal(recordKey(2, 'spell', 'facile'), 'L2:spell:facile');
  assert.equal(Object.keys(records).length, Object.values(STAGE_MODES).flat().length * diffs.length);
  const levels = Object.fromEntries(STAGES.map(({ n }) => [n, 100]));
  const s = fakeStorage();
  createStore(() => s).sync({ records, levels });
  assert.deepEqual(createStore(() => s).sync(), { records, levels });
});

test('a first visit writes nothing, and blocked storage does not stop the game', () => {
  const s = fakeStorage();
  assert.deepEqual(createStore(() => s).sync(), { records: {}, levels: {} });
  assert.deepEqual(s.written, []);

  const blocked = createStore(() => { throw new Error('SecurityError'); });
  blocked.saveFree(true);
  assert.equal(blocked.isFree(), false);
  const mine = { records: { 'routine:moyen': 1 }, levels: { 1: 90 } };
  assert.deepEqual(blocked.sync(mine), mine, 'the round just played must still count in the tab');
});

test('js/store.js is the only file that touches storage on the device', () => {
  const files = ['index.html', '404.html', 'sw.js',
    ...readdirSync(new URL('js/', root)).filter((f) => f !== 'store.js').map((f) => 'js/' + f)];
  const STORAGE = /\b(?:localStorage|sessionStorage|indexedDB|cookieStore)\b|\bdocument\s*\.\s*cookie\b/;
  assert.match(read('js/store.js'), STORAGE);
  for (const f of files) assert.doesNotMatch(read(f), STORAGE, f);
});

test('every line that can carry the name reads well without one', () => {
  assert.deepEqual(Object.fromEntries(Object.entries(LINES).map(([k, line]) => [k, line('')])), {
    tagline: 'Le chrono tourne. À toi de jouer !',
    fast: 'Rapide et juste. Rien à dire.',
    accurate: 'Presque tout juste. Maintenant, plus vite.',
    slow: 'On relit la leçon du cahier, puis on relance une manche.'
  });
  for (const [key, line] of Object.entries(LINES)) {
    assert.ok(line(NAME).includes(`, ${NAME}`), `${key} ignores the typed name`);
    assert.equal(line(NAME).replace(`, ${NAME}`, ''), line(''), key);
  }
});

test('the name field starts empty', () => {
  const html = read('index.html');
  const field = html.match(/<input[^>]*id="pname"[^>]*>/)[0];
  assert.doesNotMatch(field, /\bvalue=/);
  assert.match(field, /\bautocomplete="off"/, 'the browser may remember the name');
  assert.match(field, /\bplaceholder="Ton prénom"/);
  assert.ok(html.includes(`<p id="tagline">${LINES.tagline('')}</p>`), 'the static welcome line differs from the one of the game');
});

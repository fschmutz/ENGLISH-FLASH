import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeStorage, openGame } from './fake-page.mjs';

const NAME = 'Zed';
const tick = () => new Promise((done) => setImmediate(done));
const stored = (s, what) => JSON.parse(s.data.get('english-flash-' + what) ?? 'null');
const openLevels = ($) => $('stages').children.filter((b) => !b.className.includes('locked')).length;

/** The same questions and the same order of answers on every run. */
function seeded(t) {
  let a = 7;
  t.mock.method(Math, 'random', () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let x = Math.imul(a ^ (a >>> 15), 1 | a);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  });
}

/** Plays `n` questions without the pauses between them: the answer known for a question, else the first one. */
function playRound($, n, { button = 'start', known = {} } = {}) {
  const wait = globalThis.setTimeout;
  globalThis.setTimeout = (fn) => { fn(); };
  try {
    $(button).click();
    for (let i = 0; i < n; i++) {
      const options = $('choices').children;
      $('choices').click(options.find((b) => b.textContent === known[$('qtext').textContent]) ?? options[0]);
    }
    $('quit').click();
  } finally { globalThis.setTimeout = wait; }
}

test('the game opens with no name and cleans what an earlier version stored', async () => {
  const s = fakeStorage({
    'english-flash-player': JSON.stringify({ name: NAME }),
    'english-flash-records': JSON.stringify({ [NAME]: { 'routine:moyen': 70 }, Zoe: { 'routine:moyen': 90 } }),
    'english-flash-levels': JSON.stringify({ [NAME]: { 1: 86 }, Zoe: { 2: 85 } })
  });
  const { $ } = await openGame(s);
  assert.equal($('pname').value, '', 'a script fills the field');
  assert.equal(openLevels($), 3);
  assert.deepEqual(Object.fromEntries(s.data), {
    'english-flash-records': '{"routine:moyen":90}', 'english-flash-levels': '{"1":86,"2":85}'
  });
});

test('a typed name is shown on the page and goes nowhere else', async (t) => {
  seeded(t);
  for (const [typed, shown] of [['', ''], ['  zed ', ', Zed']]) {
    const s = fakeStorage();
    const { $, page, document } = await openGame(s);
    $('pname').value = typed;
    $('toSetup').click();
    assert.equal($('tagline').textContent, `Le chrono tourne. À toi de jouer${shown} !`);
    playRound($, 12);
    assert.equal($('praise').textContent.split('.')[0], `On relit la leçon du cahier${shown}, puis on relance une manche`);
    assert.ok(s.written.length > 0, 'nothing was written: the check below would be empty');
    assert.doesNotMatch(JSON.stringify([s.written, page, document.title]), /zed/i);
  }
});

test('a round saves its score and its success rate, and the next visit finds them', async (t) => {
  seeded(t);
  const s = fakeStorage();
  const { $ } = await openGame(s);
  playRound($, 12);
  const score = $('finalScore').textContent;
  const pct = parseInt($('sAcc').textContent, 10);
  assert.ok(score > 0 && pct > 0, `score ${score}, ${pct} %`);
  assert.deepEqual([stored(s, 'records'), stored(s, 'levels')], [{ 'routine:moyen': score }, { 1: pct }]);
  assert.match($('praise').textContent, /^On relit la leçon du cahier, puis/, 'a name nobody typed');

  const next = await openGame(s);
  assert.match(next.$('stages').children[0].children[1].textContent, new RegExp(`record ${pct} %$`));
});

test('replaying the mistakes gives points, but no record and no level', async (t) => {
  seeded(t);
  const s = fakeStorage();
  const { $, otherTabWrote } = await openGame(s);
  playRound($, 16);
  const before = Object.fromEntries(s.data);
  const [score, pct] = [$('finalScore').textContent, parseInt($('sAcc').textContent, 10)];
  const known = Object.fromEntries($('recapList').children.map((li) => {
    const [question, answer] = li.children[0].children;
    return [question.textContent.replace(/ → $/, ''), answer.textContent];
  }));
  const misses = parseInt($('retry').textContent.match(/\d+/)[0], 10);
  assert.ok(misses >= 10, `${misses} mistakes: too few for a success rate to count`);
  playRound($, misses, { button: 'retry', known });
  assert.ok($('finalScore').textContent > score && parseInt($('sAcc').textContent, 10) > pct, 'the replay must beat the round');
  otherTabWrote(); // this tab now writes the best it knows
  assert.deepEqual(Object.fromEntries(s.data), before);
});

test('what a tab on an earlier version writes is cleaned at once, and its result counts', async () => {
  const s = fakeStorage({ 'english-flash-records': '{"routine:moyen":500}', 'english-flash-levels': '{"1":90}' });
  const { $, otherTabWrote } = await openGame(s);
  assert.equal(openLevels($), 2);
  s.data.set('english-flash-player', JSON.stringify({ name: NAME }));
  s.data.set('english-flash-records', JSON.stringify({ [NAME]: { 'routine:moyen': 80, 'time:facile': 20 } }));
  s.data.set('english-flash-levels', JSON.stringify({ [NAME]: { 1: 10, 2: 88 } }));
  otherTabWrote();
  assert.deepEqual(Object.fromEntries(s.data), {
    'english-flash-records': '{"routine:moyen":500,"time:facile":20}', 'english-flash-levels': '{"1":90,"2":88}'
  });
  assert.equal(openLevels($), 3, 'the level opened in the other tab still shows its lock');
});

test('the parent switch is remembered', async () => {
  const s = fakeStorage();
  const { $ } = await openGame(s);
  assert.equal(openLevels($), 1);
  $('freeToggle').click();
  assert.equal(openLevels($), 5);
  assert.equal(openLevels((await openGame(s)).$), 5);
});

test('both reload buttons load the page again', async () => {
  for (const id of ['reloadBtn', 'reloadLatest']) {
    const { $, page } = await openGame(fakeStorage());
    $(id).click();
    await tick();
    assert.equal(page.reloads, 1, id);
  }
});

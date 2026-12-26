/**
 * Everything the game keeps on the device. No other module touches browser storage.
 * A name is never stored: it lives in the tab, and only scores, success rates and the
 * parent switch are written here (test/store.test.mjs).
 */

export const KEYS = Object.freeze({
  records: 'english-flash-records', // { 'routine:moyen': 420, 'L2:tenses:expert': 90 }
  levels: 'english-flash-levels', // { 1: 92 }, the best success rate per level, in %
  free: 'english-flash-free' // '1' when the parent switch opens every level
});

/** Up to 2026.11.14.3 this entry held the typed name, and nothing else. */
const OLD_PLAYER = 'english-flash-player';

/** Where the best score of a drill is kept. Level 1 came first and has no prefix. */
export const recordKey = (stage, mode, diff) => (stage === 1 ? '' : `L${stage}:`) + mode + ':' + diff;

/* The shape of a key, not a list of drills: a tab on this build must leave alone what a
   later build adds. */
const RECORD = { shape: /^(L\d+:)?[\w-]+:[\w-]+$/, max: Infinity };
const LEVEL = { shape: /^\d+$/, max: 100 };

/**
 * The best value per key over `tables`. Up to 2026.11.14.3 a stored table held one table
 * per typed name: those are read too, so the best values stay and the names go.
 */
function best({ shape, max }, ...tables) {
  const out = {};
  for (const table of tables.flatMap((t) => [t, ...Object.values(t ?? {})])) {
    for (const [key, value] of Object.entries(table ?? {})) {
      const valid = shape.test(key) && Number.isFinite(value) && value <= max;
      if (valid && value > (out[key] ?? 0)) out[key] = value;
    }
  }
  return out;
}

/** `getStorage` is called on each access: reading `localStorage` itself can throw. */
export function createStore(getStorage = () => localStorage) {
  const read = (key) => {
    try { return getStorage().getItem(key); } catch { return null; }
  };
  const write = (key, value) => {
    try { getStorage().setItem(key, value); } catch { /* quota, or storage blocked */ }
  };
  const parse = (text) => {
    try { return JSON.parse(text); } catch { return null; }
  };

  /** The best of what is stored and `mine`, written back only when that changes the entry:
   *  tabs that watch each other would otherwise answer each other forever. */
  const merge = (key, kind, mine) => {
    const stored = read(key);
    const merged = best(kind, parse(stored), mine);
    const text = JSON.stringify(merged);
    if (text !== (stored ?? '{}')) write(key, text);
    return merged;
  };

  return {
    /** Called at start, after a round and when another tab writes. An entry left by an
     *  earlier version, or by a tab still open on one, loses its names here. */
    sync({ records, levels } = {}) {
      try { getStorage().removeItem(OLD_PLAYER); } catch { /* storage blocked */ }
      return { records: merge(KEYS.records, RECORD, records), levels: merge(KEYS.levels, LEVEL, levels) };
    },
    isFree: () => read(KEYS.free) === '1',
    saveFree(free) { write(KEYS.free, free === true ? '1' : '0'); }
  };
}

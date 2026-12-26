/** Just enough of a browser page to run the real js/app.js under node --test. */

/** A Storage stand-in that also remembers every value ever written. */
export function fakeStorage(seed = {}) {
  const data = new Map(Object.entries(seed));
  const written = [];
  return {
    data,
    written,
    getItem: (k) => (data.has(k) ? data.get(k) : null),
    setItem: (k, v) => { written.push([k, String(v)]); data.set(k, String(v)); },
    removeItem: (k) => { data.delete(k); }
  };
}

function fakeElement() {
  const handlers = {};
  const classes = new Set();
  const el = {
    children: [], dataset: {}, style: { setProperty() {} }, value: '', textContent: '', className: '',
    classList: {
      add: (...c) => c.forEach((x) => classes.add(x)),
      remove: (...c) => c.forEach((x) => classes.delete(x)),
      toggle: (c, on) => (on ? classes.add(c) : classes.delete(c)),
      contains: (c) => classes.has(c)
    },
    addEventListener: (type, fn) => { (handlers[type] ??= []).push(fn); },
    setAttribute() {},
    append: (...c) => { el.children.push(...c); },
    appendChild: (c) => { el.children.push(c); },
    replaceChildren: (...c) => { el.children = c; },
    querySelector: () => fakeElement(),
    getContext: () => new Proxy({}, { get: () => () => {} }),
    closest: () => el,
    click: (target = el) => (handlers.click ?? []).forEach((fn) => fn.call(el, { target }))
  };
  return el;
}

let opened = 0;

/** Opens the game on `storage`. Each call runs js/app.js again, as a new tab would. */
export async function openGame(storage) {
  const els = new Map();
  const listeners = {};
  const page = { href: 'https://x.test/ENGLISH-FLASH/', reloads: 0, reload() { page.reloads++; } };
  const $ = (id) => { if (!els.has(id)) els.set(id, fakeElement()); return els.get(id); };
  const document = {
    title: 'English Flash', getElementById: $, createElement: fakeElement,
    createTextNode: (textContent) => ({ textContent }), addEventListener() {}
  };
  const globals = {
    document, localStorage: storage, location: page, navigator: {},
    window: { addEventListener: (type, fn) => { (listeners[type] ??= []).push(fn); }, matchMedia: () => ({ matches: true }) },
    requestAnimationFrame: () => 0, cancelAnimationFrame() {}, innerWidth: 400, innerHeight: 800, devicePixelRatio: 1,
    addEventListener() {}, matchMedia: () => ({ matches: true }), fetch: async () => ({ json: async () => ({}) })
  };
  for (const [k, value] of Object.entries(globals)) Object.defineProperty(globalThis, k, { value, configurable: true, writable: true });
  document.getElementById('diffs').children = ['facile', 'moyen', 'expert'].map((diff) => Object.assign(fakeElement(), { dataset: { diff } }));
  await import(`../js/app.js?tab=${++opened}`);
  return { $, page, document, otherTabWrote: () => listeners.storage.forEach((fn) => fn({})) };
}

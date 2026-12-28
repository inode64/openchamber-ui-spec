import assert from 'node:assert/strict';
import { once } from 'node:events';
import { test } from 'node:test';
import { setTimeout as wait } from 'node:timers/promises';
import { JSDOM, VirtualConsole } from 'jsdom';

// These tests run the built panel, so npm test builds it first.

/** @param {string} page @param {string} chat */
const spec = (page, chat) => `{version: 1, page: ${page}, elements: {a: {selector: '#a', chat: [${chat}]}}}`;
const pages = { 'about.yaml': spec('/about', 'One'), 'cart.yaml': spec('/cart', 'Two') };

/**
 * Opens the panel in front of a host that answers from the fields of the returned object.
 * @param {{ files: Record<string, string>, locale?: string, surface?: string, silent?: boolean }} options
 */
async function open({ files, locale = 'en', surface = 'panel', silent = false }) {
  const errors = [];
  const virtualConsole = new VirtualConsole();
  virtualConsole.on('jsdomError', error => errors.push(error));
  // A message event only accepts another window as its source.
  const { window: parent } = new JSDOM();
  const host = { files, listError: null, listDelay: 1, sent: [], pending: 0 };
  const { window } = await JSDOM.fromFile('dist/panel/index.html', {
    runScripts: 'dangerously',
    resources: 'usable',
    virtualConsole,
    beforeParse: page => Object.defineProperty(page, 'parent', { value: parent })
  });
  const post = message => {
    const data = { channel: 'openchamber.sdk', v: 1, ...message };
    window.dispatchEvent(new window.MessageEvent('message', { data, source: parent }));
  };
  const answers = {
    'file-list': () => ({ entries: Object.keys(host.files).map(name => ({ name, kind: 'file' })) }),
    'file-read': ({ path }) => ({ content: host.files[path.replace('ui-spec/', '')] })
  };
  const tokens = new Proxy({}, { get: () => '' });
  const ready = (language, directory = '/srv/shop') => {
    const theme = { mode: 'light', tokens };
    post({ type: 'ready', payload: { theme, locale: language, directory, surface, settings: {} } });
  };
  parent.postMessage = async ({ type, id, payload }) => {
    if (type === 'hello') return silent || ready(locale);
    // Copy the payload into this realm, where assert can compare it.
    host.sent.push({ type, payload: structuredClone(payload) });
    host.pending++;
    const answer = answers[type]?.(payload);
    await wait(type === 'file-list' ? host.listDelay : 1);
    host.pending--;
    if (type === 'file-list' && host.listError) return post({ type: 'result', id, ok: false, ...host.listError });
    post({ type: 'result', id, ok: true, payload: answer });
  };
  await once(window, 'load');
  const el = id => window.document.getElementById(id);
  const settle = async () => {
    // The panel asks for the files once the list arrives, so one idle moment is not the end.
    for (let calm = 0; calm < 5; calm = host.pending ? 0 : calm + 1) await wait(1);
    assert.deepEqual(errors, []);
  };
  await settle();
  return { host, window, el, ready, settle };
}

test('refreshing keeps the page when reads overlap, fail or find invalid project rules', async () => {
  const { host, window, el, settle } = await open({ files: pages });
  assert.equal(el('page').value, '/about');
  el('page').value = '/cart';
  el('page').dispatchEvent(new window.Event('change'));

  // The first of two reads answers last, with an empty list.
  host.files = {};
  host.listDelay = 30;
  el('refresh').click();
  host.files = pages;
  host.listDelay = 1;
  el('refresh').click();
  await settle();
  assert.equal(el('page').value, '/cart');
  assert.match(el('text').textContent, /"Two"/);

  host.listError = { code: 'HOST_TIMEOUT', error: 'Host did not answer in time.' };
  el('refresh').click();
  await settle();
  assert.equal(el('empty').textContent, 'Host did not answer in time.');
  assert.ok(el('picker').hidden);

  host.listError = null;
  host.files = { ...pages, '@global.yaml': 'broken: [' };
  el('refresh').click();
  await settle();
  // A prompt without the project rules would be incomplete.
  assert.match(el('issues').textContent, /@global\.yaml/);
  assert.ok(el('insert').disabled);

  host.files = pages;
  el('refresh').click();
  await settle();
  assert.equal(el('page').value, '/cart');
  assert.match(el('text').textContent, /"Two"/);
});

test('changing the language translates everything and keeps the selection', async () => {
  const shared = { ...pages, '@global.yaml': spec("'@global'", 'Shared, Other'), 'bad.yaml': 'broken: [' };
  const { window, el, ready, settle } = await open({ files: shared });
  window.document.querySelector('.task input').click();
  const prompt = el('text').textContent;

  ready('es-ES');
  await settle();
  assert.equal(window.document.documentElement.lang, 'es');
  assert.match(el('issues').textContent, /^Revisa los archivos/);
  assert.match(el('page').textContent, /Tareas compartidas/);
  assert.equal(el('summary').textContent, '2 / 3 seleccionadas');
  assert.equal(el('text').textContent, prompt);
});

test('clicks before the first answer from OpenChamber do nothing wrong', async () => {
  const { el, ready, settle } = await open({ files: pages, silent: true });
  for (const id of ['pasted', 'saved', 'refresh']) el(id).click();
  await settle();
  ready('es');
  await settle();
  assert.equal(el('saved').textContent, 'Proyecto');
  assert.equal(el('summary').textContent, '1 / 1 seleccionadas');
});

test('a prompt pasted before the first answer stays until the project changes', async () => {
  const { window, el, ready, settle } = await open({ files: pages, silent: true });
  el('pasted').click();
  el('input').value = 'My note';
  el('input').dispatchEvent(new window.Event('input'));
  ready('en');
  await settle();
  assert.deepEqual([el('input').value, el('paste').hidden, el('insert').disabled], ['My note', false, false]);

  ready('en', '/srv/other');
  await settle();
  assert.deepEqual([el('input').value, el('paste').hidden], ['', true]);
});

test('adding to the draft appends the visible prompt and closes only the dialog', async () => {
  for (const surface of ['dialog', 'panel']) {
    const { host, el, settle } = await open({ files: pages, surface });
    host.sent = [];
    el('insert').click();
    assert.ok(el('insert').disabled);
    await settle();
    const compose = { type: 'compose', payload: { text: el('text').textContent, mode: 'append' } };
    assert.deepEqual(host.sent, surface === 'dialog' ? [compose, { type: 'close', payload: undefined }] : [compose]);
    assert.equal(el('status').textContent, 'Added to draft');
  }
});

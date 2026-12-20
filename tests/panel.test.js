import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { applyHostTheme } from '@openchamber/sdk/ui';
import { labels } from '../src/labels.js';

/** @import { HostThemeTokens } from '@openchamber/sdk' */

// The panel only fails in the browser when these files drift apart, so compare them here.
const html = readFileSync('panel/index.html', 'utf8');
const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map(([, id]) => id);

test('the panel script only looks up elements that index.html defines once', () => {
  assert.deepEqual(ids, [...new Set(ids)]);
  const script = readFileSync('src/panel.js', 'utf8');
  const used = [...script.matchAll(/\bel\('([^']+)'\)/g)].map(([, id]) => id);
  assert.ok(used.length);
  for (const id of used) assert.ok(ids.includes(id), `#${id} is missing from index.html`);
});

test('every translated element has a label', () => {
  const keys = [...html.matchAll(/\sdata-t="([^"]+)"/g)].map(([, key]) => key);
  assert.ok(keys.length);
  for (const key of keys) assert.ok(Object.hasOwn(labels.en, key), `No label for data-t="${key}"`);
});

test('the stylesheet only uses theme variables that OpenChamber sets', () => {
  /** @type {Set<string>} */
  const names = new Set();
  const tokens = /** @type {HostThemeTokens} */ (new Proxy({}, { get: () => '' }));
  applyHostTheme({ mode: 'light', tokens }, { style: { colorScheme: '', setProperty: name => names.add(name) } });
  const css = readFileSync('panel/style.css', 'utf8');
  const used = [...css.matchAll(/var\((--oc-[\w-]+)/g)].map(([, name]) => name);
  assert.ok(used.length);
  for (const name of used) assert.ok(names.has(name), `OpenChamber does not set ${name}`);
});

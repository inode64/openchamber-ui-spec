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

test('index.html shows the English labels until OpenChamber sends the language', () => {
  const texts = [...html.matchAll(/\sdata-t="([^"]+)"[^>]*>([^<]*)/g)];
  assert.ok(texts.length);
  for (const [, key, text] of texts) assert.equal(text.trim(), labels.en[key], `data-t="${key}"`);
  assert.ok(html.includes(` title="${labels.en.refresh}" aria-label="${labels.en.refresh}"`));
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

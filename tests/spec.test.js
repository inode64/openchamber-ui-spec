import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { HostRequestError } from '@openchamber/sdk';
import {
  fileName,
  pageOptions,
  parseSites,
  parseSpec,
  promptFor,
  readProject,
  readSites,
  savedFields
} from '../src/spec.js';

/** @import { HostClient } from '@openchamber/sdk' */

const sample = readFileSync('node_modules/@inode64/ui-spec/examples/pending/checkout.yaml', 'utf8');
const checkout = parseSpec('checkout.yaml', sample);
const [chat, mobile] = checkout.groups[0].tasks;

test('a single selected field retains its rule without the other request', () => {
  assert.equal(checkout.count, 2);
  assert.deepEqual(mobile, { field: 'devices.mobile', before: 'Align right', after: 'Full width' });
  assert.equal(chat.message, 1);
  assert.equal(promptFor([checkout], new Set()), '');
  const prompt = promptFor([checkout], new Set([mobile]));
  assert.match(prompt, /devices.mobile "Align right" → "Full width"/);
  assert.match(prompt, /Mantén siempre dos decimales/);
  assert.doesNotMatch(prompt, /recalcular/);
  assert.doesNotMatch(promptFor([checkout], new Set([chat])), /Full width/);
});

test('match rules by key or selector, with compatible views and distinct scopes', () => {
  const shared = parseSpec(
    '@global.yaml',
    `
version: 1
page: '@global'
breakpoints: {tablet: 540, desktop: 990}
elements:
  amount: {selector: '#different', rules: [By key], chat: [Other task]}
  money: {selector: '#amount', view: '#payment', rules: [By selector]}
  unrelated: {selector: '#other', rules: [Unrelated]}
  shipping: {selector: '#amount', view: '#shipping', rules: [Wrong view]}
`
  );
  const page = parseSpec(
    'checkout.yaml',
    `
version: 1
page: /checkout
elements:
  amount: {selector: '#amount', view: '#payment', chat: [Add tax, Add fees]}
`
  );
  const prompt = promptFor([shared, page], new Set(page.groups[0].tasks));
  assert.match(prompt, /By key/);
  assert.match(prompt, /By selector/);
  assert.match(prompt, /Tablet ≥ 540px · desktop ≥ 990px/);
  assert.doesNotMatch(prompt, /Other task|Unrelated|Wrong view/);
  assert.equal(prompt.match(/^- \[ \]/gm).length, 2);
});

test('plain text, additions and removals retain their types', () => {
  const spec = parseSpec(
    'index.yaml',
    `
version: 1
page: /
elements:
  n:
    selector: '#name'
    chat: [on, 0012, "null"]
    before: {description: Hi, devices: {mobile: null, print: Visible}, breakpoints: null}
    devices: {mobile: Full}
    breakpoints: {tablet: 600, desktop: 1000}
`
  );
  const tasks = spec.groups[0].tasks;
  assert.deepEqual(
    tasks.slice(0, 3).map(t => t.text),
    ['on', '0012', 'null']
  );
  assert.deepEqual(tasks.slice(3), [
    { field: 'description', before: 'Hi', after: null },
    { field: 'devices.mobile', before: null, after: 'Full' },
    { field: 'devices.print', before: 'Visible', after: null },
    { field: 'breakpoints', before: null, after: { tablet: 600, desktop: 1000 } }
  ]);
});

test('only actual tasks can start a checkbox line', () => {
  const spec = parseSpec(
    'index.yaml',
    `version: 1
page: /
elements:
  key:
    selector: '#button'
    chat: ["One\\n- [ ] fake\\N- [ ] fake\\L- [ ] fake\\P- [ ] fake"]
    rules: ["Example\\n- [ ] example"]
`
  );
  // Some readers also break lines at the last three, which JSON leaves alone.
  const lines = promptFor([spec], new Set(spec.groups[0].tasks)).split(/[\n\x85\u2028\u2029]/);
  assert.equal(lines.filter(line => line.startsWith('- [ ]')).length, 1);
});

test('a typed backslash and a line break look different in the prompt', () => {
  const page = parseSpec(
    'index.yaml',
    `
version: 1
page: /
elements:
  a:
    selector: '#a'
    label: 'C:\\new'
    description: "one\\ntwo"
    devices: {mobile: 'a\\b'}
    rules: ['Join with \\n', "Join with\\nand trim"]
    chat: ['Split at \\n']
`
  );
  const prompt = promptFor([page], new Set(page.groups[0].tasks));
  assert.deepEqual(prompt.split('\n').slice(-7), [
    String.raw`- [ ] Chat 1 "Split at \\n"`,
    String.raw`Label: C:\\new`,
    String.raw`Description: one\ntwo`,
    String.raw`mobile: a\\b`,
    'Tablet ≥ 768px · desktop ≥ 1024px',
    String.raw`Rule: Join with \\n`,
    String.raw`Rule: Join with\nand trim`
  ]);
});

test('reject invalid documents, aliases, collisions and inconsistent widths', () => {
  assert.equal(fileName('/order/:id/'), 'order_id.yaml');
  for (const extra of [
    'version: 1',
    'foo: bar',
    'elements: []',
    'elements: {a: {chat: [x]}}',
    'breakpoints: {tablet: 701, desktop: 700}',
    'elements: {x: &x {selector: a}, y: *x}'
  ]) {
    assert.throws(() => parseSpec('index.yaml', `version: 1\npage: /\n${extra}`), extra);
  }
  assert.throws(() => parseSpec('index.yaml', 'version: "1"\npage: /'));
  assert.throws(() => parseSpec('wrong.yaml', sample));
  assert.throws(() => parseSpec('_.yaml', `version: 1\npage: /${'á'.repeat(100)}`));
  // The limit counts bytes: this comment has fewer than a million characters.
  assert.throws(() => parseSpec('index.yaml', `#${'á'.repeat(524288)}`), /1 MiB/);
  assert.throws(() => parseSpec('index.yaml', 'version: 1\npage: /\n~: x'), /text key/);
  assert.throws(() => parseSpec('index.yaml', 'version: 1\npage: !foo /'), /Unresolved tag/);
});

test('an element can have more rules than a call takes arguments', () => {
  const [group] = checkout.groups;
  const rules = Array(200_000).fill('Same');
  const page = { ...checkout, groups: [{ ...group, context: { ...group.context, rules } }] };
  assert.equal(promptFor([page], new Set(group.tasks)).match(/^Rule: Same$/gm).length, rules.length);
});

test('an optional field without a value is absent, a required one is an error', () => {
  const page = parseSpec(
    'index.yaml',
    `
version: 1
page: /
breakpoints:
elements:
  bare: {selector: '#bare', view: , label: ~, description: null, breakpoints: , devices: , rules: , chat: }
  row:
    selector: '#row'
    devices: {mobile: , desktop: Sidebar}
    rules:
    chat: [Show tax]
`
  );
  const [bare, row] = page.groups;
  assert.deepEqual(bare.tasks, []);
  assert.deepEqual(savedFields(bare), { description: null, devices: [], breakpoints: null });
  const heading = '## #row · key row\n- [ ] Chat 1 "Show tax"\n';
  const context = 'desktop: Sidebar\nTablet ≥ 768px · desktop ≥ 1024px';
  assert.ok(promptFor([page], new Set(row.tasks)).endsWith(`\n${heading}${context}`));
  assert.equal(parseSpec('index.yaml', 'version: 1\npage: /\nelements:').count, 0);
  const invalid = {
    '': /a must be object/,
    '{selector: }': /selector must be string/,
    '{selector: a, before: }': /before must be object/,
    '{selector: a, rules: [~]}': /rules\/0 must be string/,
    '{selector: a, foo: }': /additional properties/
  };
  for (const [element, error] of Object.entries(invalid)) {
    assert.throws(() => parseSpec('index.yaml', `version: 1\npage: /\nelements:\n  a: ${element}`), error);
  }
});

test('the schema allows a page without elements', () => {
  const page = parseSpec('index.yaml', 'version: 1\npage: /');
  assert.deepEqual(page.groups, []);
  assert.equal(page.count, 0);
  assert.deepEqual(pageOptions([page]), []);
});

test('saved annotations remain visible without creating draft tasks', () => {
  const page = parseSpec(
    'index.yaml',
    `
version: 1
page: /
elements:
  pay:
    selector: '#pay'
    description: Confirm payment
    devices: {mobile: Full width}
    breakpoints: {tablet: 640, desktop: 1200}
    rules: [Keep two decimals]
`
  );
  const shared = parseSpec('@global.yaml', "version: 1\npage: '@global'\nbreakpoints: {tablet: 600, desktop: 900}");
  assert.deepEqual(pageOptions([shared, page]), [
    { page: '/', pending: 0 },
    { page: '@global', pending: 0 }
  ]);
  assert.deepEqual(savedFields(page.groups[0]), {
    description: 'Confirm payment',
    devices: [['mobile', 'Full width']],
    breakpoints: { tablet: 640, desktop: 1200 }
  });
  assert.equal(promptFor([page, shared], new Set(page.groups[0].tasks)), '');
  assert.deepEqual(pageOptions([page, checkout]), [
    { page: '/checkout', pending: 2 },
    { page: '/', pending: 0 }
  ]);
});

test('shared tasks count in every page and pending values only appear in the comparison', () => {
  const shared = parseSpec(
    '@global.yaml',
    `
version: 1
page: '@global'
elements:
  total:
    selector: '#total'
    description: Updated
    breakpoints: {tablet: 800, desktop: 1200}
    before: {description: Original, breakpoints: null}
`
  );
  assert.deepEqual(pageOptions([shared, checkout]), [
    { page: '/checkout', pending: 4 },
    { page: '@global', pending: 2 }
  ]);
  assert.deepEqual(savedFields(shared.groups[0]), { description: null, devices: [], breakpoints: null });
  assert.deepEqual(savedFields(checkout.groups[0]).devices, []);
});

test('read only the YAML files of the directory and isolate malformed or unreadable pages', async () => {
  const names = ['checkout.yaml', 'bad.yaml', 'large.yaml', 'notes.txt', '../secret.yaml', 'sub/file.yaml'];
  /** @type {string[]} */
  const seen = [];
  /** @type {Pick<HostClient, 'listDir' | 'readFile'>} */
  const host = {
    listDir: async path => {
      assert.equal(path, 'ui-spec');
      return {
        entries: [
          ...names.map(name => ({ name, kind: /** @type {const} */ ('file') })),
          { name: 'link.yaml', kind: 'other' },
          { name: '.#checkout.yaml', kind: 'other' },
          { name: 'other.yaml', kind: 'directory' }
        ]
      };
    },
    readFile: async path => {
      seen.push(path);
      if (path.endsWith('large.yaml')) throw new HostRequestError('FILE_TOO_LARGE', 'File is too large.');
      return { content: path.endsWith('bad.yaml') ? 'broken: [' : sample };
    }
  };
  const [valid, invalid, unreadable] = await readProject(host, () => true);
  // The host lists symbolic links as "other". Skipping one could hide the project rules.
  assert.deepEqual(seen, ['ui-spec/checkout.yaml', 'ui-spec/bad.yaml', 'ui-spec/large.yaml', 'ui-spec/link.yaml']);
  assert.equal('count' in valid ? valid.count : valid.error, 2);
  assert.ok(invalid.error);
  assert.equal(unreadable.error, 'File is too large.');
  assert.deepEqual(await readProject(host, () => false), []);
});

test('a missing directory is empty, access errors propagate', async () => {
  /** @param {string} code */
  const fail = code => ({
    listDir: async () => {
      throw Object.assign(new Error(code), { code });
    },
    readFile: async () => assert.fail('Nothing to read without the directory')
  });
  assert.deepEqual(await readProject(fail('NOT_FOUND'), () => true), []);
  await assert.rejects(
    readProject(fail('NOT_GRANTED'), () => true),
    /NOT_GRANTED/
  );
});

test('the sites keep the order of ui-spec open, without repetitions', () => {
  const config = `
version: 1
browser:
  url: [https://shop.example/login, http://shop.localhost:8080]
  panel: open
development:
  url: [http://localhost:3000, 'http://[::1]:3000', http://127.0.0.1, https://shop.example/login]
`;
  assert.deepEqual(parseSites(config), [
    'https://shop.example/login',
    'http://shop.localhost:8080',
    'http://localhost:3000',
    'http://[::1]:3000',
    'http://127.0.0.1'
  ]);
  assert.deepEqual(parseSites('{version: 1, development: {url: http://localhost:3000}}'), ['http://localhost:3000']);
  for (const empty of [
    'version: 1',
    '{version: 1, browser: }',
    '{version: 1, browser: {url: }, development: {url: []}}'
  ])
    assert.deepEqual(parseSites(empty), []);
});

test('one address that ui-spec open rejects leaves no sites', () => {
  const invalid = [
    'http://shop.example',
    'http://localhost.example',
    'https://user@shop.example',
    'https://*.shop.example',
    'https://shop.example:99999',
    'https://:secret@shop.example',
    'https://shop.example\\@other.example',
    'https://shop.example/a page',
    'javascript:alert(1)',
    'file:///etc/passwd',
    'shop.example',
    ''
  ];
  for (const url of invalid) {
    const config = JSON.stringify({
      version: 1,
      browser: { url: 'https://shop.example' },
      development: { url: [url] }
    });
    assert.throws(() => parseSites(config), /^Error: development\.url: /, url);
  }
  for (const url of ['[null]', '[[https://shop.example]]', '{a: b}'])
    assert.throws(() => parseSites(`{version: 1, browser: {url: ${url}}}`), /^Error: browser\.url: /, url);
  for (const config of ['', 'text', '{browser: {url: https://shop.example}}', '{version: 2}'])
    assert.throws(() => parseSites(config), /version: 1/, config);
  assert.throws(() => parseSites('broken: ['));
  assert.throws(() => parseSites(`version: 1 #${'x'.repeat(1024 * 1024)}`), /1 MiB/);
});

test('a project without the configuration has no sites, other failures say why', async () => {
  /** @param {string} content */
  const file = content => ({
    /** @param {string} path */
    readFile: async path => {
      assert.equal(path, 'ui-spec.config.yaml');
      return { content };
    }
  });
  /** @param {string} code */
  const fail = code => ({
    readFile: async () => {
      throw Object.assign(new Error(code), { code });
    }
  });
  const sites = ['http://localhost:3000'];
  assert.deepEqual(await readSites(file(`{version: 1, development: {url: ${sites}}}`)), { sites });
  assert.deepEqual(await readSites(fail('NOT_FOUND')), { sites: [] });
  assert.deepEqual(await readSites(fail('DENIED')), { sites: [], error: 'DENIED' });
  assert.match((await readSites(file('version: 2'))).error, /version: 1/);
});

test('unselected breakpoint edits keep the original widths in the prompt', () => {
  const page = parseSpec(
    'index.yaml',
    `
version: 1
page: /
elements:
  row:
    selector: '#row'
    chat: [Show tax]
    breakpoints: {tablet: 540, desktop: 990}
    before: {breakpoints: {tablet: 800, desktop: 1200}}
`
  );
  const prompt = promptFor([page], new Set([page.groups[0].tasks[0]]));
  assert.match(prompt, /Tablet ≥ 800px · desktop ≥ 1200px/);
  assert.doesNotMatch(prompt, /540|990/);

  // Widths that the element did not have before fall back to those of the page.
  const added = parseSpec(
    'index.yaml',
    `
version: 1
page: /
breakpoints: {tablet: 700, desktop: 1100}
elements:
  row:
    selector: '#row'
    chat: [Show tax]
    breakpoints: {tablet: 540, desktop: 990}
    before: {breakpoints: null}
`
  );
  const fallback = promptFor([added], new Set([added.groups[0].tasks[0]]));
  assert.match(fallback, /Tablet ≥ 700px · desktop ≥ 1100px/);
  assert.doesNotMatch(fallback, /540|990/);
});

test('context lines describe each element and leave out the fields of unselected edits', () => {
  const page = parseSpec(
    'index.yaml',
    `
version: 1
page: /
elements:
  total:
    selector: '#total'
    label: Order total
    description: Sum of the lines
    devices: {mobile: Bottom bar, tablet: '', desktop: Sidebar}
    chat: [Round up]
    before: {devices: {desktop: Hidden}}
  note:
    selector: '#note'
    description: New text
    chat: [Shorten]
    before: {description: Old text}
`
  );
  const [total, note] = page.groups;
  const prompt = promptFor([page], new Set([total.tasks[0], note.tasks[0]]));
  assert.match(prompt, /^Label: Order total$/m);
  assert.match(prompt, /^Description: Sum of the lines$/m);
  assert.match(prompt, /^mobile: Bottom bar$/m);
  assert.doesNotMatch(prompt, /^tablet:/m);
  assert.doesNotMatch(prompt, /Sidebar|Hidden|New text|Old text/);
});

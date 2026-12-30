import { connectHost, GUEST_CLIPBOARD_TEXT_MAX, GUEST_COMPOSE_TEXT_MAX } from '@openchamber/sdk';
import { applyHostReady } from '@openchamber/sdk/ui';
import { labels } from './labels.js';
import {
  CONFIG_FILE,
  fileName,
  PROJECT_PAGE,
  pageOptions,
  promptFor,
  readProject,
  readSites,
  savedFields
} from './spec.js';

/** @import { Labels } from './labels.js' */

const host = connectHost();
// index.html defines these elements: the type checker cannot tell a <select> from a <div>.
/** @type {(id: string) => any} */
const el = id => document.getElementById(id);
/** @type {Labels} */
let t = labels.en;
let project;
let generation = 0;
// The last read of ui-spec/: its files or the error that prevented it. Both are unset while it runs.
let results;
let readError;
/** @type {Awaited<ReturnType<typeof readSites>>} */
let config = { sites: [] };
let files = [];
let docs = [];
let tasks = [];
let selected = new Set();
let paste = false;
let busy = false;
let dialog = false;
let prompt = '';

function status(message, error = false) {
  el('status').textContent = message;
  el('status').classList.toggle('error', error);
}

function update() {
  prompt = paste ? el('input').value.trim() : promptFor(docs, selected);
  el('text').textContent = paste ? '' : prompt;
  el('preview').hidden = paste || !prompt;
  el('summary').textContent = tasks.length ? `${selected.size} / ${tasks.length} ${t.selected}` : t.done;
  el('toggle').hidden = !tasks.length;
  el('actions').hidden = !paste && !tasks.length;
  el('toggle').textContent = selected.size === tasks.length ? t.clear : t.select;
  const tooLong = prompt.length > GUEST_COMPOSE_TEXT_MAX;
  el('insert').disabled = busy || !prompt || tooLong;
  el('copy').disabled = busy || !prompt || prompt.length > GUEST_CLIPBOARD_TEXT_MAX;
  if (tooLong) status(t.long, true);
  else if (!paste && tasks.length && !prompt) status(t.empty);
  else status(prompt ? `${prompt.length} ${t.chars} · ${t.draft}` : t.draft);
}

function value(item) {
  if (item === null) return t.absent;
  if (typeof item === 'object') return `${t.tablet} ≥ ${item.tablet} px · ${t.desktop} ≥ ${item.desktop} px`;
  return item;
}

// append() adds strings as text, so annotations cannot inject markup.
function make(tag, ...children) {
  const node = document.createElement(tag);
  node.append(...children);
  return node;
}

function taskRow(task) {
  const check = make('input');
  check.type = 'checkbox';
  check.checked = selected.has(task);
  check.onchange = () => {
    if (check.checked) selected.add(task);
    else selected.delete(task);
    update();
  };
  const content = make('div', make('small', task.field ?? `Chat · ${task.message}`));
  if (task.field) content.append(make('del', value(task.before)), ' → ', value(task.after));
  else content.append(task.text);
  const row = make('label', check, content);
  row.className = 'task';
  return row;
}

function savedNotes(group) {
  const { description, devices, breakpoints } = savedFields(group);
  const notes = make('div');
  notes.className = 'notes';
  const add = (text, label) => notes.append(label ? make('div', make('small', label), ' ', text) : make('div', text));
  if (description) add(description);
  for (const rule of group.context.rules ?? []) add(rule, t.rule);
  for (const [device, text] of devices) add(text, t[device]);
  if (breakpoints) add(value(breakpoints));
  return notes;
}

function renderGroups() {
  const box = el('groups');
  box.replaceChildren();
  for (const doc of docs) {
    const source = make('h2', `ui-spec/${doc.file}`);
    if (doc.widths) source.append(make('small', value(doc.widths)));
    box.append(source);
    for (const group of doc.groups) {
      const { key, context, tasks: pending } = group;
      const scope = [doc.page === PROJECT_PAGE ? t.shared : doc.page, context.view, context.label || key];
      const detail = scope.filter(Boolean).join(' · ');
      const card = make('article', make('h3', make('code', context.selector), make('small', detail)));
      for (const task of pending) card.append(taskRow(task));
      const notes = savedNotes(group);
      if (notes.childElementCount) card.append(notes);
      box.append(card);
    }
  }
  update();
}

function selectPage() {
  const page = files.filter(doc => doc.page === el('page').value && doc.page !== PROJECT_PAGE);
  docs = [...page, ...files.filter(doc => doc.page === PROJECT_PAGE)];
  tasks = docs.flatMap(doc => doc.groups.flatMap(group => group.tasks));
  selected = new Set(tasks);
  renderGroups();
}

/** Replaces the options of a list, and keeps the chosen one if it is still there. */
function fill(list, options) {
  const previous = list.value;
  list.replaceChildren(...options);
  if (options.some(option => option.value === previous)) list.value = previous;
}

/** Shows the sites, the pages with annotations, or why there are none, and the files that need a fix. */
function renderFiles() {
  const invalid = results?.filter(doc => doc.error) ?? [];
  const options = pageOptions(files);

  let notice = '';
  if (!project) notice = t.noProject;
  else if (readError) notice = readError.code === 'NOT_GRANTED' ? t.denied : readError.message;
  else if (!results) notice = t.loading;
  else if (!options.length && !invalid.length) notice = t.noFiles;
  el('empty').textContent = notice;
  el('empty').hidden = !notice;

  const issues = invalid.map(doc => `${doc.file} · ${doc.error}`);
  if (issues.length) issues.unshift(t.invalid);
  // ui-spec check does not read this file, so it goes before that advice.
  if (config.error) issues.unshift(`${CONFIG_FILE} · ${config.error}`);
  el('issues').textContent = issues.join('\n');
  el('issues').hidden = !issues.length;

  el('sites').hidden = !config.sites.length;
  fill(
    el('site'),
    config.sites.map(site => new Option(site))
  );

  el('picker').hidden = !options.length;
  // While it is hidden, the list remembers the page for the next read that finds annotations.
  if (!options.length) return;
  fill(
    el('page'),
    options.map(({ page, pending }) => {
      const title = page === PROJECT_PAGE ? t.all : page;
      return new Option(pending ? `${title}  ·  ${pending} ${t.pending}` : title, page);
    })
  );
}

async function refresh() {
  const ticket = ++generation;
  const current = () => ticket === generation;
  results = undefined;
  readError = undefined;
  files = [];
  renderFiles();
  selectPage();
  if (!project) return;
  try {
    const [read, defaults] = await Promise.all([readProject(host, current), readSites(host)]);
    if (!current()) return;
    results = read;
    config = defaults;
    // Never present a partial prompt when the project rules could not be read.
    const usable = !results.some(doc => doc.error && doc.file === fileName(PROJECT_PAGE));
    if (usable) files = results.filter(doc => !doc.error);
  } catch (error) {
    if (!current()) return;
    readError = error;
  }
  renderFiles();
  selectPage();
}

function mode(usePaste) {
  paste = usePaste;
  el('saved').setAttribute('aria-pressed', String(!paste));
  el('pasted').setAttribute('aria-pressed', String(paste));
  el('files').hidden = paste;
  el('refresh').hidden = paste;
  el('paste').hidden = !paste;
  if (paste) el('input').focus();
  update();
}

async function deliver(copy) {
  const ticket = generation;
  const text = prompt;
  busy = true;
  update();
  let failure;
  try {
    if (copy) await host.writeClipboard(text);
    else await host.compose({ text, mode: 'append' });
  } catch (error) {
    failure = error;
  }
  busy = false;
  update();
  if (ticket !== generation || text !== prompt) return;
  if (failure) return status(failure.message, true);
  status(copy ? t.copied : t.added);
  if (!copy && dialog) await host.close().catch(() => {});
}

async function visit() {
  try {
    await host.openUrl(el('site').value);
  } catch (error) {
    // The status line is only on screen next to a prompt.
    await host.toast({ kind: 'error', message: error.message }).catch(() => {});
  }
}

// On a closed list, every arrow or letter changes the site while the browser handles the key. The user may only be
// passing by, so the button opens the one they stop at.
let stepping = false;
for (const type of ['keydown', 'keypress']) {
  el('site').addEventListener(type, () => {
    stepping = true;
    setTimeout(() => {
      stepping = false;
    });
  });
}
el('site').onchange = () => {
  if (!stepping) void visit();
};
el('visit').onclick = visit;
el('page').onchange = selectPage;
el('refresh').onclick = refresh;
el('saved').onclick = () => mode(false);
el('pasted').onclick = () => mode(true);
el('input').oninput = update;
el('copy').onclick = () => deliver(true);
el('insert').onclick = () => deliver(false);
el('toggle').onclick = () => {
  selected = new Set(selected.size === tasks.length ? [] : tasks);
  renderGroups();
};

host.onReady(ctx => {
  applyHostReady(ctx, document.documentElement);
  dialog = ctx.surface === 'dialog';
  const language = ctx.locale.startsWith('es') ? 'es' : 'en';
  if (t === labels[language]) return;
  document.documentElement.lang = language;
  t = labels[language];
  for (const node of /** @type {NodeListOf<HTMLElement>} */ (document.querySelectorAll('[data-t]'))) {
    node.textContent = t[node.dataset.t];
  }
  el('refresh').title = t.refresh;
  el('refresh').setAttribute('aria-label', t.refresh);
  renderFiles();
  renderGroups();
});

host.onDirectory(directory => {
  if (directory === project) return;
  // The first answer replaces no project, and the user may have pasted a prompt already.
  if (project !== undefined) {
    el('input').value = '';
    el('preview').open = false;
    el('page').replaceChildren();
    config = { sites: [] };
    mode(false);
  }
  project = directory;
  el('project').textContent = directory?.split(/[\\/]/).filter(Boolean).at(-1) ?? '';
  el('project').title = directory ?? '';
  // refresh() shows its own errors in the panel.
  void refresh();
});

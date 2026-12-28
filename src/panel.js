import { connectHost, GUEST_CLIPBOARD_TEXT_MAX, GUEST_COMPOSE_TEXT_MAX } from '@openchamber/sdk';
import { applyHostReady } from '@openchamber/sdk/ui';
import { labels } from './labels.js';
import { fileName, PROJECT_PAGE, promptFor, readProject } from './spec.js';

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
  el('summary').textContent = `${selected.size} / ${tasks.length} ${t.selected}`;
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
  if (typeof item === 'object') return `${item.tablet} / ${item.desktop} px`;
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

function renderGroups() {
  const box = el('groups');
  box.replaceChildren();
  for (const doc of docs) {
    for (const { key, context, tasks: pending } of doc.groups) {
      if (!pending.length) continue;
      const scope = [doc.page === PROJECT_PAGE ? t.shared : doc.page, context.view, context.label || key];
      const detail = scope.filter(Boolean).join(' · ');
      const card = make('article', make('h3', make('code', context.selector), make('small', detail)));
      for (const task of pending) card.append(taskRow(task));
      box.append(card);
    }
  }
  update();
}

function selectPage() {
  docs = files.filter(doc => doc.page === el('page').value || doc.page === PROJECT_PAGE);
  tasks = docs.flatMap(doc => doc.groups.flatMap(group => group.tasks));
  selected = new Set(tasks);
  renderGroups();
}

/** Shows the pages with tasks, or why there are none, and the files that need a fix. */
function renderFiles() {
  const invalid = results?.filter(doc => doc.error) ?? [];
  const pending = files.filter(doc => doc.count);
  const shared = pending.find(doc => doc.page === PROJECT_PAGE);

  let notice = '';
  if (!project) notice = t.noProject;
  else if (readError) notice = readError.code === 'NOT_GRANTED' ? t.denied : readError.message;
  else if (!results) notice = t.loading;
  else if (!results.length) notice = t.noFiles;
  else if (!pending.length && !invalid.length) notice = t.done;
  el('empty').textContent = notice;
  el('empty').hidden = !notice;

  el('issues').textContent = [t.invalid, ...invalid.map(doc => `${doc.file} · ${doc.error}`)].join('\n');
  el('issues').hidden = !invalid.length;

  el('picker').hidden = !pending.length;
  // While it is hidden, the list remembers the page for the next read that finds tasks.
  if (!pending.length) return;
  const previous = el('page').value;
  const options = pending.map(doc => {
    const title = doc === shared ? t.all : doc.page;
    const count = doc.count + (doc === shared ? 0 : (shared?.count ?? 0));
    return new Option(`${title}  ·  ${count}`, doc.page);
  });
  el('page').replaceChildren(...options);
  const first = pending.find(doc => doc !== shared) ?? shared;
  el('page').value = (pending.find(doc => doc.page === previous) ?? first).page;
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
    const read = await readProject(host, current);
    if (!current()) return;
    results = read;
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
    mode(false);
  }
  project = directory;
  el('project').textContent = directory?.split(/[\\/]/).filter(Boolean).at(-1) ?? '';
  // refresh() shows its own errors in the panel.
  void refresh();
});

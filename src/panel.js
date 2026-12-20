import { connectHost, GUEST_CLIPBOARD_TEXT_MAX, GUEST_COMPOSE_TEXT_MAX } from '@openchamber/sdk';
import { applyHostReady } from '@openchamber/sdk/ui';
import { promptFor, readProject } from './spec.js';

const labels = {
  en: {
    saved: 'Project files',
    pasted: 'Paste prompt',
    refresh: 'Refresh project files',
    page: 'Page',
    select: 'Select all',
    clear: 'Deselect all',
    selected: 'selected',
    shared: 'Project',
    absent: 'Unset',
    hint: 'Paste “Copy prompt for this element” or “Export → Prompt for the AI” from the UI Spec inspector.',
    preview: 'Preview prompt',
    copy: 'Copy',
    insert: 'Add to draft',
    copied: 'Copied',
    added: 'Added to draft',
    draft: 'Review before sending',
    chars: 'characters',
    long: 'Too long for chat. Select fewer tasks or shorten the prompt.',
    loading: 'Reading ui-spec/…',
    noProject: 'Open a project to read its annotations.',
    noFiles:
      'No annotations yet.\n\nSelect an element in the UI Spec inspector and choose Chat → Add & save. Then refresh this panel. For browser-only changes, use Paste prompt.',
    done: 'No pending requests in ui-spec/.',
    denied: 'Allow project files in Settings → Extensions, then refresh.',
    invalid: 'Check the YAML with ui-spec check.',
    all: 'Shared tasks',
    empty: 'Select tasks to create a prompt.'
  },
  es: {
    saved: 'Proyecto',
    pasted: 'Pegar prompt',
    refresh: 'Actualizar archivos del proyecto',
    page: 'Página',
    select: 'Seleccionar todo',
    clear: 'Desmarcar todo',
    selected: 'seleccionadas',
    shared: 'Proyecto',
    absent: 'Sin valor',
    hint: 'Pega el texto de «Copy prompt for this element» o «Export → Prompt for the AI» del inspector UI Spec.',
    preview: 'Vista previa del prompt',
    copy: 'Copiar',
    insert: 'Añadir al borrador',
    copied: 'Copiado',
    added: 'Añadido al borrador',
    draft: 'Revisa antes de enviar',
    chars: 'caracteres',
    long: 'Demasiado largo para el chat. Selecciona menos tareas o acorta el texto.',
    loading: 'Leyendo ui-spec/…',
    noProject: 'Abre un proyecto para consultar sus anotaciones.',
    noFiles:
      'Aún no hay anotaciones.\n\nSelecciona un elemento en el inspector de UI Spec y pulsa Chat → Add & save. Después actualiza el panel. Si los cambios están en el navegador, usa Pegar prompt.',
    done: 'No hay solicitudes pendientes en ui-spec/.',
    denied: 'Permite el acceso a archivos del proyecto en Configuración → Extensiones y actualiza el panel.',
    invalid: 'Revisa los archivos con ui-spec check.',
    all: 'Tareas compartidas',
    empty: 'Selecciona tareas para crear un prompt.'
  }
};

const host = connectHost();
// index.html defines these elements: the type checker cannot tell a <select> from a <div>.
/** @type {(id: string) => any} */
const el = id => document.getElementById(id);
const selected = new Set();
let t;
let project;
let generation = 0;
let files = [];
let docs = [];
let tasks = [];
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

function renderGroups() {
  const box = el('groups');
  box.replaceChildren();
  for (const doc of docs) {
    for (const { key, context, tasks } of doc.groups) {
      if (!tasks.length) continue;
      const card = document.createElement('article');
      const heading = document.createElement('h3');
      const code = document.createElement('code');
      code.textContent = context.selector;
      const detail = document.createElement('small');
      detail.textContent = [doc.page === '@global' ? t.shared : doc.page, context.view, context.label || key]
        .filter(Boolean)
        .join(' · ');
      heading.append(code, detail);
      card.append(heading);
      for (const task of tasks) {
        const row = document.createElement('label');
        row.className = 'task';
        const check = document.createElement('input');
        check.type = 'checkbox';
        check.checked = selected.has(task);
        check.onchange = () => {
          if (check.checked) selected.add(task);
          else selected.delete(task);
          update();
        };
        const content = document.createElement('div');
        const title = document.createElement('small');
        title.textContent = task.field ?? `Chat · ${task.message}`;
        content.append(title);
        if (task.field) {
          const old = document.createElement('del');
          old.textContent = value(task.before);
          content.append(old, ' → ', value(task.after));
        } else content.append(task.text);
        row.append(check, content);
        card.append(row);
      }
      box.append(card);
    }
  }
  update();
}

function selectPage() {
  docs = files.filter(doc => doc.page === el('page').value || doc.page === '@global');
  tasks = docs.flatMap(doc => doc.groups.flatMap(group => group.tasks));
  selected.clear();
  for (const task of tasks) selected.add(task);
  renderGroups();
}

async function refresh() {
  const ticket = ++generation;
  const current = () => ticket === generation;
  const previous = el('page').value;
  files = [];
  el('picker').hidden = true;
  el('issues').hidden = true;
  el('empty').hidden = false;
  el('empty').textContent = project ? t.loading : t.noProject;
  el('page').replaceChildren();
  selectPage();
  if (!project) return;
  try {
    const results = await readProject(host, current);
    if (!current()) return;
    const invalid = results.filter(doc => doc.error);
    if (invalid.length) {
      el('issues').hidden = false;
      el('issues').textContent = [t.invalid, ...invalid.map(doc => `${doc.file} · ${doc.error}`)].join('\n');
    }
    // Never present a partial prompt when the project rules could not be read.
    if (!invalid.some(doc => doc.file === '@global.yaml')) files = results.filter(doc => !doc.error);
    const pending = files.filter(doc => doc.count);
    if (!pending.length) {
      el('empty').textContent = !results.length ? t.noFiles : invalid.length ? '' : t.done;
      el('empty').hidden = Boolean(invalid.length);
      return;
    }
    const shared = pending.find(doc => doc.page === '@global');
    for (const doc of pending) {
      const title = doc === shared ? t.all : doc.page;
      const count = doc.count + (doc === shared ? 0 : (shared?.count ?? 0));
      el('page').add(new Option(`${title}  ·  ${count}`, doc.page));
    }
    el('page').value =
      pending.find(doc => doc.page === previous)?.page ?? pending.find(doc => doc !== shared)?.page ?? shared.page;
    el('empty').hidden = true;
    el('picker').hidden = false;
    selectPage();
  } catch (error) {
    if (current()) el('empty').textContent = error.code === 'NOT_GRANTED' ? t.denied : error.message;
  }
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
  const all = selected.size === tasks.length;
  selected.clear();
  if (!all) for (const task of tasks) selected.add(task);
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
  renderGroups();
});

host.onDirectory(directory => {
  if (directory === project) return;
  project = directory;
  el('project').textContent = directory?.split(/[\\/]/).filter(Boolean).at(-1) ?? '';
  el('input').value = '';
  el('preview').open = false;
  el('page').replaceChildren();
  mode(false);
  refresh();
});

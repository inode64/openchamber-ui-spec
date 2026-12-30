const en = {
  saved: 'Project files',
  pasted: 'Paste prompt',
  refresh: 'Refresh project files',
  site: 'Site',
  visit: 'Open',
  page: 'Page',
  select: 'Select all',
  clear: 'Deselect all',
  selected: 'selected',
  shared: 'Project',
  pending: 'pending',
  rule: 'Rule',
  mobile: 'Mobile',
  tablet: 'Tablet',
  desktop: 'Desktop',
  touch: 'Touch',
  print: 'Print',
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
    'No annotations found in ui-spec/*.yaml.\n\nOpen the inspector from this project, save an annotation and refresh the panel. If the changes are only in the browser, use Paste prompt.',
  done: 'No pending tasks in this view.',
  denied: 'Allow project files in Settings → Extensions, then refresh.',
  invalid: 'Check the YAML with ui-spec check.',
  all: 'Shared annotations',
  empty: 'Select tasks to create a prompt.'
};

// TypeScript leaves object literals open in JavaScript files. A mapped type rejects missing, extra and
// misspelled keys, in the translations and in the panel.
/** @typedef {Record<keyof typeof en, string>} Labels */

/** @type {Labels} */
const es = {
  saved: 'Proyecto',
  pasted: 'Pegar prompt',
  refresh: 'Actualizar archivos del proyecto',
  site: 'Web',
  visit: 'Abrir',
  page: 'Página',
  select: 'Seleccionar todo',
  clear: 'Desmarcar todo',
  selected: 'seleccionadas',
  shared: 'Proyecto',
  pending: 'por hacer',
  rule: 'Regla',
  mobile: 'Móvil',
  tablet: 'Tableta',
  desktop: 'Escritorio',
  touch: 'Táctil',
  print: 'Impresión',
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
    'No se encontraron anotaciones en ui-spec/*.yaml.\n\nAbre el inspector desde este proyecto, guarda una anotación y actualiza el panel. Si los cambios solo están en el navegador, usa Pegar prompt.',
  done: 'Sin tareas pendientes en esta vista.',
  denied: 'Permite el acceso a archivos del proyecto en Configuración → Extensiones y actualiza el panel.',
  invalid: 'Revisa los archivos con ui-spec check.',
  all: 'Anotaciones compartidas',
  empty: 'Selecciona tareas para crear un prompt.'
};

export const labels = { en, es };

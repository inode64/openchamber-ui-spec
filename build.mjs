import { cp, mkdir, readFile, writeFile } from 'node:fs/promises';
import schema from '@inode64/ui-spec/schema.json' with { type: 'json' };
import Ajv from 'ajv/dist/2020.js';
import standalone from 'ajv/dist/standalone/index.js';
import { build } from 'esbuild';
import pkg from './package.json' with { type: 'json' };

// The sandbox disallows runtime compilation. Ship a validator for the upstream schema.
const ajv = new Ajv({ code: { source: true }, ownProperties: true });
// The schema describes the files that ui-spec writes. In the ones edited by hand, ui-spec check reads an optional
// field without a value as absent. An empty before is the exception.
const { element } = schema.$defs;
for (const { properties, required = [] } of [schema, element, element.properties.devices]) {
  for (const [field, rule] of Object.entries(properties)) {
    if (field === 'before' || required.includes(field)) continue;
    properties[field] = { anyOf: [rule, { type: 'null' }] };
  }
}
await mkdir('generated', { recursive: true });
await writeFile('generated/validate.cjs', standalone(ajv, ajv.compile(schema)));
// Lets TypeScript treat validated data as a UI Spec document. @inode64/ui-spec defines the types, but its Spec
// requires elements and the schema does not.
await writeFile(
  'generated/validate.d.cts',
  [
    "import type { Spec } from '@inode64/ui-spec' with { 'resolution-mode': 'import' };",
    "import type { ValidateFunction } from 'ajv';",
    "declare const validate: ValidateFunction<Omit<Spec, 'elements'> & Partial<Pick<Spec, 'elements'>>>;",
    'export = validate;\n'
  ].join('\n')
);

await mkdir('dist/panel', { recursive: true });
for (const file of ['index.html', 'style.css']) await cp(`panel/${file}`, `dist/panel/${file}`);
const outfile = 'dist/panel/main.js';
const { metafile } = await build({
  entryPoints: ['src/panel.js'],
  outfile,
  platform: 'browser',
  format: 'iife',
  target: 'es2022',
  bundle: true,
  minify: true,
  metafile: true
});
const { name, version, description, license, repository, openchamber } = pkg;
await writeFile(
  'dist/package.json',
  `${JSON.stringify({ name, version, description, license, repository, openchamber }, null, 2)}\n`
);
await cp('LICENSE', 'dist/LICENSE');
// esbuild lists the packages it bundled, but not the one whose schema became the validator.
const packages = new Set(['node_modules/@inode64/ui-spec']);
for (const file of Object.keys(metafile.outputs[outfile].inputs)) {
  const [folder] = file.match(/^.*node_modules\/(@[^/]+\/)?[^/]+/) ?? [];
  if (folder) packages.add(folder);
}
// Sort by package name so the pnpm store layout cannot change the shipped notices.
const notices = [];
for (const [packageName, folder] of [...packages].map(path => [path.replace(/^.*node_modules\//, ''), path]).sort()) {
  notices.push(packageName, await readFile(`${folder}/LICENSE`, 'utf8'));
}
await writeFile('dist/NOTICE', notices.join('\n\n'));

// OpenChamber loads Git installs from the repository root without installing dependencies.
await cp(outfile, 'panel/main.js');
await cp('dist/NOTICE', 'NOTICE');

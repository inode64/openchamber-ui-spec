# UI Spec for OpenChamber

Review [UI Spec](https://github.com/inode64/ui-spec) annotations in OpenChamber, choose individual changes and append them to the current chat draft. The panel and the chat attachment dialog support English and Spanish.

[Try the UI Spec demo](https://inode64.github.io/ui-spec/demo/) · [Download the extension](https://github.com/inode64/openchamber-ui-spec/releases/latest) · [Permissions](#scope-and-permissions)

To try the workflow without a local application, select **Pay now** in the demo, describe a change
and copy the prompt. After installing the extension, use **+ → UI Spec → Paste prompt** in OpenChamber.

## Install

1. In OpenChamber 2.11.0 or later, open **Settings → Extensions**.
2. Paste the Git URL below and choose **Add**. Git installs can check for updates in OpenChamber.
3. Approve access to project files and open **UI Spec** from the side panel or the chat **+** menu.

```text
https://github.com/inode64/openchamber-ui-spec.git
```

You can also download the [latest extension ZIP](https://github.com/inode64/openchamber-ui-spec/releases/latest/download/openchamber-ui-spec.zip) and drop it onto the install field. Both options include the compiled panel.

| Select saved changes | Paste a prompt from the inspector |
| --- | --- |
| ![Two checkout requests selected and a mobile layout change unchecked](docs/images/tasks.png) | ![Reviewing a checkout prompt in the chat attachment dialog](docs/images/paste.png) |

## Read annotations in the active project

Open a project in OpenChamber and choose **UI Spec → Project files**. The panel loads `ui-spec/*.yaml` from the
project that OpenChamber has open and follows you when you switch projects. Hover over the project name to check
the directory. Use **Refresh project files** after saving more annotations in the same project.

Choose a page to see its source file, selectors, descriptions, rules, device notes and breakpoints.
For example, `ui-spec/index.yaml` describes `/`. The panel also shows `ui-spec/@global.yaml` below the page
and lets you view it separately under **Shared annotations**.

Pages with pending work appear first. Only Chat messages (`chat`) and field edits tracked by `before` have
checkboxes. Saved annotations remain visible after those tasks are cleared. The draft controls appear when
there are tasks to select or when you open **Paste prompt**.

The inspector can be closed while you read saved files. If the panel is empty, check that the YAML files
exist in the same checkout **on the OpenChamber server**. Annotations stored only in a browser, including
the hosted demo, are available through **Paste prompt**.

## Open the site

With [`ui-spec.config.yaml`](https://github.com/inode64/ui-spec/blob/main/docs/server.md#optional-defaults) in the project
root, the panel shows a **Site** menu with the addresses of `browser.url` and `development.url`. Each `url` takes one address
or a list.

```yaml
version: 1
browser:
  url: https://shop.example/login
development:
  url:
    - http://localhost:3000
    - http://localhost:8080
```

Choose a site to open it, or **Open** for the one on screen. OpenChamber opens it like a link in the chat. In the desktop app,
a local address goes to the browser panel beside the chat. In a browser, the site opens in a new tab, where `localhost` is
your computer and not the OpenChamber server. The panel cannot check whether a site is running.

With the keyboard, press Space to open the list and Enter to choose. On the closed list, the arrows only change the site on
screen, and **Open** opens it.

The site opens without the inspector unless the application loads it. To annotate, launch the inspector as described below.

## From the browser to a chat

Start your application. From its project root, launch the UI Spec inspector with a trusted URL.

```sh
npx @inode64/ui-spec --uv open http://localhost:8080
```

With a configured site, `open` and `open --dev` need no URL. A list of addresses requires UI Spec 1.1.0 or later.

The inspector requires Chromium or Chrome for Testing. Use `--uv` with [uv](https://docs.astral.sh/uv/) installed, or omit it with Python 3.10+ and PyYAML 6 available.

1. Select an element in the inspector, enter a request in **Chat** and choose **Add & save**.
2. Open the same project in OpenChamber. Open **UI Spec → Project files** or refresh the panel after saving.
3. Choose a page. All pending Chat messages and field edits for that page and the project start selected. Uncheck any tasks you want to leave out. Changing pages or refreshing resets the selection.
4. Expand **Preview prompt** and check the selectors, rules and changes. Choose **Add to draft** to append to existing text or **Copy** to use the prompt elsewhere. Review the draft before sending.

If the browser and the OpenChamber server use different checkouts, choose **Copy prompt for this element** or **Export → Prompt for the AI** in the inspector. Use **Paste prompt** in the extension and review the pasted text.

## Scope and permissions

- OpenChamber groups file reads and writes under the `files` permission. This extension only lists `ui-spec/` and reads its direct `*.yaml` files and `ui-spec.config.yaml` in the active project, following symbolic links that stay inside it. It never writes files, clears tasks or sends messages.
- A site only opens when you choose it. The menu shows the exact address, which must use HTTPS or be local, without credentials, as in `ui-spec open`. One invalid address hides the menu and shows the reason, and so does YAML that the panel rejects in a page, as described below.
- A draft includes selected tasks and their context. Shared rules and context match by element key or selector and compatible views.
- Invalid pages are flagged and skipped. An unreadable or invalid `@global.yaml` blocks project prompts to avoid losing shared rules. Check the files with `npx @inode64/ui-spec --uv check --pending --revisions`. The panel is stricter than that check: it also rejects YAML aliases, custom tags and quoted or bracketed values that continue on a line without more indentation than their key. Both reject files larger than 1 MiB.
- OpenChamber limits draft additions to 16,000 characters and clipboard copies to 32,000. Select fewer tasks or shorten pasted text if needed. Review annotations from untrusted sources before sharing them with an agent.

## Build and verify

To create the ZIP, use Node.js 22.12 or later, pnpm 12 and Info-ZIP in this repository.

```sh
pnpm install --frozen-lockfile --ignore-scripts
pnpm run bundle
```

The build generates a validator from the UI Spec v1 schema, lets optional fields be empty as `ui-spec check` does, and bundles the panel for the [OpenChamber sandbox](https://docs.openchamber.dev/sdk/). The installed extension runs without a CLI, background service or API key.

For local development, add the absolute path to `dist/` on the OpenChamber server. Rebuild and reload after changes. Edit the JavaScript in `src/`. Commit the regenerated `panel/main.js` and `NOTICE` so Git installations match the ZIP.

`pnpm test` rebuilds the panel, runs the OpenChamber SDK package checker, checks the types of `src/` and `tests/` with TypeScript and executes the Node tests. `pnpm run bundle` runs those checks before packaging.

The types come from `@inode64/ui-spec` and the OpenChamber SDK, so a field or call that is renamed, removed or changes its type shows up as a type error. A new field in the UI Spec schema does not: the panel accepts it, but the prompt leaves it out until `src/spec.js` adds it. `src/spec.js` reads untrusted YAML and builds the prompt: `tsconfig.strict.json` checks it in strict mode. The panel tests compare `src/panel.js`, `src/labels.js`, `panel/index.html` and `panel/style.css` with each other and with the theme variables of the SDK. The English texts in `panel/index.html` must match those in `src/labels.js`. The Node tests must cover every line, branch and function of the modules they load, `src/spec.js` and `src/labels.js`. `tests/panel-behavior.test.js` runs the built panel in [jsdom](https://github.com/jsdom/jsdom) in front of a simulated OpenChamber, so `src/panel.js` is tested but not measured. jsdom 28 is the last major version that accepts Node.js 22.12.

`pnpm run lint` checks the format and lint rules with [Biome](https://biomejs.dev/) and fails on warnings. `pnpm run format` applies the formatting and safe fixes. GitHub Actions runs `pnpm run lint` and `pnpm run bundle` on Node.js 22.12 and 24, and checks the workflows with [actionlint](https://github.com/rhysd/actionlint) and [zizmor](https://docs.zizmor.sh/).

To try the ZIP with a disposable project, copy [checkout.yaml](https://github.com/inode64/ui-spec/blob/main/examples/pending/checkout.yaml) into its `ui-spec/` directory. Open that project and type a few words into the chat draft. In UI Spec, choose `/checkout`, uncheck `devices.mobile` and add the prompt. The draft should keep your words and include the Chat request and its decimal rule. The mobile change should be absent. Check that the YAML is unchanged. Open **+ → UI Spec → Paste prompt** and append a second note. The dialog should close with both additions still in the draft.

## Release

Update the version in `package.json`, run `pnpm run bundle` and commit the changes. After the checks on `main` pass, push the matching `vMAJOR.MINOR.PATCH` tag. GitHub Actions verifies the version, tests both installation layouts and publishes the tested ZIP as a GitHub release.

## License

MIT. The ZIP includes third-party licenses in `NOTICE`.

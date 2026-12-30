# Auxiliary

Auxiliary is an agent-native, local-first CMS that shapes an editing interface around your content through conversation with your coding agent. It works with React, Vue, Svelte, Solid and other frameworks that use Vite. It also supports plain HTML sites built with Vite.

It covers the essentials of a modern CMS, including pages, collections, entries, shared settings, a block editor, media management, live previews, validation and draft recovery.

What distinguishes Auxiliary is its focus on agent experience (AX). Your agent can inspect content and check references with the [CLI](CLI.md), then use the typed API to arrange fields, adapt existing controls or build new ones as your needs change.

That flexibility extends to what counts as editable content. Your agent can register a [live component](#register-a-live-component) from your site as a first-class media asset with its own data and editing controls. You can then choose it from the library just as you would an image or video. If its appearance changes between [light and dark modes](#light-and-dark-media), both previews belong to the same component. Auxiliary pairs images and colors in the same way, showing the version that matches the site’s current theme by default.

Edit Markdown, JSON and MDX front matter directly, use the browser during development or run the CLI from the site root. Save writes to the working tree. Commit and publish separately.

## Installation

### Install with a coding agent (recommended)

Open your site in your coding agent and paste this prompt. Replace the home page heading with whatever you want to edit first.

> Check that this site uses Node.js 22.18+ and Vite ^8.3.8. Use the project’s package manager to install `vite-plugin-auxiliary@alpha` as a dev dependency if needed. Read `node_modules/vite-plugin-auxiliary/skills/auxiliary/SKILL.md` and run `./node_modules/.bin/aux init --json --actor agent`. Trace the home page heading to its source and make it editable with live preview. Preserve the existing text, markup and URL. Verify draft recovery, saving, direct file edits and a production build. Show me the diff.

The [site skill](skills/auxiliary/SKILL.md) ships with the package. Your agent can read it directly without registering a skill.

### Install manually

Use Node.js 22.18+ and Vite `^8.3.8`. From the site root, run the following commands with your package manager.

```sh
npm install -D vite-plugin-auxiliary@alpha
./node_modules/.bin/aux init
```

`init` is read-only. It reports what it finds at common paths. Check the existing Vite configuration before adding the plugin.

Use [one heading](#make-one-heading-editable) for one Vite page, [client navigation](skills/auxiliary/templates/start/README.md#client-navigation) for TanStack Router, [plain HTML sites](#plain-html-sites) for several HTML files, [SvelteKit](#sveltekit) or [TanStack Start](skills/auxiliary/templates/start/README.md) for server-rendered pages, or the [collection accordion](skills/auxiliary/templates/collection/README.md) to edit an existing list. For a photo picker, see [Make an existing photo editable](#make-an-existing-photo-editable).

With admin enabled, the sparkle opposite the sheet title copies context for the whole entry. Select **Unsaved** beside the title or in the footer to compare your edits with the saved file.

Use the **Copy context** sparkle beside a record, section, expanded article block or media item to describe it to an agent. The list heading identifies the owning field. An entry row identifies the entry. In Media, the sparkle at the bottom left of a thumbnail copies the original’s context without selecting it. A placement identifies a particular use of an asset. Paste the result and add your request. The editor leaves draft text in the browser. See [group context and image previews](#group-context-and-image-previews) and [generate sharing cards](#generate-sharing-cards).

## Why Vite?

`vite-plugin-auxiliary` uses Vite’s `configureServer` hook to serve the editor and handle saves during development. Its `hotUpdate` hook refreshes live content when files change. The production build includes only the content your site exposes and leaves the editor out.

## Make one heading editable

Start with a single page served through Vite's `index.html` at `/`. On macOS or Linux, check the Node and Vite requirements in this plugin’s [package.json](package.json) under `engines` and `peerDependencies`. For a supplied release, verify the archive against its `SHA256SUMS`, then install the local archive as a dev dependency with the site's package manager. Keep the archive at a path the next checkout can resolve.

1. Find the existing heading and its source. Reuse that file if possible. For hard-coded text, move just the text to `content/home.json` inside the Vite root and outside `public`. For example, `{"title":"Get started"}`. Keep the site's original words.
2. Add `auxiliary(...)` to the existing Vite plugins. Keep the other plugins and settings. Only list fields that visitors may receive.

```js
import { auxiliary } from 'vite-plugin-auxiliary'

export default {
  plugins: [
    auxiliary({
      file: 'content/home.json',
      fields: { title: { type: 'text', label: 'Heading' } },
    }),
  ],
}
```

3. In the site's entry module, after the heading exists, replace its hard-coded text with the following. Choose the exact heading. For a component framework, use the [React](#react-live-preview), [Vue](#vue) or [Svelte and Solid](#svelte-and-solid) reader instead. Keep the markup and other interactive state in place.

```js
import page from 'virtual:aux/page'

const heading = document.querySelector('h1')
function render(title) {
  heading.textContent = title
}

render(page.title)
if (import.meta.hot) {
  const preview = (event) => render(event.detail.values.title)
  const refresh = () => window.dispatchEvent(new Event('auxiliary:refresh'))
  window.addEventListener('auxiliary:preview', preview)
  import.meta.hot.dispose(() => window.removeEventListener('auxiliary:preview', preview))
  refresh()
  import.meta.hot.accept('virtual:aux/page', (next) => {
    if (next) render(next.default.title)
    refresh()
  })
}
```

The virtual module supplies saved text. The editor sends unsaved text to the page's `window`. Request a refresh after subscribing so an existing draft appears. Request it again after each file update so the open editor sees changes from a person or agent.

For TypeScript, [generate the page declaration](#typescript-templates). In this plain JavaScript integration, declare the preview event separately. Check that the heading exists before setting its text, type `title` as `string` and type `event` as `WindowEventMap['auxiliary:preview']`.

```ts
interface WindowEventMap {
  'auxiliary:preview': CustomEvent<{ values: { title: string } }>
}
```

4. Restart Vite and open `/?aux_editor=panel`. Type a temporary heading. Check that the page updates while the file stays unchanged. Save, reload and verify the edit. With no pending draft, restore the original text directly in the file. Both the heading and open input should follow without reloading. Run the site's production build and check the visitor output for the original heading, private fields and editor code.

**Other routes.** On a multi-page site, scope editing to the intended route with `pages: { '/': { file, fields, editor } }`. Import `virtual:aux/pages`, read `pages['/'].title`, accept updates to that same module and check `event.detail.page` before applying a preview. See the [agent skill](skills/auxiliary/SKILL.md) for navigation.

**Server rendering.** If the framework serves its own document, use a page map and `admin: true` to start at `/admin`. For an optional panel after hydration, call `mountEditor()` from `virtual:aux/editor` once per document. It returns a cleanup function. Use full document navigation when entering or leaving an editable route unless the router confirms transitions. For client routing, set `editorMount: 'manual'` alongside `pages` and call `mountEditor(subscribe)` once from the persistent app root, including on routes without an editor. This disables Vite's automatic frame and panel reservation on site pages. Admin still mounts automatically. The plugin calls `subscribe(accept, canLeave)` once. Ask `canLeave(destinationHref)` before every transition, including Back and Forward. Cancel on false. Call `accept(publicHref)` only after the router commits the destination. Return a cleanup function. See the [Start recipe](skills/auxiliary/templates/start/README.md#client-navigation). Check fresh server HTML after saving as well as the open browser tab.

**How the editor fits.** The development panel and admin run in a same-origin iframe so their styles stay separate from the site. They share access to the page and trusted scripts can make edits. Keep the development server private. The plugin skips the editor in production.

### Inline Edit links

The site can place a development-only Edit link beside an entry. Use the site router to open the entry’s registered page with `aux_editor=panel`. Preserve existing query parameters and the fragment. Give the link an accessible name such as `Edit North Head` and keep it separate from the card’s main link.

On sites using `mountEditor(subscribe)`, mark the Edit anchor with `data-aux-edit`. **Page follows editor** is on by default. Turn it off in the badge menu to edit a linked entry or choose a public page in **Find content** while keeping the current page in view. The badge shows a pin and remembers the choice for this tab. Changing the switch affects the next selection. Regular links and modified clicks still navigate normally.

Treat `aux_edit` as an editor parameter. Apply the full `auxiliary:navigate` destination, including panel-only replacements. Keep the visible pathname for the site’s content provider and clear `aux_edit` on ordinary navigation. Closing the panel clears the selection. A custom preview listener receives the visible page in `detail.parentPage` and the selected entry in `detail.page`.

Auxiliary sets `data-aux-edit-buttons` on its iframe when **Show edit buttons** is on. Hide the links and any space reserved for them when the marker is absent. This includes **Hide all until reload** and routes without a mounted editor.

```css
.edit-link { display: none }
:where(body:has(> iframe[data-aux-edit-buttons])) .edit-link { display: inline-flex }
```

Use the site’s theme for the link and `currentColor` for its icon. Check hover and keyboard focus inside the actual row in both themes. A row’s general link rule can override the label color while leaving the button background unchanged.

### Push and Overlay

To offer **Push** on desktop, mark one stable, auto-width wrapper around the page, for example `<body data-aux-push>` on a site that already resets body margins. Choose a wrapper with no side margins, fixed width or `width: 100%`. Keep centered columns inside it. In JSX you can use `<body data-aux-push={import.meta.env.DEV ? "" : undefined}>`.

Auxiliary adds a temporary margin on the docked side during Push. No stylesheet edit is needed. The marker must be present when the editor mounts. With a manually mounted editor the page makes room after hydration. The marker alone has no effect on visitors.

Close the panel and choose **Page → Push** or **Overlay** in the Auxiliary menu. Push starts enabled on supported pages and the browser remembers the choice. Without a marked wrapper or custom layout, the editor overlays the page. Phones use a sheet.

Check both docks, resizing and navigation. Fixed elements and viewport breakpoints can ignore the narrower page. Use container queries where appropriate. For custom layouts, set `--aux-push: 1` on `:root` and consume `--aux-left` and `--aux-right` in site CSS with zero fallbacks. This takes precedence over the marker.

### Site theme

Use the site’s existing `data-theme="light"`, `data-theme="dark"`, `.light` or `.dark` on `body` or `html`. Auxiliary checks `body` first, then `html`. Without a marker it uses the body’s computed `color-scheme` if it resolves to `light` or `dark`, then falls back to the system preference.

[Paired colors](#native-date-and-color-pickers) and [media](#light-and-dark-media) follow the site even when the editor uses a different appearance. Standalone admin follows the editor theme. The contrast button switches the local preview or active color field. A focused color input stays visible while you type. A sharing card and its crop start on the primary file because that’s the image the site publishes.

### Plain HTML sites

For a site without Vite, first check how the owner publishes it. Adding Vite introduces a build step. [Build every HTML entry](https://vite.dev/guide/build.html#multi-page-app) and check the existing links, images and layout with JavaScript off. Keep the public URLs.

**One file shown on several pages.** Suppose a heading appears on the home page and in the catalog. Use one file and list every address where a person should edit it. Check the actual links. Both `/` and `/index.html` can open the same document.

```js
auxiliary({
  file: 'content/home.json',
  fields: { title: { type: 'text', label: 'Heading' } },
  editorPaths: ['/', '/index.html', '/catalog.html'],
})
```

These addresses share one draft and one Save target. Use the [single-page preview](#make-one-heading-editable) on each, targeting the right text on that page. Keep the preview script in development. Open the catalog, edit the heading and check the home page. Open About and verify that the panel is absent.

`editorPaths` matches the exact URL pathname when the document loads. Queries and fragments are ignored. Include trailing slashes where the site uses them. Omitting it shows the single-file editor on every HTML page Vite serves. This controls panel placement only. Keep the development server private. For independent files use `pages` instead. Its keys cannot contain dots.

**Keep saved text in the HTML.** Use the site's generator or Vite's [`transformIndexHtml`](https://vite.dev/guide/api-plugin.html#transformindexhtml). Read the file on each render. For HTML text, escape `&`, `<` and `>` and use a [replacement callback](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/String/replace) such as `html.replaceAll('{{title}}', () => escapedTitle)` so `$1` and `$&` stay literal. After Save and a direct file edit, check the fresh HTML on both the page and its index. Check the built pages again with JavaScript off.

For [Markdown blocks](#edit-commonmark-as-blocks), use Auxiliary’s visitor data before rendering HTML or deriving excerpts, metadata, feeds and search results. Reading raw Markdown can publish hidden text. Verify a hidden test paragraph stays out of the build.

## TypeScript templates

Set `types: true` inside `auxiliary({ ... })` in both development and production. Keep the existing `vite/client` reference and any unrelated declarations. Remove hand-written declarations for the Auxiliary modules once the generated ones work. Include `src/auxiliary.generated.d.ts` in the site's TypeScript project. The plugin creates `src` if needed. Leave the generated file out of formatting and version control. Use one site per TypeScript project.

Vite creates the declarations at development startup. For a fresh checkout, put the following step **before** the existing compiler or framework check in the site's normal check script. Run that script before building in CI.

```json
{
  "scripts": {
    "check": "node --input-type=module -e \"import { resolveConfig } from 'vite'; await resolveConfig({}, 'serve')\" && tsc --noEmit"
  }
}
```

Keep SvelteKit's own sync and check commands in place of `tsc --noEmit`. Run from the Vite project root. Plain `tsc` alone reads whatever declarations are present. Verify by misspelling a field in a template, checking for a compiler error and restoring the spelling.

The plugin reads the site config again with Vite's build command and production mode. Use a single Auxiliary plugin in a Vite config file. Keep config evaluation repeatable. Choose fields using `command` or `mode`. Branches on process environment, SSR, custom build modes and changes by other config hooks can produce different fields. The production build checks an existing declaration against its actual fields and stops on a mismatch. A build alone writes no declarations.

- Imported schema changes restart Vite. Media catalog changes trigger a fresh comparison. Restart after changing definitions read through custom file I/O. Editing an article or previewing a draft leaves the declaration alone.
- Describe fields to get precise types. Name-only fields remain `unknown`. Old choices can still be strings. Check for missing entries and links. A public entry may have no page. Markdown can be text or mixed parts. A JSON media collection projects an array even when its editing control is text.
- The file belongs to the generator. If you changed it, move your additions to a separate file and review the existing file before removing it and running the check again. Formatting and line-ending changes also count as edits.

## React live preview

Wrap the active page once. For a single file the page key is `/`. Vite HTML already mounts the editor.

```jsx
import { ContentProvider, usePage } from 'virtual:aux/react'

function Header() {
  const home = usePage('/')
  return <h1>{home.title}</h1>
}

export default function App() {
  return <ContentProvider path="/"><Header /></ContentProvider>
}
```

For [shared settings](#edit-settings-from-several-pages), pass the selected record key as `record` and read it with `useRecord(key)`. See the [complete route example](skills/auxiliary/templates/start/README.md).

Outside the provider these hooks read saved data. For a single-file setup use `/` as its key. For a listing, `useContent()` returns `pages`, `records`, `links` and `saved`. Render cards and detail pages from `pages`. Sort on `saved` to keep cards still until the entry is saved. Check for a missing page when following a link.

In the floating Auxiliary menu, **Preview** switches between **Drafts** and **Saved**. Drafts is the default. Edit a story and follow a client-side link back to its list. The card now shows the unsaved title. Saved shows the file version and leaves the form untouched. The choice lasts for the tab.

Draft previews follow public entries and shared records in memory during client navigation. A full reload starts with saved content until you reopen a record and recover its draft. Private entries stay private. A custom listener for `auxiliary:preview` receives the chosen version of the active record in `detail.values`.

The exported `routes` lists public page paths. Read it when matching a request. In development the reader replaces the array when it accepts updated pages. Use `useContent()` for reactive views. A router built once from `routes` still needs a reload to rebuild its route tree. Keep the site's navigation guard.

For custom Vite servers, use the SSR environment runner and check a fresh request after a direct file edit. In a server-rendering trial, the compatibility loader (`ssrLoadModule`) kept serving the previous value after that edit.

## Vue

In Vue 3, call `usePage` inside setup. The template unwraps the ref. Read `home.value` in script. Key the page component by path if the router reuses it. For generated Vue types, declare `vue` in the Vite root’s `package.json`.

```vue
<script setup>
import { usePage } from 'virtual:aux/vue'
const home = usePage('/')
</script>

<template><h1>{{ home.title }}</h1></template>
```

## Svelte and Solid

Create a reader inside the active page. It captures the page key at creation. If the router reuses a component across paths, key that component by path so it remounts. The reader subscribes after hydration and cleans up on unmount. It handles file updates. Avoid a second hot-update handler.

In Svelte, `page` returns a readable store.

```svelte
<script>
  import { page } from 'virtual:aux/svelte'
  const home = page('/')
</script>

<h1>{$home.title}</h1>
```

In Solid, read the accessor inside JSX so it tracks changes.

```jsx
import { page } from 'virtual:aux/solid'

function Home() {
  const home = page('/')
  return <h1>{home().title}</h1>
}
```

## SvelteKit

This example edits one homepage heading with Svelte 5 and SvelteKit 3. It uses a page map and assumes `/admin` is free. Live collection changes need separate testing.

**Connect the saved text.** Keep the existing headline in `content/home.json` as `{"title":"Your original headline"}`. Import `{ auxiliary }` from `vite-plugin-auxiliary` and add this alongside the existing SvelteKit plugin in the Vite config.

```ts
auxiliary({
  admin: true,
  pages: {
    '/': {
      file: 'content/home.json',
      fields: { title: { type: 'text', label: 'Headline', required: true } },
    },
  },
})
```

Use the [Svelte reader](#svelte-and-solid) in `src/routes/+page.svelte`. Keep the site's original heading element, classes and styles. For TypeScript, use [generated declarations](#typescript-templates).
Restart Vite. Try a save from `/admin` and check the heading in a fresh HTML response. SvelteKit can warn that it ignores `transformIndexHtml`. The optional panel below mounts after hydration.

**Add the on-page panel.** In the existing root `+layout.svelte` script, keep the mount separate from the component that imports page data.

```ts
import { onMount } from 'svelte'
import { mountEditor } from 'virtual:aux/editor'

onMount(mountEditor)
```

Use full document navigation in development when entering or leaving the editable page. On ordinary links use `data-sveltekit-reload={import.meta.env.DEV ? true : undefined}`. Check Back and Forward too. For programmatic navigation use a document load in development or stick with admin if client routing must stay unchanged.

Open `/?aux_editor=panel`. Type, reload to check recovery, then save. Edit the file directly with a clean draft. Check that the open heading, editor input and fresh server HTML agree, that nearby inputs retain their values and that only one panel is mounted. Check the production build for editor code and private values.

## Working on an installed site

The executable is `aux` on macOS and Linux. Native Windows installation is unsupported because Windows reserves the name `AUX`, including `aux.cmd`. The plugin import remains `auxiliary()`.

See the [complete command reference](CLI.md). Run `aux help --json` for the installed vocabulary, `aux help media` for a group or `aux set --help` for examples. A suggested correction never runs automatically.

Read [the bundled skill](skills/auxiliary/SKILL.md) for site configuration, editor links, draft recovery and safe changes. Find the call to `auxiliary()` in the site's Vite configuration. Follow the file path from there.

```sh
./node_modules/.bin/aux --help
./node_modules/.bin/aux inspect content/story.md --json
```

Replace the example path with an existing file. Inspect lists field names and types. It does not evaluate the site configuration. Check the public field list before exposing anything new.

### Update an existing installation

The editor ships inside the Vite plugin. For a site that pins an archive, verify the new release checksum and keep the new archive under a distinct filename. Update the existing dev dependency using the site’s package manager. For example, with pnpm, run `pnpm add -D ./vendor/<new-archive>.tgz` with the actual filename. Keep the archive and lockfile together in version control.

Review release notes for changes to site configuration or content formats. Restart Vite, check an editable page, then run the site checks and production build. Verify a fresh install from the lockfile. Editor-only changes require no setup or template edits. Keep local skills and templates intact when reviewing updated examples in the package.

## Check existing IDs

Before bringing existing content into a collection, confirm which files belong together and which field identifies them. Check one directory and extension at a time. Include drafts and archived entries in that scope.

```sh
aux ids content/stories --extension .md --json --actor agent
aux ids content/projects --extension .json --identity projectId --json --actor agent
```

The read-only scan covers matching files in subdirectories. It checks one top-level field per JSON object or Markdown or MDX front matter block. The default field is `id`. Values must be nonempty strings without surrounding whitespace, line breaks or NUL. Comparison is exact and case sensitive. Output includes file paths and valid ID values, which may be private.

Only `ok` exits 0. Read the report on exit 1. `issues` means a field is missing, invalid or duplicated. All owners of a duplicate are marked. `incomplete` means at least one document could not be read or decoded, including ambiguous keys. Check the `reason` on each flagged file. For example, `no-front-matter` may indicate a document outside the collection, `absent` means the chosen field is missing, and `duplicate-key` means the document repeats a key. A `present` ID can still collide with an unreadable file. `empty` means no files matched. Unsafe traversal stops without a report.

The same operation is available as `inspectIdentities(root, { directory, extension, identity })` from `vite-plugin-auxiliary/files`. Use an absolute root and a project-relative directory. The scan does not load site code, consult declarations or assign IDs. Check declared relationships separately with `aux refs`.

## Start a page, collection or entry

Run `aux init` from the site root before starting or resuming setup. It leaves project files alone. Use `aux init --json --actor agent` for the exact paths checked, suggested steps and a sample binding when no setup or site clues are found. If any paths are unknown, the command omits the binding and exits 1 with the report on stdout. The same read is available as `inspectSetup(root)` from `vite-plugin-auxiliary/files` for an absolute root. The CLI adds guidance to that report.

Coverage is always partial. `found` and `absent` describe common paths. `mentions` flags literal package names in package.json and standard Vite configs, even in comments. `unknown` includes linked paths, unreadable inputs and configs or package files over 256 KiB. No config runs. Follow imports and check the actual bindings. Use `aux doctor` to validate declared links and media. A site with neither declaration can still use Auxiliary.

Setup is idempotent. Reuse existing files, IDs and bindings. If the requested setup works, stop. For new content use `aux help add` to see the three creation commands.

```sh
aux add page about
aux add collection projects
```

Each command previews the files and prints how to apply that preview. Review the paths and contents first. Use the returned `nextRevision` with `--if-next` and declare `--actor person` for manual work or `--actor agent` for automation. A fresh preview skips identical files. If the set of missing files changes after preview, apply stops. A different file stops setup. If setup is interrupted, check the paths and preview again. Writes are exclusive, one file at a time.

The page starts as `content/pages/about.json`. Add its suggested binding to `pages` and render the fields on your own route. The collection starts with an empty `content/projects/`, a Markdown template and a JSON declaration. Keep `content/` and `auxiliary/` outside publicly served directories. Connect the declaration to the same plugin instance in your Vite config.

```ts
import { auxiliary } from 'vite-plugin-auxiliary'
import { draftCollection } from 'vite-plugin-auxiliary/files'
import definition from './auxiliary/collections/projects.json' with { type: 'json' }

auxiliary({
  admin: true,
  pages: {
    '/about': { file: 'content/pages/about.json', fields: ['title', 'intro'], editor: { fields: ['title', 'intro'] } },
  },
  collections: { projects: draftCollection('projects', definition) },
})
```

The `/files` export is for Node. When type-checking the Vite config with TypeScript's `moduleResolution: "bundler"`, include `"node"` in `customConditions` for that config. Keep this import out of browser code.

Now preview one entry. Use the collection's exact key. Take both variables from the same preview.

```sh
aux add entry projects --json
aux add entry projects --actor person --id "$id" --if-next "$nextRevision"
```

This creates one private Markdown file from the template with a permanent UUID. Check the returned path before retrying a write. Restart a running Vite server after adding an entry on disk. In admin, open the collection to edit the draft.

This starter uses `id`, `state: draft` and a list of field names. Customize the fields and template together. A private draft needs no URL. [Decide which entries get pages](#map-the-content) before changing publication. The optional third argument to `draftCollection` supplies the site's route function for non-drafts. The CLI reads the declaration without executing Vite, so check the site's actual binding and visitor output separately. For other file layouts or publication rules, use the [custom collection setup](#create-and-duplicate-entries) and edit files directly.

## Map the content

For a site with repeated content, follow one item from a listing to its source before choosing a configuration. A portfolio is a useful example.

- **Page** — The Work page owns its introduction and layout.
- **Collection** — Projects brings together all the project entries, including drafts.
- **Entry** — One project owns its title and write-up. It can have a public address of its own.

Work and Home show different views of Projects. Work lists published projects by date. Home features three in a chosen order and can also list recent posts.

Use the site's own names and fields for each kind of entry. A project, a short update and an interactive experiment can have different layouts. Check whether each needs a public page, appears only inside a listing or stays private. Choose the registration that fits the source.

- For individually mapped files, reuse the site's `pages` registrations. An entry with its own route can be edited through that route.
- For a directory of entries with permanent IDs, consider [`collections`](#link-to-an-item-that-can-move). Check every matching file in the directory and its subdirectories. The site supplies the route and decides which private entries are editable drafts.

Register each file once. Admin puts individually registered pages under **Pages** and groups collection entries by collection name. **Pages** shows the front page (`/`) first, then the remaining pages in configuration order. Adding an entry to a listing leaves its admin location unchanged.

Ask which projects should open a page of their own. It can be all, some or none. A project can start as a card in Work and get a case study later. Keep its file and ID. Check incoming links and decide where the old address should lead if you retire a page.

To show published projects without creating detail pages, use the starter's third argument in the site's Vite config. Enable `admin: true` so editors can open entries without a page.

```ts
const projects = draftCollection('projects', definition, ({ data }) =>
  data.state === 'published' ? 'list' : null
)
```

The site decides per entry. Return `null` for private content, `'list'` for public content without a page, or a real path for an entry with a page. For a mix, replace `'list'` above with `projectPaths.get(id) ?? 'list'`, taking `id` alongside `data` and using the site's map of actual pages. Restart Vite after changing the rule. The site still handles old URLs.

In your site, read public entries by permanent ID. Use the optional path only when rendering a link.

```js
import entries from 'virtual:aux/entries'
import links from 'virtual:aux/links'

const cards = Array.from(entries.projects, ([id, project]) => ({
  id, title: project.title, href: links.projects.get(id),
}))
```

Each collection is a `Map` of public IDs to the fields you exposed. Choose order and membership in the site. Only entries with actual pages appear in `virtual:aux/pages` and `virtual:aux/links`. An internal Markdown link to an entry that loses its page keeps its words until a destination returns. Check the visitor build for private data, especially if the site imports whole files directly.

### Decide what needs a control

Ask what else should change when someone edits a value. A title used everywhere belongs on the entry. A switch to hide the featured grid on Home belongs on Home. A default used across the site can live in [shared settings](#edit-settings-from-several-pages). A field stores the choice. A control lets the editor change it.

The site decides which entries can appear and how to render them. If Home always shows the four newest updates, the site can do that in code. Add a control when an editor needs to make a choice. Use a multi-pick to choose a subset or the [collection accordion](#collection-accordion) to arrange and edit eligible entries in place. Keep manual order as stable IDs on the listing page. For automatic order, use the same rule in the editor and on the public site.

## Site administration

When a page has an editable heading, declare its existing `title` field and use that value in the site template and [title format](#add-a-shared-setting). Pages and search show saved titles beside the path. The sheet follows the current draft. For an untitled fixed page the editor makes the path readable, so `/field-notes` appears as **Field notes**. The editor calls `/` **Front page** and keeps its headline searchable. Changing a title leaves fixed paths and link labels alone.

Set `admin: true` alongside `pages` to reserve `/admin` during development, or use a custom path such as `admin: '/desk'`. Only enable it on an unused path. The plugin checks fixed pages, collection routes and files at startup. Check client routes and custom middleware yourself. The editor currently requires Vite base `/`. Keep the development server private.

Set `publicOrigin: 'https://example.org'` alongside `admin` to offer **Open on example.org** in the footer’s **Entry actions** (⋯) menu. Use an HTTP or HTTPS origin without a path, credentials, query or fragment. The link opens the saved public route in a new tab. Drafts, Trash and records without a public page have no link. The destination reflects the last deployment, so a newly published page may still be missing.

A collection can expose selected records with no public page. For example, declare `routeFields: ['slug', 'publication']`, return a path or `'list'` only for published records, and add `draft: ({ data }) => data.publication === 'draft'`. Return false from this predicate for public entries. With publication controls enabled it must agree with the state on every entry. It receives the permanent ID and the same read-only metadata as the route function. Return false for trashed and other hidden records. Each editable record still needs editor fields. An editable `title` supplies the list label when present.

- The horizontal bar lists Pages, collections and shared records. Give shared records the same `menu`, such as `menu: 'Components'`, to group them in one submenu. On a narrow screen, swipe to reveal more sections. Collection badges count their editable items. The **Media** count excludes saved Trash. **Unsaved** counts records with edits in this browser. Open one row at a time and choose its title again to collapse it.
- Choose **Unsaved** in the editor footer to compare this file. **Discard** in the editor or the review asks for confirmation and names the file. Confirming clears only this draft and its browser recovery copy. Closing the review keeps your edits. **Unified** shows changes by field. **Patch** numbers lines within each changed field. In admin, open **Unsaved → Review changes** to work through available edits. **Save and continue** writes just the displayed file, then opens the next review. Edits in another tab and captions awaiting **Apply** still need attention separately.
- In the page editor, **Auxiliary** opens the current record in admin. Choose **Find content** or press Ctrl K or ⌘ K in either view. Search by title, path, section, Draft or Unsaved changes. Use the arrow keys and Enter to open a result. Search uses the site's editable pages, collection routes and shared records. It works without a router or a separate menu configuration. In the sheet, search stays inside the panel. Selecting a page follows its registered path and keeps the editor open. Shared records open over the current page. Items without a public route or sheet editor open in admin. Searching from admin keeps you there. Escape cancels. In formatted text, the link shortcut takes priority.
- **Inbox** appears with a media library and `photoImport`. Choose or drop one supported image to review it in the tab. Cancel leaves the files alone. **Add image** uses the existing library import. The library itself still imports drops immediately. Inbox has no persistent queue or private storage.
- **Draft** is saved publication state. The dot marks unsaved changes in this browser. Saving changes never publishes a Draft. A caption, alt text or view awaiting Apply stays in the tab’s session storage. Apply moves those edits into the owning record. Save writes the file.
- Link to a fixed page with `?aux_page=%2Fjournal`, a shared record with `?aux_record=site` or a collection item with `?aux_collection=stories&aux_id=outer-harbor`. A particular use also needs `aux_focus`, `aux_use` and `aux_ref`. Keep file paths and unsaved content out of links.
- A direct visit loads a development document without running the site app. A site with a client router can register the same development path and handle `auxiliary:navigate` when `detail.adminUrl` is present. Honor `detail.replace`, carry `detail.origin` as `history.state.auxOrigin`, guard changes of record and section (including `aux_section`) within admin and report only accepted locations. Otherwise allow document navigation. Existing routes must keep their own search keys and fragments.

## Link to an item that can move

Suppose `content/guide.json` contains `{"featured":"bird-17"}`. Keep that ID in the front matter of a bird’s file. Its slug and filename can change independently. Register the files in the Vite config.

```ts
import { auxiliary } from 'vite-plugin-auxiliary'

export default {
  plugins: [
    auxiliary({
      pages: { '/': { file: 'content/guide.json', fields: ['featured'] } },
      collections: {
        birds: {
          directory: 'content/birds',
          extension: '.mdx',
          routeFields: ['slug', 'published'],
          route: ({ data }) => data.published === true ? '/birds/' + data.slug : null,
          fields: ['name'],
          editor: { field: 'name' },
        },
      },
    }),
  ],
}
```

For example, `content/birds/swift.mdx` can start with this header.

```md
---
id: bird-17
slug: swift
published: true
name: Swift
---
```

Resolve the required link in site code. The site still decides how to render the page and what to do if a link is missing.

```js
import links from 'virtual:aux/links'
import pages from 'virtual:aux/pages'

const route = links.birds.get(pages['/'].featured)
if (!route) throw Error('Check featured in content/guide.json')
const name = pages[route].name
```

- Use `pages: {}` if there are no fixed pages. The directory includes subdirectories. Choose one extension per collection, `.json`, `.md` or `.mdx`. Keep links to other files or directories out of this tree. MDX exposes only YAML front matter. The site handles its body.
- Each file needs a permanent string ID. Set `identity` to use an existing key other than `id`. Never reuse an ID within that collection, even after deletion. Duplicate IDs block loading and collection saves, including duplicates in unpublished files.
- Keep `route` deterministic. It receives the ID, Vite-root-relative `file` and the declared `routeFields` in `data`. Use existing strings and booleans. Return a unique path such as `/birds/swift`, `'list'` to include it without a page or `null` to leave it out of public maps. A private entry stays out of the editor unless the site opts it into admin. Identity and route inputs are read-only in the browser.
- All included IDs and routes in `virtual:aux/links` are public. Only the listed `fields` enter `virtual:aux/pages` and `virtual:aux/entries`. Keep secrets elsewhere. Vite can serve source files during development.
- Restart Vite after changing a file’s location, route or collection membership directly on disk. Drafts follow the ID within the same checkout, collection, browser profile and origin. Review conflicts before saving. Before moving a file that used a fixed page, copy any needed text from **Earlier edits at this file path**. The editor cannot establish which ID owns a path-only draft.

### Link fields

Use a link field for an address or an ordered list of labelled links. Leave other text fields and lists as they are.

```ts
fields: {
  website: { type: 'link', label: 'Website' },
  links: { type: 'link', many: true, label: 'Links' },
},
```

A single link stores a string. An optional empty link reads as `''`. Markdown and MDX front matter can also hold an ordered array of `{ label?, href }` with `many: true`. JSON supports single links. Keep custom row shapes on ordinary lists. Unknown row keys prevent rewriting the list.

Choose **Add link** or click a link to edit it. Search the [public destinations](#internal-links-in-markdown) or paste a literal address. Choose a result to follow its identity. Use **Add anchor** to link to a section. Existing anchors appear automatically and can be edited or removed. A result with a fixed anchor already identifies a specific element. For a bare domain such as `cnn.com`, the editor offers `https://cnn.com`. It omits HTTP and HTTPS from suggested labels. Change the label independently. Confirm to update the draft, then save the record. Cancel leaves it untouched. The × on a row removes that row.

Render the projected URL in the site. Skip empty URLs. Missing and private destinations keep their saved reference and return an empty URL in preview and public data. A required link checks the stored address. When the project uses `auxiliary.refs.json`, [declare link fields](#where-an-entry-is-used) there too, including read-only ones.

### Internal links in Markdown

Add `inlineLinks` beside `pages` and `collections`. In this example the site offers every public bird, a page and a map on that page.

```ts
inlineLinks: {
  birds: true,
  guide: [
    { id: 'parks', label: 'Parks', href: '/parks/' },
    { id: 'wetlands', label: 'Wetlands map', href: '/parks/#west' },
  ],
},
```

In an editable Markdown paragraph or quote, select words and choose **Link** or press ⌘ K or Ctrl K. When the site offers destinations, search by title, group or path and choose a result to link by stable ID. To keep an exact address, type an HTTP or HTTPS URL, a `mailto:` or `tel:` link, a local path or a fragment and choose **Use this URL**. Enter accepts the highlighted option. **Change link** reopens the picker. **Remove link** keeps the words and formatting. Without site destinations, enter an address and choose **Apply link**.

To select a section in prose, search for a title followed by `#section` and choose the matching result. A choice such as `/_ref/birds/bird-17#song` follows a route change and keeps the anchor.

The file holds `[a swift](/_ref/birds/bird-17)` or `[our map](/_ref/guide/wetlands)`. Keep the group and ID stable. Encode the ID as one URL segment, including spaces, slashes and parentheses. Collection choices use the public route map and show the editable title when available, otherwise the ID. For a page or element, give it a unique ID in a separate group and keep its local path and optional fragment current. Use letters A–Z or a–z, digits, hyphens and underscores in each path segment and fragment. The site must render the element with the matching HTML ID. Auxiliary does not inspect the DOM or create routes.

Render the projected `.md` body from `virtual:aux/pages`, `virtual:aux/entries` or `virtual:aux/records`, including any Markdown segments between media. Only visitor copies of affected blocks are reformatted. Missing or private targets leave the formatted words in place. The editor refuses newly added unavailable destinations on save, including in hidden blocks. It retains existing references so they can work again. Direct edits and the CLI do not load this map. Restart Vite after moving a file or changing routes on disk, then check the site build.

Reserve `/_ref` for this option. Use inline CommonMark links. Malformed reserved destinations, reserved image sources and reserved reference definitions fail the build. Keep the reserved path out of raw HTML, including comments. Code examples stay literal. If the site extends CommonMark, test blocks containing internal links before opting in. Footnotes or task checkboxes in the same block can render as literal text. This option leaves MDX bodies and JSON to the site.

### Create and duplicate entries

With admin enabled, add `draftTemplate: 'content/templates/bird.md'` to an editable collection. The template is a real file relative to the Vite root. Give it the same extension, an example string ID, every route field and valid starting values for the editor. Keep it outside collection directories and image declarations. Keep both drafts and templates out of the public directory and any visitor imports.

For example, with `routeFields: ['slug', 'published']`, use `route: ({ data }) => data.published ? '/birds/' + data.slug : null` and `draft: ({ data }) => data.published === false`. A Markdown template for a title and body could contain

```md
---
id: template
slug: ""
published: false
title: Untitled
---
```

Open the collection tab and choose **New entry**. To copy an existing entry, save or discard any pending changes first, then choose **Entry actions → Duplicate entry** in the footer. Each action immediately creates one private file at the top of the collection directory and opens it. The new UUID supplies both the permanent ID and the filename stem. Duplication copies the saved source, resetting only the ID and the declared route fields. Review other copied metadata, including dates and references. **Save** updates the draft. The site controls publication.

If Auxiliary reports that the draft was written but the collection changed, check the collection directory and restart Vite. Look for the new entry before creating another copy.

For Markdown entries with media, `auxiliary.images.json` accepts a directory key such as `"content/birds/**/*.md": "cover"` under `placements` and `"content/birds/**/*.md": "body"` under `collections`. The directory must exist. Each rule covers every Markdown file in that directory and its subdirectories. Use one matching declaration per file in each map. A directory rule discovers the files present during a scan. Name a file explicitly instead when a missing file should be reported. Check that the template’s picture is registered. If the collection also supplies reference targets, its reference publication rule must exclude drafts.

## Publish and unpublish entries

**Save** writes edits in the current state. To offer **Publish** and **Unpublish**, enable admin and give the collection editable fields. Use an exact text state in the matching [reference declaration](#where-an-entry-is-used). For example, a collection named `birds` with `"published": { "field": "state", "equals": "public" }` on the `birds` target can use these options.

```ts
publication: { draft: 'private' },
routeFields: ['state'],
route: ({ id, data }) => data.state === 'public' ? '/birds/' + id : null,
draft: ({ data }) => data.state === 'private',
```

Here the site uses IDs suitable for URL segments. Choose your own route rule. Use distinct state names, leave the state out of `fields` and start the template in the draft state. Keep the directory out of `public`. Supply the same publication and route rules for development and builds. Collections without these controls can continue using boolean flags or other site rules.

On a saved draft, **Publish** replaces **Save** in the footer. Editing brings back **Save**. Publishing requires a separate confirmation. Open **Entry actions** (⋯) in the footer to **Unpublish**. Choose **Appears in** to review saved references. An incomplete check stops the change. Replace a required use before unpublishing. The action changes only the state in the local file. It leaves remembered positions, selections and internal link text intact. Publishing again can bring those uses back. Build and deploy separately.

To offer **Move to trash**, use `publication: { draft: 'private', trash: 'archived' }` with the same example. A third distinct value keeps the entry in its original file. Only the exact public state gets a path, returns `'list'` or appears in the site's pickers. Return false from `draft` for the trash state. Auxiliary checks these rules against the registered routes and draft predicate. Check the site's own lists and pickers too.

Choose **Entry actions → Move to trash** for a saved draft or published entry. This removes the entry from public data and takes down its page if it has one. Replace any required uses first. Its ID stays reserved and its media stays in use. In **Trash**, choose **Restore as Draft** to edit it again. Repair incomplete reference checks before either action. Recovery copies stay in the browser that holds them. If another browser moves an entry while you're typing, keep the tab open and restore the entry before saving. There is no permanent delete.

With Vite, accept updates for each imported `virtual:aux/entries`, `virtual:aux/pages`, `virtual:aux/links` and `virtual:aux/records` module to update open views. A host without accepting importers or with a fixed client route table may need a fresh visit. Restart Vite after changing membership or routes by hand. If a change could not be confirmed, check the file and restart before retrying.

## Edit structured JSON with a site panel

This experimental option is for one shared JSON object with its own controls. Register the trusted module in the site's Vite configuration. Keep the module out of visitor imports. For example, a lighting editor could use this record inside the development `records` map.

```ts
lighting: {
  file: 'content/lighting.json',
  label: 'Lighting',
  fields: ['document'],
  editor: { field: 'document' },
  panel: {
    module: 'src/editor/Lighting.tsx',
    project(input: unknown) {
      if (!input || typeof input !== 'object' || !('intensity' in input) ||
          typeof input.intensity !== 'number' || !(input.intensity >= 0 && input.intensity <= 100))
        throw Error('Expected a light intensity from 0 to 100')
      return { intensity: input.intensity }
    },
  },
},
```

The module default-exports a React component. Its controls use the editor's React runtime. Group adjacent actions in a `<div className="button-group">` so they use the editor’s spacing and alignment. Keep styles scoped to the panel. Use a single bundled module without asset imports. Reload after changing the module.

```tsx
import type { PanelProps } from 'vite-plugin-auxiliary/panel'

export default function Lighting({ ui: { Slider }, value, onChange }: PanelProps) {
  if (!value || typeof value !== 'object' || !('intensity' in value) ||
      typeof value.intensity !== 'number') return <p>Check the lighting settings</p>
  return <Slider label="Intensity" min={0} max={100} step={1} unit="%"
    value={value.intensity} onChange={intensity => onChange({ intensity })} />
}
```

- The site validates the full object and returns only the editable public keys in a consistent order. Keep nesting, values, object IDs and array order intact. No filtering, renaming or defaults. Sort the keys of any map that gains and loses keys, such as amounts by year, so clearing and setting one again still matches the file. Omit private keys and settings the panel should leave alone. Arrays of objects need unique stable string `id` values. Rows move within one array. Removing a row removes its contents, including any extra properties.
- Call `onChange` with the complete projected model. Auxiliary preserves other source ranges and unexposed properties on retained rows. The model is one draft and conflict unit. Keep the encoded save request under 64 KiB. Direct file edits still work. The CLI does not load the site projection.
- In development the record's `document` is a JSON string. Decode, narrow and pass it to the live renderer. Keep production independent by registering the record only during serve and projecting the saved file in your build. A production record would expose its projection in the shared records module.
- Add `pick: { from: 'components', id: 'lamp' }` inside `panel` to put an Edit Lighting pencil in a matching single pick. The shared record also appears in search. Save and Discard belong to Auxiliary.
- Use `ui.Sortable` for collapsed rows and pass its grip through unchanged. Use `ui.Section` for collapsible fields. See the installed `PanelProps` declaration for all controls.

## Edit settings from several pages

In a site with a `pages` map, add a `records` map alongside it. Each record has a label, a file, a list of public fields and an optional editor. For example, `records: { site: { label: 'Site settings', file: 'content/site.json', fields: ['footerLabel'], editor: { fields: ['footerLabel'] } } }`. Register each file once.

Import `records` from `virtual:aux/records` and use `records.site.footerLabel` in the site. Open **Site settings** in admin, use **Find content** in the sheet, or add `aux_record=site` to the development URL. Without admin, the toolbar opens a single shared record directly or lists several under **Shared settings**. The record has one browser draft across pages and no public route.

### Group context and image previews

A labeled group is collapsible by default. For a plain heading above visible controls, add `{ label: 'Body', collapsible: false, fields: ['body'] }` to `editor.fields`. The heading keeps Copy context and the unsaved indicator. To place controls together without a heading, list them directly in `editor.fields`.

Add `contextFiles` to an editor group to point an agent to the implementation. For example, a Navigation group can name its menu component. Use distinct, existing files relative to the Vite root. **Copy context** includes these names alongside the edited file, fields and unsaved flag. The file contents stay in the project.

A group can also show a PNG from the site's development server. The two options work independently.

```ts
{
  label: 'Sharing',
  collapsible: false,
  fields: ['template'],
  contextFiles: ['src/sharing/design.ts', 'src/sharing/rules.ts'],
  preview: { path: '/render/sharing', fields: ['title', 'template'] },
}
```

The inline preview sends the current title and template to the site's endpoint when the form opens and when either value changes, including unsaved edits. Use editable keys from that record. Choose either `preview` or the placement `card` below. Use a same-origin path such as `/render/sharing` with no query or redirects.

The site must provide a read-only development handler. Accept an application/json POST with `X-Auxiliary: editor`, check the origin and local connection, limit the body size, validate the exact fields and return an uncached `image/png`. Never log draft values. Use the same renderer for public pages at build time and keep private drafts out of the output.

### Generate sharing cards

Auxiliary supplies the editor, field bindings and preview request. The site supplies the design, renderer and Open Graph tags. Installing the plugin or running `aux init` does not install Sharp, create an endpoint or generate images. If the site already has a card generator, use it for the preview and build. For a single image and description, the [placement card](#add-a-shared-setting) needs no rendering endpoint.

For a static site, start with a Node module such as `src/sharing/design.mjs`. Reuse the site's Sharp installation or run `pnpm add -D sharp` (tested with 0.35.6). This example takes an approved image buffer and a headline. Use a font available in both development and deployment.

```js
import sharp from 'sharp'

export async function renderCard(image, title) {
  const label = Array.from(title.trim() || 'Untitled').slice(0, 100).join('')
    .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
  const headline = await sharp({ text: {
    text: '<span foreground="white">' + label + '</span>',
    font: 'Sans Bold 64', width: 1080, wrap: 'word-char', rgba: true,
  } }).resize({ height: 190, withoutEnlargement: true }).png().toBuffer()
  const art = await sharp(image).resize(1200, 330, { fit: 'cover' }).png().toBuffer()
  return sharp({ create: { width: 1200, height: 630, channels: 3, background: '#13333a' } })
    .composite([{ input: art, top: 0, left: 0 }, { input: headline, top: 385, left: 60 }])
    .png().toBuffer()
}
```

1. **Choose the design.** Use an entry override, then the saved template on its owning section, then the site default. Give the entry an explicit way to return to inheritance. Featuring it on another page should leave its own card alone.
2. **Preview.** In the [development handler](#group-context-and-image-previews), choose the renderer from a fixed set of templates. Resolve an approved image on the server. Return the PNG bytes from `renderCard(image, title)`. Keep draft previews in memory.
3. **Build.** For each public URL, call the same renderer with saved values. Write the PNG into the static output and put its absolute public URL in the initial HTML as `og:image`. Include `og:title`, `og:description`, `og:type` and `og:url`. Skip drafts, Trash and entries without a URL. An entry shown only on a listing can contribute to the listing's card.
4. **Verify.** Change a headline and check the preview before saving. Build after saving, inspect the initial HTML and compare its PNG with the saved preview. Check for private cards in the output as well as in the tags. For sites with long cache lifetimes, keep image versioning consistent across prerendering and client navigation.

The CLI's `aux set --dry-run` previews a file edit. Rendering the image is part of the site's preview and build.

### Add a shared setting

Put shared values in a site-owned file. For example, start with a site name, title format and description. Use the site name for `{site}` and the page heading for `{title}` in your renderer. Use inline headings to keep related settings and their previews visible. All fields in the record save together.

To choose a social image from the library, declare `"content/site.json": "socialImage"` under `placements` in `auxiliary.images.json`. Store a catalog ID in `socialImage` and start `socialImageCrop`, `socialImageFocus` and `socialImageBase` as empty strings. Include the following groups in `records.site.editor.fields` and list their keys in the record's development fields.

```ts
[
  {
    label: 'Site name and titles',
    collapsible: false,
    fields: [{ key: 'siteName', width: 'half' }, { key: 'titleFormat', width: 'half' }],
  },
  {
    label: 'Open Graph',
    collapsible: false,
    card: { image: 'socialImage', description: 'description', title: 'siteName' },
    fields: ['description', 'socialImage', 'socialImageCrop', 'socialImageFocus', 'socialImageBase'],
  },
]
```

The preview uses this draft's image, description and optional title from the same record. The picker uses saved library folders and omits recordings and live components. The host chooses how to produce the final image. For a 1200 × 630 image, `previewFrame(asset, { crop, focal }, 1200 / 630)` from `vite-plugin-auxiliary/media` returns the normalized edges used in the preview. Use the library frame when the placement has none. Keep Base fingerprints, folder names and editorial titles out of the visitor build.

From the Vite root, check the existing value and preview a change.

```sh
node_modules/.bin/aux inspect content/site.json socialImage --actor agent --json
node_modules/.bin/aux set content/site.json socialImage Coast --dry-run --actor agent --json
```

For a write, use the [revision flags](CLI.md) from the preview. The CLI edits existing values. Define new keys and controls in the site files and check the rendered metadata in the build.

## Describe the fields

`fields` is a list of names, or a description of each field: `text`, `switch`, `choice`, `list`, [`link`](#link-fields), `pick` and `markdown`, with `required` and `edit: false`. A described Markdown file may leave an optional key out of its front matter, hold text of several lines and hold lists. A JSON file takes descriptions of text, switches, choices, single links and picks for keys it already has. A `many` pick stores an array of strings. A list of names works as before, and `PageOptions` and `CollectionOptions` still type it. The described forms are `DescribedPageOptions` and `DescribedCollectionOptions`. Every described field is editable unless it says `edit: false`, and `editor.fields` arranges the controls. Put labels, options and `blocks` in the description. See the [site skill](skills/auxiliary/SKILL.md#choose-a-path) for examples of choosing a field and checking the saved file.

For an optional `choice`, set `{ key: 'shape', emptyLabel: 'Original' }` in `editor.fields` to name the site's default. Selecting it clears the choice. The template supplies the fallback for an empty value. Omit `emptyLabel` to show **None**.

Use `{ key: 'size', disabledWhen: { field: 'layout', equals: 'Full row' } }` to disable an optional choice while another choice determines the layout. Use `equals: ''` for an empty optional single pick. The editor keeps the value when disabled. The site decides when to apply it.

For one featured entry, use a single `pick`. Return stable IDs and labels from the source, with an optional `poster` for a small thumbnail. The editor shows a searchable list with full titles and marks the current entry. If any entry has a poster, **List** and **Grid** switch the layout without changing the search or selection. A source that supplies `image` or a media `kind` uses the media grid.

For a component with [light and dark posters](#light-and-dark-media), return its primary thumbnail as `poster` and forward `alternate` from the catalog. For example, return `{ id, label, poster: thumbnail, alternate }` from the source mapping. Omit `image` on these items. The contrast button previews the other appearance without changing the saved ID.

### Inline formatting

For an introduction, deck or pull quote that needs emphasis or a link, describe one paragraph on the record that owns it. The field stays a string in JSON, Markdown front matter, previews and public data.

```ts
fields: {
  intro: { type: 'text', label: 'Introduction', format: 'inline' },
}
```

Select words to apply **bold**, *italic* or a link. The keyboard shortcuts are Cmd/Ctrl+B, I and K. The editor wraps the line on screen. Enter leaves the paragraph intact. A file can contain ordinary Markdown such as `Take the *last* [ferry](/boats/).`. Opening it or undoing to the original leaves the source intact. A real edit can change equivalent Markdown spellings within that paragraph.

In React, render the field with the optional `Text` component. It supplies inline text, `strong`, `em` and `a`. The site supplies the surrounding element and CSS.

```jsx
import { Text } from 'vite-plugin-auxiliary/react'
import { plainText } from 'vite-plugin-auxiliary/text'

const introduction = <p><Text value={story.intro} /></p>
const card = <a href={path}><Text value={story.intro} links={false} /></a>
const description = plainText(story.intro)
```

Inside a card that is already a link, `links={false}` keeps the link words and emphasis. For other frameworks, `parseInline(value)` from `vite-plugin-auxiliary/text` returns an array of `text` nodes with a `value`, `strong` and `emphasis` nodes with `children`, and `link` nodes with a `url` and `children`. Render values as text. Use `plainText` for descriptions, search and accessibility labels.

- Literal destinations include HTTP(S), `mailto:`, `tel:`, paths starting with a single slash and local fragments. These addresses stay fixed when a route changes. Use [link fields](#link-fields) or [article links](#internal-links-in-markdown) for destinations that follow a record. The toolbar rejects reserved `/_ref` addresses. File and CLI edits still write ordinary public strings. For an otherwise supported link with a reserved or unsafe destination, the reader displays its words without an anchor. Never put private data in a public field.
- Check all existing values and consumers before opting in. Plain text, including `wrap` or `long` by itself, keeps its old meaning. Multiple lines, block syntax, raw HTML and other unsupported Markdown stay editable as source and display literally. A multiline paste opens the source field. The usual one-line validation applies unless the field also allows `long: true`. For several paragraphs, see below.

### Several paragraphs in one text field

For an introduction with emphasis and links across several paragraphs, keep a single string. Set `{ type: 'text', long: true, format: 'paragraphs' }`. Enter starts a new paragraph. Each blank line separator (`\n\n`) divides the text into paragraphs. Unsupported syntax or a single line break within a paragraph opens the whole field as source. Use a Markdown body for headings, lists or media.

In React, place `<Text value={page.intro} format="paragraphs" />` inside a `div`. It supplies the `p` elements. Style their spacing and links in the site. Other renderers can use `parseParagraphs(value)` from `vite-plugin-auxiliary/text`. It returns an array of inline node arrays. Use `plainText(value, 'paragraphs')` for descriptions.

### Native date and color pickers

Use `input: 'date'` for a calendar day stored as `YYYY-MM-DD`. Use `input: 'color'` for a solid color. Select the square swatch to open the browser picker or type a value in the field. Typed colors keep their original spelling. When you change a color with the swatch, an HSL or HSLA field stays in HSL. Other fields receive six-digit hex.

Use `colorHex(value)` from `vite-plugin-auxiliary/theme` to match the swatch in templates and server rendering. It returns lowercase `#rrggbb` for `#RGB`, `#RRGGBB` and opaque HSL such as `hsl(210 50% 40%)` or `hsl(210deg, 50%, 40%)`. Hue wraps in degrees. Saturation and lightness clamp to 0–100%. The field accepts bare saturation and lightness as percentages and reads fully opaque `hsla()`. Use the helper before applying this shorthand to CSS. Empty, partial, translucent and unsupported colors return `undefined`. The site chooses the fallback. Opening the picker or switching modes leaves the file and draft alone. The format selector inside the browser’s native picker only changes its own display. To use HSL, type an HSL value in the editor’s text field first.

Start with a single field for all themes, even on a site with dark mode. For example, describe `background: { type: 'text', label: 'Background' }` and add `{ key: 'background', input: 'color' }` to `editor.fields`. A separate dark color is optional.

This example uses one text color across themes and two independent background colors.

```ts
fields: {
  date: { type: 'text', label: 'Event date' },
  ink: { type: 'text', label: 'Text color' },
  panel: { type: 'text', label: 'Background · Light' },
  panelDark: { type: 'text', label: 'Background · Dark' },
},
editor: {
  fields: [
    { key: 'date', input: 'date' },
    { key: 'ink', input: 'color' },
    { key: 'panel', input: 'color', dark: 'panelDark' },
    { key: 'panelDark', input: 'color' },
  ],
},
```

For a pair, name the next color field in `dark`. Describe both as editable text, with distinct labels, in the same group and at the same width. The contrast button inside the field switches the active color. One dot by the label marks unsaved edits to either color. Each key keeps its own value. Both appear together if either needs attention.

Optional dates have a clear button beside the calendar. The calendar stays available when a date is set.

An empty optional color shows *Default* and a slashed swatch. To clear an override, use the × inside the field or erase the text, then save. In a pair this clears only the active color. An empty value means no override. The site can omit the inline style so its stylesheet applies, supply a default, or fall back from an empty dark field to the shared color. For example, `colorHex(entry.ink) ?? defaultInk` uses the site’s default ink while the field is empty or incomplete. Keep the fallback in the template so future design changes reach entries with no override. Check contrast against the actual background in both themes.

## Collection accordion

Use the [gallery starter](skills/auxiliary/templates/collection/README.md) to add editable, reorderable rows in the sheet and full-screen admin. An entry can have a poster image or just a title. The grip sits beside the chevron in Manual. Open the row to edit its file. Collapse it to drag again, or use ↑ and ↓ on the grip.

Choose **Unsaved** in the open row to review that entry’s changes. You can save or discard them from the comparison. **Save entry** writes that entry. **Save page** writes the list.

**Site-sorted entries.** When a page always shows the entries in source order, use `editor: { fields: ['title', 'intro'], collection: 'stories' }` on that page in `pages`. Return the entries in display order from `sources.stories` with the IDs, labels and edit paths described below. The **Collection** section opens each original entry inline. The site controls membership and order. The page needs no ID array, selector or drag handles. **Save entry** refreshes the list and keeps page edits separate.

For a few hero slides or marketing widgets, start with a single array of stable IDs in the page file, such as `"heroIds": []`. Declare the field and the editor control on that page.

```js
fields: { heroIds: { type: 'pick', from: 'slides', many: true, label: 'Hero' } },
editor: { fields: [{ key: 'heroIds', orderBy: 'manual' }] },
```

The `slides` source returns the eligible items in their initial order. Give each a stable `id`, a `label` and optionally a `poster` (root-relative or HTTP(S) still) and an `editPage` pointing to another registered page. With admin enabled, use `editPage: ':projects:' + id` for a public entry in Projects, with or without a page. Omit the poster for a text row. A regular picker uses `image` for its library thumbnail. The manual control needs no menu or date field.

By default, render saved IDs that are still eligible, then append new entries in source order. The editor preserves unavailable IDs in the file. Reuse that array wherever the same sequence belongs. Give a second listing its own array when editors should be able to arrange it independently.

**Choose which entries appear.** Use `{ key: 'heroIds', orderBy: 'manual', curated: true }` to let an editor search, add and remove existing entries. Render only eligible IDs in the saved array. An empty array shows nothing. With an automatic order, filter the site’s sequence to those IDs. Collapse an open row to change the selection. **Save page** writes the selection. Removing a row leaves the entry and its other uses intact.

**Optional automatic order.** Add a choice such as `order` to the page and use `orderBy: { field: 'order', manual: 'Manual' }`. For each other choice, have the source return its sequence of IDs alongside the entries, for example `{ items, orders: { 'Title A–Z': ['b', 'a'] } }`. Each sequence includes every current ID once. Compute it with the same site function that renders the public list. The [example](skills/auxiliary/templates/collection/gallery.mjs) uses publication date and title. Keep searchable tables and large, dynamic datasets in the site's own component.

The editor offers automatic choices only when the source supplies their sequences. Save checks the selected sequence again. For a list that includes every eligible entry, choosing Manual with an empty array starts from the visible order. Switch back without moving or saving anything and the list stays empty. Once you arrange the rows or save Manual, switching back to Manual restores your arrangement.

In the sheet, listen for `auxiliary:preview` with the listing in `detail.parentPage`, the entry in `detail.page` and its edits in `detail.values`. Empty values clear that preview. To keep the page and sheet in sync, sort the saved entries first, then preview edits on the matching card. **Save entry** refreshes the automatic order.

## Expand a list

Give a list more room by setting `expandable: true` in the editor layout. For example, on a Markdown page with a list of links in its front matter, use these options.

```js
fields: {
  links: { type: 'link', many: true, label: 'Links' },
},
editor: { fields: [{ key: 'links', expandable: true }] },
```

**Expand** opens the current rows full screen. **Done** or Escape returns to the form with the changes intact. Use **Save** there to write the file. The Save shortcut is inactive while the list is expanded. The option applies to ordinary lists in Markdown and MDX front matter. Multiline text already has its own Expand button. Picks, media and custom panels do not take this option.

## Group fields in the editor

Keep the site's existing `file` and public `fields`. For a page that already exposes these keys, set its `editor` option like this.

```ts
editor: {
  fields: [
    'title',
    { key: 'author', label: 'Byline', width: 'half' },
    { key: 'featured', label: 'Featured', width: 'half' },
    'body',
  ],
}
```

Start with a flat form so opening a collection row reveals the entry’s fields directly. Use each key once. Widths are `full`, `half` or `third`. Treat widths as preferences. Pickers and lists stack earlier to leave typing room. In flat forms, consecutive pairs of half-width fields reflow independently. With fields listed by name, use `{ key: 'intro', wrap: true }` for long single-line text without choices.

For a heading or preview, use an [inline group](#group-context-and-image-previews) with `collapsible: false`. Omit that option to make the group collapsible. Collapsible preview groups and grouped settings in full-screen admin start closed. Other groups start open. A focused field opens its group. Save and Discard include edits in closed groups.

**Upgrading a Markdown layout?** Remove `half` or `third` from the body or set its width to `full`. This applies in both Blocks and source mode. An ordinary JSON key named `body` can still share a row. TypeScript rejects a narrow width with explicit `blocks: true`. Start Vite with the editor enabled to check layouts that depend on the file format or a separate field description. The CLI checks files without loading the site's Vite configuration.

## Edit CommonMark as blocks

For an existing Markdown page with `body` in its listed public fields, set `editor: { fields: [{ key: 'body', blocks: true }] }`. With described fields, set `body: { type: 'markdown', blocks: true }` in `fields`. Use this only with plain CommonMark. The same source string powers both views, the draft and the save. **Blocks** opens first for composition. A direct source focus link opens **Markdown**. Plain headings use a text field. Heading and Subheading correspond to H2 and H3. Simple paragraphs and quotes offer bold, italic and links. Attribution uses a final emphasized paragraph beginning with an em dash inside the quote. Editing a block can change the spelling of its Markdown. Drag a handle or focus it and press ↑ or ↓. Choose **Markdown** for reference definitions, adjacent links to the same destination, changes across block boundaries or unsupported documents. The parser and block controls load on demand. The site still renders the article.

An uninterrupted run of ordinary paragraphs opens in one **Text** card. Enter starts a new paragraph in that card. Headings, quotes, lists, media, hidden paragraphs and source-only markup keep their own cards. To put media between two paragraphs in an existing card, use **Markdown**. Separate Text cards you add during editing can appear together the next time you open the article.

Hiding a Text card hides every paragraph in it. Each gets its own fence and switch so that you can show one paragraph at a time. **Undo hide** restores the whole run immediately.

Add several empty blocks, move them into order and fill them in whenever you like. A new block joins the draft when you type content or choose media. Empty blocks stay in the open editor when you save or look at Markdown. They never appear in the file or preview. Leaving the editor, reloading or editing the Markdown directly clears those empty placeholders. A photo upload that reopens its picker restores the outline too.

The switch on each block includes it on the page or hides it. Hidden blocks stay editable. Save keeps them in the Markdown file. Auxiliary omits them from the live preview and visitor data even if you later remove the block editor.

To hide a block by hand, enclose that one block in an unindented `aux-off` fence. Use the same number of tildes on both lines, at least three and longer than any closing fence inside. Keep links inline. Remove the two fence lines to show the block again.

```markdown
~~~aux-off
## An alternate ending
~~~
```

Use the plugin's visitor data for pages, feeds and excerpts. A renderer reading the file directly can show the hidden text as code. The surrounding blank lines stay in place. Adjacent lists using the same marker can render as one list. Hidden media still counts as a saved use. Files under `public/` remain public.

## Check a project

Run `./node_modules/.bin/aux doctor --json` from the Vite root or call `diagnoseProject(root)` from `vite-plugin-auxiliary/files`. Inspect each check. A missing declaration is skipped. Overall `ok` means at least one check ran and none failed. Both `unchecked` and `failed` exit 1 with the report on stdout. Successful scans read the inputs again to catch concurrent changes. No site code runs. Check site-specific constraints and run the site's build separately.

- `aux refs KIND ID --json` or `referenceImpact(root, kind, id)` finds declared links to a content record. Look at `status`, each use and any wrong-kind candidates. `publicationRule` is a boolean field name, a text comparison object or null. An eligible target without a publication rule has unknown visibility. Use `aux refs` to validate required links.
- `aux media inspect ID --json` lists declared media placements even for a missing ID. An unreadable source sets `complete: false`, lists `unreadable` files and exits 1. Run `aux media check` separately to verify originals and frames.

Missing or ambiguous targets and incomplete scans exit 1 with a report on stdout. An excluded content target still resolves. Check the returned status and coverage. Neither sees unsaved browser drafts, arbitrary URLs or references in site code. Check these before retiring a source.

For a local review, add `--show-edits` to `set ... --dry-run --json`. Its `edits` array shows the exact old and new source text of the changed field, including quotes and escapes. An unchanged field yields `[]`. Treat this output as private. It can include an entire article or media array. Omit the option for hashes alone.

For a write, include `--actor agent` for automation or `--actor person` for manual work. A missing declaration exits 1 with `actor-required`. Use `--stdin` for private or multiline values. Inline values may appear in shell history and process lists. Applying stdin requires both revision hashes, even for an intentional empty value. To apply a reviewed `set ... --dry-run --json`, repeat the proposed change with `--if-match "$revision" --if-next "$nextRevision"` and include `--if-refs "$referenceRevision"` whenever the preview returns one. A conflict exits 2. Read the file, reconcile and preview again. These guards do not freeze other files or the site's rendering code.

## Local file scripts (experimental)

### Interrupted saves

If a reply never arrives, check the outcome before doing anything else.

- For `set`, compare `revision` from `aux inspect FILE --json` with the preview's `nextRevision`. For `media register`, compare the catalog revision from `aux media list --json`. A match means the reviewed bytes are present. Otherwise inspect the current changes and reconcile.
- For `add page` and `add collection`, repeat the preview without `--if-next`. Inspect any conflicts or pending creates. Zero pending files means the expected files are present.
- For `add entry`, use `aux inspect FILE id --json` with the original preview path. Compare the ID and check the content for later edits. If the file is absent, look for the ID in the collection before retrying with the original ID and token. A fresh preview generates another ID and can create a duplicate. The creation token covers the plan, so comparing it with a file revision cannot confirm success.

A `locked` error names the blocked lock file. Wait for the other save to finish and review the current file before retrying. A later save can recover a marked lock when the local process is known to have exited. A reused PID, an older lock, a different host or an unknown process namespace requires manual review. Use a local checkout with a unique hostname. Do not share a writable checkout between machines.

If the problem persists, stop **all** writers to the checkout, including Vite and CLI processes. Review the saved file and preserve any nearby `.fs-safe-replace.*.tmp` files privately. They can contain unsaved text. Only with exclusive access and a confirmed abandoned lock, move the named `.lock` file and any empty `.lock.reclaim` directory aside. A project with references can also have a shared `auxiliary.refs.json.lock`. Check the result before resuming. Never remove a lock based on age alone.

### File API

Trusted Node scripts can use the same file operations as the CLI. Start with a file path to discover the stored fields and check the file. This handle has no save method.

```js
import { openFile } from 'vite-plugin-auxiliary/files'

const source = openFile(process.cwd(), { file: 'content/issue.json' })
const { fields, revision } = await source.inspect()
const checked = await source.check()
console.log(fields, revision === checked.revision)
```

`inspect()` lists top-level names and stored types without values. `check()` checks the file and applicable media rules. When you supply fields it checks those too. Neither method loads site code or sees browser drafts. Use the dedicated reference and media checks for their declarations.

Name the fields you need to read or edit. This example previews one change without saving it.

```js
import { openFile } from 'vite-plugin-auxiliary/files'

const issue = openFile(process.cwd(), { file: 'content/issue.json', fields: ['lead'] })
const { revision } = await issue.read()
const changes = { lead: 'bird-17' }
const plan = await issue.preview(changes, revision)
console.log(plan.edits)
```

After reviewing the change, use `await issue.save(changes, plan)`. This checks the source, the proposed result and any reference revision returned by preview. Passing just `{ revision }` checks the current file and validates the new edit without requiring an earlier proposal. For a related file, add an async `verify` function to the options. Return true only if the reviewed target still matches. This check runs just before replacement under the source lock. Keep it short, local and read-only. Other files can still change. Check the result before retrying an uncertain write.

In TypeScript, pass the site's [field descriptions](#describe-the-fields) to `openFile` to check proposed edits while writing the script. Keep the options literal when sharing a definition with the plugin.

```ts
import type { Description } from 'vite-plugin-auxiliary'
import { openFile, type FieldChanges } from 'vite-plugin-auxiliary/files'

const fields = {
  layout: { type: 'choice', required: true, options: ['Wide', 'Stack'] },
  showRain: { type: 'switch' },
  credit: { type: 'text', edit: false },
} as const satisfies Description

const chart = openFile(process.cwd(), { file: 'content/chart.json', fields })
const changes: FieldChanges<typeof fields> = { layout: 'Wide', showRain: false }
const proposal = await chart.preview(changes)
```

Both `preview` and `save` check object literals directly. Here TypeScript catches a misspelled field, a change to `credit`, an unsupported layout or a string in `showRain`. Optional choices also allow `''`. Lists and multiple picks take JSON text. A list of field names or a general `Description` keeps the broader edit types. Reads can contain retired choices. Runtime checks still apply to empty edits, dynamically assembled values and the actual file.

The caller supplies the file and fields. This API has the authority of a direct file edit. It checks declared references. Vite route functions, browser choices and other site policies still belong to the caller. Keep it out of visitor code and never accept arbitrary paths from a remote caller.

## Check references

To check the guide above, put `auxiliary.refs.json` in the Vite root. This is optional. Run commands from that directory.

```json
{
  "targets": {
    "birds": { "directory": "content/birds", "extension": ".mdx", "published": "published" }
  },
  "uses": [
    { "file": "content/guide.json", "field": "featured", "kind": "birds" }
  ]
}
```

`identity` defaults to `id`. Set it to the name of an existing text key. IDs are exact and unique within a kind. For a boolean flag, use `"published": "visible"`. For a text state use `"published": { "field": "publication", "equals": "published" }`. Only an exact match is eligible. Other states are excluded. Both the expected state and the stored value must be nonempty text without surrounding whitespace. Missing fields or invalid types fail the scan. Omitting the rule makes every target eligible for references.

This controls link checks. The site still decides what it renders. A same-named Vite collection must agree on directory, extension, identity and eligible IDs. The CLI cannot check that agreement. Inspect the eligible counts in `doctor` and run the site build. A typo in the expected value can exclude every target. Restart Vite after changing the rules.

Run `./node_modules/.bin/aux refs --json` or call `await inspectReferences(root)` from `vite-plugin-auxiliary/files` with an absolute root. The report lists targets, resolved uses and diagnostics. Inspect the paths before repairing a missing, wrong-kind, unpublished or ambiguous link. Duplicate targets count even when unused. The CLI returns the report on stdout and exits 1 for diagnostics. A malformed declaration or unreadable source is an error on stderr. Reports can include unpublished IDs and paths. Keep them local.

The project check validates required top-level text references in `uses`. Register new uses explicitly. Run the site build after direct edits. Builds stop on broken declared links. In development you can repair a broken link or edit unrelated text if the source remains readable.

A target's declared `published` field is reserved for publication. Collections created with `aux add collection` also reserve the entry’s `state` field before you add reference rules. Generic saves, including `aux set` and `openFile`, refuse to change it, even between private states. Use the collection's publication controls where available. For boolean rules or a site without those controls, follow the site's own workflow, including direct edits when appropriate. Check references and run the site build after a direct edit. Other records can still use the same field name.

The browser, CLI and file API refuse a new break, including unpublishing a referenced record. The CLI and file API read the declaration without executing Vite. To pin the whole preview on a project with declared links, pass `--if-match "$revision" --if-next "$nextRevision" --if-refs "$referenceRevision"`, or use `await issue.save(changes, plan)` in the script above. A changed target, source or declaration may require a new preview. Direct edits bypass locks and can still race a save.

### Where an entry is used

Open an entry in admin and choose **Appears in**. The count groups saved references by source. Choose a title to open its editor. A complete check with no matches hides the action. The editor also checks the site’s automatic membership for declared `order` lists using the collection accordion. For the file-only report, run `./node_modules/.bin/aux refs birds bird-17 --json` or `await referenceImpact(root, 'birds', 'bird-17')` from `vite-plugin-auxiliary/files`. It reads saved files. Keep unsaved work open while checking.

To include saved selections, remembered positions and [internal links](#internal-links-in-markdown), add these optional keys beside `uses` in `auxiliary.refs.json`. Use the site's actual filenames and fields.

```json
{
  "lists": [
    { "file": "content/home.json", "field": "featuredIds", "kind": "birds", "role": "selection" },
    { "file": "content/guide.json", "field": "birdIds", "kind": "birds", "role": "order" }
  ],
  "prose": [{ "file": "content/parks.md" }],
  "linkFields": [
    { "file": "content/parks.md", "field": "links", "many": true },
    { "kind": "birds", "field": "website" }
  ]
}
```

For each link field, declare its source file or collection kind and field name. Match `many` to the field description. The report counts saved references by identity, including those with anchors. A literal URL has no such relationship.

Name a top-level JSON array of IDs once. Use `selection` when the saved IDs choose members and `order` when the site decides membership. A saved position can outlive a story's appearance in a view. For a target group of `.md` files, `{"kind":"notes"}` in `prose` checks every body in that declared group, including private files. List each source once. The CLI reads these declarations independently of Vite. Auxiliary validates the declarations whenever it checks references. Only a targeted lookup reads the additional files for optional mentions.

When a list names a collection registered under the same kind, Auxiliary includes only public entry IDs in visitor data, including entries without a page. This applies to described multi-pick fields on pages, records and entries. The editor and file retain the full array. A republished entry can therefore return to a selection or its previous position. Handle undeclared fields and other kinds in your site code.

Required links appear in `uses`. Optional `mentions` retain every occurrence, with zero-based array indexes or one-based lines within the Markdown body. The dialog groups uses by source and shows the editor title. Use the CLI for file paths, positions, line numbers and scan coverage. Hidden blocks count. Each optional occurrence marks an excluded source if its declared target is private. These mentions do not prevent saving or withdrawal.

Check `complete`, `checked`, `incomplete` and `coverage`. If an optional source is unreadable, known uses remain in the report and the command exits 1. An array with a malformed item still reports valid matches at their original positions. The scan rechecks revisions but does not lock the files. The CLI lists unregistered link groups in `excludedKinds`. Check again if files changed. The targeted report has its own `impactRevision`. It does not replace the required reference revision used for saves. Check other automatic views, ordinary URLs, groups outside the declarations, nested data, site code, media and unsaved browser drafts separately.

## Use one image in several places

Keep the original outside public output. Give its record an ID once. For example, store `{"id":"sky-17","path":"originals/dawn.jpg","credit":"Studio"}` in `assets/dawn.json`. A cover and an inset can each store `{"asset":"sky-17"}`. Add an `images` target with directory `assets` and extension `.json` to the declaration above. Register each placement's `asset` field as a use of kind `images`. Read the record at the resolved target path. Verify its revision against the report before relying on it. Change the path in that one record if the original moves.

The optional Node media API uses the site's copy of [Sharp](https://sharp.pixelplumbing.com/). Install Sharp in the site for processing. This example starts with a resolved record and an unframed use.

```js
import sharp from 'sharp'
import { openMedia } from 'vite-plugin-auxiliary/media'

const media = openMedia(process.cwd(), { sharp })
const asset = { id: 'sky-17', path: 'originals/dawn.jpg', credit: 'Studio' }
const placement = { asset: 'sky-17' }
const review = await media.review(asset, placement)
const { outputs, focal } = await media.render(asset, placement, { widths: [480, 960], format: 'webp' })
```

`media.inspect(asset)` returns the original's digest, upright size, orientation and format alongside the credit. Store a person's approved `review.base` with that placement's optional `crop` and `focal`. Measure from the upright top left, from 0 to 1. Crop uses four edges in left, top, right, bottom order. Focal uses x and y. An omitted point defaults to the crop center. An explicit point stays explicit. A credit change leaves the framing alone.

Review returns `default`, `current`, `unknown` or `review`. Keep old framing intact if its base is missing, the bytes changed or the point falls outside the crop. Ask for review before replacing the base. Rendering refuses unresolved framing. It returns buffers with metadata stripped and the focal point relative to the output. It skips duplicate widths and avoids enlargement. Use still JPEG, PNG, WebP or AVIF. The default input limits are 64 MiB and 100 million pixels.

These operations read local files. The site owns imports, placement files, output names, URLs and publication. Keep the original and placement revisions with a render job and recheck before release. Never expose the local file API as an upload endpoint.

### Light and dark media

Use one ID when two files show the same subject in the same position. Add an optional `alternate` to the existing asset in `auxiliary.images.json`. Set its `theme` to `light` or `dark`. The original remains the fallback.

```json
{
  "id": "dashboard", "key": "dashboard",
  "src": "/screens/dashboard.png", "width": 1440, "height": 900,
  "alternate": {
    "theme": "dark", "src": "/screens/dashboard-dark.png", "width": 1440, "height": 900
  }
}
```

Check both files' actual sizes before declaring them. The catalog checks equal declared dimensions and the same kind (SVG or raster). Use distinct paths under `public/`. Each rendition can have its own `thumbnail`. The pair shares folder, uses and Trash. A placement keeps its crop, focus, alt text and caption. Use separate assets if the framing or description needs to differ.

For a video, audio or live component in `sources`, pair the posters. The site still supplies playback and rendering.

```json
{
  "kind": "Live", "id": "tide", "label": "Tide table",
  "thumbnail": "/tide.webp",
  "alternate": { "theme": "dark", "thumbnail": "/tide-dark.webp" }
}
```

The browser-safe helper takes the site's active theme. Read identity and editorial metadata from the original item.

```ts
import { mediaForTheme } from 'vite-plugin-auxiliary/theme'

const { src } = mediaForTheme(image, theme)
const { thumbnail } = mediaForTheme(component, theme)
```

The contrast icon indicates a pair of posters. Auxiliary reads the pair from the catalog and does not inspect the renderer. For a component picker, [forward both posters](#describe-the-fields) from the source. Keep using the original ID to mount the component. The helper returns the selected rendition, which can contain only `theme` and `thumbnail`.

The site decides what each placement displays. A grid can keep playing one recording in both themes while the detail page renders an interactive component. If two recordings exist, use the same helper on the site’s video data to switch the video and poster together. For a live view, follow the [component skill](skills/auxiliary-component/SKILL.md#follow-the-site-theme).

To attach or replace a file already in `public/` from Node, preview the change first.

```ts
import { openCatalog } from 'vite-plugin-auxiliary/media'

const catalog = openCatalog(process.cwd())
const alternate = { theme: 'dark', src: '/screens/dashboard-dark.png', width: 1440, height: 900 } as const
const preview = await catalog.previewAlternate('dashboard', alternate)
// Review preview.previous and preview.alternate before applying.
await catalog.setAlternate('dashboard', alternate, preview)
```

For a poster, pass `{ theme: 'dark', thumbnail: '/tide-dark.webp' }`. Applying a change rechecks the catalog and the files in the comparison. If they changed, preview again. Repeating an identical pairing leaves the catalog untouched.

To detach, pass `null` to both calls. This only removes the catalog reference and works even if the file is missing. Existing files remain public.

After a catalog edit, restart Vite and run `aux media check --actor agent`. Use the half-circle button in Media or the picker to compare versions. Check the same crop in both modes. The switch is local to the preview.

### Add a public photo

For a local site with an existing library, install Sharp in the site (`pnpm add -D sharp`, tested with 0.35.6). Pass `photoImport: { sharp }` to `auxiliary` in serve mode. Import the catalog in your Vite config so Vite picks up new records on change. Derive cover choices from all asset IDs and register Crop, Focus and Base on every library key. Title, Credit and mediaFolders are optional editor fields. See [Declare the library](#declare-the-library).

In **Media**, dropping a photo sends it immediately to the local development server. The first tile shows upload progress, then a preview. **Add image** opens the file picker so you can review the full image before confirming. Both use the selected folder, if any. Drop directly on another saved folder to use it instead. Save or discard pending library edits first so the catalog can reload safely. Choose a still JPEG, PNG or WebP up to 16 MiB and 50 megapixels, at most 16,384 pixels per edge. The site writes two upright WebPs under `public/photos` with long edges up to 3200 and 360 pixels. Both show the entire photograph. Even unused pictures ship in a standard Vite build. Keep the camera original yourself. Only add images you can share in full. Cropping controls display and does not redact pixels. Existing catalog files are left untouched.

You can also drop a file or choose **Add image** in **Add media**, **Replace** or the cover picker. In a picker, folders only filter the grid. New uploads go to the library root. **Add media** selects the new item after your previous choices. For a replacement, choose the new thumbnail explicitly. Cancel leaves the public copy in the library. Save the page to keep placements.

The same control accepts static UTF-8 SVG up to 512 KiB. Use the SVG namespace and a viewBox or dimensions. Export paths and basic shapes with solid colors, using presentation attributes. Outline text and remove styles, links, embedded images, gradients, masks, scripts and animation. Unsupported drawings are rejected. Only the reconstructed vector goes into `public/photos`. The library previews it after validation. Keep the original separately.

Use an image element for uploaded vectors. Serve generated SVGs as `image/svg+xml` with `X-Content-Type-Options: nosniff` and `Content-Security-Policy: default-src 'none'; sandbox`. The local editor sets these headers. Configure them separately on the production host.

A local script can call `openCatalog(root).importPhoto({ bytes, revision, publicCopy: true }, sharp)` after explicit approval. Use the revision from `list()` and keep the returned ID. The operation appends one asset with `optionalDefaults: true`. Missing metadata strings for that asset start empty. Saving the first crop inserts only the values you set. Other assets still require their existing framing fields. A catalog conflict requires another read. After an interruption check the catalog and files together before retrying. An interrupted import may leave unreferenced files.

### Make an existing photo editable

Start with one photo an editor should be able to replace. Keep the public file and its URL. Register it once and reuse its ID wherever it appears. Keep any existing ID. A thumbnail in a story picker only helps select the story.

For example, suppose the home page uses `public/photos/lake.jpg`. Check its actual dimensions. In `auxiliary.images.json` at the Vite root, map the page file to its image field.

```json
{
  "assets": [{ "id": "Lake", "key": "lake", "src": "/photos/lake.jpg", "width": 300, "height": 300 }],
  "defaults": "content/images.json",
  "placements": { "content/home.json": "cover" }
}
```

Add the following fields to the corresponding files. Preserve other fields and any existing framing.

- `content/images.json` holds library defaults keyed by the asset key, here `{"lakeCrop":"","lakeFocus":"","lakeBase":""}`.
- `content/home.json` holds the selected ID and framing for this use, here `{"cover":"Lake","coverCrop":"","coverFocus":"","coverBase":""}`.

Update the renderer and stored value together. For example, import `assets` from the catalog, resolve `assets.find(asset => asset.id === page.cover)` and use its `src` in the existing image element. Keep alt text on the page. Apply the page crop and focus when set, otherwise use the library defaults. Check every view that previously read a path.

Merge these options into the site's Vite configuration. This example uses listed fields. The picker needs all four cover fields in development. Shared records require a `pages` map. When moving from single-file mode, switch the reader from `virtual:aux/page` to `virtual:aux/pages` and select the page by path.

```js
import catalog from './auxiliary.images.json' with { type: 'json' }

function photoOptions(command) {
  const edit = command === 'serve'
  const cover = { key: 'cover', label: 'Cover', choices: catalog.assets.map(a => a.id) }
  const frames = catalog.assets.flatMap(a => [a.key + 'Crop', a.key + 'Focus'])
  const library = [...frames, ...catalog.assets.map(a => a.key + 'Base'), 'mediaFolders']
  return {
    pages: {
      '/': {
        file: 'content/home.json',
        fields: ['cover', 'coverCrop', 'coverFocus', ...(edit ? ['coverBase'] : [])],
        editor: edit ? { fields: [cover, 'coverCrop', 'coverFocus', 'coverBase'] } : undefined,
      },
    },
    records: {
      images: {
        label: 'Media', file: catalog.defaults,
        fields: edit ? library : frames,
        editor: edit ? { fields: library } : undefined,
      },
    },
  }
}
```

Pass `photoOptions(command)` to `auxiliary` inside the Vite config function. Restart Vite. Run `./node_modules/.bin/aux media check --json --actor agent`. Open **Media**, then check the cover picker on the page. In a disposable copy, change the crop, save and reload. Check the built page and another use of the same photo. [Folders](#declare-the-library) organize the picker without moving files.

A placement requires a registered ID. Check new drafts before applying a rule like `"content/stories/**/*.md": "cover"` to every entry. If entries can have no cover, leave those files out of the rule and report the gap. For several pictures in one field, see [media collections](#media-collections).

### Declare the library

Use `auxiliary.images.json` in the Vite root to declare public originals. Each asset has a permanent `id`, a stable URL-safe `key`, a root-relative `src` under `public` and an upright width and height. The catalog maps one image field per page file in `placements`. Its `defaults` path points to a JSON record. Register that record in development to show the library button.

For quicker browsing, set an asset’s optional `thumbnail` to a smaller, upright, uncropped copy under `public`, such as `/thumbs/sky-17.webp`. Match the original aspect ratio. The site makes and refreshes this preview. The editor uses the original for cropping and checks its contents again on Save. The site remains responsible for ensuring the files are safe to publish.

To link directly to a picture in the editor, use the registered library record and catalog key, e.g. `?aux_editor=panel&aux_record=images&aux_item=sky-17`. Metadata is the default. Append `&aux_tab=edit` for picture tools. Add `aux_tab=usage` to a library item link to jump to **Appears in**. Audio, video and live components use `aux_item=source:<id>`. A page field uses `aux_focus=cover`, with `aux_tab=edit` to adjust that placement. **Appears in** links to a collection or article include a field in `aux_focus`, placement key in `aux_use` and media ID in `aux_ref`.

For panel navigation, pass `event.detail.href` to the site router, or apply `event.detail.search` and clear keys with undefined values. Allow admin requests to use document navigation unless the host also handles admin. Keep only the editor mode on normal site links.

For editable display names, register a text field such as `sky-17Title` in the defaults record and its development editor. It can start absent from the JSON file. Blank titles fall back to the original ID. Search accepts either. Matching names show the ID alongside the new title. Titles never change the placement, crop, alt text or editor URL. Exclude these editorial fields from the production projection.

For components, video and audio, the catalog label is the default display title. To let editors override it and add a credit, import `mediaSourceFields` from `vite-plugin-auxiliary`. Include `...catalog.sources.flatMap(mediaSourceFields)` in both the development defaults record and its editor field list. For a component with ID `tide`, this registers `media:Live:tide:Title` and `media:Live:tide:Credit`. Keep both out of visitor fields. The library stores only edits in the defaults file. Clearing a title restores the catalog label. Search still accepts the original label and ID.

Without a registered text field the library keeps that control visible and disabled. A source-only catalog needs a defaults record to save these edits. Restart Vite after changing the registered fields. The site still controls accessible names, captions and link text on the page.

For flat folders, include `mediaFolders` on the defaults record and its editor in development only. The first folder edit adds the object. A site can also write it directly.

```json
{
  "mediaFolders": {
    "folders": { "f1": "Coast", "f2": "Next issue" },
    "filed": { "North Head": "f1", "tide": "f1" }
  }
}
```

Each folder ID maps to one distinct display name. Each filed picture, SVG, video, audio recording or live component maps by its stable catalog ID to one folder. Next issue is empty. Omit an assignment to leave an item in the library root. Never use a file path or a display title as a substitute for an ID. Before switching from the earlier per-picture labels, recover drafts and convert populated `<key>Folder` fields explicitly. Keep editorial titles and folders out of the visitor projection.

If an earlier multi-field draft needs a field the editor no longer offers, open **Unsaved changes to unavailable fields**. You can select and copy its changed values. Saving a different edit leaves that draft alone. Restore the original fields on the same record to review the whole draft against the current file.

Click a folder to filter the library. Click it again to clear just that filter. Search and type narrow the results and update the counts. **New folder** creates an empty sibling. On the active folder, choose **⋮ → Edit folder** to rename it. **⋮ → Delete folder** appears only for empty folders. Items hidden by search, type or Trash still count. Move items out before deleting the folder.

Choose **⋮ → Copy context** with no items selected to share the folder with an agent. The JSON includes the folder ID and name, metadata file, catalog and each active member’s ID, kind and image path when available. It includes members hidden by filters, skips Trash and flags unsaved library changes. Paths are relative to the Vite root. Paste the result and type your instructions after `Request: `.

Click a thumbnail to select it, Shift-click a range or toggle items with Command, Control, Space or a tap. Tap the count to clear the selection. Drag items to a folder or select the destination folder and use its arrow button. The bottom bar has the same actions for taps and drops. Choose **New**, enter a folder name and choose **Create and move**. Escape cancels a drag. **Undo** reverses the latest organization change until you save. **Info** opens the metadata, saved uses and any available framing tools. For filed items, click **Remove** in the bottom bar or drag the stack there. This clears only the folder assignment. You can also choose **No folder** in **Info**. Sites without folder editing open details directly.

**Delete** lists unused images, SVGs, videos and audio that can move to Trash. Confirm and save to hide them from the library and pickers. Open **Trash** in the footer to restore them. The files and catalog entries remain in place. Direct links still work.

**Appears in** opens the saved placements for an item in use. Live components are managed in site code. **Copy context** copies the blocked items, their saved uses and a request for an agent to review removal. You decide where to paste it. Hidden selections and incomplete usage checks block the operation.

Auxiliary checks declared placements and collections. The optional `mediaFolders.trash` map records each image ID with its catalog key and each recording ID with `Audio:<id>` or `Video:<id>`. Renaming a label preserves the entry and the folder assignment. Publishing and permanent file removal belong to the site.

Adding a supported photo to a saved folder writes the public copy first. After the catalog refreshes, the editor uses a short-lived receipt in this tab to propose the folder assignment. Check **Folder** and **Save** to keep it. If the tab lost its session or another edit intervened, assign it manually. Discarding a draft leaves the public copy intact. Other pickers see the saved grouping.

A string placement such as `"content/posts/**/*.md": "cover"` requires a picture. To let editors choose or remove an independent cover, use this declaration inside `placements` instead.

```json
{ "content/posts/**/*.md": { "field": "cover", "optional": true } }
```

The same file can register `body` under `collections`. Leave the four optional cover fields absent or empty when no picture is selected. Removing the picture clears its crop and focus together. The site decides what appears in its place, such as the first visible article picture. Adding a cover does not insert it into the article.

For a placement named `cover`, expose `cover` and three text fields in the editor. `coverCrop` holds four space-separated edges from 0 to 1. `coverFocus` holds two coordinates in the same space or an empty string for the center. `coverBase` binds a custom frame to its ID, dimensions and bytes. Empty strings for all three follow the library. Library fields use the asset key in place of `cover` and can include a Credit field. Save writes only the current file. Use the same keys in the site renderer. Publish only the fields needed for display.

This experiment assumes a small catalog of trusted, upright originals. It checks declared geometry against the saved fingerprint and trusts the catalog for dimensions. It uses CSS for the magazine’s vector art. The separate Sharp API above handles raster processing.

## Read the local log

From the Vite root, run `./node_modules/.bin/aux log` or add `--json` for the latest 100 events. Each line records a time, process, channel, actor, operation and outcome, with a relative path, duration or count where available. Vite reports changes it observes to registered files. A save and a watcher observation can describe the same change. A browser reports draft transitions to its own development server. Text, field values, CLI arguments and exception messages stay out of the log. Filenames can still be sensitive.

The channel tells you how a request arrived. CLI writes require `--actor agent` for automated work or `--actor person` for manual work, including no-op writes. Reads and previews can omit this declaration. The flag overrides `AUXILIARY_ACTOR` for that run. Use the flag on shared machines to avoid labeling a later command by mistake. Vite configuration and builds use `system`. Browser requests, watcher events, API calls and undeclared CLI runs have an `unknown` actor. An agent can drive a browser too. These labels help explain a change and grant no permissions.

Logs live under `~/.auxiliary/logs/<project hash>/` outside the site. Writes batch locally. Each active project prunes files older than seven UTC dates on its next write. A full queue, the daily 8 MiB limit, a crash or a disk problem can leave gaps. A log failure should never stop a save. Direct edits while Vite is off, arbitrary filesystem reads and changes outside declared paths are invisible. Use Git and the current files to confirm actual state.

## Media collections

A collection holds ordered placements. A placement has a unique `key` and a `ref` naming an image, audio recording, video or live component in the catalog. Reuse an image under a new key for an independent crop or caption. The site decides how to present the list. Only image assets support cropping.

Add these entries to your existing `auxiliary.images.json` alongside assets, defaults and placements. An optional thumbnail is a still file in the site's public directory. The library shows a still or label while browsing.

```json
{
  "collections": {
    "content/journal.json": "voyage",
    "content/story.md": "body"
  },
  "sources": [
    { "id": "tide", "kind": "Live", "label": "Tide table", "thumbnail": "/tide.svg" },
    { "id": "chime", "kind": "Audio", "label": "Harbor chime" }
  ]
}
```

1. For a page field, start with `"voyage": []` in the JSON record. Include `voyage` in its public fields and its editor fields. The editor uses the registered library record for picture defaults. The visitor module and live preview receive an array.
2. For an article, include `body` and set `{ key: 'body', blocks: true }` in its editor fields. Add **Media** in Blocks. Ordinary prose remains a string. When the article has media, its public body becomes an ordered list of `{ markdown }` and `{ media }` segments. Update every body reader before opting in, including feeds and excerpts. Render Markdown safely and resolve each media ID in the site's own registry.
3. For each Live, Video or Audio entry, implement the corresponding ID in the site. Keep URLs, imports and executable code there. Check the registry in the site build. Remove placements before retiring a source or unregistering its field.

For audio, register the ID under `sources` and map it to a recording in site code. The library uses the optional thumbnail or a waveform icon. Each placement can carry a caption. Leave off picture fields and live views. The photo uploader accepts pictures only. A site can use [native playback controls](https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/audio) and supply a transcript for speech.

```html
<audio controls preload="metadata" aria-label="Harbor chime" src="/audio/chime.mp3"></audio>
```

In the library, **Appears in** opens an editable page or story at the selected placement. Copy that address to return to the same use after reordering. The link checks the field, placement key and source ID against the current draft. The list covers saved uses in editable routes. Check other files, site code and private drafts separately before removing anything.

### Give individual cards a destination

For a JSON collection of linked cards, replace the field name in `auxiliary.images.json` with an object.

```json
{ "collections": { "content/journal.json": { "field": "voyage", "destinations": true } } }
```

Open a card by its name or thumbnail. Use **Destination** to choose a site result or enter a URL, then **Set destination**, **Apply** and **Save**. Removing the destination leaves a plain card. Reordering or replacing its media keeps the destination. Other uses of the same media are independent.

Each placement may store a `destination` string such as `"/_ref/projects/harbor"`, `"/about#team"` or `"https://example.org"`. Omit the key for no link. Site results use stable IDs and follow route changes. Visitors receive the resolved URL when available. Render a link only when the projected destination is present. The CLI uses this declaration to find references. Keep Markdown media and ordinary galleries on the string form above.

For optional suggestions, the Vite option `mediaDestinations(file, entries)` receives the record path and published entry maps by collection. Return a map of media IDs to stable site references, for example `{ tide: "/_ref/projects/harbor" }`. Only resolvable matches seed newly added cards. The editor never fills in an existing blank card.

### Offer a choice of live views

Add a list of views to a Live source when the same component can appear in more than one form. For example, replace the tide entry above with this one.

```json
{
  "id": "tide",
  "kind": "Live",
  "label": "Tide table",
  "views": [
    { "id": "miniature", "label": "Miniature" },
    { "id": "interactive", "label": "Interactive" }
  ]
}
```

The host binds each pair of source and view IDs to a renderer and checks the bindings in its build. View IDs within a component must be unique. Use letters, numbers, underscores and hyphens for view IDs. Labels can change. Omit the placement’s `view` to keep the site default. Selecting Miniature on one row adds `"view": "miniature"` to that row only. Choosing Site default removes it. Check `aux media inspect ID --json` before retiring a view. An explicit `view` stays visible in the report even after its declaration is gone. Check the renderer for uses with no stored choice. Move existing uses before retiring a view. Pictures, video and audio have no such choice.

An article media block is a top-level fence with exactly three backticks, the language `aux-media` and an array. Keep an empty line between blocks. Use inline links because reference definitions can depend on text across segments.

````markdown
```aux-media
[{"key":"evening","ref":"tide","caption":"The evening tide"}]
```
````

Use the same array in the JSON field. Editing a declared array rewrites its value and keeps the surrounding file intact. The file API and CLI accept the exact JSON fragment as text for preview and save. Use `inspect` and the current revision. Do not wrap the array in quotes. The CLI reports a declared array as `media`. Changes to unrelated keys preserve unrecognized placement options. Review unsupported options in the source before editing that collection.

Pictures inherit library framing until a placement has a `frame`. When the editor writes one it records the original's fingerprint in `base`. Reopen the crop after replacing the original. Never copy a fingerprint between pictures. Save and build check references, bounds and fingerprints. The visitor gets only the placement key, reference, optional view ID, caption, alt text, decorative flag and frame geometry.


### Start without photos

For a page with an existing `"items": []` field, create `auxiliary.images.json` in the Vite root.

```json
{"assets":[],"placements":{},"sources":[],"collections":{"content/home.json":"items"}}
```

Declare the field in the page config, then give the site a renderer for each ID. The visitor receives an array. The file API and editor work with its JSON text. A declared Markdown body also works. The picker can offer live components, audio and video without a photo library or a defaults file. When adding the first picture, supply its full library settings and restart Vite.

### Register a live component

Use the [component skill](skills/auxiliary-component/SKILL.md) to move a component between sites, offer it in the picker or connect its settings.

A live component is interactive media your site runs, such as a tide chart. Register it once with a stable ID. Its code, styles and internal assets can stay together in the site. The library accepts an optional still thumbnail. The CLI’s `--thumbnail` sets the primary poster. Add a [light or dark alternate](#light-and-dark-media) to the same source when the component has two appearances. The site can render the same ID as an interactive card or a full view. See [live views](#offer-a-choice-of-live-views).

Keep that ID across changes to the label, file path or framework. Pick a readable key once or generate a UUID once. Each placement gets its own unique key.

The catalog groups audio, video and live components under `sources`. A live component has `kind: "Live"`. Registration returns the entry as `component`, and editor links use `source:<id>`.

**Upgrading an earlier alpha?** Update the package and the site together. In `auxiliary.images.json` rename the top-level `pieces` key to `sources` and update any imports of that array. Keep IDs, views, placements and asset paths unchanged. Change scripts reading the registration result from `.piece` to `.component` and update bookmarked `piece:` links to `source:`. Older versions can silently omit the renamed array. Restart the dev server and check `aux media list` and `aux media check` before editing.

Work from the site root with an existing catalog. Implement a view in site code. Edit the catalog directly or use the CLI to register one live component. Registration only updates the catalog. Your site decides where to place the component.

```sh
./node_modules/.bin/aux media list --json
./node_modules/.bin/aux media register live compass "Compass" --thumbnail /compass.svg --dry-run --json
# Copy revision and nextRevision from the proposal after reviewing it.
./node_modules/.bin/aux media register live compass "Compass" --thumbnail /compass.svg --actor person --if-match "$revision" --if-next "$nextRevision"
./node_modules/.bin/aux media inspect compass --json
./node_modules/.bin/aux media check
```

Omit `--thumbnail /compass.svg` in both calls for a labeled fallback. The commands return JSON. A conflict exits with code 2. Read the file and preview again before retrying. `inspect` reports declared uses on disk. `check` reads originals, thumbnail paths and placement references. It cannot see unsaved drafts or verify a renderer. Run the site's build to check its bindings.

The same operations are available through `openCatalog(absoluteSiteRoot)` from `vite-plugin-auxiliary/media`. Use `list()`, `inspect(id)`, `check()`, `preview({ kind: 'Live', id, label, thumbnail })` and `register(input, { revision, nextRevision })`. No image processing dependency is needed for registration.

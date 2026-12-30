# Auxiliary

Auxiliary is an agent-native, local-first CMS that shapes an editing interface around your content through conversation with your coding agent. It works with React, Vue, Svelte, Solid and other frameworks that use Vite. It also supports plain HTML sites built with Vite.

It covers the essentials of a modern CMS, including pages, collections, entries, shared settings, a block editor, media management, live previews, validation and draft recovery.

What distinguishes Auxiliary is its focus on agent experience (AX). Your agent can inspect content and check references with the [CLI](https://github.com/kerns/auxiliary/blob/main/packages/vite-plugin/CLI.md), then use the typed API to arrange fields, adapt existing controls or build new ones as your needs change.

![The Soundings home page in dark mode beside the Auxiliary media library, with illustrations, live components and video](docs/soundings/media.png)

That flexibility extends to what counts as editable content. Your agent can register a [live component](https://github.com/kerns/auxiliary/blob/main/packages/vite-plugin/README.md#register-a-live-component) from your site as a first-class media asset with its own data and editing controls. You can then choose it from the library just as you would an image or video. If its appearance changes between [light and dark modes](https://github.com/kerns/auxiliary/blob/main/packages/vite-plugin/README.md#light-and-dark-media), both previews belong to the same component. Auxiliary pairs images and colors in the same way, showing the version that matches the site’s current theme by default.

To request a change, copy a **context token** from a field, entry or media item and paste it into your conversation. It tells your agent which part of the site you mean, down to a particular use of an image.

The editor runs locally and checks for conflicts when you save. Vite leaves it out of the production build. There’s no separate CMS to host. If you develop on a dedicated machine, [Tailscale Serve](https://tailscale.com/kb/1312/serve) lets you edit privately from a phone or laptop. **Save** updates the project on that machine. Your usual deployment process publishes the changes.

## Installation

### Install with a coding agent (recommended)

Open your site in your coding agent and paste this prompt. Replace the home page heading with whatever you want to edit first.

> Check that this site uses Node.js 22.18+ and Vite ^8.3.8. Use the project’s package manager to install `vite-plugin-auxiliary@alpha` as a dev dependency if needed. Read `node_modules/vite-plugin-auxiliary/skills/auxiliary/SKILL.md` and run `./node_modules/.bin/aux init --json --actor agent`. Trace the home page heading to its source and make it editable with live preview. Preserve the existing text, markup and URL. Verify draft recovery, saving, direct file edits and a production build. Show me the diff.

The [site skill](https://github.com/kerns/auxiliary/blob/main/packages/vite-plugin/skills/auxiliary/SKILL.md) ships with the package. Your agent can read it directly without registering a skill.

### Install manually

Use Node.js 22.18+ and Vite `^8.3.8`. From the site root, run the following commands with your package manager.

```sh
npm install -D vite-plugin-auxiliary@alpha
./node_modules/.bin/aux init
```

`init` is read-only. It reports what it finds at common paths. Check the existing Vite configuration before adding the plugin.

## Make one heading editable

This example uses a single React page served by Vite. Reuse the current content file if there is one. For a hard-coded heading, move its text to `content/home.json` outside `public/`.

```json
{ "title": "Field notes" }
```

Add the import and plugin to the existing Vite config. Keep the other plugins and settings. Only declare fields that visitors may receive.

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

Wrap the page once and read the field where the heading is rendered. The provider supplies the current draft during editing. Keep the existing React mount and surrounding layout.

```jsx
import { ContentProvider, usePage } from 'virtual:aux/react'

function Heading() {
  const page = usePage('/')
  return <h1>{page.title}</h1>
}

export default function App() {
  return <ContentProvider path="/"><Heading /></ContentProvider>
}
```

Start the site’s Vite dev server and open `/?aux_editor=panel`. Change **Heading**. The page should update immediately and the file should stay unchanged. Reload at the same origin to recover the draft. Choose **Save**, inspect the file diff, then run the site’s production build.

![An unsaved headline in the Auxiliary editor and the same headline on the Soundings story page](docs/soundings/preview.png)

[Watch a headline change in Soundings (Alpha 7, 15 seconds)](https://github.com/kerns/auxiliary/releases/download/v0.0.0-alpha.7/headline.mp4)

For other setups, see [Vue](https://github.com/kerns/auxiliary/blob/main/packages/vite-plugin/README.md#vue), [Svelte and Solid](https://github.com/kerns/auxiliary/blob/main/packages/vite-plugin/README.md#svelte-and-solid), [SvelteKit](https://github.com/kerns/auxiliary/blob/main/packages/vite-plugin/README.md#sveltekit), [TanStack Start](https://github.com/kerns/auxiliary/blob/main/packages/vite-plugin/skills/auxiliary/templates/start/README.md) and [plain HTML](https://github.com/kerns/auxiliary/blob/main/packages/vite-plugin/README.md#plain-html-sites).

## Core concepts

Auxiliary stores content in the site project as Markdown and JSON. The Vite configuration declares which fields are editable and which values the site can expose to visitors.

### Pages, collections and entries

A **page** stores choices for a route. A **collection** groups related files. Each **entry** is one independently editable item. The [Soundings cover](https://github.com/kerns/auxiliary/blob/main/examples/soundings/content/issue.json) stores `"lead": "North Head"`. That’s the stable ID of [one story](https://github.com/kerns/auxiliary/blob/main/examples/soundings/content/stories/north-head.md). Its headline can change without breaking the cover’s reference.

![The Soundings cover story picker showing four illustrated entries from the Journal collection](docs/soundings/cover.png)

The site controls routes, rendering and publication. Keep fixed choices in the template. Put a choice that varies by use, such as a photo crop, on that placement. Keep the original media reusable.

In Soundings, change the headline of *The long way north* and follow **Journal** without saving. The card shows the draft. Open the floating Auxiliary menu and switch **Preview** to **Saved** to compare it with the file. The draft stays in the editor.

### Editing with an agent

The [site skill](https://github.com/kerns/auxiliary/blob/main/packages/vite-plugin/skills/auxiliary/SKILL.md) explains how to extend an existing setup. The [CLI](https://github.com/kerns/auxiliary/blob/main/packages/vite-plugin/CLI.md) gives agents structured results for inspecting content, checking references and previewing edits. With [generated TypeScript declarations](https://github.com/kerns/auxiliary/blob/main/packages/vite-plugin/README.md#typescript-templates), a type check can catch templates that still refer to a field after it’s renamed.

Click the **Copy context** sparkle beside a field, entry or media item to copy a context token as JSON followed by a blank request prompt. When you receive a token, resolve the file from the Vite root and check the entry or media ID when present. The token omits draft text. If `unsavedChanges` is true, reconcile the browser draft before writing.

You can edit files directly without running Vite. Preserve IDs, unrelated fields and existing edits. The browser editor and CLI share validation and conflict checks. After direct edits, check the diff and run the site’s tests. **Save** writes to the working tree. Commit and deploy separately.

Keep the development server on loopback or behind authenticated HTTPS. It can write local files. The production build excludes the editor.

## CLI

Run the installed `aux` from the site root. Use `--actor agent` for automated commands, including read-only checks. These commands use the heading example above.

```sh
./node_modules/.bin/aux help --json --actor agent
./node_modules/.bin/aux inspect content/home.json --json --actor agent
./node_modules/.bin/aux check content/home.json --json --actor agent
```

`inspect` returns the fields and file revision. `check` validates the file. For project checks, run `./node_modules/.bin/aux doctor --json --actor agent`. Read the report even on exit 1. In the heading example, `unchecked` means there are no declared references or media to check.

The CLI does not load the site’s Vite config. Verify rendering and publication rules with the site’s build and tests.

## Try the magazine

[Soundings](https://github.com/kerns/auxiliary/blob/main/examples/soundings/README.md) is a working React site. Use a disposable checkout because Save writes to its files. Run these commands from the Auxiliary repository root with pnpm 10.34.9.

```sh
pnpm install --frozen-lockfile
pnpm build
pnpm --filter soundings dev
```

Open `/?aux_editor=panel` at the address Vite prints. In Journal, edit **The long way north**. Save the entry and check its headline on the cover, in Journal and on the story page.

<p align="center">
  <img src="docs/soundings/phone.png" width="300" alt="The Auxiliary editing sheet below the Soundings story preview on a phone">
</p>

In another terminal, start at the repository root. Inspect the same entry, find its declared uses and preview a change without writing.

```sh
cd examples/soundings
aux=./node_modules/.bin/aux
story=content/stories/north-head.md
"$aux" inspect "$story" --json --actor agent
"$aux" refs stories "North Head" --json --actor agent
"$aux" set "$story" title "North Head at dusk" --dry-run --show-edits --json --actor agent
```

To apply a reviewed change, repeat the input without `--dry-run` or `--show-edits`. Pass `revision` as `--if-match`, `nextRevision` as `--if-next` and, when present, `referenceRevision` as `--if-refs`. On exit 2, inspect and preview again. See [aux set](https://github.com/kerns/auxiliary/blob/main/packages/vite-plugin/CLI.md#set).

## Reference

- [Site skill](https://github.com/kerns/auxiliary/blob/main/packages/vite-plugin/skills/auxiliary/SKILL.md) and [component skill](https://github.com/kerns/auxiliary/blob/main/packages/vite-plugin/skills/auxiliary-component/SKILL.md) for agents working in a site
- [Plugin guide](https://github.com/kerns/auxiliary/blob/main/packages/vite-plugin/README.md) for fields, preview, routing and media
- [CLI reference](https://github.com/kerns/auxiliary/blob/main/packages/vite-plugin/CLI.md) for commands, output and exit codes
- [Project documentation](https://github.com/kerns/auxiliary/blob/main/docs/README.md) for development, tests and skill setup

## License

[MIT](https://github.com/kerns/auxiliary/blob/main/LICENSE). Bundled dependencies retain their own licenses. See `dist/ui/THIRD-PARTY-NOTICES.md` in the installed package.

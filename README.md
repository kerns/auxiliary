# Auxiliary

**Auxiliary is an agent-native, local-first CMS for Vite sites.** Edit a headline on the page, preview it in your design, then save it to the same Markdown or JSON file your coding agent edits. Review the change in Git and deploy with your existing build.

Your site owns the layout, routes and publication rules. Auxiliary supplies a development editor, draft recovery, validation and media management. Start with one field and add controls as the site needs them. The editor stays out of the visitor build.

[Try Soundings](#try-the-magazine) · [Install with a prompt](#install-with-a-prompt) · [Plugin guide](packages/vite-plugin/README.md) · [Project docs](docs/README.md)

![An unsaved headline edit in Auxiliary appears immediately in the Soundings article beside it.](docs/soundings/preview.png)

[Watch the 15-second demo](docs/soundings/headline.mp4) · [Choose a cover story](docs/soundings/cover.png) · [Edit on a phone](docs/soundings/phone.png)

## Install with a prompt

**Alpha preview.** Choose a [GitHub release](https://github.com/kerns/auxiliary/releases) and attach its Auxiliary ZIP to your coding agent in the site project. The ZIP contains the built plugin and checksums. GitHub’s automatic source downloads require a build.

> Install Auxiliary from the attached ZIP. Verify the checksum. Keep the verified tarball inside the site repository and install it as a development dependency. Read the bundled site skill and inspect the existing setup. Make the home page headline editable with live preview. Preserve the design and URLs. Check the preview on desktop and phone. Test draft recovery, saving, direct file edits and a production build after a clean install from the site alone. Show me the changed files. Leave committing and publishing to me.

Include the tarball in version control alongside the lockfile. Check that ignore rules allow the file. Follow the guide bundled with your version. This checkout targets **Node 22.18+ and Vite ^8.3.8**. For a manual setup, start with [one heading](packages/vite-plugin/README.md#make-one-heading-editable).

## Try the magazine

[Soundings](examples/soundings/README.md) is a working React magazine with a cover, Journal and story pages. Use a disposable checkout because Save writes to its files. From the repository root with Node 22.18+ and pnpm 10.34.9, run the following commands.

```sh
pnpm install --frozen-lockfile
pnpm build
pnpm --filter soundings dev
```

Open the address Vite prints. Use the path `/?aux_editor=panel` to open the editor.

1. **Follow one edit.** Open Journal, expand **The long way north** and change the headline. Reload before saving and reopen the same row to recover the draft. Choose **Save entry**, then check the cover and article. All three views read [one story](examples/soundings/content/stories/north-head.md).
2. **Format a sentence.** Visit `/collections/coast/?aux_editor=panel`. Select words in **Introduction** and apply bold, italics or a link. The [section file](examples/soundings/content/collections/coast.json) stores a single paragraph.
3. **Switch the artwork.** On the cover, use the theme button in the footer. The lake changes from day to night. In Media, preview both versions of **Cold morning** with the contrast button. They share a crop and a single media ID.

Try [site settings](examples/soundings/README.md#shared-settings) to change the accent color, or switch between [Push and Overlay](packages/vite-plugin/README.md#push-and-overlay) to see how the magazine adapts beside the editor.

![Soundings at night with the moonlit cover beside the Auxiliary media library.](docs/soundings/media.png)

## What makes it agent-native?

You can ask an agent to change how you edit the site. For example, suppose a portfolio uses the first image in each article as its cover. For one project, you want a separate cover.

> Use this as the project cover. Keep it out of the article. Give me a way to do that on other projects too.

Use **Copy context** on that placement and paste it into the conversation with your request. The agent gets the file path, the media ID and the specific use you selected. It can [check other uses in the media catalog](packages/vite-plugin/CLI.md#media-inspect) and read the template to see how the site chooses a cover.

The agent can add an optional **Cover image** field and move the picture there. The field uses the existing media picker, draft and save controls. Projects without a cover can keep using the first image in the article.

That handoff is what we mean by **agent experience (AX)**. The editor identifies what you mean. The [CLI](packages/vite-plugin/CLI.md) lets an agent inspect the project, preview a file change and check the result. [Skills](#core-recipes-and-skills) record the site’s conventions so the next agent can pick up the work without the chat history.

## What can I edit?

**Content and design choices.** Edit a headline once and see it change on the cover, in the archive and on the article page. Pick related stories by stable ID. Give the same photograph a different crop in each placement. The site decides which choices belong in the editor and which stay in the template.

**Live components are first-class content.** In [Soundings](examples/soundings/README.md), you can pick a tide chart from the media library just as you’d pick a photograph. Place the interactive chart in an article and a miniature version in the Journal. Both use the [same component](examples/soundings/Voyage.jsx). Each placement stores its own choice of view. The site owns the code, so you can redesign the chart without rewriting the articles.

## When does Auxiliary fit?

Choose Auxiliary when you want to keep your site’s design, routes and build, and you want an editor and a coding agent to work in the same project. You can [start with plain HTML](packages/vite-plugin/README.md#plain-html-sites) by adding Vite, or connect one page of an existing Vite site.

If you need a hosted editorial workspace with user accounts, roles and approvals, Auxiliary leaves those needs to other tools.

## Core concepts

### Pages, collections and entries

| Term | Meaning | Example |
| --- | --- | --- |
| **Page** | A destination on the site with its own content and layout. | The home page shows an introduction and three projects. |
| **Collection** | A set of entries of the same kind. | Projects contains published work and drafts. |
| **Entry** | One item that an editor can change independently. | A project has a title, pictures and a description. |

The site defines the fields and decides whether an entry has its own URL. An entry can appear only in a list. If it needs a page later, keep its file and ID.

A **view** determines which entries appear, in what order and how they look. The home page and the archive can show different views of Projects. Both read each title from the same entry.

Keep fixed rules in the template. If an editor needs to change how many projects appear on the home page, add a field to that page.

### Idempotency

Running setup again on an unchanged site must leave it unchanged. Keep existing files, IDs, links and URLs. If setup stopped halfway, inspect what exists and finish only the missing work. For example, adding a portfolio to a site with a journal must leave every journal entry and its references intact.

Run `aux init` from the site root to see what’s already there. Use [`aux ids`](packages/vite-plugin/CLI.md#ids) to check existing IDs in one collection. Both are read-only. Creating another entry is a separate, explicit action.

### Core, recipes and skills

- **Core** provides the operations that Auxiliary uses to read, check and save files. Use these operations when you extend Auxiliary. The browser editor also keeps a recovery copy of unsaved changes.
- A **recipe** explains how to complete and test one task. For example, the [SvelteKit recipe](packages/vite-plugin/README.md#sveltekit) shows how to make a heading editable.
- A **skill** gives an agent instructions for a recurring task. The [Auxiliary skill](packages/vite-plugin/skills/auxiliary/SKILL.md) helps an agent select a recipe and check the installation. The [component skill](packages/vite-plugin/skills/auxiliary-component/SKILL.md) covers moving interactive components, placing them and choosing where to edit their data. A project can also supply a skill that describes its own workflow, such as how to prepare a cover image.

## Start with the website

- **One page.** [Connect an existing heading](packages/vite-plugin/README.md#make-one-heading-editable) or [start with plain HTML](packages/vite-plugin/README.md#plain-html-sites).
- **Field choices.** Use [inline formatting](packages/vite-plugin/README.md#inline-formatting) for a paragraph, [link fields](packages/vite-plugin/README.md#link-fields) for destinations and [date or color pickers](packages/vite-plugin/README.md#native-date-and-color-pickers) for typed values. [Paired media](packages/vite-plugin/README.md#light-and-dark-media) lets the site choose an image for each theme.
- **Repeated content.** [Map the files](packages/vite-plugin/README.md#map-the-content), then [arrange a collection](packages/vite-plugin/README.md#collection-accordion). A home page can store a handpicked order while an archive sorts the same entries by date.
- **Shared settings.** [Edit a footer](packages/vite-plugin/README.md#edit-settings-from-several-pages), [generate sharing cards](packages/vite-plugin/README.md#generate-sharing-cards) or [register a live component](packages/vite-plugin/README.md#register-a-live-component).
- **Live preview.** See [React](packages/vite-plugin/README.md#react-live-preview), [Vue](packages/vite-plugin/README.md#vue), [Svelte and Solid](packages/vite-plugin/README.md#svelte-and-solid) and [TypeScript templates](packages/vite-plugin/README.md#typescript-templates). For sites that serve their own HTML, see [SvelteKit](packages/vite-plugin/README.md#sveltekit) or [TanStack Start](packages/vite-plugin/skills/auxiliary/templates/start/README.md).

## Editing and recovery

Edit on the page or open [admin](packages/vite-plugin/README.md#site-administration) to move between records and organize media. Run the editor on your computer, or use a private HTTPS connection through Tailscale to edit from your phone. People and agents can also edit project files directly or use the [optional CLI](packages/vite-plugin/CLI.md).

**Save** writes to the working tree. Commit, publish and deploy separately. Unsaved changes stay in this browser. Reopen the same project at the same origin to recover them. If recovery fails, keep the tab open and save or copy the text. If another edit arrives, compare the changes before saving. See [draft recovery and conflicts](docs/editor.md#draft-recovery-and-conflicts).

Use trusted local projects and scripts. The development editor shares the site's origin. The iframe separates styles. Site scripts can invoke write endpoints and the development server can serve source files. Keep the server on loopback or use a trusted HTTPS proxy with access controls. Keep secrets out of content.

## Develop the editor

Use the Node and pnpm versions declared in [package.json](package.json). From the repository root run `pnpm install --frozen-lockfile`. Save writes to the examples' files. Use a disposable copy for experiments.

### Try the title editor

Run `pnpm dev` and open the printed address. [Vanilla](examples/vanilla) loads the editor from this checkout for live UI development. Edit the title, reload before saving to check recovery, then save and inspect [home.json](examples/vanilla/content/home.json). Rebuild and restart after server changes.

To try editor changes on an installed site, install the dependencies in a trusted Auxiliary checkout. Set `AUXILIARY_DEV` to its absolute path for the site's development command only. Check the **Auxiliary editor source** path in the terminal. Restart without the variable to use the packaged editor again. The site's dependencies stay unchanged.

For installation trials, use disposable copies of the [static sites](fixtures/README.md). For editor experiments, see [Auxiliary Studio](docs/editor.md#studio).

## Give a site agent the Auxiliary skill

The plugin includes the [site setup skill](packages/vite-plugin/skills/auxiliary/SKILL.md) and the [component skill](packages/vite-plugin/skills/auxiliary-component/SKILL.md). Installation is optional. The plugin never edits your agent settings.

From the site directory where you installed the plugin, link both skill folders to include their templates. Choose the project folder for [Codex](https://learn.chatgpt.com/docs/build-skills) or [Claude Code](https://code.claude.com/docs/en/skills). Run this once per client.

```sh
skills=.agents/skills  # For Claude Code use .claude/skills
mkdir -p "$skills" && for name in auxiliary auxiliary-component; do
  source_dir="node_modules/vite-plugin-auxiliary/skills/$name"
  test -f "$source_dir/SKILL.md" || continue
  if test ! -e "$skills/$name" && test ! -L "$skills/$name"; then
    ln -s "../../$source_dir" "$skills/$name"
  fi
done
```

An existing skill stays untouched. The links follow the installed plugin version, so review the bundled instructions when upgrading. Keep site-specific instructions in your project. Other agents can read the bundled Markdown directly.

## Working on Auxiliary

Start with the [documentation index](docs/README.md) for principles, plans and ideas. See [AGENTS.md](AGENTS.md) for contributor instructions. Run `pnpm verify` to build, check types and test the package. Run `pnpm test:browser` for browser checks.

## License

Auxiliary is available under the [MIT License](LICENSE). Third-party code and fonts retain their own licenses. The built plugin includes notices for its bundled editor dependencies in `dist/ui/THIRD-PARTY-NOTICES.md`.

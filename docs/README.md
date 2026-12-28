# Project documentation

Start with the [repository README](../README.md) for the product and examples. For setup on a website, use the [plugin guide](../packages/vite-plugin/README.md), [CLI reference](../packages/vite-plugin/CLI.md) and [bundled skills](../packages/vite-plugin/skills).

## How these notes are organized

- **[Core](core.md)** explains which decisions belong to the site and how Auxiliary protects files, drafts and public output.
- **[Editor](editor.md)** covers interaction principles, full-screen controls and Studio.
- **[Plans](plans/)** describe work with a concrete goal and a way to verify it. See [Alpha 7 review](plans/alpha-7.md), [Soundings before launch](plans/soundings.md), [field layout and control review](plans/field-layout.md), [media pairing](plans/paired-media.md), [internal linking](plans/internal-linking.md), [routing](plans/routing.md) and [adoption trials](plans/adoption-trials.md).
- **[Ideas](ideas/)** hold proposals without a schedule. See [the UI builder](ideas/editor-layouts.md) and [image suggestions](ideas/image-suggestions.md).

Keep contributor instructions in [AGENTS.md](../AGENTS.md). Keep examples, tests and installation details beside the code they describe. Link to manifests for version requirements.

When work finishes, fold lasting decisions into the relevant guide and remove the plan. Git keeps the history.

## Develop the editor

Use the Node and pnpm versions declared in [package.json](../package.json). From the repository root run `pnpm install --frozen-lockfile`. Save writes to the examples' files. Use a disposable copy for experiments.

### Try the title editor

Run `pnpm dev` and open the printed address. [Vanilla](../examples/vanilla) loads the editor from this checkout for live UI development. Edit the title, reload before saving to check recovery, then save and inspect [home.json](../examples/vanilla/content/home.json). Rebuild and restart after server changes.

To try editor changes on an installed site, install the dependencies in a trusted Auxiliary checkout. Set `AUXILIARY_DEV` to its absolute path for the site's development command only. Check the **Auxiliary editor source** path in the terminal. Restart without the variable to use the packaged editor again. The site's dependencies stay unchanged.

For installation trials, use disposable copies of the [static sites](../fixtures/README.md). For editor experiments, see [Auxiliary Studio](editor.md#studio).

## Give a site agent the Auxiliary skill

The plugin includes the [site setup skill](../packages/vite-plugin/skills/auxiliary/SKILL.md) and the [component skill](../packages/vite-plugin/skills/auxiliary-component/SKILL.md). Installation is optional. The plugin never edits your agent settings.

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

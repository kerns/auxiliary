# Working on Auxiliary

Edit this file for project rules. `CLAUDE.md` is a relative symlink to it. Keep one source of instructions.

Read the [README](README.md) for the workflow and [core principles](docs/core.md) for ownership and success criteria. The [documentation index](docs/README.md) separates plans from ideas. Check the implementation and tests when notes disagree.

## Before editing

- Check `git status`. Preserve existing changes, including edits made through a running example. Never use reset or checkout to resolve someone else's work. Use disposable copies for tests that save content. Commit, push and publish only on explicit request.
- For Vite work, use the [local skill](.agents/skills/vite/SKILL.md). Work on the [installable plugin](packages/vite-plugin). Keep the [installed guide](packages/vite-plugin/README.md), [site skill](packages/vite-plugin/skills/auxiliary/SKILL.md), [component skill](packages/vite-plugin/skills/auxiliary-component/SKILL.md) and [templates](packages/vite-plugin/skills/auxiliary/templates) usable without this checkout.
- Start code discovery with `codegraph status` at the repository root. In an indexed checkout use `codegraph explore` or `codegraph_explore` before text search. Pass the absolute project root as `projectPath` if MCP opened a sibling project. Check current files when the index flags changes. Use `codegraph sync` for pending files or `codegraph index` for changed framework detection. Keep the local index ignored by Git.

## Choose a small change

- Name the editing problem and the smallest behavior that proves it solved. Trace one [entry through the site's views](README.md#pages-collections-and-entries). Keep fixed choices in the template. Put editable choices on the entry, page or shared record they affect.
- Try the installed skills and examples first. Compare platform APIs, a small internal solution and maintained libraries, including existing dependencies. Check documentation, releases, issues, maintainers, licensing, advisories, compatibility and cost. Flag a package that could remove substantial code or risk. Explain what it covers and what we still own. Check upstream fixes before expanding a parser or adding a workaround.
- Get agreement from Codex, Neon and the latest available Claude Opus before implementation. For consequential architecture choices, give independent reviewers the evidence, constraints and proposal. Ask what could disprove it. Resolve disagreement with a focused experiment. Leave unresolved choices open and continue independent work. Routine visual changes need no architecture review.
- Keep alternatives, material objections, evidence and open questions in the relevant [plan](docs/plans/). At each checkpoint say what got easier, what proves it, what remains untested and what the site still controls. Stop when the agreed workflow works.
- Treat earlier projects as read-only references. Prove a pattern on an unrelated site before promoting it. Follow the [adoption trials](docs/plans/adoption-trials.md) and measure framework ports separately. During prelaunch, replace weak APIs directly. Protect content and update examples, tests and instructions together.

## Shared operations

- Direct file editing must work without a running service, import, CLI or MCP connection. Keep formats, fields and publication rules discoverable. Preserve unknown fields, unrelated bytes and unsaved work. Recheck revisions before replacement and surface conflicts. Verify exactly which bytes changed.
- Share validation, conflict handling and operations across interfaces. Keep them independent of React, Vite and transport. Treat JSON as unknown and narrow it. Keep strict checks on for the package, editor, tools and Studio.
- Classify each public operation as read, preview or write. Keep writes in the matching `operation` scope. Exercise each new operation in [core tests](tests/core.test.mjs). Record one outcome per operation or scan including refusals and failures. Log draft transitions without typing events. Never log values, payloads, arguments, credentials or raw errors. A failed log must never lose work.
- Use `--actor agent` for automated CLI work. Never infer identity from a browser or watcher. The CLI does not load site Vite configuration. Check site rules separately.

### CLI changes

Read the [CLI reference](packages/vite-plugin/CLI.md). Identify the job existing commands cannot do. Ask reviewers what they would type for this and adjacent tasks before proposing syntax. Try those commands on a disposable install. Check diagnostics, exit status, structured results and file bytes. Reuse the core operation across output formats. Edit [cli-help.ts](packages/vite-plugin/src/cli-help.ts), run `pnpm cli:docs` and verify the installed executable.

## Editor and Studio

- Follow [editor behavior](docs/editor.md). Keep one session across docks, sheet and full screen. Preserve focus, selection, navigation and typed work. Use the [collection accordion](packages/vite-plugin/README.md#collection-accordion) for existing entries. Keep entry and page saves independent. Keep media crops, captions and live views on individual placements.
- Compose controls inside `Shell`. Use the shared React and Base UI components, `Button`, `Input` and field slots. Follow shadcn Base Nova sizes, round text buttons and mark inline icons. Use `Segments` for short choices, `ScrollingSegments` for overflow and `BackButton` for a chevron with a title. Keep sizing and spacing in [controls.css](packages/vite-plugin/editor/controls.css). Use `--control-height` beside fields and `touch-target` with enough clearance for touch.
- Check paired and stacked controls at phone and panel widths. Align labels, edges and trailing controls. Check a coarse pointer. Suppress long press only on drag handles. Verify selection after release and cancellation. Respect the editor theme and isolate site styles.
- Keep controls, layout and editing operations separable. Sites use public imports. Never patch installed dependencies or copy save and draft logic. Keep local checkout overrides explicit, reversible and absent from production. Never commit machine paths.
- Keep experiments in [Studio](docs/editor.md#studio). Preserve focal point and placement studies. Use one study per card, an accurate preview, the slim Sketches bar and the info button for context. Reuse shared controls. Keep sketches, editor code, private data and write endpoints out of visitor builds. Keep Studio out of the package.
- Keep development separate from installed previews. Use loopback for local previews and a trusted private connection for device tests.

## Verification

- Use the Node range and package manager in [package.json](package.json). On a fresh checkout run `pnpm install --frozen-lockfile`. Run `pnpm build` before individual installed-package tests.
- Name the concrete failure a test catches. Prefer extending a fast behavioral check over snapshots or duplicate assertions. Prioritize data loss, conflicts, privacy and broken installs.
- Run the smallest relevant check while iterating and `pnpm verify` before handing off code changes. Check changed interactions in a browser. Use `pnpm test:browser` for the full top-level browser suite. For documentation alone, verify links and instructions. Report gaps.
- Verify shipping behavior through a normal package install and a clean reinstall. Exercise upgrades against a real customization. Preserve local source and present upstream changes separately for review.

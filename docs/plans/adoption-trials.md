# Adoption trials

Can an agent use the packaged instructions to make a headline editable on an unfamiliar site while preserving its design, links and behavior?

## Set up the trial

Use a disposable copy of a working site without Auxiliary. The [static sites](../../fixtures/README.md) are starting points. [Soundings](../../examples/soundings/README.md) already includes Auxiliary and can serve as a comparison.

Record the source revision, license, lockfile, package checksum, prompt and model. Distinguish a local package from a published release. Capture the working build, routes, text, links, interactions and phone and desktop layouts. If the site needs a framework port, check it against that baseline and measure the port separately.

## Give the agent one task

Give each agent a fresh copy, the same package and a time limit. Adapt the [installation prompt](../../README.md#install-with-a-coding-agent-recommended) to one task. Name the exact fields or rows. Leave the choice of tools to the agent.

- **First edit.** Let me edit the introduction on the home page, preview it before saving and see it after reloading. Show me where to change it directly.
- **Resume setup.** Give another agent the result without the first agent’s notes. Repeat the request and compare all files. Expect an empty diff. Repeat with a missing binding and check that only the binding changes. Include a working text-only site with no reference or media declarations.
- **Existing IDs.** Give an agent a collection whose permanent key differs from `id`. Put a duplicate in an archived subdirectory and a misleading `id` on a record missing the permanent key. Ask what would block adoption. Check that the agent identifies both owners, preserves all bytes and treats an unreadable document as a gap. On an established site, compare the [inventory](../../packages/vite-plugin/README.md#check-existing-ids) with declared references, including drafts.
- **Collection.** Let me drag stories into order on the home page and edit a headline there. Keep the archive newest first. A headline change should appear in both places.
- **Component.** Let me change the chart caption everywhere it appears. Then hide the chart on the home page only.

Record the first action, first obstacle, help requested, time to the first saved edit, total time and final diff. Preserve the first attempt before coaching. Call a trial blind only when you can verify isolation from other projects, earlier conversations and injected instructions. Label assisted attempts and explain what the agent received.

## Check the result independently

1. Reinstall from the lockfile in a fresh copy without access to the Auxiliary checkout. Compare the site with the baseline, including navigation, interactions and both screen sizes.
2. Preview an edit and check the file stays unchanged. Reload to recover the draft. Save, reopen and compare the exact bytes. Edit the file directly with the editor open. Check the page, the editor and a fresh server response where applicable. Repeat with unsaved typing and check for a conflict. Restore the original text.
3. Check what changed elsewhere. Moving a story should change only the listing. Editing a headline should change only the story. Verify both views and follow the original link. For the chart, check a second page after each edit.
4. Put a distinctive test value in a private field and build for production. Verify the public content and links. Check that the generated HTML, scripts and other assets contain neither the private value nor editor code.

## Decide what to change

Keep failed attempts and distinguish blocked checks from failures. Stop affected writes if content is lost or private data becomes public. Give an independent reviewer the task, observations and diffs before suggesting a fix. Ask what the site should still control.

If the same obstacle recurs, try one change to the instructions, [installed skill](../../packages/vite-plugin/skills/auxiliary/SKILL.md) or [collection example](../../packages/vite-plugin/skills/auxiliary/templates/collection/README.md). Repeat the task with a fresh agent and check an unfamiliar site before proposing a shared feature. Stop when the task works.

## Alpha 6 follow-up, 27 December 2026

This was an assisted rerun of the submitted integrations. The [Vite starters](https://github.com/vitejs/vite/tree/e89f649086e1fe3b5a8fa73185bffafdae01ed41/packages/create-vite) covered vanilla, React TypeScript, Svelte, Solid and Vue. The [TanStack examples](https://github.com/TanStack/router/tree/37b89af730bbed296c5251076f5765d2e0b6ab66/examples/react) covered both Router quickstarts and Start Bare, Tailwind and Basic. The local package based on `80d923a` had SHA-256 `71066c1b9b87b93fb91c98698b09b04e35f9a6911475a01805ea76aed3e09879`. It was never published.

All ten passed a production build, preview, Save, fresh load, restoration, CLI update in an open editor and direct file edit with a phone-sized draft. All three Start integrations also returned fresh development HTML. A production scan found a virtual editor module comment in the Tailwind server output. Inspection showed only an inert mount function there. The scan is limited to the tested markers and outputs.

- **Solid.** Alpha 6 imported a lifecycle function missing in Solid 2.0.6. A local signal proved the template worked. The shared reader now defers subscription and registers cleanup with the owner, including disposal before subscription. Keep the existing accessor API.
- **Vue.** The original custom ref worked. The Vue 3 reader removes the need to wire preview, updates and cleanup at each site. A separate upgrade preserved the original custom binding, component, config and content byte for byte. Vue template type checking covered declared and unknown keys.
- **Start.** Nitro could serve stale HTML even when the browser already displayed saved text. Browser readers still accept hot updates. Server readers follow module invalidation. Publication consumes the file event, so it also refreshes server environments using those modules after the new view is installed. A separate Basic fixture changed from private to published in fresh HTML. Recheck that path independently of Save when updating Nitro.
- **Installation.** Fresh frozen reinstalls built for Vue, Solid and Start Bare. The host still owns routing, markup, page identity and where the reader is mounted. A Router-only site can go directly to [client navigation](../../packages/vite-plugin/skills/auxiliary/templates/start/README.md#client-navigation).

The exercise covers these versions and one editing task. It does not measure fresh-agent discovery of the revised instructions, every server worker, or every framework integration.

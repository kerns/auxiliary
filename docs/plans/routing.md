# Who controls a URL?

**Decision for now.** Keep [routing with the site](../core.md). Editing a title must leave the URL, ID and source filename alone. If a site derives URLs from titles, flag that dependency during setup before offering title edits. Keep URL changes out of ordinary Save.

## What we have today

[Soundings](../../examples/soundings/vite.config.ts) maps `/about` to `content/about.md`. The [link picker](internal-linking.md) knows About by a separate ID. Changing its registered destination can update stable links. It cannot create the new page, update the [footer](../../examples/soundings/Issue.jsx) or redirect an old bookmark.

Story URLs use the filename under `/journal/`. Coast lists stories but does not supply their URLs. A move of Coast should leave them alone. A move of Journal could affect every story. Compare the site's actual routes before and after. Never infer parenthood from navigation, collection membership or a shared path prefix.

## First investigation

Use disposable copies. Record how each site gets from one source file to a direct visitor request and a production build. Leave the plugin and the original sites alone.

| Site | Question to answer |
| --- | --- |
| [Static HTML](../../fixtures/README.md) or [Vite with multiple HTML inputs](https://vite.dev/guide/build.html#multi-page-app) | Does the address come from a physical file, a generated output path or hosting rules? |
| Soundings | Trace the [code-defined routes](../../examples/soundings/router.jsx), article picker, navigation and [prerendered output](../../examples/soundings/prerender.jsx). |
| [TanStack Router](https://tanstack.com/router/latest/docs/routing/route-trees) with file routes | Which segments are fixed by route files? Which come from data passed to an existing dynamic route? Check direct requests as well as client navigation. |
| [Next.js App Router](https://nextjs.org/docs/app/getting-started/layouts-and-pages) | Compare a fixed folder with `app/blog/[slug]/page.tsx`. Check [static parameter generation](https://nextjs.org/docs/app/api-reference/functions/generate-static-params) if used. Treat this as a comparison only. |

**Stop at file or code changes.** If the move requires renaming a file, changing a route module, rewriting imports or editing deployment rules, leave the address read-only. An agent can propose a separate site change with a reviewable diff. Avoid a second route table, a filesystem migration or a universal router.

## Smallest proof

1. Change a title. Compare the source diff and public paths. If the title moves the page, stop and record why.
2. Find one published entry whose host already reads a slug from data. Change that one value directly in the copy, keeping its ID and filename. Compare a stable reference with a literal URL. Repeat on an unrelated host before proposing any shared control.
3. Check the old and new addresses on a fresh request and after a clean build. Verify the actual page identity, generated types, navigation, canonical URL, sitemap and sharing output where present. Check drafts stay private. Reverse the edit and compare with the baseline.

Record the source of each URL, exact files changed, required restart or rebuild, failed checks and unsupported cases. Stop for review here. A successful experiment can end with site-specific instructions.

## Before considering an editor action

Require the site to opt in and preview the exact old and new paths, including affected children. Start with one entry and no descendants. Refuse collisions, reserved paths, stale inputs or incomplete checks. Keep [route fields read-only](../../packages/vite-plugin/src/collections.ts) during normal edits. Test recovery in another tab, Back and Forward, failed recovery storage and an in-flight save. A reused URL must never receive another record's draft.

Treat redirects as a separate hosting capability. Offer **Redirect old address** only if the host can serve it, off by default. Check the deployed response, prevent loops and reserved-address reuse, and test withdrawal. Report literal links and external bookmarks as potential breakage. Never silently rewrite prose.

## Client navigation and the editor

The site owns route changes. A client router can opt into [manual mounting](../../packages/vite-plugin/skills/auxiliary/templates/start/README.md#client-navigation) at its persistent root. Ask the editor before leaving and report the public address after the router commits. Keep automatic injection for Vite document navigation. Admin has its own document.

An automatically injected frame can become editable before hydration. Taking it over during a root remount risks losing the only copy of a draft when recovery storage fails. Manual mounting avoids that handoff. The tradeoff is that the panel can appear only after the app starts. A failed startup must leave the site free of an empty dock.

Test direct visits to both pages and entry from an unconfigured route. On React Router and Solid, a missed subscription previously allowed About text into the Home draft. Simulate a delayed transition and check the exact recovery bytes and save requests. Repeat with a shared record and an inline entry. Preserve drafts through Back, Forward and root remounts. Check the same behavior on SvelteKit and TanStack Start. In Start, changing the history key for a panel toggle can reset scroll. Keep the key for changes within the page. Test custom rewrites, masked routes and non-root deployments on the host before enabling this option.

## Inline Edit links

The site owns the destination, placement and colors of [inline Edit links](../../packages/vite-plugin/README.md#inline-edit-links). The editor exposes their visibility on its iframe. Reading the stored preference alone would miss temporary dismissal and routes where the editor is absent. A marker on the frame disappears with it during navigation.

Links can appear after hydration. Check whether reserving space then moves the heading or list. Test the badge with the panel open and closed, including keyboard focus, a narrow screen, both themes and a reload after temporary dismissal.

## Preview across client navigation

Changing a headline or a stage color should update the same entry in a listing. Keep **Drafts / Saved** in the floating menu because the choice covers the whole tab. The site's router, ordering and publication rules still own the list.

The development reader keeps projected changes in memory for public routes and shared records. It compares edited fields with their saved originals when the catalogue changes. Replacing the whole catalogue on every save would otherwise drop unrelated work. Closing an inline form ends its active preview but leaves eligible changes available to other views. A full load rebuilds previews as editors recover their records. Reading all browser recovery copies would also pull in other tabs and stale or private drafts.

The installed Soundings browser test follows a changed story to the journal and switches views without writing. The reader test covers removal, conflicting file changes, other fields and inline collapse. A separate Kerns trial checks the entry title and background together. Server rendering and production continue to use saved content.

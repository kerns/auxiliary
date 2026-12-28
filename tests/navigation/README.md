# Two links to one story

Run `node --test tests/navigation/trial.mjs` from the Auxiliary root. The test creates a temporary magazine menu and story catalog, then removes them. No server or build is needed.

The trial gives each placement an `id`, a `label` and either a story key in `page` or a literal HTTP(S) `url`. Two placements follow the same story when its slug changes. Each keeps its own label. The magazine generates paths and sitemap XML from published stories, including stories absent from the menu.

Follow the [source preservation rules](../../docs/core.md#saving-and-recovery). Parsing and serializing a whole array would lose formatting and could round large integers. Use strict JSON, reject duplicate keys and use the plugin’s existing jsonc-parser ranges to move whole objects between slots or replace one string. A byte comparison covers the original separators, CRLF, escaped text, nested fields and an oversized integer. No new dependency.

The trial uses fs-safe to lock and atomically replace the menu. It checks both files against the opened revision before replacement and rereads them afterward. Outside writers can still race the final check. The site rejects ambiguous or unavailable targets. It leaves HTML escaping and rendering to the caller.

This checks a Node projection and file edits only. It adds no installed API, browser control or publishing workflow. Adding or removing placements and detecting reuse of deleted IDs remain open.

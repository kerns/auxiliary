# Soundings before launch

Use [Soundings](../../examples/soundings/README.md) to show how one magazine is edited. Keep the walkthrough short enough that a reader can try it before they study the plugin guide. Run saves in a [packed copy](../../examples/soundings/README.md#try-a-packed-install).

## Start with the issue

- **Trace a title.** Use the page's own `title` for the heading and the site's title format for metadata. The About link says “About the magazine” while the heading reads “A journal of the coast”. Inferring headings from links would conflate those two choices. An extra editor name would give the author another value to maintain. Check the saved headline and path in search, a draft in the sheet, and the site's short navigation label after a rename. Keep the shared record menu available on sites without admin.

- **Make room for the editor.** The body opts into [Push](../../packages/vite-plugin/README.md#push-and-overlay). Keep the magazine's container queries. Check both docks, resizing, Overlay and closing the panel. On a phone the sheet should leave the page full width.
- **Change the accent.** Set independent light and dark colors for the main horizontal rules and quotation bars. Clearing a color restores the ink for that theme. Keep logo, type and paper colors under the designer's control. Test preview, saving, reloading and a direct edit. Exercise independent theme overrides in the [picker tests](../../tests/describe.browser.mjs).
- **Follow one story.** Change the cover headline, edit its publication date and try Blocks and Markdown on the same draft. Check the original file, cover, Journal and story page. Check recovery and a conflicting direct edit. The filename sets the address. The catalog resolves the stable story ID to that address.

## Format one paragraph

Codex, Neon and Opus agreed on explicit [inline text](../../packages/vite-plugin/README.md#inline-formatting) for described fields. A blanket change to wrapped text would reinterpret existing strings. A single paragraph keeps the original file contract and lets the site choose its container. Use the existing Markdown parser, selection toolbar and address control. The optional React renderer has a separate package entry so non-adopters keep their existing module declarations and visitor bundles.

Reviewers disagreed about deferring every link. A second portfolio fixture has one external link in an introduction and six in a quote, plus an emphasized word in another introduction. Emphasis alone would expose link markup. The agreed scope covers literal addresses. Stable references still need projection, usage tracking and checks on moves and publication. Keep those in articles and dedicated link fields. Leave multiline introductions with the site's existing renderer.

Use Coast and Islands for the section page, linked shelf and plain metadata. Leave Journal and the story summaries unchanged. Check [the readers](../../tests/inline-text.test.mjs) and [the installed editor](../../tests/inline-text.browser.mjs), then compare the same non-adopting production build before and after the package upgrade.

## Switch the magazine theme

Try the [paired illustration](../../packages/vite-plugin/README.md#light-and-dark-media) for **Cold morning** on the cover, The long way north and Before the gulls. A single footer button cycles through both versions and Auto without changing device settings. Auto uses the system preference. The original SVG remains the fallback and the sharing artwork. [Picture.jsx](../../examples/soundings/Picture.jsx) chooses the source and keeps one img for crop and alt text.

Check both themes before and after navigation and reload. Preview the other version in the media library without changing the visitor preference. No ID, saved framing or caption should change.

## Keep the other examples focused

- **Links.** Use the existing Markdown link editor for the contextual links in About. If an article has genuine further reading, try an optional [ordered link list](../../packages/vite-plugin/README.md#link-fields) there. Declare its references, check a renamed and an unpublished target, and omit empty results. Keep Previous, Next and the About route in the template.
- **Card destinations.** The Voyage tide slider and distance button already have jobs. Keep Voyage unlinked. [Destinations](../../packages/vite-plugin/README.md#give-individual-cards-a-destination) are optional on JSON media collections. The host can suggest a target on add. It decides how to render a resolved link. The library item stays reusable.
- **Optional trial after launch.** If the [placement tests](../../tests/links.browser.mjs) need another consumer, try linked details on a disposable [MA](../../fixtures/ma/index.html) copy and preserve both originals for [adoption trials](adoption-trials.md).

Before release, rerun the documented pack and clean reinstall steps. Check visitor output for a private draft marker and editor code. Keep the root README focused on the first useful edit and put detailed recipes in the installed guide and skills.

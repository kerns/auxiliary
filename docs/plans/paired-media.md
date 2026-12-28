# Pair media in the editor

[Catalog pairing](../../packages/vite-plugin/README.md#light-and-dark-media) supports an optional light or dark version. The next question is how to attach or detach an alternate from Media while an editor is open.

## Current boundary

An alternate shares the original ID, framing, organization and references. A second library item would split usage counts. Including both files in the original's revision would invalidate saved crops on attachment. Instead, the alternate has its own revision for previews and file checks. The site supplies its active theme, playback URLs and live components.

The catalog checks the declared dimensions of paired images. Equal dimensions alone cannot establish that the artwork lines up. Compare the same crop in both versions. Use separate assets for different compositions.

Beside a page, default to the theme detected on the site even when the editor has a different appearance. Standalone admin uses the editor theme. Starting with the first file would show the wrong rendition for pairs whose alternate is light. Preserve a manual preview, a focused color input and explicit links to individual fields. Keep sharing cards faithful to the image the site publishes.

The installed [browser test](../../tests/paired-media.browser.mjs) exercises a disposable Soundings site. The [core tests](../../tests/paired-media.test.mjs) cover file replacement, detachment, saved references and Trash.

## Managing existing files

The local Node API uses the same catalog rules as a direct edit. Preview and apply are separate so a caller can check the previous version before replacing it. The write rechecks the catalog revision and hashes of the images and thumbnails involved. Detach checks the catalog alone so a missing file cannot block recovery. Keeping the original and alternate on disk also protects other uses of the same paths.

The preview button switches the displayed image without editing the record. A future management control belongs in the item editor, where the editor can see the shared crop in both versions.

## Before adding an upload button

- Show both versions before accepting a new original. Verify actual size and kind during import. Reuse photo preparation and exclusive file creation. The normal import completion path creates a new item, so it cannot finish an attachment.
- Check both the catalog revision and the primary bytes again at write time. Test stale input, interrupted imports and preservation of neighboring JSON bytes.
- Detach only the alternate property. Explain that the public files remain accessible.
- A running editor currently requires a Vite restart after an asset declaration changes. Prove draft recovery with another tab open before changing this behavior.

## Browsing mixed media

Switching from a picture to a catalog source removed the Edit row and moved the arrows by 44 pixels on a phone. Keep one metadata form. Disable Edit when there is no framing tool and keep type-specific facts below the fields.

A site can use a catalog label as public alt text. Changing that label from Media would silently change the page. Sites can register private title and credit overrides on the existing defaults record instead. Keep unregistered fields disabled. Test save, clearing and search by the old label without changing a placement or the catalog. A source appended during development needs the field list to refresh before its new controls are editable.

### Related editor decision · paired colors

Reuse the contrast icon for switching between two adjacent described text fields. Each remains a separate key and keeps its own label, focus and draft. A hidden error or a lost focus target would make the toggle worse than separate controls. Reveal both fields if either needs attention and indicate edits on the other mode. Keep ordinary single colors and dates usable on their own. Site templates own defaults, validation of color syntax and foreground contrast. The browser test in `tests/describe.browser.mjs` covers the paired control and exact save. Soundings exercises dates on a story.

The swatch and the site previously recognized only six-digit hex. HSL could be saved as text while the site kept showing the fallback. Use one optional `colorHex` helper in `/theme` for the native picker and server-rendered templates. Browser-only color conversion would leave server rendering out. A full CSS parser would cover formats the opaque picker cannot represent. Keep the typed string and site fallback independent. The picker tests cover conversion, focus and exact saved values.

The native color input emits hex even when the editor starts with HSL. On a picker change only, convert that result back to opaque HSL for HSL fields. Treat unitless saturation and lightness as percentages in the helper. Templates that set raw CSS should use standard percentage syntax. Typed text and unsupported values survive unchanged.

## Component picks

A site can reuse a Live source's alternate poster on a pick. The source supplies the pair explicitly because unrelated collections can share an ID. A separate capability flag could drift from the available stills. The site owns rendering and captures. The editor only loads stills.

Test both the list and grid. The preview button must be a sibling of the selection button, with independent focus and no selection or draft change. The installed picker test covers this with a site-supplied pair. The paired media test covers the same interaction on a Live catalog item.

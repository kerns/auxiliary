# Internal linking

## Editor checkpoint

The [link editor](../../packages/vite-plugin/editor/LinkEditor.tsx) searches the site's [public destinations](../../packages/vite-plugin/src/inline-links.ts) by title, group or path. It shares the global finder's layout. The global finder can navigate to drafts, so its results stay separate.

Selecting **About the magazine** stores `/_ref/magazine/about`. Choosing **Use this URL** for `/about/` stores the literal address. The site supplies the current address for each stable ID. Neither choice changes a route.

The [installed block test](../../tests/blocks.browser.mjs) covers keyboard and touch selection, cancellation, literal addresses, saved story IDs, landmarks and unlinking. The [prose test](../../tests/references/prose.mjs) checks a moved and withdrawn destination.

## Follow-up fixture exercises

- Try duplicate titles and a fixed page in a disposable [Soundings](../../examples/soundings/README.md) install. Check the exact Markdown after reopening and recovering a draft.
- Change a fixed page address in the fixture configuration while keeping its ID. Rebuild and compare the stable link with a literal URL. Verify the saved article stays byte-identical.
- Keep URL editing separate. Follow the [routing investigation](routing.md) before proposing a control.

## Links outside prose

On the disposable Vanilla install, adding a row to a two-text list immediately produced “Fill in or remove the empty row”. A link should enter the draft only after the author chooses a destination and confirms. Reuse the prose search for single destinations and ordered links. Keep the label when changing the destination. Leave generic lists alone.

The initial proposal used an editor hint. Independent review caught two problems. Public readers have field descriptions but no editor layout, and the file-only reference report has neither. A raw reference could reach visitors or go unreported when withdrawing an entry. Use a semantic link description with the existing string or ordered row storage, and declare structured occurrences in projects that use reference reports. Check agreement at registration. A literal-only picker would avoid the extra checks but lose identity as soon as a route moves.

- A pasted path stays literal. Only an explicit result creates a stable reference. Separate the optional fragment from the encoded ID. A fixed landmark already owns its fragment.
- Use the same public projection for preview and build. An unavailable target loses its public URL. Retain the source for repair, and refuse extra copies of unavailable references at save.
- Validate structure locally. A suffix list cannot prove reachability and can reject local hosts or newly delegated domains. The site owns navigation and rendering.
- Check cancel, label-only edits, changing destination kinds, reordering, recovery, moves, withdrawal, unknown keys, and an unrelated list on installed hosts. Check the visitor bundle for private references.

## Contextual link editing

The global finder’s fixed top inset left a growing gap above Add link as matches disappeared. The field editor now uses the same native dialog as other edits, placed relative to the trigger. Keep the search still when opening upward and fall back to the editor frame on short sheets. See [dialog placement](../editor.md#where-editors-open).

A bare domain can also be the title of a page. Search the original input and show matching site destinations before the inferred HTTPS option. Only selecting a site result creates a stable reference. Show the complete proposed URL and omit the scheme from fallback web labels without saving generated text as an explicit label. File validation stays unchanged.

## Optional destinations on media cards

A media asset can appear twice with different destinations. Keep the existing picker and store one optional address per placement. A mixed picker of projects, posts and media would also require rules for choosing and updating teaser artwork. Leave that workflow open until a site needs it.

Review identified two ways an author's choice could disappear. Inferring during rendering would undo a clear, and retargeting on replacement would change where a card leads. Use a host suggestion only on initial add, then preserve the stored choice. Keep the feature opt-in for JSON collections, with one declaration for the editor, projection and reference checks. Surface drafts for recovery if the declaration disappears.

The installed vanilla fixture checks two uses of one video, a cleared suggestion and an external destination after reload. Check the host's public URLs before and after migrating existing cards. A missing target must leave a plain card and keep its editable source reference.

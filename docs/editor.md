# Editor behavior

Use one editing session as the author moves between the dock, mobile sheet and full screen. The site chooses [field placement](../packages/vite-plugin/README.md#group-fields-in-the-editor). The session determines what Save and Discard affect.

## Docking beside the site

The site chooses [one stable wrapper](../packages/vite-plugin/README.md#push-and-overlay) before mounting. Auxiliary owns the temporary margin. A global body rule could replace site margins, and forcing the site to maintain editor CSS makes redesigns fragile. Check for a single marker when docking and when opening the menu. A custom layout takes priority so it never reserves the width twice. Keep the prepaint reservation and the mounted panel in sync. Test a host with its own margin reset and a host that mounts after hydration.

## Button groups

Give a horizontal row of related actions the `button-group` class. [Shared controls](../packages/vite-plugin/editor/controls.css) set the alignment and spacing. Compact groups use `--button-group-gap` (0px by default) for adjacent icons and tabs. Choose `data-spacing="standard"` for separate actions such as the block buttons (6px) or `data-spacing="spacious"` for items such as media folders (8px). [ChipTrack](../packages/vite-plugin/editor/ChipTrack.tsx) requires an explicit `spacing` choice.

Use `row-gap` when actions wrap. Leave space between the group and any neighboring label or field. For touch, expand into free space above and below each button and test both sides of the boundary between actions.

Use [Segments](../packages/vite-plugin/editor/Segments.tsx) for a short choice and `ScrollingSegments` when the labels may overflow. Choose `compact` for a smaller text switch. Keep the track distinct from its surroundings and let the shared control set the shape, spacing and selection colors. Leave room for a 44px touch target.

## Controls on the page

The sheet shows the page title as a plain heading while you type. Use **Find content** or admin for site-wide edits. On sites without admin, the toolbar opens the single shared record or offers a **Shared settings** menu for several. Pages and search keep the saved title and mark pending edits. The front page keeps its headline under **Front page**.

With admin enabled, the sparkle opposite the sheet title copies context for the entire entry. While the entry has unsaved changes the title stays in view above the fields. Check that **Unsaved** opens the same comparison from the title and footer, including after reload. Conflicts keep their separate review controls.

The floating menu controls **Show edit buttons** and **Preview** independently. Hiding buttons leaves the current preview and draft intact. Choosing **Saved** leaves the form editable. Check both with the panel open and closed.

The site places and styles [inline Edit links](../packages/vite-plugin/README.md#inline-edit-links). The editor exposes their visibility through the iframe’s `data-aux-edit-buttons` marker. Keep hidden links out of the tab order. Test the pencil and label against the actual background on hover and keyboard focus, including inside rows with their own link styles.

On a client router, **Page follows editor** starts on. Turn it off and use two `data-aux-edit` links on a listing. Check that the listing stays in view, each preview updates its own card and saving writes only the selected entry. Changing panel size keeps the selection. Closing the panel clears it. Switch back on to follow the next Edit link.

While editing beside a page, [paired media and colors](../packages/vite-plugin/README.md#site-theme) follow that page. In standalone admin they follow the editor. Switching a poster preview leaves the site's theme and the selected ID alone. Keep a focused color input visible through a theme change.

## What stays together

Fields in a record share a draft. Mark collapsed groups with unsaved changes. Closing a group or hiding the editor keeps the work. In a [collection accordion](../packages/vite-plugin/README.md#collection-accordion), the page owns its selection and order. Each open entry owns its content, revision and recovery copy. With both drafts open, check that each **Unsaved** button shows its own file. Saving or discarding either draft from the comparison must leave the other alone.

[Copy context](../packages/vite-plugin/skills/auxiliary/SKILL.md#find-the-owner) identifies the current record, group, field or placement. Use project-relative paths and stable identities where available. Include change status and leave draft text in the browser. Keep copying independent of selection, dragging and opening the row.

## Draft recovery and conflicts

Return with the same browser profile, origin and project path. Switching between localhost and an IP address changes the origin. Recovery needs browser storage and Web Locks on a secure origin. Clearing site data or ending a private browsing session can lose work. Save before moving to another device.

Choose **Unsaved** to review a file. In admin, **Save and continue** writes the displayed file, then opens the next review. Check other tabs and unapplied captions separately. Typing during a save leaves a new draft. If a changed field is no longer available, restore its configuration to recover the edit.

Compare overlapping changes before choosing **Keep my edit**. An article or media collection counts as one field. Saving the draft can replace another edit anywhere in that field. Keep unrelated changes intact. Confirm Discard before clearing a draft.

## Full-screen controls

[FocusField](../packages/vite-plugin/editor/FocusField.tsx) opens a native dialog around the mounted control. The shell sizes its frame. Keeping the same control preserves local state and selection. Creating a second editor or moving a field can reset native Undo. Done or Escape returns to the form. Save remains with the owning record.

An ordinary front matter list can [opt in to expansion](../packages/vite-plugin/README.md#expand-a-list). Keep errors visible in the dialog. Enter in a text input and the Save shortcut must never submit a hidden form. The [browser checks](../tests/describe.browser.mjs) cover open rows, selection, validation, recovery and keyboard return.

The same wrapper worked around the Workflow Evolution timeline in a disposable build with a custom JSON binding. The trial covered editing years, recovery, conflicts and a targeted save. A site cannot install that panel through component registration. The [layout idea](ideas/editor-layouts.md) records the remaining questions. Physical phone behavior for that trial remains unverified.

## Interaction checks

- Align Add and Choose actions with the start of the field, directly below its label when empty. Keep the same leading edge as items are added.
- Show **Select an item** at the start of an empty single-entry picker. Reserve the slashed empty swatch for color fields.
- Use the default switch for form fields. In block headers use [Switch](../packages/vite-plugin/editor/Options.tsx) with `size="xs"` and leave room for its full touch target beside the drag handle.
- Keep keyboard order consistent with the visible form. Return focus to the initiating control after a dialog. Keep control labels and paths unselectable while swiping. Preserve ordinary touch scrolling and native text selection in inputs, textareas, rich text and draft recovery text. Limit long-press blocking to drag handles.
- Give drag targets clear feedback. Cancellation leaves content in place. Provide a keyboard or menu alternative to dragging.
- Use [field errors and status notes](../packages/vite-plugin/editor/StatusNote.tsx) beside the problem. Keep the input intact, explain the blocked action briefly and give the author a way to recover.
- Compare a narrow sheet with a wide panel. Include a coarse pointer, keyboard, reduced motion and a software keyboard where available. Distinguish device tests from simulation.

## Where editors open

Keep immediate choices in a popover beside the field. For edits with their own confirmation, keep native dialog focus and dim the surrounding editor. Anchor link fields and placement details to the launching control with an 8px gap on the roomier side. Keep the search position steady while filtering. When neither side offers 320px, use the editor frame with a 12px inset. Keep global search and large media browsers independent of the trigger. An admin placement opened directly stays inline.

## Studio

Run `pnpm studio` and use the address printed by Vite. Open `/studio` for the [sketches](../packages/vite-plugin/studio/registry.ts). The info button explains each study. Treat the sketches as interaction references. Keep their code and assets outside the plugin and visitor builds.

Open `/` to try the editor on a local copy of the [starter article](../packages/vite-plugin/studio/starter.md). Save writes to the ignored `sample.md` in the same folder. It survives a restart. Open `/try-layout` before typing to arrange the same fields. The arrangement lasts until reload. A draft disables Arrange to protect Undo.

After changing a study, check its card and run `pnpm studio:previews` with Studio running and Playwright Chromium installed if the preview needs updating.

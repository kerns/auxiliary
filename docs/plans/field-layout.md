# Field layout and control review

A narrow editor should leave enough room to read a value, change it and reach its actions. A site can ask for a fraction of a row. The editor knows the space it actually has, including inside the dock, a phone sheet or an accordion.

## Which fields can share a row?

Use these as starting points when composing a group. Keep the default full row when the content is unknown.

| Control | Good starting width | What to watch |
| --- | --- | --- |
| Short text, number-like strings, short choices | Third or half | The longest realistic value and translated label matter more than the field name. |
| Switch | Third or half | Align the switch with the neighboring input. A lone full-row switch can sit beside its label. |
| Single entry with a thumbnail | Half | Allow the title to truncate and keep the action reachable. |
| Date, color, paired colors | Half | Reserve space for the picker, contrast and clear actions. Keep a pair together. |
| Long, wrapping or formatted text | Full or half | Count readable characters and check expansion. Short standfirsts can share a row. |
| Single destination, link list | Half or full | Keep the destination identifiable and the edit and clear actions separate. |
| Repeated text or structured rows | Full | Handles and remove buttons compete with the typing area. A roomy panel can take two. |
| Multi-select, ordered entries, media placements, picture tools | Full | Check populated rows, drag controls, replacement, crop and empty actions. |
| Markdown body, Blocks or source | Full only | The same field changes modes. It must accommodate the toolbar, source editor and insert targets. |
| Group, card preview, custom control | Full by default | A preview has its own layout. A custom control needs measurement with its real actions. |

## Findings across the design system

- **Foundations.** Keep the shared light and dark tokens, 44 px field height, 32 px inset button and field-sized toolbar action. These solve different alignment problems. The extra-small block switch is a visual size. Check its hit area separately from its track.
- **Composition.** The six-track grid in [layout-grid.css](../../packages/vite-plugin/editor/layout-grid.css) already responds to its container. Use the same earlier breakpoints for picker rows, lists, ordered entries and media controls. Thirds become halves below 756 px and compact fields in these groups stack below 500 px. This deliberately reflows neighbors and can add height. Separate unrelated compact fields into their own group when density matters.
- **State.** Keep required, invalid, dirty and unavailable states in the same field structure. Test a long alert and a recovered value before shrinking a control. Conditional visibility and a closed section must retain drafts and an error must be reachable.
- **Interaction.** Keep focus visible in both themes and allow text selection in editing surfaces. Test keyboard traversal and touch cancellation separately. A measured button rectangle cannot establish that its touch target is unobstructed.
- **Navigation and layers.** [Editor behavior](../editor.md) covers the common session and placement rules. Check mobile keyboard height, sticky search, nested dialogs, focus return and save bars together. They depend on the visible viewport and stacking order. A field width cannot solve them.
- **Studio.** The inline layout study has a separate width type and an optional full-width predicate. Some sketches use a two-column grid. Before shipping any layout designer, derive its choices from the editor contract and exercise the live layout with actual controls. Keep the two-column experiments separate.

## What to address next

1. **Keep the real grid and Studio in agreement.** The current reflow rule looks inside a group for CSS classes. A new component or a wrapper rename can silently miss it. First give Studio the same width choices and a test with an actual ordered list. If control-specific selectors continue to grow, let each affected control declare that it needs room for actions. The grid should still decide when to stack.
2. **Check focus and touch where controls meet.** The block switch draws a 28 × 16 px track and extends its target to 44 × 44 px. The shared touch button only extends vertically. Test the boundaries between a switch, a reorder handle and Remove before reducing row height. For the article source editor, compare its local focus outline with the shared input ring in both themes. They currently repeat literal colors.
3. **Make overlay choices explicit.** The shared dialog supports inline, anchored and centered presentations. Inline uses a nonmodal surface and bypasses anchored positioning. Use an anchor for a field-local edit and a modal for an interruption that blocks the rest of the session. If call sites start combining incompatible options, use a small union for inline versus modal props. Keep the final above-or-below decision in the browser.
4. **Preserve the simple primitives.** Button variants, the optional extra-small switch and generic segments already encode meaningful choices. A global density setting would affect unrelated tasks. Improve action spacing or wrapping where a concrete control fails first.

## Where types help

Use the public type at the declaration site so errors point to the choice the author made.

```ts
import type { EditorField } from 'vite-plugin-auxiliary'

const story = [
  { key: 'title', width: 'half' },
  { key: 'body', blocks: true, width: 'full' },
] satisfies EditorField[]
```

TypeScript now rejects a narrow width with explicit `blocks: true`. For described fields the kind and placement can come from different objects. The page or collection registration checks the resolved Markdown body, including raw source mode and JavaScript configurations. A JSON property named `body` can still be a short string. Keep paired-field adjacency, repeated keys and file-format checks at runtime. Rejecting every narrow list or long text box would rule out useful layouts on wide screens.

The next useful type check is a field key that must belong to a known description. Try it on an ordinary object, a computed collection and a group before changing the public API. Preserve lists of field names and dynamic sites. Avoid a second catalog of field kinds just for layout.

## Evidence and limits

A disposable installed site exercised short and long text, inline formatting, switches, choices, date, paired color, links, lists and the full-width article. A second probe exercised Soundings home, Journal, North Head and Coast. Both varied the grid from 260 to 800 px at twelve widths around the breakpoints, in light Chromium and dark touch-enabled WebKit. The probes varied requested widths in isolation and measured horizontal overflow and control edges.

At a 270 px grid a compact list left about 35 px for typing. A populated Coast order control overflowed a 129 px column by 50 px. After reflow neither probe found horizontal spill. [Installed browser checks](../../tests/describe.browser.mjs) cover the narrow list and date. The measurements used simulated container sizes. They do not establish legibility, every theme and browser pairing, physical iOS keyboard behavior, or every combination of custom controls and translated labels.

Next, inspect keyboard and touch interaction on actual devices, then evaluate combinations with long labels and errors. Keep one example of a failing workflow for each change.

## Formatted introductions

Use a separate paragraphs format on a long string. Changing every wrapped field would reinterpret plain copy, and changing the existing inline format would break its single-paragraph fallback. The host chooses formatting and renders the paragraphs. The editor shares the selection toolbar and preserves empty paragraphs through Enter. Verify a last-paragraph link, undo, reload and unsupported source in the installed text tests.

## Collections below page fields

A chronological index needs an editor for each entry, but has no saved sequence. Use `editor.collection` to name a source in the site's display order. Reuse the accordion, route checks and entry sessions. A manual ID list would introduce a second order that could drift from the site's dates. Reserve the existing multi-pick control for a page that owns order or selection. Keep the source out of the page's editable keys, guard against opening another listing inside an entry and distinguish a failed read from an empty list.

The installed Journal test changes a date with an unsaved page title and checks the new row order and both files. Plain fields align with the title. Nested cards retain their own inset. A page and its rows each have context, so the collection label needs no separate action. The site still chooses eligible entries, ordering and public presentation.

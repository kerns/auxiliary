# UI builder and editor layouts

**Deferred.** Revisit when a site needs a layout the installed editor cannot express. No implementation is scheduled.

> Put Featured and Layout side by side. Show Badge only when Featured is on. Group the remaining settings under Details. Let me expand Links to full screen.

An agent editing site configuration and a person arranging fields in Studio should be able to produce the same `editor.fields` layout. Changing the arrangement should leave the content files untouched.

## What goes where

- **Controls** edit values. Start with the [available fields](../../packages/vite-plugin/README.md#describe-the-fields), including switches, choices, text, lists and pickers. A site may need a custom control for something like the Workflow Evolution timeline.
- **Layout** puts controls in order, sets widths and groups related fields. The site owns these decisions. Keep field keys stable when moving a control.
- **Presentation** gives an eligible control more room. [Full screen](../editor.md#full-screen-controls) should preserve the mounted control, focus and selection. Expanding a list and editing a custom timeline are separate use cases.
- **The editing session** owns drafts, recovery, conflicts, Save and Discard. Hiding a field must preserve its value and any unsaved edit. Make hidden changes discoverable. Opening a group or expanding a control must never change which record Save writes.

## Where we left off

The [installed layout](../../packages/vite-plugin/README.md#group-fields-in-the-editor) supports field order, full, half and third widths, and one level of collapsible groups. The [Field designer](../../packages/vite-plugin/studio/studies/Designer.tsx) also lets a person rearrange fields and try a conditional Badge. Date, color and range controls remain Studio experiments.

**Copy layout definition** currently emits the [sketch's own format](../../packages/vite-plugin/studio/studies/layout.ts). The plugin rejected both Compact and Grouped as copied. It accepted their order, widths and groups after translation. The `when` condition has no installed equivalent. Flag that gap explicitly so an agent cannot silently lose the behavior.

The study drew on [Statamic Blueprints](https://statamic.dev/content-modeling/blueprints), [Kirby fields](https://getkirby.com/docs/guide/blueprints/fields) and [Pages CMS](https://pagescms.org/docs/configuration/) to separate layout from stored values. The [file-backed trial](../../packages/vite-plugin/studio/LayoutTrial.tsx) also exposed a risk to native Undo when moving a field during an edit.

An earlier partial save lost an unsent edit after reload. If scoped saves return, update the recovery baseline only for submitted fields. Close a changed group, save another field and reload to prove the hidden edit survives.

## Smallest useful experiment

1. On a disposable site, ask an agent to arrange the example above using the installed plugin. Record which parts require custom code.
2. Try exporting the supported layout directly from Studio. Use it unchanged in the same site. Report any unsupported behavior before applying it.
3. Check keyboard order at phone and panel widths. Recover a draft after changing the layout. Expand and close Links, then save one edit and compare the file bytes. Confirm unrelated fields survive.

Stop once the two paths agree on the supported layout and the remaining gaps are clear. Decide separately whether conditional visibility, another control or a custom panel is worth building. Keep the site in charge of rendering and publication.

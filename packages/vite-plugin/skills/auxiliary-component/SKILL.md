---
name: auxiliary-component
description: Use when moving an interactive component into an Auxiliary site, offering it in Add media, supporting light and dark themes, or deciding which placements share editable settings.
---

# Add a component

Start with one working example. Trace the visitor interaction to its renderer, assets and data. Determine which of these jobs the request includes. A fixed component can skip the picker. A selectable component can keep its own fixed settings.

## Move the renderer

Keep the component in the receiving site. Identify its runtime packages, fonts, theme selectors, CSS processing, local helpers and browser APIs. Check imports from outside the folder, including aliases, global styles and asset globs. Keep shared helpers with the set that needs them. State what another site would have to copy and install.

Test the smallest portable unit in a compatible host without the old router or CMS. Mount two instances. Interact with one and check the other. Check the first server render, hydration, keyboard use, narrow layouts and missing assets where applicable. If a port requires the old site’s infrastructure, record the missing dependency before widening the task.

## Offer it in Add media

Skip registration for a fixed placement. Otherwise inspect the site’s renderer and `auxiliary.images.json`. Reuse the existing source ID, or choose a stable one. A component ID identifies the renderer. An entry ID identifies content. A route can change independently of both.

For example, merge this item into the catalog’s `sources` array.

```json
{ "kind": "Live", "id": "tide", "label": "Tide table", "thumbnail": "/components/tide.webp" }
```

Use a still in the picker. Look for an existing poster or video cover first. For a new poster, capture the component in the site's own preview with public sample data. Wait for fonts, images and the intended state. Check the center crop at picker size. Save the approved still under `public/` and set `thumbnail` to its root-relative URL. The example expects `public/components/tide.webp`. Omit the optional key until the file exists. Never overwrite chosen artwork during a build.

## Follow the site theme

Check the running component, the editor poster and each site placement separately.

- **Live view.** Inherit the [site theme](../../README.md#site-theme) through `color-scheme` and site variables. If the component should blend into the page, keep its background transparent and inherit the text color. Leave an empty [background override](../../README.md#native-date-and-color-pickers) unset. Copying today's page color into content breaks inheritance when the palette changes. For canvas or script rendering, redraw in place when the resolved colors change, including after clearing a custom fill.
- **Editor poster.** When appearances differ, capture both at the same size and state. Register [paired posters](../../README.md#light-and-dark-media) on one Live source. The pair supplies the contrast icon. For a component `pick`, return `{ id, label, poster: thumbnail, alternate }` from that source. Omit `image`. A component that follows the theme but has one poster still works and shows no switch.
- **Site placement.** For a still, use `mediaForTheme(source, theme).thumbnail` from `vite-plugin-auxiliary/theme`. Keep the source ID for renderer lookup. If a tile uses a recording, keep that view in both themes unless the site provides separate recordings.

Set the site theme opposite the system preference. Switch themes with the component running. Check that interaction state survives and the selected field, picker, library and site stills follow the site. Preview the other poster locally and confirm the selected ID and site theme stay unchanged.

## Render a placement

The site maps `tide` to a renderer. Keep executable code out of the catalog. For a new catalog, follow [Start without photos](../../README.md#start-without-photos). For an existing catalog, see [registration and CLI checks](../../README.md#register-a-live-component).

Choose the component in a declared media field. Each placement has its own key, even when two placements show the same component.

```json
[{ "key": "morning", "ref": "tide", "caption": "High water at the pier" }]
```

Render by `ref`, key the row by `key` and keep the caption on that row. Offer [named views](../../README.md#offer-a-choice-of-live-views) only for variants the site renders. Check the default view, every declared ID and view, and what happens if a renderer is missing. Avoid wrapping interactive elements in a link.

A thumbnail identifies a component in the picker. A view controls how one placement appears on the site. For example, support Poster by rendering the still without mounting the component. Offer Video only when a recording exists. Keep the existing default in each context and pass the placement’s `view` through every template. Switch one of two placements, save and reload. Verify the other keeps its original behavior.

## Make data editable

Ask which uses should change together when ownership is unclear. Keep a shared setting in one [record](../auxiliary/SKILL.md#scaffold-component-settings), a page or entry choice in its own file, and transient visitor state in the component. Use the site’s existing reader. A direct import of a whole source file can expose private fields.

Use [supported fields](../../README.md#describe-the-fields). For a [full-screen list](../../README.md#expand-a-list), set `expandable: true` on its entry in `editor.fields`. For structured JSON that needs its own controls, use a trusted development-only [site panel](../../README.md#edit-structured-json-with-a-site-panel). Validate and project only public editable keys, preserve stable row IDs and test source diffs after reordering. Keep draft recovery and Save in Auxiliary. Avoid importing editor internals or adding a second writer.

## Verify the requested change

On a disposable copy, preview an edit, reload before Save and check recovery. Compare the file before and after Save. A placement edit should affect only that placement. A shared setting should update both uses. Check a fresh request as well as an open tab. Build the site and inspect visitor output for private data and editor code. Report which interactions worked and which dependencies remain.

# Collection accordion

Use this when a page lists existing entries. The sheet and admin share the same rows. Each row opens the entry's own fields. A poster image is optional. In Manual, the grip moves a collapsed row by drag or with ↑ and ↓. **Save page** writes the sequence of IDs. **Save entry** writes the original entry.

If entries have a publication state, include only the exact published value in your source and visitor list. A test that merely excludes drafts can expose entries in Trash.

Use a normal multi-pick when the editor should select a subset. Use a media collection for images, video or live components with per-placement settings.

## Start with a hero

Use the `/` page in [editor.mjs](editor.mjs). With `orderBy: 'manual'` there is no sort menu. The source can return just the `items` array. You can omit dates, the gallery page and the `sorts` and `orders` code if all you need is a short sequence of slides. For a list of simple inline values with no separate entry files, use a regular list field instead.

## Add a gallery with its own order

Copy [editor.mjs](editor.mjs) and [gallery.mjs](gallery.mjs) into a new site folder such as `gallery/`. Adapt the IDs, page keys, file paths and public fields to the existing site. Leave installed files untouched. Reuse an existing page registration when the entry already has one.

For an empty test site these are the four input files. Keep them outside `public/`.

| File | Contents |
| --- | --- |
| `content/home.json` | `{"workIds":[]}` |
| `content/gallery.json` | `{"order":"Newest first","workIds":[]}` |
| `content/a1.json` | `{"title":"Dunes","date":"2026-04-04"}` |
| `content/a2.json` | `{"title":"Tide","date":"2026-05-04"}` |

Point the example poster at an existing still in place of `/dunes.svg`, or remove that map entry. The second row demonstrates a text-only accordion. Use root-relative paths or HTTP(S) URLs. A poster identifies an entry in the editor. It has no effect on the visitor layout or the saved IDs.

Import the editor setup in the Vite config. With a config at the Vite root, add this plugin to the existing plugin list.

```js
import { auxiliary } from 'vite-plugin-auxiliary'
import { galleryEditor } from './gallery/editor.mjs'

const gallery = galleryEditor(import.meta.dirname)
// Inside plugins
auxiliary({ admin: true, ...gallery })
```

If Auxiliary is already set up, merge `gallery.pages` and `gallery.sources` into the existing configuration once. Check for duplicate keys and files. The host provides the routes. Registering a page alone does not create one.

## Keep the site's renderer

```js
import pages from 'virtual:aux/pages'
import { galleryItems } from './gallery/gallery.mjs'

const hero = galleryItems(pages, '/')
const gallery = galleryItems(pages, '/gallery') // each row carries id, page and work
```

The two pages share entries. Each owns its own `workIds`. To mirror the gallery on the homepage, render the gallery list in both places and skip the independent home field. The optional gallery menu uses the same site functions to sort the public rows and send each order to the editor. An automatic order is a list of current IDs computed at read time. Only manual positions need to be saved.

Pass the rows to the site's existing components. Keep `editor.mjs` out of visitor code. For live preview, apply the listing draft before calling `galleryItems`. Then overlay the open entry's `detail.values` on the matching row's `work` for display. This keeps a card in place while you change its date or title. Saving the entry updates the order in both views. Check that `detail.parentPage` matches the listing and `detail.page` matches that entry. Empty values clear the preview. Follow the [preview and refresh instructions](../../../../README.md#make-one-heading-editable) for file changes.

## Check the result

On a disposable copy, open `/?aux_editor=panel`. Move Tide first in the hero and save. Check the home file and leave the gallery file alone.

Open `/gallery?aux_editor=panel`. Tide comes first by date. Title A–Z puts Dunes first. Return to Newest first. Choose Manual and move Dunes first. Save the page, reload and verify that only the listing changed. Change the page order again and edit Tide’s title. Choose **Unsaved** in Tide’s row to check its title, then **Unsaved** in the page footer to check the order. Save the entry from its comparison. Tide’s ID stays put and the page order remains unsaved. Discard the page edit. Switch to Newest first, save, then return to Manual. Dunes should still lead. Check the same page in admin and the site's production output.

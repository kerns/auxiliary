# Two uses of one local image

Run `node --test tests/media/trial.mjs` after the workspace build with ImageMagick 7 on PATH. The trial creates a PNG and two page records in a temporary directory, renders real crops and removes the directory afterward. No plugin API or dependency change.

- `identify(bytes)` reads dimensions and orientation with ImageMagick and hashes the same bytes with Node SHA-256. The trial uses plain, unrotated PNGs.
- `inspect(root)` rebuilds the lookup from `assets/*.json`. A unique lowercase ID maps to an exact filename in `originals/`, an expected digest and a shared credit. The report separates the original, credit and whole record revisions. A missing original requires an explicit mapping change. A duplicate ID reports both paths.
- Each `uses/*.json` holds the asset ID, alt text and optional framing. Coordinates run from 0 to 1 from the top left. The site uses `[x, y]` for focus and `[left, top, right, bottom]` for crop edges. Raw values stay distinct from resolved defaults. The framing base holds the asset ID, digest, width, height and orientation. Without a base, compatibility is unknown.
- `withVerifiedMedia(root, preview, render)` checks the preview, passes the uses and verified bytes to a site renderer and checks the files again before returning staged output. Keep side effects out of the renderer. This small site checks the whole catalog. Independent writes can still race the checks.

A credit edit and a remapped move preserved both uses. A same-size replacement during rendering invalidated the result. Updating the expected digest for a resized replacement still left both crops awaiting review.

The test distinguishes [originals from placements](../../docs/core.md#media-and-components). The existing private page reader handles duplicate JSON keys. The site keeps storage and rendering choices. No persisted index, media writer, browser UI, EXIF rotation or concurrent move protocol was tested.

## Installed media API

After `pnpm build`, run `node --test tests/media/installed.mjs tests/references/installed.mjs`. These trials pack the plugin and create temporary sites. The media site installs its own Sharp. This checks actual output pixels, EXIF orientation and removal, framing review, record moves, credit edits and a mid-render replacement. The earlier ImageMagick experiment above remains a separate site-owned example.

## Media library sketch

With Auxiliary Studio running on port 3032, run `node --test tests/media/library.mjs` and `WEBKIT=1 node --test tests/media/library.mjs`. These checks use sample files in a fresh browser context. Media library covers cropping before use, replacement, independent reframing, deep links and touch button sizing. Folder tiles covers dragging from image pixels, range selection, Info navigation, SVG sizing, stable folder order, combining folder, type and search filters, undoing mixed moves, panning without toggling a folder, dragging to an offscreen folder and adding local images, SVGs and video inside a folder. Check the computed border during the drag. The base button style once hid the highlight even though the move succeeded.

## Media collection

Build the package with `pnpm build`. The [installed editor test](native.browser.mjs) edits the Journal page and a story in a temporary copy of Soundings. It covers two placements of the same picture, live components, preview, draft recovery, saving, public output and removing a block without changing the original prose. The [article test](article.mjs) checks the source, validation and public projection separately. Neither requires Studio.

```sh
node --test tests/media/article.mjs tests/media/native.browser.mjs
WEBKIT=1 node --test tests/media/native.browser.mjs
```

### Live components and file safety

Run `node --test tests/media/folders.browser.mjs` after building. The installed library test covers drag cancellation, separate empty-folder and move dialogs, undo, rename, mixed selection, reversible Trash, picker exclusion, stale moves, draft recovery and clearing labels. The same test with `WEBKIT=1` uses synthetic touch pointers at phone width. Use `node --test tests/media/photo.browser.mjs` for the file picker, immediate drops, progress, interrupted response, public copy and discardable filing after the catalog refresh.

Run `node --test tests/media/catalog.mjs tests/media/identity.mjs tests/images.browser.mjs` after building. The [catalog check](catalog.mjs) races two writers, rejects a changed proposal and preserves adjacent bytes. The [identity check](identity.mjs) renames a live source, temporarily removes it, restores it, moves the renderer and builds three uses without touching placement data. The [library test](../images.browser.mjs) reopens a deep link and checks picture picker eligibility.

Run `node --test tests/media/first.mjs` for a single-page JavaScript site with a live component, no photos and no public directory. It exercises the package picker, saves and reloads, previews an array change, then checks Markdown uses, missing sources and unreadable content. Run with `WEBKIT=1` for a second browser engine.

The installed editor test uses the [Soundings scaffold](../../examples/soundings/new-live-component.mjs) in its temporary copy. It checks collisions and keeps a hand-written change to the module. It deliberately builds once with an unbound Barometer and expects the build to fail. It supplies the missing view and builds again. The WebKit run ignores catalog watch events to exercise a running plugin whose host still has an older copy of the JSON.

### Folder design and library size

Run these from the repository root after building. The first tests the shared code with 500 mixed media IDs, 100 loose items and 30 folders including one empty folder. The browser checks use the installed plugin and synthetic JPEGs. No real library is edited.

```sh
node --test tests/folders.test.mjs
PHOTOS=500 node --test --test-timeout=210000 tests/media/capacity.mjs
WEBKIT=1 PHOTOS=500 node --test --test-timeout=210000 tests/media/capacity.mjs
```

For the 500-photo test, run all three distributions. Broad search must show one batch of 24 results across all folders. Check that browsing requests only thumbnails, that returning from the last item restores focus and that the source stays byte-identical. Select across the batch boundary, open Info and verify that hidden picks require Move review. With many folders, drag to the far edge and drop on a folder with zero matches, then undo.

### Earlier experiments

Run the following checks separately for timing. Repeat with `WEBKIT=1` for WebKit. Build the package first. The Studio check and the last command use the running sketches on the same machine.

```sh
node --test --test-timeout=90000 tests/media/capacity.mjs
node --test --test-timeout=90000 tests/media/visitor.mjs
node --test tests/media/collection.browser.mjs
STUDIO_URL=http://127.0.0.1:3032 node --test --test-timeout=90000 tests/media/visitor.mjs
```

- [Mixed media](metadata.browser.mjs) checks that the navigation buttons and metadata fields stay aligned across SVG, raster images, components, video and audio. It saves library titles and credits and searches for a renamed component by its catalog label. Run with `WEBKIT=1` for the touch layout.

- [Library capacity](capacity.mjs) builds 200 JPEGs from three noisy sources and gives each a different comment. It needs about 1 GB of temporary space. Use `PHOTOS=35` for a smaller check. Compare cold and warm reads, requests for thumbnails, picker open and writes. The process also runs Sharp to create the fixture, so its RSS includes that work. A same-size replacement with a restored timestamp must still invalidate a pending crop. [Photo import](ingest.md) covers orientation and private staging separately.
- [Studio](collection.browser.mjs) uses the same picker in the collection and article sketches. The site registers two live components. A video uses a silent generated sunrise. The sample PNG comes from Soundings. Previews never mount the live components. Repeated placements share an ID for their source and have separate keys for ordering and framing. In Article blocks, open Cover pictures and add a Media block. Try the same picture in both. The cover only accepts pictures. Both share Save and Discard. Both sketches are in memory.
- [Visitor](visitor.mjs) installs Embla React and Sharp in a disposable copy of Soundings. It substitutes [one example renderer](Collection.jsx) for the hero, prerenders a magazine and opens the production output. The single item stays static. CSS supplies horizontal scrolling before hydration. Embla takes over navigation, focus and drag after hydration. The site supplies media, layouts and presentation. Test a JPEG, a linked SVG, separate framing of the same SVG, a live tide control and video. Video playback depends on the local codec. The trial does not persist placements or add Embla to Auxiliary.

The last command connects three separate checks. [Choose a list in Studio](selection.mjs), first checking that a picture-only field excludes the live tide table. Give one use of Night crossing a portrait crop, alt text and a caption. Add the video and put it before the decorative photo. Inspect the unsaved array with the code button. Reloading Studio restores its initial examples.

Next, pass that array through [a text field in a packed installation](draft.mjs). Starting from empty lists, reload, discard, save, reopen, check the exact value and restore the old bytes. Finally, use the saved value in a disposable Soundings build. The [site lookup](coast.mjs) checks the picture restriction independently of the picker. It rejects missing references, duplicate placement keys and picture settings on a live component. Switching the library crop changes the inherited copy. The custom crop and a placement explicitly showing the whole original stay independent. The chart and text view share a reference. Check drag, keyboard and focus isolation, including an offscreen copy of the same link. Production output is checked for private labels and editor markers. The site controls the lookup, delivery and layouts. This test passes data between separate processes. There is no live connection between Studio and the running magazine.

## What survives a placement edit

Run `node --test tests/media/placements.mjs` after building the plugin. Check native array edits and browser recovery separately.

1. With the existing jsonc-parser, move complete native JSON subtrees in memory. Change one supported string. Verify exact source bytes including adjacent block data, whitespace, an unknown large integer, explicit empty alt and exponent spelling. Reject comments, malformed data, duplicate keys and unsupported edits. Reverse the edits exactly.
2. In a disposable packed installation only, wrap two lists in text fields. Type the proposed value through the installed controls, reload, discard, reapply, save, reopen and undo through the file API. Check the preview revision, refusal of a stale edit and failure of a related-input check. The temporary wrapper makes no claim about native list support. Keeping an array inside a string obscures its structure and makes direct edits harder.

These checks alone do not prove the entire editing workflow for a native array. Avoid saving an unknown object through a JSON parse and stringify cycle.

## Vector imports

The SVG trial distinguished framing a trusted original from accepting a new upload. The fixture used a narrow set of illustrations. Rendering them as images and opening them as documents exercise different paths. Keep the original unchanged and check both paths for the accepted output. See the [plugin guide](../../packages/vite-plugin/README.md#add-a-public-photo) for current import support.

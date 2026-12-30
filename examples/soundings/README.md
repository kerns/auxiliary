# Soundings

A small coastal magazine for trying Auxiliary as a site owner. The [Stories collection](content/stories) includes published entries and a private draft. Journal, Coast and Islands show different views of those stories. The site controls every address, illustration, label and layout. Nothing here imports Studio or an internal editor component.

## Follow one story through the code

Use this as a reference for a Vite site with React and TanStack Router. For a single page without a router, start with [Vanilla](../vanilla). Pick the smallest example that fits the site.

1. Start with [North Head](content/stories/north-head.md). Its front matter and Markdown are the source. You can edit them directly. The ID stays with the story. Its filename sets the address, so rewriting the headline leaves links intact.
2. Follow the story into [vite.config.ts](vite.config.ts). The Stories collection pairs each published ID with its current address in `virtual:aux/links`. `fields` makes values public and `editor.fields` chooses controls, order and labels. Keep private values out of the public list.
3. Compare the story card and article in [Issue.jsx](Issue.jsx). They read the same data through [the React reader](../../packages/vite-plugin/README.md#react-live-preview). `usePage(path)` follows the preview. The saved dates in `useContent().saved` keep cards in place while you edit. The magazine owns collection membership, illustration choices and Markdown rendering.
4. See [router.jsx](router.jsx) for the page map, link persistence, navigation guard and live preview. [main.jsx](main.jsx) connects editor requests to the router. A different host can use its own router and the [same events](../../packages/vite-plugin/skills/auxiliary/SKILL.md#link-to-an-editor).
5. The body in [index.html](index.html) opts into [Push](../../packages/vite-plugin/README.md#push-and-overlay) with `data-aux-push`. The magazine uses container queries in [paper.css](public/paper.css) to adapt to the space left by either dock. [prerender.jsx](prerender.jsx) writes complete HTML for each address before React takes over in the browser.

Try `/journal/north-head/?aux_editor=panel&aux_focus=body` in development. Reload, choose Done, then follow Collections. The sheet stays mounted, the fields change, and Back returns to the article. The URL identifies a view. Unsaved words stay in the original browser.

## Try it in the workspace

From the repository root, run `pnpm install --frozen-lockfile`, `pnpm build`, then `pnpm --filter soundings dev`. This uses the workspace package’s compiled editor. For live editor development on macOS or Linux, run `AUXILIARY_DEV="$PWD" pnpm --filter soundings dev` from the repository root. This [checkout override](../../docs/README.md#try-the-title-editor) loads the editor from source. Rebuild and restart after server changes. Save changes these example files. Start with a separate copy below if you want to experiment freely.

1. Open the cover. Edit **Issue** and **Season** side by side. Under **Cover story**, select the current title and search by headline. Switch from **List** to **Grid** to browse the illustrations. The selected story supplies its title, introduction, illustration and link. Choose a cover layout. On a narrow screen, Picture right places the art below the text. Save and reload.
2. Follow the story. Edit the headline, switch the collection, pick a different illustration and edit the Markdown. Save and visit Collections to check the move.
3. Open [The long way north](content/stories/north-head.md) and edit the headline without saving. Follow **Journal** in the same tab. The story card should show the edited headline. In the floating Auxiliary menu, switch **Preview** to **Saved** to see the file version. Switch back to **Drafts** and reopen the story. The unsaved headline should still be in the form.
4. Visit a different story in another tab, save there and reload the first story. Its draft should return. After a full reload, the editor rebuilds previews as you reopen records and recover their drafts.

## Lay out a collection

Open `/collections/islands/?aux_editor=panel`. Find **Story layout** next to **Story order**. Change **List** to **Feature**. The first story gets the large illustration. Try **Grid** with the same stories. Layout and order are independent.

Each listing uses the [collection accordion](../../packages/vite-plugin/skills/auxiliary/templates/collection/README.md). [The source](vite.config.ts) supplies a stable story ID, headline, registered editor page and optional `poster`. It computes the Newest first ID sequence with the same [date comparison](catalog.js) as the public page. Soundings uses the existing cover illustration as the poster. Omit it for a text-only row. The site owns [the public layout](public/paper.css).

- **Manual** lets you drag collapsed rows or press ↑ and ↓ on a grip. **Save page** writes the sequence to `storyIds`. For Journal and Islands, an empty Manual order starts with the visible stories. Switching back without moving or saving anything leaves it empty.
- **Newest first** follows each story’s **Publication date** (`YYYY-MM-DD`). The card shows the date while you type and moves when you choose **Save entry**. Undated entries come last. Switch back to Manual to recover your previous sequence.

Journal, Coast and Islands each store their own order. The Collections page draws its pairs from the first two stories of each collection. The cover draws its suggestions from the Journal and skips the cover story.

**Previous and Next** on article pages follow the `sequence` values on the stories. Use equal-width strings such as `"01"` and `"10"` or leave the value as `""`. [The site](catalog.js) places unnumbered stories last, breaks ties by path and uses this order for equal dates. Changing a listing leaves these links alone.

Open a row to edit the story in one continuous form. **Headline** and **Publication date** share a row when there is room. Try changing the headline and the page layout. Choose **Unsaved** in the row to review the story file, or **Unsaved** in the page footer to review the layout. From the story comparison, **Discard changes** leaves the page draft intact. **Save entry** changes the original story everywhere it appears. Collapse the row to drag again. A dot marks an unsaved entry while you work on the list. The same controls are in `/admin?aux_page=%2Fcollections%2Fislands`.

Journal includes every published story. Islands automatically includes every published story assigned to Islands under **Collection**. Both append newly eligible stories after the manual sequence.

Coast is handpicked. Open `/collections/coast/?aux_editor=panel`, collapse any open story and choose **Add** to search published stories that aren't already on the page. A story from Islands can appear on both pages. Use the × to remove it from Coast. **Save page** changes only the selection and order on Coast. To write a new story, go to **Stories → New entry** and publish it before adding it. An empty selection stays empty in either order. IDs of unavailable stories stay in the file. They return to the view if the story becomes eligible again.

## Format an introduction

Open `/collections/coast/?aux_editor=panel`. Select words in **Introduction** and choose Bold, Italic or Link. Follow the link on the Coast page. Return to Collections and check that the entire Coast card still opens Coast. The card keeps emphasis and drops the inner link. The page description uses the same words as plain text. Islands uses the same [inline field](../../packages/vite-plugin/README.md#inline-formatting). These fields store one paragraph in the section JSON. The story editor still uses Blocks for the article body.

## Try light and dark artwork

Tap **Auto** in the footer to switch to the opposite of your system theme. Tap again for the other appearance and once more to follow your system. The sun means light and the moon means dark. This browser remembers the choice. The cover and two stories use [Cold morning](public/prints/cold-morning.svg). Its [moonlit version](public/prints/cold-morning-dark.svg) shares the same crop, caption and media ID.

Open Media. **Cold morning** starts on the version shown in the magazine. Use the contrast icon to preview the other version without changing the magazine or selecting the image. [Picture.jsx](Picture.jsx) reads the pair from [the catalog](auxiliary.images.json). The magazine supplies its own theme choice. The editor has a separate appearance preference.

## Frame a picture once

Open the image button in the editor header, choose **Info** beside **Night crossing** and select **Edit**. Try `/journal/last-boat/?aux_editor=panel&aux_record=images&aux_item=night-crossing&aux_tab=edit` for that exact view. Omit `aux_tab` for Metadata. See the [editor URL convention](../../packages/vite-plugin/skills/auxiliary/SKILL.md#link-to-an-editor). Move the ring toward the sailboat and watch the article and three previews. Save writes [images.json](content/images.json). You can do this before an image has any uses.

Choose **New folder** and name it. You can leave it empty. Click a folder to filter the grid, then narrow the results by type or search. Click the same folder again to see matches everywhere. Open the three dots on the selected folder to rename it or choose **Delete folder** if it is empty. Items hidden by filters or Trash still count. **New folder** creates an empty sibling. Press Enter to create it or Escape to cancel. The strip scrolls to the new folder and keeps your current filter.

Click a thumbnail to select it. Shift-click selects a range. Command-click, Control-click, Space or a tap toggles individual items. Drag the selection to a folder or drop it on **New folder** in the bottom bar. You can also choose **Move to new folder** in the bottom bar, enter a name and choose **Create and move**. To move without dragging, select the destination folder and tap its arrow. Tap **Remove** to take selected items out of their folders. Tap the selection count to clear it. **Undo** reverses the latest action before saving.

Choose **Delete** or drag the selection to **Delete**. Confirm and save to hide the listed items from the grid and pickers. Items in use and live components stay put. Open **Trash** in the footer to restore an item. The catalog and public files stay in place.

Pictures, SVGs, live components and videos can share a folder. **Info** opens the entry. On a picture, choose **Metadata** to edit **Display title** or **Edit** to change the default framing. These changes use the same draft and **Save** as folder edits. The original files, IDs, uses and article text stay in place.

Choose **Replace** in a story to pick a picture. The site fits it into each layout automatically. Leave the picture alone, set a focal point, or trim away an unwanted edge. The library settings follow the picture across the magazine. For an exception, use the crop icon beside **Replace**. **Use library defaults** removes that story’s override. Alt text and captions belong to the story. Check both when replacing art.

The [catalog](auxiliary.images.json) maps permanent IDs to full [SVG originals](public/prints). Keep an ID and key stable when moving a file. [Picture.jsx](Picture.jsx) uses the space available on the page to display each illustration. The browser can scale these vectors directly. For social cards, the build renders the artwork as a PNG with a wide crop.

## Edit blocks in a story

Open `/journal/last-boat/?aux_editor=panel` and scroll past the illustration to **Blocks**. Drag the evening heading above a paragraph. Try the heading settings to change it to a subheading. Add a quote, select a few words to format them and fill in Attribution. Switch to **Markdown** to see the same text. Edit the byline and save once for both changes.

The [article configuration](vite.config.ts) opts into the [block view](../../packages/vite-plugin/README.md#edit-commonmark-as-blocks). Soundings still renders the body with micromark. The view adds no file format, extra content files or visitor scripts.

Select words in a paragraph or quote, choose **Link** and search by title. Select a result to follow the story if it moves. Choose **Use this URL** to keep an exact address. Try **Before the gulls** and check the Markdown for `/_ref/stories/Stone%20pier`. Visitors follow `/journal/morning`. Change it to **Collection shelves** to point to the named element on the Collections page. The magazine supplies both destinations in [its configuration](vite.config.ts).

## Admin

Open `/journal/?aux_editor=panel` and change **Title** in a disposable copy. The heading and browser tab follow the draft. The navigation link stays **Journal**. Save and find the new title in **Pages**. The cover appears as **Front page** with the saved **Masthead** underneath. Search for either name.

Open `/journal/?aux_editor=panel` and choose **Auxiliary**. In **Pages**, find Journal, Coast and Islands. In **Stories**, open **The long way north** and scroll through the article. Its title and Save stay in reach. Choose the title to collapse it. Try **Outer harbor** under Stories. It lives alongside the published stories in [outer-harbor.md](content/stories/outer-harbor.md) and has no public page. Editing it adds a dot beside its Draft badge. Save updates the Markdown file. Press Ctrl K or ⌘ K, type “Site settings” and press Enter. Under **Open Graph**, choose **Replace** to browse the image library. Return to the journal with **Return to page**.

Choose **Appears in** on **The long way north**. The cover requires North Head. Coast selects it and Journal remembers its position even when sorting by date. Compare the dialog with `./node_modules/.bin/aux refs stories "North Head" --json` in an installed copy. [The declaration](auxiliary.refs.json) also checks internal links in About and all story bodies, including private drafts. The CLI reports saved references. The editor also checks the Journal and Islands lists for automatic membership. Publish Outer harbor on a disposable copy to see both in **Appears in** without changing either list. Media and unsaved edits are outside this check. The site reads each story’s `state` to decide whether it has a public address. A duplicate starts in `draft`.

## Shared settings

Choose **Find content** in the sheet and search for **Site settings**, or open `/?aux_editor=panel&aux_record=site`. Use the back arrow to return to the page.

Try changing the footer link and reloading before saving. Follow Journal. The editor now follows the page. Reopen settings to resume the draft. Discard asks for confirmation. If the browser cannot store a draft, save or discard before leaving.

The three sections in **Site settings** appear inline and share one draft in the browser. Save writes them together to [site.json](content/site.json).

- **Site name and titles** stores the name separately from the home page's visible masthead. The home title and `og:site_name` use the site name. Other titles combine `{title}` (the headline) and `{site}` using a format from [catalog.js](catalog.js).
  Try **Accent color** in the same section. Pick a color or type `hsl(165 65% 42%)` to change the lines below the masthead, above From the journal and above the footer, plus the bar beside quotations. The picker starts on the magazine’s current theme. The contrast button switches which theme you edit. Use the magazine’s footer toggle to preview that theme. Clear either color to restore that theme’s ink. The logo keeps its own colors.
- **Open Graph** shows a live card with that name and the default description. Choose **Replace** to search images, filter by type or saved folder, or add a public copy. Select a thumbnail, adjust the crop or focus, then save. Organize folders in Media. [The renderer](social.ts) fits the chosen frame to 1200 × 630 in development and at build. A page can supply its own introduction or one of the original six illustration covers. Other covers use the site default.
- **Footer** changes the link text across the site. Its destination stays on the About page.

[metadata.js](metadata.js) resolves the settings for each page. [prerender.jsx](prerender.jsx) writes canonical links, Open Graph tags and `sitemap.xml` from the public page map.

The sample uses `https://soundings.example`. Set `VITE_SOUNDINGS_ORIGIN` to your public origin before building for deployment. Leave off paths, queries and fragments. Check the resulting HTML and sitemap under `dist/site/`.

## Sharing cards

Open **Pages → Coast**. The **Sharing** preview and section template appear inline below the story layout and order. **Folio** puts the headline beside the illustration. **Illustration** uses the image alone. A section uses the Site settings image. Stories use their original illustration when available, otherwise the site image. The story’s **Collection** decides which section template to inherit, even when another page features it.

To reuse the design, choose **Folio** on Islands and save the page. A story on **Section default** follows the saved choice. Choose a different template on a story to override it, or return to **Section default** to follow the section again. A preview includes unsaved fields from the open record only.

Use **Copy context** beside Sharing and ask an agent to change the [design](sharing/folio.ts) or [assignment rules](sharing/cards.ts). The [development preview](sharing/preview.ts) and public build both call [the renderer](social.ts). Run `pnpm build` from this directory. Check each published page’s `og:image` against its PNG in `dist/site/social`. Drafts and Trash have no public cards. The template uses [DM Serif Display](https://github.com/google/fonts/tree/main/ofl/dmserifdisplay) under the [SIL Open Font License](sharing/OFL.txt).

## Inspect the article without saving

From the Auxiliary root after `pnpm build`, try these with or without the dev server.

```sh
pnpm --filter soundings exec aux inspect content/stories/north-head.md --json
pnpm --filter soundings exec aux inspect content/stories/north-head.md title --json
pnpm --filter soundings exec aux set content/stories/north-head.md title "A longer way north" --dry-run --json
```

The first command lists field names and types. The second reads the saved title. The third predicts a new file revision without writing. Compare the returned `revision` across all three. If it changed, someone edited the file between commands.

Preview a private story with `pnpm --filter soundings exec aux add entry stories --json`. The CLI and editor share the [story declaration](auxiliary/collections/stories.json) and [template](content/story-template.md). Apply the [entry preview](../../packages/vite-plugin/README.md#start-a-page-collection-or-entry) on a disposable copy and restart Vite to see it under **Stories**.

Try changing **Headline** in the browser and run the second command again before saving. It still sees the file on disk. A draft belongs to that browser. The CLI works on file keys such as `title`. Only [the site configuration](vite.config.ts) tells you that this field appears as **Headline** or which illustrations are available.

## Check the magazine template

After building the plugin, run `pnpm --filter soundings check` from the workspace root. In an installed copy, run `npm run check`. Both commands refresh the public field types with Vite before TypeScript checks [Issue.jsx](Issue.jsx) and [the site configuration](vite.config.ts). Run the check before a production build. Development also refreshes the types on startup and configuration changes.

The plugin writes `src/auxiliary.generated.d.ts` locally. Leave it out of version control. The template checks each dynamic story lookup because a story can disappear between updates. For fields listed by name alone, the template checks that a value is text before rendering it.

## Try a packed install

Run this from the Auxiliary root after `pnpm build`. It copies the site into a new temporary directory and replaces the workspace dependency with the compiled archive. Keep the directory if you intend to return to its browser drafts.

```sh
site=$(mktemp -d)
archive=$(npm pack ./packages/vite-plugin --silent --pack-destination "$site")
(cd examples/soundings && cp -R auxiliary content public sharing *.jsx *.js *.mjs *.ts *.css auxiliary.*.json index.html package.json tsconfig.json .gitignore "$site/")
(
  cd "$site" &&
  npm pkg set "devDependencies.vite-plugin-auxiliary=file:./$archive" &&
  npm install --ignore-scripts &&
  npm run check &&
  npm run build
)
echo "$site"
```

In that directory, run `npm run dev`. To test an upgrade, install a fresh archive with a different filename using `npm install --save-dev ./NEW-ARCHIVE.tgz`. Run `npm ci`, rebuild, and check the same fields, customizations and draft at the same origin. Keep the previous archive, manifest and lockfile for rollback. Never patch the installed package.

## Try publication in the installed copy

Open **Stories → Outer harbor**. Edit the headline and choose **Save**. The story stays private. **Publish** takes the place of Save on a saved draft. Choose **Publish**, confirm and visit `/journal/outer-harbor`. Check Journal and Islands in another tab. To return it to drafts, choose **Entry actions → Unpublish** in the story footer. Its ID and file stay in place. Try **Unpublish** on **The long way north**. The magazine needs a cover story, so change the cover first. These actions change a local file. They never deploy the magazine. Open a new page if the router was loaded before the address existed.

On **Outer harbor**, choose **Entry actions → Move to trash** and confirm. You can also move a published story to Trash directly. Open **Trash** and choose **Restore as Draft**. The story is back under **Stories** with its original ID, still private. The file stays in place throughout.

## Make it yours

- Open **The long way north**. Change **Byline** beside **Collection**. Select **Unsaved** at the top to review the change. The article and sharing preview follow the illustration in the same form. All seven stories share one configuration. **Summary** wraps and expands for writing. If a paste spans several lines, **Join lines** keeps it a single value in the YAML header.
- Change field labels, group membership, widths and order in [vite.config.ts](vite.config.ts). Leave stored keys alone. A label change must leave every content file untouched.
- Change the palette in [paper.css](public/paper.css), the rendering in [Issue.jsx](Issue.jsx) or the original SVGs in [public/prints](public/prints). [Print.jsx](Print.jsx) is the original drawing source. Review existing crops after replacing an illustration.
- In **Stories**, choose **New entry** to start from [the template](content/story-template.md). Or open a saved story and choose **Entry actions → Duplicate entry** in the footer. Both make private Markdown drafts with new IDs. The cover and article controls follow the directory rules in [auxiliary.images.json](auxiliary.images.json). **Save** leaves the draft private.
- To add a story by hand, use a unique permanent ID and a fresh filename under `content/stories`. Copy [the template](content/story-template.md) and set its ID. Use `state: draft` to keep it private. With `state: published`, [the site](vite.config.ts) gives `content/stories/bay.md` the address `/journal/bay/`. Restart Vite after a direct membership or route change and verify the build.
- The collection key in a story determines section eligibility. To rename a collection’s displayed heading, edit its [index file](content/collections). To change the key itself, review all its references first.

Only `dist/site/` is the visitor site after `npm run build`. Each address has its own HTML file, with no browser JavaScript required. With JavaScript, TanStack Router navigates in place. The bundle under `dist/ssr/` runs only during the build. Host the site at the origin root. This is a small explicit catalog, with one editable source per page. Imported pictures are stored in the local public folder.

## Add a photo

Open **Media** on a story. Save or discard any library changes first. Drop one JPEG, PNG, WebP or [static SVG](../../packages/vite-plugin/README.md#add-a-public-photo) on the library to upload it immediately. Watch the first tile for progress and the preview. For a chance to confirm the file first, choose **Add image**, select a file and confirm. This stores the entire image in the site's public folder, including anything outside a later crop. Keep the camera original separately. Use a photo you can share. Adding it can reconnect the dev server.

Drop directly on a saved folder to file the photo there. Dropping on the canvas or choosing a file uses the selected folder, if any. Choose **Save** to keep the folder assignment. Open **Info** to check **Folder**. If the destination changed or the import was interrupted, look for the photo in the library before trying again. **Discard** clears the folder edit and leaves the public copy in place.

Give the photo a display title, open **Edit**, then save. Return to the story, choose **Replace** beside **Illustration**, select the picture, check the alt text and caption, and save again. The same picture is available in Journal's media collection and in article media blocks. Share cards fall back to the site's social image for new photos.

## Deliver a photo

The default is local. [The build plugin](photos.ts) asks Auxiliary's \`openMedia.render\` for WebPs at 640, 1280 and 1920 pixels where smaller than the imported image. Development uses the public copy directly. The client build emits the smaller files, then the prerender checks the paths. [Picture](Picture.jsx) keeps the full copy as the largest candidate. The same [frame](frame.js) drives every size. A tighter crop needs more pixels for the same visible width. Existing vector illustrations keep their own URLs.

[Delivery examples](delivery.js) show two alternatives. Use the same \`pictureFrame(asset, crop, focus)\` and the same sized, clipped wrapper as Picture. Pass the result to \`cloudflareImage(asset, alt, frame)\` on a zone with [Image Transformations](https://developers.cloudflare.com/images/optimization/transformations/url/), or to \`nextImage(getImageProps, asset, alt, frame)\` with [getImageProps](https://nextjs.org/docs/app/api-reference/components/image#getimageprops) from \`next/image\` on a Next.js host. Spread the returned props onto the image. Both use a public path. Neither uploads, stores or hides the full image. Test live delivery on the intended host before adopting either.

## Edit a media collection

Open `/journal/?aux_editor=panel`. Under **Media collection**, use **Add media** to pick several items across filters. Drop a picture into the picker or choose **Add image**. The new picture joins your selection. Choose **Add** to place it. Cancel leaves the upload in the library. Tap a row to edit text. Drag the grip or focus it and press an arrow key. Try placing one picture twice and crop only the second. Reload before saving to try draft recovery. Saving updates the `voyage` array in [journal.json](content/journal.json).

In the media library open **Live → Tide table**. Under **Appears in** choose the Journal row. The editor focuses that occurrence. Open it, choose **Miniature** under **View**, and apply. The tide curve replaces the interactive slider. Try **Undo** before saving. Choose **Site default** to follow the host again. For an article use, the editor opens the corresponding media block. A copied link identifies the placement even after reordering.

[Voyage.jsx](Voyage.jsx) maps the [catalog’s](auxiliary.images.json) view IDs to components. Its build check rejects missing and undeclared bindings. The file checks can verify a stored ID, but only the site can verify what it renders.

For a story, try `/journal/last-boat/?aux_editor=panel`. In **Blocks**, use the **Media** pill and choose **Add media**. The list shares the story draft. A save writes an `aux-media` fence in the Markdown file. Existing stories keep their original bytes until you edit them.

[The catalog](auxiliary.images.json) registers the eligible fields and the optional still previews of the live components. [Issue.jsx](Issue.jsx) handles prose and media segments. [Voyage.jsx](Voyage.jsx) resolves those IDs in site code. It uses Embla for several items and a static frame for one. The same list can be passed with `layout="Grid"` or `layout="Stack"`. No layout choice goes into the collection itself.


## Add a live component

From this directory, `node new-live-component.mjs barometer "Barometer"` previews a small Soundings component. Add `--create` to write just the new file. An existing path or ID stops creation. Customize the component. Use the printed import and entry in [Voyage.jsx](Voyage.jsx), choosing a unique local import name if needed. Review the printed registration arguments. Insert `--actor person` for a manual write or `--actor agent` for automation immediately after `aux`. Run the result with the installed binary. If the catalog changed, preview registration again with `aux media register live ID LABEL --dry-run --json`. Keep your new module. The scaffold never rewrites an import, page or catalog.

You can also write the component yourself. In [Voyage.jsx](Voyage.jsx), give the component a durable ID in `views`. Pick one ID for the component across all its views. Use `pnpm exec aux media list` to see which IDs are taken. For example, `tide` is the interactive tide table. The chart and Distance share the **Live** filter.

Add the ID and label to [the catalog](auxiliary.images.json) under `sources` with kind `Live`, or [preview and apply a CLI registration](../../packages/vite-plugin/README.md#register-a-live-component). A local thumbnail is optional. Open the Journal picker, choose Live and place the component. Run `pnpm exec aux media inspect tide` for saved uses. Run `pnpm exec aux media check` for file checks and `pnpm build` for site bindings. During development an unbound component shows its still or label. The Soundings build rejects missing views.

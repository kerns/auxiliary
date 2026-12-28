# A private phone photo in a disposable site

Run from a built Auxiliary workspace with ImageMagick 7 on PATH and Playwright's Chromium and WebKit installed.

```sh
node --test tests/media/ingest.mjs
WEBKIT=1 node --test tests/media/ingest.mjs
```

[The trial](ingest.mjs) installs the packed plugin and Sharp in a temporary vanilla site. It uses synthetic files only. The site keeps originals, staging and records in a private directory beside the Vite root. Only the two chosen WebP sizes go into the visitor build. No upload endpoint or new plugin dependency.

## What the site owns

The [site’s media pipeline](../../docs/core.md#media-and-components) uses Sharp to orient, crop and resize in one pass. ImageMagick independently reads the source GPS tags. The site chooses storage, naming, delivery and when to accept a preview.

A filename supplies the initial title. Every import gets a fresh UUID. Write the original in private staging, decode a preview, then write the record last. A [directory rename](https://nodejs.org/api/fs.html#fspromisesrenameoldpath-newpath) on the same filesystem makes both visible to the library together. A completed directory already holds two files, so a collision fails. Abandoned attempts remove only their own staging directory. A placement keeps the ID, approved original, crop and focus. It needs no file path or delivery URL.

## Checks

- Two simultaneous picks named `IMG_0001.JPG` keep distinct IDs and exact source bytes. Cancel after preview, truncate a JPEG and force an ID collision. Only two complete records remain and staging is empty.
- Move the first original into a subfolder and edit its title. The missing old path fails explicitly. Updating the record restores the same placement without changing its bytes.
- The 4032 × 3024 JPEG carries synthetic GPS coordinates and EXIF orientation 6. Its upright upper right crop must show red above blue. At 390 and 900 CSS pixels check the browser's selected source and sample the displayed pixels. The two outputs measure 420 × 560 and 960 × 1280 and contain no EXIF, ICC, IPTC or XMP. Check that the dev server refuses direct and `@fs` requests for the original and the build contains only HTML and the same two derivatives.
- Replace the original with different pixels at identical dimensions, byte count and modification time. The old crop requires review and rendering refuses it. Retain the previous original and the exact placement file.

This is a trusted local script. It does not test a phone camera or picker, adversarial uploads, cloud storage, process crashes, durability after power loss or concurrent edits during a move. An interrupted process could leave private staging files. The move and the record update are separate operations. Large-library timing is a separate trial.

## From the editor back to the original

Run `node --test tests/media/private.mjs`, then repeat with `WEBKIT=1`. The [installed trial](private.mjs) gives the picker an upright 960px WebP, a small thumbnail and a trusted SVG. A private receipt connects the stripped image to the exact original, orientation and dimensions used to create it. The saved browser frame identifies the public image. The site validates that image separately and uses the receipt's saved base to render from the private file.

A synthetic Display P3 JPEG has odd side lengths, a GPS tag and an off-center red marker. The test saves a square crop and a manual focus point, checks the SVG can also be cropped and renders 420px and 960px results. With EXIF orientations 5 through 8, the center of the marker must land within two output pixels of the predicted position on each axis. A missing original, independently replaced original or re-encoded preview stops rendering. A new review must never silently bless a substitution.

The script tests interrupted setup by leaving partial files in private staging and checking matching bytes on retry. It refuses an unrelated existing file. Only stripped outputs enter the public directory. Registration comes last. A stop after the directory move can leave public derivatives without a record. This trial uses one synthetic source on a single volume and a trusted caller. It does not settle concurrent publication, cleanup, power loss, color accuracy, replacement policy or permission to expose an uncropped preview. If a crop must conceal part of a photo, keep the full frame out of public storage.

# One mixed article in four formats

Run `node --test tests/formats/trial.mjs` after workspace installation. This disposable trial compares direct edits. It adds no format, dependency or migration to Auxiliary.

## What changed

We moved a live sounding across an unknown chart and two columns, renamed a picture address used twice and added quoted prose beside bold text. Each run reversed those edits on disk, then checked every source byte. All four produced the same HTML, kept two distinct alt texts, reported the unknown chart to the author and left it out of the visitor page.

| Example | Files including catalog | Initial bytes | Bytes cut and moved | Replacement for 8 bytes of prose |
| --- | ---: | ---: | ---: | ---: |
| [Markdown with explicit links](markdown/article.md) | 3 | 648 | 25 | 11 |
| [Ordered JSON with Markdown](ordered/article.json) | 2 | 573 | 83 | 13 |
| [Portable Text example](portable/article.json) | 2 | 830 | 86 | 13 |
| [Bard example](bard/article.json) | 2 | 833 | 117 | 13 |

Counts include the moved line’s separator and reflect this formatting. The shared [catalog](pictures.json) changed by one 10-byte substitution in every case. The articles needed no link edits. Recovery touched the same two files in reverse.

Markdown kept literal quotes and moved only a link. Following it required [a second file](markdown/blocks.json), and a dangling block link failed to render. The ordered file kept the passage and its settings together. Unescaped quotes made all three JSON articles invalid. Portable Text put the bold word in a marked span. Bard used a marked text node and nested the sounding’s fields under a set.

**A correct page can hide data loss.** Node’s JSON parse and stringify rounded the unknown chart sample from `9007199254740993` to `9007199254740992` in every example, including Markdown’s companion file. Changing that digit alone left the HTML and diagnostic identical. The source check caught it. The direct edits preserved even the moved piece’s `1.20e-5` and the chart’s escaped slash. The checker detects damage after the fact. It cannot guard a write from a text editor.

## Repeat with fresh agents

Give each agent one disposable directory containing only one example and the shared catalog. From the repository root, choose `markdown`, `ordered`, `portable` or `bard` and keep the checks outside the directory.

```sh
format=markdown
folder=$(mktemp -d)
cp tests/formats/"$format"/* tests/formats/pictures.json "$folder/"
node tests/formats/check.mjs "$format" "$folder" original
```

> Move the interactive sounding just before the Sea face picture. Change the picture’s address from breakwater to north-wall so both uses follow. Replace the bell in the opening sentence with "two bells" including the ASCII quotation marks. Keep emphasis, punctuation and all unrelated bytes, even unknown data. Preserve your edited files for verification, then revert exactly.

Run the check with `edited` after the edits and `original` after reversal. Record first attempts, errors and recovery steps. The automated test measures scripted edits only. It cannot rank how easily someone learns each format.

## Independent trial

Four fresh agents received the prompt above in separate directories, one per format. All four first attempts matched the expected HTML, missing-block diagnostic and exact edited bytes. The original checks passed after all four reversals. The Markdown agent left the block catalog unchanged and moved the reference in prose. No agent reported an error. This gives one observation per format with the same model. It says little about a larger document, repeated edits, migration or a browser round trip. Keep the existing source formats while testing those cases.

## Scope and sources

The [Portable Text specification](https://github.com/portabletext/portabletext) describes marked spans and custom blocks. The picture uses [Sanity’s reference shape](https://www.sanity.io/docs/studio/reference-type). [Statamic’s Bard guide](https://statamic.dev/fieldtypes/bard) describes sets. Its [6.x tests](https://github.com/statamic/cms/blob/6.x/tests/Fieldtypes/BardTest.php#L51-L93) show paragraph content, bold marks and set attributes. Both examples put hand-built arrays in the same JSON envelope. Neither CMS ran.

The [host](host.mjs) owns the column markup, picture addresses, registered HTML disclosure and unknown-block policy. It accepts just this fixture’s subset. The trial reuses the workspace’s [Markdown and YAML parsers](../../packages/vite-plugin/package.json) and React. There is no general parser, browser interaction test or concurrent save here. Keep the format decision open.

## Repeated moves

Run `node --test tests/formats/{trial,orders}.mjs`. [The order check](orders.mjs) pins the first paragraph. For each of four fixtures it tries all 120 orders of two uses of a picture, a two-column passage, an unknown block and a live component. Run each with LF and CRLF. Each move starts from the preceding result. Undo reparses the moved file and reconstructs the original order by ID. An independent check uses the fixtures’ one-line block spelling to verify exact bytes with separators held in place.

All 960 orders passed, including emoji before offsets, unusual number spelling and an integer beyond JavaScript’s exact range. Each rendering retained the unknown-block diagnostic and the two uses followed the renamed picture. Separate checks rejected invalid orders and ambiguous IDs. The first fixture reader assumed LF in the YAML boundary. The reader now accepts either line ending. The test reuses mdast, jsonc-parser and the [navigation trial](../navigation/rows.mjs). No dependency or runtime writer was added.

These are deterministic parser cases. They say that the examples can all be moved without loss under these conditions. They do not measure how an agent edits a new article or how a rich editor serializes arbitrary marks. The [installed Markdown test](../blocks.browser.mjs) covers a formatted link beside a second link and a paragraph protected in source mode.

## Opening an unfamiliar annotation

Run `node --test tests/formats/inline.mjs` after workspace installation. Run again with `PTE8=1` for the newer editor. The [test](inline.mjs) installs the [Portable Text editor](https://www.portabletext.org/editor/getting-started/) and its matching React version in a temporary directory with npm scripts disabled. The [browser fixture](inline.jsx) uses the workspace Tiptap on a Bard-shaped paragraph. We did not run Statamic. These are isolated editor values, without a file writer.

The sentence is “Visit north pier and ferry.” The link covers “north pier” with “north” in bold. A separate annotation on “ferry” carries an ID and additional data. Check an untouched load before typing. Compare the entire returned value with the input. If it differs, stop. For a matching value, type X before the space after Visit, then directly after the space, deleting X each time. Verify the actual caret before typing. In an earlier run counting arrow presses landed inside the link in some browsers. Check every key, attribute and mark on each edit and reversal.

- In Chromium and WebKit, both tested Portable Text versions retained this annotation even when the schema did not name it. The original keys, mark order and definition survived. The trial reads the editor snapshot. It does not show that the unfamiliar mark renders correctly or survives typing inside it.
- The tested Tiptap version returned an empty paragraph on the missing mark. [Content checking](https://tiptap.dev/docs/guides/invalid-schema) raised a content error. Without it there was a console warning. Declaring the mark and only its ID dropped the extra attribute without a content error. Declaring both attributes preserved this paragraph through the edits. The unannotated control passed in both editors.

**Decision for the next trial.** Compare against the original before allowing rich edits. Keep an unrecognized paragraph available as source and preserve its neighbors. An error callback alone misses lost attributes. Portable Text deserves a further look for structured prose. The results here do not choose a file format or justify converting existing articles.

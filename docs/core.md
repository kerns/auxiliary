# What belongs in Auxiliary

The site owns its files, design, routes and publication rules. Auxiliary provides a development editor and shared operations for working with those files. A person should be able to remove the plugin and still understand the content.

## One set of operations

The browser and optional CLI use the same file operations. A different interface should be able to ask what changed since a record was opened without implementing its own writer. Keep those operations independent of the UI, router and transport.

Direct file edits work without a running service. The CLI can check the project files and declarations it knows about. It does not load site code. Check the site's own rules through its normal build and test commands.

## Idempotent setup

Repeat setup on the same inputs and the second pass should produce an empty diff. Reuse existing identities and relationships. Stop on ambiguous or conflicting evidence. A missing declaration alone tells you nothing about what the site already renders. Check the actual binding before adding one.

## Identity and references

A record's identity can survive a new headline, filename or URL. Use stable IDs where content moves or has incoming references. A single fixed page can use its existing path. Never guess a target from a similar title.

The site defines [pages, collections and entries](../README.md#pages-collections-and-entries). An entry can appear in several views without having a route. The site controls membership and order. A curated list stores selected IDs. Removing an ID from that list leaves the entry intact. [Appears in](../packages/vite-plugin/README.md#where-an-entry-is-used) reports declared relationships. An incomplete scan cannot establish that an entry is unused.

## Saving and recovery

- **Drafts** lets a development reader show an unsaved change wherever the same public entry or shared record appears during client navigation. **Saved** shows the file version and leaves the form and recovery copy intact. The site still decides membership, order and publication. See [preview across client navigation](plans/routing.md#preview-across-client-navigation).
- A browser draft belongs to a project, record and base revision. It can contain unsaved changes to an already published entry. A private entry saved on disk has its own publication state.
- Compare edits with the current source, patch only the intended ranges and preserve unknown fields, formatting and unrelated bytes. Use source positions for structured files. Serializing the entire document can lose comments or change numbers.
- Coordinate cooperating writers, then recheck the revision before replacement. Direct edits can bypass locks. Surface conflicts and keep the author's work available.
- Save writes a working-tree file. Publication changes eligibility under site rules. Git and deployment remain separate choices.

## Media and components

Treat a library original, its metadata and each placement separately. A placement has its own identity and references a source. Captions, crops and focal points can vary by use. Folders organize the library independently of page layout. Check that the source still matches before applying a saved crop.

A live component refers to a registered name. Its implementation, assets, views and rendering belong to the site. Keep executable code out of content. The [component skill](../packages/vite-plugin/skills/auxiliary-component/SKILL.md) explains how to distinguish shared settings from placement choices.

Light and dark renditions of the same subject share one ID. A [poster pair](../packages/vite-plugin/README.md#light-and-dark-media) lets the editor preview both appearances. The site supplies the theme to the running component and decides whether each placement shows a still, a recording or the live view. Changing theme should preserve the selection and visitor interaction.

## Production boundary

The site declares eligible entries and public fields. Editor placement and field visibility never grant or revoke access. Build with the site's usual renderer. Check the generated HTML, client assets and server output for private content, editor code and Studio dependencies. Check the site's other imports too.

## What success means

A fresh checkout can run the locked package independently. People and agents can edit the same source, recover unfinished work and see conflicts before saving. An upgrade leaves site-owned code and content intact. A reusable change should solve the same problem on an unrelated site without imposing the original site's layout or content model.

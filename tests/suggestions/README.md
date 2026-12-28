# Suggest one photo title or caption

Disposable [image suggestion experiment](../../docs/ideas/image-suggestions.md). From a built checkout, run `sh tests/suggestions/run.sh` with Node 26 and npm. It downloads pinned candidates from npm into a fresh directory, disables install scripts and removes the directory on exit. Each process gets an empty environment apart from PATH and disposable home and temp paths. No key or site setup needed.

## What passed

- The site's Sharp and the built media reader turned a generated sideways JPEG with EXIF GPS into an upright 32 × 32 crop. We intercepted the [Anthropic adapter’s fetch](https://ai-sdk.dev/providers/ai-sdk-providers/anthropic) at a reserved .invalid endpoint. The transmitted PNG matched the preview byte for byte and by digest. Every pixel was blue with no red half. No EXIF, orientation, XMP, IPTC or color profile remained. The complete JSON body matched one prompt, one image and the expected model, limit and schema. No tools, URLs for images, other fields or draft text.
- A disabled request or changed approval sent nothing. Each approved attempt made one call, including on 429, cancellation, timeout and malformed or hostile output. [Retries](https://ai-sdk.dev/docs/reference/ai-sdk-core/generate-text) and telemetry were explicitly off. The mock even echoed the fake key in an error. Auxiliary's operation log contained neither key nor payload.
- With the reply pending, changing only crop, focus or inherited framing to an identical override prevented acceptance. So did new typing, rules, target, field, asset, source bytes or record revision. Editing and accepting a suggestion used the same draft callback as typing. Undo restored earlier typing and refused to replace later work. Reload in a fresh Node process reopened the editor's recovery copy. Explicit Save used the existing file writer and changed only the requested JSON string.

## Decision and limits

Keep provider code in the [isolated trial](run.sh). The site chooses the model, allowed fields, framing and text limits.

Approval is a one-use frozen preview in a trusted process. Rules, inheritance and Undo are fixtures. This leaves real out-of-page consent, integration with the project rules, browser and phone behavior, concurrent writers, model support, quality, latency and cost unproven. No provider traffic. The adapter runs under [Node permissions](https://nodejs.org/api/permissions.html) without network access. Sharp requires native addons, so this is no sandbox for hostile dependencies. Node blocks fchmod for file locks in permission mode. The separate Save process runs without that restriction and loads no provider code.

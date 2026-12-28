# Image suggestions

**Deferred.** An editor on a phone could ask for a library title or a caption for one use of a photo. The site would choose the provider and model. Uploading a photo would never send it to a model.

Show the exact crop, prompt, provider and model before sending. Require a separate confirmation outside the site page for each request. Strip metadata from the preview and send only the approved image and prompt. Keep credentials on the server. Log the outcome without the request or reply.

Show the suggestion beside the current text. The author can edit it, dismiss it or accept it into the draft and undo it. Only Save writes the file. Leave filenames, IDs, credits and alt text alone.

The [mock request trial](../../tests/suggestions/README.md) checked the outgoing bytes and rejected replies after a change to the photo, framing, destination, rules or draft. It used no live provider.

Before trying a provider, repeat that check in the phone editor with a delayed reply. Change the crop while waiting. The old suggestion must leave newer work intact. Then accept a fresh suggestion and undo it. Try again, reload and save the recovered caption. Check that the library title and other uses stay unchanged. How to confirm each request on a phone, caption quality, latency and cost remain open.

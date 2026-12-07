# AWA editorial credits

Every public episode page and article page uses the same credits and change timeline. Labels separate writing, AI contributions, human edits, human approval and release. Elara is AWA's AI researcher and writer where her work is recorded. Robin Leonard and Tobi Webster can be credited separately for writing, editing or approving. Being a host, author or account owner does not imply approval.

## Existing publications

- The four older articles retain their existing published credits, not retrospective Elara bylines or review claims. Their original site entries are in commit `f959763cbc1c1135aeb7ed75cdb64e24bf4d9b25`. The Buzz correction was already part of that write-up; its timeline does not imply that the broadcast was re-edited.
- Episode dates come from the YouTube archive, except for Episode 7, which records a site listing, not a change in YouTube visibility. The transcript entries for Episodes 1–4 derive from `6ab707546bd492858fbd73c393afdc1365b7ce6f`.
- No unlisted or unreleased material is added to the site by the provenance data.

## Record a new article version

Inside the matching article's record in `data/editorial-provenance.json`, set `ledger` with: `version` (e.g. `1.0.0`), `fingerprint` (the output of `articleFingerprint` on the exact title, dek and ordered body), `origin` (`ai-generated` or `human-written`), `writer` (Elara or the recorded human writer), and `events`.

Move confirmed older `ledger` entries into that article’s `archive` array when you replace the current record. They remain in the public timeline with their historical version labels but never count as approval of the current text.

Every writing, AI contribution, editing and approval event needs a matching `version`, ISO `date`, `kind` (`write`, `assist`, `edit`, `approve`), confirmed `actor`, plain-language `detail` and a traceable `evidence` identifier. Public copy should describe the actual change without exposing private data; use only opaque evidence IDs in this public repository. Match hashes and versions conservatively. For edits and approvals on the same day, record their exact UTC timestamps to establish ordering. Do not copy any approval from an earlier version. An AI draft starts with a documented Elara writing event; fact-checking does not equal approval. No unsupported contribution percentages.

For episodes, a verified assistance event can note a documented contribution like research or an animation. Match the existing public video ID, identify the actual contribution, and do not put source footage, private drafts or links in a public record. A mutable YouTube player ID is not an immutable fingerprint of an approved media cut; only an exact article version can currently display human approval.

Run `npm run test:provenance` and `npm run build`. On a preview, check a blog article and an episode at narrow mobile and desktop widths. Open the history with the keyboard, confirm the visible dates, and verify existing episode media, index links and transcripts still work.

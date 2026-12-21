# Panel hooks — November 25, 2026

These are portable marketplace packages, compatible with stable Kudium 1.0.23.
They register a panel without automatically revealing it or starting playback.
Choose the named output in Panels after installation. No installer release is
required to use these packages.

## Research

- [Reddit: reviewing very large GitHub PRs](https://www.reddit.com/r/github/comments/1tgd329/how_do_people_usually_handle_reviewing_very_large/): the author describes losing track across review sessions and new commits. Replies favor smaller PRs and local review; a navigator is a convenience, not a substitute for either practice.
- [Reddit: natural read-aloud for websites/textbooks](https://www.reddit.com/r/audiobooks/comments/1kf0by8/anyone_found_a_good_readaloud_tool_for/): direct page extraction, less copy/paste, natural voices and student-friendly pricing are recurring requests. Replies mention Edge, ElevenReader, Speechify and local XTTS.
- [MDN: localService](https://developer.mozilla.org/en-US/docs/Web/API/SpeechSynthesisVoice/localService): distinguishes local speech services from remote voices. The player explicitly selects local voices only.
- [ElevenLabs API pricing](https://elevenlabs.io/pricing/api): reviewed on November 25. The Free/Pay-as-you-go column lists 10,000 characters for standard TTS models and 20,000 for faster variants. This is a limited allowance, not unlimited free speech, and requires an account/key. The current hook uses the free Web Speech API with installed Mac voices instead.

## Published packages

- [Read Aloud](https://browser.kudium.com/hooks/9594f984-2792-4e3e-ab02-489943094819): article/selection extraction; voice and speed selection;
  play/pause/resume/stop, passage navigation, progress seeking and transcript.
  Up to 30,000 extracted characters; no PDF/OCR, hidden content, cloud audio or
  audio-file export. Choose a local Mac voice or one of four optional natural English voices.
- [GitHub PR review navigator](https://browser.kudium.com/hooks/f837e01e-e524-4ac8-86d6-f78ee850a85c): loaded file/folder search, tests filter, file jumps,
  local session checklist, description and loaded thread excerpts. Tested on a
  public PR with 88 files. Up to 150 files within a bounded output budget; no GitHub API/token or review writes.
  Checklist marks are not GitHub Viewed state and are not invalidated by new
  commits: recheck your marks after updates. This tool does not assess code quality.
- [Page outline & link explorer](https://browser.kudium.com/hooks/37473415-ec2d-4d6c-b3ae-66784c8728b8): searchable headings, section jumps, unique link
  labels/domains, external/internal filters. Tested with 16 headings and 49 links.
  Up to 120 headings and 180 links within a bounded output budget. Refresh is manual; there is no polling.

## Reels AutoScroll (local site hook)

The portable [Reels AutoScroll package](reels-autoscroll.json) targets
`www.instagram.com/reels/*`. In the desktop feed, open **Panels → Reels AutoScroll**
and turn on Auto-scroll. Choose zero, one or two replays, or continuous looping.
Delay is disabled for continuous looping. Stop after turns off automation after
15, 30 or 60 minutes of wall time. It does not stop Instagram playback.

The counter counts a Reel on its first completion, excluding repeat plays.
The hook uses video events and the centered video in the vertical scroll snap
feed. No scrolling while hidden or while a dialog is open. Manual interaction
cancels a pending advance. Settings and counts stay in the current document
across Reel route changes and reset on reload. Instagram markup changes may
affect detection. No account data or video content is saved.

Run `node .erb/scripts/background-electron.cjs panel-marketplace-hooks-smoke.cjs --reels-only`
from `apps/browser` with ffmpeg on PATH. This uses a disposable native panel and
short local videos. Set `KUDIUM_REELS_EVIDENCE` to an output directory for
screenshots. The error state is exercised by disconnecting the fixture handler.

## Source and validation

Editable lifecycle and panel sources are in `src/`. Generate the standalone
JSON packages from the repository root:

```sh
node scripts/hooks/build-panel-packages.mjs
node scripts/hooks/validate-panel-packages.mjs
cd apps/browser
npm run test:marketplace-panels
cd ../..
python3 scripts/hooks/prepare-panel-captures.py # requires Pillow
```

Validation uses the shared package, injected hook-body, JavaScript/CSS and panel
schema validators. Native QA creates a disposable Electron profile, loads real
public pages, renders through the production sandboxed panel registry and action
IPC bridge, checks 280/368/640px layouts, exercises installed local speech and
PR checkmarks, and captures the real panel output. Lifecycle source execution
uses the shared hook-body wrapper with a fixture publisher bridge; this is not
proof of installation in the user's normal browser profile.

`captures/manifest.json` records source URLs and titles. Overview images place
an actual source-page capture beside the actual native panel capture; no browser
chrome, answers or results are invented. PNG masters stay outside public web
routes. The marketplace uploader re-encodes them into bounded WebP derivatives.
Review the images before publication. Never publish editor-code screenshots as
usage demonstrations.

Security: extracted text is rendered through textContent, indices are validated
before DOM navigation, credential-bearing/non-HTTP links are excluded, and speech
uses localService voices. Custom panels retain the production restrictive CSP,
isolated session and declared-action bridge. No API keys or new browser grants.

## Listening player redesign (published version 2)

Version 2 introduced compact SVG playback controls, system typography, a slim progress control, and expandable voice settings and transcript. The published version and hash are recorded in `panel-publication.json`.
The marketplace gallery shows actual playback, expanded voice settings and the
follow-along transcript. WebP masters and image hashes are in the capture manifest. Native QA checks both
collapsed and expanded layouts at 280/368/640px and captures the transcript state.

## Read Aloud (published version 3)

Version 3 renamed Listen to this page to Read Aloud. The updated hook places five controls on one centerline and shows the current
passage number in the Transcript row. Opening the transcript replaces the
excerpt with a searchable list. Search suspends automatic scrolling until
cleared. The estimate uses the selected speed. The Voice row expands to show
the installed voices and optional local download on Kudium 1.0.63 and later.

From `apps/browser`, run
`node .erb/scripts/background-electron.cjs panel-marketplace-hooks-smoke.cjs --listen-only`
to test playback, alignment, speed, seeking, search and selection refresh, and
update only the listening captures. Run
`node .erb/scripts/background-electron.cjs natural-voice-smoke.cjs` for the
muted download, error, preview, focus and playback tests in a disposable profile.
Then regenerate gallery images with the Python command above.

## Navigator redesigns (published PR version 4, explorer version 3)

Both panels share compact counts, system typography, SVG icons, search controls
and quiet list rows. PR filenames and folders are separated, with full paths in
tooltips. The explorer uses a segmented outline/source switcher. Additional context
is expandable. Native QA verifies file search, unchecked filtering and external
source filtering, plus source-list layouts at 280/368/640px. Refreshed gallery WebP
files and hashes are recorded together in the capture manifest.

## Page media gallery redesign (published version 5)

[Page media gallery](https://browser.kudium.com/hooks/51e0f62e-77d2-43c6-8d30-c423f595641c)
uses a responsive two/three-column image grid, compact media filters, SVG icons,
quiet captions and pagination. Images prefer their declared source URL and fall
back to a bounded page thumbnail; larger loaded media comes first. No playback
or file downloads start automatically. Image retrieval retains the shared panel
allowlist; only declared image URLs can load, with no script/frame/fetch grants.

Native QA uses the public Grand Canyon page on Wikimedia Commons and W3Schools
HTML Video page. It verifies image loading, image/audio/video filters, previous
and next page actions, and 280/368/640px layouts. The photo gallery screenshots
show real output beside the actual source page. The gallery runs after page load
and reveals its panel, preserving the original hook behavior.

## Natural English voices in custom HTML panels

The local Read Aloud package adds four optional Kokoro voices under
**Voice**. Heart and Michael use US English. Emma and George use
British English. System voices stay available. The speech API shipped in Kudium 1.0.63. Marketplace publication is separate.

Use `kudiumHookPanel.speech` inside the panel script. Older versions may lack
this API. Call `status()` when opening voice settings. It returns
`{ installed, voices }` with `id`, `name` and `lang` for each voice. Call
`install()` directly from a click. Kudium asks for confirmation and downloads
the pinned Kokoro-82M quantized ONNX model and tokenizer files from Hugging Face
(92 MB total), verifies their SHA-256 hashes and caches them in the browser
profile. Declining returns `installed: false`. Downloads never include article text.

```js
const speech = kudiumHookPanel.speech;
download.hidden = !speech;
download.onclick = async () => {
  const { installed, voices } = await speech.install();
  if (installed) populateVoicePicker(voices);
};
```

For playback, create or resume an AudioContext from a user gesture. Supply
1–300 characters, a returned voice ID, and an optional speed from 0.75 to 2.
The engine processes one request at a time. Await each request and ignore stale
results after stopping, changing articles or switching voices. A hidden or
inactive panel may lose access. Handle rejections and offer a system voice.

```js
const audio = await speech.synthesize(text, voiceId, 1);
if (!audio.installed) return;
const buffer = context.createBuffer(1, audio.samples.length, audio.sampleRate);
buffer.copyToChannel(new Float32Array(audio.samples), 0);
const source = context.createBufferSource();
source.buffer = buffer;
source.connect(context.destination);
source.start();
```

See `src/listen-article.panel.js` for playback cancellation, previews and
one-passage lookahead. Rebuild with `node scripts/hooks/build-panel-packages.mjs`
and validate with `node scripts/hooks/validate-panel-packages.mjs` at the repo root.

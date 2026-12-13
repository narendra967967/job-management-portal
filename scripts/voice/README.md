# The interviewer's voice

This page is about goonj, the free voice made on the candidate's computer. The other provider, Sarvam, is a paid
service: its key and price are in Interview settings → Conversation mode, and the code is
`lib/mock-interviews/voice-service.ts`.

goonj's ten Indian English voices. The owner chose Divya and Sameer by ear on December 12, 2026, after hearing 14
free ones; admin decides which are offered (Interview settings → Conversation mode).

## Not cleared for release

**Settle this before customers hear it.** The model is [goonj 1 82M](https://huggingface.co/BH-Builds/goonj-1-82M),
which says it's Apache 2.0. Its page also says it was trained on audio made with ElevenLabs and Fish Audio. Their
terms may not allow that audio to train a voice model, or allow that model in a paid product. The author's
license can't settle it. The choices are: written confirmation, a lawyer's view, or a voice with a clean history.

Until then don't offer these voices in prod. The settings page says so too.

## How it works

| Step | Where | What |
|---|---|---|
| 1. Text to sounds | Our server, `lib/mock-interviews/speech.ts` | A dictionary of 183,000 words, with eSpeak NG guessing the rest |
| 2. Sounds to voice | The candidate's computer, `public/voice-worker.mjs` | The model, 118 MB, downloaded once and kept by the browser |
| 3. Playing it | `components/mock-interviews/talk/natural-voice.ts` | Sentence by sentence, so the first starts while the rest are made |

No sound leaves the computer, and an interview costs nothing extra. If the voice can't run, the browser's own takes over.

- **Processor cores.** Browsers only allow several to a page that's cut off from other sites, which would break
  payments. So the worker lives in a tiny page of its own, `public/voice-frame.html`. It must not be
  `display: none`: Chrome then gives it the slow cores and everything takes twice as long.
- **eSpeak NG is GPL** (inside the `phonemizer` package), so it stays on our server and is never sent to a browser.
- **Measured** on the owner's laptop: the first sentence is ready about 1.7 seconds after the question appears.

## Making the files

`public/voice/v2` isn't in git. `npm run voice` makes it, with Docker. A fresh build differs by a few bytes from the one the
owner approved and hasn't been compared by ear yet, so listen to it before using it. Before release, the files need a home the
image build can fetch them from. Candidates download about 135 MB each, so count that traffic too.

`lib/mock-interviews/data/words-en.tsv.gz` is the American dictionary of [misaki](https://github.com/hexgrad/misaki)
0.9.4 (Apache 2.0), one line per word: the word, a tab, its sounds. The voices were trained on these sounds, so
British or "Indian" ones make them worse; the accent is in the voices.

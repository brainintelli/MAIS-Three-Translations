# Three Translations

**A code-generated animated explainer for the preprint _MAIS: an in-vitro sandbox enables adaptive neuromodulation via scalable neural interfaces_ (Chen H. et al., bioRxiv 2025).**

[Full-quality video](https://github.com/brainintelli/MAIS-Three-Translations/releases) · [Preprint on bioRxiv](https://doi.org/10.1101/2025.03.15.641656) · [Preprint PDF in this repository](paper/) · [中文说明](README.zh-CN.md)

https://github.com/user-attachments/assets/2ea3e7a3-9bee-4f81-80a4-c51c8d30f023

The film is 2 minutes 28 seconds long, has no narration and tells the paper's card-game protocol through captions and pictures. It follows one idea: living tissue and a computer need a shared code. The film reads the three modules of the paper's closed loop (stimulus encoding, response decoding, adaptive feedback) as three translations: **where** a pulse lands, **how many** spikes follow, and **in what rhythm** the tissue is stimulated afterwards.

Every frame is drawn by code: three.js for the 3D scene, with an HTML and SVG layer on top for captions, labels and cards. The picture is a pure function of time: on the same machine, the same moment always renders the same pixels. The story web page and the exported video run on the same timeline.

![Opening shot: lab-grown neural tissue on a microelectrode array, with one card dealt as a pulse](media/01-opening.jpg)

## The eight chapters

| Chapter | What it shows | Time |
|---|---|---|
| 1 Tissue and chip | One card, one pulse, one count; the whole chip; tissue, electrodes and computer as three layers | 0:00–0:20 |
| 2 Before the game | Mapping which units fire first and which respond later; stimulation sites and readout zones | 0:20–0:36 |
| 3 Where | Dealing: where the pulse lands decides which card is dealt | 0:36–0:43 |
| 4 How many | Playing: the zone that fires most plays its card; the rule | 0:43–1:00 |
| 5 In what rhythm | The two stimulation patterns the paper calls “reward” and “punishment”; 240 rounds | 1:00–1:18 |
| 6 Reported in the paper | Two results, shown as cards with their figure numbers | 1:18–1:47 |
| 7 Players and a judge | Three chips: the computer as judge, then a third tissue as judge | 1:47–2:10 |
| 8 One code | Back to the opening shot; the three words; title card | 2:10–2:28 |

![Playing: the zone that fires most plays its card](media/06-playing.jpg)

## Evidence boundary

Please read the film with these limits in mind.

- **The firing you see is an illustrative simulation, not experimental data.** Every spike, spike count and response to stimulation in the film comes from a small simulation written for this visualization. Frames that show it carry a corner label saying so.
- **The simulation contains no learning mechanism.** Nothing in it changes because of “reward”, “punishment” or the number of rounds played.
- **Some clips are hand-picked or scripted so that the picture reads clearly.** Several shots use a random seed chosen among many, so they are illustrations, not typical runs. In chapter 5 the firing under the two stimulation patterns is scripted: each cell fires the same number of times in both, placed on the beat for “reward” and scattered for “punishment”, because the paper does not report how much the tissue fires during stimulation.
- **Experimental results from the paper appear only on the two result cards** (chapter 6), each with its figure number. Equipment and protocol figures (26,400 electrodes, 50 Hz, 240 rounds) are also taken from the paper. [docs/数字出处表.md](docs/数字出处表.md) lists every number with the page of the preprint it comes from (in Chinese).
- **The preprint has not been peer reviewed.** The film reports results in the paper's voice (“the paper reports …”) and makes no claim of its own that the tissue learned, won or understood anything. It shows no accuracy figures and states no cause.
- **“Reward” and “punishment” are the paper's names for two stimulation patterns.** They are always shown in quotation marks.
- **Synchronized unit pairs are statistical pairs, not physical connections.** For that measure the paper reports no comparison group that did not play; the card says so on screen.
- **The tissues are never connected to each other.** In the multi-player chapter every signal passes through the computer. The three chips drawn there are one illustrative tissue layout, turned and mirrored.
- The chip is the MaxOne high-density microelectrode array from MaxWell Biosystems, a commercial product.

![The P90 result card, with figure number and preprint notice](media/10-reported-in-the-paper.jpg)

## Watch it

- **Video:** the English cut plays at the top of this page (720p). GitHub starts it muted, so turn the sound on in the player. The full-quality 1080p file is attached to the [latest release](https://github.com/brainintelli/MAIS-Three-Translations/releases).
- **Web page:** build and serve it locally (below). The page has a chapter bar, play and pause, a language switch (Chinese, English, or both) and a sound switch that is off by default.

![Chapter 7: a third tissue in the judge's seat, with every signal passing through the computer](media/12-players-and-a-judge.jpg)

## Run it locally

You need Node.js 24 or later.

```bash
npm ci
npm run build
npm run preview
```

Then open http://localhost:5184. Keys: space plays and pauses, the arrow keys step one second, comma and period step one frame, and 1–8 jump to a chapter.

The page starts playing when it opens. Useful address parameters: `?lang=en` (English only), `?lang=zh` (Chinese only), `?lang=both` (default), `?t=42` (open paused at second 42), `?t=42&play` (play from second 42).

## Export the video yourself

Export needs ffmpeg and Google Chrome, and has only been run on macOS with an Apple GPU. On another system you need to change three things in `export/render.mjs`: the Chrome path (`CHROME`), the launch flag `--use-angle=metal`, and the check that the GPU is Apple's. `scripts/smoke.mjs`, `scripts/player-check.mjs` and `scripts/fps.mjs` use the same Chrome path.

```bash
npm run audio                                                  # synthesize the soundtrack → out/audio/film.wav, public/audio/film.m4a
npm run build
npm run export:en                                              # frame-by-frame export, silent  → out/film-en.mp4
node scripts/mux-film.mjs out/film-en.mp4 out/film-en-sound.mp4   # add the soundtrack
npm run verify:en                                              # same frame, same pixels, however it is rendered
npm run check:flash:en                                         # flash-safety check on the exported video
```

`npm run audio` rewrites the committed `public/audio/film.m4a` and `public/audio/film.json`; with a different ffmpeg build the encoded bytes may differ from the committed ones.

Drop the `:en` and the `-en` for the bilingual cut. `npm run check` runs the text and code checks (wording rules, caption timing, minimum type size, number provenance, determinism, soundtrack in step with the picture).

Pixel hashes are only comparable between exports made on the same GPU.

## How it is built

- `src/sim/` — tissue layout and the illustrative firing model; `scripts/bake.ts` bakes it to `public/baked/sim.json` at build time
- `src/world/`, `src/post/` — the 3D picture (electrode array, tissue, neurites, cell bodies) and post-processing
- `src/ui/` — captions, labels, cards, data cards, title card, player controls, and all on-screen text (`strings.ts`)
- `src/timeline/` — what the picture is at each moment: roughly one file per shot, scheduled from caption reading time
- `src/audio/` — the soundtrack, synthesized in code from the picture itself: one grain per spike, one short tone per stimulus, a soft tick when spikes are counted, over a quiet pitchless bed. No samples and no music.
- `src/data/paper.ts` — the source of every paper number shown on screen; `src/data/captions.json` — all captions
- `export/render.mjs` — frame-by-frame export, stills, reproducibility check

Source comments are written in Chinese. They also mention production milestones (M0, M1a, M1b, M2) and review item numbers from the making of the film.

## Citation

If you use or discuss this visualization, please cite the preprint it explains:

> Chen H., Chen F., Chen X., Liu Y., Xu J., Li J., et al. MAIS: an in-vitro sandbox enables adaptive neuromodulation via scalable neural interfaces. bioRxiv 2025.03.15.641656 (2025). https://doi.org/10.1101/2025.03.15.641656

A machine-readable entry is in [CITATION.cff](CITATION.cff).

## License

- **Code** (everything under `src/`, `scripts/`, `export/`, and the build configuration, apart from the caption and on-screen text noted next): MIT, see [LICENSE](LICENSE).
- **The film and its content** (rendered video, stills, soundtrack, and the caption and on-screen text in `src/data/captions.json`, `src/data/captions.short.json` and `src/ui/strings.ts`): CC BY-NC-ND 4.0, see [LICENSE-CONTENT](LICENSE-CONTENT). In practice: you may reuse and adapt the code, including for films of your own, and you may share this film unchanged for non-commercial purposes, but you may not publish an altered or re-captioned version of it.
- **Everything else written for this repository** (documentation, generated data such as `public/baked/` and `public/audio/film.json`): MIT, unless noted.
- **The preprint PDF** in `paper/` belongs to its authors and is distributed under the CC BY-NC-ND 4.0 license they chose; see [paper/README.md](paper/README.md).
- **Fonts** keep their own licenses, and the **Brainintelli name and logo** are not licensed for reuse; see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

Visualization by Brainintelli.

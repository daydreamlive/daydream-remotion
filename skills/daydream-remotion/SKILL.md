---
name: daydream-remotion
description: Add a soundtrack to a Remotion video with Daydream's music API. Reads the composition's fps, length and timeline (Sequence, Series, TransitionSeries, voiceover Audio), works out every cut to the millisecond, and sends one cue sheet that comes back as a single WAV, the music with each sound effect on its frame, laid under the composition from frame 0. Also re-scores after an edit, swaps a single sound, and scores a rendered video that has no cut list.
when_to_use: The user wants music, a score, a soundtrack, sound effects, whooshes or hits for a Remotion project, or asks to re-score, retime or change a sound in one. Trigger phrases include "add music to my Remotion video", "score this composition", "soundtrack for my Remotion promo", "a whoosh on every transition", "the cuts changed, redo the music".
argument-hint: "[composition id] [what the music should sound like]"
allowed-tools: Bash(node "${CLAUDE_SKILL_DIR}/scripts/daydream.mjs" *)
---

# Soundtrack a Remotion composition with Daydream

Daydream's music API takes a **cue sheet**: the music in words, plus each sound with the second it lands on.
One request makes the music and up to 12 different sounds, puts every sound within a millisecond of its
time, and returns one mixed WAV, up to 2 minutes. Remotion already knows every cut to the frame, so the job
is mostly arithmetic: read the timeline, turn frames into seconds, send the sheet, lay the WAV at frame 0.

The helper script does the parts that must be exact (frame to second conversion, every limit in the docs,
sending, polling, downloading). You do the reading and the taste.

```
S="${CLAUDE_SKILL_DIR}/scripts/daydream.mjs"
node "$S" build  daydream/<name>.timeline.json      # dry run: prints the cue sheet, spends nothing
node "$S" mock   daydream/<name>.timeline.json      # free test WAV, a click on every sound
node "$S" send   daydream/<name>.timeline.json      # makes it, waits, downloads to public/daydream/<name>.wav
node "$S" get    <song-id> --out public/daydream/<name>.wav   # a song made through the MCP server
node "$S" sfx    "a glass shattering" --seconds 2   # one sound effect, 5 credits
node "$S" score  out/video.mp4 --sound both         # a video with no cut list
```

Run every command from the Remotion project's root (the folder with `package.json` and `public/`).
Field names, limits and prices below are from https://gen.daydream.live/docs#cue. If the API answers
400, its message names the field or sound to change: fix that and send again, nothing was counted.

## 1. Read the composition

1. Find the composition: `src/Root.tsx` (or wherever `registerRoot` points) lists each `<Composition id
   fps durationInFrames>`. If there are several, ask which one. If `calculateMetadata` sets the length,
   run `npx remotion compositions` and read fps and duration from its output.
2. Open its component and walk the tree. Write down, in **frames of the composition**:
   - every scene: where it starts and how long it runs;
   - every cut: the frame where one scene gives way to the next;
   - every transition: its start, length and kind (fade, wipe, slide);
   - every `<Audio>` / `<Html5Audio>` that is speech: its range (that's `voice`);
   - moments worth a sound: a logo landing, text slamming in, a counter finishing, a product reveal. Look
     for `spring()`/`interpolate()` keyframes inside scenes; they say when things move.
3. Resolve positions with `reference/timeline.md`. The short version: a nested `<Sequence from>` adds to its
   parent's start; `<Series.Sequence>` starts where the one before ended, plus its `offset`; in a
   `<TransitionSeries>` each transition pulls the next scene earlier by its own length, and the viewer sees
   the change at the transition's midpoint. Read constants and props through to numbers; don't guess.
4. Check the total: the last scene's end should equal the composition's `durationInFrames`. If it doesn't,
   say so before going on.

Limits that shape this: 2 to 120 seconds. Longer than 2 minutes: split into two sheets at a scene cut and
lay the second WAV in a `<Sequence from>` at that cut.

## 2. Decide how it sounds

First, which way to make it. Unless the user has said, ask in one line and recommend one:

| | Your cuts (a cue sheet) | Daydream watches it (video scoring) |
|---|---|---|
| Timing | each sound on the frame the code says, within a millisecond | timed to what happens on screen |
| Sounds | you choose each one | made for what's seen |
| Cost | 10 credits (10¢) | 30 credits, 35 for music and sound effects; an account's first video is free |
| Length | up to 2 minutes | up to 1 minute |
| Needs | nothing more | a render first |

Recommend the cue sheet when the timeline is in the code (motion graphics, text, slides, product demos). Recommend
video scoring when the action is in footage the code only plays (an `<OffthreadVideo>` or `<Video>` of a clip,
a screen recording), or when the user wants it done without choosing sounds. For video scoring, go to
"No cut list" in step 6. The rest of this step and steps 3 and 4 are for the cue sheet.

Then ask the user what the music should be, unless they've said or the scenes make it obvious (a product launch,
a data story, a game trailer). Offer a one-line proposal they can accept: genre, mood, two or three named
instruments, tempo feel. Plain words work best ("warm synth pop with a punchy kick and bright plucks"), not a
stack of genres or adjectives without instruments.

Then propose the sounds, as a short table they can edit: frame, seconds, sound, shape, level. Good defaults:

| Moment | Sound | Fields |
|---|---|---|
| A transition or hard cut | "a deep whoosh" | `shape: "swell"` so it peaks on the cut, `level: "normal"` |
| A title or logo landing | "a heavy cinematic impact" | `shape: "hit"`, often `level: "loud"` |
| Text or UI popping in | "a soft UI click" / "a light pop" | `level: "soft"` |
| Something that runs (typing, rain, a crowd) | "fast keyboard typing" | `end` set, 0.5 to 30 s |

Keep it sparse: a sound on every cut of a fast edit gets tiring. Under voiceover, prefer `soft`. Reuse the
same words for the same kind of moment: the same words at another time reuse the sound already made, and a
sheet takes 12 different sounds, placed up to 60 times in all. A sound is its words and its length, so
"a deep whoosh" with and without an `end` are two sounds.

## 3. Write the timeline, then the cue sheet

Write what you found to `daydream/<composition>.timeline.json` in the project, in frames, so it can be
checked against the code and rebuilt after an edit. The format (every field is documented in
`reference/timeline.md`):

```json
{
  "composition": "Launch",
  "fps": 30,
  "durationInFrames": 450,
  "caption": "warm synth pop, punchy kick, bright plucks, confident and clean",
  "ending": "button",
  "sections": [
    { "from": 0,   "to": 120, "energy": 2, "words": "sparse intro, plucks only", "parts": { "drums": "off" } },
    { "from": 120, "to": 330, "energy": 4, "words": "full groove" },
    { "from": 330, "to": 450, "energy": 3, "words": "logo, resolve" }
  ],
  "accents": [
    { "frame": 105, "sound": "a deep whoosh", "shape": "swell" },
    { "frame": 330, "sound": "a heavy cinematic impact", "level": "loud" }
  ],
  "hits": [ { "frame": 330, "strength": "hard" } ],
  "voice": [ [150, 270] ],
  "out": "public/daydream/launch.wav"
}
```

How each cue field comes from the timeline:

- `duration`: `durationInFrames / fps`.
- `cue.caption`: the music in words, up to 300 characters.
- `cue.accents`: each sound. `at` is seconds to the millisecond (the script turns `frame` into it), `end` for
  a sound that runs, `level` soft/normal/loud, `shape` hit/swell. A swell rises into `at`: put it on the cut.
- `cue.sections`: one per scene or group of scenes, start to end, up to 8, each at least a second. `energy`
  is 1 (still) to 5 (full) and moves at most two steps from one section to the next. `parts` sets drums,
  bass, guitar, keys, other to on/quiet/off. Merge short scenes rather than drop sections.
- `cue.hits`: moments the music itself lands on (a reveal, the logo), `soft` or `hard`, two hard at most.
- `cue.voice`: each voiceover `<Audio>` range as `[start, end]`; the music comes down under it.
- Optional: `cue.key` ("A minor"), `cue.bpm_low`/`cue.bpm_high` (60 to 200, 8 to 20 apart; the API picks the
  tempo in that range that puts most sections and hits on a bar line), `cue.ending` button/hold/fade.

Then do a dry run and show the user the summary it prints (every sound with its frame and second, and the
cost):

```
node "$S" build daydream/<name>.timeline.json --out daydream/<name>.request.json
```

Cost: 10 credits (10¢) with sounds, however many; 5 with none; twice that with `"variations": 2`.

If the user wants to hear the timing before spending anything, `node "$S" mock ...` writes
`public/daydream/<name>.mock.wav`, silence with a click on every sound and a thump on every hit. Wire that in
(step 5) and scrub the Remotion Studio: each click should land on its cut.

## 4. Send it

Use whichever is available, in this order:

**The Daydream MCP server**, if its tools are connected (`create_song`, `get_song`; installed with
`claude mcp add --transport http daydream https://gen.daydream.live/mcp`). It signs in with the user's
Daydream account, so no key is needed. Call `create_song` with `duration` and `cue` exactly as the build
step printed them, then either poll `get_song` every 2 seconds, or hand the id to the script, which polls and
downloads (this needs a key; without one, download `takes[0].wav_url` with
`node "$S" download <wav_url> public/daydream/<name>.wav`, audio links need no key).

**The HTTP API**, with `DAYDREAM_API_KEY` in the environment or the project's `.env`:

```
node "$S" send daydream/<name>.timeline.json
```

It posts to `https://gen.daydream.live/v1/songs`, polls `GET /v1/songs/{id}` every 2 seconds until `done` or
`failed`, downloads `takes[0].wav_url` (48 kHz 16-bit stereo, the music with every sound on it) to the
timeline's `out`, and writes `public/daydream/<name>.json` beside it: the song id, seed, links, the sheet as
it was made (sections moved to the nearest bar line), `sounds` and `sounds_missing`.

No key and no MCP server: tell the user how to get one (https://app.daydream.live/dashboard/api-keys; the API
draws on credits, 1 credit = 1¢, packs from $3) or to add the MCP server, and stop at the dry run.

Errors worth knowing: 402 `pack_required` means the account has no credits yet (the message has a buy link);
429 `too_many` means three songs are already being made, wait for one. A failed song gives its credits back.

**Always check `sounds_missing`.** It names, by their words, any sound that couldn't be made. The file then
has the music and the other sounds. Tell the user which, and offer to place a separate sound effect for it
(step 6).

## 5. Lay it under the composition

Add one audio element at the top level of the composition's component, so it starts at frame 0. Use
`<Audio>` from `@remotion/media` if the project has that package (Remotion's recommended audio component);
otherwise `<Html5Audio>` from `remotion` (on Remotion before 4.0.3xx it is called `<Audio>`, from
`remotion`). Check `package.json` and the existing imports.

```tsx
import {staticFile} from 'remotion';
import {Audio} from '@remotion/media';

// first child of the composition's root element, outside every Sequence and Series
<Audio src={staticFile('daydream/launch.wav')} />
```

Put it outside any `<Sequence>`, `<Series>` or `<TransitionSeries>`: inside one, it would start at that
scene's frame instead of 0. If the project already has a music track, ask before replacing it. Leave
voiceover `<Audio>` as it is; the music was made to duck under it.

Then offer a preview render: `npx remotion render <composition-id> out/<name>.mp4`. Ask first; the first
render downloads a headless browser and can take a while. A quick check without rendering: `npx remotion
studio` and scrub to a cut.

## 6. Other jobs

**Re-score after an edit.** Re-read the composition (step 1) and rewrite the timeline from the code, not from
the old file: scenes move, and every sound after a changed scene moves with them. Keep the caption and the
sound words so the result stays close. Show the user what moved (old frame to new), then build and send.
Pass the old take's `seed` (in `public/daydream/<name>.json`) as `"seed"` in the timeline to keep the music
close; the docs don't promise it comes back identical. Write to the same `out` so the `<Audio>` needs no
change, or to a new name to compare.

**Change or add one sound.** A sound in the sheet is part of the mixed WAV, so changing its words means
sending the sheet again (10 credits; the music is made again too). To try sounds without touching the music,
make each as a single sound effect and place it on its own:

```
node "$S" sfx "a camera shutter click" --seconds 2 --out public/daydream/sfx/shutter.wav
```

Words with no music in them make a sound effect (5 credits, up to 30 s); the script warns if the words read
as music. Place it at its frame, inside the composition and outside other sequences:

```tsx
<Sequence from={212} durationInFrames={60} name="sfx: shutter" layout="none">
  <Audio src={staticFile('daydream/sfx/shutter.wav')} />
</Sequence>
```

For a sound that should peak on a cut (a whoosh), start the Sequence a little before it, about 10 frames
at 30 fps, and nudge by ear. To replace a sound that's already in the mix, take it out of the timeline, send
the sheet again, then place the new one as above. For a sound you expect to keep changing, leave it out of the
sheet from the start.

**No cut list.** When the timing isn't in code (a single `<OffthreadVideo>` of edited footage, or a finished
render), score the video itself: render first if needed, then

```
node "$S" score out/video.mp4 --sound both --prompt "tense synth score, sparse"
```

`--sound` is `music`, `sound_effects` or `both`. The video is an MP4, MOV or WebM up to 1 minute and 200 MB; a
local file is uploaded first. It costs 30 credits for music or sound effects, 35 for both, and an account's
first video is free. It saves the WAV and prints `video_url`, the video with the sound on it. Lay the WAV at
frame 0 as in step 5.

## Talking to the user

Say what the music does, in plain words: "the music comes down under the voiceover", "a whoosh peaks on each
cut". Give costs in credits and cents. Don't call the music "AI"; it's Daydream's music API, and the songs
are royalty-free for commercial videos.

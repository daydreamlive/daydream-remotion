# Reading a Remotion timeline into frames

Everything is in frames of the composition (its `fps`). The script turns frames into seconds as
`round(frame / fps * 1000) / 1000`, so frame 105 at 30 fps is 3.5 s and frame 100 at 30 fps is 3.333 s.

## Where things start

| Code | Starts at (composition frame) | Runs for |
|---|---|---|
| `<Composition fps durationInFrames>` | 0 | `durationInFrames` |
| `<Sequence from={f} durationInFrames={d}>` | parent start + `f` | `d` (default: to the parent's end) |
| `<Sequence>` nested in a `<Sequence>` | starts add up | clipped by the parent |
| `<Series.Sequence durationInFrames={d} offset={o}>` | end of the previous one + `o` (the first: series start + `o`) | `d` |
| `<TransitionSeries.Sequence durationInFrames={d}>` | previous scene's start + its length − the transition between them | `d` |
| `<TransitionSeries.Transition timing={linearTiming({durationInFrames: t})}>` | overlaps the end of the scene before and the start of the next by `t` | `t` |
| `<TransitionSeries.Overlay>` | on the cut, no change to timing | |
| `<Audio from={f}>` (`@remotion/media`) | parent start + `f` | as a Sequence |
| `trimBefore` on audio or a sequence | doesn't move the start | |
| `playbackRate={r}` on a Series.Sequence | the next one starts after `d / r` frames | |
| `<Freeze>` / `freeze` | doesn't move anything | |

`springTiming()` transitions have a length too: if it isn't written out, read it from the call
(`durationInFrames` option) or estimate with `measureSpring` from `remotion` and say it's an estimate.

## Where the cut is

- **Hard cut** (`<Series>` or plain sequences back to back): the first frame of the next scene.
- **Transition** (fade, wipe, slide, flip): the viewer feels the change at its midpoint:
  `transitionStart + t / 2`. Put a swell's `at` there. Put a hit on the incoming scene's first full frame,
  `transitionStart + t`, when the next scene lands with a slam.
- **Overlay** (light leak, flash): the cut itself, which the overlay is centred on.

## Worked example, 30 fps

```tsx
<TransitionSeries>
  <TransitionSeries.Sequence durationInFrames={120}><Title /></TransitionSeries.Sequence>
  <TransitionSeries.Transition presentation={wipe()} timing={linearTiming({durationInFrames: 20})} />
  <TransitionSeries.Sequence durationInFrames={150}><Feature /></TransitionSeries.Sequence>
  <TransitionSeries.Transition presentation={fade()} timing={linearTiming({durationInFrames: 10})} />
  <TransitionSeries.Sequence durationInFrames={120}><Logo /></TransitionSeries.Sequence>
</TransitionSeries>
```

- Title: 0 to 120. Wipe: 100 to 120, midpoint 110 (3.667 s).
- Feature: starts 100, ends 250. Fade: 240 to 250, midpoint 245 (8.167 s).
- Logo: starts 240, ends 360. Total 120 + 150 + 120 − 20 − 10 = 360 frames, 12 s; it should match the
  composition's `durationInFrames`.

## The timeline file

```jsonc
{
  "composition": "Launch",          // the <Composition id>; names the output file
  "fps": 30,
  "durationInFrames": 450,          // or "duration" in seconds
  "caption": "...",                 // the music in words, up to 300 characters
  "key": "A minor",                 // optional, one of the 24 major and minor keys
  "bpm": [96, 110],                 // optional, 60 to 200, 8 to 20 apart
  "ending": "button",               // optional: button (default), hold, fade
  "sections": [                     // optional, up to 8, contiguous, each at least 1 s
    { "from": 0, "to": 120, "energy": 2, "words": "...", "parts": { "drums": "off", "keys": "quiet" } }
  ],
  "accents": [                      // the sounds
    { "frame": 110, "sound": "a deep whoosh", "shape": "swell", "level": "normal" },
    { "frame": 130, "endFrame": 190, "sound": "fast keyboard typing", "level": "soft" }
  ],
  "hits": [ { "frame": 250, "strength": "hard" } ],
  "voice": [ [150, 270] ],          // [from, to] in frames; add "voiceInSeconds": true for seconds
  "seed": 482113,                   // optional: an earlier take's seed, when re-scoring
  "variations": 1,                  // optional: 2 makes two versions, and counts twice
  "video": "https://...",           // optional: the rendered video, up to 2 min; the take gets video_url too
  "out": "public/daydream/launch.wav"
}
```

Any time may be given in seconds instead: `at`/`end` on accents and hits, `start`/`end` on sections.
A file that is already an API request body (`{"duration": ..., "cue": {...}}`) is sent as it is.

## Limits the script checks

From https://gen.daydream.live/docs#cue-limits: length 2 to 120 s; caption 300 characters; a sound's words
80 characters; 12 different sounds (words plus length), 60 placed; a moment up to 2 s, a sound that runs
0.5 to 30 s; `at` before the end and in seconds; up to 8 sections of at least 1 s, energy 1 to 5 moving at
most two steps; section words 160 characters; two hard hits at most; bpm range 60 to 200, 8 to 20 apart.

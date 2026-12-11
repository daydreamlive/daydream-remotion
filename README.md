# Daydream for Remotion

A Claude Code skill that scores a [Remotion](https://www.remotion.dev) video: music in the style you describe,
with a whoosh, an impact or a click on each cut, every one within a millisecond of its frame, in one WAV laid
under your composition.

Remotion already knows where every cut is. The skill reads your composition (`fps`, length, `<Sequence>`,
`<Series>`, `<TransitionSeries>`, any voiceover `<Audio>`), turns it into a cue sheet for
[Daydream's music API](https://gen.daydream.live/docs#cue), and adds the result at frame 0:

```
> add music to the Launch composition, upbeat synth pop, a whoosh on each transition

Length 15 s at 30 fps.  Music: "bright synth pop for a product launch, punchy kick, plucked synths ..."
  section       0 s to   3.333 s  energy 2  title, plucks and pads, no drums yet
  section   3.333 s to       8 s  energy 3  steady groove under the voiceover
  sound     3.667 s  frame   110  swell/normal  a deep whoosh
  sound     4.333 s  frame   130  hit/soft  a soft UI click
  sound        12 s  frame   360  hit/loud  a heavy cinematic impact
  voice     4.333 s to 8.333 s
Costs 10 credits ($0.10).
```

One request makes the music and up to 12 different sounds, placed up to 60 times, up to 2 minutes long. The
music comes down under the voiceover and builds where the scenes do. Royalty-free for commercial videos.

## Install

This repo is its own plugin marketplace, so you add it first and then install the plugin from it. In a Claude
Code session:

```
/plugin marketplace add daydreamlive/daydream-remotion
/plugin install daydream-remotion@daydream
```

On Claude Code 2.1.275 or newer, one line does both:
`/plugin install daydream-remotion --marketplace daydreamlive/daydream-remotion`. From a terminal instead of a
session:

```bash
claude plugin marketplace add daydreamlive/daydream-remotion
claude plugin install daydream-remotion@daydream
```

Without the plugin system, copy the skill folder into your skills, for every project (`~/.claude/skills/`) or
for one (`.claude/skills/` in that project). Claude Code picks it up without a restart:

```bash
git clone https://github.com/daydreamlive/daydream-remotion /tmp/daydream-remotion
cp -R /tmp/daydream-remotion/skills/daydream-remotion ~/.claude/skills/
```

### For a team

To offer it to everyone who works on a Remotion project, commit this to the project's `.claude/settings.json`:

```json
{
  "extraKnownMarketplaces": {
    "daydream": { "source": { "source": "github", "repo": "daydreamlive/daydream-remotion" } }
  },
  "enabledPlugins": { "daydream-remotion@daydream": true }
}
```

Each person then trusts the folder when Claude Code asks, and installs it once:
`claude plugin install daydream-remotion@daydream --scope project`.

It isn't in Anthropic's plugin directory: that directory doesn't list software that makes audio. These are the
ways to install it.

Then give it a way to make sound, one of:

- **The Daydream MCP server**, signed in with your Daydream account, no key to manage:

  ```bash
  claude mcp add --transport http --scope user daydream https://gen.daydream.live/mcp
  ```

  then `/mcp` in a session to sign in.

- **An API key** from your [Daydream account page](https://labs.daydream.live/account/#api-keys), in your
  shell or your project's `.env` (keep it out of git):

  ```bash
  export DAYDREAM_API_KEY=...
  ```

## Use it

In your Remotion project, ask Claude Code:

- "Add a soundtrack to the Launch composition: warm synth pop, an impact on the logo."
- "Score this video. Ask me what the music should be."
- "I moved the stats scene. Re-score it."
- "Swap the click on the feature list for a camera shutter."
- "Score `out/final.mp4`, music and sound effects." (for a video with no cut list in code)

It reads the timeline, looks at a still of each scene, and recommends one of two ways, whichever is more
likely to sound right for your video:

- **On your cuts**, for videos drawn by the code (titles, motion graphics, charts, UI). Each sound goes on
  the exact frame, and you approve the list of sounds and the price (10¢) before anything is made.
- **Daydream watches it**, for videos that are mostly footage, where the moments that need a sound happen
  inside the clips. It renders the video, and Daydream makes music and sound effects for what it sees (35¢,
  your first one free, up to 1 minute). You approve before it's sent, and watch the result before it goes
  into your project.

Either way it saves the WAV to `public/daydream/<composition>.wav` and adds:

```tsx
<Audio src={staticFile('daydream/launch.wav')} />
```

If a sound couldn't be made, it tells you which, and can place a separate sound effect there.

### Try it without spending anything

The helper script runs on Node 18 or newer, with no packages to install:

```bash
node skills/daydream-remotion/scripts/daydream.mjs build example/daydream/launch.timeline.json   # the cue sheet
node skills/daydream-remotion/scripts/daydream.mjs mock  example/daydream/launch.timeline.json   # a WAV of clicks
```

`mock` writes a WAV with a click on every sound. Lay it under the composition and scrub: each click should sit
on its cut.

## What it costs

Daydream's music API draws on credits: 1 credit is 1¢, and packs start at $3 for 300. The MCP server also
uses your account's free songs.

| Job | Credits |
|---|---|
| A cue sheet with sounds, however many | 10 |
| A cue sheet with music only | 5 |
| One sound effect, up to 30 s | 5 |
| Scoring a video (music or sound effects) | 30, or 35 for both; your first video is free |

See [pricing](https://daydream.live/pricing).

## The example

`example/` is a 15-second, four-scene Remotion promo with a wipe, a fade, a hard cut and a voiceover slot, scored
by the skill:

- `daydream/launch.timeline.json`: what the skill read out of the composition, in frames.
- `daydream/launch.request.json`: the cue sheet it sent (8 sounds, 4 sections, 10 credits).
- `public/daydream/launch.wav` and `launch.json`: what came back. Each impact and click starts within a
  millisecond of its cue, and each whoosh is loudest on its cut.
- `src/Launch.tsx`: the one line the skill added, `<Audio src={staticFile('daydream/launch.wav')} />`.

To try the skill on it yourself, delete that line and the `daydream/` files and ask Claude Code to score it.

```bash
cd example && npm install && npm run studio
```

## What's in here

| Path | What it is |
|---|---|
| `skills/daydream-remotion/SKILL.md` | The skill: how to read the composition, build the sheet, send it, wire it in |
| `skills/daydream-remotion/reference/timeline.md` | Where each Remotion element starts, in frames, and the timeline file format |
| `skills/daydream-remotion/scripts/daydream.mjs` | Builds and checks the cue sheet, sends it, waits, downloads; also `sfx`, `score`, `mock` |
| `example/` | The Remotion project above |

## Links

[Cue sheet docs](https://gen.daydream.live/docs#cue) ·
[Sound effects](https://gen.daydream.live/docs#sound-effects) ·
[Score a video](https://gen.daydream.live/docs#video) ·
[MCP server](https://github.com/daydreamlive/daydream-mcp) ·
[Remotion `<Audio>`](https://www.remotion.dev/docs/media/audio)

MIT licensed.

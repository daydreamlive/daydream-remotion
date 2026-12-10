#!/usr/bin/env node
// Soundtrack a Remotion composition with Daydream's music API.
// No dependencies: Node 18 or newer (built-in fetch).
//
//   node daydream.mjs build  <timeline.json> [--out request.json]   dry run: print the cue sheet, spend nothing
//   node daydream.mjs mock   <timeline.json> [--out file.wav]       a test WAV with a click on every sound, free
//   node daydream.mjs send   <timeline.json> [--out file.wav]       make it, wait, download the WAV
//   node daydream.mjs get    <song-id>       [--out file.wav]       wait for a song made elsewhere (the MCP server), download it
//   node daydream.mjs sfx    "<words>" --seconds 2 [--out file.wav] one sound effect, no music in it
//   node daydream.mjs score  <video file or https url> [--sound both] [--prompt "..."] [--out file.wav]
//   node daydream.mjs download <url> <file>                        audio links need no key
//
// The key is read from DAYDREAM_API_KEY, or from a .env file in the current folder.
// Docs: https://gen.daydream.live/docs#cue

import fs from "node:fs";
import path from "node:path";

const API = "https://gen.daydream.live/v1";

// ---------------------------------------------------------------- limits (gen.daydream.live/docs#cue-limits)
const L = {
  duration: [2, 120],
  caption: 300,
  sound: 80,
  words: 160,
  distinctSounds: 12,
  placements: 60,
  momentMax: 2, // a sound with no end is one moment, up to 2 s
  rangeMin: 0.5,
  rangeMax: 30,
  sections: 8,
  sectionMin: 1,
  energyStep: 2,
  hardHits: 2,
  bpm: [60, 200],
  bpmSpread: [8, 20],
  sfxMax: 30,
  scoreVideoMax: 60,
  cueVideoMax: 120,
};
const LEVELS = ["soft", "normal", "loud"];
const SHAPES = ["hit", "swell"];
const PARTS = ["drums", "bass", "guitar", "keys", "other"];
const PART_STATES = ["on", "quiet", "off"];
const ENDINGS = ["button", "hold", "fade"];
const KEY_RE = /^(C|C#|Db|D|D#|Eb|E|F|F#|Gb|G|G#|Ab|A|A#|Bb|B) (major|minor)$/;

// ---------------------------------------------------------------- args
const argv = process.argv.slice(2);
const cmd = argv[0];
const positional = [];
const flags = {};
for (let i = 1; i < argv.length; i++) {
  const a = argv[i];
  if (a.startsWith("--")) {
    const k = a.slice(2);
    const next = argv[i + 1];
    if (next === undefined || next.startsWith("--")) flags[k] = true;
    else { flags[k] = next; i++; }
  } else positional.push(a);
}

const die = (msg) => { console.error(`\n${msg}\n`); process.exit(1); };
const ms = (s) => Math.round(s * 1000) / 1000;
const kebab = (s) => String(s).replace(/([a-z0-9])([A-Z])/g, "$1-$2").replace(/[^a-zA-Z0-9]+/g, "-").replace(/^-|-$/g, "").toLowerCase();

function readJson(file) {
  try { return JSON.parse(fs.readFileSync(file, "utf8")); }
  catch (e) { die(`Couldn't read ${file}: ${e.message}`); }
}

// ---------------------------------------------------------------- timeline (frames) -> request (seconds)
// A timeline is what the skill reads out of the Remotion code, in frames, so it can be checked against the
// code line by line. Every time may be given as a frame (frame, endFrame, from, to) or in seconds (at, end,
// start, end). Frames win when both are there.
function toRequest(t) {
  const errors = [];
  const warnings = [];
  if (t.cue && (t.duration || t.video)) return { body: t, errors, warnings }; // already a request body

  const fps = Number(t.fps);
  const hasFrames = Number.isFinite(fps) && fps > 0;
  const sec = (frame, seconds, what) => {
    if (frame !== undefined && frame !== null) {
      if (!hasFrames) { errors.push(`${what}: a frame was given but the timeline has no fps.`); return NaN; }
      return ms(Number(frame) / fps);
    }
    return seconds === undefined || seconds === null ? undefined : ms(Number(seconds));
  };

  let duration = sec(t.durationInFrames, t.duration, "duration");
  if (duration === undefined) errors.push("The timeline needs durationInFrames (with fps) or duration in seconds.");

  const cue = { caption: t.caption ?? t.music };
  if (t.key) cue.key = t.key;
  if (Array.isArray(t.bpm)) { cue.bpm_low = t.bpm[0]; cue.bpm_high = t.bpm[1]; }
  if (t.bpm_low) cue.bpm_low = t.bpm_low;
  if (t.bpm_high) cue.bpm_high = t.bpm_high;
  if (t.ending) cue.ending = t.ending;

  if (Array.isArray(t.accents) && t.accents.length) {
    cue.accents = t.accents.map((a, i) => {
      const out = { at: sec(a.frame, a.at, `accents[${i}]`), sound: a.sound };
      const end = sec(a.endFrame, a.end, `accents[${i}].end`);
      if (end !== undefined) out.end = end;
      if (a.level) out.level = a.level;
      if (a.shape) out.shape = a.shape;
      return out;
    });
  }
  if (Array.isArray(t.sections) && t.sections.length) {
    cue.sections = t.sections.map((s, i) => {
      const out = { start: sec(s.from, s.start, `sections[${i}].start`), end: sec(s.to, s.end, `sections[${i}].end`) };
      if (s.energy !== undefined) out.energy = s.energy;
      if (s.parts) out.parts = s.parts;
      if (s.words) out.words = s.words;
      return out;
    });
  }
  if (Array.isArray(t.hits) && t.hits.length) {
    cue.hits = t.hits.map((h, i) => {
      const out = { at: sec(h.frame, h.at, `hits[${i}]`) };
      if (h.strength) out.strength = h.strength;
      return out;
    });
  }
  if (Array.isArray(t.voice) && t.voice.length) {
    // voice ranges are [from, to] in frames when the timeline has fps and voiceInSeconds isn't set
    const inFrames = hasFrames && !t.voiceInSeconds;
    cue.voice = t.voice.map(([a, b]) => inFrames ? [ms(a / fps), ms(b / fps)] : [ms(a), ms(b)]);
  }

  const body = {};
  if (duration !== undefined) body.duration = duration;
  if (t.video) body.video = typeof t.video === "string" ? { url: t.video } : t.video;
  body.cue = cue;
  if (t.seed !== undefined) body.seed = t.seed;
  if (t.variations !== undefined) body.variations = t.variations;
  return { body, errors, warnings };
}

// ---------------------------------------------------------------- validation, every rule from the docs
function validate(body, errors = [], warnings = []) {
  const cue = body.cue || {};
  const D = body.duration;
  if (!body.video) {
    if (typeof D !== "number" || Number.isNaN(D)) errors.push("duration: a cue sheet with no video needs a duration, 2 to 120 seconds.");
    else if (D < L.duration[0] || D > L.duration[1]) errors.push(`duration: ${D} s is outside 2 to 120 seconds. Longer compositions need two sheets, laid one after the other.`);
  }
  if (!cue.caption || typeof cue.caption !== "string") errors.push("cue.caption: the music in words is required (genre, mood, instruments).");
  else if (cue.caption.length > L.caption) errors.push(`cue.caption: ${cue.caption.length} characters, the limit is ${L.caption}.`);

  const acc = cue.accents || [];
  const distinct = new Map();
  acc.forEach((a, i) => {
    const p = `cue.accents[${i}]`;
    if (typeof a.at !== "number" || Number.isNaN(a.at) || a.at < 0) errors.push(`${p}.at must be seconds from the start (1.928, not 1928).`);
    else if (typeof D === "number" && a.at >= D) errors.push(`${p}.at ${a.at} s is at or past the end (${D} s).`);
    if (a.at > 200 && typeof D === "number" && D <= 120) errors.push(`${p}.at ${a.at} looks like milliseconds or a frame number. Times are seconds.`);
    if (!a.sound) errors.push(`${p}.sound is empty.`);
    else if (a.sound.length > L.sound) errors.push(`${p}.sound is ${a.sound.length} characters, the limit is ${L.sound}: "${a.sound}"`);
    if (a.end !== undefined) {
      const len = ms(a.end - a.at);
      if (!(a.end > a.at) || len < L.rangeMin) errors.push(`${p}.end must be at least ${L.rangeMin} s after at. For a sound on one moment, leave end out.`);
      if (len > L.rangeMax) errors.push(`${p} runs ${len} s; a sound that runs is ${L.rangeMax} s at most.`);
      if (typeof D === "number" && a.end > D) warnings.push(`${p}.end ${a.end} s is past the end (${D} s); it will be cut off.`);
    }
    if (a.level && !LEVELS.includes(a.level)) errors.push(`${p}.level must be soft, normal or loud.`);
    if (a.shape && !SHAPES.includes(a.shape)) errors.push(`${p}.shape must be hit or swell.`);
    const k = `${a.sound}|${a.end !== undefined ? ms(a.end - a.at) : "moment"}`;
    distinct.set(k, (distinct.get(k) || 0) + 1);
  });
  if (distinct.size > L.distinctSounds) errors.push(`cue.accents: ${distinct.size} different sounds; a sheet takes ${L.distinctSounds}. A sound is its words and its length: reuse the same words to reuse a sound.`);
  if (acc.length > L.placements) errors.push(`cue.accents: ${acc.length} placed; a sheet places ${L.placements} at most.`);

  const secs = cue.sections || [];
  if (secs.length > L.sections) errors.push(`cue.sections: ${secs.length}; a sheet takes ${L.sections}. Merge the shortest neighbours.`);
  secs.forEach((s, i) => {
    const p = `cue.sections[${i}]`;
    if (!(s.end > s.start)) errors.push(`${p}: end must be after start.`);
    else if (s.end - s.start < L.sectionMin) errors.push(`${p} is ${ms(s.end - s.start)} s; a section is at least ${L.sectionMin} s. Merge it into a neighbour.`);
    if (s.energy !== undefined && !(Number.isInteger(s.energy) && s.energy >= 1 && s.energy <= 5)) errors.push(`${p}.energy must be a whole number, 1 to 5.`);
    if (i > 0 && s.energy !== undefined && secs[i - 1].energy !== undefined && Math.abs(s.energy - secs[i - 1].energy) > L.energyStep)
      errors.push(`${p}.energy goes from ${secs[i - 1].energy} to ${s.energy}; it moves at most ${L.energyStep} steps from one section to the next.`);
    if (s.parts) for (const [k, v] of Object.entries(s.parts)) {
      if (!PARTS.includes(k)) errors.push(`${p}.parts.${k}: the parts are ${PARTS.join(", ")}.`);
      if (!PART_STATES.includes(v)) errors.push(`${p}.parts.${k} must be on, quiet or off.`);
    }
    if (s.words && s.words.length > L.words) errors.push(`${p}.words is ${s.words.length} characters, the limit is ${L.words}.`);
    if (i > 0 && Math.abs(s.start - secs[i - 1].end) > 0.001) warnings.push(`${p} starts at ${s.start} s but the one before ends at ${secs[i - 1].end} s.`);
  });
  if (secs.length && typeof D === "number") {
    if (secs[0].start > 0.001) warnings.push(`cue.sections start at ${secs[0].start} s, not 0.`);
    if (Math.abs(secs[secs.length - 1].end - D) > 0.001) warnings.push(`cue.sections end at ${secs[secs.length - 1].end} s; the composition is ${D} s.`);
  }

  const hits = cue.hits || [];
  hits.forEach((h, i) => {
    if (typeof h.at !== "number" || h.at < 0 || (typeof D === "number" && h.at > D)) errors.push(`cue.hits[${i}].at must be inside the composition, in seconds.`);
    if (h.strength && !["soft", "hard"].includes(h.strength)) errors.push(`cue.hits[${i}].strength must be soft or hard.`);
  });
  if (hits.filter((h) => h.strength === "hard").length > L.hardHits) errors.push(`cue.hits: two hard ones at most.`);

  (cue.voice || []).forEach(([a, b], i) => {
    if (!(b > a)) errors.push(`cue.voice[${i}]: end must be after start.`);
    if (typeof D === "number" && (a < 0 || b > D + 0.001)) errors.push(`cue.voice[${i}] is outside the composition.`);
  });

  if (cue.bpm_low !== undefined || cue.bpm_high !== undefined) {
    const lo = cue.bpm_low, hi = cue.bpm_high;
    if (![lo, hi].every((x) => Number.isInteger(x) && x >= L.bpm[0] && x <= L.bpm[1])) errors.push("cue.bpm_low and cue.bpm_high are whole numbers, 60 to 200, and go together.");
    else if (hi - lo < L.bpmSpread[0] || hi - lo > L.bpmSpread[1]) errors.push(`cue.bpm_high must be 8 to 20 above cue.bpm_low (it's ${hi - lo}).`);
  }
  if (cue.key && !KEY_RE.test(cue.key)) errors.push(`cue.key "${cue.key}" isn't one of the 24 major and minor keys, like "A minor" or "F# major".`);
  if (cue.ending && !ENDINGS.includes(cue.ending)) errors.push("cue.ending must be button, hold or fade.");
  if (body.variations !== undefined && ![1, 2].includes(body.variations)) errors.push("variations is 1 or 2.");
  return { errors, warnings };
}

const credits = (body) => ((body.cue.accents || []).length ? 10 : 5) * (body.variations || 1);

function summarize(body, t) {
  const fps = t && Number(t.fps);
  const f = (s) => (fps ? `  frame ${String(Math.round(s * fps)).padStart(5)}` : "");
  const lines = [];
  lines.push(`Length ${body.duration ?? "(the video's)"} s${fps ? ` at ${fps} fps` : ""}.  Music: "${body.cue.caption}"`);
  for (const s of body.cue.sections || [])
    lines.push(`  section ${String(s.start).padStart(7)} s to ${String(s.end).padStart(7)} s  energy ${s.energy ?? "-"}  ${s.words || ""}`);
  for (const a of body.cue.accents || [])
    lines.push(`  sound   ${String(a.at).padStart(7)} s${a.end !== undefined ? ` to ${a.end} s` : ""}${f(a.at)}  ${a.shape || "hit"}/${a.level || "normal"}  ${a.sound}`);
  for (const h of body.cue.hits || []) lines.push(`  hit     ${String(h.at).padStart(7)} s${f(h.at)}  ${h.strength || "soft"}`);
  for (const [a, b] of body.cue.voice || []) lines.push(`  voice   ${String(a).padStart(7)} s to ${b} s`);
  lines.push(`Costs ${credits(body)} credits ($${(credits(body) / 100).toFixed(2)}).`);
  return lines.join("\n");
}

function loadRequest(file) {
  const t = readJson(file);
  const { body, errors, warnings } = toRequest(t);
  validate(body, errors, warnings);
  return { t, body, errors, warnings };
}

function report({ errors, warnings }) {
  for (const w of warnings) console.error(`note: ${w}`);
  if (errors.length) die(`The cue sheet can't be sent as it is:\n- ${errors.join("\n- ")}`);
}

function defaultOut(t, fallback) {
  if (flags.out) return flags.out;
  if (t && t.out) return t.out;
  const name = kebab((t && (t.name || t.composition)) || fallback || "soundtrack");
  return path.join("public", "daydream", `${name}.wav`);
}

// ---------------------------------------------------------------- HTTP
function apiKey() {
  if (process.env.DAYDREAM_API_KEY) return process.env.DAYDREAM_API_KEY.trim();
  for (const f of [".env", ".env.local"]) {
    if (!fs.existsSync(f)) continue;
    const m = fs.readFileSync(f, "utf8").match(/^\s*(?:export\s+)?DAYDREAM_API_KEY\s*=\s*["']?([^"'\s#]+)/m);
    if (m) return m[1];
  }
  die("No DAYDREAM_API_KEY. Make one at https://app.daydream.live/dashboard/api-keys and run:\n  export DAYDREAM_API_KEY=...\nThe API draws on credits (1 credit = 1 cent, packs from $3 at https://daydream.live/pricing).\nOr connect the Daydream MCP server, which needs no key: claude mcp add --transport http daydream https://gen.daydream.live/mcp");
}

async function api(method, route, body, attempt = 0) {
  const res = await fetch(`${API}${route}`, {
    method,
    headers: { Authorization: `Bearer ${apiKey()}`, "Content-Type": "application/json", "User-Agent": "daydream-remotion-skill/1.0" },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json;
  try { json = JSON.parse(text); } catch { json = { message: text }; }
  if (res.status === 503 && json.error === "unavailable" && attempt < 5) {
    console.error("The generator is down for a moment; trying again in 10 s.");
    await sleep(10000);
    return api(method, route, body, attempt + 1);
  }
  if (!res.ok) {
    const extra = json.buy_url ? `\nBuy credits: ${json.buy_url}` : json.upgrade_url ? `\nCredits: ${json.upgrade_url}` : "";
    die(`${method} ${route} answered ${res.status} ${json.error || ""}: ${json.message || text}${extra}`);
  }
  return json;
}

const sleep = (n) => new Promise((r) => setTimeout(r, n));

async function waitFor(id) {
  const started = Date.now();
  let last = "";
  for (;;) {
    const song = await api("GET", `/songs/${id}`);
    const line = song.status === "queued" ? `queued, position ${song.position ?? "?"}` : song.status;
    if (line !== last) { console.error(`${id}: ${line}`); last = line; }
    if (song.status === "done" || song.status === "failed") return song;
    if (Date.now() - started > 15 * 60 * 1000) die(`Still not done after 15 minutes. Check later with: node daydream.mjs get ${id}`);
    await sleep(2000); // the docs ask for every 2 seconds
  }
}

async function download(url, out) {
  const res = await fetch(url, { redirect: "follow" });
  if (!res.ok) die(`Download failed, ${res.status}: ${url}`);
  fs.mkdirSync(path.dirname(path.resolve(out)), { recursive: true });
  fs.writeFileSync(out, Buffer.from(await res.arrayBuffer()));
  return out;
}

async function finish(song, out, request) {
  if (song.status === "failed") die(`The song failed: ${song.error?.message || JSON.stringify(song.error)}. Its credits were given back.`);
  const take = song.takes[0];
  await download(take.wav_url, out);
  const sidecar = out.replace(/\.wav$/i, "") + ".json";
  const meta = {
    id: song.id, kind: song.kind, status: song.status, duration: take.duration, seed: take.seed,
    wav_url: take.wav_url, mp3_url: take.mp3_url, video_url: take.video_url, sounds_url: take.sounds_url,
    stems: take.stems, sounds_missing: song.sounds_missing, sounds: song.sounds,
    cue: song.cue || song.video?.cue, request,
  };
  fs.writeFileSync(sidecar, JSON.stringify(meta, null, 2) + "\n");
  console.log(`Saved ${out} (${take.duration} s) and ${sidecar}.`);
  console.log(`In Remotion: staticFile("${path.relative("public", out).split(path.sep).join("/")}")`);
  if (take.video_url) console.log(`The video with its sound: ${take.video_url}`);
  if (song.sounds_missing && song.sounds_missing.length) {
    console.log(`\nThese sounds couldn't be made, so the file has the music and the other sounds without them:`);
    for (const s of song.sounds_missing) console.log(`  - ${s}`);
  }
  return meta;
}

// ---------------------------------------------------------------- mock WAV: a click on every sound, free
function mockWav(body, out) {
  const SR = 48000;
  const D = body.duration;
  const n = Math.round(D * SR);
  const buf = new Float32Array(n);
  const add = (t0, len, fn) => {
    const s0 = Math.round(t0 * SR);
    for (let i = 0; i < Math.round(len * SR); i++) if (s0 + i >= 0 && s0 + i < n) buf[s0 + i] += fn(i / SR);
  };
  const blip = (hz, len, amp) => (t) => amp * Math.sin(2 * Math.PI * hz * t) * Math.exp(-t / (len / 4));
  for (const a of body.cue.accents || []) {
    const amp = { soft: 0.25, normal: 0.5, loud: 0.8 }[a.level || "normal"];
    if (a.shape === "swell") add(a.at - 0.4, 0.4, (t) => amp * 0.5 * (t / 0.4) ** 2 * (Math.random() * 2 - 1));
    if (a.end !== undefined) for (let t = a.at; t < a.end; t += 0.25) add(t, 0.03, blip(660, 0.03, amp * 0.5));
    add(a.at, 0.06, blip(1320, 0.06, amp)); // the onset itself, sharp, starting exactly on `at`
  }
  for (const h of body.cue.hits || []) add(h.at, 0.2, blip(80, 0.2, h.strength === "hard" ? 0.9 : 0.5));
  const data = Buffer.alloc(n * 4);
  for (let i = 0; i < n; i++) {
    const v = Math.max(-1, Math.min(1, buf[i])) * 32767;
    data.writeInt16LE(v | 0, i * 4);
    data.writeInt16LE(v | 0, i * 4 + 2);
  }
  const h = Buffer.alloc(44);
  h.write("RIFF", 0); h.writeUInt32LE(36 + data.length, 4); h.write("WAVE", 8);
  h.write("fmt ", 12); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(2, 22);
  h.writeUInt32LE(SR, 24); h.writeUInt32LE(SR * 4, 28); h.writeUInt16LE(4, 32); h.writeUInt16LE(16, 34);
  h.write("data", 36); h.writeUInt32LE(data.length, 40);
  fs.mkdirSync(path.dirname(path.resolve(out)), { recursive: true });
  fs.writeFileSync(out, Buffer.concat([h, data]));
}

// ---------------------------------------------------------------- commands
const usage = `Usage:
  node daydream.mjs build  <timeline.json> [--out request.json]
  node daydream.mjs mock   <timeline.json> [--out public/daydream/name.mock.wav]
  node daydream.mjs send   <timeline.json> [--out public/daydream/name.wav]
  node daydream.mjs get    <song-id> [--out public/daydream/name.wav]
  node daydream.mjs sfx    "<words>" [--seconds 2] [--out public/daydream/sfx/name.wav]
  node daydream.mjs score  <video file or https url> [--sound music|sound_effects|both] [--prompt "..."] [--out ...]
  node daydream.mjs download <url> <file>`;

const commands = {
  async build() {
    const file = positional[0] || die(usage);
    const r = loadRequest(file);
    report(r);
    console.error(summarize(r.body, r.t));
    const json = JSON.stringify(r.body, null, 2);
    if (flags.out) { fs.writeFileSync(flags.out, json + "\n"); console.error(`Wrote ${flags.out}.`); }
    console.log(json);
  },

  async mock() {
    const file = positional[0] || die(usage);
    const r = loadRequest(file);
    report(r);
    if (!r.body.duration) die("A mock needs a duration.");
    const out = flags.out || defaultOut(r.t).replace(/\.wav$/i, ".mock.wav");
    mockWav(r.body, out);
    console.log(`Wrote ${out}: silence with a click on every sound and a thump on every hit, ${r.body.duration} s. Nothing was sent or counted.`);
  },

  async send() {
    const file = positional[0] || die(usage);
    const r = loadRequest(file);
    report(r);
    console.error(summarize(r.body, r.t));
    const out = defaultOut(r.t);
    const song = await api("POST", "/songs", r.body);
    console.error(`Sent: ${song.id}. Waiting for it (about a minute).`);
    await finish(await waitFor(song.id), out, r.body);
  },

  async get() {
    const id = positional[0] || die(usage);
    await finish(await waitFor(id), flags.out || defaultOut(null, id), null);
  },

  async sfx() {
    const words = positional[0] || die(usage);
    const seconds = Number(flags.seconds || 2);
    if (seconds < 2 || seconds > L.sfxMax) die(`--seconds is 2 to ${L.sfxMax} for a sound effect.`);
    const out = flags.out || path.join("public", "daydream", "sfx", `${kebab(words).slice(0, 48)}.wav`);
    const song = await api("POST", "/songs", { prompt: words, duration: seconds });
    if (song.kind !== "sfx") console.error(`note: these words read as music, so this is a song, not a sound effect. Take any music out of the words ("a glass shattering", not "a glass shattering over a beat").`);
    console.error(`Sent: ${song.id}. 5 credits.`);
    await finish(await waitFor(song.id), out, { prompt: words, duration: seconds });
  },

  async score() {
    const src = positional[0] || die(usage);
    const sound = flags.sound || "both";
    if (!["music", "sound_effects", "both"].includes(sound)) die("--sound is music, sound_effects or both.");
    let video;
    if (/^https:\/\//.test(src)) video = { url: src };
    else {
      if (!fs.existsSync(src)) die(`No such file: ${src}`);
      const ext = path.extname(src).toLowerCase();
      const type = { ".mp4": "video/mp4", ".mov": "video/quicktime", ".webm": "video/webm" }[ext] || die("The video is an MP4, MOV or WebM.");
      const bytes = fs.statSync(src).size;
      if (bytes > 200 * 1024 * 1024) die("The video is 200 MB at most.");
      const up = await api("POST", "/uploads", { type, bytes });
      const put = await fetch(up.upload_url, { method: "PUT", headers: { "Content-Type": type }, body: fs.readFileSync(src) });
      if (!put.ok) die(`The upload failed, ${put.status}.`);
      video = { key: up.video.key };
      console.error(`Uploaded ${src}.`);
    }
    const body = { video, score: { sound } };
    if (flags.prompt) body.prompt = String(flags.prompt);
    if (flags.seed) body.seed = Number(flags.seed);
    const song = await api("POST", "/songs", body);
    console.error(`Sent: ${song.id}. ${sound === "both" ? 35 : 30} credits (an account's first video is free).`);
    const out = flags.out || path.join("public", "daydream", `${kebab(path.basename(src, path.extname(src)))}-score.wav`);
    await finish(await waitFor(song.id), out, body);
  },

  async download() {
    const [url, out] = positional;
    if (!url || !out) die(usage);
    await download(url, out);
    console.log(`Saved ${out}.`);
  },
};

if (!commands[cmd]) die(usage);
await commands[cmd]();

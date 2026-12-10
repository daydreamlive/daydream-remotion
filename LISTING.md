# Listing this plugin

The repo is public at https://github.com/daydreamlive/daydream-remotion (10 Dec 2026). Each step below is public and
needs a yes first.

## 1. The public repo (done)

That alone makes it installable, because the repo is its own marketplace (`.claude-plugin/marketplace.json`,
marketplace name `daydream`):

```
/plugin marketplace add daydreamlive/daydream-remotion
/plugin install daydream-remotion@daydream
```

Check it before pushing: `claude plugin validate . --profile directory` (passes, 10 Dec 2026). To try it
without installing: `claude --plugin-dir ./daydream-remotion`.

## 2. Anthropic's plugin directory

Submit at https://claude.ai/directory/manage. Needs a paid claude.ai plan (or Team/Enterprise with
Owner or Directory permission) and the GitHub account connected on claude.ai. Anthropic reviews each version
before it goes live; validation works while the repo is private, publishing needs it public. The listing icon
is taken from `.claude-plugin/icon.png` the first time the plugin is saved in the portal and doesn't change
after, so make sure it's the one we want before that first save. The `claude-plugins-official` marketplace
doesn't take submissions.

## 3. Skill directories and Remotion's own channels

- **skills.sh / `npx skills`**: should pick up any public repo with `skills/<name>/SKILL.md`
  (`npx skills add daydreamlive/daydream-remotion`). Not checked; try it once the repo is public.
- **Remotion**: Remotion has its own agent skills page (remotion.dev/docs/ai/skills) and a
  resources page (remotion.dev/docs/resources). A PR adding a line there, and a post in the Remotion Discord's showcase
  channel with the example render, are the two places Remotion developers would see it.
- **daydreamlive/daydream-mcp README**: add a "Remotion" row pointing here, since the MCP server is one of the
  two ways the skill makes sound.

## 4. Later: a single repo for Daydream skills

If a second skill comes (Unity, Godot, a game-jam scorer), move this into a `daydreamlive/skills` repo
with one marketplace listing several plugins, each under `plugins/<name>/`. The install line becomes
`/plugin install daydream-remotion@daydream` from that marketplace; the old repo can stay as a pointer.

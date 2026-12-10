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

## 2. Anthropic's plugin directory: not eligible

Anthropic's Software Directory Policy (section 4B, "Unsupported Use Cases") keeps software that generates audio,
music models included, out of its directories unless Anthropic agrees in writing:
https://support.claude.com/en/articles/13145358-anthropic-software-directory-policy. So this plugin isn't
submitted to claude.ai/directory/manage. It is distributed as its own marketplace (step 1) instead, which needs
no listing: anyone can add a GitHub marketplace. A written exception would be a conversation with Anthropic, not
a form.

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

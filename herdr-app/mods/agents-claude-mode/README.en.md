# Agents Claude Mode

> A two-line Agents sidebar for Herdr App, with Claude Code permission modes shown by repo name color.

[繁體中文](README.md) | English

## Install and use

1. Run `node scripts/link.mjs --platform claude,herdr-app`. See the [setup guide](../../../docs/setup.md) for Windows link permissions.
2. Merge the four hook entries that call `herdr-claude-mode.mjs` from the [Claude Code configuration example](../../../settings/claude/settings.json) into the corresponding events in `~/.claude/settings.json`. Keep your existing hooks.
3. In the active `layouts/<name>.json`, change `content.mod` on the Agents block from `agents` to `agents-claude-mode`. Clone a built-in layout before editing it.

## Layout

In priority view:

- Each row shows the conversation title first, then the Repo (Space) name and the time since its last status change. Pinned rows also use two lines when grouped by space.
- Agents that need you stay at the top under "Needs you", including pinned ones.
- Unpinned agents idle for more than a day move to "Idle over 1 day", which starts folded. Click the header to expand it. The agent you are viewing stays visible.

## Colors and when they update

Auto uses the theme's yellow, Accept Edits uses purple, and manual uses gray. Priority view and pinned rows color the Repo (Space) name on the second line; titles and sub-agent rows stay neutral. Unreported modes, other modes, and non-Claude Code rows keep their original color.

Modes are reported when a conversation starts or resumes. Switching modes with `Shift+Tab` alone does not immediately change the color; it updates when you send a message or a response finishes. Name colors are visible in the expanded sidebar.

## Source and license

Derived from the Agents mod in Herdr App v0.1.18. See [LICENSE](LICENSE).

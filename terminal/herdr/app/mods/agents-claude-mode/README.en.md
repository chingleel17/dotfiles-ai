# Agents Claude Mode

> Identify Claude Code permission modes by name color in the Herdr App Agents sidebar.

[繁體中文](README.md) | English

## Install and use

1. Run `node scripts/link.mjs --platform claude,herdr-app`. See the [setup guide](../../../../../docs/setup.md) for Windows link permissions.
2. Merge the four hook entries that call `herdr-claude-mode.mjs` from the [Claude Code configuration example](../../../../../settings/claude/settings.json) into the corresponding events in `~/.claude/settings.json`. Keep your existing hooks.
3. In the active `layouts/<name>.json`, change `content.mod` on the Agents block from `agents` to `agents-claude-mode`. Clone a built-in layout before editing it.

## Colors and when they update

Auto uses the theme's yellow, Accept Edits uses purple, and manual uses gray. Priority view and pinned rows color the Repo (Space) name; child rows use the mode reported by their own terminal. Unreported modes, other modes, and non-Claude Code rows keep their original color.

Modes are reported when a conversation starts or resumes. Switching modes with `Shift+Tab` alone does not immediately change the color; it updates when you send a message or a response finishes. Name colors are visible in the expanded sidebar.

## Source and license

Derived from the Agents mod in Herdr App v0.1.18. See [LICENSE](LICENSE).

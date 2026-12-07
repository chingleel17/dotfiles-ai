# dotfiles-ai

> My personal dotfiles for AI development tools, with the skills, workflows, and terminal setup I use day to day.

[繁體中文](README.md) | English

<p>
  <img src="https://img.shields.io/badge/stack-Node.js-f97316?style=for-the-badge" alt="Stack: Node.js">
</p>

This repository maintains a shared set of agents, skills, and commands for Claude Code, OpenCode, Copilot CLI, and Codex. See the [skills index](docs/skills.md) for what each skill does and when it applies.

## Quick start

With Node.js 18 or later installed, run this from the repository root:

```bash
node scripts/link.mjs
```

Choose a platform when prompted. The script creates links from the tool's configuration directory back to this repository and skips any existing files or directories. See the [setup guide](docs/setup.md) for Windows permissions, per-platform link locations, and manual configuration.

## Repository layout

| Path | Contents |
| --- | --- |
| `agents/` | Shared agents, skills, commands, instructions, and hooks, plus disabled and archived material for reference |
| `settings/` | Example settings to apply manually to AI tools and platforms |
| [`herdr-app/`](herdr-app/) | Herdr App mods, shortcuts, and per-mod documentation |
| `terminal/` | Oh My Posh themes and Herdr TUI configuration examples |
| `scripts/` | Scripts for creating symbolic links and cleaning up broken links |
| `docs/` | Setup guide, skills index, and external resources |
| `skills-lock.json` | Sources, paths, and content hashes for external skills |

## Documentation

- [Skills index](docs/skills.md): what each skill does and when to use it.
- [Quality checks](docs/quality.md): run `node scripts/check.mjs` locally or see the results in GitHub Actions.
- [External resources](docs/resources.md): other skills, AI workflow tools, and OpenCode plugins.
- [Destructive path protection](docs/protect-destructive-paths.md): how the safety hook works and how to configure it.
- [oh-my-opencode subagent reference](docs/oh-my-opencode-agents.md) ([HTML version](docs/oh-my-opencode-agents.html)).

Have a setup or workflow to share? Feel free to open an issue or PR.

# Agent Resume

> Reopen Claude Code and OpenCode conversations in their original panes after Herdr Core restarts.

[繁體中文](README.md) | English

## Source and license

Developed by Douglas Cunha and imported from [dougcunha/herdr-mods](https://github.com/dougcunha/herdr-mods/tree/b1363a93612f09d6c7d07e1797f21ff7e4e3598e/agent-resume-app) at `b1363a9` under the [MIT license](LICENSE). This copy has three changes:

- The Windows hook reads Core's JSON as UTF-8 to avoid parsing failures on legacy system encodings.
- The panel wraps descriptions, keeps controls in view, and scrolls vertically. Upstream [PR #21](https://github.com/dougcunha/herdr-mods/pull/21) also addresses clipping.
- Automatic resume uses recorded session IDs by default. Guessing for agents without hooks, falling back to the latest conversation, and replaying permission flags are off. Saved panel settings take precedence.

## Install the Herdr App mod

1. Run `node scripts/link.mjs --platform herdr-app` from the repository root. If you've installed the mod manually, back up its old directory outside `mods/` first; the script skips existing directories.
2. Add this block to your active custom `layouts/<name>.json`, for example inside the status bar `row`. Clone a built-in layout before editing it. The block must be visible for automatic resume to run.

   ```json
   { "id": "agent-resume", "type": "block", "size": { "px": 170 }, "content": { "mod": "agent-resume" } }
   ```

3. Click the Resume indicator in the status bar or run `herdr-app do agent-resume.panel` to open settings.

## Connect OpenCode V2

Copy [`hooks/opencode-tui.js`](hooks/opencode-tui.js) to `~/.config/opencode/herdr-agent-resume/tui.js`. Add `"./herdr-agent-resume"` to the `plugins` array in `~/.config/opencode/cli.json`, keeping other entries, including `"./herdr-opencode"` if present.

Verify with `opencode plugin list`, then reopen or resume a conversation inside Herdr App. Some OpenCode versions leave a record after a deliberate exit. Use **Forget** in the panel if you don't want that conversation to reopen.

## Connect Claude Code (Windows)

In `~/.claude/settings.json`, append these entries to the existing `SessionStart` and `SessionEnd` arrays under `hooks`. Replace `<HOME>` with your home directory, or use the actual installation path if you changed Herdr App's configuration directory.

```json
{
  "SessionStart": [
    {
      "matcher": "startup|resume|clear|compact|fork",
      "hooks": [
        {
          "type": "command",
          "command": "powershell.exe",
          "args": ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", "<HOME>/.config/herdr-app/mods/agent-resume/hooks/herdr-agent-resume.ps1", "claude", "start"]
        }
      ]
    }
  ],
  "SessionEnd": [
    {
      "matcher": "prompt_input_exit|logout",
      "hooks": [
        {
          "type": "command",
          "command": "powershell.exe",
          "args": ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", "<HOME>/.config/herdr-app/mods/agent-resume/hooks/herdr-agent-resume.ps1", "claude", "end"],
          "timeout": 5
        }
      ]
    }
  ]
}
```

The hook records the session ID at startup and removes the record on a deliberate `/exit`. In an already open Claude Code pane, select the same conversation with `/resume` to register it. For macOS, Linux, and other agents, see the [upstream README](https://github.com/dougcunha/herdr-mods/blob/b1363a93612f09d6c7d07e1797f21ff7e4e3598e/agent-resume-app/README.md).

## Verification and data

Open two different conversations and check **Monitored sessions** for each terminal's session ID before testing a Core or computer restart. The mod stores the session ID, shell PID, and eligible launch flags in Core terminal labels. The agent still manages the conversation contents.

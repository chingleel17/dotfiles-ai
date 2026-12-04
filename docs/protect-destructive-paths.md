# Destructive Delete Guard Hook

這份 hook 的目的不是取代 `better-rm`，而是補一層「AI coding agent 執行 shell 前的保護」。

它預設會拒絕刪除以下高風險目標：

- Linux / Unix 系統根目錄，例如 `/`、`/etc`、`/usr`、`/var`
- Windows 常見系統根目錄，例如 `C:\`、`C:\Windows`、`C:\Program Files`
- 目前使用者家目錄
- 任意位置的 `.git`
- 目前工作目錄往上可偵測到的 Git repo root
- `DELETE_GUARD_PROTECTED_PATHS` 或 `BETTER_RM_PROTECTED_DIRS` 額外指定路徑

## 目前有攔的常見刪除方式

- POSIX shell: `rm`, `rmdir`, `unlink`
- Windows `cmd`: `del`, `erase`, `rd`, `rmdir`, `cmd /c del ...`
- PowerShell: `Remove-Item`, `ri`, `rm`, `del`, `erase`, `rd`, `rmdir`, `Clear-Content`
- `find <path> -delete`
- `find <path> -exec rm ...`
- `git clean -f...`
- 外層包裝：`sudo`, `env`, `command`, `builtin`, `noglob`, `bash -lc`, `sh -c`, `pwsh -Command`, `powershell -Command`

## 目前沒有完整涵蓋的情況

- `python -c "os.remove(...)"`、`node -e "fs.rmSync(...)"` 這類腳本內部刪除
- 自製 shell function / alias 的二次轉發
- 工具不是透過 shell，而是直接呼叫 API / SDK 刪檔

這些情況若也要擋，做法通常不是再堆更多 regex，而是：

- 在 agent permission policy 禁止任意腳本執行
- 額外攔 `python -c`、`node -e`、`php -r` 這種 inline script
- 把專案根目錄加入 `DELETE_GUARD_PROTECTED_PATHS`

## Claude Code

把共用 hook 放在 [hooks/protect-destructive-paths.js](D:/ching/AI%20tool%20setting/hooks/protect-destructive-paths.js)，然後在 `.claude/settings.json` 加上：

```json
{
  "hooks": {
    "PreToolUse": [
      {
        "matcher": "Bash",
        "hooks": [
          {
            "type": "command",
            "command": "node \"$(git rev-parse --show-toplevel)/hooks/protect-destructive-paths.js\"",
            "timeout": 5,
            "statusMessage": "Checking destructive delete commands..."
          }
        ]
      }
    ]
  }
}
```

## Codex

在 `.codex/hooks.json` 放相同結構：

```json
{
  "hooks": {
    "PreToolUse": [
      {
        "matcher": "Bash",
        "hooks": [
          {
            "type": "command",
            "command": "node \"$(git rev-parse --show-toplevel)/hooks/protect-destructive-paths.js\"",
            "timeout": 5,
            "statusMessage": "Checking destructive delete commands..."
          }
        ]
      }
    ]
  }
}
```

Codex 載入後還要在介面用 `/hooks` 審閱並信任。

## OpenCode

OpenCode V2 插件位於 [`settings/opencode/plugin/protect-destructive-paths.ts`](../settings/opencode/plugin/protect-destructive-paths.ts)。執行 `node scripts/link.mjs --platform opencode` 後，OpenCode 會從全域 `plugins/` 載入。

插件在 shell 啟動前，以這次執行的工作目錄和環境變數檢查指令；命中受保護路徑時會拒絕執行。

## GitHub Copilot / 其他支援 PreToolUse 的 agent

只要該 agent 的 hook payload 會把 shell command 與 cwd 傳進來，就能直接重用同一支 [hooks/protect-destructive-paths.js](D:/ching/AI%20tool%20setting/hooks/protect-destructive-paths.js)。

這支腳本目前已兼容這幾種回傳格式：

- Claude / Codex 類 `hookSpecificOutput.permissionDecision`
- GitHub Copilot 類 `permissionDecision`
- Cursor 類 `permission`
- Antigravity 類 `allow_tool`
- Grok 類 `decision`

## 建議的額外保護

如果你要把它給多個 agent 共用，建議額外設定：

```powershell
$env:DELETE_GUARD_PROTECTED_PATHS = "D:\ching\AI tool setting"
```

Linux / macOS：

```bash
export DELETE_GUARD_PROTECTED_PATHS="$HOME/work/your-repo"
```

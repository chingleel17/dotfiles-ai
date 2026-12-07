# Agent Resume

> Herdr Core 重啟後，讓 Claude Code 和 OpenCode 在原窗格續接各自的對話。

繁體中文 | [English](README.en.md)

## 來源與授權

由 Douglas Cunha 開發，取自 [dougcunha/herdr-mods](https://github.com/dougcunha/herdr-mods/tree/b1363a93612f09d6c7d07e1797f21ff7e4e3598e/agent-resume-app) 的 `b1363a9`，採 [MIT 授權](LICENSE)。本 repo 的版本做了三項調整：

- Windows hook 用 UTF-8 讀取 Core 的 JSON，避免系統編碼造成解析失敗。
- 面板的說明可換行，固定控制項的位置，內容可垂直捲動。上游也有針對裁切問題的 [PR #21](https://github.com/dougcunha/herdr-mods/pull/21)。
- 預設只自動續接已記錄的 session ID；關閉無 hook 的推測、最近對話備援和權限旗標重播。已儲存的面板設定優先於這些預設。

## 安裝 Herdr App mod

1. 在本 repo 根目錄執行 `node scripts/link.mjs --platform herdr-app`。如果已手動安裝同名 mod，先把舊目錄備份到 `mods/` 之外再執行；腳本會跳過現有目錄。
2. 在使用中的自訂 `layouts/<名稱>.json` 加入以下區塊，例如放在狀態列的 `row` 內；內建版面需先複製。這個區塊必須顯示，mod 才會執行自動續接。

   ```json
   { "id": "agent-resume", "type": "block", "size": { "px": 170 }, "content": { "mod": "agent-resume" } }
   ```

3. 點狀態列的 Resume 指示，或執行 `herdr-app do agent-resume.panel` 開啟設定。

## 接上 OpenCode V2

把 [`hooks/opencode-tui.js`](hooks/opencode-tui.js) 複製為 `~/.config/opencode/herdr-agent-resume/tui.js`。在 `~/.config/opencode/cli.json` 的 `plugins` 陣列加入 `"./herdr-agent-resume"`，保留其他項目（包含既有的 `"./herdr-opencode"`）。

用 `opencode plugin list` 確認後，在 Herdr App 重新開啟或續接對話。主動退出 OpenCode 時，某些版本仍保留舊紀錄；若不想在下次重啟時開回該對話，用面板的 **Forget** 清除。

## 接上 Claude Code（Windows）

在 `~/.claude/settings.json` 的 `hooks` 裡，將下列項目分別加到 `SessionStart` 和 `SessionEnd` 的既有陣列。把 `<HOME>` 換成你的家目錄；如有自訂 Herdr App 設定目錄，請改成實際安裝位置。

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

這套 hook 在對話開始時記錄 ID，手動 `/exit` 時清除紀錄。已開著的 Claude Code 可透過 `/resume` 選回同一個對話，重新觸發登記。macOS、Linux 和其他 agent 的安裝請見[上游 README](https://github.com/dougcunha/herdr-mods/blob/b1363a93612f09d6c7d07e1797f21ff7e4e3598e/agent-resume-app/README.md)。

## 驗證與資料

開啟兩個不同對話，在 **Monitored sessions** 檢查每個終端都有對應的 ID，再測 Core 或電腦重啟。mod 把 session ID、shell PID 和可用的啟動旗標寫入 Core 的終端標籤；對話內容仍由各 agent 管理。

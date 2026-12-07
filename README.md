# dotfiles-ai

> 一套跨 AI 開發工具共用的個人設定，也分享我平常使用的 skills、工作流程和終端機配置。

繁體中文 | [English](README.en.md)

<p>
  <img src="https://img.shields.io/badge/stack-Node.js-f97316?style=for-the-badge" alt="技術棧：Node.js">
</p>

此儲存庫集中維護 Claude Code、OpenCode、Copilot CLI 與 Codex 共用的 agents、skills 與指令。各項 skill 的用途與觸發時機請見 [Skills 索引](docs/skills.md)。

## 快速開始

安裝 Node.js 18 或更新版本後，在儲存庫根目錄執行：

```bash
node scripts/link.mjs
```

依提示選擇平台，腳本會在工具的設定目錄建立指向此儲存庫的連結，並跳過已存在的檔案或目錄。Windows 權限、各平台的連結位置和手動設定方式，請見 [安裝與環境設定](docs/setup.md)。

## 目錄結構

| 目錄 | 內容 |
| --- | --- |
| `agents/` | 共用的 agents、skills、指令、工作規範與 hooks；也保留停用和封存的內容供參考 |
| `settings/` | 手動套用的 AI 工具和平台設定範例 |
| [`herdr-app/`](herdr-app/) | Herdr App 的 mods、快捷鍵與各 mod 的使用說明 |
| `terminal/` | Oh My Posh 主題和 Herdr TUI 設定範例 |
| `scripts/` | 建立符號連結與清理失效連結的腳本 |
| `docs/` | 安裝說明、Skills 索引及外部資源 |
| `skills-lock.json` | 外部 skills 的來源、路徑和內容雜湊 |

## 文件

- [Skills 索引](docs/skills.md)：各個 skill 的用途與觸發時機。
- [品質檢查](docs/quality.md)：在本機執行 `node scripts/check.mjs`，或在 GitHub Actions 查看結果。
- [外部資源清單](docs/resources.md)：其他 skills、AI 工作流程工具與 OpenCode 插件。
- [破壞性路徑操作防護](docs/protect-destructive-paths.md)：防護 hook 的行為與設定方式。
- [oh-my-opencode 子代理參考](docs/oh-my-opencode-agents.md)（[HTML 版](docs/oh-my-opencode-agents.html)）。

有設定或工作流程想交流，歡迎開 issue 或 PR。

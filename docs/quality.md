# 品質檢查

安裝 Git、Node.js 18+、Python 3.10+ 和 Bash 後，從儲存庫根目錄執行：

```bash
node scripts/check.mjs
```

Windows 可使用 Git Bash；使用 PowerShell 時，請確認 `bash` 和 `python` 可從 `PATH` 執行。macOS/Linux 使用 `python3`。檢查不需安裝套件。任一檢查失敗時，指令會回傳非零結束狀態。

## 檢查範圍

- **自動化測試**：執行 `agents/hooks/` 和 `agents/skills/` 裡的 `*.test.js`、`*.test.mjs`、`*.test.cjs`。新增同樣命名的 Node.js 測試即可自動納入。現有 5 個 hook 都有行為測試：`block-herdr-server-stop`、`block-test-commands`、`herdr-claude-mode`、`protect-destructive-paths` 和 `protect-dotenv`。Skills 腳本目前只有語法檢查。
- **語法檢查**：解析同一範圍內的 JavaScript、Python 和 Bash 腳本，不執行腳本本身，也不驗證外部套件、平台整合或服務。
- **涵蓋的檔案**：已追蹤檔案與尚未加入 Git 且未被忽略的檔案。停用的 skills、封存內容、Notion skill 已保存的 eval 輸出，以及 OpenCode 插件不在範圍內。各 skill 的模型 eval 不會由此指令執行。

[GitHub Actions](../.github/workflows/quality.yml) 會在 push 和 pull request 時，在 Ubuntu 與 Windows 上以 Node.js 24 和 Python 3.13 執行同一指令。

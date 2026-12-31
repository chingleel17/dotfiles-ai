# 安裝與環境設定

## 前置需求

### Node.js 或 Bun

`scripts/link.mjs` 需要 Node.js 18+ 或 Bun。

## 建立連結

跨平台統一使用 `scripts/link.mjs`（Node 18+ 或 Bun，零依賴，不需 `npm install`）：

```bash
node scripts/link.mjs
```

於終端機互動執行時，會列出各平台並標示偵測結果，以方向鍵移動、空白鍵勾選、Enter 確認：

| 平台 | 連結位置 | 偵測依據 |
| --- | --- | --- |
| OpenCode | `~/.config/opencode` | 設定目錄存在 |
| Copilot CLI | `~/.copilot` | 設定目錄存在 |
| Claude Code | `~/.claude` | 設定目錄存在 |
| Codex | `~/.codex` | 設定目錄存在 |
| Herdr TUI（Windows） | `%APPDATA%\herdr` | 設定目錄存在 |
| Herdr App | `~/.config/herdr-app` | 設定目錄存在 |

偵測只看設定目錄是否存在，不檢查指令。偵測到的平台預設勾選。注意設定目錄可能由其他工具的 hook 或日誌建立，與是否安裝無關，不需要的平台請手動取消勾選。未勾選任何平台直接 Enter 時，只執行死連結清理。

非互動用法：

| 參數 | 說明 |
| --- | --- |
| `--all` | 連結所有偵測到的平台，未安裝者跳過且不建立目錄 |
| `--platform opencode,claude` | 指定平台，不論是否偵測到 |
| `--clean` | 只清除死連結 |
| `--yes` / `-y` | 清除死連結時不再詢問 |
| `--dry-run` | 只顯示將執行的動作，不變更檔案系統 |

已存在的目標會顯示 `[SKIP]` 而不覆寫。要重建連結，請先手動刪除舊連結再執行。

### Windows 注意事項

目錄連結在 Windows 使用 junction。OpenCode 插件和 Herdr 設定檔必須使用符號連結，請啟用 **設定 > 系統 > 開發人員專用 > 開發人員模式**，或以系統管理員權限執行。`~/.claude/CLAUDE.md` 在沒有符號連結權限時仍可退而使用硬連結，腳本會顯示 `[WARN]`；編輯器以取代方式存檔時可能使硬連結失效。

### 舊版腳本

`scripts/link.bat`（Windows）、`scripts/link.sh`（macOS/Linux）與 `scripts/clean-dead-links.ps1` 為 `link.mjs` 之前的實作。舊版連結腳本不做平台偵測，也不建立 OpenCode V2 插件連結。

## 清除死連結

連結腳本只負責建立，不會移除。當 skill 被停用、改名或刪除後，各平台目錄會殘留指向已消失來源的死連結。這些殘留不會自行消失，且因為存在性檢查對死連結判定為真，同名 skill 日後重新啟用時會被判為 `[SKIP]` 而無法重建。

`link.mjs` 內建清理，有兩個入口：

- 連結完成後：若偵測到死連結，會列出清單並詢問是否移除
- `--clean`：只執行清理，不建立連結

```bash
node scripts/link.mjs --clean --dry-run   # 只列出，不刪除
node scripts/link.mjs --clean             # 列出並詢問
node scripts/link.mjs --clean --yes       # 列出並直接移除
```

安全限制：只處理符號連結，實體目錄與實體檔案一律不動（例如 `~/.codex/skills/.system` 為其他工具的實體目錄，不受影響）；只移除連結目標已不存在者，有效連結保持原狀。移除符號連結不會影響其來源檔案。

舊版腳本的清理仍可用 `scripts\clean-dead-links.ps1`（不加參數為 dry-run，加 `-Apply` 才實際移除）。

## 各平台連結內容

Agent 共用資產位於 `agents/`。Herdr TUI 設定位於 `terminal/herdr/`，Herdr App 的 mods 和快捷鍵位於 `herdr-app/`。

| 平台 | 連結項目 |
| --- | --- |
| OpenCode | `agents/agents` 逐檔連結（見下方「Agent 平台變體」）、`commands`；skills 連到 `~/.agents/skills`（OpenCode 直接讀取該路徑）；`settings/opencode/plugin/` 內的 V2 插件逐檔連到 `~/.config/opencode/plugins/`；instructions 不連結，由 `opencode.json` 指向 `~/.agents/instructions/AGENTS.md` |
| Copilot CLI | `instructions/AGENTS.md` → `copilot-instructions.md`（檔案連結）、`agents/agents` 逐檔連結、`commits`、各別 skills |
| Claude Code | `instructions/AGENTS.md` → `CLAUDE.md`（檔案連結）、`agents/agents` 逐檔連結、`commands`、各別 skills；`agents/hooks/` 內的 hook（排除 `*.test.*`）逐檔連到 `~/.claude/hooks/` |
| Codex | 各別 skills；全域指示需手動編輯 `~/.codex/AGENTS.md` |
| Herdr TUI（`herdr`） | `config.toml`、`split-and-swap.ps1`；若有設定 `HERDR_CONFIG_PATH`，將 `config.toml` 連到該路徑 |
| Herdr App（`herdr-app`） | `keys.json` 與[本 repo 收錄的 mods](../herdr-app/README.md#本-repo-收錄的-mods)；App 設定目錄依序採用 `HERDR_APP_HOME`、`$XDG_CONFIG_HOME/herdr-app`、`~/.config/herdr-app` |

Skills 採逐一連結（每個 skill 一條 symlink）而非整個目錄連結，方便個別啟用或停用。

OpenCode 可用 `node scripts/link.mjs --platform opencode` 建立連結，再用 `opencode plugin list` 確認 `block-test-commands`、`protect-destructive-paths`、`block-herdr-server-stop`、`block-no-verify`、`guard-project-scope` 已載入。若同名插件已是一般檔案，腳本會跳過；請先將舊檔備份到 `plugins/` 目錄之外。

OpenCode 的 `block-test-commands` 優先使用 repo 內的 `agents/hooks/block-test-commands.mjs`，該檔不存在時使用 `~/.claude/hooks/block-test-commands.mjs`。Claude Code 的 `PreToolUse` 只掛一支 `pre-tool-guard.mjs`，在同一個 Node.js 程序內執行 `block-herdr-server-stop`、`protect-destructive-paths`、`block-test-commands`、`block-no-verify`、`guard-project-scope` 與 `protect-dotenv`，避免多個 session 同時運行時每次工具呼叫都啟動多個程序而逾時。決策優先序為 deny > ask > 改寫指令。這些檔案透過 `~/.claude/hooks/` 的連結呼叫；若該處已有同名一般檔案，腳本會跳過，請先備份並移開舊檔再重新連結。

要在 OpenCode 與 Claude Code 自動允許 Herdr/hc 指令，先執行 `node scripts/link.mjs --platform opencode,claude`。將 [`settings/opencode/opencode.json`](../settings/opencode/opencode.json) 的 `permissions` 規則合併到 OpenCode 全域設定；將 [`settings/claude/settings.json`](../settings/claude/settings.json) 的 Herdr/hc `permissions.allow` 規則與呼叫 `pre-tool-guard.mjs` 的 `PreToolUse` 項目合併到 Claude Code 全域設定。兩邊的 hook 會阻擋指令文字中出現的 `hc server stop/restart`、`herdr server stop` 與 `herdr session stop`。

### OpenCode `.env` 防護

先用 `opencode plugin list` 確認是否已載入 `envsitter-guard`。尚未載入時，可將 [`settings/opencode/opencode.json`](../settings/opencode/opencode.json) 的 `plugins` 項目合併到 OpenCode 全域設定；同一插件只保留一筆。`link.mjs` 不會修改全域設定。

[EnvSitter Guard](https://boxpositron.github.io/envsitter/guard/) 會阻擋直接讀寫受保護的 dotenv 檔案，並遮蔽工具輸出中辨識到的機密值。Agent 可用 `envsitter_keys` 查變數名稱、用 `envsitter_match` 檢查是否存在，兩者都不會回傳值。`.env.example` 等範本仍可讀取，請只放預留值。這項防護不保證遮蔽已匯出到程序環境的變數、未辨識的值或經轉換的值。若也要審核間接讀取，可另外用 [OpenCode 權限規則](https://opencode.ai/docs/permissions/) 將 `shell` 與 `grep` 設為 `ask`。

### Claude Code `.env` 防護

執行 `node scripts/link.mjs --platform claude` 建立連結，再將 [`settings/claude/settings.json`](../settings/claude/settings.json) 中呼叫 `pre-tool-guard.mjs` 的項目加入 `~/.claude/settings.json` 的 `hooks.PreToolUse`，並移除先前個別呼叫四支防護腳本的項目。`onFailure: "block"` 需要 Claude Code 2.1.295 以上；連結遺失、hook 執行失敗或逾時，符合 matcher 的工具呼叫都會被阻擋。

這個 hook 阻擋 `Read` 直接讀取受保護的 dotenv 檔案，以及 `Grep` 明確指定這類檔案或 glob；Bash／PowerShell 明確指定時會先詢問。常見範本如 `.env.example`、`.env.sample` 仍走原有權限流程。若已安裝 EnvSitter CLI，可核准單獨執行 `envsitter keys --file .env` 查變數名稱。hook 不會遮蔽核准後的輸出，也不涵蓋未指定檔名的目錄搜尋、腳本內部讀檔或程序環境變數。

`opencode-rate-limit-fallback` 0.3.1 使用 V1 插件 API。`settings/opencode/rate-limit-fallback.json` 保留供 V1 使用；OpenCode V2 的重試 hook 可以調整是否重試及延遲，無法直接替該次重試換模型。

### Agent 平台變體

`agents/agents/` 逐檔連結到各平台的 `agents/` 目錄（符號連結，需開發人員模式）。各平台的 frontmatter 互不相容，例如 `model` 的可用清單不同，OpenCode 遇到無法辨識的模型會靜默略過整個 agent。因此：

- `<name>.md`：共用檔，連到所有平台。
- `<name>.<平台 id>.md`：平台變體，只連到該平台並改名為 `<name>.md`，取代同名共用檔。平台 id 為 `opencode`、`copilot`、`claude`、`codex`。

例如 `research.md` 給 OpenCode 與 Copilot 使用 OpenAI 模型，`research.claude.md` 給 Claude Code 使用 haiku。

新增 agent 檔後需重新執行 `link.mjs`。舊版以目錄連結整個 `agents/agents`，`link.mjs` 會先移除指向本 repo 的舊目錄連結（只移除連結本身），再建立逐檔連結；agents 目錄內來源已刪除的死連結也會列入清理。

`agents/archive/` 與 `agents/skills-disable/` 不在連結範圍內：`link.mjs` 只逐一指名 `agents`、`commands`、`instructions`、`commits`，加上 `skills/*` 逐一列舉（排除 `.shared`），不會掃過 `agents/` 根層的其他目錄。

Herdr 可用 `node scripts/link.mjs --platform herdr,herdr-app` 建立連結（非 Windows 只指定 `herdr-app`）。首次套用前，若目標已有一般檔案，請先備份並移開；腳本會跳過現有檔案。更新時請直接編輯 repo 內的來源檔。

如果舊版 Herdr App 設定是透過本 repo 連結的，搬移後先執行 `node scripts/link.mjs --clean --dry-run` 確認失效連結，再用 `node scripts/link.mjs --clean` 選擇是否清除清單中的失效連結。最後執行 `node scripts/link.mjs --platform herdr-app` 重建連結。

各個 mod 的版面設定、額外安裝步驟與使用細節請見 [Herdr App mods 索引](../herdr-app/README.md)。

小螢幕可在相同版面設定 `work-body.padding: 4`（卡片外緣）、主終端區塊的 `content.pane.gap: 4`（卡片彼此間距），以及根節點的 `terminal_padding: [7, 8]`（終端文字的垂直、水平留白）。

## 設定檔位置

| 目錄 | 內容 |
| --- | --- |
| `settings/.claude/` | Claude Code 設定：`settings.json`、statusline 腳本、`tui.json` |
| `settings/opencode/` | OpenCode 設定備份（含 `opencode_v1.json`、`tui_v1.json`）與 `plugin/` 下的 V2 本機插件 |
| `settings/.github/` | GitHub Copilot 工具集設定 |
| `terminal/posh/` | Oh My Posh 主題（`dracula.omp.json`） |
| `terminal/herdr/` | Herdr TUI 的設定與分割腳本 |
| `herdr-app/` | Herdr App 快捷鍵、mods 與各 mod 的使用說明 |

`settings/` 底下的 `*.lnk` 為指向本機實際設定檔的 Windows 捷徑，已列入 `.gitignore` 不進版控，僅供本機快速開啟使用。

## 本機專屬設定

以下檔案含個人路徑或機敏資訊，已列入 `.gitignore`：

- `settings/.claude/settings.local.json`
- `agents/skills/cscenter-notion-navigator/NOTION_CONFIG.local.md`
- `agents/skills/obsidian-cli/OBSIDIAN_CONFIG.local.json`

## Hooks

`agents/hooks/protect-destructive-paths.js` 提供毀滅性路徑操作的防護攔截，說明見 [protect-destructive-paths.md](protect-destructive-paths.md)。

`agents/hooks/block-no-verify.mjs` 偵測 agent 透過 Bash 或 PowerShell 執行 `git commit --no-verify`（含 `-n` 與 `-an`、`-nm` 等合併旗標）或 `git push --no-verify`。這些旗標會跳過提交或推送前的 hook。Claude Code 會要求確認；OpenCode 的 shell 啟動前 hook 無法發出確認，因此 `block-no-verify` 插件會直接阻擋並要求移除旗標。

`agents/hooks/guard-project-scope.mjs` 避免 worktree 與 Herdr 子代理開在錯誤的位置，Claude Code 與 OpenCode 共用同一套判斷。是否同一專案以 Git repo 為準（包含它的所有 worktree），沒有 Git 的資料夾則以相同目錄或子目錄為準。

| 指令 | 阻擋 | 請使用者確認 |
| --- | --- | --- |
| `git worktree add` | 不在專案根目錄的 `.claude/worktrees/` 內，或該目錄未被 Git 忽略 | 建在其他專案，或路徑含變數而無法判斷 |
| `hc run` | 會掛到其他專案的終端機底下 | `--cwd` 或 `herdr.space` 屬於其他專案、使用 `--on`，或無法判斷 |

使用前先將 `.claude/worktrees/` 加入全域 Git 忽略檔（見 [`settings/.gitignore_global`](../settings/.gitignore_global)）。腳本檔內的指令、`herdr-app do`、舊版 `herdr` TUI、OpenCode 內建的 `--worktree` 與 Codex 不在檢查範圍內。Heredoc 內文若有以這些指令開頭的行，也會被當成指令檢查；需要寫入這類內容時請改用寫檔工具。

## Git 機密檢查（pre-commit）

`scripts/git-hooks/secret-scan.mjs` 掃描 Git 暫存區的新增文字行。命中私鑰、token 或寫死的憑證時，會顯示規則與檔案行號、遮蔽內容並阻擋提交。請撤銷金鑰並改用環境變數；若為誤報，在命中的同一行加註 `secret-scan: allow`。

在支援設定式 hook 的 Git 版本上，將 `<repo>` 換成此儲存庫的絕對路徑（Windows 請用正斜線），執行：

```bash
git config --global hook.secret-scan.command "node <repo>/scripts/git-hooks/secret-scan.mjs"
git config --global --add hook.secret-scan.event pre-commit
git hook list pre-commit --show-scope
```

如果路徑含空格，請在設定的 `command` 值中另外用引號包住腳本路徑。確認清單有 `secret-scan`，範圍是 `global`。各儲存庫自己的 hook（例如 Husky）仍會照常執行；不支援設定式 hook 的舊版 Git 會忽略這項設定。

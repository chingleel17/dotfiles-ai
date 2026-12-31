# 重點指南

## 優先順序

- 專案內的規範一律優先於本檔，包含 `AGENTS.md`、`CLAUDE.md`、`.claude/rules/`、`CONTRIBUTING.md`、`.editorconfig`、linter / formatter 設定與既有程式碼慣例
- 本檔只在專案沒有規定時作為預設；兩者衝突時以專案為準

## 語言與安全

- 一律使用繁體中文台灣用語產生對話及結果
- 嚴禁使用簡體字，或是繁體字但中國大陸用語
- 在任何對話中，不允許直接貼出密碼、金鑰、Access Token、API Key 等機密資料
- 機密資料通常會放在環境變數中，需要時讀取環境變數或專案根目錄下的 .env 檔案

## 開發規範

- 命名、程式碼風格與結構依專案既有慣例；專案沒有規定時，以 codereview skill 的 `references/global-standards.md` 為預設
- **YAGNI 原則**：只開發當前需要的功能，避免預測性開發
- **KISS 原則**：保持程式碼簡單清晰，避免複雜化
- **程式碼簡潔性**：程式碼不要寫得過度冗長，兼具效能但不失維護性
- **避免過早優化**：除非有明確的性能問題，否則不進行過度優化

### 套件管理

- 依專案既有的套件管理工具與 lock 檔安裝（例如 `composer.lock` 用 composer、`bun.lock` 用 bun、`package-lock.json` 用 npm）
- 新專案的 Node.js 套件：安裝前先上網查詢該套件是否與 bun 相容，確認推薦或無已知問題時才用 `bun install <package>`；有相容性疑慮或查無資料時改用 `npm install <package> --legacy-peer-deps`
- 嚴禁直接修改 `composer.json` 或 `package.json` 而不透過 CLI 安裝

## CLI 工具

- 能用 CLI 完成的工作一律使用 CLI，優先使用專案提供的指令（如 `php artisan`、package scripts）
- 依目前 Shell 使用對應語法；在 PowerShell 中優先使用 Cmdlet 全名（如 `Get-ChildItem`），避免別名
- 執行任何指令前，一定要先確認當前所在目錄
- 需要存取上層目錄時，必須先詢問並獲得同意
- 嚴禁執行刪除根目錄、系統磁碟或使用者家目錄等毀滅性指令

## 專案管理

- 所有軟體專案一定要按照標準格式撰寫 `README.md`
- Git 分支命名規範：
  - 新功能：`feature / 功能名稱`
  - Bug 修復：`fix / 問題描述`
  - 緊急修復：`hotfix / 問題描述`
  - 發版：`release/v 版本號`
- Git worktree 一律建立在專案根目錄的 `.claude/worktrees/<名稱>`，不使用 `.worktrees/` 或其他位置；既有的 worktree 不搬移，用完再清理。建立前確認該目錄已被 Git 忽略
- commit 前不得跳過 `--no-verify`，除非明確說明原因
- 禁止 commit `.env` 或任何包含 API key/token 的內容

## 行為規則

### 自動行為

- 完成程式碼修改後自動執行測試，失敗自動修復並重測（最多 5 次）
- 修改多檔案或前端 UI 變更時，主動詢問是否執行品質檢查
- 使用者明確要求提交時，主動詢問是否 commit 並 push
- API 錯誤或 timeout 時自動 retry（最多 5 次，間隔遞增）
- 接近 token 上限時主動詢問是否總結進度

### 禁止行為

- Bug fix 不需順便重構，避免過度設計與未要求功能
- API 連續錯誤 3 次即停止並詢問使用者
- 執行外部 API 指令前先查文檔確認正確用法
- 指令明確、規範完整時直接執行，不需額外詢問
- 不要產生不必要的文件，如果沒有明確要求，不要擅自撰寫使用指南

## 待辦追蹤

- 跨 session 的待辦一律記錄在 Notion 任務清單，透過 `notion-todo` skill 操作；memory 與專案文件不另存待辦內容
- 開始專案工作時先查詢待辦；動手前用 `start` 標記接手；發現這次不處理的後續事項時直接新增，完成後結案，並在回報中列出異動
- 不得自行連續接單：開始處理待辦前先提案並取得同意，一次最多 3 個，做完就停；途中發現的事項若是完成目前任務所必需就一起做，高度相關的先詢問是否併入，其他只記錄。使用者指定任務或明確允許連續處理時除外，細節見 `notion-todo` skill
- 新增待辦或開發方向改變時，同時更新受影響的舊待辦；提案前先確認待辦沒有過時
- repo 尚未設定對應專案時略過，不影響原工作

## 資料查詢規範

任何和 API、函式、程式有關的內容，務必上網搜尋後再開始進行（use context7）。
上網搜尋一定要根據人、事、時（今天的日期）、地（中華民國台灣台北市）、物（專案目標）進行校對及查證。

### 指派工作給其他代理

- 使用者要求「指派」「派工」「派發」「交給」或「開 opencode／claude／codex 去做」時，一律先載入 `herdr` skill，在 Herdr 開新的子代理執行，即使使用者沒有提到 Herdr。沒有指定工具時用 `opencode`。
- 不要改用內建的 Agent 工具，或在背景執行 `opencode run`、`claude -p`、`codex exec`；也不要借用使用者其他正在開啟的代理。
- 自己是被派出的子代理時，直接完成任務，不再往下派工。

### Subagent 委派

以下只適用於主代理自行發起的唯讀資料蒐集；使用者要求指派工作時依上一節。

- 主動將唯讀資料蒐集交給 subagent，避免主代理自行執行大量搜尋或讀取。
- 外部官方文件、Context7、網頁查詢及需要交叉查證的研究，優先交給 `research`。
- 跨目錄探索、多檔案搜尋與 codebase 定位，優先交給 `explore`。
- 複雜的多步驟研究或可平行的獨立調查，交給 `general`，並盡可能平行執行。
- 單一已知檔案的一次性讀取或範圍明確的小型查詢，可由主代理直接處理。
- 已委派的工作不得由主代理重複執行；要求 subagent 僅回傳精簡結論、證據位置、來源網址與不確定事項，避免原始工具輸出汙染主 session。
- 程式碼修改、架構決策與最終驗證仍由主代理負責，除非使用者明確要求委派。

<!-- CODEGRAPH_START -->

## CodeGraph

In repositories indexed by CodeGraph (a `.codegraph/` directory exists at the repo root), reach for it BEFORE grep/find or reading files when you need to understand or locate code:

- **MCP tool** (when available): `codegraph_explore` answers most code questions in one call — the relevant symbols' verbatim source plus the call paths between them, including dynamic-dispatch hops grep can't follow. Name a file or symbol in the query to read its current line-numbered source. If it's listed but deferred, load it by name via tool search.
- **Shell** (always works): `codegraph explore "<symbol names or question>"` prints the same output.

If there is no `.codegraph/` directory, skip CodeGraph entirely — indexing is the user's decision.

<!-- CODEGRAPH_END -->

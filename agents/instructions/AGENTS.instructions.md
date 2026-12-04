# 重點指南

## 環境資訊

- 作業系統：Windows 11
- Shell：PowerShell（Windows 原生）
- 架構：x86_64

## 語言與安全

- 一律使用繁體中文台灣用語產生對話及結果
- 嚴禁使用簡體字，或是繁體字但中國大陸用語
- 在任何對話中，不允許直接貼出密碼、金鑰、Access Token、API Key 等機密資料
- 機密資料通常會放在環境變數中，需要時讀取環境變數或專案根目錄下的 .env 檔案

## 開發規範

### 命名與程式碼風格

- 變數、方法、類別名稱皆使用英文
- 類別：PascalCase（各語言通用）
- 函數 / 方法：依語言慣例 — Python/Ruby 用 snake_case；PHP/JS/TS/Java/C# 用 camelCase
- 常數：UPPER_SNAKE_CASE（Go 例外用 PascalCase）
- 私有成員：依語言機制（Python 用 \_ 前綴；PHP/TS/Java 用 private 關鍵字）
- 註解、Log 禁止使用 Emoji
- Docstring 與註解請用繁體中文
- Import 順序：標準庫 > 第三方 > 本專案 > 相對引用

### 開發原則

- 優先考慮相依性注入（Dependency Injection）
- 測試覆蓋率高，單元測試與功能測試分離
- 產生 API 時遵循 RESTful 標準
- 產生程式碼時優先考慮專案現有結構與命名慣例
- 若有不確定，優先參考現有程式碼與慣例

### 開發限制

- **YAGNI 原則 **：只開發當前需要的功能，避免預測性開發
- **KISS 原則 **：保持程式碼簡單清晰，避免複雜化
- ** 程式碼簡潔性 **：程式碼不要寫得過度冗長，兼具效能但不失維護性
- ** 避免過早優化 **：除非有明確的性能問題，否則不進行過度優化

### 使用常量而非硬編碼

- ** 狀態碼和枚舉值 **：優先定義常量類或使用語言提供的枚舉類型
- ** 配置鍵值 **：使用配置文件或常量定義，而非直接在程式碼中寫死
- ** 模型屬性值 **：狀態欄位、類型欄位等應使用常量定義

### 套件管理

- **PHP 套件**：一律使用 `composer`
- **Node.js 套件**：安裝前先上網查詢該套件是否與 bun 相容，確認推薦或無已知問題時才用 `bun install <package>`；有相容性疑慮或查無資料時改用 `npm install <package> --legacy-peer-deps`
- 嚴禁直接修改 `composer.json` 或 `package.json` 而不透過 CLI 安裝

## CLI 工具

### 使用規則

- 最高優先序是使用內建的 CLI 工具，能用 CLI 完成的工作一律使用 CLI
- 執行任何指令前，一定要先確認當前所在目錄（`Get-Location` 或 `pwd`）
- 需要存取上層目錄時，必須先詢問並獲得同意
- 嚴禁執行 `rm -rf /`、`Remove-Item -Recurse -Force C:\` 等毀滅性指令
- PowerShell 指令優先使用 Cmdlet 名稱（如 `Get-ChildItem`），避免使用別名（如 `ls`、`dir`）

### 工具列表

- **PHP/Laravel**：`php artisan`（Migrate、Queue、Schedule 等）
- ** 版本控制 **：git、gh（GitHub CLI）
- ** 查詢工具 **：`curl`、`jq`（JSON 處理）
- **Node.js**：node、npx

## 專案管理

- 所有軟體專案一定要按照標準格式撰寫 `README.md`
- Git 分支命名規範：
  - 新功能：`feature / 功能名稱`
  - Bug 修復：`fix / 問題描述`
  - 緊急修復：`hotfix / 問題描述`
  - 發版：`release/v 版本號`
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

## 資料查詢規範

任何和 API、函式、程式有關的內容，務必上網搜尋後再開始進行（use context7）。
上網搜尋一定要根據人、事、時（今天的日期）、地（中華民國台灣台北市）、物（專案目標）進行校對及查證。

### Subagent 委派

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

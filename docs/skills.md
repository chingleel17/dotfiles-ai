# Skills 索引

本倉庫 `agents/skills/` 底下的 Agent Skills。透過 `scripts/link.bat` 連結到各 AI 平台後即可使用，安裝方式見 [setup.md](setup.md)。

## 啟用中的 Skills

| Skill | 用途 | 觸發時機 |
| --- | --- | --- |
| `agent-browser` | 瀏覽器自動化：網頁測試、表單填寫、截圖、資料擷取 | 需要操作網站、測試 Web 應用、從網頁擷取資訊時 |
| `codereview` | 檢視 git 變更並提出審查意見，不修改檔案；規範依「專案規則 > 全域預設標準（`references/global-standards.md`）> Smell baseline」判定；PR 模式（`references/pr-review.md`）可在使用者同意後發佈 inline 留言與阻擋項目，並在確認修正後 resolve | 要求審查 staged/unstaged 變更、分支、PR，或指定 commit 以來的變更 |
| `cscenter-notion-navigator` | 存取 cscenter（第三方遊戲客服系統）專案的 Notion 頁面 | 查詢或編輯該專案的規格、任務、技術文件、會議記錄 |
| `find-skills` | 搜尋與安裝外部 Agent Skills | 詢問「有沒有可以做 X 的 skill」、想找或安裝新技能時 |
| `frontend-design` | 產生高設計品質的前端介面，避免通用 AI 風格 | 要求建立網頁元件、landing page、儀表板或美化 Web UI |
| `generate-commit-message` | 分析 staged 變更，產生符合專案規範的繁體中文 commit message | 要求撰寫 commit message 或提交目前 staged changes |
| `herdr` | 透過 Herdr 把工作派給子代理，並操作終端機、窗格、Space 與 agent（`hc`、Herdr App 或舊版 `herdr` TUI） | 要求指派、派工或開 opencode／claude／codex 去做事（不必提到 Herdr）；提到 Herdr、`hc`、herdr-app，或要求操作其終端機與 agent |
| `notion-todo` | 以 CLI 查詢、新增、接手、完成與更新 Notion 任務清單，記錄接手者、前置任務與關聯任務，跨 session 與平台保留專案待辦 | 開始專案工作、詢問待辦、發現這次不處理的後續事項，或 PR 開立、合併後結案 |
| `notion-to-obsidian` | 將 Notion 匯出的 Markdown 遷移為 Obsidian vault 格式 | 提到 Notion 匯出、遷移、連結損壞、wiki link 轉換 |
| `obsidian-cli` | Obsidian vault 的底層存取與一般筆記操作 | 搜尋、讀取、建立、更新、移動、刪除筆記；或供上層 skill 呼叫 |
| `openspec-readiness-review` | 審查 OpenSpec 變更直到可安全套用 | 檢查 proposal/design/spec/tasks 是否完整、準備進入實作 |
| `orchestrate` | 協調者流程，分輕量、完整兩級：交辦 developer、派 reviewer 審查、分流、修正後推送並建立 PR；搭配 `developer`、`reviewer` 兩個 agent，啟用期間以 hook 禁止寫入程式碼 | 只由使用者輸入 `/orchestrate` 啟動，`/clear` 後解除 |
| `quota` | 以 CLI 查詢 Claude 與 ChatGPT 訂閱帳號的 5h／week 用量，達到指定水位就讓長任務保存進度並停止（[說明](../agents/skills/quota/README.md)） | 以額度作為任務停止條件、要求子代理遵守額度上限，或詢問目前用量 |
| `read-pdf` | 擷取與處理 PDF 內文 | 讀取、摘要 PDF，或整理行程、合約、報告等文件 |
| `readme-maintainer` | 依專案事實建立、重寫或更新中英文 README，以初衷、解決的問題與用法為主，開發與細節內容分流至 `CONTRIBUTING.md` 和 `docs/`；並補齊自有 repo 的 GitHub description 與 topics | 要求建立、更新、翻譯 README，統一徽章與文件風格，或補 repo 說明與 topics |
| `skill-creator` | 建立、修改與評估可重用的 Agent Skill | 撰寫新 SKILL.md、改善既有 skill、建立 evals |
| `tdd` | 測試驅動開發流程 | 要求 test-first 開發、提到 red-green-refactor 或整合測試 |

## 外部來源 Skill

| Skill | 說明 |
| --- | --- |
| `obsidian-project-navigator` | 管理 Obsidian 專案知識文件（規格、ADR、會議記錄）。原始碼在外部倉庫 [chingleel17/obsidian-project-navigator](https://github.com/chingleel17/obsidian-project-navigator)，本倉庫以連結方式引用，不納入版控。 |

## 停用中的 Skills

放在 `agents/skills-disable/`，不會被 `link.bat` 連結。需要時搬回 `agents/skills/` 即可啟用。

| Skill | 說明 |
| --- | --- |
| `agent-workflow-builder_ai_toolkit` | Agent workflow 建構工具組 |
| `qmd` | Quarto Markdown 相關處理 |
| `web-artifacts-builder` | Web artifacts 建置工具 |
| `webapp-testing` | Web 應用自動化測試（Playwright 範例） |

## 本機設定檔

部分 skill 需要本機專屬設定，這些檔案已列入 `.gitignore`，不會進版控：

- `agents/skills/cscenter-notion-navigator/NOTION_CONFIG.local.md`
- `agents/skills/obsidian-cli/OBSIDIAN_CONFIG.local.json`
- `agents/skills/notion-todo/notion-todo.local.json`（範本為同目錄的 `assets/notion-todo.template.json`；token 另存於檔案，設定檔只記錄路徑）

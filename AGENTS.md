# AGENTS.md

## 這個儲存庫在做什麼

請先閱讀 `README.md`，了解本儲存庫的用途、內容分類與使用方式。

---

## 文件撰寫規範

`README.md` 只保留簡短導覽與目錄結構，資源表格一律收在 `docs/`。新增條目前請確認分類正確，並寫進對應文件。

### docs/resources.md

收錄外部資源，共四個表格：

**外部 Skills 來源** — 可掛載到 AI Agent 平台的 skill、instruction、prompt 集合。

- 欄位：`名稱` | `來源` | `說明`
- 適合收錄：skill 樣板庫、prompt 工程指引、instruction 集合

**IDE / CLI 開發工具** — 以 CLI 介面為主、用於 AI 輔助寫程式的開發工具。

- 欄位：`工具名稱` | `來源` | `類型` | `說明`
- 適合收錄：AI coding CLI 工具、agent 開發框架（不含瀏覽器自動化或一般 utility）

**AI Agent / Workflow 框架** — 推動 agent workflow、規格驅動開發、跨 agent 協同的工具框架。

- 欄位：`名稱` | `來源` | `類型` | `說明` | `安裝需求`
- 適合收錄：規格驅動框架（如 OpenSpec/Kiro/Spec Kit）、workflow 整合工具

**OpenCode 插件** — 專為 OpenCode 設計的插件或擴充套件。

- 欄位：`插件名稱` | `來源` | `說明` | `安裝需求`
- 適合收錄：opencode 專用 plugin、memory 插件、MCP 整合

**資源網站** — 與 AI/Agent 開發相關的外部網站、文件平台、工具目錄。

- 欄位：`名稱` | `網址` | `說明`
- 適合收錄：資源整合平台、技術文件網站、工具目錄

### docs/skills.md

收錄本倉庫 `agents/skills/` 底下的自有 skill。新增或停用 skill 時必須同步更新，並註明用途與觸發時機。停用的 skill 移至 `agents/skills-disable/` 並移到對應表格。

### docs/setup.md

安裝流程、`link.bat` 各平台連結對應、設定檔位置。異動 `scripts/link.bat` 的連結行為時必須同步更新。

Herdr App mod 的用途、安裝與操作方式寫在 `herdr-app/mods/<名稱>/` 各自的 `README.md` 與 `README.en.md`；`docs/setup.md` 保留共用安裝流程與連結。

---

## 目錄用途

| 目錄 | 用途 |
| --- | --- |
| `agents/` | 會被 `link.bat` 連結到各 AI 平台的核心資產 |
| `settings/` | 各平台設定檔，手動套用，不經 link.bat |
| `herdr-app/` | Herdr App 的 mods、快捷鍵與各 mod 的使用說明 |
| `terminal/` | 終端機環境設定參考副本，實際生效路徑在本機他處 |
| `agents/archive/` | 舊版 Copilot CLI 時期留存，不再維護，未連結任何平台 |
| `docs/` | 說明文件 |

新增內容時：要被 agent 讀取的放 `agents/`，只是設定檔的放 `settings/`，說明文件放 `docs/`。

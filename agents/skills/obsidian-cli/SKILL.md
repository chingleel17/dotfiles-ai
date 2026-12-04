---
name: obsidian-cli
description: 安全執行 Obsidian vault 的底層存取與一般筆記操作，包含搜尋、讀取、建立、更新、移動、刪除、vault 管理與 CLI/URI 語法。當使用者直接要求一般 Obsidian 筆記操作，或其他 skill（例如 obsidian-project-navigator）需要實際存取 vault 時使用。專案規格、ADR、會議記錄的分類與知識組織由上層 skill 負責。
---

# Obsidian access gateway

透過 Obsidian 官方 CLI（v1.12.4+）或受限的 URI Scheme 操作 vault。
本 skill 是唯一的 vault 設定、安全守門與底層命令來源，不決定專案文件的
分類、命名、模板、wikilink 或 index 策略。

## 責任邊界

本 skill 負責：

- 合併使用者與專案層級的 JSON 設定。
- 驗證 vault 白名單與操作類型。
- 選擇 CLI 或能力相符的 URI fallback。
- 執行一般筆記與 vault 操作並回報實際結果。

上層 skill 負責決定「要找什麼、寫什麼、放哪裡、如何組織」。例如
`obsidian-project-navigator` 先形成專案文件操作計畫，再由本 skill 安全執行。
即使操作來自另一個 skill，也不能跳過以下守門流程。

## 標準流程

### 1. 取得唯一有效設定

```bash
python "<本 skill 目錄>/scripts/check_access.py" --show-config
```

- 腳本會合併使用者層級與專案層級設定；專案層級覆蓋使用者層級。
- 找不到設定時，讀 [`references/setup.md`](references/setup.md) 初始化。
- 不要自行解析或猜測 vault；以腳本輸出的合併結果為準。

**完成條件：** 已取得有效的 `default_vault`、`vault_whitelist` 與設定來源。

### 1b. 環境健檢（初次設定、換機器或 CLI 失敗時）

```bash
python "<本 skill 目錄>/scripts/check_access.py" --doctor
python "<本 skill 目錄>/scripts/check_access.py" --doctor --vault "MyVault"
```

一次檢查 vault 實體路徑、是否為 vault 根目錄、`default_folder`、`obsidian` CLI
可用性與版本、以及設定檔是否已被 git 忽略。

使用者提供的路徑常是 vault 內的子資料夾（專案目錄），而 CLI 的 `vault=` 參數只認
根目錄名稱。健檢找不到 `.obsidian` 時會自動往上層掃描，直接指出實際根目錄、正確的
vault 名稱，以及應併入 `default_folder` 的子路徑。

- **不要**改用 `Get-ChildItem`、`Test-Path`、`where obsidian`、`ls` 等臨時指令做這些
  探測；腳本已處理 UTF-8 輸出、失效連結與 CLI 逾時，手動指令在 Windows 主控台會出現
  中文亂碼。
- `--doctor` 的 exit code 只反映設定是否可用：設定有效即為 0，個別問題看輸出中的
  `[WARN]`／`[FAIL]`，因此不能只看 exit code 判斷環境正常。
- 出現 `.gitignore` 相關 `[WARN]` 時執行：

  ```bash
  python "<本 skill 目錄>/scripts/check_access.py" --fix-gitignore
  ```

  只附加缺少的規則、冪等，不在 git repository 根目錄時自動略過。

**完成條件：** 健檢已無 `[FAIL]`，且剩餘 `[WARN]` 已回報給使用者。

### 2. 將請求分類並守門

| 操作 | 類型 |
|---|---|
| search、read、files、folders、links、backlinks | `read` |
| create、append、prepend、move、properties | `write` |
| 一般 delete（移至垃圾桶） | `delete` |

```bash
python "<本 skill 目錄>/scripts/check_access.py" \
  --vault "目標 vault" \
  --operation <read|write|delete>
```

- exit 0 才能執行。
- exit 1 代表設定錯誤、vault 不在白名單或刪除尚未確認。
- 刪除前先向使用者確認確切 vault 與筆記；取得同意後加 `--confirmed` 重跑。
- `eval` 與 `delete-permanent` 回傳 exit 2，永久禁止。

**完成條件：** 實際要執行的 vault 與操作類型已通過守門。

### 3. 選擇相符的存取方式

優先使用官方 CLI；CLI 需要 Obsidian 桌面 app 保持開啟。語法不確定時讀
[`references/operations.md`](references/operations.md)，完整參數再讀
[`references/cli-commands.md`](references/cli-commands.md)。

URI Scheme 只用於它能完整完成的開啟、搜尋介面或建立操作。需要把搜尋結果、
筆記內容或 frontmatter 回傳給 agent 時，URI 不是等價 fallback；CLI 不可用就
回報限制，不要假裝操作成功。

**完成條件：** 選定的後端能提供請求需要的輸入與可驗證輸出。

### 4. 執行並驗證結果

執行的 vault 必須與步驟 2 通過守門的 vault 相同。建立或更新後，使用 `read`
或其他非破壞性命令確認目標存在且內容符合上層操作計畫。

回報：

- 實際 vault 與筆記路徑或名稱。
- 完成的操作與可驗證結果。
- 使用的 fallback 或任何能力限制。

若 CLI 無回應，提醒使用者確認 Obsidian app 已啟動；不要把無輸出當作成功。

**完成條件：** 結果已經由 CLI 輸出或後續讀取驗證，而不是只根據 exit 前的意圖。

## 安全底線

- 白名單外的 vault 不得讀寫。
- `obsidian eval`、`obsidian dev:*` 與 `delete --permanent` 永久禁用。
- 設定檔只存 vault 名稱、路徑與操作策略，不存筆記內容或其他機密。
- 上層 skill 可以提出操作計畫，不能覆寫本 skill 的安全判斷。

## 與 obsidian-project-navigator 的協作

當 Navigator 呼叫本 skill 時，應提供：

1. 操作目的（search/read/create/update）。
2. 目標文件名稱或相對路徑。
3. 要寫入的完整內容或精確變更。
4. Navigator 已套用的 project folder、模板、wikilink 與 index 決策。

本 skill 只驗證並執行，不重新設計文件內容。若缺少必要操作資訊，回到
Navigator 補齊；若缺少 vault 或 CLI 資訊，讀本 skill 的 setup/operation reference。

## 參考文件

| 情境 | 讀取 |
|---|---|
| 初始化、JSON 設定、專案覆蓋、舊版遷移 | `references/setup.md` |
| 常用一般操作與刪除流程 | `references/operations.md` |
| 完整 CLI、URI 與版本語法 | `references/cli-commands.md` |
| 設定模板 | `assets/obsidian-config.template.json` |

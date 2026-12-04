# 設定與初始化

本設定是所有 Obsidian skills 的唯一 vault 存取來源。`obsidian-cli` 解讀 vault、
白名單與實體路徑；上層 skill 可以讀取專案策略欄位，但不能另建權限來源。

## 設定檔格式

設定檔為 JSON，檔名固定為 `OBSIDIAN_CONFIG.local.json`。

```json
{
  "default_vault": "預設 vault 名稱",
  "vault_whitelist": ["允許存取的 vault 名稱清單"],
  "vault_paths": {
    "vault 名稱": "磁碟絕對路徑（選填）"
  },
  "default_folder": "專案文件預設資料夾（選填）",
  "default_template": "新建筆記預設模板（選填）",
  "project_name": "專案顯示名稱（選填）",
  "maintain_index_notes": false,
  "index_note": "專案 Index 筆記名稱（選填）",
  "filename_style": "preserve",
  "related_links": true
}
```

| 鍵名 | 必填 | 負責者與用途 |
|---|---|---|
| `default_vault` | 是 | obsidian-cli：未指定 vault 時使用，必須在白名單內 |
| `vault_whitelist` | 是 | obsidian-cli：唯一允許存取的 vault 清單 |
| `vault_paths` | 否 | obsidian-cli：vault 名稱對應磁碟路徑 |
| `default_folder` | 否 | 上層 skill：新文件或專案文件的預設資料夾 |
| `default_template` | 否 | 上層 skill：新建文件使用的模板 |
| `project_name` | 否 | Navigator：專案顯示名稱 |
| `maintain_index_notes` | 否 | Navigator：是否維護 Index 筆記 |
| `index_note` | 否 | Navigator：Index 筆記名稱 |
| `filename_style` | 否 | Navigator：`preserve`、`title-case` 或 `kebab-case` |
| `related_links` | 否 | Navigator：是否維護相關 wikilinks |

## 讀取順序與合併規則

由 `scripts/check_access.py` 自動處理，優先序由低到高、後者逐鍵覆蓋前者：

1. `<skill 目錄>/OBSIDIAN_CONFIG.local.json`
2. `~/.agents/skills/obsidian-cli/OBSIDIAN_CONFIG.local.json`
3. `<當前專案>/OBSIDIAN_CONFIG.local.json`
4. `<當前專案>/.agents/skills/obsidian-cli/OBSIDIAN_CONFIG.local.json`

不要自己解析設定；一律取得合併後結果：

```bash
python "<skill 目錄>/scripts/check_access.py" --show-config
```

## 首次初始化

1. 執行 `obsidian vaults` 列出可用 vault。CLI 不在 PATH 時此步驟會失敗，改用
   使用者提供的資料夾絕對路徑，後續由 `--doctor` 驗證。

   **不要假設使用者給的路徑就是 vault 根目錄。** 使用者通常給的是他實際在用的專案
   資料夾，而 vault 根目錄（含 `.obsidian` 者）可能在更上層；vault 名稱是根目錄的
   資料夾名稱，不是專案資料夾名稱。填錯會讓 CLI 的 `vault=` 參數找不到 vault。
   `--doctor` 會偵測這種情況並算出正確的根目錄與 `default_folder`。
2. 詢問 `default_vault` 與 `vault_whitelist`，再詢問需要的選填專案策略。
3. 依 `assets/obsidian-config.template.json` 建立全域或專案設定。
4. 專案設定加入 `.gitignore`：

   ```bash
   python "<skill 目錄>/scripts/check_access.py" --fix-gitignore
   ```

   會冪等附加以下規則，不在 git repository 根目錄時自動略過：

   ```gitignore
   .agents/skills/**/OBSIDIAN_CONFIG.local.json
   OBSIDIAN_CONFIG.local.json
   ```

5. 執行健檢，確認路徑、`.obsidian`、`default_folder` 與 CLI 狀態：

   ```bash
   python "<skill 目錄>/scripts/check_access.py" --doctor
   ```

   不要用 `Test-Path`、`Get-ChildItem`、`where obsidian` 等臨時指令代替。
6. 反覆修正設定直到 `--doctor` 沒有 `[FAIL]`，並把剩餘 `[WARN]`（例如 vault 尚未被
   Obsidian 開啟過、CLI 未安裝）回報給使用者。

## 舊版 project-navigator 設定遷移

若發現 `OBSIDIAN_CONFIG.local.md`，將其中的：

- `DEFAULT_VAULT` → `default_vault`
- `VAULT_WHITELIST`（逗號分隔）→ `vault_whitelist`
- `VAULT_PATH` → 對應 vault 的 `vault_paths`
- `PROJECT_FOLDER` → `default_folder`
- `DEFAULT_TEMPLATE` → `default_template`
- `PROJECT_NAME` → `project_name`

轉成 JSON。確認 `--show-config` 通過後再封存舊檔；舊 Markdown 設定不再作為
權限來源。

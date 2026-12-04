---
name: cscenter-notion-navigator
description: 查看和編輯 cscenter（第三方遊戲客服系統）專案的 Notion 頁面，包含專案規格、任務管理、技術文件、會議記錄等。當用戶提到「查 Notion」、「看一下任務」、「Notion 上有什麼」、「更新 Notion」、「在 Notion 記錄」、「cscenter 規格」、「目前任務進度」、「待開發項目」等，或需要查詢/編輯專案文件時，必須使用此 skill。即使用戶只說「看一下這個功能的規格」也應優先嘗試此 skill。
disable-model-invocation: true
---

## 目標

用這個 skill 協助查詢與更新 cscenter 專案在 Notion 的文件與需求，並確保「新增需求」只會建立在正確的需求資料庫，不會誤建到私人頁面。

## 目錄結構

此 skill 依標準結構組織：

- `SKILL.md`：核心流程與觸發規則
- `scripts/validate_config.py`：檢查設定檔必要鍵是否完整
- `references/notion-workflow.md`：欄位與流程補充文件
- `assets/NOTION_CONFIG.template.md`：設定檔模板（可版控）

## 設定方式（Private Config Pattern）

不要在 skill 內硬編碼 Notion URL、頁面 ID 或資料庫 ID。請使用本機私有設定檔。

### 設定檔讀取順序

1. `.agents/skills/cscenter-notion-navigator/NOTION_CONFIG.local.md`
2. `.github/skills/cscenter-notion-navigator/NOTION_CONFIG.local.md`
3. `assets/NOTION_CONFIG.template.md`（模板，僅作欄位參考）

### 首次初始化

當找不到 local 設定檔時：

1. 詢問使用者必要資訊：`DEMAND_DATABASE_URL`、`DEMAND_DATABASE_ID`、`DEFAULT_PROJECT_NAME`、`DEFAULT_PROJECT_PAGE_ID`。
2. 建立 `.agents/skills/cscenter-notion-navigator/NOTION_CONFIG.local.md`。
3. 若 `.gitignore` 未排除 local 設定，新增：`.agents/skills/**/NOTION_CONFIG.local.md`。
4. 執行設定檢查：

```bash
python "scripts/validate_config.py" --config ".agents/skills/cscenter-notion-navigator/NOTION_CONFIG.local.md"
```

### 必要設定鍵

- `DEMAND_DATABASE_URL`
- `DEMAND_DATABASE_ID`
- `DEFAULT_PROJECT_NAME`
- `DEFAULT_PROJECT_PAGE_ID`
- `REQUIRED_FIELDS`

## 核心規範（避免建到私人區）

1. 任何新增需求操作，`parent` 必須是 `DEMAND_DATABASE_ID`。
2. 若無法取得 `DEMAND_DATABASE_ID`，立即停止並請使用者補齊設定。
3. 建立後必須再 fetch 新頁面，確認 parent 仍為需求資料庫。
4. 若 parent 不符，直接回報錯誤，不得改建私人頁面做替代。

## 操作流程

1. 先讀取設定檔，確定資料庫 ID 與專案資訊可用。
2. 用 `notion_notion-search` 找目標頁，接著用 `notion_notion-fetch` 取得內容。
3. 更新頁面前，先 fetch 再 `notion_notion-update-page`。
4. 新增需求時，固定使用 `notion_notion-create-pages` 並指定 `parent.database_id = DEMAND_DATABASE_ID`。

## 常用操作範例

```text
notion_notion-fetch({ id: "<page-or-database-id>" })
notion_notion-search({ query: "關鍵字", query_type: "internal" })
```

```text
notion_notion-update-page({
  page_id: "<page-id>",
  command: "update_content",
  content_updates: [{ old_str: "舊內容", new_str: "新內容" }]
})
```

```text
notion_notion-create-pages({
  parent: { database_id: "<DEMAND_DATABASE_ID>" },
  pages: [{
    properties: {
      title: "新需求標題",
      "所屬專案": "<DEFAULT_PROJECT_NAME>",
      "狀態": "未開始"
    },
    content: "需求描述"
  }]
})
```

## 補充文件

遇到欄位對應、狀態選項、需求建立檢核，先讀 `references/notion-workflow.md`。

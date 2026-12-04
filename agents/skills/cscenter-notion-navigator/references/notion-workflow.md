# cscenter Notion Workflow Reference

本文件補充 `SKILL.md` 的操作細節，避免在執行時猜測欄位或資料庫結構。

## 建立需求前檢核

1. 讀取 local 設定檔，確認 `DEMAND_DATABASE_ID`。
2. 用 `notion_notion-fetch` 驗證需求資料庫可存取。
3. 確認本次建立需求需要的欄位是否完整（至少包含 `REQUIRED_FIELDS`）。

## 建立需求時建議欄位

- `title`
- `所屬專案`
- `狀態`
- `優先度`

## 建立需求後檢核

1. 重新 fetch 新頁面。
2. 驗證 parent 為 `DEMAND_DATABASE_ID`。
3. 若 parent 不一致，回報錯誤並停止後續操作。

## 搜尋與更新建議

- 先 search 再 fetch，減少誤改頁面的機率。
- update 前先比對 `old_str` 是否存在。
- 無法確認欄位型別時，先回報並請使用者確認，不要猜測寫入。

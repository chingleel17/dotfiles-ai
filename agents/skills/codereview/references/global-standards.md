# 全域預設標準

使用者個人的預設程式碼標準。只在專案沒有對應規定時才適用：專案規範（含既有程式碼的一致慣例）有涵蓋的項目，跳過這裡的同類條目。

違反時以 Standards finding 回報，來源標為 `global-standards`，最高 P2。

## 命名

- 變數、方法、類別名稱皆使用英文
- 類別：PascalCase
- 函數 / 方法：Python/Ruby 用 snake_case；PHP/JS/TS/Java 用 camelCase；C# 的 public、protected、internal 與介面方法用 PascalCase，private 方法用 camelCase
- 常數：UPPER_SNAKE_CASE（Go 例外用 PascalCase）
- 私有成員：依語言機制（Python 用 `_` 前綴；PHP/TS/Java 用 `private` 關鍵字）

## 註解與 Log

- 註解、Log 禁止使用 Emoji
- Docstring 與註解使用繁體中文

## 結構

- Import 順序：標準庫 > 第三方 > 本專案 > 相對引用
- 優先使用相依性注入（Dependency Injection），避免在類別內直接建立依賴
- 新增的 API 遵循 RESTful 標準

## 常數而非硬編碼

- 狀態碼和枚舉值：定義常數類或使用語言提供的枚舉類型
- 設定鍵值：使用設定檔或常數定義，不在程式碼中寫死
- 模型屬性值：狀態欄位、類型欄位等使用常數定義

## 測試

- 新增或修改的行為應有對應測試
- 單元測試與功能測試分離

# README 風格指南

## 建議結構

依專案實際需要選用：

1. 專案名稱
2. 一句話定位引用區塊
3. 語言切換列
4. 徽章列
5. 專案價值與適用對象
6. 特色
7. 畫面展示或工具一覽
8. 安裝或快速開始
9. 資料與隱私
10. 技術棧
11. 開發與驗證
12. 貢獻與問題回報（已有 `CONTRIBUTING.md` 時，提供入口與回報管道即可）
13. 授權
14. 變更紀錄

函式庫應優先提供安裝、最小使用範例、API 文件入口與相容性。應用程式應優先提供功能、畫面、需求、快速開始與資料處理方式。內部工具可省略公開貢獻與 Release 章節。

## 徽章模板

```html
<p>
  <a href="CI_URL"><img src="https://img.shields.io/github/actions/workflow/status/OWNER/REPO/WORKFLOW.yml?branch=main&style=for-the-badge&label=CI" alt="CI status"></a>
  <a href="RELEASES_URL"><img src="https://img.shields.io/github/v/release/OWNER/REPO?style=for-the-badge&color=7c3aed" alt="Latest release"></a>
  <img src="https://img.shields.io/badge/version-VERSION-2563eb?style=for-the-badge" alt="Version VERSION">
  <img src="https://img.shields.io/badge/platform-PLATFORM-475569?style=for-the-badge" alt="Platform PLATFORM">
  <img src="https://img.shields.io/badge/license-LICENSE-16a34a?style=for-the-badge" alt="LICENSE">
  <img src="https://img.shields.io/badge/stack-STACK-f97316?style=for-the-badge" alt="STACK">
</p>
```

刪除不適用的徽章，不保留預留位置。空白用 `%20`、加號用 `%2B`，其他特殊字元也必須進行 URL 編碼。

## 寫作規則

- 標題簡短，採名詞或明確動作。
- 段落先講使用價值，再講實作技術。
- 功能項目以粗體名稱開頭，後接一個具體說明句。
- 指令放在有語言標記的程式碼區塊，並註明必要環境。
- 表格只用於欄位固定、需要比較的資訊。
- 專案結構只列理解專案所需的主要目錄，不複製完整檔案樹。
- 技術棧章節按前端、後端、儲存、UI、工具鏈等職責分類。
- 隱私敘述須區分本機處理、瀏覽器儲存、外部 API 與自有後端，避免過度保證。
- README 的開發章節保留讀者實際需要的本機驗證指令；PR 步驟、CI 門檻與審查規則由 `CONTRIBUTING.md` 或 workflow 說明，不在 README 重複。CI 徽章可保留，使用者明確要求詳細規則時例外。
- 不使用 Emoji、簡體字或中國大陸用語。

## 更新規則

- 所有更新都要同步到每個語言版本。
- 專案定位或主要技術改變時，同步更新 GitHub description 與 topics。
- 新增或移除主要功能時，同步更新特色與工具一覽。
- 調整 runtime、框架或專案版本時，同步更新徽章、需求與技術棧。
- 指令或套件管理器變更時，同步更新快速開始與開發驗證。
- 授權變更時，同步更新徽章和授權章節。
- 新增 CI 或 Release 流程後，才加入對應動態徽章。

# README 風格指南

## 建議結構

開頭依序放標題、一句話定位引用區塊、語言切換列與徽章列，之後依專案實際需要選用以下章節。章節名稱可依專案調整：

1. **為什麼做這個專案**：當初遇到的具體情境與痛點，以及既有做法哪裡不夠。
2. **解決了什麼**：用前後對照表或 3 到 5 個重點說明，不列出所有功能。
3. **實際用起來**：應用程式放截圖，CLI 與函式庫放最短的操作範例與輸出。
4. **開始使用**：必要環境與最短的安裝路徑。
5. **適用範圍與目前狀態**：適合誰、不做什麼、支援平台與成熟度；會讀取或外傳使用者資料時，在此簡短說明。
6. **了解更多**：連到 `docs/`、`CONTRIBUTING.md`、`SECURITY.md`、`CHANGELOG.md` 與問題回報管道，只列實際存在的項目，每個連結附一句說明。
7. **授權**

依專案類型調整：

- 函式庫：提供 API 文件入口與相容性。
- 應用程式：以畫面呈現主要功能，完整功能清單放 `docs/`。
- 小型 mod 與內部工具：保留定位、用法與來源即可，不必湊齊其他章節。

技術棧、完整設定、從原始碼建置與驗證指令預設不放 README，分流位置見 `SKILL.md` 第 3 步。只能從原始碼安裝的專案，建置指令就是安裝步驟，保留在「開始使用」。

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
- 初衷寫具體情境，例如「另一個 Agent 又開了一份服務，埠開始衝突」，不寫「提升開發效率」這類通用說法。
- 功能項目以粗體名稱開頭，後接一個具體說明句。
- 指令放在有語言標記的程式碼區塊，並註明必要環境。
- 表格只用於欄位固定、需要比較的資訊。
- 專案結構只列理解專案所需的主要目錄，不複製完整檔案樹。
- 技術棧在 `docs/` 中按前端、後端、儲存、UI、工具鏈等職責分類；README 以 `stack` 徽章呈現即可。
- 隱私敘述須區分本機處理、瀏覽器儲存、外部 API 與自有後端，避免過度保證。
- 開發環境、驗證指令、PR 步驟、CI 門檻與審查規則由 `CONTRIBUTING.md` 或 workflow 說明，README 只留連結。CI 徽章可保留，使用者明確要求時例外。
- 不使用 Emoji、簡體字或中國大陸用語。

## 更新規則

- 所有更新都要同步到每個語言版本。
- 專案定位或主要技術改變時，同步更新 GitHub description 與 topics。
- 新增或移除主要功能時，同步更新「解決了什麼」、使用範例與 `docs/` 的功能說明。
- 調整 runtime、框架或專案版本時，同步更新徽章、必要環境與文件中的技術棧。
- 指令或套件管理器變更時，同步更新「開始使用」與 `CONTRIBUTING.md`。
- 授權變更時，同步更新徽章和授權章節。
- 新增 CI 或 Release 流程後，才加入對應動態徽章。

---
name: readme-maintainer
description: Create, rewrite, or update repository README files from verified project facts, in Traditional Chinese with an English version, and set the GitHub description and topics of the user's own repositories. Use when the user asks to establish a README, refresh outdated README content, translate a README, document project features or setup, standardize README structure, badges, wording, and visual style across repositories, or fill in a repository's description and topics.
---

# README maintainer

建立或更新能準確介紹專案、方便掃讀，且符合個人統一風格的繁體中文 README 與英文版本，並讓自有 GitHub 專案具備英文說明與 topics。

## 工作流程

### 1. 確認任務範圍

判斷本次是建立、局部更新或完整重寫。保留使用者已明確指定的內容、語言、授權與章節；若使用者只要求局部修改，不擴大為完整重寫。

完成條件：已確認目標 README、修改範圍，以及是否有指定參考專案。

### 2. 蒐集專案事實

先讀取 README、套件清單、鎖檔、建置設定、入口檔、路由、主要功能模組、CI workflow、授權檔與貢獻文件。大型專案只搜尋足以確認定位、功能、需求與指令的檔案。

以鎖檔或工具輸出確認實際版本。只有可由檔案或執行結果證實的資訊才能寫入 README；無法確認時省略或清楚標示待確認。

專案初衷與當初遇到的問題通常無法從程式碼推得。先從既有 README、規格、設計文件、commit 訊息與使用者的說明中找依據；建立或完整重寫時若找不到，先詢問使用者當初遇到什麼情境、為什麼要自己做，不自行編造動機。無法取得回覆時省略該段，並在回報中說明。

完成條件：每項功能、版本、平台、安裝指令、驗證指令、CI 與授權宣告都有專案依據；專案初衷來自既有文件或使用者說明。

### 3. 選擇內容結構

讀取 [references/style-guide.md](references/style-guide.md)，依專案類型選用章節。README 寫給第一次看到專案的人，依序回答：這是什麼、為什麼做、解決什麼問題、實際怎麼用、如何開始、去哪裡看更多。

其他內容依讀者分流，README 只留連結：

- `docs/`：完整用法、設定與參數、資料路徑、架構與技術棧、各平台注意事項。
- `CONTRIBUTING.md`：開發環境、從原始碼建置、測試與驗證指令、分支與 PR 規範。

完整重寫時，把既有 README 中仍正確的這類內容移到對應文件，不直接刪除；已有對應文件時合併進去，避免重複維護。沒有內容可放時不建立空文件。局部更新不主動搬移章節，只在回報中建議。使用者明確要求 README 詳述時，依其需求處理。

不要為了湊齊模板加入空章節。除非使用者要求或專案用途需要，README 不主動加入部署教學。

完成條件：章節順序適合該專案，沒有重複或無內容的段落，且移出 README 的內容都能從 README 的連結找到。

### 4. 建立或更新內容

繁體中文使用台灣用語，英文使用自然的英文句型而非逐字翻譯，技術名稱保留官方寫法。標題後用一句話點出產品定位與價值，接著說明專案初衷。功能描述需具體到可驗證的行為，避免「現代化」、「強大」、「最佳」等空泛文案。

更新既有 README 時，先修正過時資訊，再補缺漏；保留仍正確的使用者內容，不任意改變專案定位。

完成條件：內容與目前程式一致，新讀者不讀原始碼也能理解用途及開始使用。

### 5. 維護多語系版本

預設提供兩份檔案：`README.md` 為繁體中文，`README.en.md` 為英文。GitHub 與套件平台預設顯示 `README.md`，主要讀者是台灣開發者，所以繁體中文放在這裡，英文版供其他讀者切換。使用者指定其他語言或檔名時，以使用者指定為準。

依任務範圍處理：

- 建立或完整重寫：產生所有語言版本。
- 局部更新：同步更新所有已存在的語言版本。專案只有單一語言時不擴大範圍，在回報中建議補上另一個語言版本。

兩份檔案的內容必須對應：

- 章節順序、徽章、指令與程式碼區塊相同；只翻譯說明文字與程式碼區塊內的說明註解。
- 程式實際輸出的介面文字保留原文，讓讀者能對照畫面。
- 在一句話定位之後放語言切換列，目前語言為純文字，例如 `繁體中文 | [English](README.en.md)`。
- 專案會發布到 npm 等套件平台時，切換連結改用指向預設分支的 GitHub 絕對網址，因為這些平台通常只收錄並顯示 `README.md`。

完成條件：每個語言版本的章節數量、指令與徽章一致，且語言切換連結都指向存在的檔案或合併後會存在的網址。

### 6. 套用統一徽章風格

採用 `style=for-the-badge`，以 HTML `<p>` 將徽章排列於同一區塊。依資訊類型使用固定顏色：

- CI：由 Shields.io workflow status 決定狀態色。
- Release：紫色 `7c3aed`。
- Version：藍色 `2563eb`。
- Platform：灰色 `475569`。
- License：綠色 `16a34a`。
- Stack：橘色 `f97316`。

只加入可證實且對讀者有用的徽章。技術棧優先濃縮為一枚 `stack` 徽章，不把每個套件拆成不同品牌色。動態 Release、CI 與 License 徽章必須連到有效頁面；靜態徽章可不加連結。

完成條件：徽章風格一致、文字可讀、URL 編碼正確，且資訊與專案一致。

### 7. 設定 GitHub 專案資訊

先判斷專案是否為使用者自有，專案擁有者與目前登入帳號相同且不是 fork 才算：

```bash
gh repo view --json owner,description,repositoryTopics,isArchived,isFork
gh api user --jq .login
```

自有且未封存的專案，補齊以下資訊：

- **Description**：一句英文，內容與 README 的定位一致。不寫版本號等容易過期的資訊；提到數量時用保守的下限，例如 `30+`，避免每次增減都要更新。既有說明已是正確的英文時不更動。
- **Topics**：依專案實際的用途、語言、框架與平台挑選，僅用小寫英文、數字與連字號，每個不超過 50 字元，總數不超過 20 個。保留既有 topics，只移除使用者要求移除的項目。

```bash
gh repo edit --description "<English description>" --add-topic <topic>,<topic>
```

其他人或組織的專案、fork、已封存的專案，以及無法判斷擁有者的情況（例如沒有 GitHub remote、未登入 `gh`），一律不修改，只在回報中列出建議內容與原因。

完成條件：自有專案重新查詢後，description 為英文且 topics 已補齊；其他情況已在回報中說明未修改的原因。

### 8. 驗證

執行專案提供的最小可行建置、型別檢查或文件檢查。另逐項確認：

- README 與本次異動文件中的本機檔案連結存在。
- 專案初衷有依據，沒有自行編造的動機或情境。
- 各語言版本符合第 5 步的對應要求。
- 指令可由套件腳本或專案設定證實。
- 版本與鎖檔一致。
- CI、Release、平台與授權沒有臆測。
- 沒有機密資料、絕對本機路徑或失效的範例。
- 使用者排除的內容沒有被重新加入。

若環境沒有可執行檢查，至少搜尋必要章節、禁用字詞與徽章參數，並明確說明未執行的驗證。

完成條件：README 的內容與格式檢查通過，或殘餘風險已向使用者說明。

## 邊界

- 使用者只詢問 README 寫法時，提供建議，不直接修改檔案。
- 純 API 文件、架構決策紀錄、變更紀錄或一般 Markdown 排版，不因含有 Markdown 就觸發本 Skill。
- 不建立不存在的功能、截圖、CI、Release、授權、支援平台或貢獻流程。
- 不更動套件版本來配合 README；README 必須反映專案，而非反過來改造專案。

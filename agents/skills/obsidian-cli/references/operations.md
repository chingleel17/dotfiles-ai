# 常用操作範例

> 完整指令語法與 URI Scheme 見 `cli-commands.md`。
> CLI 需要 Obsidian 桌面 app 在背景執行；若指令失敗或無回應，先執行
> `python "<skill 目錄>/scripts/check_access.py" --doctor` 判斷是 CLI 未安裝、
> app 未啟動，還是 vault 路徑有問題，再依結果提醒使用者，不要臨時用
> `where obsidian`、`Test-Path` 之類的指令自行探測。

## 搜尋筆記

```bash
# 全文搜尋
obsidian search query="關鍵字" vault="MyVault"

# 標籤搜尋
obsidian search query="[tag:project]" vault="MyVault"

# 屬性搜尋（JSON 輸出方便後續處理）
obsidian search query="[status:active]" vault="MyVault" format=json

# 限制結果數
obsidian search query="會議記錄" limit=10 vault="MyVault"
```

## 讀取筆記

```bash
# 用名稱讀取（wikilink 解析）
obsidian read file="專案規格" vault="MyVault"

# 用確切路徑讀取
obsidian read path="Projects/Active/專案規格.md" vault="MyVault"
```

## 建立新筆記

```bash
# 基本建立
obsidian create name="新筆記標題" vault="MyVault"

# 帶內容建立
obsidian create name="會議記錄 2026-03-23" content="# 會議記錄\n\n## 出席人員\n\n## 討論事項" vault="MyVault"

# 指定資料夾 + 套用模板（優先使用設定檔的 default_folder / default_template）
obsidian create name="Sprint 計畫" path="Projects/" template="Sprint Template" vault="MyVault"

# 靜默建立（不開啟視窗）
obsidian create name="快速記錄" content="待整理的想法" --silent vault="MyVault"
```

**常見錯誤（會靜默建立 `Untitled.md` 而非報錯，務必事後驗證）：**

- 標題參數是 `name=`，不是 `path=` 或直接把標題當第一個位置參數傳入。用 `path=` 指定的是資料夾（見上方「指定資料夾」範例），單獨使用 `path="資料夾/檔名.md"` 而不搭配 `name=` 不會被當成標題，CLI 會退回預設檔名 `Untitled.md` 且不報錯、exit code 仍為成功。
- 多行 / 含中文的內容不要用 `content="$(cat 檔案)"` 這種 shell 命令替換直接塞進單一參數——反引號、換行、引號在 shell 層轉義容易失敗或被截斷，導致實際送進 CLI 的內容和預期不同，但指令仍會「成功」建立一個檔案（可能是空的或內容錯亂），不會出現錯誤訊息。長內容建議先用 `content="第一段\n第二段"` 的方式手動組出單行字串（`\n` 由 CLI 自己還原成換行），或改用 `append` 分段寫入，避免一次性 shell 插值。
- **建立/寫入後一定要 `read` 回來驗證標題、路徑、內容是否符合預期**，不要只看 exit code 或「Created: ...」這類訊息就判斷成功——`Created: Untitled.md` 本身就是「操作『成功』但結果是錯的」的訊號，看到非預期檔名要立刻停下確認，不要接著重試同一種寫法。

## 新增 / 更新內容

```bash
# 在筆記末尾附加
obsidian append file="今日待辦" content="- [ ] 新增的任務" vault="MyVault"

# 在筆記開頭插入
obsidian prepend file="Inbox" content="## 新段落\n\n" vault="MyVault"
```

## 刪除筆記（破壞性操作）

刪除前必須完成兩件事，缺一不可：

1. 向使用者明確確認要刪除的檔案與 vault
2. 通過守門檢查：

   ```bash
   python "<skill 目錄>/scripts/check_access.py" --vault "MyVault" --operation delete --confirmed
   ```

```bash
# 一般刪除（移至 Obsidian 垃圾桶，可復原）
obsidian delete path="Inbox/廢棄草稿.md" vault="MyVault"
```

`delete --permanent` 不可逆，永久禁用；守門腳本對此一律回傳 exit 2。

## 管理 Vault

列出 vault 內容用下方的 `obsidian files` / `folders`；CLI 不可用時改用 agent 內建的
Glob／Read。**不要用 `Get-ChildItem`、`ls`、`dir`**——Windows 主控台預設非 UTF-8，
中文檔名會變成亂碼而讀不出實際內容。

```bash
# 列出機器上所有 vault（初始化白名單前先查詢）
obsidian vaults

# 列出 vault 中的所有檔案
obsidian files vault="MyVault"

# 以樹狀顯示資料夾結構
obsidian folders format=tree vault="MyVault"
```

## 執行 Obsidian 指令

```bash
# 列出所有可執行指令
obsidian commands

# 執行特定指令（透過 URI）
# 格式：obsidian://advanced-uri?vault=VaultName&commandid=command-id
```

## 自我更新機制

遇到不熟悉的指令語法或行為時，以官方文件為準，不要依賴可能過時的記憶：

| 資源             | 網址                                                       |
| ---------------- | ---------------------------------------------------------- |
| CLI 完整指令索引 | `https://help.obsidian.md/cli`                             |
| URI Scheme 文件  | `https://help.obsidian.md/Extending+Obsidian/Obsidian+URI` |
| 版本更新記錄     | `https://obsidian.md/changelog/`                           |
| 社群討論         | `https://forum.obsidian.md`                                |

用 WebFetch 抓取對應文件確認語法；若官方文件與 `cli-commands.md` 有差異，以官方文件為準，並順手更新 `cli-commands.md`。

# Obsidian CLI 指令速查表

> 適用版本：Obsidian v1.12.4+（2026-02-27 正式發布原生 CLI）
> 官方文件：https://help.obsidian.md/cli
> URI Scheme 文件：https://help.obsidian.md/Extending+Obsidian/Obsidian+URI

---

## 重要前提

- **CLI 需要 Obsidian app 保持開啟**，關閉後所有 CLI 指令失效
- 參數格式：`key=value`（無破折號）
- 有空格的值需要引號：`name="My Note"`
- 布林旗標使用雙破折號：`--silent`、`--overwrite`

---

## 目錄

1. [一般指令](#一般指令)
2. [檔案與資料夾操作](#檔案與資料夾操作)
3. [搜尋](#搜尋)
4. [Daily Notes](#daily-notes)
5. [屬性（Frontmatter）](#屬性frontmatter)
6. [標籤、連結、反向連結](#標籤連結反向連結)
7. [任務](#任務)
8. [Vault 管理](#vault-管理)
9. [Obsidian URI Scheme](#obsidian-uri-scheme)
10. [安全限制（禁用指令）](#安全限制禁用指令)

---

## 一般指令

```bash
obsidian              # 啟動 TUI 互動模式（無引數時）
obsidian version      # 顯示 CLI 版本
obsidian help         # 列出所有可用指令
obsidian reload       # 重新載入 Obsidian
obsidian restart      # 重啟 Obsidian
```

---

## 檔案與資料夾操作

### 列出檔案

```bash
obsidian files                                    # 列出 active vault 所有檔案
obsidian files vault="MyVault"                    # 指定 vault
obsidian files folder="Projects/Active"           # 特定資料夾下的檔案
obsidian files ext=md format=json                 # JSON 格式的 markdown 檔案清單
obsidian files total                              # 統計筆記數量
obsidian folders                                  # 列出所有資料夾
obsidian folders format=tree                      # 樹狀顯示資料夾結構
```

### 讀取筆記

```bash
obsidian read file="筆記名稱"                      # 用名稱讀（wikilink 解析）
obsidian read path="Projects/筆記.md"             # 用確切路徑讀
obsidian read file="筆記名稱" vault="MyVault"     # 指定 vault
```

### 建立筆記

```bash
obsidian create name="新筆記"                                      # 基本建立
obsidian create name="筆記" content="# 標題\n\n內容"              # 帶內容
obsidian create name="筆記" path="Projects/"                       # 指定資料夾
obsidian create name="筆記" template="Sprint Template"             # 套用模板
obsidian create name="筆記" --silent                               # 靜默建立（不開啟）
obsidian create name="筆記" content="新內容" --overwrite           # 覆蓋現有
```

### 新增內容

```bash
obsidian append file="筆記" content="新增的段落"                   # 在末尾附加
obsidian prepend file="筆記" content="插入到最前面"               # 在開頭插入
obsidian append file="筆記" content="行內容" --inline             # 附加（無尾隨換行）
```

### 移動與刪除

```bash
obsidian move file="草稿" to="Archive/2026/"                       # 移動（自動更新內部連結）
obsidian delete file="舊筆記"                                       # 移至 Obsidian 垃圾桶
```

---

## 搜尋

```bash
obsidian search query="關鍵字"                                     # 全文搜尋
obsidian search query="關鍵字" vault="MyVault"                    # 指定 vault
obsidian search query="關鍵字" limit=20 format=json               # JSON 格式，限制數量
obsidian search query="[tag:project]"                              # 標籤搜尋
obsidian search query="[tag:project] [tag:active]"                 # 多標籤
obsidian search query="[status:active]"                            # 屬性搜尋
obsidian search query="[priority:>3]"                              # 數值比較
obsidian search:context                                            # 帶上下文的搜尋
obsidian search:open query="[tag:review]"                          # 在 Obsidian 中開啟搜尋結果
```

**輸出格式選項**：`json`、`csv`、`md`、`paths`、`yaml`、`tree`、`tsv`

---

## Daily Notes

```bash
obsidian daily                                     # 開啟今天的 daily note（不存在則建立）
obsidian daily:read                                # 讀取今天的內容
obsidian daily:read --copy                         # 複製到剪貼簿
obsidian daily:append content="- [ ] 新任務"      # 在今天的 daily note 附加
obsidian daily:prepend content="## 早晨\n\n"      # 在今天的 daily note 開頭插入
obsidian daily:open date=2026-02-15               # 開啟指定日期
obsidian daily:path                               # 取得今天 daily note 的路徑
```

---

## 屬性（Frontmatter）

```bash
obsidian properties file="Project Alpha"                           # 讀取所有屬性
obsidian properties:set file="草稿" status=active                 # 設定文字屬性
obsidian properties:set file="文章" published=2026-02-28 type=date  # 日期屬性
obsidian properties:set file="影片" tags="pkm,obsidian" type=tags   # 標籤陣列
obsidian properties:remove file="草稿" key=draft                   # 移除屬性
```

**支援的屬性類型**：`text`、`list`、`number`、`checkbox`、`date`、`tags`

---

## 標籤、連結、反向連結

```bash
obsidian tags                                      # 列出 vault 所有標籤
obsidian tags sort=count                           # 按使用頻率排序
obsidian tag tagname=pkm                           # 找出所有含 #pkm 的筆記
obsidian tags:rename old=meeting new=meetings      # 重新命名標籤（影響整個 vault）
obsidian links file="筆記"                         # 這個筆記的對外連結
obsidian backlinks file="筆記"                     # 指向這個筆記的反向連結
obsidian unresolved                               # 找出所有失效的 [[連結]]
obsidian orphans                                  # 找出沒有任何連結的孤立筆記
```

---

## 任務

```bash
obsidian tasks                                     # 列出 vault 所有任務
obsidian tasks format=json                         # JSON 格式
obsidian task:create content="撰寫新聞稿"          # 建立任務
obsidian task:create content="客戶電話準備" tags="work,urgent"
obsidian task:complete task=task-id               # 完成任務
```

---

## Vault 管理

```bash
obsidian vaults                                   # 列出所有已知 vault
obsidian vault                                    # 目前 active vault 的資訊
obsidian vault:open                               # 開啟某個 vault
```

---

## Obsidian URI Scheme

不需要 CLI，透過 URI 也可以觸發 Obsidian 操作（適合外部應用程式整合）。

### 基本格式

```
obsidian://<action>?<參數>
```

參數需 URL Encode，空格 → `%20`，`/` → `%2F`

### 開啟 vault 或檔案

```
obsidian://open?vault=MyVault
obsidian://open?vault=MyVault&file=Folder%2FNote
```

### 搜尋

```
obsidian://search?vault=MyVault&query=tag%3A%23todo
```

### 建立新筆記

```
obsidian://new?vault=MyVault&file=New%20Note&content=Hello%20World
obsidian://new?vault=MyVault&file=New%20Note&content=Hello&append=true&silent=true
```

---

## 安全限制（禁用指令）

以下指令在此 skill 中**禁止使用**：

| 指令 | 原因 |
|------|------|
| `obsidian eval` | 可執行任意 JavaScript，具高風險 |
| `obsidian delete --permanent` | 不可逆，可能導致資料遺失 |
| `obsidian dev:*` 系列 | 開發用指令，非一般使用情境 |

---

## TUI 互動模式按鍵

執行 `obsidian`（無引數）進入 TUI 模式：

| 按鍵 | 功能 |
|------|------|
| `↑ / ↓` | 瀏覽檔案/資料夾 |
| `Enter` | 在 Obsidian 開啟選取的筆記 |
| `/` | 聚焦搜尋列（檔名過濾） |
| `Esc` | 清除搜尋 |
| `n` | 新增筆記 |
| `d` | 刪除選取的檔案（會確認） |
| `r` | 重新命名 |
| `q` | 離開 TUI 模式 |

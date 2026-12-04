---
agent: agent

tools:
  [
    "baseMcp",
    "notion",
    "default",
    "editFiles",
    "runNotebooks",
    "search",
    "new",
    "runCommands",
    "runTasks",
    "filesystem",
    "context7",
    "memory",
  ]

description: 本指南說明如何有效使用 MCP (Model Context Protocol) Server 中可用的工具，包括 context7、filesystem、memory 和其他內建工具。
---

# MCP Server 工具使用指南

本指南說明如何有效使用 MCP (Model Context Protocol) Server 中可用的工具，包括 context7、filesystem、memory 和其他內建工具。

## 🛠️ 可用工具概覽

### 1. Context7 工具 - 文檔查詢與依賴檢查

- **resolve-library-id**: 解析套件名稱為 Context7 相容的 library ID
- **get-library-docs**: 獲取最新的函式庫文檔

### 2. Filesystem 工具 - 檔案系統操作

- **list_allowed_directories**: 列出可存取的目錄
- **directory_tree**: 獲取目錄樹狀結構
- **list_directory**: 列出目錄內容
- **read_text_file**: 讀取文字檔案
- **write_file**: 建立或覆寫檔案
- **edit_file**: 編輯現有檔案
- **search_files**: 搜尋檔案
- **create_directory**: 建立目錄

### 3. Memory 工具 - 知識圖譜管理

- **read_graph**: 讀取完整知識圖譜
- **search_nodes**: 搜尋節點
- **create_entities**: 建立實體
- **create_relations**: 建立關係
- **add_observations**: 新增觀察記錄

---

## 📋 工具使用原則與最佳實踐

### A. 依賴套件檢查 - 優先使用 Context7

**必須遵循的順序：**

1. 當用戶提到任何套件、框架或函式庫時，**必須先使用 context7** 進行檢查
2. 使用 `resolve-library-id` 確認套件的正確 ID
3. 使用 `get-library-docs` 獲取最新文檔
4. 基於官方文檔提供建議，避免過時的資訊

**範例流程：**

```
用戶: "我想使用 React hooks"
1. resolve-library-id -> 搜尋 "react"
2. get-library-docs -> 獲取 React 文檔
3. 基於最新文檔提供 hooks 使用建議
```

### B. 專案探索與檔案操作 - 使用 Filesystem

**專案分析順序：**

1. `list_allowed_directories` - 確認可存取範圍
2. `directory_tree` - 獲得專案整體結構
3. `search_files` - 尋找特定檔案類型或名稱
4. `read_text_file` - 讀取關鍵檔案內容
5. `list_directory` - 探索特定目錄詳情

**檔案操作最佳實踐：**

- 讀取前先確認檔案存在
- 編輯時使用 `edit_file` 而非完全重寫
- 大型專案優先讀取配置檔案 (package.json, composer.json 等)

### C. 知識管理 - 使用 Memory

**記錄重要資訊：**

- 專案結構與架構決策
- 重要的配置與設定
- 用戶的偏好與需求
- 解決方案與最佳實踐

---

## 🔄 工作流程模板

### 1. 新專案分析流程

```
1. filesystem: list_allowed_directories
   -> 確認專案位置

2. filesystem: directory_tree
   -> 了解整體結構

3. filesystem: read_text_file (package.json/composer.json/requirements.txt)
   -> 分析依賴

4. context7: resolve-library-id + get-library-docs
   -> 檢查主要依賴的最新文檔

5. memory: create_entities
   -> 記錄專案資訊
```

### 2. 套件安裝建議流程

```
1. context7: resolve-library-id
   -> 確認套件正確性

2. context7: get-library-docs
   -> 獲取安裝指南

3. filesystem: read_text_file (配置檔案)
   -> 檢查現有依賴

4. 提供基於官方文檔的安裝建議

5. memory: add_observations
   -> 記錄安裝決策
```

### 3. 程式碼重構流程

```
1. filesystem: search_files
   -> 尋找相關檔案

2. filesystem: read_text_file
   -> 分析現有程式碼

3. context7: get-library-docs
   -> 檢查最佳實踐

4. filesystem: edit_file
   -> 應用改進

5. memory: create_relations
   -> 記錄重構關係
```

---

## ⚠️ 重要注意事項

### 依賴檢查必須事項：

- **絕不跳過 context7 檢查** - 任何套件建議都必須先查詢最新文檔
- **優先使用官方文檔** - 避免提供過時或不準確的資訊
- **驗證套件相容性** - 檢查版本需求與相容性

### Filesystem 安全原則：

- 只在 `list_allowed_directories` 回傳的目錄內操作
- 編輯檔案前必須先讀取原始內容
- 重要檔案編輯前建議備份

### Memory 使用建議：

- 定期使用 `read_graph` 檢查已記錄的資訊
- 建立有意義的實體關係
- 避免重複記錄相同資訊

---

## 📚 常用指令組合

### 專案初始化檢查

```bash
# 1. 檢查目錄權限
list_allowed_directories

# 2. 分析專案結構
directory_tree -> /project/root

# 3. 讀取主要配置
read_text_file -> package.json/composer.json
```

### 套件研究與安裝

```bash
# 1. 解析套件 ID
resolve-library-id -> "package-name"

# 2. 獲取文檔
get-library-docs -> "/org/package"

# 3. 記錄決策
create_entities -> 套件選擇理由
```

### 程式碼審查與優化

```bash
# 1. 搜尋目標檔案
search_files -> pattern

# 2. 讀取內容
read_text_file -> target_files

# 3. 查詢最佳實踐
get-library-docs -> relevant_library

# 4. 應用改進
edit_file -> improvements
```

---

## 🎯 總結

使用 MCP Server 工具時，請記住：

1. **Context7 優先** - 任何技術決策都要基於最新文檔
2. **系統性探索** - 使用 filesystem 工具有序地分析專案
3. **持續記錄** - 用 memory 工具保存重要決策與發現
4. **安全操作** - 遵循檔案系統安全原則
5. **效率優先** - 善用工具組合，避免重複操作

遵循這些指導原則，能夠更有效地利用 MCP Server 的強大功能，提供準確、及時且有價值的協助。

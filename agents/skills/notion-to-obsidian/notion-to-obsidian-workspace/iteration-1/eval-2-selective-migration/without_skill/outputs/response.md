# Notion 匯出選擇性遷移至 Obsidian - 遷移腳本

## 概述

這個 Python 腳本能從 Notion 匯出的目錄中**只選擇技術文件**遷移到 Obsidian vault，跳過任務追蹤類的頁面（kanban、待辦清單等），並自動整理圖片到各分類目錄的 `assets/` 資料夾。

## 產出檔案

| 檔案 | 說明 |
|------|------|
| `notion_to_obsidian.py` | 主要遷移腳本（純 Python，無需額外套件） |
| `config_example.json` | 設定檔範例，可自訂分類關鍵字與行為 |

## 核心功能

### 1. 智慧分類引擎
腳本使用**雙關鍵字比對策略**來辨識文件類型：

- **技術文件關鍵字**：architecture, api, spec, 架構, 規格, 設計, 系統... 等
- **任務追蹤關鍵字**：kanban, sprint, todo, 待辦, 看板, 任務, 會議... 等

分類邏輯：
1. 白名單/黑名單路徑優先
2. CSV 檔案自動歸為任務資料庫
3. 比對路徑 + 檔名 + 內容前 2000 字
4. 計算兩類關鍵字命中數，多者勝出
5. 無法判定的預設排除（安全策略）

### 2. 圖片整理
- 自動掃描每個文件同級目錄及子目錄的圖片
- 集中到該分類目錄下的 `assets/` 資料夾
- **SHA256 去重**：相同圖片不會複製多次
- 自動修正 Markdown 中的圖片路徑

### 3. Markdown 轉換
- Notion 內部連結 → Obsidian `[[wiki link]]`
- Notion callout 區塊 → Obsidian callout 語法
- HTML `<img>` 標籤 → Markdown 圖片語法
- 清理 Notion UUID 後綴（例如 `API Reference 8a3b2c1d...` → `API Reference`）
- 移除 Notion 匯出殘留的空 property table

### 4. 衝突處理
支援三種策略：
- `rename`（預設）：自動加上 `_1`, `_2` 後綴
- `skip`：跳過已存在的檔案
- `overwrite`：直接覆蓋

## 使用方式

```bash
# 基本遷移
python notion_to_obsidian.py ./notion-export ./obsidian-vault

# 預覽模式（不實際寫入，先看會發生什麼）
python notion_to_obsidian.py ./notion-export ./obsidian-vault --dry-run

# 使用自訂設定檔
python notion_to_obsidian.py ./notion-export ./obsidian-vault --config config_example.json

# 詳細輸出 + 覆蓋衝突檔案
python notion_to_obsidian.py ./notion-export ./obsidian-vault -v --conflict overwrite
```

## 遷移後的目錄結構範例

```
obsidian-vault/
├── Architecture/
│   ├── assets/
│   │   ├── system-overview.png
│   │   └── sequence-diagram.svg
│   ├── System Architecture.md
│   └── Database Schema.md
├── API/
│   ├── assets/
│   │   └── api-flow.png
│   ├── REST API Specification.md
│   └── Authentication Guide.md
├── Design/
│   ├── assets/
│   │   └── wireframe.png
│   └── Technical Design Document.md
└── _migration_report.json
```

## 設定檔說明

`config_example.json` 中可調整的選項：

| 欄位 | 型別 | 說明 |
|------|------|------|
| `tech_keywords` | `string[]` | 技術文件辨識關鍵字 |
| `task_keywords` | `string[]` | 任務追蹤辨識關鍵字 |
| `include_paths` | `string[]` | 白名單路徑 regex（強制遷移） |
| `exclude_paths` | `string[]` | 黑名單路徑 regex（強制排除） |
| `assets_dir_name` | `string` | 圖片資料夾名稱（預設 `assets`） |
| `strip_uuid` | `bool` | 是否移除 Notion UUID 後綴 |
| `conflict_strategy` | `string` | 衝突策略：skip / overwrite / rename |

## 設計決策

1. **純 Python 實作**：不依賴第三方套件（YAML 設定檔為選用，需 `pyyaml`）
2. **安全優先**：預設 dry-run 建議、ambiguous 文件預設排除、rename 策略避免覆蓋
3. **效能考量**：分類時只讀取前 2000 字、圖片用 hash 去重避免重複複製
4. **可擴充**：關鍵字可透過設定檔自訂，白黑名單支援 regex

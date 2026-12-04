# 找到遺漏 UUID 並補上去的完整指南

## 問題診斷結果

我掃描了 `客服系統文檔/` 目錄下所有已遷移的 `.md` 檔案，找到了 **2 個未轉換的 Markdown 連結**，都在 `00_總覽/系統總覽.md` 中：

### 未轉換的連結

| 行號 | 原始連結 | 解碼後路徑 | 遺漏的 UUID |
|------|---------|-----------|-------------|
| 19 | `[規劃中/待開發項目](規劃中%20待開發項目%2012245a364e4b8058b5d0c09a1c98f1d2.md)` | `規劃中 待開發項目 12245a364e4b8058b5d0c09a1c98f1d2.md` | `12245a364e4b8058b5d0c09a1c98f1d2` |
| 581 | `[客服商業版購物車界面/交易界面](%E4%BB%BB%E5%8B%99...31e45a364e4b809f9e0cd375f558f8b0.md)` | `任務清單/需求/客服商業版購物車界面 交易界面 31e45a364e4b809f9e0cd375f558f8b0.md` | `31e45a364e4b809f9e0cd375f558f8b0` |

---

## 根本原因分析

這兩個連結**沒有被轉換**的原因確實是你懷疑的：**UUID 不在 `FILE_MAPPING` 裡面**。

但更深入來看，根據 `MIGRATION_REPORT.md` 的記錄，這兩個連結指向的是**被刻意排除的內容**：

| UUID | 指向的 Notion 頁面 | 排除原因 |
|------|-------------------|---------|
| `12245a364e4b8058b5d0c09a1c98f1d2` | 規劃中/待開發項目 | **任務相關頁面** — 遷移計畫明確排除 |
| `31e45a364e4b809f9e0cd375f558f8b0` | 任務清單/需求/客服商業版購物車界面 交易界面 | **任務清單子頁面** — 遷移計畫明確排除 |

這不是 bug，是**設計行為** — 腳本的 `replace_links()` 函數在找不到 UUID 映射時，會保留原始格式（第 193-194 行）：

```python
# 未映射的本地連結，保留原格式
return match.group(0)
```

---

## 你該怎麼處理

根據你的需求，有三種處理方式：

### 方案 A：這些頁面確實不需要遷移（推薦）

如果「規劃中/待開發項目」和「任務清單」確實是你不想遷移的內容，那 UUID 沒在 `FILE_MAPPING` 是正確的。你只需要**清理這些殘留連結**，避免在 Obsidian 中出現斷裂連結：

在 `00_總覽/系統總覽.md` 中：
- **第 19 行**：刪除整行，或改成純文字 `規劃中/待開發項目（已排除）`
- **第 581 行**：刪除整行，或改成純文字 `客服商業版購物車界面/交易界面（已排除）`

### 方案 B：這些頁面其實需要遷移

如果你改變主意，想把這些頁面也遷移過來，需要：

**步驟 1** — 確認源文件存在：
```
客服系統/規劃中 待開發項目 12245a364e4b8058b5d0c09a1c98f1d2.md
客服系統/任務清單/需求/客服商業版購物車界面 交易界面 31e45a364e4b809f9e0cd375f558f8b0.md
```

**步驟 2** — 在 `migrate_notion_to_obsidian.py` 的 `FILE_MAPPING` 中補上：
```python
FILE_MAPPING: dict[str, str] = {
    # ... 現有映射 ...
    "12245a364e4b8058b5d0c09a1c98f1d2": "05_其他/待開發項目.md",  # 或你想放的位置
    "31e45a364e4b809f9e0cd375f558f8b0": "05_其他/購物車交易界面.md",
}
```

**步驟 3** — 在 `SOURCE_FILES` 中補上對應的源文件路徑：
```python
SOURCE_FILES: dict[str, Path] = {
    # ... 現有映射 ...
    "12245a364e4b8058b5d0c09a1c98f1d2": SRC_DIR / "規劃中 待開發項目 12245a364e4b8058b5d0c09a1c98f1d2.md",
    "31e45a364e4b809f9e0cd375f558f8b0": SRC_DIR / "任務清單" / "需求" / "客服商業版購物車界面 交易界面 31e45a364e4b809f9e0cd375f558f8b0.md",
}
```

**步驟 4** — 重新執行遷移腳本。

### 方案 C：未來如何系統性找到遺漏的 UUID

如果你擔心還有其他遺漏（目前掃描結果只有這 2 個），可以用以下方法快速排查：

**方法 1 — 掃描輸出目錄中殘留的 Markdown 連結**（最直接）：

用 grep 搜尋所有包含 32 字元 hex UUID 的 Markdown 連結：
```bash
# 在客服系統文檔/ 目錄下搜尋
grep -rn "\]\([^)]*[a-f0-9]\{32\}[^)]*\.md\)" 客服系統文檔/
```
任何出現在搜尋結果中的連結，都是 UUID 沒被映射到的。

**方法 2 — 比對源目錄所有 UUID vs FILE_MAPPING**（更全面）：

寫一個小腳本掃描 Notion 匯出目錄中所有 `.md` 檔名的 UUID，然後和 `FILE_MAPPING` 做差集：

```python
import re
from pathlib import Path

SRC_DIR = Path(r"D:\ching\文件資料\雲端文件資料\專案資料\客服系統\客服系統")
UUID_PATTERN = re.compile(r"[a-f0-9]{32}")

# 收集源目錄中所有 UUID
source_uuids = {}
for md_file in SRC_DIR.rglob("*.md"):
    match = UUID_PATTERN.search(md_file.stem)
    if match:
        source_uuids[match.group(0)] = md_file

# 和 FILE_MAPPING 比對
from migrate_notion_to_obsidian import FILE_MAPPING
missing = {uuid: path for uuid, path in source_uuids.items() if uuid not in FILE_MAPPING}

print(f"源目錄共 {len(source_uuids)} 個 UUID")
print(f"FILE_MAPPING 有 {len(FILE_MAPPING)} 個 UUID")
print(f"遺漏 {len(missing)} 個 UUID:")
for uuid, path in missing.items():
    print(f"  {uuid} -> {path.name}")
```

**方法 3 — 在腳本中加入自動偵測**（預防性）：

在 `replace_links()` 中加入 logging，記錄所有未映射的 UUID：

```python
# 在 _replace_link 函數中，第 193 行之前加入：
import logging
logging.warning(f"未映射的 UUID: {uuid} (來自連結: {decoded_path})")
```

---

## 總結

| 項目 | 結果 |
|------|------|
| 遺漏的 UUID 數量 | **2 個** |
| 遺漏原因 | 這些頁面是**被刻意排除**的任務相關內容，不是意外遺漏 |
| 影響範圍 | 僅 `00_總覽/系統總覽.md` 中的 2 個連結 |
| 其他頁面 | **全部正確** — 共 30 個 `[[]]` wiki link 都已正確轉換 |
| 建議 | 用方案 A 清理殘留連結即可；如果未來新增頁面，用方法 2 的差集腳本排查 |

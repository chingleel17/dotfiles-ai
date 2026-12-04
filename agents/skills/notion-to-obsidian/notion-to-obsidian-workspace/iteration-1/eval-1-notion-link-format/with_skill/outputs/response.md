# Notion → Obsidian 遷移規劃

你的情境很典型：Notion 匯出的 Markdown 檔名帶 UUID、內部連結用 URL 編碼，要轉成 Obsidian 的 Wiki Link 格式。以下是完整的規劃與步驟。

---

## 一、先搞清楚 Notion 匯出的格式特性

### 檔名格式
Notion 匯出的每個 `.md` 檔名末尾都會附一串 **32 字元的十六進位 UUID**，用空格隔開：

```
系統架構 3d9a4795266742a8b6085ac58b140801.md
功能說明 a1b2c3d4e5f6789012345678901234ab.md
```

### 連結格式
檔案內的連結使用 **URL 編碼的相對路徑**：

```markdown
[功能說明](%E7%B3%BB%E7%B5%B1%E6%9E%B6%E6%A7%8B%20abc123def456789012345678901234567890.md)
```

URL 解碼後其實是：
```markdown
[功能說明](系統架構 abc123def456789012345678901234567890.md)
```

### Obsidian 目標格式
Obsidian 用 **Wiki Link**，不需要路徑也不需要 `.md` 後綴：

```markdown
[[系統架構]]
```

---

## 二、遷移步驟規劃

### 步驟 1：掃描匯出目錄

先把匯出的資料夾結構整理出來，我需要知道：

1. **主目錄路徑**（例如 `D:\NotionExport\專案Wiki`）
2. **有哪些 .md 文件**（約 15 個）
3. **有沒有子目錄**（Notion 匯出可能有巢狀目錄，也可能有圖片子目錄）
4. **有沒有圖片**（如果有，通常在同名的子目錄中）

> 請你把匯出目錄的路徑告訴我，我可以直接幫你掃描。

### 步驟 2：建立檔案映射表（FILE_MAPPING）

核心概念：**用 UUID 做唯一識別**，因為連結目標就是靠 UUID 對應的。

例如：

| UUID（32 字元） | 原始檔名 | 目標名稱（去掉 UUID） |
|---|---|---|
| `3d9a4795266742a8b6085ac58b140801` | 系統架構 3d9a...01.md | 系統架構 |
| `a1b2c3d4e5f6789012345678901234ab` | 功能說明 a1b2...ab.md | 功能說明 |

### 步驟 3：轉換連結格式

轉換邏輯：

```
原始：[顯示文字](%E7%B3%BB%E7%B5%B1%E6%9E%B6%E6%A7%8B%20<UUID>.md)
  ↓ URL decode
中間：[顯示文字](系統架構 <UUID>.md)
  ↓ 提取 UUID → 查映射表 → 取得目標名稱
結果：[[系統架構]]
      或 [[系統架構|顯示文字]]（如果顯示文字跟頁面名不同）
```

### 步驟 4：處理圖片（如果有）

- 把所有圖片統一搬到 `assets/` 子目錄
- 圖片連結從 `![alt](%E5%9C%96%E7%89%87%E7%9B%AE%E9%8C%84/screenshot.png)` 改為 `![alt](assets/screenshot.png)`

### 步驟 5：排除不需要的頁面

以下類型通常不需遷移：
- Notion Database/Table/Kanban 的 view 頁面
- CSV 匯出檔案
- 純任務/待辦清單頁面

### 步驟 6：重新命名檔案

把檔名的 UUID 尾巴去掉：
```
系統架構 3d9a4795266742a8b6085ac58b140801.md  →  系統架構.md
```

---

## 三、自動化腳本（Python）

整個過程可以用一個 Python 腳本自動完成，核心邏輯如下：

```python
import re
import shutil
from pathlib import Path
from urllib.parse import unquote

# === 設定 ===
SOURCE_DIR = Path(r"D:\NotionExport\專案Wiki")  # 改成你的匯出目錄
TARGET_DIR = Path(r"D:\ObsidianVault\專案Wiki")  # 改成你的目標 vault 目錄
ASSETS_DIR = TARGET_DIR / "assets"

# === 步驟 1：掃描並建立 UUID 映射 ===
UUID_PATTERN = re.compile(r'^(.+?)\s+([0-9a-f]{32})$')
FILE_MAPPING = {}  # uuid -> clean_name（不含 .md）

for md_file in SOURCE_DIR.rglob("*.md"):
    stem = md_file.stem  # 檔名不含 .md
    match = UUID_PATTERN.match(stem)
    if match:
        clean_name = match.group(1).strip()
        uuid = match.group(2)
        FILE_MAPPING[uuid] = clean_name

print(f"找到 {len(FILE_MAPPING)} 個頁面映射")

# === 步驟 2：連結轉換函式 ===
LINK_PATTERN = re.compile(r'\[([^\]]+)\]\(([^)]+)\)')

def convert_links(content):
    def replace_link(m):
        display_text = m.group(1)
        raw_target = unquote(m.group(2))  # URL 解碼

        # 外部連結保持不變
        if raw_target.startswith(('http://', 'https://', '#')):
            return m.group(0)

        # 圖片連結另外處理（由 convert_images 負責）
        # 這裡只處理 .md 連結
        if not raw_target.endswith('.md'):
            return m.group(0)

        # 從路徑中提取 UUID
        target_stem = Path(raw_target).stem
        target_match = UUID_PATTERN.match(target_stem)
        if target_match:
            uuid = target_match.group(2)
            if uuid in FILE_MAPPING:
                target_name = FILE_MAPPING[uuid]
                # 如果顯示文字跟目標名相同，用簡潔格式
                if display_text == target_name:
                    return f'[[{target_name}]]'
                else:
                    return f'[[{target_name}|{display_text}]]'

        return m.group(0)  # 無法匹配的保持原樣

    return LINK_PATTERN.sub(replace_link, content)

# === 步驟 3：圖片連結轉換 ===
IMAGE_PATTERN = re.compile(r'!\[([^\]]*)\]\(([^)]+)\)')

def convert_images(content, source_file):
    def replace_image(m):
        alt_text = m.group(1)
        raw_path = unquote(m.group(2))

        if raw_path.startswith(('http://', 'https://')):
            return m.group(0)  # 外部圖片保持不變

        # 計算圖片原始絕對路徑
        img_source = (source_file.parent / raw_path).resolve()
        if img_source.exists():
            img_dest = ASSETS_DIR / img_source.name
            shutil.copy2(img_source, img_dest)
            return f'![{alt_text}](assets/{img_source.name})'

        return m.group(0)

    return IMAGE_PATTERN.sub(replace_image, content)

# === 步驟 4：執行遷移 ===
TARGET_DIR.mkdir(parents=True, exist_ok=True)
ASSETS_DIR.mkdir(parents=True, exist_ok=True)

converted_count = 0
for md_file in SOURCE_DIR.rglob("*.md"):
    stem = md_file.stem
    match = UUID_PATTERN.match(stem)
    if not match:
        continue

    clean_name = match.group(1).strip()
    content = md_file.read_text(encoding='utf-8')

    # 轉換連結
    content = convert_links(content)
    content = convert_images(content, md_file)

    # 寫入目標
    target_file = TARGET_DIR / f"{clean_name}.md"
    target_file.write_text(content, encoding='utf-8')
    converted_count += 1
    print(f"  [OK] {clean_name}")

print(f"\n完成！共轉換 {converted_count} 個檔案")
```

---

## 四、驗證清單

遷移完成後請檢查：

- [ ] **Wiki 連結格式**：搜尋 `[[` 確認連結都已轉換，不應再有 `](` 格式的內部連結
- [ ] **無殘留 UUID**：檔名不應再有 32 字元的 hex 尾巴
- [ ] **圖片可顯示**：在 Obsidian 中開啟頁面，確認圖片正常載入
- [ ] **外部連結保留**：`http://` 和 `https://` 開頭的連結不應被改動
- [ ] **數量核對**：轉換的檔案數量與預期一致（約 15 個，扣除排除項）
- [ ] **無壞連結**：在 Obsidian 中用「未解析的連結」功能檢查是否有斷連

---

## 下一步

請提供你的 **Notion 匯出目錄路徑**，我就可以：

1. 掃描目錄結構
2. 列出所有 .md 檔案和它們的 UUID
3. 確認哪些需要排除
4. 生成針對你實際檔案的遷移腳本
5. 執行並驗證結果

你準備好了就把路徑貼過來吧！

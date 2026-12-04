---
name: notion-to-obsidian
description: >
  將 Notion 匯出的 Markdown 文件遷移至 Obsidian vault 格式，包含連結轉換、圖片路徑修正、目錄結構整理。
  當使用者提到「把 Notion 匯出轉成 Obsidian」、「Notion 遷移」、「把 Notion 文件整理到 vault」、「notion export 有連結問題」、
  「obsidian wiki link」、「把 .md 文件整理到 Obsidian 中」、「幫我整理 Notion 匯出的資料」等，務必使用此技能。
  即使使用者只說「整理匯出的文件」或「連結都壞了」，只要語境涉及 Notion 或 Obsidian，都應優先觸發此技能。
---

# Notion → Obsidian 遷移技能

此技能引導你完成從 Notion 匯出到 Obsidian vault 的完整遷移流程。重點是：**Notion 匯出的 Markdown 中連結與圖片路徑都是 URL 編碼的相對路徑，必須轉換為 Obsidian 的 Wiki 連結格式。**

---

## 背景知識：Notion 匯出的格式特性

Notion 匯出 Markdown 時有以下特點，了解這些才能做出正確的轉換：

### 連結格式
```
Notion 原始：[功能名](../%E5%AE%A2%E6%9C%8D%E7%B3%BB%E7%B5%B1%203d9a4795266742a8b6085ac58b140801.md)
URL 解碼後：[功能名](../客服系統 3d9a4795266742a8b6085ac58b140801.md)
```
- 路徑使用 URL 編碼（%XX 格式）
- 每個頁面的檔名末尾附有 **32 字元的十六進位 UUID**（以空格分隔）
- UUID 是識別頁面的唯一依據，不依賴中文名稱（中文名可能被改動）

Obsidian 目標格式：
```
[[目錄/頁面名]]  ← Wiki 連結，不含 .md 後綴
```

### 圖片格式
```
Notion 原始：![alt](%E5%B7%A5%E4%BD%9C%E8%87%BA%E5%8A%9F%E8%83%BD/screenshot.png)
URL 解碼後：![alt](工作臺功能/screenshot.png)
```
Obsidian 目標格式：
```
![alt](assets/screenshot.png)  ← 統一放到 assets/ 子目錄
```

### 排除項目
- 任務/待辦清單頁面（Notion database view、kanban 板等）不應遷移
- CSV 匯出檔案不需處理

---

## 完整遷移流程

### 階段一：分析匯出目錄

1. 用 `ls` 或 `read` 工具掃描 Notion 匯出目錄，了解：
   - 有哪些 `.md` 文件？
   - 哪些是子目錄（對應 Notion 的子頁面集合）？
   - 有哪些圖片目錄（通常是與 `.md` 同名的資料夾）？

2. 識別並**排除**不需遷移的頁面：
   - 含有 checkbox 任務列表為主的頁面
   - Database/Table/Kanban 頁面
   - 使用者明確說不要的類別（詢問確認）

3. 找出每個 `.md` 文件的 UUID（路徑末尾的 32 字元 hex）

### 階段二：規劃目標結構

與使用者確認：
- 目標 vault 目錄在哪裡？
- 希望如何組織子目錄？（建議依功能模組分類，例如 `00_總覽/`、`02_工作臺/`）
- 圖片統一放在各目錄的 `assets/` 子目錄，還是集中在一個地方？

確認後，建立兩個映射表：

**FILE_MAPPING**（UUID → 目標相對路徑）：
```python
FILE_MAPPING = {
    "3d9a4795266742a8b6085ac58b140801": "00_總覽/系統總覽.md",
    "b1179ba801014335805e4d4c40a9be91": "02_工作臺/工作臺功能.md",
    # ...
}
```

**IMAGE_MAPPING**（源圖片目錄 → 目標 assets 目錄）：
```python
IMAGE_MAPPING = [
    (Path("源目錄/工作臺功能"), Path("目標/02_工作臺/assets")),
    # ...
]
```

### 階段三：生成遷移腳本

基於以下模板生成 Python 腳本（`scripts/migrate_notion_to_obsidian.py`）。核心邏輯不要修改，只填入使用者專案的路徑與映射表：

```python
"""
Notion Markdown 匯出 -> Obsidian vault 遷移腳本。
"""

import re
import shutil
import urllib.parse
from pathlib import Path

# ============================================================
# 路徑設定（根據實際情況填入）
# ============================================================
BASE_DIR = Path(r"<絕對路徑>")
SRC_DIR = BASE_DIR / "<Notion 匯出的子目錄名>"
DST_DIR = BASE_DIR / "<目標 vault 目錄名>"

# ============================================================
# UUID -> 目標相對路徑映射（每個頁面一筆）
# ============================================================
FILE_MAPPING: dict[str, str] = {
    # "UUID 32 chars": "目標目錄/頁面名.md",
}

# ============================================================
# 源文件路徑映射（UUID -> 源文件絕對路徑）
# ============================================================
SOURCE_FILES: dict[str, Path] = {
    # "UUID": SRC_DIR / "原始檔名 UUID.md",
}

# ============================================================
# 圖片來源 -> 目標 assets 目錄映射
# ============================================================
IMAGE_MAPPING: list[tuple[Path, Path]] = [
    # (SRC_DIR / "子目錄名", DST_DIR / "目標目錄" / "assets"),
]

IMAGE_EXTENSIONS = {".png", ".gif", ".jpg", ".jpeg"}
UUID_PATTERN = re.compile(r"[a-f0-9]{32}")


def extract_uuid_from_path(decoded_path: str) -> str | None:
    filename = decoded_path.rsplit("/", 1)[-1]
    if filename.endswith(".md"):
        filename = filename[:-3]
    match = UUID_PATTERN.search(filename)
    return match.group(0) if match else None


def replace_links(content: str) -> str:
    def _replace_link(match: re.Match) -> str:
        _link_text = match.group(1)
        raw_path = match.group(2)
        decoded_path = urllib.parse.unquote(raw_path)
        if decoded_path.startswith("http://") or decoded_path.startswith("https://"):
            return match.group(0)
        uuid = extract_uuid_from_path(decoded_path)
        if uuid and uuid in FILE_MAPPING:
            target = FILE_MAPPING[uuid]
            if target.endswith(".md"):
                target = target[:-3]
            return f"[[{target}]]"
        return match.group(0)
    return re.sub(r"(?<!!)\[([^\]]*)\]\(([^)]+)\)", _replace_link, content)


def replace_image_paths(content: str) -> str:
    def _replace_image(match: re.Match) -> str:
        alt_text = match.group(1)
        raw_path = match.group(2)
        decoded_path = urllib.parse.unquote(raw_path)
        if decoded_path.startswith("http://") or decoded_path.startswith("https://"):
            return match.group(0)
        basename = decoded_path.rsplit("/", 1)[-1]
        return f"![{alt_text}](assets/{basename})"
    return re.sub(r"!\[([^\]]*)\]\(([^)]+)\)", _replace_image, content)


def process_markdown(content: str) -> str:
    content = replace_links(content)
    content = replace_image_paths(content)
    return content


def copy_images() -> int:
    copied = 0
    for src_dir, dst_assets_dir in IMAGE_MAPPING:
        if not src_dir.exists():
            print(f"  - 圖片來源目錄不存在: {src_dir}")
            continue
        for item in src_dir.iterdir():
            if item.is_file() and item.suffix.lower() in IMAGE_EXTENSIONS:
                dst_assets_dir.mkdir(parents=True, exist_ok=True)
                shutil.copy2(item, dst_assets_dir / item.name)
                copied += 1
    return copied


def migrate_files() -> int:
    migrated = 0
    for uuid, dst_rel_path in FILE_MAPPING.items():
        src_path = SOURCE_FILES.get(uuid)
        if src_path is None:
            print(f"  - 跳過: UUID {uuid} 無對應源文件路徑")
            continue
        if not src_path.exists():
            print(f"  - 跳過: {src_path.name} (文件不存在)")
            continue
        content = src_path.read_text(encoding="utf-8")
        content = process_markdown(content)
        dst_path = DST_DIR / dst_rel_path
        dst_path.parent.mkdir(parents=True, exist_ok=True)
        dst_path.write_text(content, encoding="utf-8")
        print(f"  v 遷移: {src_path.name} -> {dst_rel_path}")
        migrated += 1
    return migrated


def main() -> None:
    print("=" * 60)
    print("Notion -> Obsidian 遷移")
    print("=" * 60)
    DST_DIR.mkdir(parents=True, exist_ok=True)
    print("[1/2] 遷移 Markdown 文件...")
    file_count = migrate_files()
    print("[2/2] 複製圖片...")
    image_count = copy_images()
    print("=" * 60)
    print(f"遷移完成: {file_count} 個文件, {image_count} 個圖片")
    print("=" * 60)


if __name__ == "__main__":
    main()
```

### 階段四：執行腳本

在 Windows 環境中：
```bash
py scripts/migrate_notion_to_obsidian.py
```

> 注意：Windows 上使用 `py` 指令（不是 `python` 或 `python3`）

### 階段五：驗證結果

執行後依序確認：

1. **Wiki 連結**：隨機抽查幾個遷移後的 `.md` 文件，確認 `[[目錄/頁面名]]` 格式正確
2. **圖片路徑**：確認含圖片的頁面使用 `![alt](assets/xxx.png)` 格式
3. **外部連結保留**：`https://` 開頭的連結應原封不動保留
4. **排除項目**：確認任務/待辦清單頁面未出現在目標目錄
5. **計數核對**：遷移的文件數與圖片數是否與預期相符

---

## 常見問題與解法

### 問題：連結替換後出現 `[[]]`（空的 Wiki 連結）
**原因**：該頁面的 UUID 未加入 FILE_MAPPING  
**解法**：在源文件中找到連結，取出 UUID，加入 FILE_MAPPING 或排除處理

### 問題：中文路徑的 UUID 無法識別
**原因**：UUID_PATTERN 只匹配小寫 hex，Notion 偶爾會用大寫  
**解法**：將 pattern 改為 `re.compile(r"[a-f0-9]{32}", re.IGNORECASE)`

### 問題：圖片路徑替換後找不到圖片
**原因**：IMAGE_MAPPING 的源目錄設定不正確  
**解法**：確認 Notion 匯出後圖片實際存放的目錄，更新 IMAGE_MAPPING

### 問題：Windows 路徑含空格或中文
**原因**：Python Path 物件本身支援，但 shell 操作需要引號  
**解法**：腳本中一律用 `Path(r"...")` raw string，避免跳脫問題

---

## 典型目錄結構參考

遷移前（Notion 匯出）：
```
客服系統/
├── 客服系統 3d9a4795266742a8b6085ac58b140801.md
├── 工作臺功能 b1179ba801014335805e4d4c40a9be91.md
├── 工作臺功能/
│   ├── 翻譯功能 1ec45a364e4b8044b6dcd2f0596eef3c.md
│   └── screenshot.png
└── ...
```

遷移後（Obsidian vault）：
```
客服系統文檔/
├── 00_總覽/
│   └── 系統總覽.md
├── 02_工作臺/
│   ├── 工作臺功能.md
│   ├── 翻譯功能.md
│   └── assets/
│       └── screenshot.png
└── ...
```

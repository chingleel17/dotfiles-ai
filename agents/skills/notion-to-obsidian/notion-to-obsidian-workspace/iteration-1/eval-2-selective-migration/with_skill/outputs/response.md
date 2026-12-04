# Notion → Obsidian 選擇性遷移腳本

## 遷移策略

根據你的需求，腳本會：

1. **只遷移技術文件**（架構、API 規格等），自動排除任務追蹤頁面（kanban、待辦清單、database view）
2. **圖片整理**：每個分類目錄下建立獨立的 `assets/` 資料夾
3. **連結轉換**：Notion 的 URL 編碼相對連結 → Obsidian Wiki 連結 `[[頁面名]]`
4. **圖片路徑轉換**：散落各處的圖片路徑 → 統一指向 `assets/` 子目錄

## 使用方式

1. 將 Notion 匯出的資料夾放到指定位置
2. 修改腳本開頭的 `BASE_DIR`、`SRC_DIR`、`DST_DIR` 路徑
3. 填入 `FILE_MAPPING` 和 `SOURCE_FILES`（UUID → 目標路徑 / 來源檔案的對應）
4. 執行腳本即可完成遷移

## 完整腳本

```python
"""
Notion → Obsidian 選擇性遷移腳本
只遷移技術文件，排除任務追蹤頁面（kanban、待辦清單等）。
圖片統一收進各分類目錄的 assets/ 子目錄。
"""

import re
import shutil
import urllib.parse
from pathlib import Path

# ============================================================
# 路徑設定 — 請依實際環境修改
# ============================================================
BASE_DIR = Path(r"D:\ching\文件資料\雲端文件資料\專案資料\客服系統")
SRC_DIR = BASE_DIR / "notion-export"      # Notion 匯出根目錄
DST_DIR = BASE_DIR / "obsidian-vault"      # 目標 Obsidian vault 目錄

# ============================================================
# 排除規則 — 符合任一關鍵字的頁面會被跳過
# ============================================================
EXCLUDE_KEYWORDS = [
    "kanban", "看板", "待辦", "任務", "task", "todo", "to-do",
    "board", "sprint", "backlog", "tracker", "追蹤",
]

# ============================================================
# 檔案映射表
# key: Notion 頁面的 UUID（32 字元 hex，從檔名末尾擷取）
# value: 在 Obsidian vault 中的相對路徑（含 .md）
# ============================================================
FILE_MAPPING: dict[str, str] = {
    # 範例：
    # "3d9a4795266742a8b6085ac58b140801": "架構設計/系統架構總覽.md",
    # "a1b2c3d4e5f6789012345678abcdef01": "API規格/使用者API.md",
}

# ============================================================
# 來源檔案映射表
# key: UUID
# value: 對應的 Notion 匯出 .md 檔案完整路徑
# ============================================================
SOURCE_FILES: dict[str, Path] = {
    # 範例：
    # "3d9a4795266742a8b6085ac58b140801": SRC_DIR / "客服系統 3d9a4795266742a8b6085ac58b140801.md",
}

# ============================================================
# 圖片映射表
# 每組 tuple: (來源圖片目錄, 目標 assets 目錄)
# ============================================================
IMAGE_MAPPING: list[tuple[Path, Path]] = [
    # 範例：
    # (SRC_DIR / "架構設計 abc123def456", DST_DIR / "架構設計" / "assets"),
    # (SRC_DIR / "API規格 789012345678",  DST_DIR / "API規格" / "assets"),
]

# ============================================================
# 常數
# ============================================================
IMAGE_EXTENSIONS = {".png", ".gif", ".jpg", ".jpeg", ".svg", ".webp"}
UUID_PATTERN = re.compile(r"[a-f0-9]{32}")
CSV_EXTENSIONS = {".csv"}


# ============================================================
# 自動掃描模式 — 可自動建立映射表
# ============================================================
def scan_and_build_mappings() -> tuple[dict[str, str], dict[str, Path], list[tuple[Path, Path]]]:
    """
    掃描 SRC_DIR，自動辨識技術文件與任務頁面。
    回傳 (file_mapping, source_files, image_mapping)。
    """
    file_mapping: dict[str, str] = {}
    source_files: dict[str, Path] = {}
    image_dirs: list[tuple[Path, Path]] = []
    seen_categories: set[str] = set()

    for md_file in sorted(SRC_DIR.rglob("*.md")):
        # 跳過 CSV 旁邊的同名 md（通常是 database view）
        if md_file.with_suffix(".csv").exists():
            continue

        filename = md_file.stem  # 不含副檔名
        rel_parts = md_file.relative_to(SRC_DIR).parts

        # 從檔名擷取 UUID
        m = UUID_PATTERN.search(filename)
        if not m:
            continue
        uuid = m.group(0)

        # 取得不含 UUID 的頁面名稱
        page_name = filename[:m.start()].rstrip()
        decoded_name = urllib.parse.unquote(page_name) if "%" in page_name else page_name

        # 排除任務追蹤頁面
        check_str = decoded_name.lower()
        if any(kw in check_str for kw in EXCLUDE_KEYWORDS):
            print(f"  [排除] {decoded_name}")
            continue

        # 讀取檔案前幾行，檢查是否為 database/kanban 頁面
        try:
            head = md_file.read_text(encoding="utf-8")[:500].lower()
            if _is_database_page(head):
                print(f"  [排除-DB] {decoded_name}")
                continue
        except Exception:
            pass

        # 決定目標分類目錄
        if len(rel_parts) > 1:
            # 子目錄名稱也可能含 UUID，清理掉
            raw_category = rel_parts[0]
            cat_decoded = urllib.parse.unquote(raw_category) if "%" in raw_category else raw_category
            cat_m = UUID_PATTERN.search(cat_decoded)
            category = cat_decoded[:cat_m.start()].rstrip() if cat_m else cat_decoded
        else:
            category = "技術文件"

        dst_rel = f"{category}/{decoded_name}.md"
        file_mapping[uuid] = dst_rel
        source_files[uuid] = md_file

        # 收集該分類的圖片目錄
        if category not in seen_categories:
            seen_categories.add(category)
            # 掃描同層子目錄裡有無圖片
            parent = md_file.parent
            if parent != SRC_DIR:
                image_dirs.append((parent, DST_DIR / category / "assets"))

        print(f"  [遷移] {decoded_name} -> {dst_rel}")

    return file_mapping, source_files, image_dirs


def _is_database_page(head_content: str) -> bool:
    """
    啟發式判斷：若前 500 字元含有大量表格分隔符或任務關鍵字，
    視為 database/kanban 頁面。
    """
    indicators = [
        head_content.count("|") > 10,           # 表格頁面
        "- [ ]" in head_content and head_content.count("- [ ]") > 3,  # 大量待辦
        "status" in head_content and "assigned" in head_content,       # 任務欄位
    ]
    return sum(indicators) >= 2


# ============================================================
# 連結轉換
# ============================================================
def extract_uuid_from_path(decoded_path: str) -> str | None:
    """從 URL 解碼後的路徑中擷取 UUID。"""
    filename = decoded_path.rsplit("/", 1)[-1]
    if filename.endswith(".md"):
        filename = filename[:-3]
    m = UUID_PATTERN.search(filename)
    return m.group(0) if m else None


def replace_links(content: str, mapping: dict[str, str]) -> str:
    """將 Notion Markdown 連結轉為 Obsidian Wiki 連結。"""
    def _replacer(match: re.Match) -> str:
        display_text = match.group(1)
        raw_path = match.group(2)
        decoded = urllib.parse.unquote(raw_path)

        # 保留外部連結
        if decoded.startswith("http"):
            return match.group(0)

        uuid = extract_uuid_from_path(decoded)
        if uuid and uuid in mapping:
            target = mapping[uuid].removesuffix(".md")
            return f"[[{target}]]"

        # 無法對應的連結保持原樣
        return match.group(0)

    # 排除圖片連結（以 ! 開頭的不處理）
    return re.sub(r"(?<!!)\[([^\]]*)\]\(([^)]+)\)", _replacer, content)


# ============================================================
# 圖片路徑轉換
# ============================================================
def replace_image_paths(content: str) -> str:
    """將圖片路徑統一指向 assets/ 子目錄。"""
    def _replacer(match: re.Match) -> str:
        alt = match.group(1)
        raw_path = match.group(2)
        decoded = urllib.parse.unquote(raw_path)

        # 保留外部圖片連結
        if decoded.startswith("http"):
            return match.group(0)

        # 取檔名，放到 assets/
        image_name = decoded.rsplit("/", 1)[-1]
        return f"![{alt}](assets/{image_name})"

    return re.sub(r"!\[([^\]]*)\]\(([^)]+)\)", _replacer, content)


# ============================================================
# 圖片複製
# ============================================================
def copy_images(image_mapping: list[tuple[Path, Path]]) -> int:
    """複製圖片到各分類目錄的 assets/ 子目錄。回傳複製數量。"""
    count = 0
    for src_dir, dst_dir in image_mapping:
        if not src_dir.exists():
            continue
        for f in src_dir.iterdir():
            if f.is_file() and f.suffix.lower() in IMAGE_EXTENSIONS:
                dst_dir.mkdir(parents=True, exist_ok=True)
                shutil.copy2(f, dst_dir / f.name)
                count += 1
    return count


# ============================================================
# 額外掃描：子目錄內散落的圖片
# ============================================================
def collect_extra_images(
    source_files: dict[str, Path],
    file_mapping: dict[str, str],
    image_mapping: list[tuple[Path, Path]],
) -> list[tuple[Path, Path]]:
    """
    掃描每個來源 .md 同層目錄中的子目錄，
    把含有圖片的子目錄加入 image_mapping。
    """
    existing_srcs = {str(s) for s, _ in image_mapping}
    extra: list[tuple[Path, Path]] = []

    for uuid, src_path in source_files.items():
        dst_rel = file_mapping.get(uuid, "")
        if not dst_rel:
            continue
        category = dst_rel.split("/")[0] if "/" in dst_rel else "技術文件"
        parent = src_path.parent

        for sub in parent.iterdir():
            if sub.is_dir() and str(sub) not in existing_srcs:
                has_images = any(
                    f.suffix.lower() in IMAGE_EXTENSIONS
                    for f in sub.iterdir() if f.is_file()
                )
                if has_images:
                    dst_assets = DST_DIR / category / "assets"
                    extra.append((sub, dst_assets))
                    existing_srcs.add(str(sub))

    return extra


# ============================================================
# 主要遷移邏輯
# ============================================================
def migrate_files(
    file_mapping: dict[str, str],
    source_files: dict[str, Path],
) -> int:
    """遷移所有技術文件。回傳遷移數量。"""
    count = 0
    for uuid, dst_rel in file_mapping.items():
        src = source_files.get(uuid)
        if not src or not src.exists():
            print(f"  [警告] 找不到來源檔案: UUID={uuid}")
            continue

        content = src.read_text(encoding="utf-8")
        content = replace_links(content, file_mapping)
        content = replace_image_paths(content)

        dst = DST_DIR / dst_rel
        dst.parent.mkdir(parents=True, exist_ok=True)
        dst.write_text(content, encoding="utf-8")
        count += 1

    return count


# ============================================================
# 入口
# ============================================================
def main():
    print("=" * 60)
    print("Notion → Obsidian 選擇性遷移")
    print("=" * 60)

    # 決定使用手動映射還是自動掃描
    use_auto = not FILE_MAPPING  # 若手動映射為空，啟用自動掃描

    if use_auto:
        print("\n[自動掃描模式] 掃描 Notion 匯出目錄...")
        fm, sf, im = scan_and_build_mappings()
    else:
        print("\n[手動映射模式] 使用預設映射表...")
        fm, sf, im = FILE_MAPPING, SOURCE_FILES, IMAGE_MAPPING

    if not fm:
        print("\n沒有找到需要遷移的技術文件。請檢查路徑設定或排除規則。")
        return

    # 收集額外散落的圖片目錄
    extra_imgs = collect_extra_images(sf, fm, im)
    all_images = im + extra_imgs

    print(f"\n準備遷移 {len(fm)} 個技術文件頁面")
    print(f"圖片來源目錄: {len(all_images)} 個")

    # 建立目標目錄
    DST_DIR.mkdir(parents=True, exist_ok=True)

    # 執行遷移
    print("\n--- 遷移 Markdown 檔案 ---")
    file_count = migrate_files(fm, sf)

    print("\n--- 複製圖片 ---")
    img_count = copy_images(all_images)

    # 結果摘要
    print("\n" + "=" * 60)
    print(f"遷移完成！")
    print(f"  技術文件: {file_count} 個")
    print(f"  圖片:     {img_count} 個")
    print(f"  目標目錄: {DST_DIR}")
    print("=" * 60)


if __name__ == "__main__":
    main()
```

## 使用說明

### 方式一：自動掃描（推薦）

把 `FILE_MAPPING` 留空，腳本會自動掃描 `SRC_DIR`，根據以下規則過濾：

- **排除**：檔名含任務相關關鍵字（kanban、待辦、任務、task、todo 等）
- **排除**：同名 `.csv` 檔存在的頁面（通常是 Database view）
- **排除**：內容啟發式判斷為 database/kanban 頁面（大量表格、待辦項目）
- **保留**：其餘頁面視為技術文件進行遷移

### 方式二：手動指定

直接填入 `FILE_MAPPING`、`SOURCE_FILES`、`IMAGE_MAPPING`，完全控制哪些頁面要遷移。

### 自訂排除規則

修改 `EXCLUDE_KEYWORDS` 清單，加入或移除你想排除的關鍵字：

```python
EXCLUDE_KEYWORDS = [
    "kanban", "看板", "待辦", "任務", "task", "todo", "to-do",
    "board", "sprint", "backlog", "tracker", "追蹤",
    # 加入更多...
]
```

### 目標結構範例

```
obsidian-vault/
├── 架構設計/
│   ├── 系統架構總覽.md
│   ├── 資料庫設計.md
│   └── assets/
│       ├── architecture-diagram.png
│       └── er-diagram.png
├── API規格/
│   ├── 使用者API.md
│   ├── 訂單API.md
│   └── assets/
│       └── api-flow.png
└── 技術文件/
    ├── 部署指南.md
    └── assets/
        └── deploy-steps.png
```

每個分類目錄都有自己的 `assets/` 資料夾，圖片不會混在一起。

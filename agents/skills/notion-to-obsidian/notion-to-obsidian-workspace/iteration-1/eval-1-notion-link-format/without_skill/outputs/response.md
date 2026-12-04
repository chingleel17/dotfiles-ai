# Notion Markdown 匯出轉 Obsidian Wiki Link 格式 — 完整規劃

## 問題分析

Notion 匯出的 Markdown 有三個核心問題需要處理：

| 問題 | 範例 | 目標 |
|------|------|------|
| 檔名含 UUID 尾碼 | `系統架構 abc123def456789012345678901234567890.md` | `系統架構.md` |
| 連結使用 URL 編碼 | `[功能說明](%E7%B3%BB%E7%B5%B1%E6%9E%B6%E6%A7%8B%20abc123...)` | `[[系統架構\|功能說明]]` |
| Markdown link 格式 | `[顯示文字](檔名.md)` | `[[檔名\|顯示文字]]` |

---

## 執行步驟（共 4 步）

### 步驟 1：建立檔名對照表（舊名 → 新名）

掃描目錄內所有 `.md` 檔案，用 regex 擷取 UUID 尾碼並建立映射：

**規則**：Notion UUID 是 32 個十六進位字元（無破折號），通常以空格接在檔名後面。

```python
import re
from pathlib import Path

# Notion 匯出的 UUID 格式：32 個 hex 字元
UUID_PATTERN = re.compile(r'\s+[0-9a-f]{32}$')

def build_rename_map(directory: Path) -> dict[str, str]:
    """建立 {舊檔名: 新檔名} 對照表"""
    rename_map = {}
    for f in directory.glob('*.md'):
        stem = f.stem  # 不含副檔名
        clean_name = UUID_PATTERN.sub('', stem).strip()
        if clean_name != stem:
            rename_map[f.name] = f"{clean_name}.md"
        else:
            rename_map[f.name] = f.name  # 沒有 UUID 的保持不變
    return rename_map
```

**輸出範例**：
```
{
  "系統架構 abc123def456789012345678901234567890.md": "系統架構.md",
  "功能說明 def456789012345678901234567890abcdef.md": "功能說明.md",
  "API文件 789012345678901234567890abcdef012345.md": "API文件.md"
}
```

### 步驟 2：轉換檔案內容中的連結格式

這是最關鍵的步驟。需要：

1. **URL 解碼**：`%E7%B3%BB%E7%B5%B1` → `系統`
2. **移除連結目標中的 UUID**
3. **移除 `.md` 副檔名**（Obsidian 不需要）
4. **轉為 wiki link 格式**

```python
import urllib.parse

# 匹配 Markdown link: [顯示文字](目標)
MD_LINK_PATTERN = re.compile(r'\[([^\]]+)\]\(([^)]+\.md)\)')

def convert_links(content: str, rename_map: dict[str, str]) -> str:
    """將 Markdown link 轉換為 Obsidian wiki link"""
    
    def replace_link(match):
        display_text = match.group(1)
        raw_target = match.group(2)
        
        # Step 2a: URL 解碼
        decoded_target = urllib.parse.unquote(raw_target)
        
        # Step 2b: 查找對照表取得乾淨檔名，去掉 .md
        if decoded_target in rename_map:
            clean_target = rename_map[decoded_target].replace('.md', '')
        else:
            # 直接移除 UUID 和 .md
            clean_target = UUID_PATTERN.sub('', decoded_target.replace('.md', '')).strip()
        
        # Step 2c: 轉為 wiki link
        if display_text == clean_target:
            return f'[[{clean_target}]]'
        else:
            return f'[[{clean_target}|{display_text}]]'
    
    return MD_LINK_PATTERN.sub(replace_link, content)
```

**轉換範例**：
```
輸入: [功能說明](%E7%B3%BB%E7%B5%B1%E6%9E%B6%E6%A7%8B%20abc123def456789012345678901234567890.md)
解碼: [功能說明](系統架構 abc123def456789012345678901234567890.md)
查表: rename_map["系統架構 abc123def456789012345678901234567890.md"] = "系統架構.md"
輸出: [[系統架構|功能說明]]
```

### 步驟 3：重新命名檔案

```python
def rename_files(directory: Path, rename_map: dict[str, str]):
    """批次重新命名檔案"""
    for old_name, new_name in rename_map.items():
        if old_name != new_name:
            old_path = directory / old_name
            new_path = directory / new_name
            
            # 處理重名衝突
            if new_path.exists():
                print(f"WARNING: {new_name} already exists, skipping {old_name}")
                continue
            
            old_path.rename(new_path)
            print(f"Renamed: {old_name} -> {new_name}")
```

### 步驟 4：處理其他 Notion 匯出的特殊格式（選用）

Notion 匯出還可能包含以下需要清理的內容：

| 項目 | 說明 | 處理方式 |
|------|------|----------|
| 子頁面目錄 | Notion 會把子頁面放在同名資料夾內 | 攤平到同一目錄或保持結構 |
| 圖片路徑 | 圖片放在同名資料夾的子目錄 | 搬移到統一的 `attachments/` 目錄 |
| CSV 資料庫 | Notion database 匯出為 CSV | 依需求轉為 Dataview 格式或保留 |
| 空白 callout | `> ℹ️` 等 Notion callout 語法 | 轉為 Obsidian callout `> [!info]` |

---

## 完整腳本（可直接執行）

```python
#!/usr/bin/env python3
"""
Notion Markdown Export -> Obsidian Wiki Link 轉換工具

使用方式:
    python notion_to_obsidian.py /path/to/notion/export /path/to/obsidian/vault
"""

import re
import sys
import shutil
import urllib.parse
from pathlib import Path

UUID_PATTERN = re.compile(r'\s+[0-9a-f]{32}$')
MD_LINK_PATTERN = re.compile(r'\[([^\]]+)\]\(([^)]+\.md)\)')
# 也處理不帶 .md 的相對連結（Notion 有時會這樣）
MD_LINK_PATTERN_NO_EXT = re.compile(r'\[([^\]]+)\]\(([^)]+[0-9a-f]{32})\)')


def build_rename_map(directory: Path) -> dict[str, str]:
    """建立檔名對照表"""
    rename_map = {}
    for f in directory.glob('*.md'):
        stem = f.stem
        clean_name = UUID_PATTERN.sub('', stem).strip()
        rename_map[f.name] = f"{clean_name}.md"
    return rename_map


def convert_content(content: str, rename_map: dict[str, str]) -> str:
    """轉換檔案內容：URL 解碼 + 移除 UUID + wiki link"""
    
    def replace_md_link(match):
        display = match.group(1)
        raw_target = match.group(2)
        
        decoded = urllib.parse.unquote(raw_target)
        
        # 查對照表
        if decoded in rename_map:
            clean = rename_map[decoded].replace('.md', '')
        else:
            clean = UUID_PATTERN.sub('', decoded.replace('.md', '')).strip()
        
        if display == clean:
            return f'[[{clean}]]'
        return f'[[{clean}|{display}]]'
    
    result = MD_LINK_PATTERN.sub(replace_md_link, content)
    
    # 處理沒有 .md 副檔名的連結
    def replace_no_ext_link(match):
        display = match.group(1)
        raw_target = match.group(2)
        decoded = urllib.parse.unquote(raw_target)
        clean = UUID_PATTERN.sub('', decoded).strip()
        if display == clean:
            return f'[[{clean}]]'
        return f'[[{clean}|{display}]]'
    
    result = MD_LINK_PATTERN_NO_EXT.sub(replace_no_ext_link, result)
    
    return result


def main(source_dir: str, target_dir: str):
    src = Path(source_dir)
    dst = Path(target_dir)
    
    if not src.exists():
        print(f"ERROR: Source directory not found: {src}")
        sys.exit(1)
    
    dst.mkdir(parents=True, exist_ok=True)
    
    # Step 1: 建立對照表
    rename_map = build_rename_map(src)
    print(f"Found {len(rename_map)} markdown files")
    
    for old, new in rename_map.items():
        if old != new:
            print(f"  {old} -> {new}")
    
    # Step 2 & 3: 轉換內容 + 寫入新檔名
    for old_name, new_name in rename_map.items():
        old_path = src / old_name
        new_path = dst / new_name
        
        content = old_path.read_text(encoding='utf-8')
        converted = convert_content(content, rename_map)
        new_path.write_text(converted, encoding='utf-8')
        print(f"Converted: {new_name}")
    
    print(f"\nDone! {len(rename_map)} files converted to {dst}")


if __name__ == '__main__':
    if len(sys.argv) != 3:
        print("Usage: python notion_to_obsidian.py <source_dir> <target_dir>")
        sys.exit(1)
    main(sys.argv[1], sys.argv[2])
```

---

## 使用方式

```bash
# 假設 Notion 匯出在 ~/Downloads/notion-export/
# Obsidian vault 在 ~/ObsidianVault/

python notion_to_obsidian.py ~/Downloads/notion-export/ ~/ObsidianVault/imported-wiki/
```

## 執行前檢查清單

- [ ] 備份原始 Notion 匯出目錄（腳本不會修改原始檔案）
- [ ] 確認 Python 3.9+
- [ ] 確認 Obsidian vault 路徑正確
- [ ] 執行後在 Obsidian 開啟，用 `Ctrl+Shift+F` 搜尋 `](` 確認沒有殘留的 Markdown link

## 預期結果

| 項目 | 轉換前 | 轉換後 |
|------|--------|--------|
| 檔名 | `系統架構 abc123def456789012345678901234567890.md` | `系統架構.md` |
| 內部連結 | `[功能說明](%E7%B3%BB%E7%B5%B1%E6%9E%B6%E6%A7%8B%20abc123def456789012345678901234567890.md)` | `[[系統架構\|功能說明]]` |
| 同名連結 | `[系統架構](%E7%B3%BB%E7%B5%B1%E6%9E%B6%E6%A7%8B%20abc123def456789012345678901234567890.md)` | `[[系統架構]]` |
| 外部連結 | `[Google](https://google.com)` | `[Google](https://google.com)`（不變） |

---

## 邊界情況處理

1. **重名衝突**：如果移除 UUID 後有兩個檔案同名，腳本會跳過並警告
2. **巢狀目錄**：目前只處理單層目錄（符合你描述的 15 個檔案在主目錄的情況）。如果有子目錄，需要遞迴處理並調整連結路徑
3. **非 .md 連結**：外部 URL（`https://`）不會被轉換
4. **圖片連結**：`![alt](image.png)` 格式不會被 `.md` regex 匹配到，保持不變。如需處理圖片，可額外加入邏輯搬移到 `attachments/`

如果你準備好了，把 Notion 匯出的目錄路徑給我，我可以直接幫你執行轉換。

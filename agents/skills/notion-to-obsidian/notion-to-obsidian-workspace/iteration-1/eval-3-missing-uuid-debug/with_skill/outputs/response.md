# 找出遺漏的 UUID 並補入 FILE_MAPPING

你的判斷很可能是對的——連結沒被轉成 `[[]]` 格式，最常見的原因就是該頁面的 UUID 不在 `FILE_MAPPING` 裡。以下提供兩種診斷方式，從快速到完整。

---

## 方法一：grep 快速掃描

先確認哪些檔案還殘留舊格式連結：

```bash
grep -rn "](.*\.md)" 客服系統文檔/ --include="*.md"
```

這會列出所有仍使用 `[文字](路徑.md)` 格式的行，以及對應的檔名和行號。如果輸出很多，可以進一步篩選只看內部連結（排除 http 開頭的）：

```bash
grep -rn "](.*\.md)" 客服系統文檔/ --include="*.md" | grep -v "](http"
```

從輸出的路徑中，肉眼找到末尾的 32 字元十六進位字串（UUID），就是遺漏的部分。

---

## 方法二：Python 腳本自動提取所有遺漏的 UUID

如果遺漏數量較多，用腳本一次撈出來比較省事：

```python
import re
import urllib.parse
from pathlib import Path

UUID_PATTERN = re.compile(r"[a-f0-9]{32}")
LINK_PATTERN = re.compile(r"(?<!!)\[([^\]]*)\]\(([^)]+\.md[^)]*)\)")

vault_dir = Path("客服系統文檔")

unmapped = {}  # uuid -> set of (檔案, 顯示文字, 原始路徑)

for md in vault_dir.rglob("*.md"):
    content = md.read_text(encoding="utf-8")
    for m in LINK_PATTERN.finditer(content):
        display_text = m.group(1)
        raw_path = m.group(2)
        decoded = urllib.parse.unquote(raw_path)

        # 跳過外部連結
        if decoded.startswith("http"):
            continue

        uuid_m = UUID_PATTERN.search(decoded)
        if uuid_m:
            uuid = uuid_m.group(0)
            if uuid not in unmapped:
                unmapped[uuid] = set()
            unmapped[uuid].add((str(md), display_text, decoded))

if not unmapped:
    print("沒有找到遺漏的 UUID，所有連結都已轉換完成！")
else:
    print(f"找到 {len(unmapped)} 個遺漏的 UUID：\n")
    for uuid, refs in sorted(unmapped.items()):
        print(f'UUID: {uuid}')
        for filepath, text, original in refs:
            print(f'  被引用於: {filepath}')
            print(f'  顯示文字: {text}')
            print(f'  原始路徑: {original}')
        print()

    # 輸出可直接貼入腳本的格式
    print("=" * 60)
    print("以下可直接複製貼入 FILE_MAPPING：")
    print("=" * 60)
    for uuid, refs in sorted(unmapped.items()):
        # 用第一個引用的顯示文字當作建議名稱
        first_ref = next(iter(refs))
        suggested_name = first_ref[1] if first_ref[1] else "未命名頁面"
        print(f'    "{uuid}": "目標目錄/{suggested_name}.md",')
```

---

## 補入 FILE_MAPPING 的步驟

1. **執行上面的腳本**，取得所有遺漏的 UUID 清單
2. **在原始 Notion 匯出目錄中搜尋 UUID**，確認原始頁面檔名和內容：
   ```bash
   # 在 Notion 匯出目錄中搜尋
   find . -name "*<UUID>*"
   ```
   或 Windows 上：
   ```powershell
   Get-ChildItem -Recurse -Filter "*<UUID>*"
   ```
3. **決定每個頁面在 Obsidian vault 中的目標路徑**（放哪個資料夾、叫什麼名字）
4. **補入遷移腳本**：
   ```python
   # 在 FILE_MAPPING 中補上遺漏的 UUID
   FILE_MAPPING["找到的UUID1"] = "目標目錄/頁面名稱1.md"
   FILE_MAPPING["找到的UUID2"] = "目標目錄/頁面名稱2.md"

   # 同時補上 SOURCE_FILES（指向原始 Notion 匯出檔）
   SOURCE_FILES["找到的UUID1"] = SRC_DIR / "原始檔名 UUID1.md"
   SOURCE_FILES["找到的UUID2"] = SRC_DIR / "原始檔名 UUID2.md"
   ```
5. **重新執行遷移腳本**
6. **再跑一次診斷**，確認所有連結都已轉換成 `[[]]` 格式

---

## 常見陷阱

- **URL 編碼**：Notion 匯出的路徑會做 URL 編碼（空格變 `%20`、中文變 `%E5%XX%XX` 等），診斷時記得先 `urllib.parse.unquote()` 解碼再提取 UUID
- **圖片連結**：`![圖片](路徑)` 前面有 `!`，上面的 regex 用 `(?<!!)` 已排除，不會誤判
- **巢狀頁面**：Notion 的子頁面匯出後路徑會很深，UUID 一定在檔名末尾（`.md` 前面的 32 字元 hex），不會在中間的資料夾名稱裡

建議先用 grep 快速看一下數量級，如果只有幾個就手動補；如果超過十幾個，用 Python 腳本批量處理會更有效率。

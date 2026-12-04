#!/usr/bin/env python3
"""
check_access.py
obsidian-cli skill 的設定解析與存取守門腳本。

功能：
1. 依優先順序尋找並合併設定檔（專案層級 > 使用者層級）
2. 驗證設定檔格式與必要欄位
3. 檢查目標 vault 是否在白名單內
4. 對刪除等破壞性操作要求明確確認
5. 環境健檢（--doctor）：vault 路徑、.obsidian、default_folder、CLI 可用性、
   .gitignore 排除狀態，取代臨時的 PowerShell／Bash 探測指令

用法：
  # 顯示合併後的有效設定（含來源路徑）
  python check_access.py --show-config

  # 環境健檢（vault 省略時用 default_vault）
  python check_access.py --doctor
  python check_access.py --doctor --vault "MyVault"

  # 把專案層級設定檔加入 .gitignore（冪等）
  python check_access.py --fix-gitignore

  # 檢查某 vault 的某類操作是否允許
  python check_access.py --vault "MyVault" --operation read
  python check_access.py --vault "MyVault" --operation write
  python check_access.py --vault "MyVault" --operation delete --confirmed

Exit code：0=允許、1=拒絕或設定錯誤、2=永久禁止的操作

--doctor 的 exit code 只反映「設定是否可用」，不反映健檢結果：設定有效即為 0，
個別檢查的問題以輸出中的 [OK]／[WARN]／[FAIL] 呈現。因此 --doctor 回傳 1 代表
設定壞掉或 vault 不在白名單，不是「環境有問題」。
"""

import argparse
import json
import shutil
import subprocess
import sys
from pathlib import Path

# Windows 主控台預設編碼可能非 UTF-8，強制輸出為 UTF-8 避免亂碼
if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8")
    sys.stderr.reconfigure(encoding="utf-8")

CONFIG_FILENAME = "OBSIDIAN_CONFIG.local.json"
REQUIRED_KEYS = ["default_vault", "vault_whitelist"]
VALID_OPERATIONS = ["read", "write", "delete"]
# 永遠禁止，無論任何確認
FORBIDDEN = ["eval", "delete-permanent"]
FILENAME_STYLES = {"preserve", "title-case", "kebab-case"}
NAVIGATOR_BOOLEAN_FIELDS = {"maintain_index_notes", "related_links"}
NAVIGATOR_STRING_FIELDS = {
    "project_name",
    "default_folder",
    "default_template",
    "index_note",
}

EXIT_OK = 0
EXIT_DENIED = 1
EXIT_FORBIDDEN = 2

# CLI 需要 Obsidian 桌面 app 在背景執行，app 未開啟時可能無回應，必須設上限
CLI_TIMEOUT_SECONDS = 5
GITIGNORE_ENTRIES = [
    ".agents/skills/**/OBSIDIAN_CONFIG.local.json",
    CONFIG_FILENAME,
]


def config_candidates() -> list[tuple[str, Path]]:
    """回傳設定檔搜尋位置（由低優先到高優先，後者覆蓋前者）。

    使用者層級設定放在 skill 目錄內：本腳本以 __file__ 自我定位，
    即使 skill 被 symlink 到不同工具（Claude Code、Codex 等）、
    或從任何 cwd 執行，都會解析回真實 skill 目錄，不相依工作目錄。
    專案層級設定則以 cwd 為基準，供個別專案覆蓋預設值。
    重複解析到同一實體檔案時只讀一次。
    """
    skill_dir = Path(__file__).resolve().parent.parent
    home = Path.home()
    cwd = Path.cwd()
    candidates = [
        ("user", skill_dir / CONFIG_FILENAME),
        ("user-home", home / ".agents" / "skills" / "obsidian-cli" / CONFIG_FILENAME),
        ("project-root", cwd / CONFIG_FILENAME),
        ("project", cwd / ".agents" / "skills" / "obsidian-cli" / CONFIG_FILENAME),
    ]
    seen: set[str] = set()
    unique = []
    for label, path in candidates:
        try:
            key = str(path.resolve())
        except OSError:
            key = str(path)
        if key in seen:
            continue
        seen.add(key)
        unique.append((label, path))
    return unique


def load_merged_config() -> tuple[dict, list[str], list[str]]:
    """合併所有找到的設定檔，回傳 (設定, 來源清單, 錯誤清單)。"""
    merged: dict = {}
    sources: list[str] = []
    errors: list[str] = []

    for label, path in config_candidates():
        if not path.exists():
            continue
        try:
            data = json.loads(path.read_text(encoding="utf-8"))
        except json.JSONDecodeError as exc:
            errors.append(f"設定檔 JSON 格式錯誤（{label}：{path}）：{exc}")
            continue
        if not isinstance(data, dict):
            errors.append(f"設定檔頂層必須是 JSON object（{label}：{path}）")
            continue
        merged.update({k: v for k, v in data.items() if v is not None})
        sources.append(f"{label}: {path}")

    return merged, sources, errors


def validate_config(config: dict) -> list[str]:
    """驗證合併後設定的必要欄位，回傳錯誤清單。"""
    errors = []
    for key in REQUIRED_KEYS:
        if not config.get(key):
            errors.append(f"缺少必要設定：{key}")

    whitelist = config.get("vault_whitelist")
    if whitelist is not None:
        if not isinstance(whitelist, list) or not all(isinstance(v, str) for v in whitelist):
            errors.append("vault_whitelist 必須是字串陣列")
        elif config.get("default_vault") and config["default_vault"] not in whitelist:
            errors.append(
                f"default_vault '{config['default_vault']}' 不在 vault_whitelist 中"
            )
    filename_style = config.get("filename_style")
    if filename_style is not None and filename_style not in FILENAME_STYLES:
        errors.append(
            "filename_style 必須是以下其中一項：" + ", ".join(sorted(FILENAME_STYLES))
        )

    for key in NAVIGATOR_BOOLEAN_FIELDS:
        if key in config and not isinstance(config[key], bool):
            errors.append(f"{key} 必須是布林值")

    for key in NAVIGATOR_STRING_FIELDS:
        value = config.get(key)
        if value is not None and not isinstance(value, str):
            errors.append(f"{key} 必須是字串")

    default_folder = config.get("default_folder")
    if isinstance(default_folder, str):
        normalized_folder = default_folder.replace("\\", "/")
        folder_parts = [part for part in normalized_folder.split("/") if part]
        if normalized_folder.startswith("/") or ".." in folder_parts:
            errors.append("default_folder 必須是 vault 內的相對路徑，且不可包含 '..'")

    return errors


def safe_is_dir(path: Path) -> tuple[bool, str]:
    """判斷路徑是否為可用目錄。

    vault 內常見 junction／symlink，連結失效時 stat 會拋 OSError，
    這裡轉成可讀訊息而非讓整個健檢中斷。
    """
    try:
        return path.is_dir(), ""
    except OSError as exc:
        return False, str(exc)


def find_vault_root(start: Path) -> Path | None:
    """從 start 逐層往上尋找含 .obsidian 的實際 vault 根目錄。

    使用者常提供的是專案／子資料夾路徑（例如 vault 內的某個專案目錄），
    而 Obsidian 的 vault 名稱與 CLI 的 vault= 參數都以根目錄為準，
    因此找不到 .obsidian 時要往上回溯，才能指出正確的根目錄。

    先走「未解析」的邏輯路徑：vault 內常有 junction／symlink，resolve() 會跳到
    連結目標的實體位置，那條路徑的上層通常已不在 vault 樹內。解析後的路徑只當
    次要候選，處理使用者直接給連結目標路徑的情況。
    """
    chains: list[Path] = []
    logical = start if start.is_absolute() else start.absolute()
    chains.append(logical)
    try:
        resolved = start.resolve()
        if resolved != logical:
            chains.append(resolved)
    except OSError:
        pass

    for chain_start in chains:
        for candidate in [chain_start, *chain_start.parents]:
            is_dir, _ = safe_is_dir(candidate / ".obsidian")
            if is_dir:
                return candidate
    return None


def project_config_path() -> Path | None:
    """回傳目前 cwd 底下實際存在的專案層級設定檔路徑。"""
    cwd = Path.cwd()
    for path in (cwd / CONFIG_FILENAME, cwd / ".agents" / "skills" / "obsidian-cli" / CONFIG_FILENAME):
        if path.exists():
            return path
    return None


def is_git_ignored(target: Path) -> bool | None:
    """用 git check-ignore 判斷檔案是否已被忽略，無法判斷時回傳 None。

    直接比對 .gitignore 字面規則會誤判（例如已有 `**/OBSIDIAN_CONFIG.local.json`
    這類等效寫法），因此以 git 本身的判定為準。
    """
    try:
        result = subprocess.run(
            ["git", "check-ignore", "-q", str(target)],
            cwd=str(target.parent if target.parent.exists() else Path.cwd()),
            capture_output=True,
            timeout=CLI_TIMEOUT_SECONDS,
        )
    except (OSError, subprocess.SubprocessError):
        return None
    if result.returncode in (0, 1):
        return result.returncode == 0
    return None


def gitignore_missing_entries(gitignore: Path) -> list[str]:
    """回傳 .gitignore 尚未以字面形式列出的排除規則，供 --fix-gitignore 附加。"""
    if not gitignore.exists():
        return list(GITIGNORE_ENTRIES)
    try:
        lines = gitignore.read_text(encoding="utf-8").splitlines()
    except OSError:
        return list(GITIGNORE_ENTRIES)
    existing = {line.strip() for line in lines if line.strip() and not line.strip().startswith("#")}
    return [entry for entry in GITIGNORE_ENTRIES if entry not in existing]


def cmd_fix_gitignore() -> int:
    """把設定檔排除規則補進 cwd 的 .gitignore，冪等且只附加不刪改。"""
    cwd = Path.cwd()
    if not (cwd / ".git").exists():
        print(f"[SKIP] {cwd} 不是 git repository 根目錄，不需要處理 .gitignore")
        return EXIT_OK

    gitignore = cwd / ".gitignore"
    missing = gitignore_missing_entries(gitignore)
    if not missing:
        print(f"[OK] .gitignore 已排除設定檔：{gitignore}")
        return EXIT_OK

    try:
        original = gitignore.read_text(encoding="utf-8") if gitignore.exists() else ""
        prefix = "" if not original or original.endswith("\n") else "\n"
        gitignore.write_text(original + prefix + "\n".join(missing) + "\n", encoding="utf-8")
    except OSError as exc:
        print(f"[FAIL] 無法寫入 {gitignore}：{exc}")
        return EXIT_DENIED

    print(f"[FIXED] 已附加 {len(missing)} 條規則到 {gitignore}：")
    for entry in missing:
        print(f"  + {entry}")
    return EXIT_OK


def cmd_doctor(vault: str | None) -> int:
    """環境健檢：設定、vault 路徑、.obsidian、default_folder、CLI、.gitignore。"""
    config, sources, errors = load_merged_config()
    if not sources:
        print("[FAIL] 找不到任何設定檔，請依 references/setup.md 初始化：")
        for label, path in config_candidates():
            print(f"  - {label}: {path}")
        return EXIT_DENIED

    errors += validate_config(config)
    if errors:
        print("[FAIL] 設定驗證失敗：")
        for err in errors:
            print(f"  x {err}")
        return EXIT_DENIED

    print("[OK] 設定合併與驗證通過，來源（後者覆蓋前者）：")
    for src in sources:
        print(f"  - {src}")

    target = vault or config["default_vault"]
    whitelist = config["vault_whitelist"]
    if target not in whitelist:
        print(f"[DENIED] vault '{target}' 不在白名單內，健檢中止")
        print(f"  可用 vault：{', '.join(whitelist)}")
        return EXIT_DENIED
    print(f"[OK] 檢查目標 vault：{target}（在白名單內）")

    # vault 實體路徑
    vault_path_str = (config.get("vault_paths") or {}).get(target)
    vault_path: Path | None = None
    if not vault_path_str:
        print(f"[WARN] 設定未提供 '{target}' 的 vault_paths，無法做檔案系統檢查")
        print("  修正：在設定檔的 vault_paths 補上此 vault 的磁碟絕對路徑")
    else:
        candidate = Path(vault_path_str)
        is_dir, err = safe_is_dir(candidate)
        if is_dir:
            vault_path = candidate
            print(f"[OK] vault 路徑存在：{candidate}")
        elif err:
            print(f"[FAIL] vault 路徑無法存取（可能是失效的連結）：{candidate}")
            print(f"  {err}")
        else:
            print(f"[FAIL] vault 路徑不存在或不是資料夾：{candidate}")

    default_folder = config.get("default_folder")

    # .obsidian：判斷設定的路徑是否真的是 vault 根目錄
    if vault_path:
        is_dir, _ = safe_is_dir(vault_path / ".obsidian")
        if is_dir:
            print("[OK] 找到 .obsidian，此路徑是 vault 根目錄")
            if vault_path.name != target:
                print(f"[WARN] vault 名稱 '{target}' 與資料夾名稱 '{vault_path.name}' 不一致")
                print(f"  Obsidian 以資料夾名稱作為 vault 名稱，CLI 應使用 vault=\"{vault_path.name}\"")
        else:
            root = find_vault_root(vault_path)
            if root is None:
                print("[WARN] 此路徑與其上層都找不到 .obsidian，尚未被 Obsidian 開啟過")
                print("  修正：用 Obsidian 桌面 app 開啟 vault 根目錄一次，讓它建立 .obsidian")
            else:
                relative = ""
                for candidate in (vault_path.absolute(), vault_path):
                    try:
                        relative = candidate.relative_to(root).as_posix()
                        break
                    except (OSError, ValueError):
                        continue
                print("[FAIL] 設定的路徑不是 vault 根目錄，而是 vault 內的子資料夾")
                print(f"  實際 vault 根目錄：{root}")
                print(f"  實際 vault 名稱：{root.name}")
                print("  修正：vault_paths 改指向根目錄，並把下列子路徑併入 default_folder：")
                print(f"    子路徑：{relative or '（無）'}")
                if default_folder:
                    combined = f"{relative}/{str(default_folder).replace(chr(92), '/')}".strip("/")
                    print(f"    合併後的 default_folder：{combined}")

    # default_folder
    if not default_folder:
        print("[OK] 未設定 default_folder，新文件將建立在 vault 根目錄")
    elif vault_path:
        folder_path = vault_path / default_folder
        is_dir, err = safe_is_dir(folder_path)
        if is_dir:
            print(f"[OK] default_folder 存在：{default_folder}")
        else:
            print(f"[WARN] default_folder 在 vault 中不存在：{default_folder}")
            print(f"  路徑：{folder_path}{'：' + err if err else ''}")

    # Obsidian CLI 可用性
    cli = shutil.which("obsidian")
    if not cli:
        print("[WARN] PATH 中找不到 obsidian CLI，無法執行 search／read／create 等操作")
        print("  修正：安裝 Obsidian v1.12.4+ 並確認其 CLI 已加入 PATH")
    else:
        print(f"[OK] 找到 obsidian CLI：{cli}")
        try:
            result = subprocess.run(
                [cli, "version"],
                capture_output=True,
                text=True,
                encoding="utf-8",
                errors="replace",
                timeout=CLI_TIMEOUT_SECONDS,
            )
            version = (result.stdout or result.stderr).strip()
            if result.returncode == 0 and version:
                print(f"[OK] CLI 可回應，版本：{version}")
            else:
                print("[WARN] CLI 存在但未正常回應，通常是 Obsidian 桌面 app 未開啟")
        except subprocess.TimeoutExpired:
            print(f"[WARN] CLI 逾時（{CLI_TIMEOUT_SECONDS} 秒），請確認 Obsidian 桌面 app 已啟動")
        except OSError as exc:
            print(f"[WARN] CLI 無法執行：{exc}")

    # .gitignore：避免專案層級設定檔進版控
    proj_config = project_config_path()
    if not proj_config:
        print("[OK] 目前工作目錄沒有專案層級設定檔，不需要檢查 .gitignore")
    elif not (Path.cwd() / ".git").exists():
        print(f"[OK] 有專案層級設定檔但 {Path.cwd()} 不是 git repository 根目錄")
    else:
        ignored = is_git_ignored(proj_config)
        if ignored is True:
            print("[OK] 專案層級設定檔已被 git 忽略")
        elif ignored is None:
            print(f"[WARN] 無法用 git 判斷 {proj_config.name} 是否被忽略，請手動確認")
        else:
            print("[WARN] 專案層級設定檔未被 git 忽略，可能誤將 vault 路徑提交進版控")
            print(f"  檔案：{proj_config}")
            print("  修正：python check_access.py --fix-gitignore")

    print("[DONE] 健檢完成，以上 [WARN]／[FAIL] 需處理後才能執行實際 vault 操作")
    return EXIT_OK


def cmd_show_config() -> int:
    config, sources, errors = load_merged_config()
    if not sources:
        print("[ERROR] 找不到任何設定檔，請依 references/setup.md 初始化：")
        for label, path in config_candidates():
            print(f"  - {label}: {path}")
        return EXIT_DENIED

    errors += validate_config(config)
    if errors:
        print("[FAIL] 設定驗證失敗：")
        for err in errors:
            print(f"  x {err}")
        return EXIT_DENIED

    print("[OK] 有效設定（合併後）：")
    print(json.dumps(config, ensure_ascii=False, indent=2))
    print("來源（後者覆蓋前者）：")
    for src in sources:
        print(f"  - {src}")
    return EXIT_OK


def cmd_check(vault: str, operation: str, confirmed: bool) -> int:
    if operation in FORBIDDEN:
        print(f"[FORBIDDEN] 操作 '{operation}' 永久禁用，不接受任何確認")
        return EXIT_FORBIDDEN

    config, sources, errors = load_merged_config()
    errors += validate_config(config)
    if errors or not sources:
        print("[FAIL] 設定不可用，先執行 --show-config 排查")
        for err in errors:
            print(f"  x {err}")
        return EXIT_DENIED

    whitelist = config["vault_whitelist"]
    if vault not in whitelist:
        print(f"[DENIED] vault '{vault}' 不在白名單內")
        print(f"  可用 vault：{', '.join(whitelist)}")
        return EXIT_DENIED

    if operation == "delete" and not confirmed:
        print("[CONFIRM-REQUIRED] 刪除操作需先取得使用者明確同意，")
        print("  取得同意後加上 --confirmed 重新執行本檢查")
        return EXIT_DENIED

    print(f"[OK] vault '{vault}' 允許執行 {operation} 操作")
    return EXIT_OK


def main():
    parser = argparse.ArgumentParser(description="obsidian-cli 存取守門檢查")
    parser.add_argument("--show-config", action="store_true", help="顯示合併後的有效設定")
    parser.add_argument(
        "--doctor",
        action="store_true",
        help="環境健檢：vault 路徑、.obsidian、default_folder、CLI、.gitignore",
    )
    parser.add_argument(
        "--fix-gitignore",
        action="store_true",
        help="把設定檔排除規則補進目前 repository 的 .gitignore（冪等）",
    )
    parser.add_argument("--vault", help="目標 vault 名稱（--doctor 省略時用 default_vault）")
    parser.add_argument(
        "--operation",
        choices=VALID_OPERATIONS + FORBIDDEN,
        help="操作類型",
    )
    parser.add_argument(
        "--confirmed",
        action="store_true",
        help="表示已取得使用者對破壞性操作的明確同意",
    )
    args = parser.parse_args()

    if args.show_config:
        sys.exit(cmd_show_config())

    if args.fix_gitignore:
        sys.exit(cmd_fix_gitignore())

    if args.doctor:
        sys.exit(cmd_doctor(args.vault))

    if not args.vault or not args.operation:
        parser.error(
            "需要 --show-config、--doctor、--fix-gitignore，或同時提供 --vault 與 --operation"
        )

    sys.exit(cmd_check(args.vault, args.operation, args.confirmed))


if __name__ == "__main__":
    main()

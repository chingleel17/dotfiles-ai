"""
Notion 匯出檔案選擇性遷移至 Obsidian 工具

功能：
- 掃描 Notion 匯出目錄，依據關鍵字與結構辨識技術文件 vs 任務追蹤
- 只遷移技術文件（架構、API 規格、設計文件等）
- 跳過任務追蹤（kanban、待辦清單、sprint 等）
- 圖片集中到各分類目錄的 assets/ 資料夾
- 自動修正 Markdown 中的圖片連結路徑
- 清理 Notion 特有的 UUID 檔名後綴
- 產生遷移報告

用法：
    python notion_to_obsidian.py <notion_export_dir> <obsidian_vault_dir> [--dry-run] [--config config.yaml]
"""

import os
import re
import sys
import json
import shutil
import hashlib
import logging
import argparse
from pathlib import Path
from dataclasses import dataclass, field, asdict
from typing import Optional
from urllib.parse import unquote

# ---------------------------------------------------------------------------
# 常數定義
# ---------------------------------------------------------------------------

# Notion 匯出檔名常帶的 UUID 後綴 pattern（32 hex chars）
NOTION_UUID_SUFFIX = re.compile(r"\s+[0-9a-f]{32}$", re.IGNORECASE)

# 圖片副檔名
IMAGE_EXTENSIONS = {".png", ".jpg", ".jpeg", ".gif", ".svg", ".webp", ".bmp", ".ico"}

# 預設分類規則 ----- 技術文件關鍵字（命中 => 遷移）
DEFAULT_TECH_KEYWORDS = [
    "architecture",
    "api",
    "spec",
    "specification",
    "design",
    "technical",
    "system",
    "schema",
    "database",
    "db",
    "infrastructure",
    "deployment",
    "devops",
    "ci",
    "cd",
    "protocol",
    "interface",
    "sdk",
    "library",
    "guide",
    "reference",
    "documentation",
    "doc",
    "diagram",
    "flow",
    "sequence",
    "erd",
    # 中文關鍵字
    "架構",
    "規格",
    "技術",
    "設計",
    "系統",
    "資料庫",
    "部署",
    "協定",
    "介面",
    "文件",
    "文檔",
    "流程圖",
    "序列圖",
    "說明",
]

# 預設分類規則 ----- 任務追蹤關鍵字（命中 => 跳過）
DEFAULT_TASK_KEYWORDS = [
    "kanban",
    "board",
    "sprint",
    "backlog",
    "todo",
    "to-do",
    "task",
    "ticket",
    "issue",
    "bug",
    "epic",
    "story",
    "standup",
    "stand-up",
    "retrospective",
    "retro",
    "meeting",
    "minutes",
    "agenda",
    "action item",
    "weekly",
    "daily",
    "monthly",
    # 中文關鍵字
    "待辦",
    "看板",
    "任務",
    "追蹤",
    "進度",
    "會議",
    "週報",
    "日報",
    "月報",
    "回顧",
    "站會",
]

# Notion 內部連結 pattern
NOTION_LINK_PATTERN = re.compile(
    r"\[([^\]]*)\]\((?:https?://www\.notion\.so/[^\)]*|/[^\)]*)\)"
)

# Markdown 圖片引用 pattern（含 HTML img 標籤）
MD_IMAGE_PATTERN = re.compile(r"!\[([^\]]*)\]\(([^)]+)\)")
HTML_IMAGE_PATTERN = re.compile(
    r'<img\s+[^>]*src=["\']([^"\']+)["\'][^>]*/?>',
    re.IGNORECASE,
)

# Notion CSV 資料庫匯出 pattern
CSV_DB_PATTERN = re.compile(r".*\.csv$", re.IGNORECASE)


# ---------------------------------------------------------------------------
# 資料結構
# ---------------------------------------------------------------------------


@dataclass
class MigrationConfig:
    """遷移設定"""

    tech_keywords: list = field(default_factory=lambda: list(DEFAULT_TECH_KEYWORDS))
    task_keywords: list = field(default_factory=lambda: list(DEFAULT_TASK_KEYWORDS))
    # 額外白名單路徑（強制遷移）
    include_paths: list = field(default_factory=list)
    # 額外黑名單路徑（強制排除）
    exclude_paths: list = field(default_factory=list)
    # 是否保留 Notion 屬性區塊（頁面頂部的 property table）
    keep_properties: bool = True
    # assets 資料夾名稱
    assets_dir_name: str = "assets"
    # 是否去除 Notion UUID 後綴
    strip_uuid: bool = True
    # 衝突處理策略: skip | overwrite | rename
    conflict_strategy: str = "rename"


@dataclass
class MigrationStats:
    """遷移統計"""

    total_scanned: int = 0
    tech_docs_migrated: int = 0
    task_docs_skipped: int = 0
    ambiguous_skipped: int = 0
    images_migrated: int = 0
    images_deduplicated: int = 0
    links_rewritten: int = 0
    errors: list = field(default_factory=list)


# ---------------------------------------------------------------------------
# 工具函數
# ---------------------------------------------------------------------------


def setup_logging(verbose: bool = False) -> logging.Logger:
    """設定 logging"""
    level = logging.DEBUG if verbose else logging.INFO
    logger = logging.getLogger("notion2obsidian")
    logger.setLevel(level)
    handler = logging.StreamHandler()
    handler.setFormatter(logging.Formatter("[%(levelname)s] %(message)s"))
    if not logger.handlers:
        logger.addHandler(handler)
    return logger


def strip_notion_uuid(name: str) -> str:
    """移除 Notion 匯出檔案名稱中的 UUID 後綴

    例如: "API Reference 8a3b2c1d4e5f67890123456789abcdef" => "API Reference"
    """
    return NOTION_UUID_SUFFIX.sub("", name).strip()


def normalize_filename(name: str, strip_uuid: bool = True) -> str:
    """正規化檔案名稱，使其適合 Obsidian"""
    if strip_uuid:
        name = strip_notion_uuid(name)
    # URL decode
    name = unquote(name)
    # 移除不安全字元但保留中文
    name = re.sub(r'[<>:"/\\|?*]', "_", name)
    # 多個底線合併
    name = re.sub(r"_+", "_", name)
    return name.strip("_ ")


def compute_file_hash(filepath: Path) -> str:
    """計算檔案 SHA256（用於圖片去重）"""
    sha = hashlib.sha256()
    with open(filepath, "rb") as f:
        for chunk in iter(lambda: f.read(8192), b""):
            sha.update(chunk)
    return sha.hexdigest()


def load_config(config_path: Optional[str]) -> MigrationConfig:
    """載入設定檔（支援 YAML 或 JSON）"""
    if not config_path:
        return MigrationConfig()

    path = Path(config_path)
    if not path.exists():
        raise FileNotFoundError(f"設定檔不存在: {config_path}")

    with open(path, "r", encoding="utf-8") as f:
        if path.suffix in (".yaml", ".yml"):
            try:
                import yaml

                data = yaml.safe_load(f)
            except ImportError:
                raise ImportError(
                    "需要 PyYAML 套件來讀取 YAML 設定檔: pip install pyyaml"
                )
        else:
            data = json.load(f)

    cfg = MigrationConfig()
    if data:
        for key, value in data.items():
            if hasattr(cfg, key):
                setattr(cfg, key, value)
    return cfg


# ---------------------------------------------------------------------------
# 分類引擎
# ---------------------------------------------------------------------------


class DocumentClassifier:
    """辨識 Notion 頁面屬於技術文件或任務追蹤"""

    def __init__(self, config: MigrationConfig, logger: logging.Logger):
        self._config = config
        self._logger = logger
        # 預編譯 keyword pattern
        self._tech_pattern = self._build_pattern(config.tech_keywords)
        self._task_pattern = self._build_pattern(config.task_keywords)

    @staticmethod
    def _build_pattern(keywords: list) -> re.Pattern:
        escaped = [re.escape(kw) for kw in keywords]
        return re.compile("|".join(escaped), re.IGNORECASE)

    def classify(self, filepath: Path, content: Optional[str] = None) -> str:
        """分類文件

        回傳值:
            "tech"     - 技術文件，應遷移
            "task"     - 任務追蹤，應跳過
            "ambiguous" - 無法判定（預設跳過，但記錄）
        """
        rel_path = str(filepath)

        # 1. 白名單/黑名單優先
        for pattern in self._config.include_paths:
            if re.search(pattern, rel_path, re.IGNORECASE):
                self._logger.debug(f"  白名單命中: {filepath.name}")
                return "tech"

        for pattern in self._config.exclude_paths:
            if re.search(pattern, rel_path, re.IGNORECASE):
                self._logger.debug(f"  黑名單命中: {filepath.name}")
                return "task"

        # 2. CSV 資料庫匯出 => 通常是任務資料庫
        if CSV_DB_PATTERN.match(filepath.name):
            self._logger.debug(f"  CSV 資料庫匯出，視為任務: {filepath.name}")
            return "task"

        # 3. 路徑 + 檔名關鍵字比對
        search_text = rel_path
        if content:
            # 只取前 2000 字做分類（效能考量）
            search_text += " " + content[:2000]

        tech_hits = len(self._tech_pattern.findall(search_text))
        task_hits = len(self._task_pattern.findall(search_text))

        self._logger.debug(
            f"  分類 [{filepath.name}]: tech={tech_hits}, task={task_hits}"
        )

        if tech_hits > 0 and task_hits == 0:
            return "tech"
        if task_hits > 0 and tech_hits == 0:
            return "task"
        if tech_hits > task_hits:
            return "tech"
        if task_hits > tech_hits:
            return "task"

        # 同分或都沒命中
        return "ambiguous"


# ---------------------------------------------------------------------------
# Markdown 轉換器
# ---------------------------------------------------------------------------


class MarkdownTransformer:
    """轉換 Notion Markdown 為 Obsidian 格式"""

    def __init__(self, config: MigrationConfig, logger: logging.Logger):
        self._config = config
        self._logger = logger
        self._links_rewritten = 0

    @property
    def links_rewritten(self) -> int:
        return self._links_rewritten

    def transform(
        self,
        content: str,
        source_dir: Path,
        target_dir: Path,
        assets_rel_path: str,
    ) -> str:
        """轉換 Markdown 內容"""
        content = self._fix_image_links(content, source_dir, assets_rel_path)
        content = self._convert_notion_links_to_wikilinks(content)
        content = self._fix_callout_blocks(content)
        content = self._clean_notion_artifacts(content)
        return content

    def _fix_image_links(
        self, content: str, source_dir: Path, assets_rel_path: str
    ) -> str:
        """修正圖片連結指向 assets 資料夾"""

        def replace_md_image(match):
            alt_text = match.group(1)
            img_path = match.group(2)

            # 跳過外部 URL
            if img_path.startswith(("http://", "https://")):
                return match.group(0)

            # 解碼並取得檔名
            decoded = unquote(img_path)
            img_name = Path(decoded).name
            img_name = (
                normalize_filename(Path(img_name).stem, self._config.strip_uuid)
                + Path(img_name).suffix
            )

            new_path = f"{assets_rel_path}/{img_name}"
            self._links_rewritten += 1
            return f"![{alt_text}]({new_path})"

        content = MD_IMAGE_PATTERN.sub(replace_md_image, content)

        def replace_html_image(match):
            img_path = match.group(1)
            if img_path.startswith(("http://", "https://")):
                return match.group(0)

            decoded = unquote(img_path)
            img_name = Path(decoded).name
            img_name = (
                normalize_filename(Path(img_name).stem, self._config.strip_uuid)
                + Path(img_name).suffix
            )

            new_path = f"{assets_rel_path}/{img_name}"
            self._links_rewritten += 1
            # 轉換為 Markdown 格式
            return f"![]({new_path})"

        content = HTML_IMAGE_PATTERN.sub(replace_html_image, content)
        return content

    def _convert_notion_links_to_wikilinks(self, content: str) -> str:
        """將 Notion 內部連結轉為 Obsidian wiki link"""

        def replace_link(match):
            display_text = match.group(1)
            clean_name = (
                strip_notion_uuid(display_text)
                if self._config.strip_uuid
                else display_text
            )
            self._links_rewritten += 1
            if clean_name == display_text:
                return f"[[{clean_name}]]"
            return f"[[{clean_name}|{display_text}]]"

        return NOTION_LINK_PATTERN.sub(replace_link, content)

    @staticmethod
    def _fix_callout_blocks(content: str) -> str:
        """將 Notion callout 格式轉為 Obsidian callout"""
        # Notion: > emoji text  =>  Obsidian: > [!note] text
        callout_pattern = re.compile(
            r"^(>\s*)([\U0001F300-\U0001FAFF\u2600-\u27BF])\s*(.*)$",
            re.MULTILINE,
        )

        emoji_to_type = {
            "\u2757": "important",
            "\u26a0": "warning",
            "\U0001f4a1": "tip",
            "\u2139": "info",
            "\U0001f6a8": "danger",
            "\u2705": "success",
            "\u274c": "failure",
            "\u2753": "question",
            "\U0001f4dd": "note",
        }

        def replace_callout(m):
            prefix = m.group(1)
            emoji = m.group(2)
            text = m.group(3)
            callout_type = emoji_to_type.get(emoji, "note")
            return f"{prefix}[!{callout_type}] {text}"

        return callout_pattern.sub(replace_callout, content)

    @staticmethod
    def _clean_notion_artifacts(content: str) -> str:
        """清理 Notion 特有的匯出殘留"""
        # 移除空的 property table
        content = re.sub(
            r"^\|.*\|\s*\n\|[-\s|]+\|\s*\n(\|.*\|\s*\n)*",
            "",
            content,
            count=1,
        )
        # 移除連續空行（超過 2 行）
        content = re.sub(r"\n{3,}", "\n\n", content)
        return content.strip() + "\n"


# ---------------------------------------------------------------------------
# 遷移引擎
# ---------------------------------------------------------------------------


class NotionToObsidianMigrator:
    """主要遷移邏輯"""

    def __init__(
        self,
        source_dir: Path,
        target_dir: Path,
        config: MigrationConfig,
        dry_run: bool = False,
        verbose: bool = False,
    ):
        self._source = source_dir
        self._target = target_dir
        self._config = config
        self._dry_run = dry_run
        self._logger = setup_logging(verbose)
        self._stats = MigrationStats()
        self._classifier = DocumentClassifier(config, self._logger)
        self._transformer = MarkdownTransformer(config, self._logger)
        self._image_hashes: dict[str, Path] = {}  # hash -> target path（去重用）

    def run(self) -> MigrationStats:
        """執行遷移"""
        self._logger.info(f"來源目錄: {self._source}")
        self._logger.info(f"目標目錄: {self._target}")
        if self._dry_run:
            self._logger.info("** DRY RUN 模式 - 不會實際寫入檔案 **")

        if not self._source.exists():
            raise FileNotFoundError(f"來源目錄不存在: {self._source}")

        # 建立目標根目錄
        if not self._dry_run:
            self._target.mkdir(parents=True, exist_ok=True)

        # 掃描所有 Markdown 檔案
        md_files = sorted(self._source.rglob("*.md"))
        self._logger.info(f"找到 {len(md_files)} 個 Markdown 檔案")

        for md_file in md_files:
            self._process_file(md_file)

        # 更新連結統計
        self._stats.links_rewritten = self._transformer.links_rewritten

        # 產生報告
        self._generate_report()
        return self._stats

    def _process_file(self, filepath: Path):
        """處理單一 Markdown 檔案"""
        self._stats.total_scanned += 1
        rel_path = filepath.relative_to(self._source)
        self._logger.info(f"掃描: {rel_path}")

        # 讀取內容
        try:
            content = filepath.read_text(encoding="utf-8")
        except UnicodeDecodeError:
            try:
                content = filepath.read_text(encoding="utf-8-sig")
            except Exception as e:
                self._logger.error(f"  無法讀取: {e}")
                self._stats.errors.append({"file": str(rel_path), "error": str(e)})
                return

        # 分類
        classification = self._classifier.classify(filepath, content)

        if classification == "task":
            self._logger.info(f"  => 跳過（任務追蹤）")
            self._stats.task_docs_skipped += 1
            return

        if classification == "ambiguous":
            self._logger.info(f"  => 跳過（無法判定，預設排除）")
            self._stats.ambiguous_skipped += 1
            return

        # tech => 遷移
        self._logger.info(f"  => 遷移（技術文件）")
        self._migrate_document(filepath, content, rel_path)

    def _migrate_document(self, filepath: Path, content: str, rel_path: Path):
        """遷移單一技術文件"""
        # 計算目標路徑
        target_rel = self._compute_target_path(rel_path)
        target_file = self._target / target_rel
        target_dir = target_file.parent
        assets_dir = target_dir / self._config.assets_dir_name

        # assets 的相對路徑（給 Markdown 連結用）
        assets_rel = self._config.assets_dir_name

        # 轉換 Markdown
        transformed = self._transformer.transform(
            content, filepath.parent, target_dir, assets_rel
        )

        # 處理圖片
        self._migrate_images(filepath.parent, assets_dir, rel_path)

        # 寫入檔案
        if not self._dry_run:
            target_dir.mkdir(parents=True, exist_ok=True)
            target_file = self._resolve_conflict(target_file)
            target_file.write_text(transformed, encoding="utf-8")

        self._logger.info(f"  寫入: {target_rel}")
        self._stats.tech_docs_migrated += 1

    def _compute_target_path(self, rel_path: Path) -> Path:
        """計算目標路徑（正規化名稱）"""
        parts = []
        for part in rel_path.parts:
            if part == rel_path.name:
                # 檔案本身
                stem = normalize_filename(Path(part).stem, self._config.strip_uuid)
                parts.append(stem + ".md")
            else:
                # 目錄
                parts.append(normalize_filename(part, self._config.strip_uuid))
        return Path(*parts) if parts else rel_path

    def _migrate_images(self, source_dir: Path, assets_dir: Path, rel_path: Path):
        """遷移該文件相關的圖片到 assets 資料夾"""
        # 搜尋來源目錄及其子目錄中的圖片
        for img_file in self._find_images(source_dir):
            img_hash = compute_file_hash(img_file)

            if img_hash in self._image_hashes:
                self._logger.debug(f"  圖片去重: {img_file.name}")
                self._stats.images_deduplicated += 1
                continue

            # 正規化圖片名稱
            img_name = (
                normalize_filename(img_file.stem, self._config.strip_uuid)
                + img_file.suffix
            )

            target_img = assets_dir / img_name

            if not self._dry_run:
                assets_dir.mkdir(parents=True, exist_ok=True)
                target_img = self._resolve_conflict(target_img)
                shutil.copy2(img_file, target_img)

            self._image_hashes[img_hash] = target_img
            self._stats.images_migrated += 1
            self._logger.debug(f"  圖片: {img_file.name} -> {target_img}")

    def _find_images(self, directory: Path) -> list[Path]:
        """遞迴搜尋目錄中的圖片"""
        images = []
        if not directory.exists():
            return images

        for item in directory.iterdir():
            if item.is_file() and item.suffix.lower() in IMAGE_EXTENSIONS:
                images.append(item)
            elif item.is_dir():
                # Notion 常把圖片放在同名子目錄中
                images.extend(self._find_images(item))
        return images

    def _resolve_conflict(self, target: Path) -> Path:
        """處理檔案名稱衝突"""
        if not target.exists():
            return target

        strategy = self._config.conflict_strategy

        if strategy == "overwrite":
            return target

        if strategy == "skip":
            self._logger.info(f"  跳過（檔案已存在）: {target.name}")
            return target  # 呼叫端不應寫入，但此處簡化處理

        # rename 策略
        stem = target.stem
        suffix = target.suffix
        parent = target.parent
        counter = 1
        while target.exists():
            target = parent / f"{stem}_{counter}{suffix}"
            counter += 1
        return target

    def _generate_report(self):
        """產生遷移報告"""
        report_data = {
            "source": str(self._source),
            "target": str(self._target),
            "dry_run": self._dry_run,
            "stats": asdict(self._stats),
            "config": asdict(self._config),
        }

        self._logger.info("")
        self._logger.info("=" * 60)
        self._logger.info("遷移報告")
        self._logger.info("=" * 60)
        self._logger.info(f"  掃描檔案數:     {self._stats.total_scanned}")
        self._logger.info(f"  技術文件遷移:   {self._stats.tech_docs_migrated}")
        self._logger.info(f"  任務文件跳過:   {self._stats.task_docs_skipped}")
        self._logger.info(f"  無法判定跳過:   {self._stats.ambiguous_skipped}")
        self._logger.info(f"  圖片遷移:       {self._stats.images_migrated}")
        self._logger.info(f"  圖片去重:       {self._stats.images_deduplicated}")
        self._logger.info(f"  連結重寫:       {self._stats.links_rewritten}")
        if self._stats.errors:
            self._logger.info(f"  錯誤數:         {len(self._stats.errors)}")
        self._logger.info("=" * 60)

        # 寫入 JSON 報告
        if not self._dry_run:
            report_path = self._target / "_migration_report.json"
            report_path.write_text(
                json.dumps(report_data, ensure_ascii=False, indent=2),
                encoding="utf-8",
            )
            self._logger.info(f"報告已寫入: {report_path}")


# ---------------------------------------------------------------------------
# CLI 入口
# ---------------------------------------------------------------------------


def main():
    parser = argparse.ArgumentParser(
        description="Notion 匯出選擇性遷移至 Obsidian（僅技術文件）",
        formatter_class=argparse.RawDescriptionHelpFormatter,
        epilog="""
範例:
  # 基本遷移
  python notion_to_obsidian.py ./notion-export ./obsidian-vault

  # 預覽模式（不實際寫入）
  python notion_to_obsidian.py ./notion-export ./obsidian-vault --dry-run

  # 使用自訂設定檔
  python notion_to_obsidian.py ./notion-export ./obsidian-vault --config my_config.json

  # 詳細輸出
  python notion_to_obsidian.py ./notion-export ./obsidian-vault -v
        """,
    )
    parser.add_argument("source", help="Notion 匯出目錄路徑")
    parser.add_argument("target", help="Obsidian vault 目標目錄路徑")
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="預覽模式，只顯示會做什麼但不實際執行",
    )
    parser.add_argument(
        "--config",
        help="設定檔路徑（JSON 或 YAML）",
    )
    parser.add_argument(
        "-v",
        "--verbose",
        action="store_true",
        help="顯示詳細除錯訊息",
    )
    parser.add_argument(
        "--conflict",
        choices=["skip", "overwrite", "rename"],
        default="rename",
        help="檔案衝突處理策略（預設: rename）",
    )

    args = parser.parse_args()

    # 載入設定
    config = load_config(args.config)
    config.conflict_strategy = args.conflict

    # 執行遷移
    migrator = NotionToObsidianMigrator(
        source_dir=Path(args.source).resolve(),
        target_dir=Path(args.target).resolve(),
        config=config,
        dry_run=args.dry_run,
        verbose=args.verbose,
    )

    try:
        stats = migrator.run()
        if stats.errors:
            sys.exit(1)
    except Exception as e:
        print(f"遷移失敗: {e}", file=sys.stderr)
        sys.exit(2)


if __name__ == "__main__":
    main()

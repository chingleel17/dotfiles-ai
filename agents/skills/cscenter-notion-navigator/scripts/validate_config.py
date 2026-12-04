#!/usr/bin/env python3
"""Validate cscenter-notion-navigator local config file."""

from __future__ import annotations

import argparse
import re
import sys
from pathlib import Path


REQUIRED_KEYS = [
    "DEMAND_DATABASE_URL",
    "DEMAND_DATABASE_ID",
    "DEFAULT_PROJECT_NAME",
    "DEFAULT_PROJECT_PAGE_ID",
    "REQUIRED_FIELDS",
]

PLACEHOLDER_TOKENS = ["xxxxxxxx", "example", "your-"]


def parse_markdown_pairs(text: str) -> dict[str, str]:
    pairs: dict[str, str] = {}
    pattern = re.compile(r"^\s*-\s*([A-Z0-9_]+)\s*:\s*(.+?)\s*$")

    for line in text.splitlines():
        match = pattern.match(line)
        if not match:
            continue
        key, value = match.groups()
        pairs[key] = value.strip()

    return pairs


def is_placeholder(value: str) -> bool:
    lowered = value.lower()
    return any(token in lowered for token in PLACEHOLDER_TOKENS)


def main() -> int:
    parser = argparse.ArgumentParser(description="Validate NOTION_CONFIG.local.md")
    parser.add_argument(
        "--config", required=True, help="Path to NOTION_CONFIG.local.md"
    )
    args = parser.parse_args()

    config_path = Path(args.config)
    if not config_path.exists():
        print(f"ERROR: config file not found: {config_path}")
        return 1

    data = parse_markdown_pairs(config_path.read_text(encoding="utf-8"))

    missing = [key for key in REQUIRED_KEYS if key not in data]
    if missing:
        print("ERROR: missing required keys:")
        for key in missing:
            print(f"- {key}")
        return 1

    placeholders = [key for key in REQUIRED_KEYS if is_placeholder(data.get(key, ""))]
    if placeholders:
        print("ERROR: required keys still use placeholder values:")
        for key in placeholders:
            print(f"- {key}: {data[key]}")
        return 1

    print("OK: config contains all required keys.")
    return 0


if __name__ == "__main__":
    sys.exit(main())

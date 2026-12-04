"""
scan_diff.py

唯讀掃描 git diff，輸出可疑問題清單（不修改任何檔案）。

用法：
    python scan_diff.py --scope staged --format markdown
    python scan_diff.py --scope unstaged --format json
    python scan_diff.py --scope both --format markdown
    python scan_diff.py --base main --target HEAD --format markdown
"""

from __future__ import annotations

import argparse
import json
import re
import subprocess
import sys


SEVERITY_TO_PRIORITY = {
    "Critical": "P0",
    "High": "P1",
    "Medium": "P2",
    "Low": "P3",
}


def resolve_commit(ref: str) -> None:
    result = subprocess.run(
        ["git", "rev-parse", "--verify", f"{ref}^{{commit}}"],
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
    )
    if result.returncode != 0:
        raise RuntimeError(result.stderr.strip() or f"invalid git ref: {ref}")


def run_git_diff(scope: str, base: str | None = None, target: str = "HEAD") -> str:
    if base:
        resolve_commit(base)
        resolve_commit(target)
        cmd = ["git", "diff", "-U0", f"{base}...{target}"]
    elif scope == "staged":
        cmd = ["git", "diff", "--staged", "-U0"]
    elif scope == "unstaged":
        cmd = ["git", "diff", "-U0"]
    else:
        staged = subprocess.run(
            ["git", "diff", "--staged", "-U0"],
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
        )
        unstaged = subprocess.run(
            ["git", "diff", "-U0"],
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
        )
        if staged.returncode != 0:
            raise RuntimeError(staged.stderr.strip() or "git diff --staged failed")
        if unstaged.returncode != 0:
            raise RuntimeError(unstaged.stderr.strip() or "git diff failed")
        return (staged.stdout or "") + "\n" + (unstaged.stdout or "")

    result = subprocess.run(
        cmd,
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
    )
    if result.returncode != 0:
        raise RuntimeError(result.stderr.strip() or "git diff failed")
    return result.stdout or ""


def classify_issue(line: str) -> tuple[str, str, str] | None:
    rules: list[tuple[str, str, str, re.Pattern[str]]] = [
        (
            "Debug 殘留",
            "Medium",
            "移除或改為正式 logger",
            re.compile(r"\bconsole\.(log|debug|trace)\s*\("),
        ),
        ("Debug 殘留", "Medium", "移除除錯輸出", re.compile(r"\bdd\s*\(")),
        ("Debug 殘留", "Low", "避免保留 debugger", re.compile(r"\bdebugger\b")),
        (
            "冗餘日誌",
            "Low",
            "確認是否必要，否則刪除",
            re.compile(r"\b(console\.error|print_r|var_dump|dump)\s*\("),
        ),
        (
            "可疑註解",
            "Low",
            "更新或移除過期註解",
            re.compile(r"(TODO:?\s*remove|FIXME|HACK)", re.IGNORECASE),
        ),
        (
            "命名怪異",
            "Low",
            "改為語意化命名",
            re.compile(r"\b(const|let|var)\s+(tmp\d*|aa|bb|x|y|z)\b"),
        ),
        (
            "例外處理",
            "High",
            "至少記錄並回傳可追蹤錯誤資訊",
            re.compile(r"\bcatch\s*\(\s*\)\s*\{\s*\}"),
        ),
        (
            "例外處理",
            "High",
            "避免吞掉例外，補上處理邏輯",
            re.compile(r"\bcatch\s*\([^)]*\)\s*\{\s*\}"),
        ),
    ]

    for issue_type, severity, suggestion, pattern in rules:
        if pattern.search(line):
            return issue_type, severity, suggestion
    return None


def scan_diff_text(diff_text: str) -> list[dict[str, str]]:
    issues: list[dict[str, str]] = []
    current_file = "unknown"
    current_line = 0

    hunk_re = re.compile(r"^@@\s+\-\d+(?:,\d+)?\s+\+(\d+)(?:,\d+)?\s+@@")

    for raw in diff_text.splitlines():
        if raw.startswith("+++ b/"):
            current_file = raw[6:]
            continue

        hunk_match = hunk_re.match(raw)
        if hunk_match:
            current_line = int(hunk_match.group(1))
            continue

        if raw.startswith("+") and not raw.startswith("+++"):
            content = raw[1:]
            matched = classify_issue(content)
            if matched:
                issue_type, severity, suggestion = matched
                issues.append(
                    {
                        "type": issue_type,
                        "location": f"{current_file}:{current_line}",
                        "message": content.strip()[:180],
                        "severity": severity,
                        "priority": SEVERITY_TO_PRIORITY[severity],
                        "suggestion": suggestion,
                    }
                )
            current_line += 1
            continue

        if raw.startswith(" "):
            current_line += 1

    return issues


def render_markdown(issues: list[dict[str, str]], scope: str) -> str:
    if not issues:
        return f"Code Review 掃描結果（範圍: {scope}）\n\n未發現顯性問題。"

    counts = {"Critical": 0, "High": 0, "Medium": 0, "Low": 0}
    for issue in issues:
        counts[issue["severity"]] += 1

    lines = [
        f"Code Review 掃描結果（範圍: {scope}）",
        "",
        f"Summary: Critical={counts['Critical']}, High={counts['High']}, Medium={counts['Medium']}, Low={counts['Low']}",
        "",
        "| # | 類型 | 檔案:行號 | 問題描述 | 嚴重性 | 優先序 | 建議 |",
        "|---|---|---|---|---|---|---|",
    ]

    sorted_issues = sorted(
        issues, key=lambda x: (x["priority"], x["severity"], x["location"])
    )
    for idx, issue in enumerate(sorted_issues, start=1):
        lines.append(
            f"| {idx} | {issue['type']} | {issue['location']} | {issue['message'].replace('|', '\\|')} | {issue['severity']} | {issue['priority']} | {issue['suggestion']} |"
        )

    lines.extend(
        [
            "",
            "此結果僅為自動掃描；仍需再進行邏輯與流程衝突的人工作業檢查。",
            "是否要我接著依這份清單進行人工邏輯 review（仍不直接修正）？",
        ]
    )
    return "\n".join(lines)


def main() -> None:
    parser = argparse.ArgumentParser(description="Read-only git diff scanner")
    range_group = parser.add_mutually_exclusive_group()
    range_group.add_argument(
        "--scope", choices=["staged", "unstaged", "both"]
    )
    range_group.add_argument(
        "--base", help="fixed point for a three-dot diff against --target"
    )
    parser.add_argument(
        "--target", default="HEAD", help="target ref used with --base (default: HEAD)"
    )
    parser.add_argument("--format", choices=["markdown", "json"], default="markdown")
    args = parser.parse_args()
    scope = f"{args.base}...{args.target}" if args.base else (args.scope or "staged")
    try:
        diff_text = run_git_diff(args.scope or "staged", args.base, args.target)
    except RuntimeError as exc:
        print(f"ERROR: {exc}", file=sys.stderr)
        sys.exit(1)

    if not diff_text.strip():
        print(f"指定範圍（{scope}）目前沒有可審查的變更。")
        sys.exit(0)

    issues = scan_diff_text(diff_text)
    if args.format == "json":
        print(
            json.dumps(
                {"scope": scope, "issues": issues}, ensure_ascii=False, indent=2
            )
        )
    else:
        print(render_markdown(issues, scope))


if __name__ == "__main__":
    main()

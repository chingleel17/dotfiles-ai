#!/usr/bin/env bash
# link.bat 的 macOS / Linux 對應版本，連結行為需與 link.bat 保持一致。
set -u

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ABS_SRC_ROOT="$(cd "$SCRIPT_DIR/../agents" && pwd)"
ABS_CMD_ROOT="$ABS_SRC_ROOT/commands"

# 內含逐一連結的目錄，需列舉其下每個項目
LINK_CONTAINERS=(
    "$HOME/.claude/skills"
    "$HOME/.copilot/skills"
    "$HOME/.codex/skills"
    "$HOME/.agents/skills"
)

# 單獨建立的連結，檢查連結自身是否失效
SINGLE_LINKS=(
    "$HOME/.claude/CLAUDE.md"
    "$HOME/.claude/agents"
    "$HOME/.claude/commands"
    "$HOME/.copilot/agents"
    "$HOME/.copilot/instructions"
    "$HOME/.copilot/commits"
    "$HOME/.config/opencode/agents"
    "$HOME/.config/opencode/commands"
)

link_path() {
    local src="$1" dst="$2"
    # -L 涵蓋死連結：-e 對死連結為假，會誤判為不存在
    if [ -e "$dst" ] || [ -L "$dst" ]; then
        echo "[SKIP] $dst"
        return
    fi
    mkdir -p "$(dirname "$dst")"
    if ln -s "$src" "$dst"; then
        echo "[OK]   $dst -> $src"
    else
        echo "[FAIL] $dst -> $src"
    fi
}

link_skills() {
    local dst_root="$1" s name
    for s in "$ABS_SRC_ROOT"/skills/*/; do
        s="${s%/}"
        name="$(basename "$s")"
        [ "$name" = ".shared" ] && continue
        link_path "$s" "$dst_root/skills/$name"
    done
}

do_link_opencode() {
    local dst_root="$HOME/.config/opencode"
    mkdir -p "$dst_root"
    link_path "$ABS_SRC_ROOT/agents" "$dst_root/agents"
    link_path "$ABS_CMD_ROOT" "$dst_root/commands"
    # instructions 不連結：opencode.json 指向 ~/.agents/instructions/AGENTS.md
    # skills 連到 ~/.agents/skills：opencode 直接讀取該路徑
    mkdir -p "$HOME/.agents"
    link_skills "$HOME/.agents"
}

do_link_copilot() {
    local dst_root="$HOME/.copilot" s name
    mkdir -p "$dst_root"
    link_path "$ABS_SRC_ROOT/agents" "$dst_root/agents"
    link_path "$ABS_SRC_ROOT/instructions" "$dst_root/instructions"
    link_path "$ABS_SRC_ROOT/commits" "$dst_root/commits"
    # 與 link.bat 一致：Copilot 不排除 .shared
    for s in "$ABS_SRC_ROOT"/skills/*/; do
        s="${s%/}"
        name="$(basename "$s")"
        link_path "$s" "$dst_root/skills/$name"
    done
}

do_link_claude() {
    local dst_root="$HOME/.claude"
    mkdir -p "$dst_root"
    link_path "$ABS_SRC_ROOT/instructions/AGENTS.md" "$dst_root/CLAUDE.md"
    link_path "$ABS_SRC_ROOT/agents" "$dst_root/agents"
    link_path "$ABS_CMD_ROOT" "$dst_root/commands"
    link_skills "$dst_root"
}

do_link_codex() {
    local dst_root="$HOME/.codex"
    mkdir -p "$dst_root"
    link_skills "$dst_root"
    echo "[NOTE] Codex global instructions: edit $dst_root/AGENTS.md manually"
}

DEAD_LINKS=()

collect_dead() {
    local p="$1"
    # 是符號連結但目標不存在
    if [ -L "$p" ] && [ ! -e "$p" ]; then
        DEAD_LINKS+=("$p")
    fi
}

scan_dead_links() {
    local dir entry link
    DEAD_LINKS=()
    for dir in "${LINK_CONTAINERS[@]}"; do
        [ -d "$dir" ] || continue
        for entry in "$dir"/* "$dir"/.[!.]*; do
            [ -e "$entry" ] || [ -L "$entry" ] || continue
            collect_dead "$entry"
        done
    done
    for link in "${SINGLE_LINKS[@]}"; do
        collect_dead "$link"
    done

    if [ "${#DEAD_LINKS[@]}" -eq 0 ]; then
        echo "No dead links found."
        return 1
    fi
    echo
    echo "Dead links found: ${#DEAD_LINKS[@]}"
    echo
    local d
    for d in "${DEAD_LINKS[@]}"; do
        echo "  $d"
        echo "         -> $(readlink "$d") (missing)"
    done
    echo
    return 0
}

apply_clean() {
    local removed=0 failed=0 d
    for d in "${DEAD_LINKS[@]}"; do
        # rm 對符號連結只移除連結本身
        if rm "$d"; then
            echo "  [OK]   removed $d"
            removed=$((removed + 1))
        else
            echo "  [FAIL] $d"
            failed=$((failed + 1))
        fi
    done
    echo
    echo "Removed $removed, failed $failed."
}

prompt_clean() {
    echo
    scan_dead_links || return 0
    local ans
    read -r -p "Remove dead links listed above? (y/N): " ans
    case "$ans" in
        y | Y) apply_clean ;;
    esac
}

clean_only() {
    scan_dead_links || return 0
    apply_clean
}

echo
echo "Select link target:"
echo "  1. OpenCode       (~/.config/opencode)"
echo "  2. Copilot CLI    (~/.copilot)"
echo "  3. Claude Code    (~/.claude)"
echo "  4. Codex          (~/.codex)"
echo "  5. All"
echo "  6. Clean dead links only"
echo
read -r -p "Enter choice (1/2/3/4/5/6): " choice

case "$choice" in
    1) do_link_opencode; prompt_clean ;;
    2) do_link_copilot; prompt_clean ;;
    3) do_link_claude; prompt_clean ;;
    4) do_link_codex; prompt_clean ;;
    5) do_link_opencode; do_link_copilot; do_link_claude; do_link_codex; prompt_clean ;;
    6) clean_only ;;
    *) echo "Invalid choice."; exit 1 ;;
esac

echo "Done."

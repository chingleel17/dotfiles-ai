#!/bin/bash
export LANG=en_US.UTF-8
export LC_ALL=en_US.UTF-8

# 依賴檢查：缺 jq 時直接印出提示並離開，避免整條 statusLine 靜默空白
if ! command -v jq >/dev/null 2>&1; then
    printf '\e[31m[statusline] 找不到 jq，請安裝後重啟終端機/Claude Code（brew install jq / winget install jqlang.jq）\e[0m\n'
    exit 0
fi

# ANSI 色碼（純變數，不再用 $(printf ...) 產生 subshell）
C_RESET=$'\e[0m'
C_BOLD=$'\e[1m'
C_CYAN=$'\e[96m'
C_GREEN=$'\e[32m'
C_GREEN_B=$'\e[92m'
C_YELLOW=$'\e[33m'
C_ORANGE=$'\e[38;5;208m'
C_RED=$'\e[31m'
C_MAGENTA=$'\e[35m'
C_WHITE=$'\e[37m'
C_WHITE_B=$'\e[97m'
C_BLUE=$'\e[94m'

input=$(cat)

# 進度條函數（純字串拼接，不 fork）
make_bar() {
    local pct=$1
    local fill_color=$2
    local filled=$(( (pct * 5) / 100 ))
    [ $filled -gt 5 ] && filled=5

    local bar="$fill_color"
    for ((i=0; i<filled; i++)); do bar+='█'; done
    bar+="$C_WHITE"
    for ((i=filled; i<5; i++)); do bar+='░'; done
    bar+="$C_RESET"
    printf '%s' "$bar"
}

pct_color() {
    local pct=$1
    if [ $pct -lt 50 ]; then
        printf '%s' "$C_GREEN_B"
    elif [ $pct -lt 75 ]; then
        printf '%s' "$C_YELLOW"
    elif [ $pct -lt 90 ]; then
        printf '%s' "$C_ORANGE"
    else
        printf '%s' "$C_RED"
    fi
}

# 一次 jq 呼叫取出所有欄位（TSV），取代原本 8 次個別 jq 呼叫
IFS=$'\t' read -r repo_name model_name ctx_pct five_pct effort cwd cost duration_ms <<< "$(
    echo "$input" | jq -r '[
        (.workspace.repo.name // ""),
        (.model.display_name // ""),
        (.context_window.used_percentage // 0),
        (.rate_limits.five_hour.used_percentage // 0),
        (.effort.level // ""),
        (.cwd // ""),
        (.cost.total_cost_usd // 0),
        (.cost.total_duration_ms // 0)
    ] | @tsv' 2>/dev/null
)"

# 取分支（僅在必要時 fork 一次 git）
branch=""
[ -n "$cwd" ] && [ -d "$cwd" ] && branch=$(git -C "$cwd" rev-parse --abbrev-ref HEAD 2>/dev/null)

# 組合
parts=()

# 專案 + 分支
[ -n "$repo_name" ] && parts+=("📁 ${C_CYAN}${C_BOLD}${repo_name}${C_RESET}")
[ -n "$branch" ] && parts+=("🌿 ${C_GREEN}${C_BOLD}${branch}${C_RESET}")

# 模型 + 思考等級 + context
if [ -n "$model_name" ]; then
    model_lower=$(echo "$model_name" | tr '[:upper:]' '[:lower:]')
    case "$model_lower" in
        *opus*)   mcolor="$C_MAGENTA" ;;
        *sonnet*) mcolor="$C_CYAN" ;;
        *haiku*)  mcolor="$C_GREEN_B" ;;
        *fable*)  mcolor="$C_ORANGE" ;;
        *)        mcolor="$C_WHITE" ;;
    esac

    # 去掉版本號（例如 "Sonnet 4.6" → "Sonnet"）
    model_short=$(echo "$model_name" | sed 's/ [0-9].*//')
    model_part="${mcolor}${C_BOLD}[${model_short}]${C_RESET}"

    # 思考等級縮寫
    case "$effort" in
        low)    effort_label="low"  ; ecolor="$C_GREEN_B" ;;
        medium) effort_label="med"  ; ecolor="$C_YELLOW" ;;
        high)   effort_label="high" ; ecolor="$C_ORANGE" ;;
        xhigh)  effort_label="x-h"  ; ecolor="$C_RED" ;;
        max)    effort_label="max"  ; ecolor="$C_MAGENTA" ;;
        auto)   effort_label="auto" ; ecolor="$C_CYAN" ;;
        *)      effort_label="" ;;
    esac
    [ -n "$effort_label" ] && model_part+=" ${ecolor}${effort_label}${C_RESET}"

    if [ "$ctx_pct" != "0" ] && [ -n "$ctx_pct" ]; then
        pct_val=$((ctx_pct))
        bar=$(make_bar $pct_val "$(pct_color $pct_val)")
        color=$(pct_color $pct_val)
        model_part+=" $bar ${color}${pct_val}%${C_RESET}"
    fi

    parts+=("$model_part")
fi

# 5h
if [ "$five_pct" != "0" ] && [ -n "$five_pct" ]; then
    pct_val=$((five_pct))
    if [ $pct_val -lt 70 ]; then
        fill_color="$C_BLUE"
    elif [ $pct_val -lt 90 ]; then
        fill_color="$C_ORANGE"
    else
        fill_color="$C_RED"
    fi
    bar=$(make_bar $pct_val "$fill_color")
    five_part="${C_WHITE_B}5h${C_RESET} $bar ${fill_color}${pct_val}%${C_RESET}"
    parts+=("$five_part")
fi

# 成本 + 持續時間
cost_fmt=$(printf '$%.2f' "$cost")
duration_sec=$((duration_ms / 1000))
mins=$((duration_sec / 60))
secs=$((duration_sec % 60))
cost_part="${C_YELLOW}💰${cost_fmt}${C_RESET} ${C_WHITE}⏱${C_RESET}${C_WHITE_B} ${mins}m${secs}s${C_RESET}"
# parts+=("$cost_part")

# 輸出
sep=" ${C_WHITE}|${C_RESET} "
printf "%s" "${parts[0]}"
for ((i=1; i<${#parts[@]}; i++)); do
    printf "%s" "$sep${parts[$i]}"
done
printf "\n"

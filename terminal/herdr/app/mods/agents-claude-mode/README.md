# Agents Claude Mode

> 用 Herdr App Agents 側欄的名稱顏色辨識 Claude Code 權限模式。

繁體中文 | [English](README.en.md)

## 安裝與使用

1. 執行 `node scripts/link.mjs --platform claude,herdr-app`。Windows 連結權限請參考[環境設定](../../../../../docs/setup.md)。
2. 將 [Claude Code 設定範例](../../../../../settings/claude/settings.json)中呼叫 `herdr-claude-mode.mjs` 的四個 hook 項目合併至 `~/.claude/settings.json` 的對應事件，保留原有 hooks。
3. 在使用中的 `layouts/<名稱>.json`，將 Agents 區塊的 `content.mod` 從 `agents` 改成 `agents-claude-mode`。若使用 App 內建版面，先複製成自訂版面。

## 顏色與更新時機

自動使用佈景主題的黃色，接受編輯使用紫色，手動使用灰色。優先順序檢視與釘選列會替 Repo（Space）名稱上色；子列依各自終端回報的模式上色。未回報、其他模式和非 Claude Code 列維持原色。

啟動或恢復對話後即可回報。只按 `Shift+Tab` 切換模式時不會立即更新；送出訊息或完成回覆時才會更新。名稱顏色只在側欄展開時看得到。

## 來源與授權

衍生自 Herdr App v0.1.18 的 Agents mod，授權見 [LICENSE](LICENSE)。

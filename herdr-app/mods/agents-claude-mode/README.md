# Agents Claude Mode

> 以兩行式版面整理 Herdr App 的 Agents 側欄，並用 Repo 名稱顏色辨識 Claude Code 權限模式。

繁體中文 | [English](README.en.md)

## 安裝與使用

1. 執行 `node scripts/link.mjs --platform claude,herdr-app`。Windows 連結權限請參考[環境設定](../../../docs/setup.md)。
2. 將 [Claude Code 設定範例](../../../settings/claude/settings.json)中呼叫 `herdr-claude-mode.mjs` 的四個 hook 項目合併至 `~/.claude/settings.json` 的對應事件，保留原有 hooks。
3. 在使用中的 `layouts/<名稱>.json`，將 Agents 區塊的 `content.mod` 從 `agents` 改成 `agents-claude-mode`。若使用 App 內建版面，先複製成自訂版面。

## 版面

以下適用於優先順序檢視：

- 每列第一行是對話標題，第二行是 Repo（Space）名稱與距離上次狀態變更的時間。釘選列在依 Space 分組時也採用兩行。
- 需要處理的 agent 固定排在最上方的「Needs you」，包含已釘選的 agent。
- 未釘選且閒置超過 1 天的 agent 會收進「Idle over 1 day」，預設收合，點擊標題可展開。正在檢視的 agent 仍會顯示。

## 顏色與更新時機

自動使用佈景主題的黃色，接受編輯使用紫色，手動使用灰色。優先順序檢視與釘選列會替第二行的 Repo（Space）名稱上色；標題與子代理列維持中性色。未回報、其他模式和非 Claude Code 列維持原色。

啟動或恢復對話後即可回報。只按 `Shift+Tab` 切換模式時不會立即更新；送出訊息或完成回覆時才會更新。名稱顏色只在側欄展開時看得到。

## 來源與授權

衍生自 Herdr App v0.1.18 的 Agents mod，授權見 [LICENSE](LICENSE)。

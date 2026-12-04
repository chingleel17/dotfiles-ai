# herdr TUI（舊版）

舊版 `herdr` 是終端機多工器。指令、ID 與環境變數都和 herdr-core 不通用。

## Pane 內模式（`HERDR_ENV=1`）

執行 `herdr --skill`，以它的輸出作為與版本相符的權威流程。這個模式下可以使用 `--current`、`HERDR_PANE_ID`、`HERDR_WORKSPACE_ID`。

## 外部 client 模式（沒有 `HERDR_ENV`，且使用者明確要求操作 TUI）

CLI 會連到預設 socket（Windows 上是 named pipe），操作的是使用者正在使用的 session。官方 skill 規定不在 pane 內就要停止；只有在使用者擁有這個 server 並明確要求時，才能使用這個模式，回報時也要說明是以外部 client 身分操作。

此模式沒有呼叫端 pane，所以不能用 `--current`；省略 pane 參數時，指令會作用在 UI 目前聚焦的 pane，那可能是使用者正在用的 pane。

1. **探索（唯讀）**：先 `herdr status` 確認 server 在執行，再用 `herdr workspace list`、`herdr tab list --workspace <id>`、`herdr pane list --workspace <id>` 和 `herdr agent list`，依 cwd 或 label 找出對應專案的 workspace。找不到就問使用者。
2. **建立自己的 tab**：不要 split 使用者的 pane，也不要在使用者的 pane 中送輸入。

   ```powershell
   $j = herdr tab create --workspace <id> --cwd <path> --label <label> --no-focus | ConvertFrom-Json
   $j.result.tab.tab_id; $j.result.root_pane.pane_id
   ```

3. **啟動 agent**：

   ```powershell
   herdr agent start <name> --kind <kind> --pane <pane_id> --timeout 60000
   ```

   `agent start` 會自己等 agent 就緒，不需要先用 `pane wait-output` 比對 shell 提示字元；實測 `PS .*>` 這類 regex 會逾時。`name` 需符合 `[a-z][a-z0-9_-]{0,31}`，並且在現有 agent 中唯一。

4. **送出工作**：

   ```powershell
   herdr agent prompt <name> $prompt --wait --timeout 600000
   ```

   - 回傳 `agent_prompt_stalled` 不代表沒送達：opencode 的 slash 指令常常在 5 秒內還沒回報 `working`。先 `herdr agent read <name> --source visible`；畫面若有 `esc interrupt`，代表正在執行，改用 `herdr agent wait <name> --timeout 600000`，不要重送。
   - `done` 不代表全部完成：畫面若有 `↓ 1 subagent`，表示子代理還在背景執行，要繼續確認，例如檢查預期產出的檔案是否出現。

5. **處理 `blocked`**：`agent read` 看清楚畫面；在已授權範圍內才用 `agent send-keys` 或 `agent prompt` 回答，否則先問使用者。
6. **驗證**：用 git 或檔案工具確認實際變更。
7. **收尾**：驗證通過後，執行 `herdr tab close <自建 tab_id>`。

## 注意

- 在 Herdr pane 內啟動另一個 herdr client 會被巢狀啟動保護擋下；需要啟動時，先清除 `HERDR_*` 環境變數。
- Agent kind 選擇：OpenCode 的整合 plugin 會直接回報狀態；Claude 的狀態依賴畫面偵測。

# Quota

> 讓 AI agent 自己查詢 Claude 與 ChatGPT 訂閱帳號的用量，到達指定水位就停下來。

繁體中文 | [English](README.en.md)

## 為什麼做這個工具

把出題、整理爬取資料這類長任務交給 agent 時，很難事先知道 100 題會用掉多少額度。用時間或數量當停止點都不準，放著跑又可能把額度用光，輪到自己要用時就沒得用。

口頭交代「5h 用到 70% 就停」也行不通，因為 agent 看不到帳號用量，只能推估。這個工具讓它查得到實際數字。

## 實際用起來

安裝 skill 後，直接在任務裡說明上限：

> 產出 100 題，Claude 的 5h 用到 70% 或 week 用到 60% 就停。

agent 會分批執行，每批結束後查一次用量，達到上限就保存進度並回報。也可以自己在終端機查詢：

```console
$ node scripts/quota.mjs check claude --5h 70 --week 60
OK claude｜5h 53%（上限 70%，12/31 12:00 重置）｜week 39%（上限 60%，01/06 00:00 重置）

$ node scripts/quota.mjs check chatgpt --week 60
OK chatgpt｜week 22%（上限 60%，01/06 10:12 重置）
```

| 結果 | 結束碼 | 意思 |
| --- | --- | --- |
| `OK` | 0 | 未達上限，可以繼續 |
| `STOP` | 10 | 任一視窗達到上限，或額度已用盡 |
| `UNKNOWN` | 20 | 查不到用量，不應視為可以繼續 |

參數錯誤時結束碼為 2。未指定上限時，`claude` 預設為 5h 70%、week 60%，`chatgpt` 預設為 week 60%。只要指定其中一個，就只檢查指定的視窗。

## 開始使用

需要 Node.js。有安裝並開啟 [SessionHub](https://github.com/chingleel17/SessionHub) 時會直接使用它的用量資料；為了在它沒開時也能查詢，請安裝對應的 CLI，並以訂閱帳號登入：

- `claude`：[Claude Code](https://code.claude.com/docs)
- `chatgpt`：[Codex CLI](https://github.com/openai/codex)。在 OpenCode 使用 ChatGPT 時也是透過它查詢，兩邊必須登入同一個帳號。

沒有其他套件依賴。連結到各 AI 平台的方式見[環境設定](../../../docs/setup.md)；只想用 CLI 的話，單獨複製 `scripts/quota.mjs` 即可。

## 運作方式

依序嘗試以下來源：

1. **SessionHub 快照**：讀取本機的 `activity-snapshot.json`，不連網也不消耗額度。用量必須是 5 分鐘內查到的（依快照的 `fetchedAt`），否則改用下一個來源。
2. **本機快取**：1 分鐘內查過的結果。
3. **直接查詢**：透過各平台的 CLI。

直接查詢的方式如下：

- **Claude**：送出一次最小的 Haiku 請求，從回應附帶的 `rate_limit_event` 取得用量。每次查詢會消耗極少量額度（實測約等值 0.0002 美元）；若當下沒有進行中的 5h 視窗，也可能因此開始計時。
- **ChatGPT**：透過 `codex app-server` 的 `account/rateLimits/read` 查詢，不呼叫模型。
- 查詢結果存在 `~/.cache/quota/`，只包含用量百分比、重置時間與查詢時間。工具不會讀取登入憑證，登入由各 CLI 自行處理。

## 限制

- 數字是整個帳號的用量，無法得知單一任務用了多少。
- 只在批次之間檢查，實際用量可能超出上限最多一批，請預留緩衝。
- 是否停止仍由 agent 遵守，工具本身不會強制中斷任務。
- agent 的沙箱若禁止連網或執行其他 CLI，會得到 `UNKNOWN`。
- `rate_limit_event` 的用量百分比沒有找到官方文件說明，`codex app-server` 則標示為實驗性功能，CLI 更新後可能需要調整。無法解析時會回傳 `UNKNOWN`，不會當成 0%。

import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const MODE_LABEL = "claude.permission-mode";
const EVENTS = new Set(["SessionStart", "UserPromptSubmit", "Stop", "SessionEnd"]);
const TERMINAL_ID = /^t[0-9a-z]+$/;
const SESSION_ID = /^[\w-]+$/;
const MODE = /^[a-zA-Z]+$/;

function reportMode(terminal, event) {
  const { hook_event_name: name, session_id: session, permission_mode: mode } = event;
  if (!EVENTS.has(name) || typeof session !== "string" || !SESSION_ID.test(session) || event.agent_id) return;

  const options = { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], timeout: 1500, windowsHide: true };
  const write = (value) => execFileSync("hc", ["label", terminal, `${MODE_LABEL}=${value}`], options);
  const reportedMode = typeof mode === "string" && MODE.test(mode) ? mode : "";

  if (name === "SessionStart" && event.source !== "compact") {
    // 即使同一個終端接著開另一個會話，也不沿用先前模式。
    write(`${session}:${reportedMode}`);
    return;
  }

  const info = JSON.parse(execFileSync("hc", ["get", terminal, "--json"], options));
  const current = info.labels?.[MODE_LABEL];
  if (!current?.startsWith(`${session}:`)) return;
  if (name === "SessionEnd") write("");
  else if (reportedMode && current !== `${session}:${reportedMode}`) write(`${session}:${reportedMode}`);
}

const terminal = process.env.HC_TERMINAL_ID;
if (TERMINAL_ID.test(terminal ?? "") && process.env.HC_TERMINAL_SOCKET) {
  try {
    reportMode(terminal, JSON.parse(readFileSync(0, "utf8")));
  } catch {
    // 側欄資訊暫時無法回報時，不影響 Claude Code 的互動。
  }
}

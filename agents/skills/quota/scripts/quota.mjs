#!/usr/bin/env node
import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, realpathSync, renameSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const CACHE_DIR = join(homedir(), '.cache', 'quota');
const CACHE_TTL_MS = 60_000;
const SNAPSHOT_TTL_MS = 5 * 60_000;
const TIMEOUT_MS = 45_000;
const WINDOWS = ['5h', 'week'];
// 1 保留給 Node 未預期的錯誤，避免當機被誤認為 STOP。
const EXIT_CODES = { OK: 0, STOP: 10, UNKNOWN: 20 };
const EXIT_USAGE = 2;

const HELP = `用法：quota.mjs check <claude|chatgpt> [--5h <百分比>] [--week <百分比>]

查詢帳號目前的用量，任一視窗達到上限就回傳 STOP。
未指定上限時：claude 為 --5h 70 --week 60，chatgpt 為 --week 60。
有指定任一上限時，只檢查指定的視窗。

結束碼：0 OK、10 STOP、20 UNKNOWN（查不到用量）、2 參數錯誤`;

const isNumber = (value) => typeof value === 'number' && Number.isFinite(value);

function toWindow(percent, resetsAt) {
  return isNumber(percent) ? { percent: Math.round(percent * 10) / 10, resetsAt: isNumber(resetsAt) ? resetsAt : null } : undefined;
}

// blocked 表示服務端已拒絕請求；即使沒有百分比也必須停止。
function toUsage(windows, blocked) {
  const known = Object.fromEntries(Object.entries(windows).filter(([, window]) => window));
  return blocked || Object.keys(known).length ? { windows: known, blocked } : undefined;
}

export function parseClaudeMessage(message) {
  if (message?.type !== 'rate_limit_event') return undefined;
  const info = message.rate_limit_info ?? {};
  const read = (window) => toWindow(isNumber(window?.utilization) ? window.utilization * 100 : undefined, window?.resetsAt);
  return toUsage({ '5h': read(info.unifiedWindows?.five_hour), week: read(info.unifiedWindows?.seven_day) }, info.status === 'rejected');
}

export function parseCodexLimits(limits) {
  const windows = {};
  for (const window of [limits?.primary, limits?.secondary]) {
    const name = { 300: '5h', 10080: 'week' }[window?.windowDurationMins];
    if (name) windows[name] = toWindow(window.usedPercent, window.resetsAt);
  }
  return toUsage(windows, Boolean(limits?.rateLimitReachedType));
}

// SessionHub 的快照。以 fetchedAt 判斷新舊：generatedAt 只代表 App 還在執行，限流時用量可能是舊的。
export function parseSnapshot(snapshot, provider, now) {
  if (snapshot?.version !== 1) return undefined;
  const quota = snapshot.quota?.find((item) => item.provider === provider);
  const age = now - Date.parse(quota?.fetchedAt);
  if (!(age >= 0 && age < SNAPSHOT_TTL_MS)) return undefined;
  const windows = {};
  for (const { label, utilization, resetsAt } of quota.windows) {
    const name = { '5h': '5h', '7d': 'week' }[label];
    if (!name) continue;
    const reset = Date.parse(resetsAt);
    if (reset <= now) return undefined; // 視窗已重置，數字作廢
    windows[name] = toWindow(isNumber(utilization) ? utilization * 100 : undefined, reset / 1000);
  }
  return toUsage(windows, false);
}

function snapshotPaths() {
  const name = 'activity-snapshot.json';
  if (process.env.APPDATA) return [join(process.env.APPDATA, 'SessionHub', name)];
  if (process.platform !== 'darwin') return [join(homedir(), '.local', 'share', 'SessionHub', name)];
  const library = join(homedir(), 'Library');
  return [
    join(library, 'Group Containers', 'group.com.ching.sessionhub', name),
    join(library, 'Application Support', 'SessionHub', name),
  ];
}

function readSnapshot(paths, provider, now) {
  for (const path of paths) {
    try {
      const usage = parseSnapshot(JSON.parse(readFileSync(path, 'utf8')), provider, now);
      if (usage) return usage;
    } catch {
      // 沒有安裝 SessionHub 或格式不符時改用其他來源
    }
  }
  return undefined;
}

function killTree(child) {
  if (process.platform === 'win32') spawnSync('taskkill', ['/T', '/F', '/PID', String(child.pid)], { stdio: 'ignore' });
  else child.kill('SIGKILL');
}

// 逐行讀取 CLI 輸出的 JSON，onMessage 回傳的最後一個值就是結果。
function runJsonLines(command, args, { onStart, onMessage }) {
  return new Promise((resolve, reject) => {
    const options = { cwd: tmpdir(), stdio: ['pipe', 'pipe', 'ignore'], windowsHide: true };
    // Windows 的 npm CLI 是 .cmd，必須透過 shell 執行；args 都是固定字串，沒有外部輸入。
    const child = process.platform === 'win32'
      ? spawn([command, ...args.map((arg) => arg || '""')].join(' '), { ...options, shell: true })
      : spawn(command, args, options);
    let result;
    const timer = setTimeout(() => {
      killTree(child);
      reject(new Error(`${command} 查詢逾時`));
    }, TIMEOUT_MS);
    child.on('error', (error) => {
      clearTimeout(timer);
      reject(new Error(`無法執行 ${command}：${error.message}`));
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      if (result) resolve(result);
      else reject(new Error(`${command} 沒有回傳用量（exit ${code}），請確認已安裝並以訂閱帳號登入`));
    });
    child.stdin.on('error', () => {}); // CLI 提早結束時由 close 回報
    createInterface({ input: child.stdout }).on('line', (line) => {
      let message;
      try {
        message = JSON.parse(line);
      } catch {
        return;
      }
      result = onMessage(message, child.stdin) ?? result;
    });
    onStart(child.stdin);
  });
}

// 用量只會隨 API 回應附上，因此送出一次最小的 haiku 請求；不載入設定、工具與 MCP 以壓低消耗。
function fetchClaude() {
  const args = [
    '-p', 'ok', '--model', 'haiku', '--system-prompt', 'ok', '--tools', '', '--strict-mcp-config',
    '--setting-sources', '', '--no-session-persistence', '--output-format', 'stream-json', '--verbose',
  ];
  return runJsonLines('claude', args, { onStart: (stdin) => stdin.end(), onMessage: parseClaudeMessage });
}

function fetchChatgpt() {
  const send = (stdin, message) => stdin.write(`${JSON.stringify(message)}\n`);
  return runJsonLines('codex', ['app-server'], {
    onStart: (stdin) => send(stdin, { id: 1, method: 'initialize', params: { clientInfo: { name: 'quota', version: '1.0.0' } } }),
    onMessage: (message, stdin) => {
      if (message.id === 1 && message.result) {
        send(stdin, { method: 'initialized' });
        send(stdin, { id: 2, method: 'account/rateLimits/read' });
      } else if (message.id === 1 || message.id === 2) {
        stdin.end(); // app-server 在 stdin 關閉後自行結束
        return parseCodexLimits(message.result?.rateLimits);
      }
      return undefined;
    },
  });
}

const PROVIDERS = {
  claude: { snapshotKey: 'claude', fetch: fetchClaude, limits: { '5h': 70, week: 60 } },
  chatgpt: { snapshotKey: 'codex', fetch: fetchChatgpt, limits: { week: 60 } },
};

export function isFresh(cache, now) {
  const age = now - cache?.fetchedAt;
  return age >= 0 && age < CACHE_TTL_MS
    && Object.values(cache.usage.windows).every(({ resetsAt }) => resetsAt === null || resetsAt * 1000 > now);
}

// 依序使用 SessionHub 快照、本機快取，都沒有才實際查詢。
export async function getUsage(provider, {
  fetch = PROVIDERS[provider].fetch, cacheDir = CACHE_DIR, snapshots = snapshotPaths(), now = Date.now,
} = {}) {
  const shared = readSnapshot(snapshots, PROVIDERS[provider].snapshotKey, now());
  if (shared) return shared;
  const file = join(cacheDir, `${provider}.json`);
  try {
    const cache = JSON.parse(readFileSync(file, 'utf8'));
    if (isFresh(cache, now())) return cache.usage;
  } catch {
    // 沒有快取或內容損壞時重新查詢
  }
  const usage = await fetch();
  try {
    mkdirSync(cacheDir, { recursive: true });
    const temporary = `${file}.${process.pid}.tmp`;
    writeFileSync(temporary, JSON.stringify({ fetchedAt: now(), usage }));
    renameSync(temporary, file);
  } catch {
    // 沙箱可能禁止寫入；快取失敗不影響查詢結果
  }
  return usage;
}

export function evaluate(usage, limits) {
  const names = Object.keys(limits);
  const reached = names.filter((name) => usage.windows[name]?.percent >= limits[name]);
  const missing = names.filter((name) => !usage.windows[name]);
  if (usage.blocked) return { status: 'STOP', reason: '帳號額度已用盡，服務端拒絕請求' };
  if (reached.length) return { status: 'STOP', reason: `${reached.join('、')} 達到上限` };
  if (missing.length) return { status: 'UNKNOWN', reason: `查不到 ${missing.join('、')} 視窗` };
  return { status: 'OK' };
}

function formatTime(seconds) {
  return new Date(seconds * 1000).toLocaleString('zh-TW', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
}

export function formatLine(provider, { status, reason }, usage, limits) {
  const windows = WINDOWS.filter((name) => usage?.windows[name]).map((name) => {
    const { percent, resetsAt } = usage.windows[name];
    const notes = [limits[name] && `上限 ${limits[name]}%`, resetsAt && `${formatTime(resetsAt)} 重置`].filter(Boolean);
    return `${name} ${percent}%${notes.length ? `（${notes.join('，')}）` : ''}`;
  });
  return [`${status} ${provider}`, reason, ...windows].filter(Boolean).join('｜');
}

export function parseCommand(argv) {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: { '5h': { type: 'string' }, week: { type: 'string' }, help: { type: 'boolean', short: 'h' } },
  });
  if (values.help) return { help: true };
  const [command, provider, ...rest] = positionals;
  if (command !== 'check' || !Object.hasOwn(PROVIDERS, provider ?? '') || rest.length) throw new Error('請使用 check claude 或 check chatgpt');
  const limits = {};
  for (const name of WINDOWS) {
    if (values[name] === undefined) continue;
    const limit = Number(values[name]);
    if (!(limit > 0 && limit <= 100)) throw new Error(`--${name} 必須大於 0 且不超過 100`);
    limits[name] = limit;
  }
  return { provider, limits: Object.keys(limits).length ? limits : PROVIDERS[provider].limits };
}

async function main(argv) {
  let options;
  try {
    options = parseCommand(argv);
  } catch (error) {
    console.error(`錯誤：${error.message}\n\n${HELP}`);
    process.exitCode = EXIT_USAGE;
    return;
  }
  if (options.help) {
    console.log(HELP);
    return;
  }
  const { provider, limits } = options;
  let usage;
  let result;
  try {
    usage = await getUsage(provider);
    result = evaluate(usage, limits);
  } catch (error) {
    result = { status: 'UNKNOWN', reason: error.message };
  }
  console.log(formatLine(provider, result, usage, limits));
  process.exitCode = EXIT_CODES[result.status];
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await main(process.argv.slice(2));
}

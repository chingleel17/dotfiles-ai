import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { evaluate, formatLine, getUsage, isFresh, parseClaudeMessage, parseCodexLimits, parseCommand, parseSnapshot } from './quota.mjs';

const usage = (fiveHour, week, blocked = false) => ({
  windows: {
    ...(fiveHour === undefined ? {} : { '5h': { percent: fiveHour, resetsAt: 2000 } }),
    ...(week === undefined ? {} : { week: { percent: week, resetsAt: 9000 } }),
  },
  blocked,
});

test('解析 Claude 的 rate_limit_event', () => {
  const event = (info) => ({ type: 'rate_limit_event', rate_limit_info: info });
  assert.deepEqual(parseClaudeMessage(event({
    status: 'allowed',
    unifiedWindows: { five_hour: { utilization: 0.57, resetsAt: 2000 }, seven_day: { utilization: 0.39, resetsAt: 9000 } },
  })), usage(57, 39));
  assert.deepEqual(parseClaudeMessage(event({ status: 'rejected' })), { windows: {}, blocked: true });
  assert.equal(parseClaudeMessage(event({ status: 'allowed' })), undefined);
  assert.equal(parseClaudeMessage({ type: 'result' }), undefined);
});

test('依視窗長度解析 Codex 用量，不依賴 primary、secondary 的順序', () => {
  const week = { usedPercent: 22, windowDurationMins: 10080, resetsAt: 9000 };
  const fiveHour = { usedPercent: 5, windowDurationMins: 300, resetsAt: 2000 };
  assert.deepEqual(parseCodexLimits({ primary: week, secondary: null, rateLimitReachedType: null }), usage(undefined, 22));
  assert.deepEqual(parseCodexLimits({ primary: fiveHour, secondary: week }), usage(5, 22));
  assert.equal(parseCodexLimits({ primary: week, rateLimitReachedType: 'rate_limit_reached' }).blocked, true);
  assert.equal(parseCodexLimits(undefined), undefined);
});

test('達到上限就停止，查不到指定視窗則為 UNKNOWN', () => {
  const limits = { '5h': 70, week: 60 };
  assert.equal(evaluate(usage(69.9, 59), limits).status, 'OK');
  assert.equal(evaluate(usage(70, 10), limits).status, 'STOP');
  assert.equal(evaluate(usage(0, 60), limits).status, 'STOP');
  assert.equal(evaluate(usage(90, 10), { week: 60 }).status, 'OK');
  assert.equal(evaluate(usage(undefined, 10), limits).status, 'UNKNOWN');
  assert.equal(evaluate(usage(undefined, 60), limits).status, 'STOP');
  assert.equal(evaluate({ windows: {}, blocked: true }, limits).status, 'STOP');
});

test('輸出單行結果', () => {
  const line = formatLine('claude', { status: 'STOP', reason: '5h 達到上限' }, usage(72, 39), { '5h': 70 });
  assert.match(line, /^STOP claude｜5h 達到上限｜5h 72%（上限 70%，.+ 重置）｜week 39%（.+ 重置）$/);
  assert.equal(formatLine('claude', { status: 'UNKNOWN', reason: '逾時' }, undefined, {}), 'UNKNOWN claude｜逾時');
});

test('解析指令與預設上限', () => {
  assert.deepEqual(parseCommand(['check', 'claude']), { provider: 'claude', limits: { '5h': 70, week: 60 } });
  assert.deepEqual(parseCommand(['check', 'chatgpt']), { provider: 'chatgpt', limits: { week: 60 } });
  assert.deepEqual(parseCommand(['check', 'claude', '--5h', '50']).limits, { '5h': 50 });
  for (const argv of [[], ['check'], ['check', 'gemini'], ['check', 'toString'], ['check', 'claude', '--5h', '0'], ['check', 'claude', '--week', 'abc'], ['check', 'claude', '--day', '5']]) {
    assert.throws(() => parseCommand(argv));
  }
});

test('快取過期、視窗已重置或時間異常時不採用', () => {
  const cache = { fetchedAt: 1_000_000, usage: usage(10, 20) };
  assert.equal(isFresh(cache, 1_059_999), true);
  assert.equal(isFresh(cache, 1_060_000), false);
  assert.equal(isFresh(cache, 999_999), false);
  assert.equal(isFresh({ fetchedAt: 1_999_000, usage: usage(10, 20) }, 2_000_000), false);
});

const snapshot = (fetchedAt, quota = {}) => ({
  version: 1,
  generatedAt: new Date(1_000_000).toISOString(),
  quota: [{
    provider: 'claude',
    fetchedAt,
    windows: [
      { label: '5h', utilization: 0.57, resetsAt: '1970-01-01T00:33:20+00:00' },
      { label: '7d', utilization: 0.39, resetsAt: '1970-01-01T02:30:00Z' },
      { label: '7d Opus', utilization: 0.9, resetsAt: null },
    ],
    ...quota,
  }],
});
const at = (ms) => new Date(ms).toISOString();

test('讀取 SessionHub 快照，用量過舊或缺少 fetchedAt 時不採用', () => {
  const now = 1_000_000;
  assert.deepEqual(parseSnapshot(snapshot(at(now - 299_000)), 'claude', now), usage(57, 39));
  assert.equal(parseSnapshot(snapshot(at(now - 300_000)), 'claude', now), undefined);
  assert.equal(parseSnapshot(snapshot(at(now + 1000)), 'claude', now), undefined);
  assert.equal(parseSnapshot(snapshot(undefined), 'claude', now), undefined);
  assert.equal(parseSnapshot(snapshot(at(now)), 'codex', now), undefined);
  assert.equal(parseSnapshot({ ...snapshot(at(now)), version: 2 }, 'claude', now), undefined);
  assert.equal(parseSnapshot(snapshot(at(2_000_000)), 'claude', 2_000_000), undefined, '5h 視窗已重置');
});

test('快照可用時不查詢，不可用時才查詢', async (t) => {
  const cacheDir = mkdtempSync(join(tmpdir(), 'quota-test-'));
  t.after(() => rmSync(cacheDir, { recursive: true, force: true }));
  const path = join(cacheDir, 'activity-snapshot.json');
  let calls = 0;
  const options = {
    cacheDir, snapshots: [join(cacheDir, 'missing.json'), path], now: () => 1_000_000,
    fetch: async () => { calls += 1; return usage(10, 20); },
  };
  writeFileSync(path, JSON.stringify(snapshot(at(990_000))));
  assert.deepEqual(await getUsage('claude', options), usage(57, 39));
  assert.equal(calls, 0);
  for (const content of ['{', '{"version":1,"quota":{}}', JSON.stringify(snapshot(undefined))]) {
    writeFileSync(path, content);
    assert.deepEqual(await getUsage('claude', options), usage(10, 20));
  }
  assert.equal(calls, 1, '後續使用本機快取');
});

test('重複查詢使用快取，快取損壞時重新查詢，查詢失敗不留下快取', async (t) => {
  const cacheDir = mkdtempSync(join(tmpdir(), 'quota-test-'));
  t.after(() => rmSync(cacheDir, { recursive: true, force: true }));
  let calls = 0;
  const options = { cacheDir, snapshots: [], now: () => 1_000_000, fetch: async () => { calls += 1; return usage(10, 20); } };
  await assert.rejects(getUsage('claude', { ...options, fetch: async () => { throw new Error('失敗'); } }));
  await getUsage('claude', options);
  assert.deepEqual(await getUsage('claude', options), usage(10, 20));
  assert.equal(calls, 1);
  writeFileSync(join(cacheDir, 'claude.json'), '{');
  await getUsage('claude', options);
  assert.equal(calls, 2);
});

test('參數錯誤的結束碼不會與 STOP 混淆', () => {
  const script = fileURLToPath(new URL('./quota.mjs', import.meta.url));
  assert.equal(spawnSync(process.execPath, [script, 'check', 'gemini']).status, 2);
});

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';

const hookUrl = new URL('./herdr-claude-mode.mjs', import.meta.url).href;
const label = 'claude.permission-mode';
const terminal = 't123';
const get = ['hc', 'get', terminal, '--json'];

// 攔截 hook 內的 node:child_process 呼叫，避免啟動任何本機程式或連線到 Herdr。
const harness = `
  import childProcess from 'node:child_process';
  import { syncBuiltinESMExports } from 'node:module';

  const { currentLabel, failure } = JSON.parse(process.argv[2]);
  const calls = [];
  childProcess.execFileSync = (command, args) => {
    calls.push([command, ...args]);
    if (failure === 'exec') throw new Error('hc unavailable');
    if (args[0] === 'get') {
      if (failure === 'json') return '{';
      return JSON.stringify({ labels: { ${JSON.stringify(label)}: currentLabel } });
    }
    return '';
  };
  syncBuiltinESMExports();
  await import(process.argv[1]);
  process.stdout.write(JSON.stringify(calls));
`;

function event(name, fields = {}) {
  return { hook_event_name: name, session_id: 'session-1', ...fields };
}

function runHook(input, { currentLabel, failure, variables } = {}) {
  const result = spawnSync(
    process.execPath,
    ['--input-type=module', '--eval', harness, hookUrl, JSON.stringify({ currentLabel, failure })],
    {
      encoding: 'utf8',
      input: typeof input === 'string' ? input : JSON.stringify(input),
      env: { ...process.env, HC_TERMINAL_ID: terminal, HC_TERMINAL_SOCKET: 'unused-socket', ...variables },
      timeout: 5000,
    },
  );
  assert.equal(result.status, 0, result.error?.message ?? result.stderr);
  assert.equal(result.stderr, '');
  return JSON.parse(result.stdout);
}

function write(value) {
  return ['hc', 'label', terminal, `${label}=${value}`];
}

test('新會話直接寫入標籤；缺少模式時不沿用舊模式', () => {
  const previous = { currentLabel: 'older-session:bypassPermissions' };
  assert.deepEqual(
    runHook(event('SessionStart', { source: 'startup', permission_mode: 'default' }), previous),
    [write('session-1:default')],
  );
  assert.deepEqual(
    runHook(event('SessionStart', { source: 'resume' }), previous),
    [write('session-1:')],
  );
});

test('只更新同一會話的模式，並略過重複及無效模式', () => {
  const previous = { currentLabel: 'session-1:default' };
  assert.deepEqual(
    runHook(event('UserPromptSubmit', { permission_mode: 'acceptEdits' }), previous),
    [get, write('session-1:acceptEdits')],
  );
  assert.deepEqual(runHook(event('Stop', { permission_mode: 'default' }), previous), [get]);
  assert.deepEqual(runHook(event('Stop', { permission_mode: 'invalid:mode' }), previous), [get]);
  assert.deepEqual(
    runHook(event('UserPromptSubmit', { permission_mode: 'default' }), {
      currentLabel: 'session-10:plan',
    }),
    [get],
  );
});

test('compact 不會接管其他會話；SessionEnd 只清除自己的標籤', () => {
  const owned = { currentLabel: 'session-1:default' };
  const unrelated = { currentLabel: 'another-session:plan' };
  const compact = event('SessionStart', { source: 'compact', permission_mode: 'plan' });
  assert.deepEqual(runHook(compact, unrelated), [get]);
  assert.deepEqual(runHook(compact, owned), [get, write('session-1:plan')]);
  assert.deepEqual(runHook(event('SessionEnd'), owned), [get, write('')]);
  assert.deepEqual(runHook(event('SessionEnd'), unrelated), [get]);
  assert.deepEqual(runHook(event('SessionEnd')), [get]);
});

test('缺少 Herdr 環境、識別碼無效及子代理事件均不呼叫 hc', () => {
  assert.deepEqual(
    runHook(event('SessionStart'), { variables: { HC_TERMINAL_SOCKET: '' } }),
    [],
  );
  assert.deepEqual(
    runHook(event('SessionStart'), { variables: { HC_TERMINAL_ID: 'not-a-terminal' } }),
    [],
  );
  assert.deepEqual(runHook(event('SessionStart', { session_id: 'invalid:session' })), []);
  assert.deepEqual(runHook(event('Stop', { agent_id: 'subagent-1' })), []);
  assert.deepEqual(runHook(event('PreToolUse')), []);
});

test('stdin 或 hc 回應無效、hc 無法執行時仍正常結束', () => {
  assert.deepEqual(runHook('{'), []);
  assert.deepEqual(runHook(event('Stop'), { failure: 'exec' }), [get]);
  assert.deepEqual(runHook(event('Stop'), { failure: 'json' }), [get]);
  assert.deepEqual(
    runHook(event('SessionStart', { permission_mode: 'plan' }), { failure: 'exec' }),
    [write('session-1:plan')],
  );
});

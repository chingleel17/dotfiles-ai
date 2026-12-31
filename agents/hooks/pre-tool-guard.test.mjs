import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const hook = fileURLToPath(new URL('./pre-tool-guard.mjs', import.meta.url));
const home = path.join(path.parse(hook).root, 'pre tool guard test home');
const env = Object.fromEntries(
  Object.entries(process.env).filter(([key]) => !/^(?:APP_ENV$|DB_|APP_CONFIG_CACHE$|HC_|CLAUDE_PROJECT_DIR$)/i.test(key)),
);

function run(payload, input = JSON.stringify(payload)) {
  return spawnSync(process.execPath, [hook], {
    input,
    encoding: 'utf8',
    env: { ...env, HOME: home, USERPROFILE: home },
  });
}

function decide(tool_name, tool_input, cwd = home) {
  const result = run({ tool_name, tool_input, cwd, hook_event_name: 'PreToolUse' });
  assert.equal(result.status, 0, result.stderr);
  return result.stdout ? JSON.parse(result.stdout).hookSpecificOutput : null;
}

test('一般指令與讀取不輸出任何決策', () => {
  assert.equal(decide('Bash', { command: 'git status' }), null);
  assert.equal(decide('PowerShell', { command: 'Get-ChildItem' }), null);
  assert.equal(decide('Read', { file_path: 'README.md' }), null);
  assert.equal(decide('Edit', { file_path: '.env' }), null);
});

test('涵蓋四項原有防護', () => {
  assert.equal(decide('PowerShell', { command: 'hc server stop' }).permissionDecision, 'deny');
  assert.match(decide('Bash', { command: 'rm -rf ~' }).permissionDecisionReason, /Refused destructive delete/);
  const testing = decide('Bash', { command: 'php artisan test' });
  assert.equal(testing.permissionDecision, 'ask');
  assert.match(testing.permissionDecisionReason, /開發資料庫/);
  assert.equal(decide('Read', { file_path: 'app/.env' }).permissionDecision, 'deny');
  assert.equal(decide('Grep', { path: '.', glob: '.env*' }).permissionDecision, 'deny');
  assert.equal(decide('Bash', { command: 'cat .env.local' }).permissionDecision, 'ask');
});

test('Bash 與 PowerShell 都套用毀滅性路徑防護，其他工具不套用指令檢查', () => {
  assert.match(decide('PowerShell', { command: 'Remove-Item -Recurse -Force ~' }).permissionDecisionReason, /Refused destructive delete/);
  assert.equal(decide('PowerShell', { command: 'Get-ChildItem | Select-Object Name' }), null);
  assert.equal(decide('Read', { file_path: 'hc server stop' }), null);
});

test('多項命中時 deny 優先於 ask', () => {
  assert.equal(decide('Bash', { command: 'hc server stop; cat .env' }).permissionDecision, 'deny');
  assert.equal(decide('Bash', { command: 'php artisan test; hc server stop' }).permissionDecision, 'deny');  assert.equal(decide('Bash', { command: 'git commit -n; hc server stop' }).permissionDecision, 'deny');
});

test('Bash 與 PowerShell 若跳過 Git hook 會要求確認', () => {
  for (const [tool, command] of [
    ['Bash', 'git commit -nm test'],
    ['PowerShell', 'git push --no-verify'],
  ]) {
    const result = decide(tool, { command });
    assert.equal(result.permissionDecision, 'ask');
    assert.match(result.permissionDecisionReason, /機密檢查/);
    assert.equal(decide(tool, { command: 'git commit -m "-n"' }), null);
  }
});

test('符合隔離條件時改寫為 testing 環境', (t) => {
  const cwd = mkdtempSync(path.join(tmpdir(), 'pre-tool-guard-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  writeFileSync(path.join(cwd, '.env.testing'), 'APP_ENV=testing\nDB_CONNECTION=sqlite\nDB_DATABASE=:memory:\n');

  const result = decide('Bash', { command: 'php artisan test', description: '測試' }, cwd);
  assert.deepEqual(result.updatedInput, { command: 'php artisan test --env=testing', description: '測試' });
  assert.equal(result.permissionDecision, undefined);

  const dotenv = decide('Bash', { command: 'php artisan test --filter=.env.local' }, cwd);
  assert.equal(dotenv.permissionDecision, 'ask');
  assert.equal(dotenv.updatedInput.command, 'php artisan test --env=testing --filter=.env.local');

  // 改寫後放行時，同一指令的其他防護仍要生效。
  const noVerify = decide('Bash', { command: 'php artisan test; git commit --no-verify -m x' }, cwd);
  assert.equal(noVerify.permissionDecision, 'ask');
  assert.equal(noVerify.updatedInput.command, 'php artisan test --env=testing; git commit --no-verify -m x');
});

test('worktree 與 hc run 套用專案範圍檢查', (t) => {
  const cwd = mkdtempSync(path.join(tmpdir(), 'pre-tool-guard-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  spawnSync('git', ['init', cwd]);
  writeFileSync(path.join(cwd, '.env.testing'), 'APP_ENV=testing\nDB_CONNECTION=sqlite\nDB_DATABASE=:memory:\n');

  assert.equal(decide('Bash', { command: 'git worktree add ../x' }, cwd).permissionDecision, 'deny');
  const run = `hc run --cwd "${path.dirname(cwd)}" opencode`;
  assert.equal(decide('PowerShell', { command: run }, cwd).permissionDecision, 'ask');

  const testing = decide('Bash', { command: `php artisan test; ${run}` }, cwd);
  assert.equal(testing.permissionDecision, 'ask');
  assert.match(testing.permissionDecisionReason, /另一個專案/);
  assert.match(testing.updatedInput.command, /--env=testing/);
});

test('無法解析輸入時以 exit 2 阻擋', () => {
  const result = run(null, 'not json');
  assert.equal(result.status, 2);
  assert.match(result.stderr, /BLOCKED/);
});

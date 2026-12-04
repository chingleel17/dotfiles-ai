import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const hook = fileURLToPath(new URL('./protect-dotenv.mjs', import.meta.url));

function runHook(tool, input) {
  const result = spawnSync(process.execPath, [hook], {
    input: JSON.stringify({ tool_name: tool, tool_input: input }),
    encoding: 'utf8',
  });
  assert.equal(result.status, 0, result.stderr);
  return result.stdout ? JSON.parse(result.stdout).hookSpecificOutput.permissionDecision : undefined;
}

test('阻擋 Read 與 Grep 明確指定的 dotenv 檔案與搜尋 glob', () => {
  assert.equal(runHook('Read', { file_path: '/test/.env' }), 'deny');
  assert.equal(runHook('Read', { file_path: String.raw`C:\test\APP.ENV.local. :$DATA` }), 'deny');
  assert.equal(runHook('Grep', { path: 'test/app.env' }), 'deny');
  assert.equal(runHook('Grep', { path: 'test', glob: '**/{.env*,*.env}' }), 'deny');
});

test('Bash 與 PowerShell 明確指定 dotenv 時先詢問', () => {
  assert.equal(runHook('Bash', { command: 'cat "./some dir/.env.local"' }), 'ask');
  assert.equal(runHook('Bash', { command: 'envsitter keys --file=.env' }), 'ask');
  assert.equal(runHook('PowerShell', { command: String.raw`Get-Content -LiteralPath 'C:\test\.env'` }), 'ask');
  assert.equal(runHook('PowerShell', { command: 'Get-Content `.env' }), 'ask');
});

test('一般檔案、公開範本與未指定目標的操作維持原有權限流程', () => {
  assert.equal(runHook('Read', { file_path: 'test/.env.example' }), undefined);
  assert.equal(runHook('Grep', { path: 'test', pattern: 'process.env' }), undefined);
  assert.equal(runHook('Bash', { command: 'git diff -- .env.sample' }), undefined);
  assert.equal(runHook('PowerShell', { command: 'Get-Content README.md' }), undefined);
});

test('無法解析 hook 輸入時拒絕執行', () => {
  const result = spawnSync(process.execPath, [hook], { input: '{', encoding: 'utf8' });
  assert.equal(result.status, 2);
  assert.match(result.stderr, /無法讀取 dotenv 防護 hook 的輸入/);
});

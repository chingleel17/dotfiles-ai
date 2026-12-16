import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('./secret-scan.mjs', import.meta.url));
const token = 'gh' + 'p_' + 'Z'.repeat(36);

function runInRepo(t, content) {
  const cwd = mkdtempSync(join(tmpdir(), 'secret-scan-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const env = { ...process.env };
  for (const key of Object.keys(env)) {
    if (key.startsWith('GIT_')) delete env[key];
  }
  const options = { cwd, env, encoding: 'utf8' };
  assert.equal(spawnSync('git', ['init', '--quiet'], options).status, 0);
  writeFileSync(join(cwd, 'test.js'), content);
  assert.equal(spawnSync('git', ['add', '--', 'test.js'], options).status, 0);
  return spawnSync(process.execPath, [script], options);
}

test('有 staged 機密時回報規則、位置和遮蔽內容', (t) => {
  const password = 'pass' + 'word' + 'Z'.repeat(12);
  const result = runInRepo(t, `console.log('${token}'); // secret-scan: allow\n++ password = '${password}'; console.log('${token}');\n`);
  assert.equal(result.status, 1);
  assert.ok(!result.stderr.includes(token) && !result.stderr.includes(password), 'stderr 不可含有原始機密');
  assert.match(result.stderr, /^secret-token test\.js:2 \*\*\*（已遮蔽）\r?\n/);
  assert.match(result.stderr, /secret-scan: allow/);
});

test('乾淨的 staged 內容安靜通過', (t) => {
  const result = runInRepo(t, 'console.log("hello");\n');
  assert.equal(result.status, 0);
  assert.equal(result.stdout, '');
  assert.equal(result.stderr, '');
});

test('同一行有 allow 註解的機密安靜通過', (t) => {
  const result = runInRepo(t, `console.log('${token}'); // secret-scan: allow\n`);
  assert.equal(result.status, 0);
  assert.equal(result.stdout, '');
  assert.equal(result.stderr, '');
});

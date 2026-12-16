import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { rules } from './rules.mjs';
import { renderMarkdown, scanDiffText } from './scan_diff.mjs';

const script = fileURLToPath(new URL('./scan_diff.mjs', import.meta.url));

test('每條規則都有唯一 id 與 hit / miss 範例', () => {
  assert.equal(new Set(rules.map(({ id }) => id)).size, rules.length);
  for (const { id, examples } of rules) {
    assert.ok(examples?.hit?.length && examples?.miss?.length, `${id} 缺少範例`);
  }
});

for (const { id, pattern, examples } of rules) {
  test(`規則 ${id} 命中與排除範例`, () => {
    for (const sample of examples.hit) assert.ok(pattern.test(sample), `${id} 應命中範例`);
    for (const sample of examples.miss) assert.ok(!pattern.test(sample), `${id} 不應命中範例`);
  });
}

test('依 hunk 計算新增行的檔案與行號，並略過刪除行', () => {
  const diff = [
    'diff --git a/src/app.js b/src/app.js',
    '--- a/src/app.js',
    '+++ b/src/app.js',
    '@@ -10 +10,2 @@',
    '-const old = 1;',
    '+const total = 1;',
    '+console.log(total);',
    '@@ -40 +41,0 @@',
    '-console.log(removed);',
    '+++ b/other.php',
    '@@ -0,0 +5 @@',
    '+dd($row);',
  ].join('\n');

  const issues = scanDiffText(diff);
  assert.deepEqual(
    issues.map(({ rule, location }) => [rule, location]),
    [
      ['debug-console', 'src/app.js:11'],
      ['debug-dd', 'other.php:5'],
    ],
  );
});

test('機密規則命中時輸出已遮蔽，不含原始機密', () => {
  const token = 'gh' + 'p_' + 'Z'.repeat(36);
  const [issue] = scanDiffText(['+++ b/config.js', '@@ -0,0 +1 @@', `+const auth = '${token}';`].join('\n'));
  assert.equal(issue.rule, 'secret-token');
  assert.equal(issue.message, "const auth = ' ***（已遮蔽）");
  assert.ok(!issue.message.includes('ZZZZ'));
});

test('只傳機密規則時，同一行的 debug 指令仍會被判為機密', () => {
  const token = 'gh' + 'p_' + 'Z'.repeat(36);
  const diff = ['+++ b/config.js', '@@ -0,0 +1 @@', `+console.log('${token}')`].join('\n');
  assert.equal(scanDiffText(diff, rules.filter(({ secret }) => !secret))[0]?.rule, 'debug-console');
  const [issue] = scanDiffText(diff, rules.filter(({ secret }) => secret));
  assert.equal(issue.rule, 'secret-token');
  assert.ok(!issue.message.includes(token));
});

test('Markdown 依優先序排序並跳脫表格分隔符號', () => {
  const output = renderMarkdown(
    [
      { category: 'A', location: 'b.js:1', message: 'a | b', priority: 'P3', suggestion: 's' },
      { category: 'B', location: 'a.js:1', message: 'x', priority: 'P1', suggestion: 's' },
    ],
    'staged',
  );
  assert.match(output, /P0=0, P1=1, P2=0, P3=1/);
  assert.ok(output.indexOf('a.js:1') < output.indexOf('b.js:1'));
  assert.match(output, /a \\\| b/);
});

test('無效參數回報錯誤並以非零狀態結束', () => {
  const result = spawnSync(process.execPath, [script, '--scope', 'all'], { encoding: 'utf8' });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /--scope 只接受/);
});

test('透過目錄連結執行時仍會進入主程式', (t) => {
  const dir = mkdtempSync(path.join(tmpdir(), 'scan-diff-'));
  const link = path.join(dir, 'scripts');
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  // junction 在 Windows 不需開發人員模式，其他平台會忽略此參數
  symlinkSync(path.dirname(script), link, 'junction');

  const result = spawnSync(process.execPath, [path.join(link, 'scan_diff.mjs'), '--scope', 'all'], { encoding: 'utf8' });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /--scope 只接受/);
});

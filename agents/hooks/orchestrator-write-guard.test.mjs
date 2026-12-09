import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { decide, isAllowedPath } from './orchestrator-write-guard.mjs';

const WIN_CWD = 'D:\\repo\\app';
const POSIX_CWD = '/home/u/repo';

test('允許 repo 外的 Markdown', () => {
  assert.ok(isAllowedPath('C:\\Users\\U\\.claude\\projects\\x\\memory\\note.MD', WIN_CWD, 'win32'));
  assert.ok(isAllowedPath('/home/u/.claude/projects/x/memory/a.md', POSIX_CWD, 'linux'));
});

test('允許 repo 內 openspec 與 .agent-work 的任何檔案', () => {
  assert.ok(isAllowedPath('openspec/changes/x/.openspec.yaml', WIN_CWD, 'win32'));
  assert.ok(isAllowedPath('D:/repo/app/.agent-work/t1/state.json', WIN_CWD, 'win32'));
  assert.ok(isAllowedPath('D:\\REPO\\APP\\OpenSpec\\config.yaml', WIN_CWD, 'win32'));
  assert.ok(isAllowedPath('/home/u/repo/.agent-work/t1/x.json', POSIX_CWD, 'linux'));
});

test('拒絕 repo 內 openspec 與 .agent-work 以外的 Markdown', () => {
  assert.ok(!isAllowedPath('D:\\repo\\app\\docs\\brief.md', WIN_CWD, 'win32'));
  assert.ok(!isAllowedPath('README.md', WIN_CWD, 'win32'));
  assert.ok(!isAllowedPath('/home/u/repo/agents/skills/x/SKILL.md', POSIX_CWD, 'linux'));
  assert.ok(isAllowedPath('.agent-work/t1/brief.md', WIN_CWD, 'win32'));
  assert.ok(isAllowedPath('openspec/changes/x/proposal.md', POSIX_CWD, 'linux'));
});

test('拒絕程式碼與設定檔', () => {
  assert.ok(!isAllowedPath('D:\\repo\\app\\src\\Main.cs', WIN_CWD, 'win32'));
  assert.ok(!isAllowedPath('package.json', WIN_CWD, 'win32'));
  assert.ok(!isAllowedPath('/home/u/repo/src/main.ts', POSIX_CWD, 'linux'));
});

test('以 .. 跳出允許目錄時拒絕', () => {
  assert.ok(!isAllowedPath('openspec/../src/Main.cs', WIN_CWD, 'win32'));
  assert.ok(!isAllowedPath('/home/u/repo/.agent-work/../src/a.ts', POSIX_CWD, 'linux'));
});

test('repo 外的非 Markdown 與名稱相近的目錄一律拒絕', () => {
  assert.ok(!isAllowedPath('D:\\other\\openspec\\a.yaml', WIN_CWD, 'win32'));
  assert.ok(!isAllowedPath('openspec-old/a.yaml', WIN_CWD, 'win32'));
  assert.ok(!isAllowedPath('/home/u/repo/src/openspec/a.ts', POSIX_CWD, 'linux'));
});

test('缺少路徑時拒絕', () => {
  assert.ok(!isAllowedPath(undefined, WIN_CWD, 'win32'));
  assert.ok(!isAllowedPath('', WIN_CWD, 'win32'));
});

test('decide 支援 NotebookEdit 的 notebook_path，允許時回傳 null', () => {
  assert.equal(decide({ cwd: POSIX_CWD, tool_input: { file_path: 'openspec/a.yaml' } }, 'linux'), null);
  const denied = decide({ cwd: POSIX_CWD, tool_input: { notebook_path: 'nb/a.ipynb' } }, 'linux');
  assert.equal(denied.hookSpecificOutput.permissionDecision, 'deny');
});

test('CLI 讀取 stdin 並輸出 deny', () => {
  const script = fileURLToPath(new URL('./orchestrator-write-guard.mjs', import.meta.url));
  const payload = JSON.stringify({ cwd: process.cwd(), tool_input: { file_path: 'src/a.ts' } });
  const result = spawnSync(process.execPath, [script], { input: payload, encoding: 'utf8' });
  assert.equal(result.status, 0);
  assert.equal(JSON.parse(result.stdout).hookSpecificOutput.permissionDecision, 'deny');
});

test('CLI 遇到無效 JSON 時以 exit 2 阻擋', () => {
  const script = fileURLToPath(new URL('./orchestrator-write-guard.mjs', import.meta.url));
  const result = spawnSync(process.execPath, [script], { input: '{bad', encoding: 'utf8' });
  assert.equal(result.status, 2);
});

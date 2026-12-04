import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import guard from './protect-destructive-paths.js';

const hook = fileURLToPath(new URL('./protect-destructive-paths.js', import.meta.url));
const root = path.parse(hook).root;
const cwd = path.join(root, 'delete guard test workspace');
const home = path.join(root, 'delete guard test home');
const env = { HOME: home, USERPROFILE: home };
const refusal = /Refused destructive delete/;

function assertBlocked(command, options = {}) {
  const result = guard.evaluateCommandString(command, options.cwd ?? cwd, options.env ?? env);
  assert.equal(result.ok, false, command);
  return result;
}

test('拒絕刪除系統根目錄、系統子目錄和家目錄', () => {
  const systemDrive = process.env.SystemDrive || 'C:';
  const systemChild = process.platform === 'win32'
    ? `${systemDrive}\\Windows\\Temp`
    : '/etc/ssh';
  for (const command of [
    'rm -rf -- /',
    'rd /s /q C:/',
    `rm -rf -- "${systemChild}"`,
    'rm -rf ~',
    'rm -rf "${HOME}"',
  ]) {
    assertBlocked(command);
  }
});

test('從子目錄偵測 repo 根目錄及 worktree 的 .git 檔案', (t) => {
  const windows = process.platform === 'win32';
  const directory = mkdtempSync(path.join(windows ? tmpdir() : '/tmp', 'delete-guard-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));

  if (windows) {
    // Windows 的暫存目錄可能位於受保護的 Users，先隔離系統目錄規則。
    const previousDrive = process.env.SystemDrive;
    process.env.SystemDrive = path.parse(directory).root.toUpperCase() === 'Z:\\' ? 'Y:' : 'Z:';
    t.after(() => {
      if (previousDrive === undefined) delete process.env.SystemDrive;
      else process.env.SystemDrive = previousDrive;
    });
  }

  const repo = path.join(directory, 'repo');
  const worktree = path.join(directory, 'worktree');
  const nested = path.join(repo, 'nested');
  mkdirSync(nested, { recursive: true });
  mkdirSync(worktree);
  assert.deepEqual(guard.evaluateCommandString('rm -rf ..', nested, env), { ok: true });
  assert.deepEqual(guard.evaluateCommandString('git clean -fdx', worktree, env), { ok: true });

  mkdirSync(path.join(repo, '.git'));
  writeFileSync(path.join(worktree, '.git'), 'gitdir: ../repo/.git/worktrees/example\n');
  assert.equal(assertBlocked('rm -rf ..', { cwd: nested }).target, repo);
  assert.equal(assertBlocked('git clean -fdx', { cwd: worktree }).target, worktree);
  assert.deepEqual(guard.evaluateCommandString('rm -rf ./nested', repo, env), { ok: true });
});

test('辨識 .git、刪除型 find、命令串接及常見 shell 包裝', () => {
  for (const command of [
    'rm -rf -- .git/objects',
    'rm -rf .g?t',
    'echo before && rm -rf .git',
    'sudo -u nobody env EXAMPLE=1 command rm -rf .git',
    'bash -lc "rm -rf .git"',
    'pwsh -NoProfile -Command "Remove-Item -Recurse -Force .git"',
    'cmd /c "rd /s /q .git"',
    'find .git -delete',
    'find .git -exec rm {} +',
  ]) {
    assertBlocked(command);
  }
});

test('額外保護路徑涵蓋子目錄，並保留前綴相同的其他路徑', () => {
  const custom = {
    ...env,
    DELETE_GUARD_PROTECTED_PATHS: ['protected dir', 'other'].join(path.delimiter),
  };
  assert.equal(
    assertBlocked('rm -rf "protected dir/data"', { env: custom }).target,
    path.join(cwd, 'protected dir', 'data'),
  );
  assertBlocked('rm -rf other', { env: custom });
  assertBlocked('rm -rf legacy/item', { env: { ...env, BETTER_RM_PROTECTED_DIRS: 'legacy' } });
  assert.deepEqual(guard.evaluateCommandString('rm -rf other-backup', cwd, custom), { ok: true });
});

test('放行僅讀取的命令及一般檔案刪除', () => {
  for (const command of [
    'git status',
    'git clean -nd',
    'echo "rm -rf .git"',
    'find .git -type f',
    'rm -rf ./build',
    'rm -f .gitignore',
    'rm -f "$HOME/cache"',
  ]) {
    assert.deepEqual(guard.evaluateCommandString(command, cwd, env), { ok: true }, command);
  }
});

test('依各平台的 payload 格式回傳拒絕或放行', () => {
  const cases = [
    {
      name: 'Claude / Codex',
      payload: (command) => ({ tool_input: { command } }),
      denied: (result) => {
        const output = result.hookSpecificOutput;
        assert.equal(output.hookEventName, 'PreToolUse');
        assert.equal(output.permissionDecision, 'deny');
        assert.match(output.permissionDecisionReason, refusal);
      },
      allowed: null,
    },
    {
      name: 'Copilot',
      payload: (command) => ({ toolName: 'bash', toolArgs: JSON.stringify({ cmd: command }) }),
      denied: (result) => {
        assert.equal(result.permissionDecision, 'deny');
        assert.match(result.permissionDecisionReason, refusal);
      },
      allowed: null,
    },
    {
      name: 'Cursor',
      payload: (command) => ({ hook_event_name: 'beforeShellExecution', command }),
      denied: (result) => {
        assert.equal(result.permission, 'deny');
        assert.match(result.user_message, refusal);
        assert.equal(result.agent_message, result.user_message);
      },
      allowed: { permission: 'allow' },
    },
    {
      name: 'Antigravity',
      payload: (command) => ({ toolCall: { args: { command } } }),
      denied: (result) => {
        assert.equal(result.allow_tool, false);
        assert.match(result.deny_reason, refusal);
      },
      allowed: { allow_tool: true },
    },
    {
      name: 'Grok',
      payload: (command) => ({ toolInput: { CommandLine: command } }),
      denied: (result) => {
        assert.equal(result.decision, 'deny');
        assert.match(result.reason, refusal);
      },
      allowed: { decision: 'allow' },
    },
  ];

  for (const { name, payload, denied, allowed } of cases) {
    denied(guard.evaluate({ cwd, ...payload('rm -rf .git') }, env));
    assert.deepEqual(guard.evaluate({ cwd, ...payload('git status') }, env), allowed, name);
    assert.deepEqual(guard.evaluate({ cwd, ...payload('') }, env), allowed, name);
  }
});

test('CLI 接受 UTF-8 BOM 並拒絕無效 JSON', () => {
  const payload = JSON.stringify({ cwd, tool_input: { command: 'rm -rf .git' } });
  const denied = spawnSync(process.execPath, [hook], { input: `\uFEFF${payload}`, encoding: 'utf8' });
  assert.equal(denied.status, 0, denied.stderr);
  assert.equal(JSON.parse(denied.stdout).hookSpecificOutput.permissionDecision, 'deny');

  const invalid = spawnSync(process.execPath, [hook], { input: '{', encoding: 'utf8' });
  assert.equal(invalid.status, 1, invalid.stderr);
  assert.equal(invalid.stdout, '');
  assert.match(invalid.stderr, /Invalid hook input; tool call denied/);
});

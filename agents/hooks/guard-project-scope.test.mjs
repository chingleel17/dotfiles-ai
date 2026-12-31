import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';

import { evaluateProjectScope } from './guard-project-scope.mjs';

const base = mkdtempSync(path.join(tmpdir(), 'project scope 測試-'));
after(() => rmSync(base, { recursive: true, force: true }));

function createRepo(name, ignore = '.claude/worktrees/\n') {
  const directory = path.join(base, name);
  mkdirSync(path.join(directory, 'src'), { recursive: true });
  const git = (...args) => execFileSync('git', ['-C', directory, ...args], { stdio: 'ignore' });
  git('init');
  // 不受本機全域忽略檔影響。
  git('config', 'core.excludesFile', path.join(base, 'no-global-ignore'));
  writeFileSync(path.join(directory, '.gitignore'), ignore);
  git('add', '.');
  git('-c', 'user.name=t', '-c', 'user.email=t@example.com', '-c', 'core.hooksPath=none', 'commit', '-m', 'init');
  return directory;
}

const app = createRepo('app 專案');
const other = createRepo('other');
const unignored = createRepo('unignored', '');
const legacy = path.join(app, '.worktrees', 'legacy');
execFileSync('git', ['-C', app, 'worktree', 'add', '--detach', legacy], { stdio: 'ignore' });
const plain = path.join(base, 'plain');
mkdirSync(path.join(plain, 'sub'), { recursive: true });

const terminals = { t1: app, t2: other, t3: legacy, t4: path.join(plain, 'sub') };
const spaces = { spapp: [app], spother: [other], spempty: [] };
const lookup = {
  terminalCwd(id) {
    if (!terminals[id]) throw new Error('not found');
    return terminals[id];
  },
  spaceCwds: (id) => spaces[id] ?? [],
};

function check(command, { cwd = app, project = app, terminal = 't1' } = {}) {
  return evaluateProjectScope(command, { cwd, project, env: { HC_TERMINAL_ID: terminal }, lookup });
}
const decision = (...args) => check(...args)?.decision ?? null;

test('worktree 建立在 .claude/worktrees 內時放行', () => {
  for (const command of [
    'git worktree add .claude/worktrees/x',
    'git worktree add -b feature/x ".claude/worktrees/x" main',
    'git worktree add --reason "../y" --lock .claude/worktrees/x',
    `git -C "${app}" worktree add "${path.join(app, '.claude', 'worktrees', 'x')}"`,
    'cd src && git worktree add ../.claude/worktrees/x',
    '(cd src); git worktree add .claude/worktrees/x',
    'git worktree list',
    'git worktree remove .worktrees/legacy',
  ]) assert.equal(decision(command), null, command);
});

test('worktree 位置錯誤或未被忽略時阻擋', () => {
  for (const command of [
    'git worktree add ../x',
    'git worktree add .worktrees/x',
    'git worktree add .claude/worktrees',
    'git worktree add .claude/worktrees/../../x',
    'git status && git worktree add -b x ../x',
    'cd src; git worktree add .claude/worktrees/x',
    'pwsh -NoProfile -Command "git worktree add ../x"',
  ]) assert.equal(decision(command), 'deny', command);
  assert.match(check('git worktree add ../x').reason, /\.claude\/worktrees\/x/);
  // 在既有 worktree 內執行時，仍以主要工作目錄為準。
  assert.equal(decision('git worktree add .claude/worktrees/x', { cwd: legacy }), 'deny');
  assert.match(check('git worktree add .claude/worktrees/x', { cwd: unignored, project: unignored }).reason, /忽略/);
});

test('在其他專案建立 worktree 或位置無法判斷時詢問', () => {
  for (const command of [
    `git -C "${other}" worktree add .claude/worktrees/x`,
    `cd "${other}" && git worktree add ../x`,
    'git worktree add "$TARGET"',
    'git worktree add $(mktemp -d)',
    'cd "$SOMEWHERE" && git worktree add .claude/worktrees/x',
  ]) assert.equal(decision(command), 'ask', command);
});

test('hc run 的目錄與終端機都屬於目前專案時放行', () => {
  for (const command of [
    'hc run --bg --name x opencode --prompt "git worktree add ../x"',
    `hc run --bg --cwd "${legacy}" opencode --cwd "${other}"`,
    'hc --json run --cwd=src claude "task"',
    'hc run --bg --no-parent --label herdr.space=spapp opencode',
    'hc run --bg --cwd "$PWD" opencode',
    'hc run --bg --parent $env:HC_TERMINAL_ID opencode',
    'hc ls',
    'echo "hc run --cwd /elsewhere"',
  ]) assert.equal(decision(command), null, command);
  assert.equal(decision('hc run --bg opencode', { terminal: 't3' }), null);
  assert.equal(decision('hc run --bg opencode', { terminal: undefined }), null);
});

test('終端機屬於其他專案時阻擋，加上 --no-parent 後放行', () => {
  assert.equal(decision('hc run --bg opencode', { terminal: 't2' }), 'deny');
  assert.equal(decision('hc run --bg --parent t2 opencode'), 'deny');
  assert.equal(decision(`hc run --bg --cwd "${other}" opencode`, { terminal: 't2' }), 'deny');
  assert.equal(decision('hc run --bg --no-parent --label herdr.space=spapp opencode', { terminal: 't2' }), null);
});

test('跨專案、遠端機器或查不到資料時詢問', () => {
  for (const command of [
    `hc run --bg --cwd "${other}" opencode`,
    `cd "${other}"; hc run --bg opencode`,
    `$r = hc run --bg --cwd "${other}" opencode`,
    'hc run --bg --cwd "$REPO" opencode',
    'hc run --bg --on remote opencode',
    'hc run --bg --parent t99 opencode',
    'hc run --bg --no-parent --label herdr.space=spother opencode',
    'hc run --bg --no-parent --label=herdr.space=spempty opencode',
  ]) assert.equal(decision(command), 'ask', command);
});

test('沒有 Git 的資料夾以子目錄判斷是否同一專案', () => {
  const session = { cwd: plain, project: plain, terminal: 't4' };
  assert.equal(decision('hc run --bg --cwd sub opencode', session), null);
  assert.equal(decision(`hc run --bg --cwd "${app}" opencode`, session), 'ask');
});

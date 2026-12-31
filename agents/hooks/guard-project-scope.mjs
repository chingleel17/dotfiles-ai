import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, realpathSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';

import { REDIRECTION, SHELL_TOKENS, unquote } from './block-no-verify.mjs';

// 避免 worktree 與 Herdr 子代理開在錯誤的位置：
// 位置明確錯誤時 deny，跨專案或無法判斷時 ask，由使用者確認。
const CANDIDATE = /\bworktree\b|\bhc(?:\.exe)?\b[\s\S]*\brun\b/i;
const PREFIX = /^(?:[A-Za-z_]\w*=.*|!|command|env|sudo|if|then|else|elif|do|time)$/;
const SHELL = /^(?:bash|sh|zsh|pwsh|powershell)$/;
const SHELL_COMMAND_FLAG = /^-(?:[a-z]*c|command)$/i;
const GIT_REPO_OVERRIDE = /^--(?:git-dir|work-tree)(?:=|$)/;
const GIT_GLOBAL_VALUE = /^(?:-c|--(?:namespace|config-env|super-prefix|attr-source))$/;
const WORKTREE_VALUE = /^(?:-[bB]|--reason)$/;
const HC_VALUE = /^--(?:name|cwd|on|label|parent|timeout)$/;
const WORKTREE_DIR = path.join('.claude', 'worktrees');

const deny = (reason) => ({ decision: 'deny', reason: `[BLOCKED] ${reason}` });
const ask = (reason) => ({ decision: 'ask', reason: `${reason}請確認是否要繼續。` });

function capture(file, args) {
  return execFileSync(file, args, {
    encoding: 'utf8', timeout: 5000, windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'],
  });
}

function git(directory, ...args) {
  try {
    return capture('git', ['-C', directory, ...args]).trim();
  } catch {
    return null;
  }
}

const defaultLookup = {
  terminalCwd: (id) => JSON.parse(capture('hc', ['get', id])).cwd,
  spaceCwds(id) {
    const space = JSON.parse(capture('herdr-app', ['ls'])).spaces.find((item) => item.id === id);
    const ids = new Set(space?.tabs.flatMap((tab) => tab.terminals.map((item) => item.terminal)));
    return JSON.parse(capture('hc', ['ls'])).terminals
      .filter((item) => ids.has(item.address))
      .map((item) => item.cwd);
  },
};

function attempt(read) {
  try {
    return read();
  } catch {
    return null;
  }
}

// 解析符號連結與大小寫；路徑尚未建立時，從最近的既有上層開始解析。
function canonical(value) {
  const resolved = path.resolve(value);
  let existing = resolved;
  while (!existsSync(existing) && path.dirname(existing) !== existing) existing = path.dirname(existing);
  const real = path.join(attempt(() => realpathSync.native(existing)) ?? existing, path.relative(existing, resolved));
  return process.platform === 'win32' ? real.toLowerCase() : real;
}

function isInside(parent, child) {
  const relative = path.relative(canonical(parent), canonical(child));
  return relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative);
}

function sameProject(project, target) {
  const [left, right] = [project, target].map(
    (directory) => git(directory, 'rev-parse', '--path-format=absolute', '--git-common-dir'),
  );
  if (left && right) return canonical(left) === canonical(right);
  // 沒有 Git 的資料夾以相同目錄或其子目錄視為同一專案。
  return !left && !right && isInside(project, target);
}

// 無法在執行前得知實際值（變數、命令替換、萬用字元）時回傳 null。
function resolvePath(value, cwd) {
  if (!value) return null;
  let result = value
    .replace(/^~(?=$|[\\/])/, () => homedir())
    .replace(/\$\{HOME\}|\$HOME\b|\$env:USERPROFILE\b/gi, () => homedir());
  if (/\$\(pwd\)|\$\{?PWD\b\}?/i.test(result)) {
    if (!cwd) return null;
    result = result.replace(/\$\(pwd\)|\$\{PWD\}|\$PWD\b/gi, () => cwd);
  }
  if (/[$`*?]|%\w+%/.test(result)) return null;
  if (process.platform === 'win32') result = result.replace(/^\/([a-z])(?=\/|$)/i, '$1:/');
  if (path.isAbsolute(result)) return path.resolve(result);
  return cwd ? path.resolve(cwd, result) : null;
}

function checkWorktree(args, index, cwd, project) {
  let base = cwd;
  for (; args[index]?.startsWith('-'); index += 1) {
    if (args[index] === '-C') base = resolvePath(args[index += 1], base);
    else if (GIT_REPO_OVERRIDE.test(args[index])) base = null;
    else if (GIT_GLOBAL_VALUE.test(args[index])) index += 1;
  }
  if (args[index]?.toLowerCase() !== 'worktree' || args[index + 1]?.toLowerCase() !== 'add') return null;

  let destination;
  for (index += 2; index < args.length; index += 1) {
    if (args[index] === '--') {
      destination = args[index + 1];
      break;
    }
    if (WORKTREE_VALUE.test(args[index])) index += 1;
    else if (!args[index].startsWith('-')) {
      destination = args[index];
      break;
    }
  }
  if (!destination) return null;

  const target = resolvePath(destination, base);
  if (!base || !target) return ask(`無法判斷 worktree 的實際位置（${destination}）。`);

  // 第一筆固定是主要工作目錄，避免在 worktree 內再建立巢狀 worktree。
  const root = git(base, 'worktree', 'list', '--porcelain')?.match(/^worktree (.+)$/m)?.[1];
  if (!root) return null;
  const expected = path.join(root, WORKTREE_DIR);
  const located = isInside(expected, target) && canonical(expected) !== canonical(target);

  if (!sameProject(project, base)) {
    const note = located ? '' : `位置也不在慣用的 ${expected} 內。`;
    return ask(`這會在另一個專案建立 worktree：${target}（目前專案：${project}）。${note}`);
  }
  if (!located) {
    const suggestion = path.join(expected, path.basename(target)).replaceAll('\\', '/');
    return deny(`worktree 必須建立在專案根目錄的 .claude/worktrees/ 內，請改用 "${suggestion}"。`);
  }

  const ignored = spawnSync('git', ['-C', root, 'check-ignore', '-q', target], { timeout: 5000, windowsHide: true });
  if (ignored.status === 0) return null;
  return ignored.status === 1
    ? deny('.claude/worktrees/ 尚未被 Git 忽略，請先將它加入 .gitignore 再建立 worktree。')
    : ask(`無法確認 ${target} 是否已被 Git 忽略。`);
}

function checkHcRun(args, index, cwd, project, env, lookup) {
  while (args[index]?.startsWith('-')) index += 1;
  if (args[index]?.toLowerCase() !== 'run') return null;

  const options = {};
  const labels = [];
  // 第一個位置參數之後都屬於要啟動的程式。
  for (index += 1; args[index]?.startsWith('-') && args[index] !== '--'; index += 1) {
    const [, flag, inline] = args[index].match(/^([^=]+)(?:=([\s\S]*))?$/) ?? [];
    const value = inline ?? (HC_VALUE.test(flag) ? args[index += 1] : true);
    if (flag === '--label') labels.push(value);
    else options[flag] = value;
  }

  const results = [];
  if (options['--on']) results.push(ask(`這會在另一台機器（${options['--on']}）啟動程式。`));

  const target = options['--cwd'] ? resolvePath(options['--cwd'], cwd) : cwd;
  if (!options['--on'] || options['--cwd']) {
    if (!target) results.push(ask(`無法判斷 hc run 的工作目錄（${options['--cwd'] ?? '目前目錄'}）。`));
    else if (!options['--on'] && !sameProject(project, target)) {
      results.push(ask(`這會在另一個專案啟動程式：${target}（目前專案：${project}）。`));
    }
  }

  const parent = options['--parent'] ?? env.HC_TERMINAL_ID;
  if (parent && !options['--no-parent']) {
    const parentId = /^\$(?:env:|\{)?HC_TERMINAL_ID\}?$/i.test(parent) ? env.HC_TERMINAL_ID : parent;
    const parentCwd = attempt(() => lookup.terminalCwd(parentId));
    if (!parentCwd) results.push(ask(`無法確認終端機 ${parentId} 屬於哪個專案。`));
    else if (!sameProject(project, parentCwd)) {
      results.push(deny(
        `終端機 ${parentId} 位於 ${parentCwd}，不屬於目前專案 ${project}，子代理會掛到錯誤的專案。`
        + '請改用 hc run --bg --no-parent --label herdr.space=<目前專案的 space id>，'
        + '且 prompt 不要要求 hc send 回報；做法見 herdr skill 的「編號不屬於目前專案」。',
      ));
    }
  }

  const space = labels.find((label) => String(label).startsWith('herdr.space='))?.slice('herdr.space='.length);
  if (space) {
    const cwds = attempt(() => lookup.spaceCwds(space)) ?? [];
    if (!cwds.some((directory) => sameProject(project, directory))) {
      results.push(ask(`無法確認 space ${space} 屬於目前專案（其中的終端機：${cwds.join('、') || '查無'}）。`));
    }
  }
  return merge(results);
}

function merge(results) {
  const found = results.filter(Boolean);
  const denied = found.find((item) => item.decision === 'deny');
  if (denied || found.length < 2) return denied ?? found[0] ?? null;
  return { decision: 'ask', reason: found.map((item) => item.reason).join('\n') };
}

export function evaluateProjectScope(command, { cwd, project = cwd, env = process.env, lookup = defaultLookup } = {}) {
  if (typeof command !== 'string' || !CANDIDATE.test(command) || !project) return null;

  const results = [];
  const outer = [];
  let current = resolvePath(cwd, null);
  let args = [];

  const flush = () => {
    let index = 0;
    while (PREFIX.test(args[index] ?? '')) index += 1;
    if (/^\$[\w:]+$/.test(args[index] ?? '') && args[index + 1] === '=') index += 2;
    const name = args[index]?.split(/[\\/]/).at(-1).replace(/\.exe$/i, '').toLowerCase();
    const next = index + 1;

    if (/^(?:cd|chdir|sl|set-location|pushd|push-location)$/.test(name)) {
      const directory = args.slice(next).find((arg) => arg === '-' || !/^(?:-|\/d$)/i.test(arg));
      current = directory === '-' ? null : resolvePath(directory ?? '~', current);
    } else if (/^(?:popd|pop-location)$/.test(name)) current = null;
    else if (name === 'git') results.push(checkWorktree(args, next, current, project));
    else if (name === 'hc') results.push(checkHcRun(args, next, current, project, env, lookup));
    else if (SHELL.test(name)) {
      const flag = args.findIndex((arg, position) => position >= next && SHELL_COMMAND_FLAG.test(arg));
      if (flag > 0) {
        results.push(evaluateProjectScope(args.slice(flag + 1).join(' '), { cwd: current ?? '', project, env, lookup }));
      }
    }
    args = [];
  };

  const tokens = command.replace(/[\\`]\r?\n/g, '').match(SHELL_TOKENS) ?? [];
  for (let index = 0; index < tokens.length; index += 1) {
    const token = tokens[index];
    if (token.startsWith('#')) continue;
    if (/^[;&|(){}\r\n]$/.test(token)) {
      flush();
      // 小括號是子 shell，離開後還原目錄。
      if (token === '(') outer.push(current);
      else if (token === ')' && outer.length) current = outer.pop();
    } else if (REDIRECTION.test(token)) index += 1;
    else args.push(unquote(token));
  }
  flush();
  return merge(results);
}

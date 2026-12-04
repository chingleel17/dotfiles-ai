#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const SHELL_SEPARATORS = new Set([';', '&', '|', '\n']);
const DIRECT_DELETE_COMMANDS = new Set([
  'rm',
  'rmdir',
  'unlink',
  'del',
  'erase',
  'rd',
  'remove-item',
  'ri',
  'clear-content',
]);
const SHELL_WRAPPERS = new Set(['sudo', 'env', 'command', 'builtin', 'noglob']);
const SHELL_SUBCOMMANDS = new Set(['sh', 'bash', 'zsh', 'fish']);
const POWERSHELL_BINARIES = new Set([
  'powershell',
  'powershell.exe',
  'pwsh',
  'pwsh.exe',
]);
const CMD_BINARIES = new Set(['cmd', 'cmd.exe']);
const SYSTEM_DIRS_POSIX = [
  '/',
  '/bin',
  '/boot',
  '/dev',
  '/etc',
  '/home',
  '/lib',
  '/lib64',
  '/opt',
  '/proc',
  '/root',
  '/sbin',
  '/sys',
  '/usr',
  '/var',
];

function shellWords(command) {
  const words = [];
  let word = '';
  let quote = '';
  let escaped = false;
  const source = String(command || '');

  for (let index = 0; index < source.length; index += 1) {
    const char = source[index];
    const nextChar = source[index + 1] || '';
    if (escaped) {
      word += char;
      escaped = false;
      continue;
    }

    if (
      char === '\\' &&
      quote !== "'" &&
      (nextChar === '"' || nextChar === "'" || /\s/.test(nextChar) || SHELL_SEPARATORS.has(nextChar))
    ) {
      escaped = true;
      continue;
    }

    if (quote) {
      if (char === quote) quote = '';
      else word += char;
      continue;
    }

    if (char === '"' || char === "'") {
      quote = char;
      continue;
    }

    if (/\s/.test(char)) {
      if (word) {
        words.push(word);
        word = '';
      }
      continue;
    }

    if (SHELL_SEPARATORS.has(char)) {
      if (word) {
        words.push(word);
        word = '';
      }
      words.push(char);
      continue;
    }

    word += char;
  }

  if (escaped) word += '\\';
  if (word) words.push(word);
  return words;
}

function splitCsvLike(value) {
  return String(value)
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
}

function expandHomeAndEnv(raw, home) {
  let value = String(raw || '');
  if (!value) return value;

  if (value === '~') value = home;
  if (value.startsWith('~/')) value = path.join(home, value.slice(2));
  value = value.replace(/^\$HOME(?=[\\/]|$)/, home);
  value = value.replace(/^\$\{HOME\}(?=[\\/]|$)/, home);

  const envMap = {
    HOME: home,
    USERPROFILE: process.env.USERPROFILE || home,
    HOMEDRIVE: process.env.HOMEDRIVE || '',
    HOMEPATH: process.env.HOMEPATH || '',
  };

  value = value.replace(/%([A-Z_][A-Z0-9_]*)%/gi, (_, key) => envMap[key.toUpperCase()] || `%${key}%`);
  return value;
}

function isWindowsDriveRoot(value) {
  return /^[A-Za-z]:[\\/]?$/.test(value);
}

function normalizeForCompare(raw, cwd, home) {
  const expanded = expandHomeAndEnv(raw, home).replace(/[\\/]+$/, '') || raw;
  if (/[*?[\]{}]/.test(expanded)) return expanded;

  if (expanded === '/' || isWindowsDriveRoot(expanded)) {
    return path.resolve(expanded);
  }

  return path.resolve(cwd, expanded);
}

function globCanMatchGit(value) {
  const basename = path.basename(value);
  if (!/[*?[\]{}]/.test(basename)) return false;

  const candidates = basename.replace(/^\{(.+)\}$/, '$1').split(',');
  return candidates.some((pattern) => {
    const expression = pattern
      .replace(/[.+^$()|\\]/g, '\\$&')
      .replace(/\*/g, '.*')
      .replace(/\?/g, '.');
    try {
      return new RegExp(`^${expression}$`).test('.git');
    } catch {
      return true;
    }
  });
}

function isProtectedGitPath(normalized) {
  return normalized === '.git' || /(^|[\\/])\.git([\\/]|$)/.test(normalized);
}

function findRepoRoot(start) {
  let current = path.resolve(start);
  while (true) {
    if (fs.existsSync(path.join(current, '.git'))) return current;
    const parent = path.dirname(current);
    if (parent === current) return null;
    current = parent;
  }
}

function defaultProtectedDirs(home, cwd) {
  const protectedDirs = [home];

  if (process.platform === 'win32') {
    const systemDrive = process.env.SystemDrive || 'C:';
    protectedDirs.push(
      `${systemDrive}\\`,
      path.join(systemDrive, '\\Windows'),
      path.join(systemDrive, '\\Program Files'),
      path.join(systemDrive, '\\Program Files (x86)'),
      path.join(systemDrive, '\\Users'),
    );
  } else {
    protectedDirs.push(...SYSTEM_DIRS_POSIX);
  }

  const repoRoot = findRepoRoot(cwd);
  if (repoRoot) protectedDirs.push(repoRoot);

  return protectedDirs;
}

function protectedReason(target, cwd, home, extraDirs) {
  const raw = expandHomeAndEnv(target, home).trim();
  const normalized = normalizeForCompare(target, cwd, home);
  if (globCanMatchGit(normalized)) return normalized;
  if (isProtectedGitPath(normalized)) return normalized;

  if (raw === '/' || raw === '\\' || isWindowsDriveRoot(raw)) return normalized;

  const defaults = defaultProtectedDirs(home, cwd).map((item) => path.resolve(item));
  const repoRoot = findRepoRoot(cwd);
  const exactDirs = new Set([home, repoRoot].filter(Boolean).map((item) => path.resolve(item)));
  const descendantDirs = new Set(
    defaults
      .filter((item) => item !== path.resolve(home) && item !== (repoRoot ? path.resolve(repoRoot) : ''))
      .concat(extraDirs.map((item) => path.resolve(item))),
  );

  if (exactDirs.has(normalized)) return normalized;

  for (const base of descendantDirs) {
    if (normalized === base || normalized.startsWith(`${base}${path.sep}`)) {
      return normalized;
    }
  }

  return null;
}

function unwrapShellWrapper(words, index) {
  let i = index;

  while (i < words.length) {
    while (i < words.length && /^[A-Za-z_][A-Za-z0-9_]*=/.test(words[i])) i += 1;
    const executable = path.basename(words[i] || '').toLowerCase();
    if (!SHELL_WRAPPERS.has(executable)) break;

    if (executable === 'sudo') {
      const optionsWithValue = new Set([
        '-u',
        '--user',
        '-g',
        '--group',
        '-h',
        '--host',
        '-p',
        '--prompt',
        '-C',
        '--close-from',
        '-T',
        '--command-timeout',
        '-R',
        '--chroot',
        '-D',
        '--chdir',
      ]);

      i += 1;
      while (i < words.length && words[i].startsWith('-')) {
        const option = words[i];
        i += optionsWithValue.has(option) ? 2 : 1;
      }
      continue;
    }

    if (executable === 'env') {
      i += 1;
      while (
        i < words.length &&
        (words[i].startsWith('-') || /^[A-Za-z_][A-Za-z0-9_]*=/.test(words[i]))
      ) {
        i += 1;
      }
      continue;
    }

    i += 1;
    while (i < words.length && words[i].startsWith('-')) i += 1;
  }

  return i;
}

function extractTargetsForDelete(words, startIndex) {
  const targets = [];

  for (let i = startIndex; i < words.length && !SHELL_SEPARATORS.has(words[i]); i += 1) {
    const token = words[i];
    if (token === '--') continue;
    if (token.startsWith('-') && token !== '-') continue;
    targets.push(...splitCsvLike(token));
  }

  return targets;
}

function extractFindTargets(words, startIndex) {
  const targets = [];
  let i = startIndex;

  while (i < words.length && !SHELL_SEPARATORS.has(words[i])) {
    const token = words[i];
    if (token.startsWith('-') || token === '(') break;
    targets.push(...splitCsvLike(token));
    i += 1;
  }

  let destructive = false;
  for (; i < words.length && !SHELL_SEPARATORS.has(words[i]); i += 1) {
    const token = words[i];
    if (token === '-delete') destructive = true;
    if (token === '-exec') {
      const next = path.basename(words[i + 1] || '').toLowerCase();
      if (DIRECT_DELETE_COMMANDS.has(next)) destructive = true;
    }
  }

  if (!destructive) return [];
  return targets.length ? targets : ['.'];
}

function extractGitCleanTargets(words, startIndex) {
  const subcommand = (words[startIndex] || '').toLowerCase();
  if (subcommand !== 'clean') return [];

  const options = words.slice(startIndex + 1).filter((token) => !SHELL_SEPARATORS.has(token));
  const hasForce = options.some((token) => /^-.*f/.test(token));
  if (!hasForce) return [];
  return ['.'];
}

function joinUntilSeparator(words, startIndex) {
  const parts = [];
  for (let i = startIndex; i < words.length && !SHELL_SEPARATORS.has(words[i]); i += 1) {
    parts.push(words[i]);
  }
  return parts.join(' ').trim();
}

function collectDangerousTargets(command, cwd, depth = 0) {
  if (!command || depth > 3) return [];

  const words = shellWords(command);
  const targets = [];

  for (let i = 0; i < words.length; ) {
    while (i < words.length && SHELL_SEPARATORS.has(words[i])) i += 1;
    if (i >= words.length) break;

    const execIndex = unwrapShellWrapper(words, i);
    const executable = path.basename(words[execIndex] || '').toLowerCase();
    i = execIndex + 1;

    if (SHELL_SUBCOMMANDS.has(executable)) {
      const option = words[i];
      const nested = option && /^-[a-z]*c$/i.test(option) ? joinUntilSeparator(words, i + 1) : '';
      if (nested) {
        targets.push(...collectDangerousTargets(nested, cwd, depth + 1));
      }
      while (i < words.length && !SHELL_SEPARATORS.has(words[i])) i += 1;
      continue;
    }

    if (CMD_BINARIES.has(executable)) {
      const option = words[i];
      const nested = option && /^\/[ck]$/i.test(option) ? joinUntilSeparator(words, i + 1) : '';
      if (nested) {
        targets.push(...collectDangerousTargets(nested, cwd, depth + 1));
      }
      while (i < words.length && !SHELL_SEPARATORS.has(words[i])) i += 1;
      continue;
    }

    if (POWERSHELL_BINARIES.has(executable)) {
      let nested = '';
      for (; i < words.length && !SHELL_SEPARATORS.has(words[i]); i += 1) {
        const token = words[i];
        if (/^-(command|c)$/i.test(token)) {
          nested = joinUntilSeparator(words, i + 1);
          break;
        }
      }
      if (nested) targets.push(...collectDangerousTargets(nested, cwd, depth + 1));
      continue;
    }

    if (DIRECT_DELETE_COMMANDS.has(executable)) {
      targets.push(...extractTargetsForDelete(words, i));
      while (i < words.length && !SHELL_SEPARATORS.has(words[i])) i += 1;
      continue;
    }

    if (executable === 'find') {
      targets.push(...extractFindTargets(words, i));
      while (i < words.length && !SHELL_SEPARATORS.has(words[i])) i += 1;
      continue;
    }

    if (executable === 'git') {
      targets.push(...extractGitCleanTargets(words, i));
      while (i < words.length && !SHELL_SEPARATORS.has(words[i])) i += 1;
      continue;
    }

    while (i < words.length && !SHELL_SEPARATORS.has(words[i])) i += 1;
  }

  return targets;
}

function extractInput(payload) {
  let toolInput = payload.tool_input ?? payload.toolArgs ?? payload.toolCall?.args ?? payload.toolInput ?? {};

  if (typeof toolInput === 'string') {
    try {
      toolInput = JSON.parse(toolInput);
    } catch {
      toolInput = { command: toolInput };
    }
  }

  const command = toolInput?.command ?? toolInput?.cmd ?? toolInput?.CommandLine ?? payload.command ?? '';
  const cwd = payload.cwd || toolInput?.Cwd || process.cwd();
  const isCopilot = 'toolName' in payload || 'toolArgs' in payload;
  const isAntigravity = 'toolCall' in payload;
  const isCursor = payload.hook_event_name === 'beforeShellExecution';
  const isGrok = 'toolInput' in payload || payload.hookEventName === 'PreToolUse';

  return { command, cwd, isCopilot, isAntigravity, isCursor, isGrok };
}

function denial(reason, method, isCopilot, isAntigravity, isCursor, isGrok) {
  const message = `拒絕危險刪除操作：${method} -> ${reason} / Refused destructive delete: ${method} -> ${reason}`;

  if (isGrok) return { decision: 'deny', reason: message };
  if (isCursor) {
    return {
      permission: 'deny',
      user_message: message,
      agent_message: message,
    };
  }
  if (isAntigravity) {
    return {
      allow_tool: false,
      deny_reason: message,
    };
  }

  return isCopilot
    ? { permissionDecision: 'deny', permissionDecisionReason: message }
    : {
        hookSpecificOutput: {
          hookEventName: 'PreToolUse',
          permissionDecision: 'deny',
          permissionDecisionReason: message,
        },
      };
}

function extraProtectedDirs(cwd, env) {
  return (env.DELETE_GUARD_PROTECTED_PATHS || env.BETTER_RM_PROTECTED_DIRS || '')
    .split(path.delimiter)
    .map((item) => item.trim())
    .filter(Boolean)
    .map((item) => path.resolve(cwd, item));
}

function evaluateCommandString(command, cwd, env = process.env) {
  const home = env.HOME || env.USERPROFILE || os.homedir();
  const extraDirs = extraProtectedDirs(cwd, env);

  for (const target of collectDangerousTargets(command, cwd)) {
    const reason = protectedReason(target, cwd, home, extraDirs);
    if (reason) {
      return {
        ok: false,
        target: reason,
        method: target,
      };
    }
  }

  return { ok: true };
}

function evaluate(payload, env = process.env) {
  const { command, cwd, isCopilot, isAntigravity, isCursor, isGrok } = extractInput(payload);

  if (!command) {
    if (isGrok) return { decision: 'allow' };
    if (isCursor) return { permission: 'allow' };
    if (isAntigravity) return { allow_tool: true };
    return null;
  }

  const result = evaluateCommandString(command, cwd, env);
  if (!result.ok) {
    return denial(result.target, result.method, isCopilot, isAntigravity, isCursor, isGrok);
  }

  if (isGrok) return { decision: 'allow' };
  if (isCursor) return { permission: 'allow' };
  if (isAntigravity) return { allow_tool: true };
  return null;
}

async function main() {
  let input = '';
  for await (const chunk of process.stdin) input += chunk;

  try {
    const result = evaluate(JSON.parse(input.replace(/^\uFEFF/, '')));
    if (result) process.stdout.write(JSON.stringify(result));
  } catch (error) {
    console.error(`Hook 輸入無效，已拒絕工具呼叫 / Invalid hook input; tool call denied: ${error.message}`);
    process.exit(1);
  }
}

if (require.main === module) {
  main();
}

module.exports = {
  collectDangerousTargets,
  evaluate,
  evaluateCommandString,
  normalizeForCompare,
  protectedReason,
  shellWords,
};

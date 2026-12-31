export const NO_VERIFY_REASON = 'Git 的 --no-verify（git commit 也可用 -n）會跳過 hook，包括提交前的機密檢查或推送前的檢查。';

export const SHELL_TOKENS = /#[^\r\n]*|[;&|()\r\n]|(?:[\d*]*>>?&?|\d*<<?&?)|(?:'[^']*'|"(?:\\["\\]|`"|[^"])*"|[\\`][ \t;&|()<>"'`]|[^\s;&|()<>"'])+/g;
export const REDIRECTION = /^(?:[\d*]*>>?&?|\d*<<?&?)$/;
const GIT_GLOBAL_VALUE = /^(?:-[cC]|--(?:git-dir|work-tree|namespace|config-env|super-prefix|attr-source))$/;
const COMMIT_LONG_VALUE = /^--(?:message|file|author|date|reedit-message|reuse-message|fixup|squash|trailer|template|cleanup|pathspec-from-file|unified|inter-hunk-context)$/;
const PUSH_LONG_VALUE = /^--(?:repo|receive-pack|exec|recurse-submodules|push-option)$/;

export function unquote(token) {
  return token.replace(
    /'([^']*)'|"((?:\\["\\]|`"|[^"])*)"|[\\`]([ \t;&|()<>"'`])/g,
    (_, single, double, escaped) => single ?? double?.replace(/[\\`]"/g, '"') ?? escaped,
  );
}

function skipsHooks(args) {
  let index = 0;
  while (/^(?:[A-Za-z_]\w*=|!$|command$|env$|sudo$|if$|then$|else$|elif$|do$)/.test(args[index] ?? '')) {
    index += 1;
  }
  if (!/(?:^|[/\\])git(?:\.exe)?$/i.test(args[index] ?? '')) return false;
  index += 1;

  while (args[index]?.startsWith('-')) {
    index += GIT_GLOBAL_VALUE.test(args[index]) ? 2 : 1;
  }
  const subcommand = args[index]?.toLowerCase();
  if (subcommand !== 'commit' && subcommand !== 'push') return false;

  const commit = subcommand === 'commit';
  const longValue = commit ? COMMIT_LONG_VALUE : PUSH_LONG_VALUE;
  const shortValue = commit ? /[mFcCtU]/ : /o/;
  for (index += 1; index < args.length; index += 1) {
    const arg = args[index];
    if (arg === '--') break;
    if (arg === '--no-verify') return true;
    if (arg.startsWith('--')) {
      if (longValue.test(arg)) index += 1;
      continue;
    }
    if (!arg.startsWith('-')) continue;

    // 需要值的短旗標會吃掉剩餘字元，或使用下一個參數，例如 -mn、-am "-n"。
    for (let offset = 1; offset < arg.length; offset += 1) {
      const flag = arg[offset];
      if (commit && flag === 'n') return true;
      if (commit && /[Su]/.test(flag)) break;
      if (shortValue.test(flag)) {
        if (offset === arg.length - 1) index += 1;
        break;
      }
    }
  }
  return false;
}

export function hasNoVerify(command) {
  if (typeof command !== 'string') return false;
  const tokens = command.replace(/[\\`]\r?\n/g, '').match(SHELL_TOKENS) ?? [];
  let args = [];
  for (let index = 0; index < tokens.length; index += 1) {
    const token = tokens[index];
    if (token.startsWith('#')) continue;
    if (/^[;&|(){}\r\n]$/.test(token)) {
      if (skipsHooks(args)) return true;
      args = [];
    } else if (REDIRECTION.test(token)) {
      index += 1;
    } else {
      args.push(unquote(token));
    }
  }
  return skipsHooks(args);
}

import { readFileSync } from 'node:fs';

const DOTENV_NAME = /\.env(?:\..*)?$/i;
const DOTENV_TEMPLATE = /\.env\.(?:example|sample|template|dist|defaults?)$/i;
const DOTENV_GLOB = /\.env[*?]/i;
const SHELL_DELIMITERS = /[\\/\s"'`=;|&<>(){},:\[\]]+/;

function isProtectedName(name) {
  const normalized = name.replace(/[ .]+$/, '');
  return DOTENV_NAME.test(normalized) && !DOTENV_TEMPLATE.test(normalized);
}

function isProtectedPath(path) {
  if (typeof path !== 'string') return false;
  const name = path.replace(/^[a-z]:/i, '').split(/[\\/]/).pop();
  return isProtectedName(name.split(':', 1)[0]);
}

function mentionsDotenv(value) {
  if (typeof value !== 'string') return false;
  // 檢查明示路徑和常見 glob，不嘗試解析 shell 或執行指令。
  return value.replace(/[\\`]\r?\n/g, '').split(SHELL_DELIMITERS)
    .some((part) => isProtectedName(part) || DOTENV_GLOB.test(part));
}

function evaluate(tool, input) {
  switch (tool) {
    case 'Read':
      return isProtectedPath(input.file_path) ? 'deny' : undefined;
    case 'Grep':
      return isProtectedPath(input.path) || mentionsDotenv(input.glob) ? 'deny' : undefined;
    case 'Bash':
    case 'PowerShell':
      return mentionsDotenv(input.command) ? 'ask' : undefined;
  }
}

try {
  const { tool_name: tool, tool_input: input } = JSON.parse(readFileSync(0, 'utf8'));
  const decision = evaluate(tool, input);
  if (decision) {
    console.log(JSON.stringify({
      hookSpecificOutput: {
        hookEventName: 'PreToolUse',
        permissionDecision: decision,
        permissionDecisionReason: decision === 'deny'
          ? '禁止直接讀取或搜尋受保護的 dotenv 檔案。需要確認設定時，請改用 EnvSitter 查詢變數名稱。'
          : '這個指令明確指定了受保護的 dotenv 檔案。只核准確定不會輸出機密值的操作。',
      },
    }));
  }
} catch {
  console.error('無法讀取 dotenv 防護 hook 的輸入，已阻擋本次操作。');
  process.exitCode = 2;
}

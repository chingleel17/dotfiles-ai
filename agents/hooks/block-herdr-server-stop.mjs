import { readFileSync, realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const SPACE = String.raw`[ \t]+`;
const EXECUTABLE_START = String.raw`(?:^|[\s;&|(){}'"=])(?:[^\s;&|(){}'"]*[/\\])?`;
const EXECUTABLE_END = String.raw`(?:\.exe)?['"]?`;
const ARGUMENT = String.raw`(?:"[^"\r\n]*"|'[^'\r\n]*'|[^\s;&|(){}'"]+)`;
const HERDR_OPTIONS = String.raw`(?:(?:--(?:session|machine)(?:${SPACE}|=)${ARGUMENT}|--handoff)${SPACE})*`;
const ARGUMENT_END = String.raw`(?=$|[\s;&|(){}'"<>])`;

// 同時檢查直接執行的指令，以及傳給其他 shell 或終端機的明文指令。
const SERVER_STOP = new RegExp(
  EXECUTABLE_START + '(?:'
    + `hc${EXECUTABLE_END}${SPACE}(?:--json${SPACE})?['"]?server['"]?${SPACE}`
    + `(?:--json${SPACE})?['"]?(?:stop|restart)`
    + '|'
    + `herdr${EXECUTABLE_END}${SPACE}${HERDR_OPTIONS}['"]?`
    + `(?:server['"]?${SPACE}(?:--allow-unelevated-clients${SPACE})?['"]?stop|session['"]?${SPACE}['"]?stop)`
    + ')' + ARGUMENT_END,
  'i',
);

export const BLOCK_REASON =
  '[BLOCKED] 禁止停止或重啟 Herdr/hc 的 server 或工作階段，避免中斷進行中的工作。';

export function isHerdrServerStop(command) {
  return typeof command === 'string' && SERVER_STOP.test(command.replace(/[\\`]\r?\n/g, ''));
}

if (
  process.argv[1]?.endsWith('block-herdr-server-stop.mjs')
  && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  try {
    const { tool_input: toolInput } = JSON.parse(readFileSync(0, 'utf8'));
    if (isHerdrServerStop(toolInput?.command)) {
      console.error(BLOCK_REASON);
      process.exitCode = 2;
    }
  } catch {
    console.error('[BLOCKED] 無法讀取 Herdr/hc 指令防護 hook 的輸入。');
    process.exitCode = 2;
  }
}

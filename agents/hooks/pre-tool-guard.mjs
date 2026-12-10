import { readFileSync, realpathSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { BLOCK_REASON as HERDR_REASON, isHerdrServerStop } from './block-herdr-server-stop.mjs';
import { NO_VERIFY_REASON, hasNoVerify } from './block-no-verify.mjs';
import { findBlockedTestCommand, shouldSetTestingEnv } from './block-test-commands.mjs';
import { ASK_REASON, DENY_REASON, evaluate as dotenvDecision } from './protect-dotenv.mjs';

const { evaluate: destructiveDecision } = createRequire(import.meta.url)('./protect-destructive-paths.js');

// 合併 Claude Code 的 PreToolUse 防護，每次工具呼叫只啟動一個 node 程序。
// 各檢查的工具範圍與原本個別 hook 相同；優先序為 deny > ask > updatedInput。
function output(fields) {
  return { hookSpecificOutput: { hookEventName: 'PreToolUse', ...fields } };
}

const deny = (reason) => output({ permissionDecision: 'deny', permissionDecisionReason: reason });

export function decide(payload, env = process.env) {
  const tool = payload?.tool_name;
  const input = payload?.tool_input ?? {};
  const shell = tool === 'Bash' || tool === 'PowerShell';
  const dotenv = dotenvDecision(tool, input);
  const dotenvFields = dotenv
    ? { permissionDecision: dotenv, permissionDecisionReason: dotenv === 'deny' ? DENY_REASON : ASK_REASON }
    : {};

  if (shell && isHerdrServerStop(input.command)) return deny(HERDR_REASON);

  if (shell) {
    const destructive = destructiveDecision(payload, env);
    if (destructive) return destructive;

    // 改寫指令時保留 dotenv 的詢問，避免 updatedInput 蓋過 ask。
    if (shouldSetTestingEnv(input.command, payload.cwd, env)) {
      return output({ ...dotenvFields, updatedInput: { ...input, command: `${input.command.trim()} --env=testing` } });
    }
    const label = findBlockedTestCommand(input.command, { environment: env });
    if (label !== null) {
      return deny(`[BLOCKED] ${label} requires APP_ENV=testing. It may rebuild the shared development database. Use an isolated test database and explicitly set APP_ENV=testing.`);
    }
    if (hasNoVerify(input.command)) {
      return output({ permissionDecision: 'ask', permissionDecisionReason: `${NO_VERIFY_REASON}請確認是否要繼續。` });
    }
  }

  return dotenv ? output(dotenvFields) : null;
}

if (
  process.argv[1]?.endsWith('pre-tool-guard.mjs')
  && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  try {
    const result = decide(JSON.parse(readFileSync(0, 'utf8').replace(/^﻿/, '')));
    if (result) console.log(JSON.stringify(result));
  } catch (error) {
    console.error(`[BLOCKED] PreToolUse 防護 hook 執行失敗，已阻擋本次操作：${error.message}`);
    process.exitCode = 2;
  }
}

import { readFileSync, realpathSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// orchestrate skill 啟用期間的 PreToolUse hook（宣告在 SKILL.md frontmatter）：協調者只寫規格與交辦文件，程式碼交給 developer。
// 允許：repo 內 openspec/ 與 .agent-work/ 底下的檔案，以及 repo 外的 Markdown（plan、memory）。
// repo 內其他 Markdown（README、AGENTS.md、SKILL.md 等）也屬於交付內容，一律交給 developer。
export const DENY_REASON =
  'orchestrator 不直接修改 repo 內容。只能寫 openspec/、.agent-work/ 與 repo 外的 Markdown；請把這項修改寫進交辦單，交給 developer。';

const ALLOWED_ROOTS = ['openspec', '.agent-work'];

export function isAllowedPath(filePath, cwd, platform = process.platform) {
  if (typeof filePath !== 'string' || filePath.trim() === '') return false;
  const p = platform === 'win32' ? path.win32 : path.posix;
  const resolved = p.resolve(cwd || '.', filePath);
  const isMarkdown = p.extname(resolved).toLowerCase() === '.md';
  if (!cwd) return isMarkdown;
  const rel = p.relative(p.resolve(cwd), resolved);
  if (rel === '') return false;
  if (rel.startsWith('..') || p.isAbsolute(rel)) return isMarkdown;
  const first = rel.split(p.sep)[0];
  return ALLOWED_ROOTS.some((root) =>
    platform === 'win32' ? first.toLowerCase() === root : first === root,
  );
}

export function decide(payload, platform = process.platform) {
  const input = payload?.tool_input ?? {};
  const target = input.file_path ?? input.notebook_path;
  if (isAllowedPath(target, payload?.cwd, platform)) return null;
  return {
    hookSpecificOutput: {
      hookEventName: 'PreToolUse',
      permissionDecision: 'deny',
      permissionDecisionReason: DENY_REASON,
    },
  };
}

if (
  process.argv[1]?.endsWith('orchestrator-write-guard.mjs')
  && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  try {
    const result = decide(JSON.parse(readFileSync(0, 'utf8').replace(/^﻿/, '')));
    if (result) console.log(JSON.stringify(result));
  } catch (error) {
    console.error(`[BLOCKED] orchestrator 寫入守衛執行失敗，已阻擋本次寫入：${error.message}`);
    process.exitCode = 2;
  }
}

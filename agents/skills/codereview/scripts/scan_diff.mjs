#!/usr/bin/env node
// 唯讀掃描 git diff，輸出候選問題清單（不修改任何檔案）。
//
// 用法：
//   node scan_diff.mjs --scope staged --format markdown
//   node scan_diff.mjs --scope unstaged --format json
//   node scan_diff.mjs --scope both --format markdown
//   node scan_diff.mjs --base main --target HEAD --format markdown

import { spawnSync } from 'node:child_process';
import { realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { rules } from './rules.mjs';

function git(args) {
  const result = spawnSync('git', args, { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(result.stderr.trim() || `git ${args.join(' ')} failed`);
  return result.stdout;
}

function readDiff({ scope, base, target }) {
  if (base) {
    for (const ref of [base, target]) git(['rev-parse', '--verify', `${ref}^{commit}`]);
    return git(['diff', '-U0', `${base}...${target}`]);
  }
  if (scope === 'unstaged') return git(['diff', '-U0']);
  if (scope === 'both') return `${git(['diff', '--staged', '-U0'])}\n${git(['diff', '-U0'])}`;
  return git(['diff', '--staged', '-U0']);
}

// 只保留命中位置之前的內容，讓 reviewer 能定位，又不把機密印進輸出。
function redact(content, pattern) {
  const prefix = content.slice(0, pattern.exec(content).index).trim();
  return `${prefix} ***（已遮蔽）`.trim();
}

export function scanDiffText(diffText, ruleset = rules) {
  const issues = [];
  let file = 'unknown';
  let line = 0;
  let remaining = 0;

  for (const raw of diffText.split(/\r?\n/)) {
    if (remaining === 0 && raw.startsWith('+++ ')) {
      const path = /^\+{3} (?:b\/(.*?)\t?|"b\/(.*)")$/.exec(raw);
      file = path?.[1] ?? path?.[2] ?? 'unknown';
      continue;
    }
    const hunk = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,(\d+))? @@/.exec(raw);
    if (hunk) {
      line = Number(hunk[1]);
      remaining = Number(hunk[2] ?? 1);
      continue;
    }
    if (remaining > 0 && raw.startsWith('+')) {
      const content = raw.slice(1);
      const rule = ruleset.find(({ pattern }) => pattern.test(content));
      if (rule) {
        issues.push({
          rule: rule.id,
          category: rule.category,
          location: `${file}:${line}`,
          message: rule.secret ? redact(content, rule.pattern) : content.trim().slice(0, 180),
          priority: rule.priority,
          suggestion: rule.suggestion,
        });
      }
      line += 1;
      remaining -= 1;
    } else if (remaining > 0 && raw.startsWith(' ')) {
      line += 1;
      remaining -= 1;
    }
  }
  return issues;
}

export function renderMarkdown(issues, scope) {
  if (issues.length === 0) return `Code Review 掃描結果（範圍: ${scope}）\n\n未發現顯性問題。`;

  const counts = { P0: 0, P1: 0, P2: 0, P3: 0 };
  for (const { priority } of issues) counts[priority] += 1;
  const sorted = [...issues].sort(
    (a, b) => a.priority.localeCompare(b.priority) || a.location.localeCompare(b.location),
  );

  return [
    `Code Review 掃描結果（範圍: ${scope}）`,
    '',
    `Summary: ${Object.entries(counts).map(([p, n]) => `${p}=${n}`).join(', ')}`,
    '',
    '| # | 類型 | 檔案:行號 | 內容 | 優先序 | 建議 |',
    '|---|---|---|---|---|---|',
    ...sorted.map(
      (issue, i) =>
        `| ${i + 1} | ${issue.category} | ${issue.location} | ${issue.message.replaceAll('|', '\\|')} | ${issue.priority} | ${issue.suggestion} |`,
    ),
    '',
    '此結果僅為自動掃描的候選線索，每一筆都需驗證行為與影響後才能列為 finding。',
  ].join('\n');
}

function main() {
  const { values } = parseArgs({
    options: {
      scope: { type: 'string' },
      base: { type: 'string' },
      target: { type: 'string', default: 'HEAD' },
      format: { type: 'string', default: 'markdown' },
    },
  });
  if (values.scope && values.base) throw new Error('--scope 與 --base 只能擇一');
  if (values.scope && !['staged', 'unstaged', 'both'].includes(values.scope)) {
    throw new Error('--scope 只接受 staged、unstaged、both');
  }
  if (!['markdown', 'json'].includes(values.format)) throw new Error('--format 只接受 markdown、json');

  const scope = values.base ? `${values.base}...${values.target}` : (values.scope ?? 'staged');
  const diffText = readDiff({ scope: values.scope ?? 'staged', base: values.base, target: values.target });
  if (!diffText.trim()) {
    console.log(`指定範圍（${scope}）目前沒有可審查的變更。`);
    return;
  }

  const issues = scanDiffText(diffText);
  console.log(
    values.format === 'json' ? JSON.stringify({ scope, issues }, null, 2) : renderMarkdown(issues, scope),
  );
}

// skill 以 symlink 掛載：argv[1] 是連結路徑，import.meta.url 是實際路徑，須還原後再比對。
if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    main();
  } catch (error) {
    console.error(`ERROR: ${error.message}`);
    process.exit(1);
  }
}

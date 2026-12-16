import { spawnSync } from 'node:child_process';
import { rules } from '../../agents/skills/codereview/scripts/rules.mjs';
import { scanDiffText } from '../../agents/skills/codereview/scripts/scan_diff.mjs';

const secretRules = rules.filter(({ secret }) => secret);
// 從行首命中，讓 scanDiffText 遮蔽整行，以免漏印出同一行的其他機密。
const hookRules = secretRules.map((rule) => ({
  ...rule,
  pattern: new RegExp(
    `^(?![\\s\\S]*secret-scan: allow)[\\s\\S]*?(?:${rule.pattern.source})`,
    rule.pattern.flags,
  ),
}));

const result = spawnSync('git', [
  '-c', 'core.quotePath=false', 'diff', '--staged', '-U0', '--no-color', '--no-ext-diff',
  '--no-textconv', '--src-prefix=a/', '--dst-prefix=b/', '--ignore-submodules=all',
], { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });

if (result.status !== 0) {
  // Git 的錯誤輸出可能含有檔名等原始資料，只回報狀態。
  console.error(`機密檢查失敗：無法讀取 Git 暫存區（${result.error?.code ?? result.signal ?? `exit ${result.status}`}）。`);
  process.exitCode = 1;
} else {
  const issues = scanDiffText(result.stdout, hookRules);
  for (const { rule, location, message } of issues) {
    const safeLocation = secretRules.some(({ pattern }) => pattern.test(location.replaceAll('\\"', '"')))
      ? location.replace(/^.*:/, '***（檔名已遮蔽）:')
      : location;
    console.error(`${rule} ${safeLocation} ${message}`);
  }
  if (issues.length > 0) {
    console.error('請撤銷金鑰並改用環境變數；若為誤報，請在該行加註 `secret-scan: allow`。');
    process.exitCode = 1;
  }
}

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import test from 'node:test';

import { deniedShellCommand } from './opencode-shell-deny.mjs';

test('改寫後的指令會把原因印到 stderr 並以 exit 1 結束', () => {
  const reason = `[BLOCKED] php artisan test requires APP_ENV=testing. 請改用 'APP_ENV=testing' "重跑"`;
  const result = spawnSync(deniedShellCommand(reason), { shell: true, encoding: 'utf8' });
  assert.equal(result.status, 1);
  assert.equal(result.stderr.trim(), reason);
});

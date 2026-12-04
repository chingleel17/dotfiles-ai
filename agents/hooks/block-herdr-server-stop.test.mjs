import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { BLOCK_REASON, isHerdrServerStop } from './block-herdr-server-stop.mjs';

test('攔截停止服務、重啟 hc 與停止 Herdr 工作階段的指令', () => {
  const commands = [
    'hc server stop',
    String.raw`& "C:\Program Files\Herdr\HC.EXE" 'server' 'stop' --json`,
    'hc server --json restart --fresh',
    'hc server `\r\n  stop',
    'herdr server stop',
    'herdr --session "my work" server stop',
    'herdr --machine=remote server stop',
    './herdr session stop my-session',
    'herdr server --allow-unelevated-clients stop',
    'hc ls; herdr server stop',
    `hc exec 'hc server stop'`,
  ];
  for (const command of commands) {
    assert.equal(isHerdrServerStop(command), true, command);
  }
});

test('放行一般操作與名稱相似的指令', () => {
  const commands = [
    'hc server status',
    'hc server start',
    'hc server --help',
    'hc.exe read t7',
    'hc interrupt t7',
    'herdr agent list',
    'herdr server reload-config',
    'herdr session list',
    'other-herdr server stop',
    'hc server stoppable',
  ];
  for (const command of commands) {
    assert.equal(isHerdrServerStop(command), false, command);
  }
});

test('Claude Code hook 以結束狀態 2 拒絕 Bash 與 PowerShell 呼叫', () => {
  const hook = fileURLToPath(new URL('./block-herdr-server-stop.mjs', import.meta.url));
  for (const tool of ['Bash', 'PowerShell']) {
    const runHook = (command) => spawnSync(process.execPath, [hook], {
      input: JSON.stringify({ tool_name: tool, tool_input: { command } }),
      encoding: 'utf8',
    });
    const blocked = runHook('hc server stop');
    assert.equal(blocked.status, 2);
    assert.equal(blocked.stderr.trim(), BLOCK_REASON);
    assert.equal(runHook('hc server status').status, 0);
  }
});

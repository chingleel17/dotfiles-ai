import { existsSync, realpathSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { Plugin } from '@opencode/plugin';

// OpenCode 會沿著符號連結，從儲存庫內的外掛位置解析匯入。
import { deniedShellCommand } from '../../../agents/hooks/opencode-shell-deny.mjs';

export default Plugin.define({
  id: 'block-test-commands',
  async setup(ctx) {
    const claudeHook = join(homedir(), '.claude', 'hooks', 'block-test-commands.mjs');
    const repoHook = new URL(
      '../../../agents/hooks/block-test-commands.mjs',
      pathToFileURL(realpathSync(fileURLToPath(import.meta.url))),
    );
    const hookUrl = existsSync(repoHook) ? repoHook : pathToFileURL(claudeHook);
    const { evaluateTestCommand } = await import(hookUrl.href);

    await ctx.shell.hook('create.before', (event) => {
      const result = evaluateTestCommand(event.command, {
        cwd: event.cwd,
        environment: { ...process.env, ...event.env },
      });
      if (result?.command) {
        event.command = result.command;
      } else if (result) {
        // OpenCode 無法詢問使用者，無法確認時一律阻擋。
        event.command = deniedShellCommand(`${result.reason} 請改由使用者自行執行。`);
      }
    });
  },
});

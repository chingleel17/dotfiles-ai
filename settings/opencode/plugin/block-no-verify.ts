import { existsSync, realpathSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { Plugin } from '@opencode/plugin';

// OpenCode 會沿著符號連結，從儲存庫內的外掛位置解析匯入。
import { deniedShellCommand } from '../../../agents/hooks/opencode-shell-deny.mjs';

export default Plugin.define({
  id: 'block-no-verify',
  async setup(ctx) {
    const claudeHook = join(homedir(), '.claude', 'hooks', 'block-no-verify.mjs');
    const repoHook = new URL(
      '../../../agents/hooks/block-no-verify.mjs',
      pathToFileURL(realpathSync(fileURLToPath(import.meta.url))),
    );
    const hookUrl = existsSync(repoHook) ? repoHook : pathToFileURL(claudeHook);
    const { NO_VERIFY_REASON, hasNoVerify } = await import(hookUrl.href);

    await ctx.shell.hook('create.before', (event) => {
      if (hasNoVerify(event.command)) {
        event.command = deniedShellCommand(`[BLOCKED] ${NO_VERIFY_REASON}請移除該旗標後再執行。`);
      }
    });
  },
});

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
    const { findBlockedTestCommand, shouldSetTestingEnv } = await import(hookUrl.href);

    await ctx.shell.hook('create.before', (event) => {
      const { command, cwd, env } = event;
      if (shouldSetTestingEnv?.(command, cwd, { ...process.env, ...env })) {
        env.APP_ENV = 'testing';
      }
      const blockedLabel = findBlockedTestCommand(command, { environment: env });
      if (blockedLabel !== null) {
        event.command = deniedShellCommand(
          `[BLOCKED] ${blockedLabel} requires APP_ENV=testing. `
          + 'Use an isolated test database and explicitly set APP_ENV=testing.',
        );
      }
    });
  },
});

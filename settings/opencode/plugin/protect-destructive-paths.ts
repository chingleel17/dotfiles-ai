import { realpathSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { Plugin } from '@opencode/plugin';

// OpenCode 會沿著符號連結，從儲存庫內的外掛位置解析匯入。
import { deniedShellCommand } from '../../../agents/hooks/opencode-shell-deny.mjs';

export default Plugin.define({
  id: 'protect-destructive-paths',
  async setup(ctx) {
    // OpenCode 從全域連結載入插件，共用 hook 的路徑從 repo 原檔計算。
    const source = pathToFileURL(realpathSync(fileURLToPath(import.meta.url)));
    const { default: guard } = await import(
      new URL('../../../agents/hooks/protect-destructive-paths.js', source).href
    );

    await ctx.shell.hook('create.before', (event) => {
      const result = guard.evaluateCommandString(event.command, event.cwd, event.env);
      if (!result.ok) {
        event.command = deniedShellCommand(
          `[BLOCKED] Destructive delete in OpenCode: ${result.method} -> ${result.target}`,
        );
      }
    });
  },
});

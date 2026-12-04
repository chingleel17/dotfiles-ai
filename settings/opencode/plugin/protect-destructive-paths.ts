import { realpathSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { Plugin } from '@opencode/plugin';

export default Plugin.define({
  id: 'protect-destructive-paths',
  async setup(ctx) {
    // OpenCode 從全域連結載入插件，共用 hook 的路徑從 repo 原檔計算。
    const source = pathToFileURL(realpathSync(fileURLToPath(import.meta.url)));
    const { default: guard } = await import(
      new URL('../../../agents/hooks/protect-destructive-paths.js', source).href
    );

    await ctx.shell.hook('create.before', ({ command, cwd, env }) => {
      const result = guard.evaluateCommandString(command, cwd, env);
      if (!result.ok) {
        throw new Error(
          `Blocked destructive delete in OpenCode: ${result.method} -> ${result.target}`,
        );
      }
    });
  },
});

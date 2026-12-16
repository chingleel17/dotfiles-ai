import { Plugin } from '@opencode/plugin';

// OpenCode 會沿著符號連結，從儲存庫內的外掛位置解析匯入。
import { BLOCK_REASON, isHerdrServerStop } from '../../../agents/hooks/block-herdr-server-stop.mjs';
import { deniedShellCommand } from '../../../agents/hooks/opencode-shell-deny.mjs';

export default Plugin.define({
  id: 'block-herdr-server-stop',
  async setup(ctx) {
    await ctx.permission.hook('evaluate', (event) => {
      if (event.action === 'shell' && event.resources.some(isHerdrServerStop)) {
        event.effect = 'deny';
        event.message = BLOCK_REASON;
      }
    });

    // 權限檢查使用掃描後的片段；啟動 shell 前再檢查原始指令。
    await ctx.shell.hook('create.before', (event) => {
      if (isHerdrServerStop(event.command)) event.command = deniedShellCommand(BLOCK_REASON);
    });
  },
});

import { Plugin } from '@opencode/plugin';

// OpenCode 會沿著符號連結，從儲存庫內的外掛位置解析匯入。
import { evaluateProjectScope } from '../../../agents/hooks/guard-project-scope.mjs';
import { deniedShellCommand } from '../../../agents/hooks/opencode-shell-deny.mjs';

const MAX_REMEMBERED = 100;

export default Plugin.define({
  id: 'guard-project-scope',
  async setup(ctx) {
    const project = ctx.location.directory;
    const verdicts = new Map();

    // create.before 先於權限判斷執行，且只有這裡拿得到完整指令、cwd 與 env。
    // env 不可改用 process.env：背景服務的 HC_TERMINAL_ID 是服務啟動時的舊值。
    await ctx.shell.hook('create.before', (event) => {
      const { command } = event;
      const verdict = evaluateProjectScope(command, { cwd: event.cwd, project, env: event.env });
      if (verdict?.decision === 'deny') {
        event.command = deniedShellCommand(verdict.reason);
        return;
      }
      verdicts.delete(command);
      verdicts.set(command, verdict);
      if (verdicts.size > MAX_REMEMBERED) verdicts.delete(verdicts.keys().next().value);
    });

    // 權限判斷只有拆解後的片段，先找回完整指令的結果，找不到才直接檢查片段。
    await ctx.permission.hook('evaluate', (event) => {
      if (event.action !== 'shell' || event.effect === 'deny') return;
      const command = [...verdicts.keys()].reverse()
        .find((item) => event.resources.every((resource) => item.includes(resource)));
      const verdict = command === undefined
        ? evaluateProjectScope(event.resources.join('\n'), { cwd: project, project, env: {} })
        : verdicts.get(command);
      if (verdict?.decision === 'ask') {
        event.effect = 'ask';
        event.message = verdict.reason;
      }
    });
  },
});

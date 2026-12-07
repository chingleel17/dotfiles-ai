import { View, div } from "gpui-kit";
import { closeOverlay, focused, panes, props, run, theme } from "herdr";

const SPLIT_DIRECTIONS = new Map([
  ["left", "right"],
  ["right", "right"],
  ["up", "down"],
  ["down", "down"],
]);
const SWAP_WAIT_MS = 25;
const SWAP_ATTEMPTS = 20;

export default class SplitDirection extends View {
  init(_props, cx) {
    this.focusHandle = cx.focus_handle();
    this.focusHandle.focus();
  }

  split(key, cx) {
    const overlay = props().overlay;
    const target = focused();
    if (!target?.pane) {
      closeOverlay(overlay);
      return;
    }

    const direction = SPLIT_DIRECTIONS.get(key);
    if (key === direction) {
      closeOverlay(overlay);
      run("pane.split", { pane: target.pane, direction });
      return;
    }

    this.splitting = true;
    const previousPanes = new Set(panes().map(({ pane }) => pane));
    run("pane.split", { pane: target.pane, direction });
    cx.spawn(async (task) => {
      // run() 會將指令排入佇列，等布局更新後再交換新舊窗格。
      for (let attempt = 0; attempt < SWAP_ATTEMPTS; attempt += 1) {
        await task.sleep(SWAP_WAIT_MS);
        const newPane = panes().find(({ pane, tab, focused }) =>
          tab === target.tab && focused && !previousPanes.has(pane));
        if (newPane) {
          run("pane.swap", { pane: newPane.pane, target: target.pane });
          break;
        }
      }
      closeOverlay(overlay);
    });
  }

  render() {
    return div()
      .id("split-direction")
      .track_focus(this.focusHandle)
      .on_key_down((event, cx) => {
        if (this.splitting) {
          cx.stop_propagation();
          return;
        }
        if (SPLIT_DIRECTIONS.has(event.key)) {
          cx.stop_propagation();
          this.split(event.key, cx);
        }
      })
      .size_full()
      .p(14)
      .text_color(theme().foreground)
      .child("↑ ↓ ← → 分割窗格　Esc 取消");
  }
}

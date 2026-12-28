// 衍生自 Herdr App 的 workspace-chrome footer（Apache-2.0，詳見同目錄 LICENSE）。
// 側欄底部只保留 Settings 與更新提示，省略內建的 Add machine。

import { View, div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { layout, run, theme, updates } from "herdr";

// 側欄窄於此寬度時只顯示圖示，與其他側欄 mod 一致。
const RAIL_WIDTH = 160;

function sidebarWidth(node) {
  if (node?.id === "sidebar") return node.size?.px;
  for (const child of node?.children ?? []) {
    const width = sidebarWidth(child);
    if (width !== undefined) return width;
  }
  return undefined;
}

export default class SidebarFooter extends View {
  render() {
    const t = theme();
    const rail = (sidebarWidth(layout()) ?? Infinity) < RAIL_WIDTH;
    const ready = div().size(6).rounded_full().bg(t.accent);
    return v_flex().size_full().bg(t.chrome).border_t(1).border_color(t.border).px(8).justify_center().text_size(13)
      .when(rail, (el) => el.px(0).items_center())
      .child(h_flex().id("settings").h(22).px(8).gap(9).items_center().rounded(6)
        .when(rail, (el) => el.relative().w(32).px(0).justify_center().tooltip("Settings"))
        .text_color(t.muted).hover((s) => s.bg(t.hover).text_color(t.foreground)).cursor_pointer()
        .on_click(() => run("app.settings")).child(svg("mods/workspace-chrome/settings.svg").size(14))
        .when(!rail, (el) => el.child("Settings"))
        .when(Boolean(updates().app.ready), (el) => el.child(rail ? ready.absolute().top(2).right(6) : ready)));
  }
}

import { Plugin } from "@opencode/plugin/tui";

export default Plugin.define({
  id: "local.hide-sidebar-project-path",
  setup(context) {
    context.ui.slot({
      replace: "sidebar.footer",
      render: () => null,
    });
  },
});

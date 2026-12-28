# Spaces Compact

> Show Git branches in the Herdr App Spaces sidebar so you can tell workspaces apart.

[繁體中文](README.md) | English

## Install and use

Follow the [setup guide](../../../docs/setup.md) to link the Herdr App mods. In the active `layouts/<name>.json`, change `content.mod` on the Spaces block from `spaces` to `spaces-compact`. Clone a built-in layout before making structural changes.

The Space status dot appears on the right of each row. The expanded sidebar shows the Git branch below the Space name. Rows use a single line when the branch is `main` or `master`, or its last segment matches the Space name; hover over the row to see the branch. When the main checkout and a worktree both have Spaces, the worktree is nested under the main checkout. The mod uses the working directory of the first terminal that has one, falling back to the Space folder.

## Source and license

Derived from the Spaces mod in Herdr App v0.1.18. See [LICENSE](LICENSE).

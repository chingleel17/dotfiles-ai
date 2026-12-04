---
description: Apply an OpenSpec change with persistent Goal execution
agent: build
subtask: false
---

Apply OpenSpec change `$1`.

1. Check the active Goal:
   - If none exists, create one for completing this change.
   - If it is for another change, stop and report the conflict.
2. Follow the `openspec-apply-change` skill for `$1`.
3. Continue autonomously through all incomplete tasks; update `tasks.md` only when work is actually complete.
4. Fix locally solvable validation failures and run the required verification.
5. Mark the Goal complete only when all required tasks and validation are complete; otherwise keep progressing or report a concrete external blocker.

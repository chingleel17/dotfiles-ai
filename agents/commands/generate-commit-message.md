---
description: 根據暫存的 git 變更自動生成 commit message
agent: build
# model: opencode/mimo-v2.5-free
model: openai/gpt-6-luna
#model: github-copilot/gemini-3.8-flash
skill: generate-commit-message
---

Run /generate-commit-message to generate a commit message based on the staged git changes.

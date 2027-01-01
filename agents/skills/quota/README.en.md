# Quota

> Lets AI agents check Claude and ChatGPT subscription usage for themselves and stop at a level you choose.

[繁體中文](README.md) | English

## Why this exists

When you hand an agent a long job, such as writing questions or sorting scraped data, it is hard to know in advance how much quota 100 items will take. Time and item counts make poor stopping points, and an unattended run can use up the quota you need for your own work.

Telling the agent to "stop at 70% of the 5h limit" does not help either: it cannot see account usage, so it guesses. This tool gives it the real numbers.

## In use

With the skill installed, state the limit in your task:

> Write 100 questions. Stop when Claude reaches 70% of the 5h limit or 60% of the weekly limit.

The agent works in batches, checks usage after each one, then saves its progress and reports back when a limit is reached. You can also run the check yourself. Output is in Traditional Chinese:

```console
$ node scripts/quota.mjs check claude --5h 70 --week 60
OK claude｜5h 53%（上限 70%，12/31 12:00 重置）｜week 39%（上限 60%，01/06 00:00 重置）

$ node scripts/quota.mjs check chatgpt --week 60
OK chatgpt｜week 22%（上限 60%，01/06 10:12 重置）
```

`上限` is the limit you set, and `重置` is when the window resets.

| Result | Exit code | Meaning |
| --- | --- | --- |
| `OK` | 0 | Below the limits; safe to continue |
| `STOP` | 10 | A window reached its limit, or the quota is exhausted |
| `UNKNOWN` | 20 | Usage could not be read; do not treat this as safe to continue |

Invalid arguments exit with 2. Without limits, `claude` defaults to 70% for 5h and 60% for the week, and `chatgpt` to 60% for the week. If you set either limit, only the windows you name are checked.

## Getting started

You need Node.js. If [SessionHub](https://github.com/chingleel17/SessionHub) is installed and running, its usage data is used directly. To check usage when it is not running, install the CLI for each account and sign in with your subscription:

- `claude`: [Claude Code](https://code.claude.com/docs)
- `chatgpt`: [Codex CLI](https://github.com/openai/codex). This also covers ChatGPT used through OpenCode, as long as both are signed in to the same account.

There are no package dependencies. See the [setup guide](../../../docs/setup.md) to link the skill to your AI tools. If you only want the CLI, copy `scripts/quota.mjs` on its own.

## How it works

Sources are tried in this order:

1. **SessionHub snapshot**: reads the local `activity-snapshot.json`, with no network access or quota use. The usage must have been fetched within the last five minutes, based on `fetchedAt` in the snapshot; otherwise the next source is used.
2. **Local cache**: a result from the last minute.
3. **Direct check**: through each platform's CLI.

Direct checks work as follows:

- **Claude**: sends one minimal Haiku request and reads usage from the `rate_limit_event` in the response. Each check uses a tiny amount of quota (about $0.0002 equivalent when measured), and may start a 5h window if none is active.
- **ChatGPT**: calls `account/rateLimits/read` through `codex app-server`, without calling a model.
- Results are stored in `~/.cache/quota/`. The file holds only usage percentages, reset times, and the time of the check. The tool never reads your credentials; each CLI handles its own sign-in.

## Limitations

- The numbers cover the whole account. They cannot show how much a single task used.
- Usage is only checked between batches, so a run can go over the limit by up to one batch. Leave some headroom.
- Stopping is still up to the agent. The tool does not interrupt a task.
- If the agent's sandbox blocks network access or other CLIs, the result is `UNKNOWN`.
- No official documentation was found for the usage percentages in `rate_limit_event`, and `codex app-server` is marked experimental, so a CLI update may require changes here. Anything that cannot be parsed returns `UNKNOWN`, never 0%.

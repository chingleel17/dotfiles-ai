import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import * as util from "node:util";

/**
 * 危險測試指令樣式。
 *
 * 無論在主機或容器執行，都必須明確使用 testing 環境才允許執行。
 */
const BLOCKED_COMMANDS = [
  {
    pattern: /(?:^|[\s;&|('"`])artisan\s+test\b/i,
    label: "php artisan test",
  },
  {
    pattern: /(?:^|[\s;&|(/\\'"`])(?:phpunit(?!\.xml\b)|pest)(?:\.bat|\.phar)?\b/i,
    label: "phpunit / pest",
  },
  {
    pattern: /\bmigrate:fresh\b|\bmigrate\s+--fresh\b/i,
    label: "migrate:fresh",
  },
];

const TESTING_ENV_PATTERN = /\bAPP_ENV\s*=\s*["']?testing\b/i;

// 只處理單一本機測試指令，可帶 --compact 與 --filter。引號內的 | 是 filter 的一部分，不是 shell 管線。
const DIRECT_TEST = /^php[ \t]+artisan[ \t]+test(?:[ \t]+(?:--compact|--filter(?:=|[ \t]+)(?:'[\w:|.-]+'|"[\w:|.-]+"|[\w:.-]+)))*$/;

export function shouldSetTestingEnv(command, cwd, environment) {
  if (typeof command !== "string" || !DIRECT_TEST.test(command.trim()) || !cwd) return false;
  if (Object.keys(environment).some(key => /^(APP_ENV$|DB_|APP_CONFIG_CACHE$)/i.test(key))) return false;
  if (existsSync(join(cwd, "bootstrap/cache/config.php"))) return false;

  try {
    const testing = util.parseEnv(readFileSync(join(cwd, ".env.testing"), "utf8"));
    if (testing.APP_ENV !== "testing" || testing.DB_URL || testing.APP_CONFIG_CACHE) return false;
    if (testing.DB_CONNECTION === "sqlite" && testing.DB_DATABASE === ":memory:") return true;

    const local = util.parseEnv(readFileSync(join(cwd, ".env"), "utf8"));
    const database = testing.DB_DATABASE ?? "";
    return /^(pgsql|mysql|mariadb)$/.test(testing.DB_CONNECTION ?? "")
      && /^\w+$/.test(database) && /(?:^|_)(?:test|testing)(?:_|$)/i.test(database)
      && !!local.DB_DATABASE && !local.DB_URL
      && database.toLowerCase() !== local.DB_DATABASE.toLowerCase();
  } catch {
    return false;
  }
}

export function findBlockedTestCommand(
  command,
  { environment = process.env } = {},
) {
  if (typeof command !== "string" || command.trim() === "") {
    return null;
  }

  const testingEnvironment =
    environment.APP_ENV?.trim().toLowerCase() === "testing" ||
    TESTING_ENV_PATTERN.test(command);
  if (testingEnvironment) {
    return null;
  }

  return (
    BLOCKED_COMMANDS.find(({ pattern }) => pattern.test(command))?.label ?? null
  );
}

if (process.argv[1] && process.argv[1].endsWith("block-test-commands.mjs")) {
  let input = "";

  try {
    input = readFileSync(0, "utf8");
  } catch {
    process.exit(0);
  }

  let payload;

  try {
    payload = JSON.parse(input);
  } catch {
    process.exit(0);
  }

  const toolInput = payload?.tool_input ?? {};
  // Bash 與 PowerShell 工具都以 command 傳遞指令字串。
  const command = toolInput.command;
  if (["Bash", "PowerShell"].includes(payload?.tool_name)
      && shouldSetTestingEnv(command, payload.cwd, process.env)) {
    // Claude 的 hook 是子程序；用 Artisan 的選項傳遞環境，不變更工具權限。
    console.log(JSON.stringify({
      hookSpecificOutput: {
        hookEventName: "PreToolUse",
        updatedInput: { ...toolInput, command: `${command.trim()} --env=testing` },
      },
    }));
    process.exit(0);
  }
  const blockedLabel = findBlockedTestCommand(command);

  if (blockedLabel !== null) {
    console.error(`[BLOCKED] ${blockedLabel} requires APP_ENV=testing.`);
    console.error(
      "It may rebuild the shared development database. Use an isolated test database and explicitly set APP_ENV=testing.",
    );
    process.exit(2);
  }

  process.exit(0);
}

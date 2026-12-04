import { readFileSync } from "node:fs";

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
    pattern: /(?:^|[\s;&|(/\\'"`])(?:phpunit|pest)(?:\.bat|\.phar)?\b/i,
    label: "phpunit / pest",
  },
  {
    pattern: /\bmigrate:fresh\b|\bmigrate\s+--fresh\b/i,
    label: "migrate:fresh",
  },
];

const TESTING_ENV_PATTERN = /\bAPP_ENV\s*=\s*["']?testing\b/i;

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

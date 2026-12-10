import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

import { findBlockedTestCommand, shouldSetTestingEnv } from "./block-test-commands.mjs";

const hostOptions = {
  environment: {},
};

test("Claude 與 OpenCode 共用隔離判斷；Claude 保留工具參數及權限", t => {
  const cwd = mkdtempSync(join(tmpdir(), "artisan-hook-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  writeFileSync(join(cwd, ".env"), "DB_DATABASE=app\n");
  writeFileSync(join(cwd, ".env.testing"), "APP_ENV=testing\nDB_CONNECTION=pgsql\nDB_DATABASE=app_test\n");
  const command = "php artisan test --filter 'One|Two'";
  assert.equal(shouldSetTestingEnv(command, cwd, {}), true);
  assert.equal(shouldSetTestingEnv(command, cwd, { DB_URL: "override" }), false);
  assert.equal(shouldSetTestingEnv(command + "; php artisan migrate:fresh", cwd, {}), false);
  assert.equal(shouldSetTestingEnv("php artisan test --compact", cwd, {}), true);
  assert.equal(shouldSetTestingEnv("php artisan test --compact --filter One", cwd, {}), true);
  assert.equal(shouldSetTestingEnv("php artisan test --compact && php artisan migrate:fresh", cwd, {}), false);

  const script = fileURLToPath(new URL("./block-test-commands.mjs", import.meta.url));
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^(APP_ENV$|DB_|APP_CONFIG_CACHE$)/i.test(key)));
  for (const tool_name of ["Bash", "PowerShell"]) {
    const tool_input = { command, timeout: 60000 };
    const result = spawnSync(process.execPath, [script], {
      env, encoding: "utf8", input: JSON.stringify({ cwd, tool_name, tool_input }),
    });
    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(JSON.parse(result.stdout).hookSpecificOutput, {
      hookEventName: "PreToolUse",
      updatedInput: { ...tool_input, command: `${command} --env=testing` },
    });
  }
  writeFileSync(join(cwd, ".env"), "DB_DATABASE=app_test\n");
  assert.equal(shouldSetTestingEnv(command, cwd, {}), false);
});

test("攔截未指定 testing 環境的主機測試", () => {
  assert.equal(
    findBlockedTestCommand("php artisan test", hostOptions),
    "php artisan test",
  );
  assert.equal(
    findBlockedTestCommand("vendor/bin/phpunit", hostOptions),
    "phpunit / pest",
  );
});

test("讀取 PHPUnit 設定檔不觸發防護，但執行 runner 時仍會攔截", () => {
  for (const command of ["Get-Content phpunit.xml", "cat ./phpunit.xml.dist"]) {
    assert.equal(findBlockedTestCommand(command, hostOptions), null);
  }
  assert.equal(findBlockedTestCommand("vendor/bin/phpunit -c phpunit.xml", hostOptions), "phpunit / pest");
});

test("攔截 Docker 容器內的危險測試指令", () => {
  assert.equal(
    findBlockedTestCommand("docker exec app php artisan test", hostOptions),
    "php artisan test",
  );
  assert.equal(
    findBlockedTestCommand("docker compose exec app vendor/bin/pest", hostOptions),
    "phpunit / pest",
  );
});

test("Docker 指令明確使用 testing 環境時允許執行", () => {
  assert.equal(
    findBlockedTestCommand(
      "docker exec -e APP_ENV=testing app php artisan test",
      hostOptions,
    ),
    null,
  );
});

test("主機指令明確使用 testing 環境時允許執行", () => {
  assert.equal(
    findBlockedTestCommand("APP_ENV=testing php artisan test", hostOptions),
    null,
  );
});

test("目前程序位於 testing 環境時允許執行", () => {
  assert.equal(
    findBlockedTestCommand("php artisan test", {
      environment: { APP_ENV: "testing" },
    }),
    null,
  );
});

test("非 testing 環境攔截危險資料庫指令", () => {
  assert.equal(
    findBlockedTestCommand("php artisan migrate:fresh", {
      environment: { APP_ENV: "local" },
    }),
    "migrate:fresh",
  );
});

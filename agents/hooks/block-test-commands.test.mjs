import assert from "node:assert/strict";
import test from "node:test";

import { findBlockedTestCommand } from "./block-test-commands.mjs";

const hostOptions = {
  environment: {},
};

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

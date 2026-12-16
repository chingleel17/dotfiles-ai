import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import { UNVERIFIED_DECISION, evaluateTestCommand } from "./block-test-commands.mjs";

function project(t, files = {}) {
  const cwd = mkdtempSync(join(tmpdir(), "artisan-hook-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  for (const [name, content] of Object.entries(files)) {
    mkdirSync(join(cwd, name, ".."), { recursive: true });
    writeFileSync(join(cwd, name), content);
  }
  return cwd;
}

const MEMORY_XML = `<phpunit><php>
  <env name="APP_ENV" value="testing"/>
  <env name="DB_CONNECTION" value="sqlite"/>
  <env name="DB_DATABASE" value=":memory:"/>
</php></phpunit>`;
const LOCAL_ENV = "DB_CONNECTION=mysql\nDB_DATABASE=app\n";
const TESTING_ENV = "APP_ENV=testing\nDB_CONNECTION=pgsql\nDB_DATABASE=app_test\n";

const label = (command, cwd, environment = {}) => evaluateTestCommand(command, { cwd, environment })?.label ?? null;

test("沒有隔離設定時，各種寫法的測試指令都要求確認", t => {
  const cwd = project(t, { ".env": LOCAL_ENV });
  for (const [command, expected] of [
    ["php artisan test", "php artisan test"],
    ["php artisan test --parallel", "php artisan test"],
    ["cd api && php artisan test 2>&1 | tail -20", "php artisan test"],
    ["bash <<'EOS'\nphp artisan test\nEOS", "php artisan test"],
    ["vendor/bin/phpunit", "phpunit / pest"],
    ["vendor/bin/phpunit -c phpunit.xml", "phpunit / pest"],
    ["vendor/bin/paratest", "phpunit / pest"],
    ['& "C:\\project\\vendor\\bin\\phpunit.bat" -c phpunit.xml', "phpunit / pest"],
    ["php vendor/bin/phpunit", "phpunit / pest"],
    ["php -d memory_limit=-1 vendor/bin/pest", "phpunit / pest"],
    ['bash -lc "vendor/bin/phpunit"', "phpunit / pest"],
    ['pwsh -Command "vendor/bin/pest"', "phpunit / pest"],
    ['Write-Output "只是文字"; vendor/bin/pest', "phpunit / pest"],
    ["Get-Content phpunit.xml\nvendor/bin/phpunit", "phpunit / pest"],
    ['echo "$(vendor/bin/phpunit)"', "phpunit / pest"],
    ["echo `vendor/bin/pest`", "phpunit / pest"],
    ['bash -lc \'echo "$(vendor/bin/phpunit)"\'', "phpunit / pest"],
    ["time vendor/bin/phpunit", "phpunit / pest"],
    ["nice -n 10 php vendor/bin/pest", "phpunit / pest"],
    ["npx pest", "phpunit / pest"],
    ["if vendor/bin/phpunit; then echo done; fi", "phpunit / pest"],
    ["timeout 600 php artisan test", "php artisan test"],
    ["timeout -s KILL 60 vendor/bin/pest", "phpunit / pest"],
    ["xargs php artisan test", "php artisan test"],
    ["Invoke-Expression 'php artisan test'", "php artisan test"],
    ["strace -f php artisan test", "php artisan test"],
    ["php artisan migrate:fresh --seed", "migrate:fresh"],
    ["php artisan migrate --fresh", "migrate:fresh"],
    ['pwsh -Command "php artisan migrate:fresh"', "migrate:fresh"],
    ["echo `php artisan migrate:fresh`", "migrate:fresh"],
  ]) {
    assert.equal(label(command, cwd), expected, command);
  }
  assert.equal(evaluateTestCommand("php artisan test", { cwd, environment: {} }).decision, UNVERIFIED_DECISION);
});

test("讀取路徑、搜尋文字與傳送訊息不視為執行測試", t => {
  const cwd = project(t);
  for (const command of [
    "Get-Content phpunit.xml",
    "cat ./phpunit.xml.dist",
    "Get-Content composer.json,package.json,vite.config.ts,routes/settings.php,phpunit.xml",
    "Get-Content vendor/bin/phpunit",
    "git ls-files vendor/bin/pest",
    "grep phpunit README.md",
    'grep -rn "artisan test" .',
    'hc send t4f "php artisan test; vendor/bin/pest; migrate:fresh"',
    'node --input-type=module -e "const command = \'vendor/bin/phpunit -c phpunit.xml\'; console.log(command)"',
    'Write-Output "vendor/bin/phpunit"',
    "echo php artisan test",
    "echo '$(vendor/bin/phpunit)'",
    "command -v phpunit",
    "which pest",
    "docker compose ps",
  ]) {
    assert.equal(evaluateTestCommand(command, { cwd, environment: {} }), null, command);
  }
});

test("容器與遠端執行一律要求確認，即使主機設定已隔離或指定 APP_ENV=testing", t => {
  const cwd = project(t, { ".env": LOCAL_ENV, "phpunit.xml": MEMORY_XML });
  for (const [command, expected] of [
    ["docker exec app php artisan test", "php artisan test"],
    ["docker exec -e APP_ENV=testing app php artisan test", "php artisan test"],
    ["docker compose exec app vendor/bin/pest", "phpunit / pest"],
    ["docker compose exec -T app vendor/bin/pest", "phpunit / pest"],
    ['docker exec app sh -c "vendor/bin/phpunit"', "phpunit / pest"],
    ["docker-compose exec app php artisan test", "php artisan test"],
    ["docker compose exec --index 1 app php artisan test", "php artisan test"],
    ["docker compose run -p 8000:80 app php artisan test", "php artisan test"],
    ["docker run --rm -v $(pwd):/app -w /app php:8.3 php artisan test", "php artisan test"],
    ["podman exec app php artisan test", "php artisan test"],
    ["kubectl exec -it pod -- php artisan test", "php artisan test"],
    ["ssh prod 'cd /app && php artisan test'", "php artisan test"],
    ["./vendor/bin/sail artisan test", "php artisan test"],
    ["sail test", "sail test"],
    ["sail pest", "phpunit / pest"],
    ["sail artisan migrate:fresh", "migrate:fresh"],
  ]) {
    const result = evaluateTestCommand(command, { cwd, environment: {} });
    assert.equal(result?.label ?? null, expected, command);
    assert.match(result.reason, /容器或遠端/, command);
  }
});

test("phpunit.xml 指定 sqlite :memory: 時直接放行，不需改寫", t => {
  const cwd = project(t, { ".env": LOCAL_ENV, "phpunit.xml": MEMORY_XML });
  for (const command of [
    "php artisan test",
    "php artisan test --parallel 2>&1 | tail -20",
    "vendor/bin/pest --filter Foo",
    "vendor/bin/phpunit tests/Feature",
    "php artisan test --compact && vendor/bin/pest",
  ]) {
    assert.equal(evaluateTestCommand(command, { cwd, environment: {} }), null, command);
  }
  // 環境變數已存在時，phpunit.xml 不會覆寫，無法確認。
  assert.equal(label("vendor/bin/pest", cwd, { DB_DATABASE: "app" }), "phpunit / pest");
  assert.equal(label("DB_DATABASE=app vendor/bin/pest", cwd), "phpunit / pest");
  // 指定其他設定檔、--env-file 時無法確認。
  assert.equal(label("vendor/bin/phpunit -c other.xml", cwd), "phpunit / pest");
  assert.equal(label("php artisan test --env-file=.env", cwd), "php artisan test");
  // migrate:fresh 不讀 phpunit.xml，仍連到 .env 的資料庫。
  assert.equal(label("php artisan migrate:fresh", cwd), "migrate:fresh");
});

test("phpunit.xml 的設定被註解掉時不算隔離", t => {
  const cwd = project(t, {
    ".env": LOCAL_ENV,
    "phpunit.xml": `<phpunit><php>
      <env name="APP_ENV" value="testing"/>
      <!-- <env name="DB_CONNECTION" value="sqlite"/> -->
      <!-- <env name="DB_DATABASE" value=":memory:"/> -->
    </php></phpunit>`,
  });
  assert.equal(label("vendor/bin/pest", cwd), "phpunit / pest");
  assert.equal(label("php artisan test", cwd), "php artisan test");
});

test("只有 APP_ENV=testing 而沒有 .env.testing 時不放行", t => {
  const cwd = project(t, { ".env": LOCAL_ENV });
  assert.equal(label("APP_ENV=testing php artisan test", cwd), "php artisan test");
  assert.equal(label("php artisan test", cwd, { APP_ENV: "testing" }), "php artisan test");
  assert.equal(label("php artisan test --env=testing", cwd), "php artisan test");
  assert.equal(label("APP_ENV=testing php artisan migrate:fresh", cwd), "migrate:fresh");
});

test(".env.testing 隔離時，artisan test 補上 --env=testing", t => {
  const cwd = project(t, { ".env": LOCAL_ENV, ".env.testing": TESTING_ENV });
  const rewritten = command => evaluateTestCommand(command, { cwd, environment: {} })?.command;
  assert.equal(rewritten("php artisan test --filter 'One|Two'"), "php artisan test --env=testing --filter 'One|Two'");
  assert.equal(rewritten("php artisan test --compact"), "php artisan test --env=testing --compact");
  assert.equal(rewritten("php artisan test --parallel 2>&1 | tail -20"), "php artisan test --env=testing --parallel 2>&1 | tail -20");
  assert.equal(rewritten("Write-Output x; php artisan test"), "Write-Output x; php artisan test --env=testing");
  // 切換目錄或指定其他專案的 artisan 時，cwd 的設定不適用。
  assert.equal(label("cd api; php artisan test --env=testing", cwd), "php artisan test");
  assert.equal(label("Set-Location api; vendor/bin/pest", cwd), "phpunit / pest");
  assert.equal(label("php api/artisan test --env=testing", cwd), "php artisan test");
  assert.equal(evaluateTestCommand("php ./artisan test --env=testing", { cwd, environment: {} }), null);
  // 已指定或已在 testing 環境時不需改寫。
  assert.equal(evaluateTestCommand("php artisan test --env=testing", { cwd, environment: {} }), null);
  assert.equal(evaluateTestCommand("APP_ENV=testing vendor/bin/pest", { cwd, environment: {} }), null);
  assert.equal(evaluateTestCommand("php artisan migrate:fresh --env=testing", { cwd, environment: {} }), null);
  // phpunit 沒有 --env，不能改寫。
  assert.equal(label("vendor/bin/pest", cwd), "phpunit / pest");
  // 串接其他危險指令時，以最嚴格的結果為準。
  assert.equal(label("php artisan test --compact && php artisan migrate:fresh", cwd), "migrate:fresh");
  assert.equal(label("php artisan test; php artisan test", cwd), "php artisan test");
  // 環境變數會覆寫 .env.testing，config cache 會略過所有 .env。
  assert.equal(label("php artisan test", cwd, { DB_URL: "override" }), "php artisan test");
  const cached = project(t, { ".env": LOCAL_ENV, ".env.testing": TESTING_ENV, "bootstrap/cache/config.php": "<?php return [];" });
  assert.equal(label("php artisan test", cached), "php artisan test");
});

test("切換目錄時改用目標目錄的設定判斷", t => {
  const fixture = project(t, {
    "project~1/.env": LOCAL_ENV,
    "project~1/.env.testing": TESTING_ENV,
    "project~1/phpunit.xml": MEMORY_XML,
    "project~1/sub/.env": LOCAL_ENV,
  });
  const root = join(fixture, "project~1");
  const run = (command, environment = {}) => evaluateTestCommand(command, { cwd: join(root, "sub"), environment });
  assert.equal(run(`cd "${root}" && vendor/bin/pest`), null);
  assert.equal(run("cd .. && php artisan test --env=testing"), null);
  assert.equal(run("Set-Location -Path ..; vendor/bin/pest"), null);
  if (process.platform === "win32") {
    const gitBash = root.replace(/\\/g, "/").replace(/^([a-z]):/i, (_, drive) => `/${drive.toLowerCase()}`);
    assert.equal(run(`cd "${gitBash}" && vendor/bin/pest`), null);
  }
  assert.equal(run("php ../artisan test --env=testing"), null);
  assert.equal(run("vendor/bin/pest")?.label, "phpunit / pest");
  assert.equal(run("cd ~ && vendor/bin/pest")?.label, "phpunit / pest");
  assert.equal(run("cd $PROJECT && vendor/bin/pest")?.label, "phpunit / pest");
  // 同一指令先設定的資料庫變數會覆寫專案設定。
  assert.equal(run("cd ..; export DB_DATABASE=app; vendor/bin/pest")?.label, "phpunit / pest");
  assert.equal(run('cd ..; $env:DB_DATABASE="app"; vendor/bin/pest')?.label, "phpunit / pest");
});

test(".env.testing 與 .env 使用同一個資料庫時不算隔離", t => {
  const cwd = project(t, { ".env": "DB_CONNECTION=pgsql\nDB_DATABASE=app_test\n", ".env.testing": TESTING_ENV });
  assert.equal(label("php artisan test", cwd), "php artisan test");
});

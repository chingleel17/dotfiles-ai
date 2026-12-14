import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import * as util from "node:util";

// 測試或 migrate:fresh 若連到開發資料庫會把資料清掉。
// 能從專案設定確認資料庫已隔離才放行；容器、遠端或無法確認時交給使用者確認。
// 無法確認時的處置。Claude Code 的 auto mode 也會對 hook 的 ask 跳出確認。
export const UNVERIFIED_DECISION = "ask";

const WRAPPERS = new Set(["env", "sudo", "command", "call", "exec", "time", "nice", "nohup", "npx", "timeout", "xargs", "stdbuf", "if", "then", "else", "elif", "do", "!"]);
const WRAPPER_VALUE_OPTIONS = new Set(["-u", "-g", "-n", "-s", "-k", "-I", "-L", "-P", "--user", "--group", "--adjustment", "--unset", "--signal", "--kill-after"]);
const SHELLS = new Set(["bash", "sh", "zsh", "pwsh", "powershell", "cmd"]);
const EVALUATORS = new Set(["invoke-expression", "iex", "eval"]);
// 從主機看不到這些環境實際使用的資料庫設定。
const REMOTES = new Set(["docker", "docker-compose", "podman", "podman-compose", "nerdctl", "kubectl", "sail", "ssh"]);
const RUNNERS = new Set(["phpunit", "pest", "paratest"]);
const REMOTE_TARGETS = new Set(["php", "artisan", ...RUNNERS, ...SHELLS]);
// 只輸出或搜尋文字，參數中的 artisan test 不會被執行。
const TEXT_COMMANDS = new Set(["echo", "printf", "write-output", "write-host", "grep", "rg", "findstr", "select-string", "git", "hc"]);
// 切換目錄後，hook 收到的 cwd 不再是測試實際讀取設定的位置。
const CHANGE_DIRECTORY = new Set(["cd", "pushd", "chdir", "set-location", "sl", "push-location"]);
const ASSIGNMENT = /^[\w:$.]+=\S*$/;
const OVERRIDING_ENV = /^(DB_|APP_CONFIG_CACHE$)/i;

// 回傳 $( 對應的 ) 之後的位置。
function substitutionEnd(command, start) {
  let depth = 1;
  let quote = null;
  let i = start;
  for (; i < command.length && depth; i++) {
    const current = command[i];
    if (current === "\\" || current === "`") {
      i++;
    } else if (quote) {
      if (current === quote) quote = null;
    } else if (current === "'" || current === '"') {
      quote = current;
    } else if (current === "(") {
      depth++;
    } else if (current === ")") {
      depth--;
    }
  }
  return i;
}

// 保留引號參數為單一 token，避免把訊息或程式碼中的命令當成 shell 指令。
function commandSegments(command) {
  const segments = [[]];
  let value = "";
  let quote = null;
  let started = false;
  const flush = () => {
    if (started) segments.at(-1).push(value);
    value = "";
    started = false;
  };
  for (let i = 0; i < command.length; i++) {
    const char = command[i];
    if (quote) {
      if (char === quote) {
        if (command[i + 1] === quote) {
          value += char;
          i++;
        } else {
          quote = null;
        }
      } else if ((char === "\\" || char === "`") && quote === '"' && command[i + 1] === '"') {
        value += command[++i];
      } else {
        value += char;
      }
    } else if (char === "'" || char === '"') {
      quote = char;
      started = true;
    } else if (char === "$" && command[i + 1] === "(") {
      // 指令替換屬於同一個參數，內容另由 substitutedCommands 檢查。
      const end = substitutionEnd(command, i + 2);
      value += command.slice(i, end);
      started = true;
      i = end - 1;
    } else if (";&|\n\r(){}".includes(char)) {
      flush();
      if (segments.at(-1).length) segments.push([]);
    } else if (/\s/.test(char)) {
      flush();
    } else {
      value += char;
      started = true;
    }
  }
  flush();
  return segments.filter(tokens => tokens.length);
}

function executableName(value) {
  return value?.split(/[/\\]/).at(-1)?.replace(/\.(?:exe|bat|cmd|phar)$/i, "").toLowerCase();
}

function substitutedCommands(command) {
  const commands = [];
  let quote = null;
  for (let i = 0; i < command.length; i++) {
    const char = command[i];
    if (char === "'" && quote !== '"') {
      quote = quote === "'" ? null : "'";
    } else if (quote !== "'") {
      if (char === "\\") {
        i++;
      } else if (char === '"') {
        quote = quote === '"' ? null : '"';
      } else if (char === "$" && command[i + 1] === "(") {
        const end = substitutionEnd(command, i + 2);
        commands.push(command.slice(i + 2, command[end - 1] === ")" ? end - 1 : end));
        i = end - 1;
      } else if (char === "`") {
        const end = command.indexOf("`", i + 1);
        if (end !== -1) {
          commands.push(command.slice(i + 1, end));
          i = end;
        }
      }
    }
  }
  return commands;
}

function scan(command, remote = false, hits = []) {
  for (const nested of substitutedCommands(command)) scan(nested, remote, hits);
  for (const tokens of commandSegments(command)) invocation(tokens, remote, {}, hits);
  return hits;
}

// Git Bash 的 /d/path 在 Windows 上是 D:/path。
function localPath(path) {
  return process.platform === "win32" ? path.replace(/^\/([a-z])(?=\/|$)/i, "$1:") : path;
}

function assignments(tokens, env = {}) {
  let count = 0;
  for (; ASSIGNMENT.test(tokens[count] ?? ""); count++) {
    const [name, ...value] = tokens[count].split("=");
    env = { ...env, [name.replace(/^\$env:/i, "")]: value.join("=") };
  }
  return { env, count };
}

function invocation(tokens, remote, prefix, hits) {
  const assigned = assignments(tokens, prefix);
  prefix = assigned.env;
  tokens = tokens.slice(assigned.count);
  const executable = executableName(tokens[0]);
  const args = tokens.slice(1);
  const hit = (label, kind, rest, dirs = hits.dirs ?? []) => hits.push({
    label, kind, remote, prefix: { ...hits.env, ...prefix }, args: rest, dirs, moved: !!hits.moved,
  });

  // 只有變數設定的段落（export、$env:），會影響後面的指令。
  if (!executable || executable === "export" || executable === "set") {
    hits.env = { ...hits.env, ...prefix, ...assignments(args).env };
    return;
  }
  if (CHANGE_DIRECTORY.has(executable)) {
    const target = args.find(arg => !arg.startsWith("-"));
    if (!target || target === "-" || target.startsWith("~") || /[$`]/.test(target)) hits.moved = true;
    else hits.dirs = [...(hits.dirs ?? []), localPath(target)];
    return;
  }

  if (executable === "command" && /^-[vV]$/.test(args[0] ?? "")) return;
  if (WRAPPERS.has(executable)) {
    let i = 0;
    while (args[i]?.startsWith("-")) {
      if (WRAPPER_VALUE_OPTIONS.has(args[i++])) i++;
    }
    if (executable === "timeout") i++;
    return invocation(args.slice(i), remote, prefix, hits);
  }
  if (SHELLS.has(executable)) {
    const index = args.findIndex(token => /^(?:-[a-z]*c|-command|\/c)$/i.test(token));
    if (index !== -1) scan(args.slice(index + 1).join(" "), remote, hits);
    return;
  }
  if (EVALUATORS.has(executable)) {
    scan(args.join(" "), remote, hits);
    return;
  }
  if (REMOTES.has(executable)) {
    if (executable === "sail" && args[0] === "test") return hits.push({ label: "sail test", kind: "artisan-test", remote: true, prefix, args });
    // 不依位置解析各工具的選項，往後找第一個會執行測試的程式。
    for (let i = 0; i < args.length; i++) {
      if (executable === "ssh" && /\s/.test(args[i])) {
        scan(args[i], true, hits);
      } else if (REMOTE_TARGETS.has(executableName(args[i]))) {
        return invocation(args.slice(i), true, {}, hits);
      }
    }
    return;
  }
  if (RUNNERS.has(executable)) return hit("phpunit / pest", "runner", args);
  if (executable === "php") {
    let i = 0;
    while (args[i]?.startsWith("-")) {
      const option = args[i++];
      if (["-r", "-B", "-R", "-F", "-E"].includes(option)) return;
      if (["-c", "-d", "--define"].includes(option)) i++;
      if (option === "-f") break;
    }
    return invocation(args.slice(i), remote, prefix, hits);
  }
  if (executable === "artisan") {
    // Laravel 以 artisan 所在目錄為專案根目錄。
    const dirs = [...(hits.dirs ?? []), localPath(dirname(tokens[0]))];
    if (args[0] === "test") return hit("php artisan test", "artisan-test", args.slice(1), dirs);
    if (args[0] === "migrate:fresh" || (args[0] === "migrate" && args.includes("--fresh"))) {
      return hit("migrate:fresh", "migrate", args.slice(1), dirs);
    }
    return;
  }
  // 保底：未列出的包裝程式帶著 artisan test 執行，無法得知實際環境。
  if (TEXT_COMMANDS.has(executable)) return;
  const index = args.findIndex((token, i) => executableName(token) === "artisan" && ["test", "migrate:fresh"].includes(args[i + 1]));
  if (index !== -1) invocation(args.slice(index), true, {}, hits);
}

function readEnvFile(path) {
  try {
    return util.parseEnv(readFileSync(path, "utf8"));
  } catch {
    return null;
  }
}

// phpunit.xml 的 <env>／<server> 會在 Laravel 載入 .env 前設定。去掉註解，避免把註解掉的設定當成生效。
function phpunitEnv(cwd) {
  for (const name of ["phpunit.xml", "phpunit.xml.dist"]) {
    let xml;
    try {
      xml = readFileSync(join(cwd, name), "utf8");
    } catch {
      continue;
    }
    const env = {};
    for (const [tag] of xml.replace(/<!--[\s\S]*?-->/g, "").matchAll(/<(?:env|server)\b[^>]*>/g)) {
      const key = /\bname\s*=\s*"([^"]*)"/.exec(tag)?.[1];
      const value = /\bvalue\s*=\s*"([^"]*)"/.exec(tag)?.[1];
      if (key && value !== undefined) env[key] = value;
    }
    return env;
  }
  return {};
}

function isolated(effective, local) {
  if (effective.DB_URL || effective.APP_CONFIG_CACHE) return false;
  if (effective.DB_CONNECTION === "sqlite" && effective.DB_DATABASE === ":memory:") return true;
  const database = effective.DB_DATABASE ?? "";
  return /^(pgsql|mysql|mariadb)$/.test(effective.DB_CONNECTION ?? "")
    && /^\w+$/.test(database) && /(?:^|_)(?:test|testing)(?:_|$)/i.test(database)
    && !!local.DB_DATABASE && !local.DB_URL
    && database.toLowerCase() !== local.DB_DATABASE.toLowerCase();
}

function optionValue(args, name) {
  const index = args.findIndex(arg => arg === name || arg.startsWith(`${name}=`));
  if (index === -1) return undefined;
  return args[index].includes("=") ? args[index].slice(name.length + 1) : (args[index + 1] ?? "");
}

// 依 Laravel 與 PHPUnit 的載入順序判斷實際資料庫：
// 已存在的環境變數優先；phpunit.xml 的 <env> 不覆寫已存在的變數；
// Laravel 只載入 .env.{APP_ENV}，不存在才改用 .env，兩者不合併。
// 回傳 "isolated"、"rewrite"（補 --env=testing 即可隔離）或 null（無法確認）。
function verify(hit, base, environment) {
  if (hit.remote || hit.moved || !base) return null;
  const cwd = resolve(base, ...hit.dirs);
  if (existsSync(join(cwd, "bootstrap/cache/config.php"))) return null;
  const real = { ...environment, ...hit.prefix };
  if (Object.keys(real).some(key => OVERRIDING_ENV.test(key))) return null;
  const { args } = hit;
  if (optionValue(args, "--env-file") !== undefined || optionValue(args, "-c") !== undefined
      || optionValue(args, "--configuration") !== undefined) return null;

  const local = readEnvFile(join(cwd, ".env")) ?? {};
  const loaded = appEnv => (/^\w+$/.test(appEnv ?? "") && readEnvFile(join(cwd, `.env.${appEnv}`))) || local;
  const envOption = hit.kind === "runner" ? undefined : optionValue(args, "--env");

  if (hit.kind === "migrate") {
    return isolated(loaded(envOption ?? real.APP_ENV), local) ? "isolated" : null;
  }
  const xml = phpunitEnv(cwd);
  // artisan test --env 會把載入的檔案傳給子程序成為既有環境變數，與 phpunit.xml 的先後依版本而異，兩種順序都要隔離。
  const isolatedWithEnv = name => {
    const file = loaded(name);
    return isolated({ ...xml, ...file }, local) && isolated({ ...file, ...xml }, local);
  };
  if (envOption !== undefined) return isolatedWithEnv(envOption) ? "isolated" : null;
  if (isolated({ ...loaded(real.APP_ENV ?? xml.APP_ENV), ...xml }, local)) return "isolated";
  if (hit.kind === "artisan-test" && existsSync(join(cwd, ".env.testing")) && isolatedWithEnv("testing")) return "rewrite";
  return null;
}

const ARTISAN_TEST = /\bartisan([ \t]+)test(?=[ \t;&|)]|$)/g;

// 回傳 null（放行）、{ command }（改寫後放行）或 { decision, label, reason }（無法確認）。
export function evaluateTestCommand(command, { cwd, environment = process.env } = {}) {
  if (typeof command !== "string" || command.trim() === "") return null;
  const hits = scan(command);
  let rewrites = 0;
  for (const hit of hits) {
    const result = verify(hit, cwd, environment);
    if (result === "isolated") continue;
    if (result === "rewrite") {
      rewrites++;
      continue;
    }
    const where = hit.remote
      ? `在容器或遠端執行 ${hit.label}，無法從主機確認它使用的資料庫。`
      : hit.moved
        ? `${hit.label} 前切換到無法解析的目錄，無法確認該專案的資料庫設定。`
        : `無法確認 ${hit.label} 會使用與開發環境分開的資料庫。`;
    return {
      decision: UNVERIFIED_DECISION,
      label: hit.label,
      reason: `[需確認] ${where}若連到開發資料庫，資料會被清除。`
        + "隔離條件：phpunit.xml 或 .env.testing 指定 sqlite :memory:，或名稱含 test 且與 .env 不同的資料庫；不可有 config cache 或 DB_* 環境變數。"
        + "請勿自行改寫指令繞過，交由使用者決定。",
    };
  }
  if (!rewrites) return null;
  // 只在 artisan test 之後補上選項，不影響後面的參數或管線。
  if ((command.match(ARTISAN_TEST) ?? []).length !== 1 || rewrites !== 1) {
    return {
      decision: UNVERIFIED_DECISION,
      label: "php artisan test",
      reason: "[需確認] 需加上 --env=testing 才會使用 .env.testing 的隔離資料庫，請改用 php artisan test --env=testing 單獨執行。",
    };
  }
  return { command: command.replace(ARTISAN_TEST, "artisan$1test --env=testing") };
}

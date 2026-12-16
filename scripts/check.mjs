import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const files = execFileSync(
  "git",
  [
    "ls-files", "--cached", "--others", "--exclude-standard", "--deduplicate", "-z",
    "--", "agents/hooks/", "agents/skills/", "scripts/git-hooks/",
    "scripts/link.mjs", "scripts/link.test.mjs",
    ":(exclude)agents/skills/notion-to-obsidian/notion-to-obsidian-workspace/",
  ],
  { cwd: root, encoding: "utf8" },
)
  .split("\0")
  .filter((file) => file && existsSync(resolve(root, file)))
  .sort();

const node = process.execPath;
const python = process.platform === "win32" ? "python" : "python3";
let failed = false;

function run(label, command, args, input) {
  const result = spawnSync(command, args, {
    cwd: root,
    stdio: [input === undefined ? "ignore" : "pipe", "inherit", "inherit"],
    input,
  });
  if (result.status !== 0) {
    failed = true;
    console.error(`FAIL ${label}: ${result.error?.message ?? result.signal ?? `exit ${result.status}`}`);
  }
}

const tests = files.filter((file) => /\.test\.(?:js|mjs|cjs)$/.test(file));
console.log(`\nNode.js tests (${tests.length} files)`);
if (tests.length === 0) {
  console.error("FAIL No *.test.js, *.test.mjs, or *.test.cjs files found.");
  failed = true;
} else {
  run("Node.js tests", node, ["--test", ...tests]);
}

const javascript = files.filter((file) => /\.(?:js|mjs|cjs)$/.test(file));
console.log(`\nJavaScript syntax (${javascript.length} files)`);
for (const file of javascript) {
  run(file, node, ["--check", file]);
}

const pythonScripts = files.filter((file) => file.endsWith(".py"));
console.log(`\nPython syntax (${pythonScripts.length} files)`);
if (pythonScripts.length > 0) {
  run("Python syntax", python, [
    "-c",
    "import pathlib, sys\nfor path in sys.argv[1:]:\n    compile(pathlib.Path(path).read_bytes(), path, 'exec')",
    ...pythonScripts,
  ]);
}

const bashScripts = files.filter((file) => file.endsWith(".sh"));
console.log(`\nBash syntax (${bashScripts.length} files)`);
for (const file of bashScripts) {
  // Git can check out CRLF on Windows. Bash expects LF.
  const source = readFileSync(resolve(root, file), "utf8").replace(/\r\n/g, "\n");
  run(file, "bash", ["-n"], source);
}

console.log(failed ? "\nQuality checks failed." : "\nQuality checks passed.");
process.exitCode = failed ? 1 : 0;

#!/usr/bin/env node
// 跨平台連結腳本，取代 link.bat / link.sh / clean-dead-links.ps1。
// 零依賴，Node 18+ 或 Bun 皆可直接執行。

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';

const HOME = os.homedir();
const IS_WIN = process.platform === 'win32';
const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.join(REPO_ROOT, 'agents');
const HERDR_SRC = path.join(REPO_ROOT, 'terminal', 'herdr');
const HERDR_APP_SRC = path.join(REPO_ROOT, 'herdr-app');
const COLOR = process.stdout.isTTY && !process.env.NO_COLOR;

const paint = (code, s) => (COLOR ? `\x1b[${code}m${s}\x1b[0m` : s);
const TAGS = {
  OK: paint(32, '[OK]   '),
  SKIP: paint(90, '[SKIP] '),
  FAIL: paint(31, '[FAIL] '),
  WARN: paint(33, '[WARN] '),
  DRY: paint(36, '[DRY]  '),
  NOTE: paint(36, '[NOTE] '),
};
const log = (tag, msg) => console.log(`${TAGS[tag]}${msg}`);

// ---------------------------------------------------------------- 平台定義

// .shared 為 skills 之間共用的資源，不是獨立 skill，不單獨連結
const listSkills = () =>
  fs
    .readdirSync(path.join(SRC, 'skills'), { withFileTypes: true })
    .filter((e) => e.isDirectory() && e.name !== '.shared')
    .map((e) => e.name);

// 目錄內的檔案逐一連結，新增檔案不需修改本腳本；測試檔不連結
const listFiles = (dir) =>
  fs
    .readdirSync(dir, { withFileTypes: true })
    .filter((e) => e.isFile() && !/\.test\.[cm]?[jt]s$/.test(e.name))
    .map((e) => e.name);

const dirLink = (srcRel, dst) => ({ src: path.join(SRC, srcRel), dst, type: 'dir' });
const skillLinks = (root) =>
  listSkills().map((n) => dirLink(path.join('skills', n), path.join(root, 'skills', n)));

// agents/agents 逐檔連結。各平台的 frontmatter 互不相容（例如 model 清單不同），
// 檔名 <name>.<平台 id>.md 只連到該平台並改名為 <name>.md，且優先於同名共用檔 <name>.md。
const AGENT_PLATFORMS = ['opencode', 'copilot', 'claude', 'codex'];

export function selectAgentFiles(files, platformId, platformIds = AGENT_PLATFORMS) {
  const variant = new RegExp(`^(.+)\\.(${platformIds.join('|')})\\.md$`);
  const chosen = new Map();
  for (const file of files) {
    const m = file.match(variant);
    if (!m) {
      if (!chosen.has(file)) chosen.set(file, file);
    } else if (m[2] === platformId) {
      chosen.set(`${m[1]}.md`, file);
    }
  }
  return [...chosen]
    .map(([dst, src]) => ({ src, dst }))
    .sort((a, b) => a.dst.localeCompare(b.dst));
}

const agentLinks = (platformId, dir) =>
  selectAgentFiles(listFiles(path.join(SRC, 'agents')), platformId).map((a) => ({
    src: path.join(SRC, 'agents', a.src),
    dst: path.join(dir, a.dst),
    type: 'file',
    allowHardLink: false,
  }));

const PLATFORMS = [
  {
    id: 'opencode',
    name: 'OpenCode',
    root: path.join(HOME, '.config', 'opencode'),
    // instructions 不連結：opencode.json 指向 ~/.agents/instructions/AGENTS.md
    // skills 連到 ~/.agents/skills：opencode 直接讀取該路徑
    fixed: (root) => [
      ...agentLinks('opencode', path.join(root, 'agents')),
      dirLink('commands', path.join(root, 'commands')),
      ...listFiles(path.join(REPO_ROOT, 'settings', 'opencode', 'plugin')).map((name) => ({
        src: path.join(REPO_ROOT, 'settings', 'opencode', 'plugin', name),
        dst: path.join(root, 'plugins', name),
        type: 'file',
        allowHardLink: false,
      })),
    ],
    skillRoots: [path.join(HOME, '.agents')],
  },
  {
    id: 'copilot',
    name: 'Copilot CLI',
    root: path.join(HOME, '.copilot'),
    fixed: (root) => [
      // Copilot 只讀 instructions/ 內的 *.instructions.md，改連到官方的使用者層級檔案
      {
        src: path.join(SRC, 'instructions', 'AGENTS.md'),
        dst: path.join(root, 'copilot-instructions.md'),
        type: 'file',
      },
      ...agentLinks('copilot', path.join(root, 'agents')),
      dirLink('commits', path.join(root, 'commits')),
    ],
    skillRoots: [path.join(HOME, '.copilot')],
  },
  {
    id: 'claude',
    name: 'Claude Code',
    root: path.join(HOME, '.claude'),
    fixed: (root) => [
      {
        src: path.join(SRC, 'instructions', 'AGENTS.md'),
        dst: path.join(root, 'CLAUDE.md'),
        type: 'file',
      },
      ...agentLinks('claude', path.join(root, 'agents')),
      dirLink('commands', path.join(root, 'commands')),
      ...listFiles(path.join(SRC, 'hooks')).map((name) => ({
        src: path.join(SRC, 'hooks', name),
        dst: path.join(root, 'hooks', name),
        type: 'file',
      })),
    ],
    skillRoots: [path.join(HOME, '.claude')],
  },
  {
    id: 'codex',
    name: 'Codex',
    root: path.join(HOME, '.codex'),
    fixed: () => [],
    skillRoots: [path.join(HOME, '.codex')],
    note: (root) => `Codex global instructions: edit ${path.join(root, 'AGENTS.md')} manually`,
  },
  ...(IS_WIN ? [{
    id: 'herdr',
    name: 'Herdr TUI',
    root: path.join(process.env.APPDATA || path.join(HOME, 'AppData', 'Roaming'), 'herdr'),
    fixed: (root) => [
      {
        src: path.join(HERDR_SRC, 'config.toml'),
        dst: process.env.HERDR_CONFIG_PATH || path.join(root, 'config.toml'),
        type: 'file',
        allowHardLink: false,
      },
      {
        src: path.join(HERDR_SRC, 'split-and-swap.ps1'),
        dst: path.join(root, 'split-and-swap.ps1'),
        type: 'file',
        allowHardLink: false,
      },
    ],
    skillRoots: [],
  }] : []),
  {
    id: 'herdr-app',
    name: 'Herdr App',
    root: process.env.HERDR_APP_HOME ||
      path.join(process.env.XDG_CONFIG_HOME || path.join(HOME, '.config'), 'herdr-app'),
    fixed: (root) => [
      {
        src: path.join(HERDR_APP_SRC, 'keys.json'),
        dst: path.join(root, 'keys.json'),
        type: 'file',
        allowHardLink: false,
      },
      {
        src: path.join(HERDR_APP_SRC, 'mods', 'split-direction'),
        dst: path.join(root, 'mods', 'split-direction'),
        type: 'dir',
      },
      {
        src: path.join(HERDR_APP_SRC, 'mods', 'spaces-compact'),
        dst: path.join(root, 'mods', 'spaces-compact'),
        type: 'dir',
      },
      {
        src: path.join(HERDR_APP_SRC, 'mods', 'sidebar-footer'),
        dst: path.join(root, 'mods', 'sidebar-footer'),
        type: 'dir',
      },
      {
        src: path.join(HERDR_APP_SRC, 'mods', 'agents-claude-mode'),
        dst: path.join(root, 'mods', 'agents-claude-mode'),
        type: 'dir',
      },
      {
        src: path.join(HERDR_APP_SRC, 'mods', 'agent-resume'),
        dst: path.join(root, 'mods', 'agent-resume'),
        type: 'dir',
      },
    ],
    skillRoots: [],
  },
];

const linksOf = (p) => [
  ...p.fixed(p.root),
  ...p.skillRoots.flatMap((r) => skillLinks(r)),
];

// ---------------------------------------------------------------- 偵測

// 只看設定目錄是否存在，不檢查指令，避免 spawn 子行程與 PATH 的平台差異
function detect(p) {
  return fs.existsSync(p.root)
    ? { found: true, reason: 'config dir exists' }
    : { found: false, reason: 'not found' };
}

// ---------------------------------------------------------------- 連結

// lstat 不跟隨連結，死連結也會被視為存在
const lexists = (p) => {
  try {
    fs.lstatSync(p);
    return true;
  } catch {
    return false;
  }
};

// 舊版把整個 agents/agents 以目錄連結到各平台；改為逐檔連結前先移除這個舊連結。
// 只移除指向本 repo agents/agents 的連結本身，實體目錄與其他連結一律不動。
function migrateLegacyAgentsLink(dir, dry) {
  let target;
  try {
    if (!fs.lstatSync(dir).isSymbolicLink()) return;
    target = fs.realpathSync(dir);
  } catch {
    return; // 不存在或為死連結，交給死連結清理
  }
  const legacy = fs.realpathSync(path.join(SRC, 'agents'));
  const same = IS_WIN ? target.toLowerCase() === legacy.toLowerCase() : target === legacy;
  if (!same) return;
  if (dry) {
    log('DRY', `remove legacy directory link ${dir}`);
    return;
  }
  removeLink(dir);
  log('NOTE', `removed legacy directory link ${dir}`);
}

function linkOne(l, dry) {
  if (lexists(l.dst)) {
    log('SKIP', l.dst);
    return 'skip';
  }
  if (!lexists(l.src)) {
    log('FAIL', `${l.dst} (source missing: ${l.src})`);
    return 'fail';
  }
  if (dry) {
    log('DRY', `${l.dst} -> ${l.src}`);
    return 'ok';
  }
  fs.mkdirSync(path.dirname(l.dst), { recursive: true });
  // Windows 目錄用 junction：不需開發人員模式。檔案只能用 symlink
  const type = l.type === 'dir' ? (IS_WIN ? 'junction' : 'dir') : 'file';
  try {
    fs.symlinkSync(l.src, l.dst, type);
    log('OK', `${l.dst} -> ${l.src}`);
    return 'ok';
  } catch (e) {
    if (IS_WIN && l.type === 'file' && l.allowHardLink !== false && e.code === 'EPERM') {
      try {
        fs.linkSync(l.src, l.dst);
        log('WARN', `${l.dst} => ${l.src} (hard link; 啟用開發人員模式後才能建立真正的 symlink，編輯器若以取代方式存檔會使硬連結失效)`);
        return 'ok';
      } catch {
        // 落到下方 FAIL
      }
    }
    log('FAIL', `${l.dst} (${e.code}: ${e.message})`);
    return 'fail';
  }
}

// ---------------------------------------------------------------- 死連結

function scanDeadLinks() {
  const candidates = new Set();
  for (const p of PLATFORMS) {
    for (const l of p.fixed(p.root)) candidates.add(l.dst);
    // 逐檔連結的 agents 需掃描整個目錄，來源檔刪除或改名後留下的舊連結才找得到
    if (p.fixed(p.root).some((l) => path.dirname(l.dst) === path.join(p.root, 'agents'))) {
      const dir = path.join(p.root, 'agents');
      try {
        if (!fs.lstatSync(dir).isSymbolicLink()) {
          for (const name of fs.readdirSync(dir)) candidates.add(path.join(dir, name));
        }
      } catch {
        // 目錄不存在
      }
    }
    for (const r of p.skillRoots) {
      const dir = path.join(r, 'skills');
      let entries = [];
      try {
        entries = fs.readdirSync(dir);
      } catch {
        continue;
      }
      for (const name of entries) candidates.add(path.join(dir, name));
    }
  }
  const dead = [];
  for (const c of candidates) {
    try {
      if (!fs.lstatSync(c).isSymbolicLink()) continue; // 實體目錄與檔案一律不動
      if (fs.existsSync(c)) continue; // 有效連結保持原狀
      dead.push({ path: c, target: fs.readlinkSync(c) });
    } catch {
      // 路徑不存在
    }
  }
  return dead;
}

function removeLink(p) {
  // 只移除連結本身，絕不遞迴
  try {
    fs.unlinkSync(p);
  } catch {
    fs.rmdirSync(p); // Windows 目錄連結 / junction
  }
}

async function cleanDeadLinks({ dry, yes }) {
  const dead = scanDeadLinks();
  if (dead.length === 0) {
    console.log('No dead links found.');
    return;
  }
  console.log(`\nDead links found: ${dead.length}\n`);
  for (const d of dead) console.log(`  ${d.path}\n         -> ${d.target} (missing)`);
  console.log();

  if (dry) {
    console.log('(dry-run) 未移除任何項目。');
    return;
  }
  let go = yes;
  if (!go) {
    if (!process.stdin.isTTY) {
      console.log('非互動環境，未移除。加上 --yes 以移除。');
      return;
    }
    go = await confirm('Remove dead links listed above? (y/N): ');
  }
  if (!go) return;

  let removed = 0;
  let failed = 0;
  for (const d of dead) {
    try {
      removeLink(d.path);
      log('OK', `removed ${d.path}`);
      removed++;
    } catch (e) {
      log('FAIL', `${d.path} (${e.message})`);
      failed++;
    }
  }
  console.log(`\nRemoved ${removed}, failed ${failed}.`);
  if (failed > 0) process.exitCode = 1;
}

// ---------------------------------------------------------------- 互動

function confirm(question) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    rl.question(question, (ans) => {
      rl.close();
      resolve(/^y(es)?$/i.test(ans.trim()));
    });
  });
}

// 方向鍵移動、空白鍵勾選、a 全選/全不選、Enter 確認
function selectPlatforms(items) {
  return new Promise((resolve) => {
    const checked = items.map((i) => i.det.found);
    let cursor = 0;
    let drawn = false;
    const total = items.length + 2;

    const render = () => {
      if (drawn) process.stdout.write(`\x1b[${total}A`);
      drawn = true;
      const out = ['Select link targets  (↑↓ move, space toggle, a all, enter confirm, q quit)'];
      items.forEach((i, idx) => {
        const pointer = idx === cursor ? paint(36, '>') : ' ';
        const box = checked[idx] ? paint(32, '[x]') : '[ ]';
        const status = i.det.found ? paint(32, i.det.reason) : paint(90, i.det.reason);
        out.push(`${pointer} ${box} ${i.p.name.padEnd(12)} ${paint(90, i.p.root)}  ${status}`);
      });
      out.push(paint(90, '未勾選任何平台時，僅執行死連結清理'));
      process.stdout.write(out.map((l) => `${l}\x1b[K`).join('\n') + '\n');
    };

    const finish = (value) => {
      process.stdin.setRawMode(false);
      process.stdin.pause();
      process.stdin.off('keypress', onKey);
      resolve(value);
    };

    const onKey = (_s, key) => {
      if (!key) return;
      if (key.ctrl && key.name === 'c') {
        finish(null);
      } else if (key.name === 'q' || key.name === 'escape') {
        finish(null);
      } else if (key.name === 'up' || key.name === 'k') {
        cursor = (cursor - 1 + items.length) % items.length;
      } else if (key.name === 'down' || key.name === 'j') {
        cursor = (cursor + 1) % items.length;
      } else if (key.name === 'space') {
        checked[cursor] = !checked[cursor];
      } else if (key.name === 'a') {
        const all = checked.every(Boolean);
        checked.fill(!all);
      } else if (key.name === 'return') {
        return finish(items.filter((_, i) => checked[i]).map((i) => i.p));
      } else {
        return;
      }
      render();
    };

    readline.emitKeypressEvents(process.stdin);
    process.stdin.setRawMode(true);
    process.stdin.resume();
    process.stdin.on('keypress', onKey);
    render();
  });
}

// ---------------------------------------------------------------- 入口

const HELP = `Usage: node scripts/link.mjs [options]

不帶參數時於終端機中互動選擇平台。

Options:
  --platform <ids>   指定平台，逗號分隔：${PLATFORMS.map((p) => p.id).join(', ')}（不論是否偵測到）
  --all              連結所有偵測到的平台
  --clean            只清除死連結
  --yes, -y          清除死連結時不再詢問
  --dry-run          只顯示將執行的動作，不變更檔案系統
  --help, -h         顯示說明`;

function parseArgs(argv) {
  const a = { platform: null, all: false, clean: false, yes: false, dry: false, help: false };
  for (let i = 0; i < argv.length; i++) {
    const t = argv[i];
    if (t === '--all') a.all = true;
    else if (t === '--clean') a.clean = true;
    else if (t === '--yes' || t === '-y') a.yes = true;
    else if (t === '--dry-run') a.dry = true;
    else if (t === '--help' || t === '-h') a.help = true;
    else if (t === '--platform') a.platform = argv[++i] ?? '';
    else if (t.startsWith('--platform=')) a.platform = t.slice('--platform='.length);
    else {
      console.error(`Unknown option: ${t}\n\n${HELP}`);
      process.exit(1);
    }
  }
  return a;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    console.log(HELP);
    return;
  }

  const detections = PLATFORMS.map((p) => ({ p, det: detect(p) }));
  let chosen;

  if (args.clean) {
    chosen = [];
  } else if (args.platform !== null) {
    const ids = args.platform.split(',').map((s) => s.trim()).filter(Boolean);
    const unknown = ids.filter((id) => !PLATFORMS.some((p) => p.id === id));
    if (ids.length === 0 || unknown.length > 0) {
      console.error(`Unknown platform: ${unknown.join(', ') || '(empty)'}`);
      process.exit(1);
    }
    chosen = PLATFORMS.filter((p) => ids.includes(p.id));
  } else if (args.all) {
    chosen = [];
    for (const { p, det } of detections) {
      if (det.found) chosen.push(p);
      else log('SKIP', `${p.name} (not installed)`);
    }
  } else if (process.stdin.isTTY && process.stdout.isTTY) {
    chosen = await selectPlatforms(detections);
    if (chosen === null) {
      console.log('Cancelled.');
      return;
    }
  } else {
    console.error(`非互動環境需指定 --platform、--all 或 --clean。\n\n${HELP}`);
    process.exit(1);
  }

  const stat = { ok: 0, skip: 0, fail: 0 };
  for (const p of chosen) {
    console.log(`\n== ${p.name} ==`);
    if (!args.dry) fs.mkdirSync(p.root, { recursive: true });
    migrateLegacyAgentsLink(path.join(p.root, 'agents'), args.dry);
    for (const l of linksOf(p)) stat[linkOne(l, args.dry)]++;
    if (p.note) log('NOTE', p.note(p.root));
  }
  if (chosen.length > 0) {
    console.log(`\nLinked ${stat.ok}, skipped ${stat.skip}, failed ${stat.fail}.`);
    if (stat.fail > 0) process.exitCode = 1;
  }

  await cleanDeadLinks({ dry: args.dry, yes: args.yes });
  console.log('Done.');
}

// 被測試 import 時不執行
if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) main();

#!/usr/bin/env node
// Notion 任務清單 CLI，零依賴，Node 18+。用法見 USAGE 或執行 --help。

import { execFileSync } from 'node:child_process';
import { readFileSync, realpathSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const API = 'https://api.notion.com/v1';
// 2026-12-01 起 query 預設只回傳標題，升版前需一併調整查詢。
const NOTION_VERSION = '2025-09-03';
const CONFIG_PATH = fileURLToPath(new URL('../notion-todo.local.json', import.meta.url));
const MAX_RETRIES = 3;

const USAGE = `用法：node todo.mjs <指令> [選項]

  list                       列出目前 repo 所屬專案的未完成任務
    --project <名稱|repo>    指定專案
    --all                    不限專案
    --status <open|done|all> 預設 open
    --json                   輸出 JSON

  show <ID>                  顯示任務欄位與內文

  add <標題> --source <出處> --body-file <檔案>
                             新增任務；同專案已有相同標題的未完成任務時不新增
    --project <名稱|repo>
    --priority --type --difficulty --effort --due <YYYY-MM-DD>

  done <ID> [--pr <網址>]     標記完成，並連結當天的工作日誌

  update <ID>                修改任務
    --title --source --priority --type --difficulty --effort --due --state <執行|停止>
    --body-file <檔案>       把內文加入對應段落，保留原有內容

  內文為 Markdown，以「# 段落名稱」分段，名稱需與 Notion 任務範本相同。`;

const SELECT_FIELDS = {
  priority: '優先順序',
  type: '類型',
  difficulty: '困難度',
  effort: '所需時間',
  state: '項目狀態',
};
const WORK_LOG_FIELD = '📝 工作日誌紀錄表';
const ADD_DEFAULTS = { priority: '優先', type: '調整', difficulty: '普通', effort: '1hr-2hr', state: '執行' };

const str = { type: 'string' };
const bool = { type: 'boolean' };
const FIELD_OPTIONS = { source: str, priority: str, type: str, difficulty: str, effort: str, due: str, 'body-file': str };
const COMMANDS = {
  list: { project: str, all: bool, status: str, json: bool },
  add: { project: str, ...FIELD_OPTIONS },
  show: {},
  done: { pr: str },
  update: { title: str, state: str, ...FIELD_OPTIONS },
};

// ---------------------------------------------------------------- 純函式

export const normalizeTitle = (title) => title.normalize('NFKC').toLowerCase().replace(/\s+/g, '');

const taipei = (date, options) =>
  new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Taipei', ...options }).format(date);

export const taipeiDate = (date = new Date()) => taipei(date, { dateStyle: 'short' });

export const taipeiDateTime = (date = new Date()) =>
  `${taipeiDate(date)}T${taipei(date, { timeStyle: 'medium' })}+08:00`;

export const repoNameFromRemote = (url) =>
  url.trim().replace(/[\\/]+$/, '').replace(/\.git$/i, '').split(/[\\/:]/).pop();

export function parseId(value) {
  const match = /^(?:TODO-)?(\d+)$/i.exec(value ?? '');
  if (!match) throw new Error(`ID 格式錯誤：${value ?? '（未提供）'}，應為 TODO-123`);
  return Number(match[1]);
}

export function findProject(projects, name) {
  const key = name.toLowerCase();
  const project = projects.find((p) => [p.name, ...p.repos].some((n) => n.toLowerCase() === key));
  if (!project) {
    throw new Error(`找不到「${name}」對應的專案。已設定：${projects.map((p) => p.name).join('、')}`);
  }
  return project;
}

function assertDate(value) {
  const date = new Date(`${value}T00:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || Number.isNaN(date.getTime())
    || date.toISOString().slice(0, 10) !== value) {
    throw new Error(`日期格式錯誤：${value}，應為 YYYY-MM-DD`);
  }
}

function assertUrl(value) {
  if (!/^https?:\/\/\S+$/.test(value)) throw new Error(`PR 必須是網址：${value}`);
}

const richText = (content) => [{ text: { content } }];

// Notion 遇到不存在的 select 名稱會直接新增選項，所以寫入前必須先比對 schema。
export function buildProperties(values, schema) {
  const properties = {};
  if (values.title !== undefined) {
    if (!values.title.trim()) throw new Error('標題不可為空');
    properties['任務名稱'] = { title: richText(values.title.trim()) };
  }
  if (values.source !== undefined) properties['來源'] = { rich_text: richText(values.source) };
  if (values.due !== undefined) {
    assertDate(values.due);
    properties['截止日期'] = { date: { start: values.due } };
  }
  for (const [key, field] of Object.entries(SELECT_FIELDS)) {
    if (values[key] === undefined) continue;
    const type = schema[field]?.type;
    const names = schema[field]?.[type]?.options?.map((o) => o.name) ?? [];
    if (!names.includes(values[key])) {
      throw new Error(`「${field}」沒有選項「${values[key]}」。可用：${names.join('、')}`);
    }
    properties[field] = { [type]: { name: values[key] } };
  }
  return properties;
}

export function buildFilter({ projectId, status = 'open' }) {
  if (!['open', 'done', 'all'].includes(status)) throw new Error(`--status 只能是 open、done 或 all：${status}`);
  const filters = [];
  if (projectId) filters.push({ property: '所屬專案', relation: { contains: projectId } });
  if (status !== 'all') filters.push({ property: 'Done', checkbox: { equals: status === 'done' } });
  return filters.length ? { and: filters } : undefined;
}

// 以「# 標題」切段；程式碼區塊內的 # 不算標題。
export function parseSections(markdown) {
  const sections = new Map();
  let current;
  let fenced = false;
  for (const line of markdown.replace(/\r\n/g, '\n').split('\n')) {
    if (/^\s*```/.test(line)) fenced = !fenced;
    const heading = !fenced && /^# (.+?)\s*$/.exec(line)?.[1];
    if (heading) {
      if (sections.has(heading)) throw new Error(`內文段落重複：${heading}`);
      sections.set(heading, []);
      current = sections.get(heading);
    } else if (current) {
      current.push(line);
    } else if (line.trim()) {
      throw new Error('內文必須以「# 段落名稱」開頭');
    }
  }
  return new Map([...sections].map(([name, lines]) => [name, lines.join('\n').trim()]).filter(([, text]) => text));
}

// 回傳要在各標題下插入內容的取代清單；標題必須存在於目標頁面。
export function sectionUpdates(markdown, body) {
  const sections = parseSections(body);
  if (sections.size === 0) throw new Error('內文沒有任何內容');
  const headings = [...markdown.matchAll(/^# (.+?)\s*$/gm)].map((m) => m[1]);
  return [...sections].map(([name, text]) => {
    if (!headings.includes(name)) throw new Error(`沒有「${name}」段落。可用：${headings.join('、')}`);
    return { old_str: `# ${name}`, new_str: `# ${name}\n\n${text}` };
  });
}

export function fillTemplate(template, body) {
  const updates = new Map(sectionUpdates(template, body).map((u) => [u.old_str, u.new_str]));
  return template.split('\n').map((line) => updates.get(line.trimEnd()) ?? line).join('\n');
}

const plain = (items) => (items ?? []).map((t) => t.plain_text).join('');

export function toTask(page) {
  const p = page.properties;
  return {
    id: `TODO-${p.ID.unique_id.number}`,
    title: plain(p['任務名稱'].title),
    state: p.Done.checkbox ? '完成' : p['項目狀態'].status?.name ?? null,
    priority: p['優先順序'].select?.name ?? null,
    due: p['截止日期'].date?.start ?? null,
    source: plain(p['來源'].rich_text) || null,
    pr: p.PR.url,
    url: page.url,
  };
}

export const formatTask = (t) =>
  [t.id, t.title, t.state, t.due && `截止 ${t.due}`, t.source && `來源 ${t.source}`].filter(Boolean).join(' | ');

// ---------------------------------------------------------------- Notion API

export class NotionError extends Error {
  // ambiguous：請求可能已在伺服器端生效，不能直接重送寫入
  constructor(message, ambiguous = false) {
    super(message);
    this.ambiguous = ambiguous;
  }
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export function createClient({ token, dataSourceId, templateId, fetch = globalThis.fetch, wait = sleep }) {
  async function request(method, route, body) {
    for (let attempt = 0; ; attempt += 1) {
      let response;
      try {
        response = await fetch(API + route, {
          method,
          headers: {
            Authorization: `Bearer ${token}`,
            'Notion-Version': NOTION_VERSION,
            'Content-Type': 'application/json',
          },
          body: body && JSON.stringify(body),
          signal: AbortSignal.timeout(30_000),
        });
      } catch (error) {
        throw new NotionError(`無法連線到 Notion（${error.cause?.code ?? error.name}）`, true);
      }
      if (response.status === 429 && attempt < MAX_RETRIES) {
        await wait((Number(response.headers.get('retry-after')) || 2 ** attempt) * 1000);
        continue;
      }
      const data = await response.json().catch(() => ({}));
      if (response.ok) return data;
      throw new NotionError(
        `Notion API ${response.status} ${data.code ?? ''}：${data.message ?? '無說明'}`,
        response.status >= 500,
      );
    }
  }

  async function query(filter) {
    const pages = [];
    let cursor;
    do {
      const data = await request('POST', `/data_sources/${dataSourceId}/query`, {
        page_size: 100,
        sorts: [{ property: '截止日期', direction: 'ascending' }],
        ...(filter && { filter }),
        ...(cursor && { start_cursor: cursor }),
      });
      pages.push(...data.results);
      cursor = data.has_more ? data.next_cursor : undefined;
    } while (cursor);
    return pages;
  }

  const readBody = async (pageId) =>
    (await request('GET', `/pages/${pageId}/markdown?markdown_version=v2`)).markdown;

  return {
    query,
    schema: async () => (await request('GET', `/data_sources/${dataSourceId}`)).properties,
    create: (properties, markdown) =>
      request('POST', '/pages', {
        parent: { type: 'data_source_id', data_source_id: dataSourceId }, properties, markdown, markdown_version: 'v2',
      }),
    readBody,
    template: () => readBody(templateId),
    updateBody: (pageId, change) =>
      request('PATCH', `/pages/${pageId}/markdown`, { markdown_version: 'v2', ...change }),
    update: (pageId, properties) => request('PATCH', `/pages/${pageId}`, { properties }),
    // 工作日誌頁的標題含日期 mention，API 無法用它篩選，所以取最近的頁面自行比對。
    async findWorkLogs(date) {
      const { properties } = await request('GET', `/data_sources/${dataSourceId}`);
      const logSourceId = properties[WORK_LOG_FIELD]?.relation?.data_source_id;
      if (!logSourceId) throw new Error(`讀不到「${WORK_LOG_FIELD}」關聯，請確認工作日誌資料庫已分享給 integration`);
      const { results } = await request('POST', `/data_sources/${logSourceId}/query`, {
        page_size: 30,
        sorts: [{ timestamp: 'created_time', direction: 'descending' }],
      });
      return results.filter((log) => Object.values(log.properties)
        .find((p) => p.type === 'title').title.some((t) => t.mention?.date?.start === date));
    },
    async findById(value) {
      const number = parseId(value);
      const [page] = await query({ property: 'ID', unique_id: { equals: number } });
      if (!page) throw new Error(`找不到 TODO-${number}`);
      return page;
    },
  };
}

// ---------------------------------------------------------------- 指令

export async function listTasks(client, { projectId, status }) {
  return (await client.query(buildFilter({ projectId, status }))).map(toTask);
}

export async function addTask(client, { projectId, title, body, ...values }) {
  // API 套用範本時不能同時帶內文，所以先讀範本、填入內容後再建立。
  const markdown = fillTemplate(await client.template(), body);
  const properties = {
    ...buildProperties({ ...ADD_DEFAULTS, due: taipeiDate(), ...values, title }, await client.schema()),
    '所屬專案': { relation: [{ id: projectId }] },
  };
  const key = normalizeTitle(title);
  const sameTitle = async () =>
    (await listTasks(client, { projectId, status: 'all' })).filter((t) => normalizeTitle(t.title) === key);

  const matches = await sameTitle();
  const open = matches.find((t) => t.state !== '完成');
  if (open) return { created: false, task: open };

  try {
    return { created: true, task: toTask(await client.create(properties, markdown)), previous: matches[0] };
  } catch (error) {
    if (!error.ambiguous) throw error;
    // 回應遺失時任務可能已建立，先查詢再決定，避免重複。
    const task = (await sameTitle()).find((t) => t.state !== '完成');
    if (task) return { created: true, task, previous: matches[0] };
    throw new Error(`${error.message}。無法確認是否已新增，重試前請先執行 list 檢查`);
  }
}

export async function completeTask(client, id, { pr } = {}) {
  if (pr !== undefined) assertUrl(pr);
  const page = await client.findById(id);
  const already = page.properties.Done.checkbox;
  const now = new Date();
  // 等同 Notion 的完成按鈕；API 無法觸發按鈕，按鈕動作有異動時這裡要同步調整。
  const logs = already ? [] : await client.findWorkLogs(taipeiDate(now));
  const workLogLinked = logs.length === 1;
  const properties = {
    // 已完成的任務保留原本的完成時間與工作日誌
    ...(!already && { Done: { checkbox: true }, '完成時間': { date: { start: taipeiDateTime(now) } } }),
    ...(workLogLinked && { [WORK_LOG_FIELD]: { relation: [{ id: logs[0].id }] } }),
    ...(pr !== undefined && { PR: { url: pr } }),
  };
  const result = Object.keys(properties).length ? await client.update(page.id, properties) : page;
  return { already, task: toTask(result), workLogLinked, workLogCount: logs.length };
}

export async function showTask(client, id) {
  const page = await client.findById(id);
  return { task: toTask(page), body: await client.readBody(page.id) };
}

export async function updateTask(client, id, { body, ...values }) {
  const hasFields = Object.keys(values).length > 0;
  if (!hasFields && body === undefined) throw new Error('沒有指定要修改的欄位');
  const properties = hasFields ? buildProperties(values, await client.schema()) : undefined;
  const page = await client.findById(id);
  if (body !== undefined) {
    const current = await client.readBody(page.id);
    await client.updateBody(page.id, current.trim()
      ? { type: 'update_content', update_content: { content_updates: sectionUpdates(current, body) } }
      : { type: 'insert_content', insert_content: { content: fillTemplate(await client.template(), body) } });
  }
  return toTask(properties ? await client.update(page.id, properties) : page);
}

// ---------------------------------------------------------------- 執行環境

function loadConfig() {
  let config;
  try {
    config = JSON.parse(readFileSync(CONFIG_PATH, 'utf8'));
  } catch (error) {
    throw new Error(`無法讀取設定檔 ${CONFIG_PATH}（${error.code ?? 'JSON 格式錯誤'}）。請依 assets/notion-todo.template.json 建立`);
  }
  for (const key of ['token_file', 'data_source_id', 'template_id', 'projects']) {
    if (!config[key]) throw new Error(`設定檔缺少 ${key}`);
  }
  return config;
}

function readToken(file) {
  const resolved = file.replace(/^~(?=[\\/])/, os.homedir());
  let token;
  try {
    token = readFileSync(resolved, 'utf8').replace(/^﻿/, '').trim();
  } catch (error) {
    throw new Error(`無法讀取 token 檔案 ${resolved}（${error.code}）`);
  }
  // 先擋下不合法字元，否則 fetch 的 header 錯誤訊息會帶出 token。
  if (!/^[\x21-\x7e]+$/.test(token)) throw new Error('token 檔案內容格式錯誤');
  return token;
}

function currentRepo() {
  const git = (...args) => execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  try {
    return repoNameFromRemote(git('remote', 'get-url', 'origin'));
  } catch {
    // 沒有 origin；改用主工作目錄名稱，在 worktree 內也一致
  }
  try {
    return path.basename(path.dirname(path.resolve(git('rev-parse', '--git-common-dir'))));
  } catch {
    throw new Error('目前不在 git repo 內，請用 --project 指定專案');
  }
}

async function main(argv) {
  const [command, ...rest] = argv;
  if (!command || command === 'help' || argv.includes('--help')) return console.log(USAGE);
  if (!Object.hasOwn(COMMANDS, command)) throw new Error(`未知指令：${command}\n\n${USAGE}`);

  const { values, positionals } = parseArgs({ args: rest, options: COMMANDS[command], allowPositionals: true });
  const expected = command === 'list' ? 0 : 1;
  if (positionals.length !== expected) {
    throw new Error(`${command} 需要 ${expected} 個參數，收到 ${positionals.length} 個；標題含空白時請加引號`);
  }
  if (command === 'add' && !values.source?.trim()) throw new Error('add 必須用 --source 註明出處');

  const { project: projectName, 'body-file': bodyFile, ...fields } = values;
  if (command === 'add' && !bodyFile) throw new Error('add 必須用 --body-file 提供內文，讓之後接手的人有足夠上下文');
  if (bodyFile) fields.body = readFileSync(bodyFile, 'utf8').replace(/^\uFEFF/, '');

  const config = loadConfig();
  const client = createClient({
    token: readToken(config.token_file), dataSourceId: config.data_source_id, templateId: config.template_id,
  });
  const project = ['list', 'add'].includes(command) && !values.all
    ? findProject(config.projects, projectName ?? currentRepo())
    : undefined;

  if (command === 'list') {
    const tasks = await listTasks(client, { projectId: project?.page_id, status: values.status });
    if (values.json) return console.log(JSON.stringify(tasks, null, 2));
    console.log(`${project?.name ?? '全部專案'}：${tasks.length} 筆`);
    for (const task of tasks) console.log(formatTask(task));
  } else if (command === 'add') {
    const { created, task, previous } = await addTask(client, {
      ...fields, projectId: project.page_id, title: positionals[0],
    });
    console.log(`${created ? '已新增' : '已存在，未新增'}：${formatTask(task)}`);
    if (previous) console.log(`提醒：先前已完成同名任務 ${previous.id}`);
  } else if (command === 'show') {
    const { task, body } = await showTask(client, positionals[0]);
    console.log([formatTask(task), task.pr && `PR ${task.pr}`, task.url, '', body.trim() || '（沒有內文）'].filter((v) => v !== null).join('\n'));
  } else if (command === 'done') {
    const { already, task, workLogLinked, workLogCount } = await completeTask(client, positionals[0], fields);
    console.log(`${already ? '先前已完成' : '已完成'}：${formatTask(task)}`);
    if (workLogLinked) console.log('已連結今天的工作日誌');
    else if (!already) console.log(`注意：今天的工作日誌有 ${workLogCount} 頁，未連結，請手動處理`);
  } else {
    console.log(`已更新：${formatTask(await updateTask(client, positionals[0], fields))}`);
  }
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).catch((error) => {
    console.error(`錯誤：${error.message}`);
    process.exitCode = 1;
  });
}

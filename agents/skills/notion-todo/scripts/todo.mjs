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

  list                       列出目前 repo 所屬專案的未完成任務，不含「停止」
    --project <名稱|repo>    指定專案
    --all                    不限專案
    --status <open|done|all> 預設 open
    --state <項目狀態>       只列出該狀態，例如 進行中、待驗收、停止
    --json                   輸出 JSON

  show <ID>                  顯示任務欄位、內文、前置與後續任務，以及來源提到它的其他任務

  add <標題> --source <出處> --body-file <檔案> --related <ID,ID|none>
      --state <待規劃|可執行> --priority <優先順序> --due <YYYY-MM-DD>
                             新增任務；同專案已有相同標題的未完成任務時不新增
    --project <名稱|repo>
    --blocked-by <ID,ID>     前置任務，未完成前這筆不能結案
    --type --difficulty --effort

  start <ID> --by <agent>    接手任務，狀態改為進行中並記錄接手者、repo、分支與時間
    --plan                   接手「待規劃」的任務，只做規劃
    --force                  略過狀態檢查，例如接手已中斷的任務

  check <ID>                 列出驗收標準的編號與勾選狀態
    --items <1,3>            勾選指定編號，只改該行的勾選，不重寫其他內容
    --undo                   改為取消勾選

  done <ID> [--pr <網址>]     標記完成，並連結當天的工作日誌；前置任務未完成時拒絕
    --force                  略過前置任務檢查

  update <ID>                修改任務
    --title --source --priority --type --difficulty --effort --due --state <項目狀態>
                             改為待規劃、可執行、停止時會清除接手者
    --blocked-by <ID,ID>     加入前置任務，保留原有的
    --unblock <ID,ID>        移除前置任務
    --body-file <檔案>       把內文加入對應段落，保留原有內容
    --replace                改為取代檔案中有寫到的段落

  內文為 Markdown，以「# 段落名稱」分段，名稱需與 Notion 任務範本相同。`;

const SELECT_FIELDS = {
  priority: '優先順序',
  type: '類型',
  difficulty: '困難度',
  effort: '所需時間',
  state: '項目狀態',
};
const WORK_LOG_FIELD = '📝 工作日誌紀錄表';
const CLAIM_FIELD = '接手者';
const BLOCKER_FIELD = '前置任務';
const CHECKLIST_SECTION = '驗收標準';
const STATE = { planning: '待規劃', ready: '可執行', active: '進行中', review: '待驗收', stopped: '停止' };
const ADD_DEFAULTS = { type: '調整', difficulty: '普通', effort: '1hr-2hr' };
const ADD_REQUIRED = {
  source: '註明出處',
  'body-file': '提供內文，讓之後接手的人有足夠上下文',
  related: '列出相關任務 ID，查過確定沒有時填 none',
  state: `指定 ${STATE.planning} 或 ${STATE.ready}`,
  priority: '指定優先順序',
  due: '指定截止日期',
};

const str = { type: 'string' };
const bool = { type: 'boolean' };
const FIELD_OPTIONS = { source: str, priority: str, type: str, difficulty: str, effort: str, due: str, 'body-file': str };
const COMMANDS = {
  list: { project: str, all: bool, status: str, state: str, json: bool },
  add: { project: str, state: str, related: str, 'blocked-by': str, ...FIELD_OPTIONS },
  show: {},
  start: { by: str, plan: bool, force: bool },
  check: { items: str, undo: bool },
  done: { pr: str, force: bool },
  update: { title: str, state: str, replace: bool, 'blocked-by': str, unblock: str, ...FIELD_OPTIONS },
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

export function parseRelated(value) {
  if (value.trim().toLowerCase() === 'none') return [];
  return [...new Set(value.split(',').map((id) => parseId(id.trim())))];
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

export function buildFilter({ projectId, status = 'open', state }) {
  if (!['open', 'done', 'all'].includes(status)) throw new Error(`--status 只能是 open、done 或 all：${status}`);
  const filters = [];
  if (projectId) filters.push({ property: '所屬專案', relation: { contains: projectId } });
  if (status !== 'all') filters.push({ property: 'Done', checkbox: { equals: status === 'done' } });
  if (state) filters.push({ property: '項目狀態', status: { equals: state } });
  else if (status === 'open') filters.push({ property: '項目狀態', status: { does_not_equal: STATE.stopped } });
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

// 段落的行範圍，含標題、不含下一個標題；找不到時回傳 undefined。
function sectionRange(lines, heading) {
  const start = lines.findIndex((line) => line.trimEnd() === heading);
  if (start < 0) return undefined;
  let end = start + 1;
  for (let fenced = false; end < lines.length; end += 1) {
    if (/^\s*```/.test(lines[end])) fenced = !fenced;
    else if (!fenced && /^# /.test(lines[end])) break;
  }
  return { start, end };
}

// 取代整個段落；old_str 涵蓋標題到下一個標題之前，對不上時 Notion 會拒絕而不是改錯位置。
export function sectionReplacements(markdown, body) {
  return sectionUpdates(markdown, body).map(({ old_str: heading, new_str }) => {
    const lines = markdown.split('\n');
    const { start, end } = sectionRange(lines, heading);
    return { old_str: lines.slice(start, end).join('\n').trimEnd(), new_str };
  });
}

// 列出驗收標準的勾選項目；編號包含已勾選的，勾選後不會變動。
export function parseChecklist(markdown) {
  const lines = markdown.split('\n');
  const range = sectionRange(lines, `# ${CHECKLIST_SECTION}`);
  const items = [];
  let fenced = false;
  for (let line = range?.start ?? 0; line < (range?.end ?? 0); line += 1) {
    if (/^\s*```/.test(lines[line])) fenced = !fenced;
    const match = !fenced && /^\s*- \[([ xX])\] (.*\S)/.exec(lines[line]);
    if (match) items.push({ number: items.length + 1, checked: match[1] !== ' ', text: match[2], line });
  }
  return items;
}

// 只改一行的勾選。Notion 要求 old_str 在全文只出現一次，重複時往前帶入相鄰行。
export function checkUpdate(markdown, line, checked) {
  const lines = markdown.split('\n');
  const toggled = lines[line].replace(/\[[ xX]\]/, checked ? '[x]' : '[ ]');
  for (let start = line; start >= 0; start -= 1) {
    const before = lines.slice(start, line).map((text) => `${text}\n`).join('');
    const old_str = before + lines[line];
    if (markdown.indexOf(old_str) === markdown.lastIndexOf(old_str)) {
      return { update: { old_str, new_str: before + toggled }, expected: lines.map((text, i) => (i === line ? toggled : text)).join('\n') };
    }
  }
  throw new Error(`無法唯一定位：${lines[line].trim()}`);
}

export function parseItems(value) {
  const numbers = value.split(',').map((v) => v.trim());
  if (!numbers.every((v) => /^[1-9]\d*$/.test(v))) throw new Error('--items 格式錯誤，例如 1,3');
  return [...new Set(numbers.map(Number))];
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
    claim: plain(p[CLAIM_FIELD]?.rich_text) || null,
    source: plain(p['來源'].rich_text) || null,
    pr: p.PR.url,
    url: page.url,
  };
}

// 停止不等於完成：前提可能已消失或改由別的任務處理，要由人確認後移除或改連。
const formatBlocker = (t) => `${t.id}${t.state === STATE.stopped ? '（停止，需確認）' : ''}`;

export const formatTask = (t) =>
  [t.id, t.title, t.state, t.priority, t.due && `截止 ${t.due}`, t.claim && `接手 ${t.claim}`,
    t.waitingFor?.length && `等待 ${t.waitingFor.map(formatBlocker).join('、')}`, t.source && `來源 ${t.source}`].filter(Boolean).join(' | ');

export const dueWarnings = (task, related) => related
  .filter((r) => !['完成', '停止'].includes(r.state) && r.due && task.due > r.due)
  .map((r) => `注意：期限晚於相關任務 ${r.id}（${r.due}）；若會影響它，請提前這筆或延後 ${r.id}`);

export const blockerDueWarnings = (task, blockers) => blockers
  .filter((b) => !['完成', STATE.stopped].includes(b.state) && task.due && b.due && task.due < b.due)
  .map((b) => `注意：期限早於前置任務 ${b.id}（${b.due}）；請延後這筆或提前 ${b.id}`);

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
    page: (pageId) => request('GET', `/pages/${pageId}`),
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

export async function listTasks(client, { projectId, status, state }) {
  return (await client.query(buildFilter({ projectId, status, state }))).map(toTask);
}

const blockerRefs = (page) => page.properties[BLOCKER_FIELD]?.relation ?? [];

export async function listWithBlockers(client, options) {
  const pages = await client.query(buildFilter(options));
  if (!pages.some((page) => blockerRefs(page).length)) return pages.map(toTask);
  // 前置可能是其他專案或已停止的任務，不能只用列表結果比對，否則會誤判為已完成。
  const unfinished = await client.query({ property: 'Done', checkbox: { equals: false } });
  const byId = new Map(unfinished.map((page) => [page.id, toTask(page)]));
  return pages.map((page) => {
    const waitingFor = page.properties.Done.checkbox ? []
      : blockerRefs(page).map((ref) => byId.get(ref.id)).filter(Boolean).map(({ id, state }) => ({ id, state }));
    return { ...toTask(page), ...(waitingFor.length && { waitingFor }) };
  });
}

function assertBlockerField(properties) {
  if (!properties[BLOCKER_FIELD]) throw new Error(`任務清單沒有「${BLOCKER_FIELD}」關聯欄位，請先在 Notion 新增`);
}

function blockerIds(page) {
  // Notion 的頁面回應最多附 25 筆關聯；不完整時寫回會刪掉其餘關聯。
  if (page.properties[BLOCKER_FIELD]?.has_more) throw new Error(`${toTask(page).id} 的前置任務超過 25 筆，請直接在 Notion 處理`);
  return blockerRefs(page).map((ref) => ref.id);
}

async function readBlockers(client, page) {
  const blockers = [];
  for (const id of blockerIds(page)) blockers.push(toTask(await client.page(id)));
  return blockers;
}

const unfinishedOnly = (tasks) => tasks.filter((t) => t.state !== '完成');

const queryFollowers = async (client, page) => (page.properties[BLOCKER_FIELD]
  ? client.query({ property: BLOCKER_FIELD, relation: { contains: page.id } }) : []);

async function assertNoCycle(client, page, blockers) {
  const visited = new Set();
  const queue = [...blockers];
  while (queue.length) {
    const current = queue.shift();
    if (current.id === page.id) throw new Error(`${toTask(page).id} 不能依賴自己，或形成循環依賴`);
    if (visited.has(current.id)) continue;
    visited.add(current.id);
    for (const id of blockerIds(current)) if (!visited.has(id)) queue.push(await client.page(id));
  }
}

async function findPages(client, ids) {
  const pages = [];
  for (const id of ids) pages.push(await client.findById(id));
  return pages;
}

async function changeBlockers(client, page, blockedBy, unblock) {
  assertBlockerField(page.properties);
  const added = await findPages(client, blockedBy);
  const removed = await findPages(client, unblock);
  const ids = blockerIds(page);
  for (const target of removed) {
    if (!ids.includes(target.id)) throw new Error(`${toTask(target).id} 不是 ${toTask(page).id} 的前置任務`);
  }
  await assertNoCycle(client, page, added);
  const kept = ids.filter((id) => !removed.some((target) => target.id === id));
  return { relation: [...new Set([...kept, ...added.map((target) => target.id)])].map((id) => ({ id })) };
}

// 相關 ID 記在來源欄位，讓舊任務能反查之後新增、可能改變它前提的任務。
async function findReferences(client, id) {
  const pages = await client.query({ property: '來源', rich_text: { contains: id } });
  const exact = new RegExp(`${id}(?!\\d)`);
  return pages.map(toTask).filter((t) => t.id !== id && exact.test(t.source ?? ''));
}

export async function addTask(client, { projectId, title, body, related = [], blockedBy = [], ...values }) {
  if (![STATE.planning, STATE.ready].includes(values.state)) {
    throw new Error(`新增任務的狀態只能是 ${STATE.planning} 或 ${STATE.ready}`);
  }
  const relatedTasks = (await findPages(client, related.filter((id) => !blockedBy.includes(id)))).map(toTask);
  const blockerPages = await findPages(client, blockedBy);
  const blockers = blockerPages.map(toTask);
  const source = relatedTasks.length
    ? `${values.source}（相關 ${relatedTasks.map((t) => t.id).join('、')}）`
    : values.source;
  // API 套用範本時不能同時帶內文，所以先讀範本、填入內容後再建立。
  const markdown = fillTemplate(await client.template(), body);
  const schema = await client.schema();
  if (blockers.length) assertBlockerField(schema);
  const properties = {
    ...buildProperties({ ...ADD_DEFAULTS, ...values, source, title }, schema),
    '所屬專案': { relation: [{ id: projectId }] },
    ...(blockers.length && { [BLOCKER_FIELD]: { relation: blockerPages.map(({ id }) => ({ id })) } }),
  };
  const key = normalizeTitle(title);
  const sameTitle = async () =>
    (await listTasks(client, { projectId, status: 'all' })).filter((t) => normalizeTitle(t.title) === key);

  const matches = await sameTitle();
  const open = matches.find((t) => t.state !== '完成');
  if (open) return { created: false, task: open };

  try {
    return { created: true, task: toTask(await client.create(properties, markdown)), previous: matches[0], relatedTasks, blockers };
  } catch (error) {
    if (!error.ambiguous) throw error;
    // 回應遺失時任務可能已建立，先查詢再決定，避免重複。
    const task = (await sameTitle()).find((t) => t.state !== '完成');
    if (task) return { created: true, task, previous: matches[0], relatedTasks, blockers };
    throw new Error(`${error.message}。無法確認是否已新增，重試前請先執行 list 檢查`);
  }
}

const clearClaim = (page) => (toTask(page).claim ? { [CLAIM_FIELD]: { rich_text: [] } } : {});

export async function startTask(client, id, { by, place, plan = false, force = false }) {
  const page = await client.findById(id);
  const task = toTask(page);
  if (!page.properties[CLAIM_FIELD]) throw new Error(`任務清單沒有「${CLAIM_FIELD}」文字欄位，請先在 Notion 新增`);
  if (page.properties.Done.checkbox) throw new Error(`${task.id} 已完成`);
  const expected = plan ? STATE.planning : STATE.ready;
  if (task.state !== expected && !force) {
    throw new Error(`${task.id} 目前是「${task.state}」${task.claim ? `（接手 ${task.claim}）` : ''}，不是「${expected}」，未接手`);
  }
  const blockers = unfinishedOnly(await readBlockers(client, page));
  const claim = [by.trim(), place, taipeiDateTime().slice(0, 16).replace('T', ' ')].filter(Boolean).join(' · ');
  const updated = await client.update(page.id, {
    '項目狀態': { status: { name: STATE.active } },
    [CLAIM_FIELD]: { rich_text: richText(claim) },
  });
  return { task: toTask(updated), blockers, references: await findReferences(client, task.id) };
}

export async function completeTask(client, id, { pr, force = false } = {}) {
  if (pr !== undefined) assertUrl(pr);
  const page = await client.findById(id);
  const already = page.properties.Done.checkbox;
  const blockers = already || force ? [] : unfinishedOnly(await readBlockers(client, page));
  if (blockers.length) {
    throw new Error(`${toTask(page).id} 的前置任務未完成：${blockers.map(formatBlocker).join('、')}，未結案`);
  }
  // 寫入前先查好，避免已結案卻因後續查詢失敗而回報錯誤。
  const unblocked = [];
  for (const follower of already ? [] : await queryFollowers(client, page)) {
    const task = toTask(follower);
    if (['完成', STATE.stopped].includes(task.state)) continue;
    const others = unfinishedOnly(await readBlockers(client, follower)).filter((t) => t.id !== toTask(page).id);
    if (!others.length) unblocked.push(task);
  }
  const unchecked = parseChecklist(await client.readBody(page.id)).filter((item) => !item.checked);
  const now = new Date();
  // 等同 Notion 的完成按鈕；API 無法觸發按鈕，按鈕動作有異動時這裡要同步調整。
  const logs = already ? [] : await client.findWorkLogs(taipeiDate(now));
  const workLogLinked = logs.length === 1;
  const properties = {
    // 已完成的任務保留原本的完成時間與工作日誌
    ...(!already && { Done: { checkbox: true }, '完成時間': { date: { start: taipeiDateTime(now) } } }),
    ...(workLogLinked && { [WORK_LOG_FIELD]: { relation: [{ id: logs[0].id }] } }),
    ...(pr !== undefined && { PR: { url: pr } }),
    ...clearClaim(page),
  };
  const result = Object.keys(properties).length ? await client.update(page.id, properties) : page;
  return { already, task: toTask(result), workLogLinked, workLogCount: logs.length, unblocked, unchecked };
}

// 附件的簽章網址每次讀取都不同，比對時忽略查詢字串。
const withoutQuery = (markdown) => markdown.replace(/(https?:\/\/[^\s?)"'<>]+)\?[^\s)"'<>]*/g, '$1').trimEnd();

export async function checkItems(client, id, { items, undo = false } = {}) {
  if (undo && !items) throw new Error('--undo 必須搭配 --items');
  const page = await client.findById(id);
  let markdown = await client.readBody(page.id);
  const checklist = parseChecklist(markdown);
  if (!checklist.length) throw new Error(`${toTask(page).id} 的「${CHECKLIST_SECTION}」沒有勾選項目`);
  const targets = (items ?? []).map((number) => {
    const item = checklist[number - 1];
    if (!item) throw new Error(`沒有第 ${number} 項，共 ${checklist.length} 項`);
    return item;
  }).filter((item) => item.checked === undo);
  // 逐項寫入並重讀比對，內容有其他變動就停止，不繼續改下一項。
  for (const { number, line } of targets) {
    const { update, expected } = checkUpdate(markdown, line, !undo);
    await client.updateBody(page.id, { type: 'update_content', update_content: { content_updates: [update] } });
    markdown = await client.readBody(page.id);
    if (withoutQuery(markdown) !== withoutQuery(expected)) {
      throw new Error(`更新第 ${number} 項後，內文與預期不符，已停止；請用 show 檢查`);
    }
  }
  return { task: toTask(page), checklist: parseChecklist(markdown), changed: targets.map((item) => item.number) };
}

export async function showTask(client, id) {
  const page = await client.findById(id);
  const task = toTask(page);
  return {
    task,
    body: await client.readBody(page.id),
    blockers: await readBlockers(client, page),
    followers: (await queryFollowers(client, page)).map(toTask),
    references: await findReferences(client, task.id),
  };
}

export async function updateTask(client, id, { body, replace = false, blockedBy = [], unblock = [], ...values }) {
  if (replace && body === undefined) throw new Error('--replace 必須搭配 --body-file');
  if (values.state === STATE.active) throw new Error(`改為「${STATE.active}」請用 start，才會記錄接手者`);
  const hasFields = Object.keys(values).length > 0;
  const hasBlockers = blockedBy.length + unblock.length > 0;
  if (!hasFields && !hasBlockers && body === undefined) throw new Error('沒有指定要修改的欄位');
  const properties = hasFields ? buildProperties(values, await client.schema()) : {};
  const page = await client.findById(id);
  if (values.state && values.state !== STATE.review) Object.assign(properties, clearClaim(page));
  if (hasBlockers) properties[BLOCKER_FIELD] = await changeBlockers(client, page, blockedBy, unblock);
  if (body !== undefined) {
    const current = await client.readBody(page.id);
    const toUpdates = replace ? sectionReplacements : sectionUpdates;
    const { warnings } = await client.updateBody(page.id, current.trim()
      ? { type: 'update_content', update_content: { content_updates: toUpdates(current, body) } }
      : { type: 'insert_content', insert_content: { content: fillTemplate(await client.template(), body) } });
    if (warnings?.length) throw new Error('部分段落沒有更新成功，請用 show 檢查內文');
  }
  const unchecked = values.state === STATE.review
    ? parseChecklist(await client.readBody(page.id)).filter((item) => !item.checked)
    : [];
  const updated = Object.keys(properties).length ? await client.update(page.id, properties) : page;
  const checkDue = hasBlockers || values.due !== undefined;
  return { task: toTask(updated), blockers: checkDue ? unfinishedOnly(await readBlockers(client, updated)) : [], unchecked };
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

const git = (...args) => execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();

function currentRepo() {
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

function printTasks(heading, tasks) {
  if (!tasks.length) return;
  console.log(`\n${heading}：`);
  for (const task of tasks) console.log(`- ${formatTask(task)}`);
}

const formatItem = ({ number, checked, text }) => `${number}. [${checked ? 'x' : ' '}] ${text}`;

function printUnchecked(id, items) {
  if (!items.length) return;
  console.log(`\n驗收標準尚未勾選；已驗證的用 check ${id} --items 補勾，其餘在回報中說明：`);
  for (const item of items) console.log(formatItem(item));
}

const printReferences = (references) => printTasks('以下任務的來源提到這筆，動手前先確認前提是否已改變', references);

function currentPlace() {
  try {
    return `${currentRepo()}@${git('branch', '--show-current') || 'detached'}`;
  } catch {
    return undefined; // 不在 git repo 內時只記錄接手者與時間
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
  if (command === 'add') {
    for (const [key, reason] of Object.entries(ADD_REQUIRED)) {
      if (!values[key]?.trim()) throw new Error(`add 必須用 --${key} ${reason}`);
    }
    values.related = parseRelated(values.related);
  }
  for (const key of ['blocked-by', 'unblock']) {
    if (values[key] !== undefined) values[key] = parseRelated(values[key]);
  }
  if (command === 'start' && !values.by?.trim()) throw new Error('start 必須用 --by 註明接手的 agent');

  if (values.items !== undefined) values.items = parseItems(values.items);

  const { project: projectName, 'body-file': bodyFile, 'blocked-by': blockedBy, ...fields } = values;
  if (blockedBy) fields.blockedBy = blockedBy;
  if (bodyFile) fields.body = readFileSync(bodyFile, 'utf8').replace(/^\uFEFF/, '');

  const config = loadConfig();
  const client = createClient({
    token: readToken(config.token_file), dataSourceId: config.data_source_id, templateId: config.template_id,
  });
  const project = ['list', 'add'].includes(command) && !values.all
    ? findProject(config.projects, projectName ?? currentRepo())
    : undefined;

  if (command === 'list') {
    const tasks = await listWithBlockers(client, { projectId: project?.page_id, status: values.status, state: values.state });
    if (values.json) return console.log(JSON.stringify(tasks, null, 2));
    console.log(`${project?.name ?? '全部專案'}：${tasks.length} 筆`);
    for (const task of tasks) console.log(formatTask(task));
  } else if (command === 'add') {
    const { created, task, previous, relatedTasks, blockers } = await addTask(client, {
      ...fields, projectId: project.page_id, title: positionals[0],
    });
    console.log(`${created ? '已新增' : '已存在，未新增'}：${formatTask(task)}`);
    if (previous) console.log(`提醒：先前已完成同名任務 ${previous.id}`);
    if (created && relatedTasks.length) {
      console.log('相關任務（確認內容與期限是否要一併調整）：');
      for (const related of relatedTasks) console.log(`- ${formatTask(related)}`);
      for (const warning of dueWarnings(task, relatedTasks)) console.log(warning);
    }
    if (created) {
      printTasks('前置任務', blockers);
      for (const warning of blockerDueWarnings(task, blockers)) console.log(warning);
    } else if (blockedBy?.length) {
      console.log(`前置任務未寫入；需要時用 update ${task.id} --blocked-by`);
    }
  } else if (command === 'show') {
    const { task, body, blockers, followers, references } = await showTask(client, positionals[0]);
    console.log([formatTask(task), task.pr && `PR ${task.pr}`, task.url, '', body.trim() || '（沒有內文）'].filter((v) => v !== null).join('\n'));
    printTasks('前置任務', blockers);
    printTasks('後續任務', followers);
    printReferences(references);
  } else if (command === 'start') {
    const { task, blockers, references } = await startTask(client, positionals[0], { ...fields, place: currentPlace() });
    console.log(`已接手：${formatTask(task)}`);
    printTasks('前置任務尚未完成，這筆還不能結案', blockers);
    printReferences(references);
  } else if (command === 'check') {
    const { task, checklist, changed } = await checkItems(client, positionals[0], fields);
    console.log(formatTask(task));
    if (fields.items) console.log(changed.length ? `已${fields.undo ? '取消勾選' : '勾選'}第 ${changed.join('、')} 項` : '沒有需要變更的項目');
    for (const item of checklist) console.log(formatItem(item));
  } else if (command === 'done') {
    const { already, task, workLogLinked, workLogCount, unblocked, unchecked } = await completeTask(client, positionals[0], fields);
    console.log(`${already ? '先前已完成' : '已完成'}：${formatTask(task)}`);
    if (workLogLinked) console.log('已連結今天的工作日誌');
    else if (!already) console.log(`注意：今天的工作日誌有 ${workLogCount} 頁，未連結，請手動處理`);
    printTasks('以下任務的前置已全部完成，確認是否可以動工或結案', unblocked);
    printUnchecked(task.id, unchecked);
  } else {
    const { task, blockers, unchecked } = await updateTask(client, positionals[0], fields);
    console.log(`已更新：${formatTask(task)}`);
    printTasks('未完成的前置任務', blockers);
    for (const warning of blockerDueWarnings(task, blockers)) console.log(warning);
    printUnchecked(task.id, unchecked);
  }
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).catch((error) => {
    console.error(`錯誤：${error.message}`);
    process.exitCode = 1;
  });
}

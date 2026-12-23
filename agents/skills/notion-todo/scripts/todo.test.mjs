import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  addTask, buildFilter, buildProperties, completeTask, createClient, dueWarnings, fillTemplate, findProject, formatTask,
  normalizeTitle, parseId, parseRelated, parseSections, repoNameFromRemote, sectionReplacements, showTask, startTask, taipeiDate,
  taipeiDateTime, updateTask,
} from './todo.mjs';

const select = (...names) => ({ type: 'select', select: { options: names.map((name) => ({ name })) } });
const schema = {
  '優先順序': select('緊急', '優先'),
  '類型': select('修正', '調整'),
  '困難度': select('普通'),
  '所需時間': select('1hr-2hr', '2-4hr'),
  '項目狀態': { type: 'status', status: { options: ['待規劃', '可執行', '進行中', '待驗收', '停止'].map((name) => ({ name })) } },
  '📝 工作日誌紀錄表': { type: 'relation', relation: { data_source_id: 'logs' } },
};

const workLog = (id, date) => ({
  id,
  properties: { '名稱': { type: 'title', title: [{ type: 'mention', mention: { type: 'date', date: { start: date } } }, { type: 'text' }] } },
});

const page = (number, title, done = false, { state = '可執行', claim = '', source = '', due = null } = {}) => ({
  id: `page-${number}`,
  url: `https://example.test/${number}`,
  properties: {
    ID: { unique_id: { prefix: 'TODO', number } },
    '任務名稱': { title: [{ plain_text: title }] },
    Done: { checkbox: done },
    '項目狀態': { status: { name: state } },
    '優先順序': { select: null },
    '截止日期': { date: due && { start: due } },
    '接手者': { rich_text: claim ? [{ plain_text: claim }] : [] },
    '來源': { rich_text: source ? [{ plain_text: source }] : [] },
    PR: { url: null },
  },
});

const TEMPLATE = '# 背景\n\n# 目標\n\n# 變更\n\n- [ ] API 更變';
const body = '# 背景\n說明';
const required = { source: 's', state: '可執行', priority: '優先', due: '2026-12-25', body };

const reply = (status, body, headers = {}) => new Response(JSON.stringify(body), { status, headers });

// 以記憶體內的頁面模擬 Notion；onCreate 可模擬建立失敗。
function fakeNotion(pages, { onCreate, bodies = {}, warnings, logs = [workLog('log-old', '2020-01-01'), workLog('log-today', taipeiDate())], properties = schema } = {}) {
  const calls = [];
  const fetch = async (url, { method, body }) => {
    const route = new URL(url).pathname.replace('/v1', '');
    const data = body && JSON.parse(body);
    calls.push({ method, route, data });
    if (route.endsWith('/markdown')) {
      const id = route.split('/')[2];
      if (method === 'PATCH') return reply(200, { warnings });
      return reply(200, { markdown: id === 'tpl' ? TEMPLATE : bodies[id] ?? '' });
    }
    if (route === '/data_sources/logs/query') return reply(200, { results: logs, has_more: false });
    if (route.endsWith('/query')) {
      const number = data.filter?.unique_id?.equals;
      const mention = data.filter?.rich_text?.contains;
      const results = pages.filter((p) => (number ? p.properties.ID.unique_id.number === number
        : !mention || p.properties['來源'].rich_text.some((t) => t.plain_text.includes(mention))));
      return reply(200, { results, has_more: false });
    }
    if (method === 'GET') return reply(200, { properties });
    if (method === 'POST') {
      const created = page(900, data.properties['任務名稱'].title[0].text.content);
      return onCreate ? onCreate(pages, created) : reply(200, created);
    }
    return reply(200, pages.find((p) => route.endsWith(p.id)));
  };
  const client = createClient({ token: 'test', dataSourceId: 'ds', templateId: 'tpl', fetch, wait: async () => {} });
  return { client, calls, writes: () => calls.filter((c) => c.method === 'PATCH' || c.route === '/pages') };
}

test('標題正規化忽略大小寫、全半形與空白', () => {
  assert.equal(normalizeTitle('ＡＰＩ　重構 (Mock)'), normalizeTitle('api重構（mock）'));
  assert.notEqual(normalizeTitle('重構 A'), normalizeTitle('重構 B'));
});

test('日期以台北時區計算', () => {
  const date = new Date('2026-12-13T16:30:05Z');
  assert.equal(taipeiDate(date), '2026-12-14');
  assert.equal(taipeiDateTime(date), '2026-12-14T00:30:05+08:00');
});

test('從各種 remote 格式取得 repo 名稱', () => {
  for (const url of [
    'https://user:pw@example.test/team/my-repo.git',
    'git@example.test:team/my-repo.git',
    'https://example.test/team/my-repo/',
  ]) assert.equal(repoNameFromRemote(url), 'my-repo');
});

test('專案可用名稱或 repo 查詢，查無時報錯', () => {
  const projects = [{ name: '專案甲', page_id: 'p1', repos: ['repo-a', 'repo-b'] }];
  assert.equal(findProject(projects, 'REPO-B').page_id, 'p1');
  assert.equal(findProject(projects, '專案甲').page_id, 'p1');
  assert.throws(() => findProject(projects, 'other'), /找不到/);
});

test('解析 ID', () => {
  assert.equal(parseId('todo-12'), 12);
  assert.equal(parseId('12'), 12);
  assert.throws(() => parseId('ABC-12'), /格式錯誤/);
  assert.throws(() => parseId(undefined), /格式錯誤/);
});

test('篩選條件依專案與狀態組合', () => {
  assert.equal(buildFilter({ status: 'all' }), undefined);
  assert.deepEqual(buildFilter({}), { and: [{ property: 'Done', checkbox: { equals: false } }] });
  assert.equal(buildFilter({ projectId: 'p1', status: 'done' }).and.length, 2);
  assert.throws(() => buildFilter({ status: 'x' }), /--status/);
});

test('不存在的選項與日期在寫入前被擋下', () => {
  assert.throws(() => buildProperties({ type: '修證' }, schema), /可用：修正、調整/);
  assert.throws(() => buildProperties({ due: '2026-02-30' }, schema), /日期格式錯誤/);
  assert.throws(() => buildProperties({ title: ' ' }, schema), /標題/);
  assert.deepEqual(buildProperties({ state: '停止' }, schema), { '項目狀態': { status: { name: '停止' } } });
});

test('新增任務帶入預設值並關聯專案', async () => {
  const { client, writes } = fakeNotion([]);
  const { created, task } = await addTask(client, { projectId: 'p1', title: '新任務', ...required, effort: '2-4hr' });
  assert.equal(created, true);
  assert.equal(task.id, 'TODO-900');
  const { parent, properties, markdown } = writes()[0].data;
  assert.equal(markdown, TEMPLATE.replace('# 背景', '# 背景\n\n說明'));
  assert.equal(parent.data_source_id, 'ds');
  assert.deepEqual(properties['所屬專案'], { relation: [{ id: 'p1' }] });
  assert.equal(properties['優先順序'].select.name, '優先');
  assert.equal(properties['所需時間'].select.name, '2-4hr');
  assert.equal(properties['截止日期'].date.start, '2026-12-25');
  assert.equal(properties['項目狀態'].status.name, '可執行');
  assert.equal('清單' in properties, false);
});

test('同名未完成任務不重複新增', async () => {
  const { client, writes } = fakeNotion([page(5, '修正 API')]);
  const result = await addTask(client, { projectId: 'p1', title: '修正api', ...required });
  assert.equal(result.created, false);
  assert.equal(result.task.id, 'TODO-5');
  assert.equal(writes().length, 0);
});

test('只與已完成任務同名時照常新增並回報', async () => {
  const { client } = fakeNotion([page(5, '修正 API', true)]);
  const result = await addTask(client, { projectId: 'p1', title: '修正 API', ...required });
  assert.equal(result.created, true);
  assert.equal(result.previous.id, 'TODO-5');
});

test('建立時回應遺失，查到任務就視為成功且不重送', async () => {
  const { client, writes } = fakeNotion([], {
    onCreate: (pages, created) => { pages.push(created); return reply(503, {}); },
  });
  const result = await addTask(client, { projectId: 'p1', title: '任務', ...required });
  assert.equal(result.created, true);
  assert.equal(writes().length, 1);
});

test('建立失敗且查無任務時報錯且不重送', async () => {
  const { client, writes } = fakeNotion([], { onCreate: () => reply(503, {}) });
  await assert.rejects(addTask(client, { projectId: 'p1', title: '任務', ...required }), /請先執行 list/);
  assert.equal(writes().length, 1);
});

test('完成任務寫入 Done、完成時間、當天工作日誌與 PR，不動項目狀態', async () => {
  const { client, writes } = fakeNotion([page(5, '任務')]);
  await completeTask(client, 'TODO-5', { pr: 'https://example.test/pr/1' });
  const { properties } = writes()[0].data;
  assert.deepEqual(Object.keys(properties).sort(), ['Done', 'PR', '完成時間', '📝 工作日誌紀錄表'].sort());
  assert.deepEqual(properties['📝 工作日誌紀錄表'], { relation: [{ id: 'log-today' }] });
  await assert.rejects(completeTask(client, 'TODO-5', { pr: 'abc' }), /網址/);
});

test('當天工作日誌不是剛好一頁時照常完成但不連結', async () => {
  for (const logs of [[workLog('a', '2020-01-01')], [workLog('a', taipeiDate()), workLog('b', taipeiDate())]]) {
    const { client, writes } = fakeNotion([page(5, '任務')], { logs });
    assert.equal((await completeTask(client, 'TODO-5')).workLogLinked, false);
    assert.deepEqual(Object.keys(writes()[0].data.properties).sort(), ['Done', '完成時間'].sort());
  }
});

test('讀不到工作日誌關聯時報錯且不寫入', async () => {
  const { client, writes } = fakeNotion([page(5, '任務')], { properties: {} });
  await assert.rejects(completeTask(client, 'TODO-5'), /分享給 integration/);
  assert.equal(writes().length, 0);
});

test('重複完成不覆寫完成時間與工作日誌', async () => {
  const { client, writes } = fakeNotion([page(5, '任務', true)]);
  assert.equal((await completeTask(client, 'TODO-5')).already, true);
  assert.equal(writes().length, 0);
});

test('更新任務需指定欄位且 ID 必須存在', async () => {
  const { client } = fakeNotion([page(5, '任務')]);
  await assert.rejects(updateTask(client, 'TODO-5', {}), /沒有指定/);
  await assert.rejects(updateTask(client, 'TODO-6', { due: '2026-12-20' }), /找不到 TODO-6/);
});

test('解析內文段落，忽略程式碼區塊內的 #', () => {
  const sections = parseSections('# 背景\r\n說明\r\n```bash\r\n# 註解\r\n```\r\n# 目標\r\n');
  assert.deepEqual([...sections], [['背景', '說明\n```bash\n# 註解\n```']]);
  assert.throws(() => parseSections('沒有標題'), /開頭/);
  assert.throws(() => parseSections('# A\n1\n# A\n2'), /重複/);
});

test('內文填入範本對應段落，未知段落與空內文報錯', () => {
  assert.equal(
    fillTemplate(TEMPLATE, '# 目標\n$& 完成\n# 背景\n原因'),
    '# 背景\n\n原因\n\n# 目標\n\n$& 完成\n\n# 變更\n\n- [ ] API 更變',
  );
  assert.throws(() => fillTemplate(TEMPLATE, '# 其他\nx'), /可用：背景、目標、變更/);
  assert.throws(() => fillTemplate(TEMPLATE, '# 背景\n'), /沒有任何內容/);
});

test('補寫內文：空白頁套用範本，已有內容則只插入對應段落', async () => {
  const blank = fakeNotion([page(5, '任務')]);
  await updateTask(blank.client, 'TODO-5', { body });
  assert.equal(blank.writes()[0].data.type, 'insert_content');
  assert.match(blank.writes()[0].data.insert_content.content, /# 變更/);

  const filled = fakeNotion([page(5, '任務')], { bodies: { 'page-5': '# 背景\n\n既有內容' } });
  await updateTask(filled.client, 'TODO-5', { body });
  assert.deepEqual(filled.writes()[0].data.update_content.content_updates, [
    { old_str: '# 背景', new_str: '# 背景\n\n說明' },
  ]);
});

test('顯示任務內文', async () => {
  const { client } = fakeNotion([page(5, '任務')], { bodies: { 'page-5': '內容' } });
  assert.equal((await showTask(client, '5')).body, '內容');
});

test('429 依 Retry-After 等待後重試，超過上限即停止', async () => {
  const waits = [];
  let count = 0;
  const limited = (limit) => createClient({
    token: 'test', dataSourceId: 'ds', wait: async (ms) => waits.push(ms),
    fetch: async () => (count++ < limit ? reply(429, { code: 'rate_limited' }, { 'retry-after': '2' }) : reply(200, { properties: schema })),
  });
  await limited(1).schema();
  assert.deepEqual(waits, [2000]);
  count = 0;
  await assert.rejects(limited(Infinity).schema(), /429/);
  assert.equal(count, 4);
});

test('查詢會讀完所有分頁', async () => {
  const client = createClient({
    token: 'test', dataSourceId: 'ds',
    fetch: async (_url, { body }) => (JSON.parse(body).start_cursor
      ? reply(200, { results: [page(2, 'b')], has_more: false })
      : reply(200, { results: [page(1, 'a')], has_more: true, next_cursor: 'c' })),
  });
  assert.equal((await client.query()).length, 2);
});

test('列表格式省略空欄位', () => {
  assert.equal(formatTask({ id: 'TODO-1', title: '任務', state: '可執行', due: null, source: null }), 'TODO-1 | 任務 | 可執行');
});

test('新增時驗證狀態與相關任務，並把相關 ID 記到來源', async () => {
  const { client, writes } = fakeNotion([page(5, '舊任務', false, { due: '2026-12-24' })]);
  await assert.rejects(addTask(client, { projectId: 'p1', title: '新', ...required, state: '進行中' }), /待規劃 或 可執行/);
  await assert.rejects(addTask(client, { projectId: 'p1', title: '新', ...required, related: [6] }), /找不到 TODO-6/);
  assert.equal(writes().length, 0);
  const { relatedTasks } = await addTask(client, { projectId: 'p1', title: '新', ...required, related: [5] });
  assert.equal(writes()[0].data.properties['來源'].rich_text[0].text.content, 's（相關 TODO-5）');
  assert.match(dueWarnings({ due: '2026-12-25' }, relatedTasks)[0], /TODO-5/);
  assert.deepEqual(dueWarnings({ due: '2026-12-24' }, relatedTasks), []);
  assert.deepEqual(dueWarnings({ due: '2026-12-25' }, [{ ...relatedTasks[0], state: '停止' }]), []);
});

test('解析相關任務', () => {
  assert.deepEqual(parseRelated('none'), []);
  assert.deepEqual(parseRelated('TODO-1, 2,TODO-1'), [1, 2]);
  assert.throws(() => parseRelated('1,abc'), /格式錯誤/);
});

test('接手任務記錄接手者並改為進行中', async () => {
  const { client, writes } = fakeNotion([page(5, '任務')]);
  await startTask(client, '5', { by: 'claude', place: 'repo@main' });
  const { properties } = writes()[0].data;
  assert.equal(properties['項目狀態'].status.name, '進行中');
  assert.match(properties['接手者'].rich_text[0].text.content, /^claude · repo@main · \d{4}-\d{2}-\d{2} \d{2}:\d{2}$/);
});

test('狀態不符時不可接手，--plan 只接待規劃，--force 可重新接手', async () => {
  const { client, writes } = fakeNotion([
    page(1, 'a', false, { state: '進行中', claim: 'opencode' }), page(2, 'b', false, { state: '待規劃' }), page(3, 'c', true),
  ]);
  await assert.rejects(startTask(client, '1', { by: 'claude' }), /接手 opencode/);
  await assert.rejects(startTask(client, '2', { by: 'claude' }), /待規劃/);
  await assert.rejects(startTask(client, '3', { by: 'claude', force: true }), /已完成/);
  assert.equal(writes().length, 0);
  await startTask(client, '2', { by: 'claude', plan: true });
  await startTask(client, '1', { by: 'claude', force: true });
  assert.equal(writes().length, 2);
});

test('完成或退回時清除接手者，待驗收時保留', async () => {
  const { client, writes } = fakeNotion([page(5, '任務', false, { state: '進行中', claim: 'claude' })]);
  await completeTask(client, '5');
  await updateTask(client, '5', { state: '可執行' });
  await updateTask(client, '5', { state: '待驗收' });
  assert.deepEqual(writes().map((c) => c.data.properties['接手者']), [{ rich_text: [] }, { rich_text: [] }, undefined]);
  await assert.rejects(updateTask(client, '5', { state: '進行中' }), /請用 start/);
});

test('顯示來源提到此任務的其他任務，不誤認相同開頭的 ID', async () => {
  const { client } = fakeNotion([
    page(5, '舊'), page(8, '新', false, { source: 's（相關 TODO-5）' }), page(9, '無關', false, { source: 'TODO-51' }),
  ]);
  assert.deepEqual((await showTask(client, '5')).references.map((t) => t.id), ['TODO-8']);
});

test('取代段落時涵蓋舊內容，不動其他段落與程式碼區塊內的 #', () => {
  const current = '# 背景\n\n舊\n```\n# 註解\n```\n\n# 目標\n\n目標';
  assert.deepEqual(sectionReplacements(current, body), [
    { old_str: '# 背景\n\n舊\n```\n# 註解\n```', new_str: '# 背景\n\n說明' },
  ]);
});

test('取代需要內文，且部分段落未更新時報錯', async () => {
  const { client } = fakeNotion([page(5, '任務')], { bodies: { 'page-5': '# 背景\n\n舊' }, warnings: [{ code: 'no_match' }] });
  await assert.rejects(updateTask(client, '5', { replace: true }), /--body-file/);
  await assert.rejects(updateTask(client, '5', { body, replace: true }), /沒有更新成功/);
});

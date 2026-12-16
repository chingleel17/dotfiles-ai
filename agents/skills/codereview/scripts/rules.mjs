// 掃描規則：新增規則只要在這裡加一筆，並附上 hit / miss 範例，測試會自動涵蓋。
// priority 為候選線索的初步優先序，實際嚴重性由 review 判定。
// secret: true 的規則命中時，輸出只顯示遮蔽後的內容。
// 機密範例以字串拼接產生，避免規則檔本身被當成外洩的機密。

export const rules = [
  {
    id: 'secret-private-key',
    category: '機密外洩',
    priority: 'P0',
    secret: true,
    suggestion: '移除私鑰並視為已外洩，立即撤銷重發',
    pattern: /-----BEGIN (?:[A-Z]+ )?PRIVATE KEY-----/,
    examples: { hit: ['-----BEGIN RSA ' + 'PRIVATE KEY-----'], miss: ['-----BEGIN PUBLIC KEY-----'] },
  },
  {
    id: 'secret-token',
    category: '機密外洩',
    priority: 'P0',
    secret: true,
    suggestion: '改從環境變數讀取，並撤銷已提交的金鑰',
    // AWS、GitHub、Slack、Stripe live、Google API key、OpenAI、Anthropic
    pattern:
      /\b(?:AKIA[0-9A-Z]{16}|gh[pousr]_[A-Za-z0-9]{36}|github_pat_\w{22,}|xox[abprs]-[\w-]{10,}|sk_live_\w{16,}|AIza[\w-]{35}|sk-(?:proj-)?[A-Za-z0-9_-]{32,}|sk-ant-[\w-]{32,})/,
    examples: {
      hit: [
        'key = "AKIA' + 'ABCDEFGHIJKLMNOP"',
        'token: gh' + 'p_' + 'a'.repeat(36),
        'SLACK=xox' + 'b-1234567890-abcdef',
        "'sk-" + 'ant-' + 'x'.repeat(40) + "'",
      ],
      miss: ['AKIA_EXAMPLE', 'sk_test_placeholder', "env('GITHUB_TOKEN')"],
    },
  },
  {
    id: 'secret-assignment',
    category: '機密外洩',
    priority: 'P1',
    secret: true,
    suggestion: '確認不是真實憑證；真實憑證改從環境變數讀取',
    pattern:
      /\b(?:password|passwd|secret|api[_-]?key|access[_-]?token|auth[_-]?token|client[_-]?secret)["']?\s*(?:=>|[:=])\s*["'](?![^"']*(?:\$\{|\{\{|example|changeme|your[_-]|xxx|\*\*\*))[^"'\s]{8,}["']/i,
    examples: {
      hit: ["'password' => '" + 'Pr0d-pass-2026' + "'", 'API_KEY = "' + 'a8f3k2m9x7q1' + '"'],
      miss: ["'password' => env('DB_PASSWORD')", 'apiKey: "your-api-key"', "password: 'secret'", 'token = "${TOKEN}"'],
    },
  },
  {
    id: 'debug-console',
    category: 'Debug 殘留',
    priority: 'P2',
    suggestion: '移除或改為正式 logger',
    pattern: /\bconsole\.(log|debug|trace)\s*\(/,
    examples: { hit: ['console.log(user)'], miss: ['logger.debug(user)'] },
  },
  {
    id: 'debug-dd',
    category: 'Debug 殘留',
    priority: 'P2',
    suggestion: '移除除錯輸出',
    pattern: /\b(?:dd|ddd|ray)\s*\(|->(?:dd|dump|ray)\(\)/,
    examples: {
      hit: ['dd($order);', '$query->dd();', 'ddd($user);', 'ray($payload);', '$builder->dump();'],
      miss: ['$this->add($order);', 'array($payload);'],
    },
  },
  {
    id: 'debug-debugger',
    category: 'Debug 殘留',
    priority: 'P3',
    suggestion: '避免保留 debugger',
    pattern: /\bdebugger\b/,
    examples: { hit: ['debugger;'], miss: ['const debuggerPort = 9229;'] },
  },
  {
    id: 'debug-dump',
    category: '冗餘日誌',
    priority: 'P3',
    suggestion: '確認是否必要，否則刪除',
    pattern: /\b(console\.error|print_r|var_dump|dump)\s*\(/,
    examples: { hit: ['var_dump($row);', 'console.error(err)'], miss: ['report(err)'] },
  },
  {
    id: 'stale-comment',
    category: '可疑註解',
    priority: 'P3',
    suggestion: '更新或移除過期註解',
    pattern: /(TODO:?\s*remove|FIXME|HACK)/i,
    examples: { hit: ['// FIXME: retry', '# todo remove later'], miss: ['// TODO: add paging'] },
  },
  {
    id: 'vague-name',
    category: '命名怪異',
    priority: 'P3',
    suggestion: '改為語意化命名',
    pattern: /\b(const|let|var)\s+(tmp\d*|aa|bb|x|y|z)\b/,
    examples: { hit: ['const tmp2 = load();'], miss: ['const total = load();'] },
  },
  {
    id: 'empty-catch',
    category: '例外處理',
    priority: 'P1',
    suggestion: '避免吞掉例外，至少記錄並回傳可追蹤的錯誤資訊',
    pattern: /\bcatch\s*(\([^)]*\))?\s*\{\s*\}/,
    examples: { hit: ['} catch (e) {}', 'try { run(); } catch {}'], miss: ['} catch (e) { log(e); }'] },
  },
  {
    id: 'test-focused',
    category: '測試殘留',
    priority: 'P1',
    suggestion: '移除 only / focus，避免 CI 只跑部分測試',
    pattern: /\b(?:describe|it|test|context)\.only\s*\(|\b(?:fit|fdescribe|fcontext)\s*\(|\)->only\(\)/,
    examples: {
      hit: ["it.only('works', () => {})", "fdescribe('suite', () => {})", "test('x', fn () => 1)->only();"],
      miss: ["$request->only(['name'])", "it('works', () => {})", 'fitness(score)'],
    },
  },
  {
    id: 'test-skipped',
    category: '測試殘留',
    priority: 'P2',
    suggestion: '確認略過是刻意的並註明原因，否則恢復測試',
    pattern: /\b(?:describe|it|test)\.skip\s*\(|\b(?:xit|xdescribe)\s*\(|markTestSkipped\s*\(|\)->skip\(/,
    examples: {
      hit: ["it.skip('flaky', () => {})", "$this->markTestSkipped('todo');", "test('x', fn () => 1)->skip();"],
      miss: ["$collection->skip(10)", "it('runs', () => {})"],
    },
  },
];

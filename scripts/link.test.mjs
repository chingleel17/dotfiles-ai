import assert from 'node:assert/strict';
import { test } from 'node:test';
import { selectAgentFiles } from './link.mjs';

const files = ['research.md', 'research.claude.md', 'orchestrator.claude.md', 'reviewer.md', 'plan.v2.md'];

test('共用檔連到所有平台', () => {
  assert.deepEqual(selectAgentFiles(files, 'copilot'), [
    { src: 'plan.v2.md', dst: 'plan.v2.md' },
    { src: 'research.md', dst: 'research.md' },
    { src: 'reviewer.md', dst: 'reviewer.md' },
  ]);
});

test('平台變體改名並取代同名共用檔', () => {
  assert.deepEqual(selectAgentFiles(files, 'claude'), [
    { src: 'orchestrator.claude.md', dst: 'orchestrator.md' },
    { src: 'plan.v2.md', dst: 'plan.v2.md' },
    { src: 'research.claude.md', dst: 'research.md' },
    { src: 'reviewer.md', dst: 'reviewer.md' },
  ]);
});

test('變體排在共用檔之前也會取代共用檔', () => {
  assert.deepEqual(selectAgentFiles(['a.opencode.md', 'a.md'], 'opencode'), [{ src: 'a.opencode.md', dst: 'a.md' }]);
});

test('其他平台的變體不連結', () => {
  const dsts = selectAgentFiles(files, 'opencode').map((a) => a.src);
  assert.ok(!dsts.includes('orchestrator.claude.md'));
  assert.ok(!dsts.includes('research.claude.md'));
});

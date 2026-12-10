import assert from 'node:assert/strict';
import { test } from 'node:test';
import { hasNoVerify } from './block-no-verify.mjs';

test('攔截 commit 的長旗標、短旗標與合併旗標，以及 push 的 --no-verify', () => {
  for (const command of [
    'git commit --no-verify -m test',
    'git commit -n',
    'git commit -an -m test',
    'git commit -nm test',
    'git commit -m "-n" -n',
    'git commit -m ${message} -n',
    'git commit 2>error.log -n',
    'git -C "repo with spaces" -c core.editor=true commit -an',
    '& "C:\\Program Files\\Git\\cmd\\git.exe" commit -n',
    'git status && git commit -n',
    'git status; git push origin main --no-verify',
    'git push `\r\n  --no-verify',
    'git push "--no-verify"',
  ]) {
    assert.ok(hasNoVerify(command), command);
  }
});

test('忽略訊息、引號內的指令、註解及無關旗標', () => {
  for (const command of [
    'git commit -m "-n"',
    'git commit -am "-n"',
    'git commit -mn',
    'git commit -m"--no-verify"',
    'git commit --message="--no-verify"',
    "git commit --message '-n'",
    'git commit -m "one; git commit -n"',
    'git commit -m "one \\"; git push --no-verify\\""',
    'git commit -m "one `"; git push --no-verify`""',
    'git commit -- -n',
    'git commit > --no-verify',
    'git log -n 5',
    'git diff --no-verify',
    'git push -n',
    'git push -o --no-verify',
    'echo "git commit -n"',
    '# git commit -n',
    'git status # ; git push --no-verify',
    'Get-ChildItem',
  ]) {
    assert.ok(!hasNoVerify(command), command);
  }
});

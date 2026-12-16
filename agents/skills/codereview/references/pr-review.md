# Pull request review

Posting is outward-facing: everyone on the PR is notified, and a posted comment
cannot be taken back. Post only for a PR the requester named, and only the
verified findings from this review.

## When to post

| Requester says | Do |
|---|---|
| Review PR #n | Report in the conversation, then ask whether to post it to the PR |
| Review PR #n and post / comment on it | Post directly |
| Check whether the PR threads are fixed | Go to *After fixes* |

## Post the review

1. Find the existing review threads first and skip any finding that is already
   raised and still open.
2. For each finding, post an inline comment on the changed file and line, headed
   with its priority, for example `**[P2] 標題**`, followed by the trigger,
   impact, and suggested direction.
3. For each P0–P2 finding, also create a blocking item that keeps the PR from
   merging until it is resolved.
4. Post one summary comment: range reviewed, counts by priority and lens,
   residual risk, and the conclusion line.

## After fixes: verify, then resolve

The author replies on the thread with the fixing commit. The **reviewer**, not
the author, resolves a thread, and only after re-reviewing that commit and
confirming the fix:

- Fixed: reply `已確認修正於 <sha>`, resolve the thread, and resolve its blocking
  item.
- Not fixed or only partly fixed: reply with what remains and leave it open.
- New problems found during re-review go through *Post the review* again.

## Platform operations

| Action | Bitbucket (Atlassian MCP, discover first) | GitHub (`gh`) |
|---|---|---|
| List threads | `listBitbucketRepoPullRequestComments` | `gh api repos/{o}/{r}/pulls/{n}/comments` |
| Inline comment | `addBitbucketRepoPullRequestComment` with `inlinePath`, `inlineToLine` | `gh api repos/{o}/{r}/pulls/{n}/comments -f path= -F line= -f side=RIGHT -f commit_id=` |
| Blocking item | `createBitbucketRepoPullRequestTask` (merge checks block on open tasks) | submit the review with `gh pr review {n} --request-changes` |
| Reply | `addBitbucketRepoPullRequestComment` with `parentCommentId` | `gh api repos/{o}/{r}/pulls/{n}/comments/{id}/replies -f body=` |
| Resolve | `resolveBitbucketRepoPullRequestComment`, then `setBitbucketRepoPullRequestTaskState` `RESOLVED` | GraphQL `resolveReviewThread`; approve or dismiss the change request when all are fixed |

Use the platform's documented API; check the current docs or `discover` before
the first call instead of guessing parameter names.

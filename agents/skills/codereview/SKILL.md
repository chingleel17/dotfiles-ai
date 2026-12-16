---
name: codereview
description: Review git changes without modifying files. Use for code review requests involving staged or unstaged work, all local changes, a branch or PR, or changes since a commit, tag, or branch. Prioritize actionable defects and regressions, verify repository standards, and compare implementation with an available issue, PRD, or spec. Default to staged changes when the user gives no range. For a pull request it can post the findings as inline PR comments with blocking tasks, and resolve them after verifying the fixes (Bitbucket or GitHub).
---

# Code review

Review the selected diff read-only. The goal is to find defects the author would
want to fix, not to maximize the number of comments.

## Guardrail

- Do not edit files, format code, stage changes, commit, or apply fixes. The only
  file you may write is the report described in [Report output](#report-output).
- PR comments, blocking items, and thread resolution are allowed only as
  [Pull request mode](#pull-request-mode) describes.
- Read surrounding code, tests, and project instructions when needed to prove a
  finding.
- Treat scanner output as candidate evidence only. Never report a scanner match
  without validating its behavior and impact.

## Process

### 1. Pin the review range

Resolve exactly one range:

| User intent | Range |
|---|---|
| No range stated | staged |
| staged / index | `git diff --staged` |
| unstaged / working tree | `git diff` |
| all local changes | run staged and unstaged reviews separately |
| since `<fixed-point>` / branch / PR | `git diff <fixed-point>...HEAD` |

For a fixed point, verify it first with `git rev-parse --verify
<fixed-point>^{commit}` and record `git log <fixed-point>..HEAD --oneline`.
Three-dot diffing compares against the merge base and avoids reviewing unrelated
history.

List changed files before reading the full diff. Stop with a concise explanation
when the ref is invalid or the selected diff is empty.

**Completion criterion:** the report can name the exact range reviewed, and that
range resolves to a non-empty diff.

### 2. Load the sources of truth

Read repository instructions that govern the changed files: `AGENTS.md`,
`CLAUDE.md`, and `CLAUDE.local.md` at the root and in every directory between the
root and a changed file; `.claude/rules/**` (a rule with `paths:` frontmatter
applies only to matching files); `.github/copilot-instructions.md`;
`CONTRIBUTING.md`; `README.md`; `.editorconfig`; formatter and linter config; and
nearby tests.

Standards come from three tiers. A higher tier always wins:

1. **Project rules**: the files above, plus conventions the existing code follows
   consistently.
2. **Global standards**: [references/global-standards.md](references/global-standards.md),
   the user's personal defaults. Apply an entry only when tier 1 says nothing on
   that topic.
3. **Smell baseline**: the heuristics below.

When tiers conflict, follow the higher tier and do not report the lower one.

Locate the originating requirement in this order:

1. A spec, issue, PRD, or acceptance criteria supplied by the user.
2. References in commit messages or branch names.
3. Matching files under `docs/`, `specs/`, or the repository's planning folder.

If no requirement source is available, continue the correctness and standards
review and mark spec fidelity as **not assessed**. Do not invent requirements or
block the review just to obtain a spec.

**Completion criterion:** every applicable repository instruction is identified,
and the report can cite the requirement source or state that none was available.

### 3. Scan, then inspect

Run the bundled read-only scanner for quick candidate discovery. `<skill-dir>` is
the directory containing this SKILL.md, not the repository under review; run the
command from the repository root:

```bash
node <skill-dir>/scripts/scan_diff.mjs --scope staged --format markdown
node <skill-dir>/scripts/scan_diff.mjs --scope unstaged --format markdown
node <skill-dir>/scripts/scan_diff.mjs --base main --target HEAD --format markdown
```

The scanner always prints something, even when there is nothing to review. Treat
empty output as a failed scan, not a clean result, and say so in the report.

Then inspect every changed hunk with enough surrounding code to understand call
sites, state transitions, error paths, and relevant tests. Review through three
lenses:

- **Correctness:** regressions, wrong conditions, broken invariants, unsafe error
  handling, security or data integrity risks, concurrency issues, and boundary
  cases.
- **Standards:** violations of the three standards tiers from step 2. Skip
  matters already enforced mechanically by tooling.
- **Spec:** missing or partial requirements, incorrect implementations, and
  unrequested behavior or scope creep.

Keep the lenses separate while reasoning so that clean code cannot hide a wrong
implementation, and correct behavior cannot hide a repository-rule violation.

**Completion criterion:** every changed hunk has been considered under all
available lenses, including interactions across changed files.

#### Smell baseline

The Standards lens always carries this baseline (Fowler, _Refactoring_, ch.3),
even when the repository documents nothing. Two rules bind it:

- **The repository overrides.** A documented rule always wins. Where it endorses
  something the baseline would flag, suppress the smell.
- **Always a judgement call.** Each entry is a labelled heuristic ("possible
  Feature Envy"), never a hard violation.

Each smell reads *what it is* → *how to fix*; match it against the diff:

- **Mysterious Name** — a function, variable, or type whose name does not reveal
  what it does or holds. → rename it; if no honest name comes, the design is murky.
- **Duplicated Code** — the same logic shape appears in more than one hunk or
  file in the change. → extract the shared shape, call it from both.
- **Feature Envy** — a method that reaches into another object's data more than
  its own. → move the method onto the data it envies.
- **Data Clumps** — the same few fields or parameters keep travelling together.
  → bundle them into one type, pass that.
- **Primitive Obsession** — a primitive or string standing in for a domain
  concept that deserves its own type. → give the concept its own small type.
- **Repeated Switches** — the same `switch`/`if`-cascade on the same type recurs
  across the change. → replace with polymorphism, or one map both sites share.
- **Shotgun Surgery** — one logical change forces scattered edits across many
  files in the diff. → gather what changes together into one module.
- **Divergent Change** — one file or module is edited for several unrelated
  reasons. → split so each module changes for one reason.
- **Speculative Generality** — abstraction, parameters, or hooks added for needs
  the spec does not have. → delete it; inline back until a real need shows.
- **Message Chains** — long `a.b().c().d()` navigation the caller should not
  depend on. → hide the walk behind one method on the first object.
- **Middle Man** — a class or function that mostly just delegates onward. → cut
  it, call the real target directly.
- **Refused Bequest** — a subclass or implementer that ignores or overrides most
  of what it inherits. → drop the inheritance, use composition.

### 4. Admit only proven findings

Each finding passes the gate for its lens. Every finding, on every track, needs a
changed file and tight line location.

**Correctness findings** must additionally include:

1. The concrete input, state, or execution path that triggers the issue.
2. The observable impact.
3. A practical direction for correction.

**Standards findings** have no runtime trigger, so they instead require:

1. The tier and the rule: a project rule (source file plus the rule itself), a
   global standard (`global-standards` plus the entry), or a baseline smell.
2. The offending hunk quoted.
3. A concrete refactor direction.

**Spec findings** are about absent or unrequested behavior as much as wrong
behavior, so most have no trigger either. They require:

1. The requirement quoted from the spec, or the unrequested behavior identified.
2. Which case applies: missing, partial, implemented incorrectly, or never asked
   for.
3. A practical direction. A spec finding that is wrong at runtime rather than
   absent must also meet the correctness gate above.

Label a baseline smell as a judgement call and cap it and any global-standard
breach at P2, so a personal default never outranks a P0 or P1 defect. A
project-rule breach may reach P1 when the repository treats it as blocking.

Suppress a candidate when it is only a personal preference, outside the selected
diff, or contradicted by repository instructions. Suppress a correctness
candidate that is speculative without a reachable scenario; a standards candidate
is instead suppressed when it names no rule or smell, or when the hunk is too
small for the refactor to be worth it. Use `git blame` or history only when it
helps establish intent; old code is context, not automatically in scope.

Severity reflects impact:

| Priority | Meaning |
|---|---|
| P0 | Release-blocking security, data loss, or widespread outage |
| P1 | Likely functional failure or serious regression |
| P2 | Real defect with narrower impact or an important maintainability risk |
| P3 | Minor but actionable issue; omit cosmetic preferences |

**Completion criterion:** each reported item independently passes the evidence
gate for its track.

## Report format

Lead with findings ordered by P0 to P3. Use this shape for each item:

```markdown
### [P1] Short imperative title

`path/to/file.ts:42`

Explain the triggering scenario and impact in one compact paragraph.

Suggested direction: concrete correction, without editing the file.
```

A standards finding keeps the same shape, but names the rule or smell in place of
the triggering scenario:

```markdown
### [P2] Short imperative title

`path/to/file.ts:42` — possible Duplicated Code (judgement call)

Quote the hunk and state which documented rule it breaches, or why the smell
applies here.

Suggested direction: concrete refactor, without editing the file.
```

Then include:

- **Range reviewed:** exact scope or fixed-point command.
- **Spec fidelity:** pass, findings above, or not assessed.
- **Summary:** count by priority, and separately by lens, so a clean correctness
  result stays visible behind a pile of standards notes.
- **Residual risk:** relevant tests not run, unavailable dependencies, or areas
  that could not be verified.

If there are no findings, say so plainly. Do not fabricate low-value comments to
fill a table, and do not claim the change is fully correct when residual risk
remains.

End the report with one line: `結論：可推送` or `結論：需修正`. Any P0–P2 finding
means 需修正.

## Report output

Return the report in the conversation. When the review is delegated (another
agent asked for it, or the requester asks for a file), also write it to
`<repo-root>/.claude/reviews/<range-slug>-<short-sha>.md`, for example
`.claude/reviews/pr-30-2f8bff96.md` or `.claude/reviews/staged-a1b2c3d.md`.
A re-review of the same range adds a `-r2`, `-r3` suffix instead of overwriting.

- Never write review files to the repository root or anywhere else.
- `.claude/reviews/` must be ignored by the user's global gitignore
  (`git config --global core.excludesfile`). If `git check-ignore -q
  .claude/reviews/x.md` fails, tell the requester to add `.claude/reviews/` to
  that file; do not edit the repository's own `.gitignore`.

## Pull request mode

Read [references/pr-review.md](references/pr-review.md) before any platform call
when the range is a pull request and the requester asks to post the review to it,
or to verify fixes and resolve its existing threads. A plain "review PR #n" is
reported in the conversation, then ends by asking whether to post it.

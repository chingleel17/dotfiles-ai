---
name: skill-creator
description: Create, edit, and evaluate reusable agent skills. Use when the user wants a new SKILL.md, wants to improve or debug an existing skill, needs progressive disclosure or bundled resources, wants realistic skill evals or before-and-after benchmarks, or needs a skill description optimized for reliable triggering.
---

# Skill creator

A skill makes a stochastic agent follow a predictable process. Optimize for the
same sound workflow across runs, not identical wording or output.

## Choose the branch

Pick the smallest branch that satisfies the request:

- **Create:** define intent, write the skill, and validate it.
- **Improve:** inspect the existing skill and observed failures, preserve its name,
  then make the smallest general improvement.
- **Evaluate:** compare behavior using realistic prompts and explicit success
  criteria.
- **Trigger:** tune only the frontmatter description against should-trigger and
  should-not-trigger examples.

Do not force a full benchmark when the user only wants a focused edit. Use a
comparative evaluation when the change is high-impact, its value is uncertain, or
the user asks for evidence that the revision is better.

## Core workflow

### 1. Capture the contract

Extract what is already known from the conversation and existing files before
asking questions. Establish:

1. What capability the skill provides.
2. Which distinct user intents should invoke it.
3. Inputs, outputs, tools, dependencies, and side effects.
4. Success criteria and important failure modes.
5. Whether the workflow is objectively testable.

Ask only about missing choices that would materially change the result. For an
existing skill, inspect its full `SKILL.md` and every reference needed by the path
you will edit.

**Completion criterion:** you can state the skill's contract and unresolved product
decisions; no critical behavior is being guessed silently.

### 2. Research and baseline

Inspect neighboring skills, repository instructions, available tools, and relevant
primary documentation. Preserve existing user changes. Before a comparative
improvement, snapshot the original skill or use version control as the named
baseline.

Separate observed problems from proposed solutions. A long skill is not
necessarily bad; duplication, hidden branch requirements, vague completion gates,
and stale instructions are the defects to solve.

**Completion criterion:** every proposed change traces to the contract, an observed
failure, or a cited constraint.

### 3. Design invocation

The frontmatter requires `name` and `description`:

- Keep `name` stable for an existing skill; use lowercase kebab-case for a new one.
- Front-load what the skill does in `description`, then name each genuinely distinct
  trigger branch once.
- Remove synonym lists that repeat the same intent and identity already obvious
  from the body.
- Keep the description model-facing when autonomous invocation is useful. If the
  target platform supports `disable-model-invocation: true`, use it only for a
  deliberately user-invoked skill whose description can be a human-facing summary.
- Add `compatibility` only for real environment or dependency constraints.

Treat every description word as always-loaded context. Optimize it after behavior
is sound, not before.

**Completion criterion:** positive prompts have a clear trigger branch and adjacent
near-misses have a reason not to invoke the skill.

### 4. Build the information hierarchy

Place information according to when it is needed:

1. **SKILL.md steps:** the ordered path every run needs.
2. **SKILL.md reference:** compact rules consulted by every branch.
3. **External references:** branch-specific or detailed material loaded through an
   explicit context pointer.
4. **Scripts:** deterministic, repeated, or mechanically verifiable work.
5. **Assets:** templates and files copied into outputs.

Inline what every branch needs. Move branch-only detail to a clearly named file and
write the pointer as an instruction: say when to read it and what decision it
supports. Keep each concept's rule and caveats together in one source of truth.

Suggested shape:

```text
skill-name/
├── SKILL.md
├── scripts/
├── references/
├── assets/
└── evals/evals.json
```

A `SKILL.md` approaching 500 lines is a prompt to inspect for sprawl, not an
automatic failure. Split by branch or sequence only when the separation reduces
context load or prevents later steps from causing premature completion.

**Completion criterion:** every resource has one owner, every pointer has a loading
condition, and no branch must load unrelated detail.

### 5. Write for execution

Use direct, positive, imperative instructions. Explain why a non-obvious constraint
matters so the agent can generalize rather than imitate examples mechanically.

For every ordered step, define a checkable completion criterion. Prefer exhaustive
criteria such as "every changed hunk assessed" over activity statements such as
"review the diff." Use exact templates only when downstream tooling or the user's
contract requires exact fields.

Add examples only where they disambiguate behavior. Convert repeated operations
into scripts and validate their inputs, exits, and failure messages. For skills
that use private IDs, URLs, or secrets, read a gitignored local config first and
commit only an example template.

**Completion criterion:** another capable agent can tell when each step is done and
what to do when required input is missing.

### 6. Validate at the right depth

Always run structural validation:

```bash
python agents/skills/skill-creator/scripts/quick_validate.py <skill-directory>
```

Also verify linked paths, script syntax, sample commands, and repository-specific
tests. For objective workflows, create 2-3 realistic eval prompts with expected
behavior in `evals/evals.json`.

Use a smoke evaluation by default. For rigorous before-and-after evaluation,
benchmarking, grading, or the review viewer, read
[`references/evaluation-workflow.md`](references/evaluation-workflow.md) and follow
its full sequence without skipping its evidence-capture steps.

**Completion criterion:** validation results are recorded, failures are resolved or
reported, and untested behavior is named as residual risk.

### 7. Prune and iterate

Review the draft with these failure modes:

- **Premature completion:** sharpen the completion criterion before splitting.
- **Duplication:** keep one authoritative statement and point to it.
- **Sediment:** remove stale layers that no longer affect behavior.
- **Sprawl:** disclose branch-specific detail or split a genuinely independent
  sequence.
- **No-op:** remove instructions the agent already follows by default.
- **Negation:** state the desired behavior; keep prohibitions for hard guardrails.
- **Overfitting:** generalize from eval failures rather than encoding one prompt.

Read execution transcripts when available, not only final outputs. Repeated helper
work across runs is evidence that the skill should bundle a script or template.

**Completion criterion:** each remaining sentence changes behavior, supplies needed
reference, or protects a real boundary.

### 8. Optimize triggering and package

Once the workflow is stable, use
[`references/description-optimization.md`](references/description-optimization.md)
when the user requests trigger tuning or when false positives/negatives are an
observed problem.

Package only after validation:

```bash
python -m scripts.package_skill <skill-directory>
```

Run the command from the `skill-creator` directory or adjust the module path for the
current environment. Preserve the original skill name when updating an existing
skill.

**Completion criterion:** the delivered skill validates, retains the intended name,
and the handoff reports changed files, checks run, and remaining risks.

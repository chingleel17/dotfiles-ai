# Comparative evaluation workflow

Read this file when a user asks for benchmarks, before-and-after proof, repeated
evals, formal grading, or a human review viewer. For a focused edit, use the smoke
validation in `SKILL.md` instead.

## 1. Define discriminating evals

Create 2-3 realistic prompts that exercise different branches and likely failure
modes. Save them in `<skill>/evals/evals.json`; consult [`schemas.md`](schemas.md) for exact
fields. Each eval needs a concrete expected result. Add only objectively verifiable
expectations; leave subjective quality to human review.

A useful expectation distinguishes the improved skill from the baseline. Reject
checks that both versions pass trivially, such as only asserting that an output file
exists.

**Gate:** the eval set covers the contract without encoding implementation details
that are not user requirements.

## 2. Preserve the baseline

For a new skill, the baseline is no skill. For an existing skill, snapshot the
original before editing and use that snapshot consistently for the comparison.
Never compare the new version against a silently changing baseline.

Create a sibling workspace named `<skill-name>-workspace/` and organize results as:

```text
iteration-1/
└── <descriptive-eval-name>/
    ├── eval_metadata.json
    ├── with_skill/
    │   ├── outputs/
    │   └── timing.json
    └── old_skill/ or without_skill/
        ├── outputs/
        └── timing.json
```

Use descriptive eval directory names. Store the prompt and expectations in each
`eval_metadata.json` so an iteration is self-contained.

**Gate:** every run identifies the exact skill version and prompt used.

## 3. Run matched pairs

When the environment and user authorization allow agent delegation, launch the
with-skill and baseline runs as matched pairs in the same batch. Give each runner
only its assigned skill version, prompt, inputs, output directory, and required
artifacts. Parallel isolation prevents one version's reasoning from contaminating
the other.

When delegation is unavailable, run the cases sequentially and disclose that the
comparison is less independent. In environments without a meaningful baseline,
perform qualitative smoke evaluation instead of fabricating quantitative rigor.

Capture `total_tokens`, `duration_ms`, and wall time immediately when each run
finishes; save them to `timing.json`. These notification values may not be
recoverable later.

**Gate:** every eval has a completed improved and baseline run, or an explicit
reason the baseline was omitted.

## 4. Grade with evidence

Use programmatic checks for machine-verifiable expectations. Otherwise grade each
expectation against the artifacts and transcript, following `agents/grader.md`.
Save `grading.json` with the exact fields required by `schemas.md`:

```json
{
  "expectations": [
    {"text": "...", "passed": true, "evidence": "..."}
  ]
}
```

Evidence must point to an observable artifact or transcript step. A plausible claim
is not evidence.

**Gate:** every expectation has a pass/fail result and inspectable evidence.

## 5. Aggregate and analyze

From the `skill-creator` directory, run:

```bash
python -m scripts.aggregate_benchmark <workspace>/iteration-N --skill-name <name>
```

Inspect `benchmark.json` and `benchmark.md`. Then read `agents/analyzer.md` and look
for:

- expectations that both versions always pass;
- flaky or high-variance evals;
- correctness gains that cost disproportionate time or tokens;
- one branch improving while another regresses;
- transcript evidence of wasted work or repeated helpers.

Report uncertainty. A tiny test set supports direction, not a universal claim.

**Gate:** the analysis explains both aggregate deltas and important per-eval
exceptions.

## 6. Generate human review

Use the bundled viewer rather than custom HTML:

```bash
python eval-viewer/generate_review.py \
  <workspace>/iteration-N \
  --skill-name "<name>" \
  --benchmark <workspace>/iteration-N/benchmark.json
```

For a headless environment, add `--static <output-path>`. For iteration 2 and later,
add `--previous-workspace <workspace>/iteration-(N-1)`. Ask the user to review both
the outputs and benchmark, then read the exported `feedback.json`.

**Gate:** user feedback is captured, or the user explicitly declines human review.

## 7. Improve without overfitting

Revise the skill based on recurring causes in transcripts, failed expectations, and
human feedback. Prefer sharper completion criteria, better context pointers, or a
reusable script over prompt-specific clauses. Rerun the same matched evals in a new
iteration, changing the eval set only when the contract changed or an eval proved
invalid.

Stop when the user is satisfied, feedback is empty, or further iterations produce
no meaningful gain. Preserve the best validated version rather than automatically
keeping the newest one.

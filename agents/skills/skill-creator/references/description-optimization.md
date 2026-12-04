# Description optimization

Read this file only after skill behavior is stable and the user wants more reliable
invocation or observed prompts are triggering incorrectly.

## 1. Build a trigger eval set

Create about 20 realistic queries split between should-trigger and
should-not-trigger. Favor difficult boundaries:

- Positive cases cover each distinct trigger branch, formal and casual phrasing,
  typos, implicit intent, and competition with adjacent skills.
- Negative cases are near-misses that share vocabulary but require a different
  capability.
- Prompts include enough real context that using a specialized skill would be
  reasonable; one-line toy prompts are weak invocation tests.

Save:

```json
[
  {"query": "realistic user prompt", "should_trigger": true},
  {"query": "adjacent near-miss", "should_trigger": false}
]
```

**Gate:** every description branch has positive coverage and at least one credible
near-miss.

## 2. Review the eval set

Use `assets/eval_review.html` when interactive review is available. Replace its eval
data, skill name, and description placeholders, then let the user edit labels and
export the final JSON. If an interactive browser is unavailable, show a compact
review in conversation.

Bad labels optimize the description toward the wrong behavior, so obtain user
review for ambiguous boundary cases.

## 3. Optimize without overfitting

When the required CLI and model are available, run from the `skill-creator`
directory:

```bash
python -m scripts.run_loop \
  --eval-set <trigger-eval.json> \
  --skill-path <skill-path> \
  --model <session-model-id> \
  --max-iterations 5 \
  --verbose
```

The loop uses a held-out test split and repeated trials. If the runtime is
unavailable, revise manually and report that no automated trigger score was run.
Never invent a model ID or claim a score without executing the eval.

Prefer the shortest description that preserves held-out accuracy:

- front-load the capability's leading phrase;
- include each distinct trigger branch once;
- remove repeated synonyms and body-level identity;
- avoid broad keywords that capture adjacent tasks.

## 4. Apply and report

Apply the best held-out description, not merely the final iteration. Show the
before and after text, train and held-out scores when available, false positive and
false negative examples, and any unresolved boundary.

**Gate:** the final description improves or preserves held-out behavior and stays
within the target platform's frontmatter limits.

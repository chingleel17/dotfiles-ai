---
name: openspec-readiness-review
description: Review and complete an OpenSpec change until it is safe to apply. Use whenever the user asks to review an OpenSpec change, check whether a proposal/design/spec/tasks set is complete, find missing decisions or ambiguities, prepare a change for implementation, or says a change should be apply-ready. Read the full change, proactively resolve gaps that can be inferred from existing requirements, and only ask the user about genuinely new product decisions that cannot be derived safely.
compatibility: Requires the openspec CLI and a repository with an openspec directory.
---

# OpenSpec Readiness Review

Turn an existing OpenSpec change into an implementation-ready contract. This is a planning and specification workflow: do not implement application code.

## Input

Accept a change name from the user. If none is given, run `openspec list --json`; when exactly one active change exists, use it. Otherwise ask the user to select the change.

If the user names a registered OpenSpec store, run `openspec store list --json` and pass the resolved `--store` value to every OpenSpec command that accepts it.

## Workflow

1. Run `openspec status --change "<name>" --json` and use its resolved artifact paths. Read the proposal, design, tasks, and every delta spec.
2. Run `openspec validate "<name>" --strict` before editing. Record validation failures as findings to fix.
3. Review the change as one system, not as isolated documents. Check these areas:
   - Scope, non-goals, rollout, migration, rollback, and removal paths.
   - Conflicting statements between proposal, design, delta specs, and tasks.
   - API contracts: caller identity, authorization, request and response fields, errors, idempotency, pagination or batching, retry behavior, and version compatibility.
   - State machines: creation, ownership, transitions, terminal states, cancellation, timeout, recovery, concurrency, and observability.
   - Data lifecycle: ownership, storage location, retention, migration, cleanup, security, and secrets.
   - Client or worker lifecycle: startup, restart, offline behavior, local persistence, updates, process locking, and failures.
   - User-visible behavior: permissions, configuration authority, notifications, localization, accessibility where relevant, and clear recovery actions.
   - Deployment and operations: artifacts, compatibility, release/rollback, monitoring, rate limits, quotas, and test coverage.
4. Classify every finding:
   - **Inferable**: existing change goals, conventions, or a least-risk design clearly determine the answer. Apply the smallest coherent decision across design, specs, and tasks without asking.
   - **Decision required**: multiple valid choices materially change user experience, cost, security policy, external integration, legal/compliance, or operational ownership. Do not guess. Present concise options with a recommended default and explain the trade-off.
   - **Implementation detail**: leave to implementation unless it changes a public contract or acceptance criterion.
5. For inferable findings, update every affected artifact in the same pass:
   - Record architectural choices in `design.md`.
   - Add or modify requirement scenarios in the appropriate delta specs.
   - Align `proposal.md` when scope or impact changes.
   - Add ordered, testable tasks in `tasks.md`.
   - Preserve existing behavior unless the change explicitly replaces it.
6. If decisions are required, stop before edits that depend on them. Report the findings first and ask grouped questions using short options. Once the user decides, continue autonomously.
7. After all edits, run `openspec validate "<name>" --strict` and `git diff --check`. Fix all validation and whitespace failures.
8. Re-read changed sections and perform a final contradiction check. Do not claim readiness while an unresolved functional open question remains.

## Decision Principles

Prefer the smallest secure, observable, and reversible design that satisfies the stated goal.

Make a decision without asking only when it follows directly from an existing requirement or is necessary to prevent a correctness or security defect. Examples include requiring authorization for a claimed job, using atomic writes for a stated all-or-nothing batch, or preventing duplicate process access to an explicitly single persistent profile.

Ask when the choice sets a product policy. Examples include notification recipients, cloud provider selection, billing behavior, retention periods, user-facing defaults with material cost, or whether a legacy path remains available.

## Required Output

Use this structure:

## Readiness

State one of:
- `Apply-ready`: strict validation passes and no unresolved functional decisions remain.
- `Needs decisions`: list only decisions the user must make.
- `Blocked`: identify the external dependency or missing artifact.

## Changes Made

List the decisions and artifacts updated. If nothing was edited, say so.

## Verification

Report the exact OpenSpec validation command and result. Mention any check not run.

## Guardrails

- Never implement application code in this workflow.
- Never silently resolve a non-inferable product decision.
- Do not create broad redesigns or unrelated refactors.
- Do not overwrite user changes; work with the current artifact contents.
- Keep all OpenSpec prose in Traditional Chinese when the project convention requires it.

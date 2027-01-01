---
title: "The Agentic Development Process: From Ad-Hoc Prompts to Repeatable Engineering"
pubDatetime: 2027-01-01T17:00:00-03:00
draft: true
tags:
  - AI
  - Architecture
  - Systems
description: "How the agentic framework structures AI coding with progressive commitment, live-code spec validation, role-based review, and an embedded vector slidecast."
---

AI coding agents generate code quickly, yet unstructured sessions fail in predictable ways: editing files before scope aligns, losing decisions across context resets, thrashing in speculative fix loops, or running shallow single-pass self-reviews.

To turn AI-assisted coding into a repeatable engineering workflow, I built the `agentic/` framework. Below is an interactive pure-vector walkthrough of the lifecycle (switch between English, Russian, and Spanish, and toggle light/dark site themes seamlessly).

### Variant A: Typst SVG (outlined vector paths, ~3.4 MB / ~953 KB gzip)

![The Agentic Development Process — Typst SVG (outlined paths)](slidecast:agentic-process)

### Variant B: HTML + inline SVG (native web fonts + CSS `cqw`, ~172 KB / ~25 KB gzip)

![The Agentic Development Process — HTML + inline SVG (native web fonts)](slidecast:agentic-process-html)

## Three Core Pillars

The framework rests on three deliberate rules:

1. **Progressive commitment.** Explore cheaply in a high-level `Sketch`, lock down one slice in a `Proposal`, audit every claim against live code during `Validation` (stamping a body SHA256 fingerprint), and only then write code.
2. **Externalized state.** Untracked local plans in `project/PLAN_*.md` keep Git history clean while preserving task specifications, decision logs, and baseline constraints so resumed sessions pick up right where work paused.
3. **Hard guardrails.** Mandatory Testing Triad coverage (Happy Path, Edge Cases, Negative Cases), tiered verification gates (`Fast` → `Dependency` → `Final`), a circuit breaker after 2 failed fix attempts, and multi-pass role-based code review.

## Right-Sized Rigor Without Ceremony

Small fixes do not pay the overhead of a full architecture lifecycle. Typos, doc edits, and localized fixes of at most 10 lines run through the **Trivial Path** (confirm, regression test, Fast gate, single commit), while a **Risk Override** automatically promotes any change touching security, public APIs, schemas, concurrency, or infrastructure to a full **Standard** plan.

## One-Command Setup

Onboarding any repository takes a single idempotent command:

```bash
just -f agentic/Justfile bootstrap --init-notes
```

It links `AGENTS.md`, registers all client skills, and scaffolds `docs/NOTES.md` for project-specific build and test overrides without modifying generic workflows inside `agentic/`.

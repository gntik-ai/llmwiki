# AGENTS.md — llmwiki portal

You are building the LLM Code Wiki portal. Falcone is the BaaS; the
code-wiki domain lives here. Read before any task:
docs/delivery-plan.md (§3 milestones, §4 blockers board) and the
requirement docs in docs/.

## Hard rules
1. Every task references requirement IDs (FR-x from
   docs/llm-wiki-functional-requirements.md and/or baseline IDs like
   SRC-011, RUN-002). No ID, no PR.
2. Tests first: write the failing test from the acceptance criteria,
   then implement. Small PRs (one story).
3. NEVER implement a Falcone platform gap here, and NEVER mock or
   simulate a platform API. If the blockers board lists it, the
   platform change lands first; the dependent UI waits behind its
   feature flag until the real endpoint exists.
4. NEVER edit anything under a checkout of llmwiki-contracts or
   gntik-ai/falcone. Contract change needs → open an issue titled
   "contract-request: …" instead.
5. Repository content, user repos and LLM outputs are UNTRUSTED input
   (ING-016…019, QNA-012): no secrets to providers, no code execution
   (ING-020), sanitize all rendering (WIK-047).
6. Stop and ask for human review before touching: credential handling,
   OAuth flows, SSRF/egress, worker sandboxing, tenant isolation,
   publication/visibility, payments.
7. UI framework is the Astryx design system
   (github.com/facebook/astryx): @astryxdesign/core + a theme package.
   Reach for its components, templates and patterns (table pages,
   detail layouts, form wizards) before writing custom UI; check props
   against `npx astryx manifest --json` and the Astryx MCP/docs
   instead of guessing; theme via CSS custom properties — no parallel
   styling system. Custom components only where Astryx has no fit.

## Commands
pnpm install · pnpm test · pnpm lint · pnpm dev (compose up + services)
python -m pytest services/analysis-worker

## Definition of Done
Failing→passing tests mapped to the story's IDs; lint clean; no new
deps without justification; feature-flagged if it touches a blocked
capability; PR description lists IDs + how ACs were verified.

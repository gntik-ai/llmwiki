# Portal Track — Getting Started from Zero

v0.1 · 2026-08-04 · Executes §3 of `delivery-plan.md` (Track P) · Companions: `llm-wiki-functional-requirements.md` v0.5 · baseline v1.0 docs

## 0. What "portal first" means

The portal builds **only against the real Falcone** on the shared cluster — no mocks, ever (decided 2026-08-05). Two consequences drive the whole setup:

1. **Missing capabilities land in the platform first.** When something on the blockers board doesn't exist yet, Track F ships the OpenSpec change before the portal feature completes — the portal never simulates a platform API and never implements the gap app-side. UI that depends on a pending capability is built behind a feature flag and lights up when the real endpoint is live. Consequence: **FAL-001/FAL-002 are on the portal's critical path.**
2. **M1 runs on today's platform.** Falcone already has a working per-workspace LLM provider (OpenAI-compatible, streaming, `llm.complete` Flow activity). You configure it the current way — one provider per workspace, operator-mounted key (you are this server's operator) — and both the model selector and the generation pipeline use that *existing* capability. Full self-service Settings ▸ Models (multi-connection, own keys) completes when FAL-001/002 land.

The blockers board (`delivery-plan.md` §4) is your traffic light: anything listed there waits, flagged, for its real platform endpoint.

## 1. Prerequisites (your machine)

- git + GitHub access to the `gntik-ai` org.
- Node LTS + pnpm; Python 3.12 (analysis worker); Docker; kubectl + helm pointed at the shared Kubernetes cluster (default context) where Falcone runs in its own namespace — kind is not used.
- **Codex CLI**: `npm install -g @openai/codex`, sign in with your ChatGPT account (Sol requires Plus/Pro/Business/Enterprise) or an API key. Set the model once in `~/.codex/config.toml` → `model = "gpt-5.6-sol"`, or select it in-session. Use the approval mode that asks before running commands; do not use full-auto on this codebase for now.
- A dev API key for one OpenAI-compatible provider (for M1 generation through Falcone's existing LLM executor).

## 2. Day-0 decisions

Create `docs/DECISIONS.md` (template §4.3) and record what M1 needs. Proposed defaults so you can start today — override at will:

- **D6 (parsing languages):** structural parsing via tree-sitter for TypeScript/JavaScript and Python at launch; everything else uses the bounded text fallback (ANL-004).
- **D8 (workspace mapping):** one Falcone workspace per product workspace; every user gets a personal workspace (ORG-001).
- D1–D5, D7, D9 stay open — none of them blocks M1–M3.

## 3. The workspace: three folders (two repos to create + the falcone checkout)

| Folder | Purpose | Codex may edit? |
|---|---|---|
| `gntik-ai/llmwiki` | Portal monorepo (all product services + frontend) | Yes — this is its home |
| `gntik-ai/llmwiki-contracts` | Versioned OpenAPI + event schemas; the v0-DRAFT specs are design input for Track F's OpenSpec changes | **No** (you edit; Track F owns the falcone-ai specs) |
| `gntik-ai/falcone` | The platform itself, cloned as a sibling — the portal runs against its **real deployment** on the shared cluster; Claude Code (Track F) develops it | **No** (Claude Code's home) |

From-zero recommendation: **monorepo** for the portal (one person, two agents later), keeping the §14 service boundaries as folders so a future split is mechanical:

```
llmwiki/
  AGENTS.md
  docs/                    ← copy the 5 project documents here (see §4.1)
  contracts-lock.txt       ← pinned version of llmwiki-contracts in use
  apps/frontend/           ← React + TypeScript + Astryx design system (github.com/facebook/astryx)
  services/wiki-api/
  services/repo-connector/
  services/analysis-orchestrator/
  services/analysis-worker/
  services/wiki-renderer/
  services/search-chat/
  packages/shared/         ← types generated from contracts, error taxonomy (ERR-001)
  infra/                   ← docker-compose for local deps, cluster manifests, CI
```

## 4. Seed files

### 4.1 `docs/` — the agent's source of truth

Copy in, verbatim:

1. `LLM_CODE_WIKI_FUNCTIONAL_REQUIREMENTS.md` (baseline v1.0 — the requirement inventory)
2. `FALCONE_GAP_ANALYSIS_FOR_LLM_CODE_WIKI.md` (v1.0 — architecture §14, queue design §7, boundaries §18)
3. `llm-wiki-functional-requirements.md` (v0.5 — decided v1 scope)
4. `falcone-gap-analysis.md` (v0.5 — reconciliation)
5. `delivery-plan.md` (v0.1 — milestones, blockers board)

### 4.2 `AGENTS.md` (root of `llmwiki`) — template

```markdown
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
```

### 4.3 `docs/DECISIONS.md` — skeleton

```markdown
# Product decisions (owner-approved)
| ID | Decision | Status | Value |
|----|----------|--------|-------|
| D1 | Free-plan limits | OPEN | proposal: 1 concurrent run |
| D2 | $1 per month USD? | OPEN | proposal: yes |
| D3 | Payment provider | OPEN | proposal: Stripe |
| D4 | Billing anchor | OPEN | proposal: per workspace |
| D5 | Launch batch providers | OPEN | proposal: OpenAI + Anthropic |
| D6 | Parsing languages | ASSUMED | TS/JS + Python (tree-sitter) |
| D7 | Retention defaults | OPEN | |
| D8 | Workspace mapping | ASSUMED | 1 Falcone WS per product WS |
| D9 | Public snippets default | OPEN | |
Agents: ASSUMED values may be built against but must stay isolated
behind config so a reversal is cheap.
```

### 4.4 `llmwiki-contracts` layout

```
openapi/
  falcone-ai/provider-connections.v0-DRAFT.yaml   ← FAL-001 shape (you draft, Track F supersedes)
  falcone-ai/provider-credentials.v0-DRAFT.yaml   ← FAL-002 shape
  portal/wiki-api.v0.yaml                          ← the portal's own API (grows per milestone)
events/
CHANGELOG.md      ← every version bump; deprecation window per EXP-030
```

DRAFT specs are **design input only** for the corresponding Falcone OpenSpec change (the consumer's expectation, written by you). They are never served, mocked or consumed at runtime; portal code consumes only real Falcone endpoints through the generated client in `packages/shared`.

## 5. Environment

### 5.1 Falcone on the shared cluster

Falcone already runs on the team's Kubernetes cluster (the current default kubectl context) in its own namespace — nothing to install locally. Then, once: create the dev tenant, your personal workspace (per D8), configure the Keycloak realm with password login + Google/GitHub/GitLab identity providers (FR-AUTH-03 — this is Keycloak configuration, not portal code; console create/edit of IdPs is deferred in Falcone, so configure via Keycloak admin), and register the portal as an OIDC client.

### 5.2 Existing LLM provider (for M1 generation)

Configure the current per-workspace LLM provider the way Falcone supports today (endpoint + allow-listed models + operator-mounted dev key). The pipeline calls `llm.complete`/the executor as-is. Mark this in code as `falcone-llm-current` so the swap to `provider_connections` (FAL-001) is a single adapter change.

### 5.3 No-mock policy in practice

There is no mock server. `packages/shared` holds one typed client for the real Falcone surfaces the portal uses today (OIDC/session, document API, object storage, Flows + SSE, the current LLM-provider read API and `llm.complete`). A capability on the blockers board gets its client module only when its real contract lands in `llmwiki-contracts`; until then the dependent UI stays behind its feature flag (`ff_models_settings` hides the self-service credential screens).

## 6. Operating loop with Codex

Per story, one session:

1. Open `codex` at the repo root (model `gpt-5.6-sol`, approval mode with confirmation).
2. Paste the story using this prompt template:

```
Story S<k> — <title>
IDs: <FR-x; baseline IDs>
Read first: AGENTS.md; docs/delivery-plan.md §3-§4; the referenced
requirements in docs/.
Acceptance criteria: <copy the requirement text lines>
Constraints: tests first; no edits outside <folders>; blocked
capabilities per the board stay flagged off (never simulated); stop for review if a
sensitive area (AGENTS.md rule 6) is touched.
Deliver: plan → failing tests → implementation → run tests → summary
with IDs and how each AC is verified.
```

3. Review the diff yourself with this checklist: IDs present · tests actually assert the ACs · no secrets/keys in code or logs · no contracts edits · no platform-gap logic · flags used where the board says so.
4. Merge; update the story board; next story.

Keep stories small (half-day of agent work). If Codex proposes touching a sensitive area, that PR waits for your explicit line-by-line review.

## 7. M1 backlog — "first wiki from a public repo" (gate: AC-001 + AC-004)

| # | Story | IDs | Notes |
|---|---|---|---|
| S0 | Monorepo scaffold + CI (lint/test per package) + compose | — | includes packages/shared error taxonomy stub (ERR-001); frontend bootstrapped with Astryx (`@astryxdesign/core` + `@astryxdesign/theme-neutral` + CLI dev dep) and its MCP server registered in the Codex config |
| S1 | packages/shared: typed client for the real Falcone surfaces used in M1 (OIDC, document API, object storage, Flows + SSE, current LLM-provider read, `llm.complete`) + contracts-lock wiring | — | the v0-DRAFT specs stay in llmwiki-contracts as Track F design input; nothing is mocked |
| S2 | OIDC login vs Keycloak: password + Google/GitHub/GitLab, session handling, logout | FR-AUTH-01/03/07; AUTH-001/005/006/009/010/024/025 | brokering is realm config (§5.1); portal does the OIDC client + session |
| S3 | Settings ▸ Models v1 against the real current API: show the workspace's configured provider and its allow-listed models, pick default; self-service add-connection/key screens built but hidden behind `ff_models_settings` | FR-PROV-01/06 (read path); MOD-009/011 | full FR-PROV-03/04/05 scope unblocks when Track F lands FAL-001/002 |
| S4 | Project create/list/detail (draft state, explicit start, status filters) | FR-PROJ-01/02/03; PRJ-002/017/018/021/022 | model selector reads the mock; model selector reads the real provider's allow-list; empty ⇒ no selectable model (ONB-011/MOD-009) |
| S5 | Public repo validation: URL normalization, metadata, ref selection, SSRF guard, size assessment | FR-REPO-01/03/04/08; SRC-002/009/011/012/021/024/031 | |
| S6 | Run entity + state machine on Falcone Flows; enqueue = start Flow (no admission layer yet) | FR-RUN-02; RUN-001/002/003/025 | "queued" shown without rank (board: FAL-008) |
| S7 | Acquisition worker: shallow clone public repo → immutable snapshot + manifest, default exclusions, secret scan + redaction, no-exec, path/symlink safety | FR-REPO-05/06; ING-001…020 (subset); D6 | worker runs as a container job driven by a Flow activity |
| S8 | Analysis minimal: inventory, language detect, repo map, page plan; chunking | ANL-001/021/023/025/026 | tree-sitter TS/JS+Py; text fallback ANL-004 |
| S9 | Generation minimal via `falcone-llm-current`: overview + module pages + one architecture Mermaid, with citations pinned to SHA | FR-WIKI-01/02/04; WIK-005/017/018; DIA-002/011 | §5.2 wiring; context assembly minimal (ANL-022) |
| S10 | Wiki storage + atomic version pointer + progress over Flow SSE | FR-UPD-06 (subset); WIK-035; RUN-013/014 | one version, publish = pointer switch |
| S11 | Viewer: rendered (sanitized, Mermaid, highlight) + raw toggle + nav/TOC + citation links | FR-WIKI-03; WIK-001/002/003/024/047; UX-003/011 | |
| S12 | E2E acceptance: scripted AC-001 and AC-004 against the shared cluster — the M1 gate | AC-001, AC-004 | AC-004: workspace without validated model ⇒ action-required, no run |

Order is the dependency order; S1–S3 can run parallel to S5–S7 once S0 lands.

## 8. Explicitly out of M1

Private repos (M5, gated by PRD-001), real queue position (FAL-008), batch (M4), incremental updates (M3 — M1 regenerates fully), chat (M6), sharing (M7), organizations beyond your personal workspace (M8), billing (M9). If Codex drifts toward any of these, the answer is the blockers board.

## 9. When Track F starts

Per landed OpenSpec contract: supersede the DRAFT spec → pin the real version in `contracts-lock.txt` → generate the client module → flip the flag and finish the waiting UI. Track pending capabilities in `docs/platform-wait.md`.

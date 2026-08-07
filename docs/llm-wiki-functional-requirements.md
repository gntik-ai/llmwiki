# LLM Code Wiki Platform — Functional Requirements Specification

Working title: **RepoWiki** (placeholder) · Draft v0.5 · 2026-08-04

> **v0.2** — decisions applied: personal accounts only (no teams); "Ask this wiki", public share links and auto-update webhooks promoted to **Must** for v1.
> **v0.3** — social providers fixed (Google/GitHub/GitLab, no Microsoft/Apple); freemium plans added (Free with limits + single $1 Paid plan, max 2 concurrent runs); wiki output language user-selectable → Must.
> **v0.4** — reconciled with the owner's extended baseline `LLM_CODE_WIKI_FUNCTIONAL_REQUIREMENTS.md` v1.0 (~670 requirements). This document is now the **decided v1 scope layer** on top of that baseline: it adopts its key upgrades (GitHub App sources, content-safety pipeline, atomic publication + rollback, run state machine with provider-batch sub-state, batch policy `NEVER/AUTO/PREFER`, grounded chat), maps my FR families to baseline IDs, and records the conflicts between the baseline and the decisions taken in chat (§8).
> **v0.5** — organizations/workspaces/project roles restored to v1 (2026-08-04), resolving C1 in the baseline's favor (new §4.13 FR-ORG); provider connections and budgets re-scoped to workspace/organization; billing anchor (per user vs per workspace) opened as Q4.

## 1. Purpose

A web application that lets a registered user point at a git repository (GitHub, GitLab, or any standards-compatible git remote), select one of their own configured LLM providers, and generate a complete, browsable **LLM wiki** of the codebase. The canonical output is a **versioned wiki derived from a specific immutable repository snapshot** (commit SHA): markdown pages with diagrams, cross-linked and cited back to the exact source analysed. Built on **Falcone** as its Backend-as-a-Service, with the code-wiki domain implemented as product services on top (see `falcone-gap-analysis.md`).

## 2. Actors (v1)

| Actor | Description |
|---|---|
| Visitor | Unauthenticated; landing/legal pages and published public wikis only |
| User | Registered account with a personal workspace; can create/join organizations; owns or collaborates on projects |
| Project viewer / editor / maintainer | Project-scoped roles per baseline PER-003…005 |
| Workspace administrator | Manages members, projects, connections, budgets and policies (PER-006) |
| Admin | Platform administrator: plans, limits, users, global queue, provider kill-switches (PER-011) |
| System | Admission queue + generation pipeline (Falcone Flows and product workers) |

With organizations restored to v1, the baseline personas PER-001…014 apply at their stated priorities (organization owner, billing admin, auditor, service accounts and support operator are P1 there — note the small tension that organization *creation* is P0/ORG-002 while the owner persona is tagged P1; align in the editorial pass).

## 3. Scope & assumptions

- **A1.** Multi-tenant on Falcone: every app user maps to a Falcone tenant identity with a **personal workspace** (baseline ORG-001); all domain records carry tenant/workspace scope.
- **A2.** BYOK: each user configures their own provider credentials; the service never resells tokens. Cost figures are informational — billing happens at the provider.
- **A3.** OAuth toward an LLM provider is offered only where that provider exposes an official delegated API-authorization flow; API keys remain the baseline (matches original req. 6, "if possible").
- **A4.** Read-only toward user repositories, and **repository code never executes by default** (clone hooks, scripts, builds disabled; baseline ING-020). v1 has no write-back (doc PRs).
- **A5.** Generation is asynchronous; batch mode may take up to the provider's batch window (typically up to 24 h) and is disclosed as such.
- **A6.** Organizations are **in v1** (decided 2026-08-04, reversing the earlier personal-only decision): each user keeps a personal workspace, and organizations with multiple workspaces, invitations, membership and project-level roles follow baseline ORG/COL/PER at their stated priorities.
- **A7.** Monetization is freemium: Free plan with limits and a single Paid plan at $1 (assumed USD/month); the subscription covers the service, LLM usage stays BYOK.
- **A8.** Repository content is **untrusted input**: secret detection/redaction before any provider transmission, prompt-injection isolation, path/symlink safety (baseline ING-006…019).

## 4. Functional requirements

Priority (MoSCoW): **M** = Must (v1), **S** = Should, **C** = Could. `(O#)` marks the original 14. `(→ XXX-nnn)` points to the corresponding baseline requirement family for the full normative detail.

### 4.1 FR-AUTH — Accounts & authentication (→ AUTH, ONB)

| ID | P | Requirement |
|---|---|---|
| FR-AUTH-01 | M | (O1) Sign in with username (or verified email) + password (→ AUTH-001). |
| FR-AUTH-02 | M | Self-service registration with password policy and compromised-password check; email verified before the first run (→ AUTH-002, ONB-004). |
| FR-AUTH-03 | M | (O2) Social login via OAuth2/OIDC with exactly Google, GitHub and GitLab (decided; baseline AUTH-005 also lists Microsoft — see §8 C2). Only enabled providers appear on the sign-in screen (→ AUTH-006). |
| FR-AUTH-04 | M | Account linking with proof of control of both identities; duplicate-account protection when a social email matches an existing account (→ AUTH-007/008). |
| FR-AUTH-05 | M | Password reset (time-limited, single-use) and password change with re-authentication (→ AUTH-003/004). |
| FR-AUTH-06 | M | Brute-force protection on login/reset/verification without account-existence disclosure (→ AUTH-011). CSRF/state/PKCE/redirect validation on all OAuth flows (→ AUTH-024). |
| FR-AUTH-07 | M | Session management: list active sessions, revoke individually or all; secure logout (→ AUTH-009/010). |
| FR-AUTH-08 | S | Optional 2FA (TOTP; passkeys later) (→ AUTH-012). |
| FR-AUTH-09 | M | Profile: display name, avatar, preferred language, time zone, email change with re-verification (→ AUTH-018). |
| FR-AUTH-10 | M | Account deletion with impact preview; cascades to projects, runs, artifacts, indexes, conversations and stored credentials (→ AUTH-019, DAT-009/012). |
| FR-AUTH-11 | M | Login OAuth, repository-access authorization and LLM-provider credentials are three separate authorizations, never conflated (→ AUTH-020, SRC-007). |

### 4.2 FR-PROV — LLM & embedding providers (Settings ▸ Models) (→ MOD)

| ID | P | Requirement |
|---|---|---|
| FR-PROV-01 | M | (O5) Settings ▸ Models manages **provider connections** as first-class objects; only models exposed by an active, validated connection appear anywhere else (project creation/edit, chat). No hard-coded public model list; an empty allow-list exposes nothing (→ MOD-001/009/011, ONB-011). |
| FR-PROV-02 | M | (O4) Multiple simultaneous connections per workspace, shareable at project/workspace/organization scope by explicit policy (→ MOD-018). Launch families: OpenAI, Anthropic, DeepSeek, Moonshot/Kimi; plus a generic OpenAI-compatible endpoint (custom base URL). **S:** Google Gemini, Mistral. Compatibility mode is clearly distinguished from a native adapter (→ MOD-006/007/008). |
| FR-PROV-03 | M | (O6) Credential types: write-only API key (baseline for all); OAuth only where the provider officially permits delegated API access, with server-side refresh; **S:** cloud identity (service account / workload identity) (→ MOD-003/004/005). |
| FR-PROV-04 | M | Credentials are write-only: stored in the platform secret store, never returned to browser or API; metadata only (label, last-4, timestamps); atomic replacement, deletion with impact preview (→ MOD-015/016/017). |
| FR-PROV-05 | M | "Test connection" distinguishes auth, endpoint, model-access, quota and policy errors; validation runs both at enqueue and immediately before provider use (→ MOD-014/044). |
| FR-PROV-06 | M | Per connection: explicit model allow-list, default model, live discovery where the provider API supports it, admin-maintained entries otherwise (→ MOD-010/011). |
| FR-PROV-07 | M | **Capability catalog** per model: context/output limits, structured output, tool use, streaming, batch, caching, deprecation, pricing reference, last-refresh time. Drives selector badges, batch eligibility and estimates (→ MOD-012/013, CST-016). |
| FR-PROV-08 | S | Workspace/organization budgets plus per-project/per-run cost caps; enforcement at admission and mid-run (→ CST-006…010). |
| FR-PROV-09 | M | No silent fallback: source is never routed to a different provider/region without explicit policy; model deprecation flips affected projects to action-required (→ MOD-028/030). |
| FR-PROV-10 | M | Embedding provider configurable independently; embedding index bound to provider/model/dimension/metric with re-index warning on incompatible change (→ MOD-035/036/037). |

### 4.3 FR-REPO — Repository sources & ingestion safety (→ SRC, ING)

| ID | P | Requirement |
|---|---|---|
| FR-REPO-01 | M | (O3, O4) Sources: GitHub, GitLab.com, self-managed GitLab, generic standards-compatible git over HTTPS; **S:** SSH with deploy key + pinned host key (→ SRC-001/006). Public repos connect by URL without credentials (→ SRC-002). |
| FR-REPO-02 | M | Private GitHub via **GitHub App installation** (repo-scoped, read-only, short-lived installation tokens) rather than broad PATs; private GitLab via OAuth/application integration; generic HTTPS via write-only token (→ SRC-003/004/005). Repository enumeration limited to what the installation/identity can access (→ SRC-008). |
| FR-REPO-03 | M | Validation before create/run: reachability, permission to read contents/refs, metadata (default branch, visibility, archived/fork state), size/file-count assessment against plan limits — with distinct actionable errors (→ SRC-009/010/031, ING-033). |
| FR-REPO-04 | M | Branch, tag or commit selection (default: default branch); every run resolves and pins the exact commit SHA (→ SRC-011/012, ING-001). |
| FR-REPO-05 | M | Monorepo roots + glob include/exclude on top of safe defaults (vendor/build/binary/minified excluded) and repository ignore rules (→ SRC-027/028, ING-008/009). |
| FR-REPO-06 | M | **Content safety:** secret detection and redaction before any provider transmission; redacted findings surfaced without becoming a secret-retrieval UI; prompt-injection isolation (repo text is data, never instructions); path/symlink traversal protection; binary and oversized files inventoried but not sent (→ ING-006/007/013/014/016…019). |
| FR-REPO-07 | M | Per-project inbound webhook (push, branch/rename/transfer events) with signature verification, dedup/coalescing and debounce; manual "Check for changes / Update wiki" always available (→ SRC-013/014/015, RUN-026/027). |
| FR-REPO-08 | M | SSRF/TLS protections for repo URLs and custom hosts; self-managed host allow-list is admin-managed (→ SRC-021/023/024/025). |
| FR-REPO-09 | S | Repository steering file (`.llmwiki.yml`): includes/excludes, notes, page plan, terminology, diagram preferences; validated, with defined precedence (security policy always wins) (→ ING-010/011/012). |
| FR-REPO-10 | M | Credential rotation without recreating projects; revocation puts projects into a clear "source access required" state while the last wiki remains per policy (→ SRC-018/019). |

### 4.4 FR-PROJ — Project lifecycle (→ PRJ)

| ID | P | Requirement |
|---|---|---|
| FR-PROJ-01 | M | (O3, O4) Create project: unique name (per workspace), repository connection/URL + ref, provider connection + model (FR-PROV-01), output language, options (roots/filters, diagram families, batch policy, audience/depth). Draft state allowed; **cost is never incurred without an explicit "start"** (→ PRJ-001…003/017/018). |
| FR-PROJ-02 | M | (O10) Project list with status filters — draft, action-required, pending, queued (position), running (stage), waiting-provider-batch, completed, failed, cancelled, stale, archived — searchable and sortable (→ PRJ-021/022/023, UX-002). |
| FR-PROJ-03 | M | Project detail: current wiki + version, run history (state, duration, tokens, cost), configuration summary, logs (redacted), update availability (→ PRJ-024, RUN-032/035). |
| FR-PROJ-04 | M | Edit settings; changes apply to the next run only; every run snapshots the effective configuration (project, prompts/templates, model, pricing version) (→ PRJ-019/020, MOD-024). |
| FR-PROJ-05 | M | (O12) Delete a queued run without deleting the project or its previous wiki; delete a pending (never-started) project instantly (→ PRJ-028). |
| FR-PROJ-06 | M | Delete any project with impact preview + typed confirmation: cancels active work, then retention-aware purge of snapshots, wiki, indexes, embeddings, conversations (→ PRJ-027, DAT-009). |
| FR-PROJ-07 | M | Stale and action-required statuses with the specific blocker (expired repo auth, invalid credential, removed model, exceeded budget, missing branch) (→ PRJ-032/033). |
| FR-PROJ-08 | C | Archive/restore; duplicate configuration without secrets or history (→ PRJ-025/026/029). |

### 4.5 FR-RUN — Queue, execution & batch (→ RUN, CST-013…025)

| ID | P | Requirement |
|---|---|---|
| FR-RUN-01 | M | (O7) Starting a run creates a durable run record and enters a **fair admission queue**; the UI shows approximate position / jobs-ahead in real time, with the disclaimer that position can change (fairness, cancellations, concurrency) (→ RUN-001/004/005/006, and admission-queue design in the gap analysis). |
| FR-RUN-02 | M | Run state machine (server-controlled, audited): `CREATED → VALIDATING → QUEUED → STARTING → RUNNING ↔ WAITING_PROVIDER_BATCH → SUCCEEDED \| PARTIALLY_SUCCEEDED \| FAILED \| CANCELLING → CANCELLED \| EXPIRED` (→ RUN-002/003). |
| FR-RUN-03 | M | Stage progress (validate, acquire, inventory, parse, plan, generate, diagrams, verify, index, render, publish) + live redacted log stream over realtime with polling fallback (→ RUN-013/014/015/032/033). |
| FR-RUN-04 | M | (O11) Cancel queued or running runs. Cancellation is best-effort for work already submitted externally: UI distinguishes "requested" vs "cancelled" and explains that completed provider work may still be billed; cancellable provider batches are cancelled (→ RUN-017…020, CST-023/024). |
| FR-RUN-05 | M | A cancelled/failed update never corrupts the published wiki; partial results are kept as an incomplete draft that can be discarded or resumed (→ RUN-021/031, SYN-011). |
| FR-RUN-06 | M | Retry from a safe checkpoint; automatic retries only for transient errors with bounded backoff; auth/policy/budget/validation errors fail fast (→ RUN-022/023/024). Idempotent start; worker-crash recovery via heartbeat/lease; run timeouts (→ RUN-025/028/029, ERR-007). |
| FR-RUN-07 | M | Fair scheduling with concurrency from the plan entitlement (FR-PLAN-02/03; per-user vs per-workspace anchor pending — §7 Q4) plus platform/provider limits; one tenant or huge run cannot starve others (→ RUN-008/009). |
| FR-RUN-08 | M | (O14) Batch policy per project/run: `NEVER / AUTO / PREFER` (optionally `REQUIRE`). Batch is used only when the provider+model support it (capability catalog) and the work is independent; **mixed execution** keeps planning synchronous while page/chunk/embedding work batches. Provider-batch sub-state, item↔output correlation, partial-failure retry, expiry handling and user-visible latency disclosure are required (→ CST-013…022, RUN-041/042). |
| FR-RUN-09 | M | Pre-run estimate as a range: files/tokens, embedding units, sync/batch mix, provider cost where pricing is known, expected batch window — before "start" (→ PRJ-015/016, CST-001/002/017). |
| FR-RUN-10 | M | Stable failure taxonomy (auth, source, policy, quota, budget, parser, provider, batch, storage, rendering, internal) mapped from normalized provider errors, with correlation IDs (→ ERR-001, MOD-041, UX-020). |
| FR-RUN-11 | M | Notifications in-app + email for queued/started/waiting-batch/action-required/completed/partial/failed/cancelled; **S:** signed outbound webhooks per project (→ NOT-001/002/008, EXP-022). |

### 4.6 FR-UPD — Incremental updates & versioning (→ SYN)

| ID | P | Requirement |
|---|---|---|
| FR-UPD-01 | M | (O13) "Update wiki" diffs the last published snapshot against the target commit (after commit-graph/ancestry validation) and re-processes only added/changed/renamed/deleted files — never the whole repo when a safe increment is provable (→ SYN-001…005). |
| FR-UPD-02 | M | Impact graph drives selective regeneration of affected pages, diagrams, citations and index entries; removed code removes or marks obsolete the claims it supported; renames preserve stable IDs and history where identity is confident (→ SYN-006…009, ANL-020). |
| FR-UPD-03 | M | Persistent per-project index (manifest hashes, symbols, chunks, embeddings) enables increments and cache reuse without cross-tenant leakage; deleted with the project (→ ANL-042/043). |
| FR-UPD-04 | M | Automatic **full-scan fallback** when increments are unsafe (force-push, incompatible baseline, changed roots, corrupt index, config changes requiring rebuild) — disclosed before start with a revised estimate; manual "force full rebuild" (→ SYN-012/013/014). |
| FR-UPD-05 | M | Webhook-driven updates for auto-sync projects use incremental mode with coalescing to the latest eligible commit (→ SYN-015/017). |
| FR-UPD-06 | M | Every successful run publishes an **atomic, immutable wiki version** pinned to its commit; history browsable; rollback republishes a prior complete version as a new pointer change without rewriting history (→ WIK-035, SYN-010/020/022/023). |
| FR-UPD-07 | M | Human edits survive updates via owned-section rules or explicit merge conflicts — never silent overwrite (→ SYN-024, WIK-040/041/042). |

### 4.7 FR-WIKI — Wiki content, quality & viewer (→ WIK, DIA, ANL, UX)

| ID | P | Requirement |
|---|---|---|
| FR-WIKI-01 | M | Generated structure adapts to the repo: overview, architecture, getting started, module/component pages, runtime flows, data model, API summary, configuration, testing, glossary — proportional to evidence (→ WIK-005…016). |
| FR-WIKI-02 | M | Diagrams as validated Mermaid: architecture/component and sequence at minimum; **S:** dependency, ER/schema, deployment, class. Diagram source viewable; render-failure fallback shows source, never a blank region; stale diagrams marked; human-edited diagrams never silently overwritten (→ DIA-001…003/011…018). |
| FR-WIKI-03 | M | (O9) Viewer: sanitized rendered markdown (Mermaid + syntax highlighting) with a raw-source toggle per page, hierarchical navigation, breadcrumbs, TOC; page state visible (generated / edited / mixed / stale / historical) (→ WIK-001/002/003/047, UX-003/007/011). |
| FR-WIKI-04 | M | **Source-grounded citations:** implementation claims cite exact file/line ranges pinned to the analysed commit (immutable links, optional "view current branch"); citation health checked before publication; evidence vs inference vs unknown clearly distinguished; no fabricated claims (→ WIK-017…022, ANL-028). |
| FR-WIKI-05 | M | Full-text search across the wiki; code/symbol search over the analysed snapshot; hybrid lexical + semantic retrieval, version-scoped (→ QNA-001…005, ANL-032/033/034). |
| FR-WIKI-06 | M | Export a wiki version as markdown zip (+ diagram sources, navigation, provenance metadata); **S:** static HTML export. Exports carry no secrets and respect authorization (→ EXP-001/002/005/006/007). |
| FR-WIKI-07 | M | Draft/candidate versions validated (citations, links, markdown, diagrams, required pages) before atomic promotion; coverage + quality report per run explaining documented / skipped / failed content (→ WIK-033…036, ANL-035). |
| FR-WIKI-08 | M | The user selects the wiki output language per project (default English) (→ PRJ-010). |
| FR-WIKI-09 | M | Page-level regeneration from the same snapshot with impact preview; human-authored custom pages never auto-overwritten (→ WIK-038/039/040). |
| FR-WIKI-10 | C | Content feedback ("inaccurate/stale" flags), open-questions page, documentation changelog (→ WIK-045/046/050). |

### 4.8 FR-CHAT — "Ask this wiki" (→ QNA) — v1 (decided)

| ID | P | Requirement |
|---|---|---|
| FR-CHAT-01 | M | Project chat answers from the selected wiki + source snapshot using a model the user configured (never an undeclared provider) (→ QNA-007/008). |
| FR-CHAT-02 | M | Hybrid retrieval with authorization enforced **before** content enters the prompt; answers cite wiki pages and source ranges; explicit "cannot be established from this snapshot" when evidence is missing (→ QNA-003/009/010/011/018). |
| FR-CHAT-03 | M | Retrieved repo/wiki content stays untrusted context (prompt-injection controls) (→ QNA-012). |
| FR-CHAT-04 | M | Streaming with cancel; if the source is ahead of the documented commit, the chat says so; chat usage metered separately from generation runs (→ QNA-014/015/016/023). |
| FR-CHAT-05 | S | Conversation history (retain/rename/delete), suggested questions, answer feedback (→ QNA-017/019/022). |

### 4.9 FR-SHARE — Sharing & publication (→ COL) — public links decided into v1

| ID | P | Requirement |
|---|---|---|
| FR-SHARE-01 | M | Wikis private by default; projects from private repos can never become public through an implicit change (→ COL-003). |
| FR-SHARE-02 | M | Read-only sharing via revocable unlisted tokenized link; making a wiki public/unlisted requires permission, impact preview and explicit confirmation, and is audited (decided v1; baseline lists unlisted links P1 and leaves public release open — see §8 C3) (→ COL-004/006). |
| FR-SHARE-03 | M | Public/source separation: a public wiki does not expose private source browsing, snippets beyond policy, embeddings or retrieval APIs (→ COL-005/018, UX-009). |
| FR-SHARE-04 | M | Named collaborators via project roles (see FR-ORG-05); **C:** opt-in public gallery. |

### 4.10 FR-COST — Usage & cost tracking (→ CST)

| ID | P | Requirement |
|---|---|---|
| FR-COST-01 | M | Usage ledger per provider request: tokens in/out (+cached where reported), mode (sync/batch), retry linkage, stage, run, project, model, provider request ID — aggregated per project/user/month (→ CST-003/029/030, MOD-034). |
| FR-COST-02 | M | Cost computed against versioned pricing snapshots with currency and effective date; when pricing is unknown, show units and label cost unavailable (never assume zero) (→ CST-004/005). |
| FR-COST-03 | M | Batch savings shown against the synchronous reference when a valid comparison exists (→ CST-025). Usage dashboard with BYOK disclaimer. |
| FR-COST-04 | S | Budget caps enforced at admission and mid-run with warning thresholds and notifications (→ CST-006…010, NOT-005). |

### 4.11 FR-PLAN — Plans & subscription (decided; baseline leaves monetization open — §8 C4)

| ID | P | Requirement |
|---|---|---|
| FR-PLAN-01 | M | Freemium with exactly two plans: **Free** and one **Paid** plan at $1 (assumed USD/month — confirm). Current plan visible in Settings; plan-gated capabilities/quotas ride the platform plan framework (→ ADM-003, CST-011). |
| FR-PLAN-02 | M | Free plan limits (proposed defaults: 1 concurrent run, stricter repo-size cap; values administered via FR-ADMIN-02). |
| FR-PLAN-03 | M | Paid plan entitlement: maximum **2 concurrent executions** per user. |
| FR-PLAN-04 | M | Self-service upgrade/cancel via a payment provider (e.g. Stripe): checkout, payment-method update, cancellation reverting to Free at period end. |
| FR-PLAN-05 | M | Entitlements enforced at admission: runs beyond plan concurrency wait in queue (never rejected); quota blocks show the causing resource (→ CST-012). |
| FR-PLAN-06 | M | Billing history and receipts visible to the user. |
| FR-PLAN-07 | S | Failed-payment retry/dunning, then automatic downgrade to Free with notification. |

### 4.12 FR-ADMIN — Administration, audit & data lifecycle (→ ADM, DAT, ERR)

| ID | P | Requirement |
|---|---|---|
| FR-ADMIN-01 | M | Admin console: users (suspend/delete), projects, queue operations (pause starts, drain, quarantine, force-cancel with reason + visible audit), provider/model/endpoint kill-switches (→ ADM-001/004/006, RUN-039/040). |
| FR-ADMIN-02 | M | Global settings: repo size limits, plan limit values, provider allow-list, default quotas, abuse controls (→ ADM-003/007). |
| FR-ADMIN-03 | M | Audit: immutable, redacted events covering auth, credentials, connections, runs, publications, visibility, exports, deletions and admin actions, with correlation IDs (→ ADM-009…012, ERR-017). |
| FR-ADMIN-04 | M | Tenant isolation on every read/write/index/cache/workflow; secrets write-only and never revealable by support/admin paths (→ DAT-004/005, ADM-022). |
| FR-ADMIN-05 | M | Deletion is real: project/account deletion purges snapshots, wiki, indexes, embeddings, conversations, exports after retention; purge monitored; deleted data does not reappear in lists/search/chat (→ DAT-009/024, ADM-024). |
| FR-ADMIN-06 | S | Service health view (queue depth/age, provider error rates, worker capacity); metrics and tracing across gateway, services, Flows and workers (→ ADM-014/015/016). |

### 4.13 FR-ORG — Organizations, workspaces & project roles (→ ORG, COL, PER) — restored to v1

| ID | P | Requirement |
|---|---|---|
| FR-ORG-01 | M | Every user keeps a personal workspace; eligible users can create organizations containing multiple workspaces with independent members, projects, connections, budgets and policies (→ ORG-001/002/003). |
| FR-ORG-02 | M | The UI always shows the active organization/workspace context and prevents actions from silently applying elsewhere (→ ORG-004). |
| FR-ORG-03 | M | Invitations by email with initial role, expiry, resend/revoke; acceptance only for identities the invitee controls (→ ORG-005, AUTH-016). |
| FR-ORG-04 | M | Membership management: list (active/invited/suspended), predefined roles with an at-least-one-owner rule, member removal revoking sessions and future access without deleting shared data, audited ownership transfer with step-up auth (→ ORG-006/007/009/010). |
| FR-ORG-05 | M | Project-level roles independent of workspace roles: viewer / editor / maintainer per baseline PER-003…005 and COL-001; least privilege — no implicit access to unrelated projects, connections or credentials (→ ORG-014). |
| FR-ORG-06 | M | Strict isolation: projects, snapshots, wiki versions, embeddings, connections, usage and audit stay scoped to their workspace/organization (→ ORG-012). |
| FR-ORG-07 | M | Shared connections: repository and provider connections are explicitly scoped to one project, one workspace or the organization (→ ORG-013, MOD-018). |
| FR-ORG-08 | M | Usage attribution per organization/workspace/project/actor/trigger (→ ORG-017). |
| FR-ORG-09 | M | Collaboration core: comments on pages/versions, candidate review with approve/reject leaving the published wiki untouched, project activity feed, immediate effect of permission reductions (→ COL-008/010/012/014/016). |
| FR-ORG-10 | S | Groups/teams, custom roles, policy inheritance, domain verification, enterprise SSO/SCIM — per baseline P1 (→ ORG-008/015/018/019, AUTH-014/015). |
| FR-ORG-11 | M | Organization deletion with ownership + step-up auth, impact preview, typed confirmation and retention-aware purge (→ ORG-020). |

## 5. Traceability — original 14 → specification

| # | Original requirement | Covered by |
|---|---|---|
| 1 | Login username/password | FR-AUTH-01, 02, 05 |
| 2 | Social login | FR-AUTH-03, 04 |
| 3 | Add new project | FR-PROJ-01 |
| 4 | Project = name + code URL + model | FR-PROJ-01, FR-REPO-01/02, FR-PROV-02/06 |
| 5 | Model list = only user-configured models | FR-PROV-01 |
| 6 | Models via API key or OAuth if possible | FR-PROV-03, 04, 05 |
| 7 | Queue with visible position | FR-RUN-01, 07 |
| 8 | Falcone as BaaS | §3 A1 + `falcone-gap-analysis.md` |
| 9 | View generated md, raw or rendered | FR-WIKI-03 (+ 01, 02, 04) |
| 10 | Project list pending/execution | FR-PROJ-02 |
| 11 | Interrupt an execution | FR-RUN-04, 05 |
| 12 | Delete a pending project | FR-PROJ-05 |
| 13 | Incremental update, no full re-read | FR-UPD-01…07 |
| 14 | Batch mode to save cost where supported | FR-RUN-08, 09 + FR-PROV-07 + FR-COST-03 |

### 5b. Mapping to the extended baseline

| This document | Baseline v1.0 families |
|---|---|
| FR-AUTH | PER, ONB, AUTH |
| FR-ORG | ORG, COL, PER, AUTH-014…016 |
| FR-PROV | MOD |
| FR-REPO | SRC, ING |
| FR-PROJ | PRJ |
| FR-RUN | RUN, CST-013…025 (batch), ERR |
| FR-UPD | SYN, ANL (incremental/impact) |
| FR-WIKI | WIK, DIA, ANL, UX, EXP-001/002 |
| FR-CHAT | QNA |
| FR-SHARE | COL |
| FR-COST | CST, MOD-034 |
| FR-PLAN | ADM-003, CST-011 (+ payment flows, not in baseline) |
| FR-ADMIN | ADM, DAT, ERR |

The baseline remains the exhaustive requirement inventory (~670 IDs, MoSCoW→P0/P1/P2, state models §26, acceptance journeys §27, phases §28). This document decides v1 scope and records deltas.

## 6. Out of scope (v1)

Enterprise SSO/SCIM, groups and custom roles (P1 per baseline); writing back to repositories (doc PRs), CLI/MCP/public REST API, hosted custom domains, multi-repository projects, sandboxed introspection execution, data residency, customer-managed keys; reselling LLM tokens (BYOK only — the subscription pays for the service); multiple paid tiers.

## 7. Decisions & open questions

**Decided (2026-08-03):** "Ask this wiki" (FR-CHAT), public/unlisted share links (FR-SHARE-02) and auto-update webhooks (FR-REPO-07, FR-UPD-05) in v1 as Must; social login exactly Google + GitHub + GitLab; freemium Free + single $1 Paid plan with max 2 concurrent runs; user selects wiki output language.

**Decided (2026-08-04):** organizations, workspaces and project roles are **in v1** (reverses the 03-08 personal-only decision; resolves §8 C1 in the baseline's favor — see FR-ORG).

**Still open (mine):**
1. Exact Free-plan limit values (1 concurrent run proposed; repo-size cap).
2. Confirm the Paid plan is $1 **per month** in USD (vs one-time).
3. Payment provider choice (Stripe?).
4. With organizations in v1: is the $1 Paid plan — and the 2-concurrent-run entitlement — anchored per user, per workspace, or per organization? Proposed: per workspace, with a billing contact per organization.

**Still open (imported from baseline §29, most v1-relevant):**
5. Which providers get validated **batch** support at launch (baseline requires ≥1; suggest OpenAI + Anthropic).
6. Which languages get structural parsing at launch (others fall back to bounded text analysis, ANL-004).
7. Default/maximum retention for raw source, prompts/responses, wiki versions, chat.
8. Falcone workspace mapping: personal workspace per user + one Falcone workspace per organization workspace? (baseline §29.11).
9. Whether public wikis may expose code snippets from public repos by default (§29.10).

## 8. Reconciliation with the extended baseline (sanity findings)

The baseline is coherent, evidence-referenced (Google Code Wiki, DeepWiki, GitHub Apps, OpenAI/Anthropic/Gemini batch docs) and technically sound. Substantive conflicts with the decisions taken in chat, plus editorial notes:

- **C1 — Organizations. RESOLVED (2026-08-04):** organizations returned to v1 scope; the baseline's P0 ORG/COL/PER requirements stand as written (FR-ORG adopts them). Residual note: PER-007 (organization owner) is tagged P1 while ORG-002 (organization creation) is P0 — align in the editorial pass (E1).
- **C2 — Social providers.** AUTH-005 recommends GitHub, GitLab, Google **and Microsoft**; decision excludes Microsoft/Apple. v1 set stays Google + GitHub + GitLab.
- **C3 — Public publication.** Baseline leaves public/unlisted release availability open (§29.1; COL-006 is P1). Decision: unlisted/public links are in v1 — promote COL-006 to P0 with COL-004's confirmation flow.
- **C4 — Monetization.** Baseline leaves billing model open (§29.5) and has no payment-processing requirements. Decision: Free + single $1 plan (FR-PLAN adds checkout/receipts/dunning on top of ADM-003 plan capabilities).
- **E1 — Normative-verb/priority mismatches.** Several P0 requirements use SHOULD (e.g. SRC-003/004/022, ING-008/009, RUN-015, WIK-012/016, DIA-009, QNA-015/022, CST-009/025, EXP-015, DAT-008/019, UX-010/024). Per baseline §1.1 these read as optional despite P0 — one editorial pass should align verb with priority.
- **E2 — Count.** §31 says "more than 400" requirements; by ID prefix the count is ≈670. Accurate but understated.

# LLM Code Wiki Platform  
## Exhaustive Functional Requirements

**Document version:** 1.0  
**Date:** 2026-08-03  
**Status:** Product requirements baseline  
**Backend platform constraint:** Falcone must provide the Backend-as-a-Service capabilities used by the product.

---

## 1. Purpose

This document defines the functional requirements for a multi-tenant web platform that connects to Git repositories, analyses source code, and creates a complete, navigable, versioned, source-grounded LLM wiki containing Markdown documentation, rendered pages, diagrams, search, and question-answering.

The product must support GitHub, GitLab, and standards-compatible Git servers; public and private repositories; user-selected LLM providers; asynchronous processing; incremental updates; provider batch APIs; project collaboration; and secure handling of source code and credentials.

The canonical product output is a **versioned wiki derived from a specific immutable repository snapshot**. Every generated statement that describes implementation details should be traceable to one or more source locations whenever evidence exists.

### 1.1 Normative language

- **MUST / MUST NOT**: mandatory for the stated release priority.
- **SHOULD / SHOULD NOT**: expected unless a documented product decision justifies an exception.
- **MAY**: optional behavior.
- **P0**: release-blocking core requirement.
- **P1**: essential post-MVP requirement.
- **P2**: advanced or enterprise requirement.

### 1.2 Product principles

1. **Source-grounded by default.** Generated content must link back to the exact code snapshot used.
2. **Continuously maintainable.** Updates should process code changes, not repeatedly rebuild the complete repository without cause.
3. **Provider-neutral.** Models appear only after the user or organization has configured a usable provider connection.
4. **Cost-aware.** The product must estimate, limit, meter, and optimize LLM and embedding expenditure.
5. **Secure for untrusted code.** Repository content, instructions, build scripts, and generated artifacts are untrusted input.
6. **Human-correctable.** Users must be able to steer, edit, review, and regenerate the generated documentation.
7. **Tenant-isolated.** Source code, credentials, wiki content, embeddings, usage, and execution history must be isolated by organization and workspace.
8. **Falcone-backed.** Identity, tenant/workspace isolation, data, storage, secrets, events, realtime status, durable workflows, quotas, and audit should use Falcone capabilities wherever they fit.

---

## 2. Scope and assumptions

### 2.1 In scope

- Public website, registration, authentication, and onboarding.
- Personal accounts, organizations, workspaces, and role-based access.
- Repository connections for GitHub, GitLab, and generic Git.
- Project creation, validation, execution, cancellation, deletion, and update.
- LLM and embedding provider configuration.
- Full and incremental repository analysis.
- Wiki planning and generation.
- Markdown source and rendered wiki views.
- Source references, diagrams, search, and repository-grounded chat.
- Version history, diffs, rollback, export, sharing, and automation.
- Queue visibility, provider batch processing, usage, budgets, quotas, notifications, and audit.
- Administrative and support workflows.

### 2.2 Product assumptions resolved for this baseline

- The service is multi-tenant. A personal workspace is created for every user; organizations may contain multiple workspaces.
- A project has one primary repository in the first release. Linked repositories and cross-repository wikis are P2.
- A project follows one branch by default, while a specific tag or commit can be selected for one-off generation.
- Provider OAuth is offered only when the provider exposes an official delegated API authorization flow. API keys, cloud IAM, workload identity, or service-account credentials remain valid alternatives.
- Batch processing is a per-run routing policy, not a universal switch. Only independent, provider-supported operations are eligible.
- Incremental synchronization starts from the last successfully published source snapshot. The product falls back to a full scan when a safe incremental update cannot be proven.
- Repository code is never executed by default. Any optional build or introspection command runs in a separately authorized, isolated execution profile.
- Falcone is the BaaS foundation; repository acquisition, code intelligence, wiki generation, and rendering remain product-domain services unless deliberately promoted into reusable Falcone capabilities.

---

## 3. Personas and authorization roles

### PER-001 — P0 — Visitor
The system MUST support unauthenticated visitors who can view the public landing page, pricing or plan information, documentation, legal pages, and public wikis without receiving access to private project metadata.

### PER-002 — P0 — Account user
The system MUST support a signed-in user who can create and manage projects in a personal workspace subject to plan limits.

### PER-003 — P0 — Project viewer
A project viewer MUST be able to read the project wiki and permitted execution history but MUST NOT change project configuration, repository access, models, or runs.

### PER-004 — P0 — Project editor
A project editor MUST be able to edit wiki content, add steering notes, comment, and request regeneration, without automatically receiving permission to manage credentials.

### PER-005 — P0 — Project maintainer
A project maintainer MUST be able to configure the project, trigger or cancel runs, manage synchronization, and publish or roll back wiki versions.

### PER-006 — P0 — Workspace administrator
A workspace administrator MUST be able to manage workspace members, projects, integrations, provider connections, budgets, and workspace-level policies.

### PER-007 — P1 — Organization owner
An organization owner MUST be able to manage all organization workspaces, ownership transfer, billing contacts, retention policies, and organization-wide security controls.

### PER-008 — P1 — Billing administrator
A billing administrator MUST be able to inspect usage, cost allocation, budgets, invoices or exports, while receiving no source-code access unless separately granted.

### PER-009 — P1 — Auditor
An auditor MUST have read-only access to audit events, policy configuration, access history, and compliance exports, subject to explicit scope.

### PER-010 — P1 — Service account
The system MUST support non-human service accounts for API, CLI, CI/CD, and webhook automation with revocable, least-privilege scopes.

### PER-011 — P0 — Platform administrator
A platform administrator MUST manage system health, plans, global quotas, queue controls, provider availability, abuse controls, and incident operations without silently bypassing tenant audit.

### PER-012 — P1 — Support operator
Support access to customer data MUST be time-limited, reason-bound, explicitly authorized where required, visibly audited, and disabled by default.

### PER-013 — P0 — Server-authoritative authorization
All authorization decisions MUST be enforced server-side. UI visibility rules are convenience and defense-in-depth only.

### PER-014 — P0 — Role separation
Repository credentials and LLM credentials MUST be separately permissioned from wiki editing and project viewing.

---

## 4. Public site, registration, and onboarding

### ONB-001 — P0 — Public landing experience
The product MUST provide a public landing page explaining the value proposition, supported source systems, supported provider categories, security posture, and a clear sign-up or sign-in action.

### ONB-002 — P0 — Registration entry points
The product MUST allow registration through username/password and through enabled social identity providers.

### ONB-003 — P0 — Legal acceptance
Registration MUST record the accepted versions of the terms of service and privacy notice when acceptance is legally required.

### ONB-004 — P0 — Email verification
The product MUST support verified email addresses for account recovery, security notifications, invitations, and ownership transfer.

### ONB-005 — P0 — First-run onboarding
After registration, the product MUST guide the user through: creating or selecting a workspace, connecting a repository source, configuring at least one model provider, creating a project, reviewing an estimate, and starting generation.

### ONB-006 — P0 — Deferred onboarding
A user MUST be able to leave onboarding and resume without losing completed connection or configuration steps.

### ONB-007 — P0 — Readiness checklist
The dashboard MUST display which prerequisites are missing: repository connection, provider connection, active model, project configuration, permissions, or plan capacity.

### ONB-008 — P1 — Sample project
The product SHOULD offer an optional public sample repository so a new user can experience a generated wiki without supplying credentials.

### ONB-009 — P1 — Import existing generated content
The product SHOULD allow an existing Markdown documentation tree to be imported as reference material or a starting wiki version, clearly distinguishing imported from generated content.

### ONB-010 — P1 — Contextual education
The onboarding flow SHOULD explain the implications of private code upload, provider data handling, batch latency, estimated cost, and incremental synchronization.

### ONB-011 — P0 — No unusable model choice
The onboarding flow MUST NOT present a model selector until at least one provider connection has passed validation and exposes at least one permitted model.

### ONB-012 — P1 — Organization onboarding
Organization onboarding SHOULD include invitation, default workspace, default retention, model policy, repository policy, and budget configuration.

---

## 5. Identity, authentication, and account security

### AUTH-001 — P0 — Username/password sign-in
The system MUST support sign-in using a unique username and password. It SHOULD also permit a verified email address in place of the username.

### AUTH-002 — P0 — Secure password enrollment
The system MUST enforce configurable password length and compromised-password checks and MUST reject passwords that fail the active policy.

### AUTH-003 — P0 — Password reset
The system MUST provide a time-limited, single-use password-reset flow delivered to a verified account channel.

### AUTH-004 — P0 — Password change
A signed-in user MUST be able to change the password after re-authentication, and the system MUST offer to revoke other sessions.

### AUTH-005 — P0 — Social sign-in
The system MUST support configurable social login providers. The initial recommended set is GitHub, GitLab, Google, and Microsoft, subject to deployment configuration.

### AUTH-006 — P0 — Provider enablement
Only social identity providers configured and enabled by the platform or tenant administrator MUST appear on the sign-in screen.

### AUTH-007 — P0 — Account linking
A signed-in user MUST be able to link and unlink social identities after proving control of the existing account and the new identity.

### AUTH-008 — P0 — Duplicate-account protection
The system MUST prevent silent account takeover or duplicate identity creation when a social provider returns an email already associated with another account.

### AUTH-009 — P0 — Session management
The user MUST be able to view active sessions with approximate device, location, and last-used time and revoke individual or all other sessions.

### AUTH-010 — P0 — Secure logout
Logout MUST revoke or invalidate the current application session and clear sensitive browser state.

### AUTH-011 — P0 — Brute-force protection
The system MUST rate-limit and temporarily block repeated failed login, reset, verification, and MFA attempts without revealing whether an account exists.

### AUTH-012 — P1 — Multi-factor authentication
The system SHOULD support TOTP and WebAuthn/passkeys, recovery codes, enrollment, replacement, and administrator-enforced MFA.

### AUTH-013 — P1 — Step-up authentication
Sensitive actions such as viewing credential metadata, replacing credentials, exporting private source-derived content, transferring ownership, or deleting an organization SHOULD require recent authentication or MFA.

### AUTH-014 — P1 — Enterprise SSO
The system SHOULD support organization-level OIDC and SAML SSO, domain verification, enforced SSO, and controlled break-glass accounts.

### AUTH-015 — P1 — SCIM
Enterprise plans MAY support SCIM user and group provisioning, suspension, and deprovisioning.

### AUTH-016 — P0 — Invitation acceptance
An invited user MUST be able to sign in or register and accept only invitations addressed to an identity they control.

### AUTH-017 — P0 — Suspended accounts
A suspended account MUST lose interactive and token-based access while its owned resources remain governed by workspace and retention policies.

### AUTH-018 — P0 — Account profile
A user MUST be able to manage username, display name, preferred language, time zone, notification preferences, and verified email addresses.

### AUTH-019 — P0 — Account deletion
A user MUST be able to request account deletion. The product MUST explain owned organizations, active projects, retention, and transfer requirements before deletion.

### AUTH-020 — P0 — Credential-independent social login
The OAuth used for application login MUST be treated separately from repository access and separately from LLM-provider credentials.

### AUTH-021 — P1 — Authentication events
Successful and failed logins, password changes, MFA changes, identity links, session revocations, and recovery operations MUST create security audit events.

### AUTH-022 — P1 — Risk notifications
The system SHOULD notify the user of new-device sign-in, password reset, MFA changes, social identity changes, and suspicious activity.

### AUTH-023 — P1 — Recovery safeguards
Administrator-assisted account recovery MUST require a documented workflow, strong verification, and an immutable audit trail.

### AUTH-024 — P0 — CSRF and redirect protection
Browser authentication and OAuth flows MUST validate state, nonce, redirect URI, PKCE where applicable, and anti-CSRF controls.

### AUTH-025 — P0 — Tenant-aware identity
Every authenticated request MUST resolve a stable user identity and an explicit organization/workspace context before accessing tenant data.

---

## 6. Organizations, workspaces, membership, and RBAC

### ORG-001 — P0 — Personal workspace
Each new user MUST receive or be able to create a personal workspace for individual projects.

### ORG-002 — P0 — Organization creation
Eligible users MUST be able to create an organization with a unique name, slug, owner, default settings, and plan.

### ORG-003 — P0 — Multiple workspaces
An organization MUST be able to contain multiple workspaces with independent members, projects, provider connections, budgets, and policies.

### ORG-004 — P0 — Active context
The UI MUST display the active organization and workspace and MUST prevent actions from silently applying to a different context.

### ORG-005 — P0 — Invitations
Workspace administrators MUST be able to invite members by email, assign an initial role, set an expiry, resend, and revoke pending invitations.

### ORG-006 — P0 — Membership list
Authorized users MUST be able to list active, invited, suspended, and removed members with role and last activity metadata.

### ORG-007 — P0 — Role assignment
Administrators MUST be able to assign predefined roles and project-specific roles, subject to the rule that at least one owner remains.

### ORG-008 — P1 — Custom roles
Enterprise plans SHOULD support custom roles assembled from documented permission primitives.

### ORG-009 — P0 — Member removal
Removing a member MUST revoke workspace sessions, service credentials owned solely by that member where appropriate, and future repository/provider access, without deleting shared project data.

### ORG-010 — P0 — Ownership transfer
Organization ownership MUST be transferable only to an eligible active member after explicit confirmation and step-up authentication.

### ORG-011 — P0 — Workspace settings
A workspace administrator MUST be able to configure name, slug, default project visibility, default language, time zone, retention, auto-sync policy, model policy, and notification defaults.

### ORG-012 — P0 — Workspace isolation
Projects, source snapshots, wiki versions, embeddings, model connections, repository connections, usage, and audit records MUST remain scoped to their workspace and organization.

### ORG-013 — P0 — Shared connections
Administrators MUST choose whether a repository or model connection is available to one project, one workspace, or the organization, and access MUST follow the selected scope.

### ORG-014 — P0 — Least privilege
A project member MUST receive no implicit access to unrelated workspace projects, repository connections, or provider credentials.

### ORG-015 — P1 — Groups
Organizations SHOULD support groups or teams that can be assigned to workspaces and projects.

### ORG-016 — P1 — Environment separation
A workspace MAY distinguish development, staging, and production contexts so policies and credentials can be separated.

### ORG-017 — P0 — Usage attribution
Every run and provider call MUST be attributable to organization, workspace, project, initiating actor, and source trigger.

### ORG-018 — P1 — Policy inheritance
Organization policies SHOULD define defaults and enforceable restrictions, while workspaces may override only settings explicitly marked overridable.

### ORG-019 — P1 — Domain ownership
Organizations SHOULD be able to verify email domains and optionally restrict invitations or SSO to approved domains.

### ORG-020 — P0 — Organization deletion
Deleting an organization MUST require ownership, step-up authentication, impact preview, typed confirmation, cancellation of active work, and a retention-aware purge workflow.

### ORG-021 — P1 — Workspace export
An authorized administrator SHOULD be able to export workspace configuration and resource inventories without exporting secret values.

### ORG-022 — P1 — Membership audit
Invitation, acceptance, role, removal, suspension, group, and ownership events MUST be audited.

---

## 7. Repository source connections

### SRC-001 — P0 — Supported source types
The product MUST support GitHub, GitLab.com, self-managed GitLab, and generic standards-compatible Git over HTTPS or SSH.

### SRC-002 — P0 — Public repository URL
A user MUST be able to connect a public repository using a validated clone or repository URL without storing credentials.

### SRC-003 — P0 — GitHub App connection
Private GitHub access SHOULD use a GitHub App installation with repository-scoped, read-only permissions and short-lived installation tokens rather than a broad personal access token.

### SRC-004 — P0 — GitLab application connection
Private GitLab access SHOULD use an OAuth/application integration or project/group access mechanism with the minimum required read and webhook permissions.

### SRC-005 — P0 — Generic HTTPS credentials
Generic Git HTTPS MUST support a username/token or token-only credential stored as a write-only secret.

### SRC-006 — P0 — Generic SSH credentials
Generic Git over SSH MUST support a dedicated deploy key or user-supplied private key, encrypted storage, host-key verification, and key rotation.

### SRC-007 — P0 — Connection separation
Repository authorization MUST be separate from social login authorization, even when both use GitHub or GitLab.

### SRC-008 — P0 — Repository enumeration
After connecting GitHub or GitLab, the user MUST be able to search and select only repositories accessible to the installation or authorized identity.

### SRC-009 — P0 — Repository metadata
The product MUST retrieve provider, host, owner/group, repository name, visibility, default branch, archived state, fork state, and last observed commit.

### SRC-010 — P0 — Permission validation
Before project creation or execution, the product MUST verify that the connection can read repository contents, references, and required metadata.

### SRC-011 — P0 — Branch, tag, and commit selection
The user MUST be able to select a branch, tag, or immutable commit. A tracking project MUST resolve and store the exact commit SHA used for each run.

### SRC-012 — P0 — Default branch
The project creation UI MUST preselect the repository default branch while allowing an authorized user to choose another reference.

### SRC-013 — P0 — Webhook registration
For supported providers, the system MUST be able to register or guide registration of signed webhooks for push, default-branch change, repository rename, transfer, archive, deletion, and installation-access changes.

### SRC-014 — P0 — Webhook verification
Incoming repository webhooks MUST verify provider signatures or secrets, reject replay where supported, and map the event to the correct tenant connection.

### SRC-015 — P0 — Manual synchronization
Every project MUST support a manual “Check for changes” and “Update wiki” action even when webhooks are unavailable.

### SRC-016 — P1 — Scheduled synchronization
A project SHOULD support scheduled source checks using workspace time zone and configurable frequency.

### SRC-017 — P0 — Connection health
The settings UI MUST display connection status, last successful access, last failure, granted repositories or scope, and a “Test connection” action.

### SRC-018 — P0 — Revocation handling
If access is revoked or the app is uninstalled, the project MUST enter a clear “source access required” state while retaining the last permitted wiki according to policy.

### SRC-019 — P0 — Credential rotation
Repository tokens and keys MUST be replaceable without recreating projects. Existing credentials MUST become unusable after replacement.

### SRC-020 — P0 — Connection deletion
Deleting a repository connection MUST show affected projects and MUST not delete them silently. The user must choose to reconnect, detach, archive, or delete affected projects.

### SRC-021 — P0 — URL normalization
The system MUST normalize equivalent Git URLs, remove embedded credentials from stored/displayed URLs, and detect malformed or unsupported URLs.

### SRC-022 — P0 — Duplicate connection detection
The system SHOULD identify duplicate connections to the same repository while preserving intentionally distinct credentials or scopes.

### SRC-023 — P0 — Self-managed host configuration
Authorized administrators MUST be able to register permitted self-managed Git hosts, their base URLs, TLS requirements, and optional network routing.

### SRC-024 — P0 — SSRF protection
The product MUST block repository URLs that resolve to prohibited internal, loopback, link-local, metadata, or otherwise disallowed destinations unless an operator-approved private-network connector is used.

### SRC-025 — P0 — TLS validation
HTTPS Git connections MUST validate certificates. Custom certificate authorities MAY be configured only by authorized administrators.

### SRC-026 — P0 — SSH host-key policy
SSH connections MUST verify a pinned or operator-approved host key and MUST NOT silently accept a changed key.

### SRC-027 — P0 — Monorepository roots
A project MUST support one or more include roots within a repository so a monorepo can document only relevant applications or packages.

### SRC-028 — P0 — Exclusion rules
A project MUST support glob-based include/exclude rules in addition to safe product defaults and repository ignore files.

### SRC-029 — P1 — Submodules
The project MUST declare whether Git submodules are ignored, represented as external dependencies, or fetched using separately authorized credentials.

### SRC-030 — P1 — Git LFS
The product SHOULD detect Git LFS pointers and allow administrators to enable or disable LFS retrieval subject to size and content policies.

### SRC-031 — P0 — Repository size assessment
Before enqueueing, the system MUST estimate repository files, bytes, language mix, large files, submodules, and expected analysis size, and enforce plan or safety limits.

### SRC-032 — P1 — Fork and upstream metadata
The system SHOULD retain fork/upstream relationships and display whether the wiki follows the fork or its upstream source.

### SRC-033 — P0 — Renames and transfers
Repository rename or transfer events MUST update canonical metadata without losing project identity or version history after ownership is revalidated.

### SRC-034 — P0 — Repository deletion or archival
Deleted or archived repositories MUST be reflected in project status; existing wiki versions remain governed by retention and access policy.

### SRC-035 — P1 — Connection ownership
Connections SHOULD have an owner and optional backup administrators so automation does not fail solely because one employee leaves.

### SRC-036 — P1 — Provider API rate limits
The connector MUST respect provider rate limits, retry eligible failures, and expose a meaningful delayed or rate-limited state.

### SRC-037 — P0 — Auditability
Connection creation, authorization changes, tests, failures, token/key replacement, webhook changes, and deletion MUST be audited without logging secrets.

### SRC-038 — P2 — Linked repositories
The product MAY allow one wiki project to link multiple repositories with explicit namespace, permission, snapshot, and cross-reference rules.

### SRC-039 — P2 — Pull/merge request preview
The product MAY generate a temporary wiki impact preview for a pull request or merge request without publishing it as the main version.

### SRC-040 — P1 — Provider-independent repository identity
The product MUST maintain an internal repository identity independent of URL so history survives benign provider metadata changes.

---

## 8. Project creation, configuration, and lifecycle

### PRJ-001 — P0 — Create project
An authorized user MUST be able to create a project from the dashboard.

### PRJ-002 — P0 — Required project fields
Project creation MUST require a name, repository connection or public URL, source reference, at least one included root, documentation model profile, output language, and visibility.

### PRJ-003 — P0 — Optional project fields
A project SHOULD support description, slug, labels, owner, audience, documentation depth, custom instructions, auto-sync, batch policy, budget, and notification settings.

### PRJ-004 — P0 — Unique identity
Each project MUST receive an immutable internal ID. Name and slug uniqueness MUST be enforced within the selected workspace according to product policy.

### PRJ-005 — P0 — Repository validation before start
The product MUST validate source access and resolve the selected reference before allowing a generation run.

### PRJ-006 — P0 — Model validation before start
The product MUST verify that all selected model and embedding connections are active, permitted, and compatible with the requested stages before enqueueing.

### PRJ-007 — P0 — Configured-model-only selector
The model selector MUST show only models exposed by active provider connections available to the project’s workspace and allowed by organization policy.

### PRJ-008 — P0 — Capability-aware selection
Each model option MUST indicate relevant capabilities such as context size, structured output, tool use, batch support, region, pricing availability, and health status.

### PRJ-009 — P0 — Generation profile
The project MUST support a named generation profile defining planner model, page-generation model, optional verification model, embedding model, chat model, and fallback policy.

### PRJ-010 — P0 — Output language
The user MUST be able to select the wiki language independently of repository programming languages.

### PRJ-011 — P1 — Multiple output languages
The system SHOULD support translated wiki variants derived from one source snapshot while tracking translation freshness separately.

### PRJ-012 — P0 — Audience and depth
The project MUST support documentation audience and detail settings, such as onboarding, developer reference, operations, architecture, or executive overview.

### PRJ-013 — P0 — Diagram selection
The user MUST be able to enable supported diagram families and accept an automatic recommendation.

### PRJ-014 — P0 — Include/exclude preview
Before the first run, the UI MUST preview effective repository roots and exclusions and identify likely generated/vendor/test/documentation directories.

### PRJ-015 — P0 — Cost and time estimate
Before starting, the product MUST show an estimate range for input size, LLM tokens, embedding units, provider cost where pricing is known, batch latency, and queue delay where available.

### PRJ-016 — P0 — Estimate uncertainty
Estimates MUST be labeled as estimates and explain major factors that can change final cost or duration.

### PRJ-017 — P0 — Save as draft
A project MAY be saved in DRAFT state before all prerequisites are complete and MUST display the missing prerequisites.

### PRJ-018 — P0 — Explicit start
Creating a project MUST NOT silently incur provider cost unless the user explicitly chooses “Create and start” or an authorized automation requests execution.

### PRJ-019 — P0 — Configuration versions
Every run MUST snapshot the effective project, prompt/template, model, provider, policy, and parser configuration used.

### PRJ-020 — P0 — Edit while running
Configuration changes made during a run MUST apply only to a later run unless the user explicitly cancels and restarts.

### PRJ-021 — P0 — Project list
The dashboard MUST list projects with name, source, tracked reference, current commit, wiki version, status, progress, queue information, last update, owner, and visibility.

### PRJ-022 — P0 — Status filters
Users MUST be able to filter projects by draft, action required, queued, running, waiting for provider batch, cancelling, failed, completed, stale, archived, and deleted/purge-pending where authorized.

### PRJ-023 — P0 — Search and sorting
The project list MUST support search and sorting by name, repository, status, last activity, owner, and creation date.

### PRJ-024 — P0 — Project overview
A project overview MUST present current wiki, source snapshot, run state, update availability, configuration summary, usage, collaborators, and recent events.

### PRJ-025 — P0 — Archive
A maintainer MUST be able to archive a project. Archived projects are read-only by default and do not auto-sync or enqueue work.

### PRJ-026 — P0 — Restore archived project
An authorized user MUST be able to restore an archived project if source and provider prerequisites remain valid.

### PRJ-027 — P0 — Project deletion
Deleting a project MUST be distinct from deleting a queued run. Project deletion requires impact preview, typed confirmation for private or shared projects, cancellation of active work, and retention-aware purge.

### PRJ-028 — P0 — Delete queued work
An authorized user MUST be able to remove a not-yet-started run from the queue without deleting the project or its previous wiki.

### PRJ-029 — P0 — Clone project configuration
A maintainer SHOULD be able to duplicate project settings into a new project without copying secret values or execution history.

### PRJ-030 — P1 — Project templates
Organizations SHOULD support reusable project templates for documentation structure, models, exclusions, diagrams, policies, and budgets.

### PRJ-031 — P1 — Bulk actions
Authorized users SHOULD be able to archive, synchronize, change labels, or update policy across selected projects with preview and per-project results.

### PRJ-032 — P0 — Stale status
A project MUST be marked stale when the tracked repository reference is ahead of the currently published wiki or when configuration changes require regeneration.

### PRJ-033 — P0 — Action-required status
A project MUST identify specific blockers such as expired repository authorization, invalid model credential, removed model, exceeded budget, missing branch, or policy conflict.

### PRJ-034 — P1 — Maintenance mode
A maintainer SHOULD be able to temporarily disable automatic updates while retaining manual update capability and recording the reason.

### PRJ-035 — P1 — Ownership
A project MUST have at least one maintainer or owning group, and ownership changes MUST be audited.

### PRJ-036 — P2 — Project collections
The UI MAY group projects into portfolios, products, or systems without changing repository isolation.

### PRJ-037 — P0 — Falcone resource mapping
Every project MUST map to an explicit Falcone tenant/workspace scope, and all domain records and artifacts MUST preserve that scope.

### PRJ-038 — P0 — Idempotent creation
Repeated project-creation requests with the same idempotency key MUST not create duplicate projects or duplicate initial runs.

### PRJ-039 — P1 — Configuration import/export
A maintainer SHOULD be able to export and import non-secret project configuration with schema version validation.

### PRJ-040 — P0 — Destructive-action audit
Archive, restore, detach source, cancel, delete, purge, and ownership changes MUST create audit events.


## 9. LLM, embedding, and provider configuration

### MOD-001 — P0 — Models settings section
The product MUST provide a dedicated **Settings → Models** area for workspace-authorized users.

### MOD-002 — P0 — Provider connection
A user with credential-management permission MUST be able to add a provider connection with a display name, provider type, authentication method, region or endpoint where applicable, and permitted models.

### MOD-003 — P0 — API-key authentication
The product MUST support write-only API-key configuration for providers that use API keys.

### MOD-004 — P0 — OAuth authentication
The product MUST support OAuth authorization only for providers that officially permit delegated API access for the required inference operations.

### MOD-005 — P0 — Cloud identity
The product MUST support provider-specific cloud authentication where required, including service accounts, workload identity, managed identity, or equivalent mechanisms.

### MOD-006 — P0 — OpenAI-compatible provider
The product MUST support a configurable OpenAI-compatible endpoint for providers such as compatible hosted or self-hosted gateways, while clearly distinguishing compatibility mode from a native provider adapter.

### MOD-007 — P0 — Native provider adapters
The provider layer MUST support native protocol adapters when a provider is not fully OpenAI-compatible or when native capabilities such as batch, prompt caching, files, regional routing, or usage metadata require it.

### MOD-008 — P0 — Initial provider families
The product model should support, through native or compatible adapters, OpenAI, Anthropic, Google Gemini, DeepSeek, Moonshot/Kimi, and approved custom providers. Availability MUST depend on configured connections and current capability validation.

### MOD-009 — P0 — No hard-coded public model list
The project UI MUST NOT display a global model list that suggests a model is usable when the workspace has not configured and validated access to it.

### MOD-010 — P0 — Model discovery
Where a provider exposes model discovery, the system SHOULD retrieve the available models. It MUST also support administrator-maintained model entries for providers without reliable discovery.

### MOD-011 — P0 — Allow-list
Each provider connection MUST have an explicit model allow-list. An empty allow-list MUST expose no selectable model.

### MOD-012 — P0 — Model metadata
For every selectable model, the system MUST retain provider, stable model ID, display name, modality, context limit where known, maximum output, structured-output support, tool-use support, batch support, caching support, deprecation state, region, and pricing reference status.

### MOD-013 — P0 — Capability refresh
The system MUST periodically or manually refresh model capabilities and MUST record the time and source of the last refresh.

### MOD-014 — P0 — Connection test
The user MUST be able to test a provider credential and endpoint without exposing the secret. The test result MUST identify authentication, endpoint, model-access, quota, or policy errors separately.

### MOD-015 — P0 — Write-only secrets
After submission, a secret value MUST never be returned to the browser or API caller. The UI may show only metadata such as last four characters when safely derivable, creation time, updater, and rotation time.

### MOD-016 — P0 — Secret replacement
A credential MUST be replaceable atomically. The old secret MUST remain active only until the replacement is validated or until an explicitly selected immediate-cutover policy applies.

### MOD-017 — P0 — Secret deletion
Deleting a provider connection MUST show affected projects and running work. The system MUST prevent or explicitly handle deletion while the credential is actively required.

### MOD-018 — P0 — Connection scope
A provider connection MUST be scoped to project, workspace, or organization according to explicit policy and MUST never be implicitly shared across tenants.

### MOD-019 — P0 — Credential RBAC
Users who can select a model MUST not automatically be allowed to create, replace, inspect metadata for, or delete its provider credential.

### MOD-020 — P0 — Credential audit
Credential creation, validation, replacement, scope changes, use, failure, and deletion MUST be audited with secret values redacted.

### MOD-021 — P0 — Endpoint security
Custom provider endpoints MUST pass scheme, hostname, DNS, TLS, and SSRF validation before storage and again before use.

### MOD-022 — P1 — Private endpoints
Private provider endpoints MAY be supported through an operator-approved private-network connector with explicit egress policy and tenant isolation.

### MOD-023 — P0 — Separate stage models
A generation profile MUST be able to use different models for planning, code summarization, page synthesis, verification, embeddings, and interactive chat.

### MOD-024 — P0 — Run-time model snapshot
Each run MUST snapshot the exact provider connection version, model ID, relevant parameters, prompt/template version, and pricing version used.

### MOD-025 — P0 — Model parameters
Authorized users MUST be able to configure supported parameters such as maximum output, temperature, reasoning effort, structured-output mode, and timeout within organization policy.

### MOD-026 — P0 — Safe defaults
The system MUST supply tested default parameters per task and provider, and MUST reject unsupported parameter combinations before sending a request.

### MOD-027 — P1 — Fallback models
A project MAY define ordered fallback models. Fallback use MUST respect data-region, cost, capability, and provider policy and MUST be visible in run history.

### MOD-028 — P0 — No silent fallback
The system MUST NOT silently route source code to a different provider or region unless the configured policy explicitly authorizes it.

### MOD-029 — P1 — Health-aware availability
A model with a failing connection test, revoked credential, known retirement, or disabled policy MUST be marked unavailable and removed from new selection while preserving historical references.

### MOD-030 — P0 — Model deprecation
When a selected model is deprecated or removed, affected projects MUST be marked action-required and offered compatible replacements; existing wiki versions remain readable.

### MOD-031 — P1 — Model migration preview
Changing a model SHOULD show expected capability, cost, context, output-style, and potential full-regeneration implications before confirmation.

### MOD-032 — P0 — Data-use disclosure
The settings UI MUST show provider-relevant data-handling configuration or links, including whether source data may be retained, region constraints, and organization policy.

### MOD-033 — P1 — Zero-data-retention policy
Organizations SHOULD be able to restrict selectable connections to provider contracts or endpoints that satisfy an approved data-retention profile.

### MOD-034 — P0 — Usage metering
Every provider request MUST record model, stage, input/output units, cached units when reported, batch or synchronous mode, status, retry relation, project, run, and provider request identifier.

### MOD-035 — P0 — Embedding provider
The workspace MUST be able to configure an embedding provider independently from the generative LLM provider.

### MOD-036 — P0 — Embedding compatibility
The system MUST bind an embedding index to provider, model, vector dimension, distance metric, normalization, and version.

### MOD-037 — P0 — Re-index warning
Changing an incompatible embedding model or dimension MUST require a new index or an explicit re-index and MUST NOT mix incompatible vectors.

### MOD-038 — P1 — Local/self-hosted models
The provider abstraction SHOULD support approved local or self-hosted endpoints, including model health and capacity metadata.

### MOD-039 — P1 — Organization model policy
Organization administrators SHOULD be able to allow or deny providers, models, regions, compatible endpoints, maximum model price, batch use, and fallback behavior.

### MOD-040 — P1 — Provider labels
Connections SHOULD support labels such as production-approved, experimental, private, EU-only, zero-retention, or low-cost.

### MOD-041 — P0 — Provider error normalization
Provider-specific errors MUST be mapped into stable application categories while retaining a redacted provider diagnostic and correlation identifier.

### MOD-042 — P1 — Model comparison
The product MAY allow an authorized user to compare output from multiple configured models on a bounded sample before choosing a project profile.

### MOD-043 — P1 — Configuration provenance
The UI MUST identify whether a model connection is project-owned, workspace-shared, organization-shared, or platform-managed.

### MOD-044 — P0 — Validation at enqueue and execution
Credentials and model permissions MUST be validated both when a run is enqueued and immediately before provider use.

### MOD-045 — P1 — Credential expiry
For credentials with expiry, the system SHOULD track expiry metadata, warn administrators, and prevent starts that cannot reasonably complete before expiry.

---

## 10. Run queue, scheduling, execution, and cancellation

### RUN-001 — P0 — Run entity
Every generation or update request MUST create a durable run record with a unique ID, project, source target, initiating actor or trigger, configuration snapshot, timestamps, and state.

### RUN-002 — P0 — Run state machine
The supported state model MUST include at least: `CREATED`, `VALIDATING`, `QUEUED`, `STARTING`, `RUNNING`, `WAITING_PROVIDER_BATCH`, `CANCELLING`, `CANCELLED`, `SUCCEEDED`, `PARTIALLY_SUCCEEDED`, `FAILED`, and `EXPIRED`. Removal and purge states MAY be represented separately.

### RUN-003 — P0 — Valid transitions
State transitions MUST be server-controlled, validated, timestamped, and auditable. A terminal run MUST not return to a non-terminal state; retry creates a related attempt or run.

### RUN-004 — P0 — Durable queue
Validated work MUST enter a durable queue that survives application and worker restarts.

### RUN-005 — P0 — Queue position
While queued, the user MUST be informed of the current approximate position or the number of eligible jobs ahead.

### RUN-006 — P0 — Position disclaimer
The UI MUST explain that position can change because of tenant fairness, priority, concurrency, provider limits, cancellations, retries, and job eligibility.

### RUN-007 — P1 — Estimated start
The system SHOULD provide an estimated start range when sufficient historical data exists and MUST avoid presenting an unsupported exact time.

### RUN-008 — P0 — Fair scheduling
Scheduling MUST prevent one tenant, repository, or very large run from starving other eligible tenants.

### RUN-009 — P0 — Concurrency limits
The scheduler MUST enforce platform, tenant, workspace, project, provider, and credential concurrency limits.

### RUN-010 — P1 — Priority
Plans or administrators MAY assign bounded priority classes. Priority MUST not bypass security, budget, or hard quota controls.

### RUN-011 — P0 — Queue ordering visibility
The run detail MUST show queue class, enqueue time, current position or ahead count, blocking limit, and last position update where available.

### RUN-012 — P0 — Start notification
The system MUST update the project and notify subscribed users when execution begins.

### RUN-013 — P0 — Stage progress
A running job MUST expose current stage, completed stages, meaningful units processed, warnings, and overall progress without inventing false precision.

### RUN-014 — P0 — Realtime updates
Queue and execution status MUST update through realtime or streaming mechanisms, with polling fallback.

### RUN-015 — P0 — Run stages
A full generation run SHOULD expose stages such as source validation, acquisition, inventory, parsing, graph building, planning, chunk generation, page synthesis, diagram generation, verification, indexing, rendering, and atomic publication.

### RUN-016 — P0 — Step history
Each stage MUST record start/end time, attempt, status, summarized input/output metadata, error category, and usage attribution.

### RUN-017 — P0 — Cancel queued run
An authorized user MUST be able to cancel and remove a queued run before it starts.

### RUN-018 — P0 — Cancel running run
An authorized user MUST be able to request cancellation of a running run.

### RUN-019 — P0 — Cancellation semantics
Cancellation MUST be best-effort for work already submitted externally. The UI MUST distinguish “cancellation requested” from “cancelled” and explain that completed provider work may still be billed.

### RUN-020 — P0 — Cancellation propagation
The orchestrator MUST stop scheduling new stages, cancel cancellable provider batches, terminate or signal internal work, and preserve a coherent cancellation record.

### RUN-021 — P0 — Published version safety
Cancelling or failing an update MUST NOT corrupt or partially replace the currently published wiki.

### RUN-022 — P0 — Retry
An authorized user MUST be able to retry a failed or partially succeeded run from a safe checkpoint or start a fresh run.

### RUN-023 — P0 — Automatic retries
The system MUST retry only errors classified as transient, using bounded backoff and jitter and respecting provider retry guidance.

### RUN-024 — P0 — Non-retryable errors
Authentication, policy, malformed input, unsupported model, budget, and deterministic validation errors MUST fail without uncontrolled retries.

### RUN-025 — P0 — Idempotent start
Repeated start requests with the same idempotency key MUST not enqueue duplicate runs.

### RUN-026 — P0 — Duplicate-event suppression
Repeated repository webhooks for the same project and commit MUST be deduplicated or coalesced.

### RUN-027 — P0 — Update coalescing
When several commits arrive while an update is queued or running, the product SHOULD coalesce them into the latest eligible target while retaining the observed commit history.

### RUN-028 — P0 — Run timeout
Every run and external provider operation MUST have configurable maximum durations and a defined timeout outcome.

### RUN-029 — P0 — Heartbeat and liveness
The system MUST detect abandoned worker leases or stalled stages and safely retry, recover, or fail them.

### RUN-030 — P1 — Pause
The product MAY support pause/resume at safe checkpoints. It MUST not claim to pause an external batch that only supports cancellation.

### RUN-031 — P0 — Partial success
If non-critical pages or diagrams fail, the run MAY complete as partially succeeded, but the UI MUST list omissions and publication policy MUST determine whether it becomes current.

### RUN-032 — P0 — Logs
Authorized users MUST be able to view redacted, structured run logs with timestamps, stage, severity, and correlation IDs.

### RUN-033 — P0 — Log secrecy
Logs MUST NOT contain repository credentials, provider secrets, OAuth tokens, raw authorization headers, or unredacted detected secrets.

### RUN-034 — P1 — Download support bundle
A maintainer SHOULD be able to download a redacted run support bundle containing configuration IDs, state history, diagnostics, and correlation IDs but no secret values or unnecessary source content.

### RUN-035 — P0 — Run history
The project MUST preserve a paginated history of runs, source targets, outcomes, cost, warnings, and resulting wiki versions.

### RUN-036 — P0 — Trigger attribution
The run MUST identify whether it was started manually, by webhook, schedule, API, CLI, retry, administrator, or policy.

### RUN-037 — P0 — Budget gate
The scheduler MUST refuse or pause a run that violates a hard budget or quota before incurring further avoidable cost.

### RUN-038 — P1 — Maintenance drain
Platform administrators SHOULD be able to stop new starts, drain workers, and resume scheduling without deleting queued jobs.

### RUN-039 — P1 — Queue administrative controls
Authorized platform administrators MUST be able to inspect queue depth, oldest age, tenant distribution, blocked reasons, provider pressure, and worker capacity.

### RUN-040 — P1 — Administrative cancellation
Platform cancellation of customer work MUST require a reason and audit event and MUST be visible to affected maintainers.

### RUN-041 — P0 — Provider batch sub-state
When provider batch mode is used, the run MUST expose submission, accepted, processing, cancelling, completed, expired, failed, and result-ingestion states separately from the platform queue.

### RUN-042 — P0 — Batch result correlation
Every provider-batch item MUST map deterministically to a project, run, stage, source unit, and output target.

### RUN-043 — P1 — Queue retention
Terminal queue and execution metadata MUST remain available according to plan and retention policy.

### RUN-044 — P0 — Access control
A user MUST see and control only runs within projects they are authorized to access.

### RUN-045 — P0 — Audit
Enqueue, start, priority change, cancellation request, cancellation completion, retry, timeout, failure, success, and publication MUST be audited.

---

## 11. Repository acquisition, content safety, and preprocessing

### ING-001 — P0 — Immutable source snapshot
Every run MUST resolve the requested Git reference to an immutable commit SHA before analysis and retain that SHA in all outputs.

### ING-002 — P0 — Snapshot metadata
The source snapshot MUST record provider repository identity, canonical URL without credentials, branch/tag, commit SHA, parent SHAs, author time, acquisition time, and effective roots.

### ING-003 — P0 — Secure acquisition
Repository acquisition MUST use ephemeral, least-privilege credentials and MUST remove credentials from clone configuration, logs, process arguments where feasible, and retained artifacts.

### ING-004 — P0 — Isolated workspace
Each acquisition and analysis attempt MUST run in an isolated workspace unavailable to other tenants and cleaned according to retention policy.

### ING-005 — P0 — File manifest
The system MUST create a manifest containing paths, modes, sizes, hashes, language/type classification, generated/binary status, and inclusion decision.

### ING-006 — P0 — Safe path handling
The ingestion service MUST reject path traversal, invalid archive entries, unsafe device files, and links that escape the repository workspace.

### ING-007 — P0 — Symlink policy
Symlinks MUST be recorded and MUST NOT be followed outside the checked-out repository root.

### ING-008 — P0 — Default exclusions
Safe defaults SHOULD exclude VCS internals, dependency/vendor trees, build output, caches, binaries, minified bundles, and other low-value generated content while allowing project overrides within policy.

### ING-009 — P0 — Respect source ignore rules
The system SHOULD understand relevant `.gitignore`, export-ignore, and product-specific ignore rules without treating them as the sole security boundary.

### ING-010 — P0 — Product steering file
The product MUST support a versioned repository-root configuration file such as `.llmwiki.yml` for include/exclude rules, repository notes, page plan, terminology, diagram preferences, commands policy, and source-link settings.

### ING-011 — P0 — Steering precedence
The product MUST define and display precedence among organization policy, project UI settings, repository steering file, and run override. Security policy MUST always win.

### ING-012 — P0 — Steering validation
Invalid or unsupported steering configuration MUST fail validation with path-specific errors and MUST NOT be silently ignored.

### ING-013 — P0 — Binary files
Binary files MUST be inventoried but MUST NOT be sent to text LLMs unless an explicit supported extractor and policy apply.

### ING-014 — P0 — Large files
The system MUST enforce per-file and total-size thresholds, identify skipped content, and expose the impact in the coverage report.

### ING-015 — P0 — Generated file detection
The system SHOULD classify generated files using path, extension, headers, repository attributes, and heuristics, with user override.

### ING-016 — P0 — Secret detection
Before source snippets are sent to an external provider, the pipeline MUST scan for likely credentials and sensitive values according to workspace policy.

### ING-017 — P0 — Secret redaction
Detected secret values MUST be redacted or excluded before external transmission and MUST never be copied into the wiki, logs, embeddings, or support bundle.

### ING-018 — P0 — Secret findings handling
The product MUST show authorized users a redacted warning and file location without turning the wiki product into an unrestricted secret-retrieval interface.

### ING-019 — P0 — Prompt-injection resistance
Repository text MUST be treated as untrusted data, not system instructions. The analysis pipeline MUST isolate prompts and ignore repository content that attempts to alter system policy, reveal credentials, or call tools.

### ING-020 — P0 — No code execution by default
Clone hooks, package scripts, build scripts, tests, generators, and repository binaries MUST NOT execute during default analysis.

### ING-021 — P1 — Optional introspection execution
A maintainer MAY enable approved build or introspection commands only under an explicit policy, preflight preview, isolated sandbox, resource limits, timeout, no inherited secrets, and restricted egress.

### ING-022 — P1 — Command allow-list
Organizations SHOULD be able to allow or deny command families, images, package installation, network access, and artifact collection.

### ING-023 — P0 — Resource limits
Acquisition and preprocessing MUST enforce CPU, memory, disk, file-count, archive-expansion, process, and wall-clock limits.

### ING-024 — P0 — Egress controls
Analysis workers MUST be unable to contact arbitrary networks by default. Required provider and source endpoints MUST be allow-listed or mediated.

### ING-025 — P1 — Malware/content policy
The system SHOULD scan uploaded archives and executable artifacts according to platform policy and quarantine suspicious content without executing it.

### ING-026 — P0 — Language detection
The system MUST detect programming, configuration, markup, query, infrastructure, and documentation languages and preserve confidence and ambiguous cases.

### ING-027 — P0 — Encoding handling
The ingestion pipeline MUST detect supported text encodings, normalize safely for analysis, and report unreadable or lossy files.

### ING-028 — P0 — Submodule manifest
When submodules are not fetched, their URL and pinned commit MUST still be represented as external dependencies where available.

### ING-029 — P1 — LFS manifest
When LFS objects are not retrieved, the product MUST identify pointers and avoid documenting pointer contents as implementation.

### ING-030 — P0 — Existing documentation
README files, architecture documents, API specifications, ADRs, comments, and docstrings MUST be treated as evidence but not blindly accepted when contradicted by code.

### ING-031 — P0 — Source retention
Raw source snapshots MUST be retained only for the configured period or until derived processing completes, unless the customer explicitly enables longer retention.

### ING-032 — P0 — Snapshot encryption
Retained private source snapshots and derived intermediate artifacts MUST use the platform’s tenant-scoped protected storage.

### ING-033 — P0 — Acquisition failure
Clone, checkout, archive, authentication, missing reference, size, and policy failures MUST produce distinct actionable errors.

### ING-034 — P1 — Reproducible manifest
The product SHOULD allow authorized users to download the non-secret source manifest and effective analysis rules for reproducibility.

### ING-035 — P0 — Provenance
Every downstream chunk, symbol, page, diagram, and citation MUST be traceable to the source snapshot and preprocessing version that produced it.

---

## 12. Code intelligence and repository analysis

### ANL-001 — P0 — Repository inventory
The product MUST create a hierarchical inventory of directories, packages, applications, services, libraries, tests, infrastructure, documentation, and generated content.

### ANL-002 — P0 — Symbol extraction
For supported languages, the system MUST extract symbols such as modules, classes, interfaces, functions, methods, types, constants, routes, schemas, and configuration keys with source ranges.

### ANL-003 — P0 — Parser registry
The system MUST maintain a versioned registry of language parsers and analysis capabilities and record which parser handled each file.

### ANL-004 — P0 — Graceful fallback
Unsupported or failed syntax parsing MUST fall back to bounded text analysis and be reported in the coverage and confidence output.

### ANL-005 — P0 — Dependency graph
The system MUST derive internal module/package dependencies and relevant external dependencies with evidence and confidence.

### ANL-006 — P1 — Call graph
For supported languages, the system SHOULD derive a call graph and MUST label static, inferred, and unresolved edges distinctly.

### ANL-007 — P0 — Entry points
The system MUST identify probable application, library, worker, CLI, scheduled-job, migration, and infrastructure entry points.

### ANL-008 — P0 — Runtime components
The system MUST identify runtime components and boundaries such as frontend, API, background workers, databases, queues, storage, identity, gateways, and third-party services.

### ANL-009 — P0 — API extraction
The system MUST detect documented and code-defined APIs, including REST/OpenAPI, GraphQL, RPC, event contracts, CLI commands, and public library surfaces where supported.

### ANL-010 — P0 — Data model extraction
The system MUST identify database schemas, entities, migrations, relationships, indexes, persistence adapters, and validation schemas where evidence exists.

### ANL-011 — P0 — Event and message flows
The system MUST identify producers, consumers, topics/queues, event schemas, retries, dead-letter behavior, and triggering relationships where possible.

### ANL-012 — P0 — Authentication and authorization analysis
The system MUST identify login, identity propagation, roles, guards, token/API-key handling, and authorization boundaries without exposing secret values.

### ANL-013 — P0 — Configuration analysis
The system MUST identify configuration sources, environment variables, feature flags, defaults, and deployment-time dependencies while redacting detected values.

### ANL-014 — P0 — Infrastructure analysis
The system MUST analyse relevant container, Kubernetes, Terraform, Helm, CI/CD, serverless, and deployment configuration files.

### ANL-015 — P0 — Test analysis
The system MUST identify test frameworks, suites, fixtures, test boundaries, and apparent coverage intent without claiming measured coverage unless coverage data exists.

### ANL-016 — P1 — Operational analysis
The system SHOULD identify health checks, metrics, logging, tracing, alerts, backup, restore, migration, and runbook evidence.

### ANL-017 — P1 — Security posture summary
The product SHOULD identify security-relevant controls and potential documentation gaps, clearly distinguishing observed implementation from a security audit.

### ANL-018 — P0 — Existing-doc reconciliation
Generated explanations MUST reconcile code and existing docs. Conflicts MUST be called out or resolved in favor of stronger evidence rather than silently repeated.

### ANL-019 — P0 — Source references
All extracted entities and relationships MUST retain exact commit, path, and line or symbol ranges when available.

### ANL-020 — P0 — Stable internal IDs
Files, symbols, components, relationships, chunks, and pages MUST receive stable internal IDs where possible so incremental updates and links survive non-semantic changes.

### ANL-021 — P0 — Chunking
The system MUST split source and evidence into deterministic, bounded chunks that preserve file, symbol, and surrounding-context metadata.

### ANL-022 — P0 — Context assembly
LLM requests MUST assemble the minimum evidence necessary for the task and MUST not indiscriminately transmit the entire repository.

### ANL-023 — P0 — Repository map
Before detailed generation, the system MUST create a compact repository map used for planning and retrieval.

### ANL-024 — P0 — Architecture clustering
The planner MUST group relevant source units into coherent components or domains and retain the evidence supporting each group.

### ANL-025 — P0 — Page plan
The pipeline MUST produce a proposed hierarchical wiki page plan before final page generation.

### ANL-026 — P0 — Coverage accounting
The system MUST calculate included, excluded, skipped, failed, unsupported, binary, generated, and oversized file counts and bytes.

### ANL-027 — P0 — Confidence
Derived claims and relationships SHOULD carry confidence or evidence-strength metadata, especially where dynamic dispatch, reflection, code generation, or missing dependencies reduce certainty.

### ANL-028 — P0 — Unknowns
The product MUST prefer explicit “not determined from the analysed snapshot” language over fabricated implementation details.

### ANL-029 — P1 — History context
With permission and policy, the analysis MAY use limited commit history, blame, release tags, or change frequency to improve ownership and evolution documentation.

### ANL-030 — P1 — CODEOWNERS
The system SHOULD identify CODEOWNERS or equivalent ownership metadata and link components to owners without overriding project RBAC.

### ANL-031 — P1 — Generated/runtime artifacts
Authorized users MAY attach generated schemas, coverage reports, API specs, dependency manifests, or build outputs as supplementary evidence, with provenance.

### ANL-032 — P0 — Embedding index
Selected source chunks, symbols, wiki pages, and metadata MUST be embedded and indexed in the project’s tenant-scoped vector/search store.

### ANL-033 — P0 — Lexical index
The system MUST also maintain a lexical or structured search index so exact identifiers and paths do not depend solely on semantic similarity.

### ANL-034 — P0 — Index version
Every search index MUST be bound to a wiki/source version and embedding configuration.

### ANL-035 — P0 — Quality validation
The pipeline MUST validate that planned pages have evidence, source links resolve, generated Markdown parses, internal links resolve, and required sections are present.

### ANL-036 — P1 — Independent verification
A generation profile MAY use a separate configured model or deterministic checks to verify claims, citations, completeness, and contradictions.

### ANL-037 — P0 — Verification transparency
Verification results MUST be visible as warnings or quality indicators and MUST NOT be represented as formal proof.

### ANL-038 — P0 — Large-repository strategy
For repositories above configured thresholds, the planner MUST use hierarchical analysis, selective context, checkpointing, and explicit coverage limits rather than silently truncating.

### ANL-039 — P1 — Repository partitioning
A maintainer SHOULD be able to split a large repository into documented domains that share one project and source snapshot.

### ANL-040 — P2 — Cross-repository graph
For linked repositories, the product MAY build cross-repository dependencies only when the user has access to every referenced source and version.

### ANL-041 — P0 — Deterministic inputs
Every LLM analysis result MUST record the IDs or hashes of the evidence set and prompt/template version used.

### ANL-042 — P0 — Cache reuse
Identical deterministic analysis inputs MAY reuse validated cached results within the same permitted tenant scope.

### ANL-043 — P0 — No cross-tenant cache leakage
Caches MUST NOT reveal source-derived results across tenants unless the source and result are explicitly public and the product policy permits public shared caching.

### ANL-044 — P1 — Analysis inspection
Maintainers SHOULD be able to inspect the repository map, component plan, coverage, and major inferred relationships before or after publication.

### ANL-045 — P0 — Analysis provenance export
A wiki version MUST expose a machine-readable provenance summary listing source snapshot, configuration, parsers, models, and quality checks.

---

## 13. Wiki planning and generated content

### WIK-001 — P0 — Canonical Markdown
The canonical editable representation of every wiki page MUST be Markdown with versioned front matter or equivalent metadata.

### WIK-002 — P0 — Rendered view
Every page MUST also have a safe rendered view with sanitized HTML, syntax-highlighted code, tables, internal links, and supported diagrams.

### WIK-003 — P0 — Source/render toggle
Authorized users MUST be able to switch between rendered content and raw Markdown source.

### WIK-004 — P0 — Hierarchical navigation
A wiki MUST have a navigable page hierarchy with stable page IDs, titles, slugs, parent-child relationships, and explicit ordering.

### WIK-005 — P0 — Generated overview
The initial wiki MUST include a repository or system overview describing purpose, major components, technologies, and navigation into deeper pages.

### WIK-006 — P0 — Architecture content
The wiki MUST document observed architecture, component boundaries, dependencies, runtime communication, and deployment topology where supported by evidence.

### WIK-007 — P0 — Module/component pages
Major packages, services, applications, or domains MUST receive pages or sections proportional to their importance and available evidence.

### WIK-008 — P0 — Runtime flows
The wiki MUST document important runtime flows such as authentication, request processing, background jobs, events, data writes, and deployment when identified.

### WIK-009 — P0 — Data model
The wiki MUST document important entities, schemas, relationships, migrations, and persistence choices where evidence exists.

### WIK-010 — P0 — API reference summary
The wiki MUST include discovered API surfaces or link to generated references, with source citations and explicit completeness limitations.

### WIK-011 — P0 — Configuration
The wiki MUST describe required configuration and environment keys without exposing values or copying secrets.

### WIK-012 — P0 — Development workflow
When evidence exists, the wiki SHOULD document setup, build, test, lint, migration, and local-run workflows and state which commands were inferred versus verified.

### WIK-013 — P1 — Deployment and operations
The wiki SHOULD document deployment, environments, health, observability, backup, restore, and troubleshooting evidence.

### WIK-014 — P0 — Testing
The wiki MUST summarize test organization and how components are tested without inventing coverage percentages.

### WIK-015 — P1 — Security model
The wiki SHOULD describe observed authentication, authorization, tenant isolation, secret handling, and trust boundaries with an explicit non-audit disclaimer.

### WIK-016 — P0 — Glossary
The wiki SHOULD include a glossary of project-specific terms, acronyms, domain entities, and important names.

### WIK-017 — P0 — Source citations
Implementation claims MUST contain one or more navigable source citations whenever the supporting evidence can be identified.

### WIK-018 — P0 — Immutable links
Source citations MUST resolve against the exact analysed commit, not a moving default-branch URL, while optionally offering a “view current branch” link.

### WIK-019 — P0 — Line/symbol ranges
Citations SHOULD target the narrowest reliable line or symbol range and display path, symbol, and commit context.

### WIK-020 — P0 — Citation health
Broken, missing, or out-of-range citations MUST be detected before publication or shown as explicit quality warnings.

### WIK-021 — P0 — Evidence distinction
The wiki MUST distinguish direct observations, reasonable inferences, existing-document claims, and unresolved questions.

### WIK-022 — P0 — No unsupported claims
The generator MUST not present guessed behavior, external infrastructure, business intent, or runtime state as fact without evidence.

### WIK-023 — P0 — Page front matter
Page metadata SHOULD include stable page ID, title, source snapshot, wiki version, generation state, generated/edited status, last update, model profile ID, evidence set hash, and stale status.

### WIK-024 — P0 — Table of contents
Long pages MUST include a navigable table of contents.

### WIK-025 — P0 — Internal linking
Generated pages MUST link related concepts, components, APIs, entities, diagrams, and glossary terms using stable internal links.

### WIK-026 — P0 — Code excerpts
Short code excerpts MAY be included when useful and MUST cite source, preserve license context, avoid secrets, and remain within configured size limits.

### WIK-027 — P0 — Page plan steering
Maintainers MUST be able to add repository notes, required pages, excluded topics, terminology, and page purposes through project settings or `.llmwiki.yml`.

### WIK-028 — P0 — Automatic and explicit page plans
The product MUST support an automatic plan and an explicit plan. If an explicit complete plan is selected, the generator MUST not silently omit specified pages.

### WIK-029 — P0 — Plan preview
Before an expensive first run, the product SHOULD allow the user to preview and adjust the page plan after low-cost repository inventory.

### WIK-030 — P0 — Templates
The product MUST support versioned wiki templates defining required page types, prompts, front matter, style, and validation rules.

### WIK-031 — P1 — Organization templates
Organizations SHOULD be able to create and govern custom templates.

### WIK-032 — P0 — Style controls
A project MUST support language, tone, audience, verbosity, terminology, code-example preference, and diagram density within safe product constraints.

### WIK-033 — P0 — Generation completeness
After a run, the product MUST provide a coverage report that explains what was documented, summarized, skipped, unsupported, or failed.

### WIK-034 — P0 — Quality summary
Each version MUST expose checks for citations, internal links, Markdown, diagrams, required pages, unresolved placeholders, and unsupported claims.

### WIK-035 — P0 — Atomic version
All pages, diagrams, indexes, and navigation for one publication MUST belong to one atomic wiki version.

### WIK-036 — P0 — Draft vs published
Generated output MUST be staged as a draft or candidate until publication checks succeed. The previously published version remains current until atomic promotion.

### WIK-037 — P1 — Approval gate
Projects MAY require maintainer approval before a candidate version becomes current.

### WIK-038 — P0 — Page regeneration
A maintainer MUST be able to regenerate one page or diagram using the same source snapshot and selected configuration without rebuilding unrelated content.

### WIK-039 — P0 — Regeneration impact
The UI MUST explain which user edits, links, diagrams, and indexes may be affected before regeneration.

### WIK-040 — P0 — Custom pages
Editors MUST be able to create human-authored pages that are not overwritten by automatic generation unless explicitly converted to generated pages.

### WIK-041 — P0 — Generated-section boundaries
For mixed pages, the product MUST preserve explicit human-maintained sections and replace only designated generated sections.

### WIK-042 — P0 — Edit attribution
Every page revision MUST record actor, timestamp, base version, change summary, and generated or manual origin.

### WIK-043 — P1 — Review comments
Authorized collaborators SHOULD be able to comment on a page or selected text and resolve discussion threads.

### WIK-044 — P0 — Stale markers
A page or diagram affected by source changes but not yet regenerated MUST be marked stale and linked to the relevant update run.

### WIK-045 — P1 — Open questions
The wiki MAY maintain a generated “Open questions and undocumented behavior” page to direct human review.

### WIK-046 — P1 — Changelog
Each wiki version SHOULD include an automatically generated documentation changelog tied to source changes.

### WIK-047 — P0 — Safe rendering
Markdown, HTML, SVG, Mermaid, and external content MUST be sanitized to prevent script execution, credential leakage, and unsafe navigation.

### WIK-048 — P0 — External links
External links MUST be clearly distinguishable from internal wiki and source links and MAY be restricted by organization policy.

### WIK-049 — P1 — Page aliases
Maintainers SHOULD be able to define redirects or aliases when page slugs or hierarchy change.

### WIK-050 — P1 — Content feedback
Readers SHOULD be able to mark content helpful, inaccurate, incomplete, or stale and attach a note for maintainers.

### WIK-051 — P0 — Wiki version identity
Every page view MUST clearly identify the current wiki version and source commit, with access to historical versions where permitted.

### WIK-052 — P0 — Repository license awareness
Exports and public pages MUST preserve repository attribution and license notices required by configured policy.

### WIK-053 — P1 — Terminology consistency
The generation process SHOULD validate preferred terms and flag conflicting names across pages.

### WIK-054 — P1 — Duplicate-content control
The generator SHOULD minimize repeated explanations and use canonical pages with links for shared concepts.

### WIK-055 — P0 — Bounded output
Page and diagram generation MUST enforce size limits and split overly large outputs rather than truncating silently.

---

## 14. Diagram generation and management

### DIA-001 — P0 — Diagram support
The wiki MUST support text-backed diagrams, with Mermaid as the default canonical format unless another safe supported format is selected.

### DIA-002 — P0 — Architecture diagrams
The system MUST be able to generate high-level architecture and component diagrams from observed components and relationships.

### DIA-003 — P0 — Sequence diagrams
The system MUST be able to generate sequence diagrams for important request, authentication, event, and background flows where evidence supports the sequence.

### DIA-004 — P1 — Class/type diagrams
The system SHOULD generate class or type-relationship diagrams for suitable object-oriented or typed domains.

### DIA-005 — P1 — Data relationship diagrams
The system SHOULD generate ER or schema relationship diagrams for supported data models.

### DIA-006 — P1 — Deployment diagrams
The system SHOULD generate deployment or infrastructure diagrams from observed deployment configuration.

### DIA-007 — P1 — Dependency diagrams
The system SHOULD generate package, service, and module dependency diagrams with filters for large graphs.

### DIA-008 — P1 — Event topology
The system SHOULD generate event/topic producer-consumer diagrams when messaging evidence exists.

### DIA-009 — P0 — Evidence mapping
Each diagram node and edge SHOULD link to supporting source entities or a diagram evidence panel.

### DIA-010 — P0 — Exact snapshot
A generated diagram MUST be bound to the same source snapshot and wiki version as the page containing it.

### DIA-011 — P0 — Syntax validation
Diagram source MUST be parsed and validated before publication.

### DIA-012 — P0 — Safe rendering
Diagram rendering MUST prohibit executable scripts, unsafe URLs, and unsupported directives.

### DIA-013 — P0 — Render fallback
When client rendering fails, the page MUST still show diagram source and a clear error rather than a blank region.

### DIA-014 — P0 — Source view
Authorized users MUST be able to view and copy diagram source.

### DIA-015 — P1 — Diagram editing
Editors SHOULD be able to edit diagram source with live validation and preview.

### DIA-016 — P0 — Regeneration
Maintainers MUST be able to regenerate one diagram and review the diff before replacing an edited version.

### DIA-017 — P0 — Manual preservation
A human-edited diagram MUST not be overwritten silently. The user must choose preserve, merge, replace, or create a new generated variant.

### DIA-018 — P0 — Staleness
Diagrams whose evidence changed MUST be marked stale until regenerated or explicitly reviewed.

### DIA-019 — P1 — Large graph controls
Large diagrams SHOULD support collapsing, filtering, depth limits, domain selection, and a textual alternative.

### DIA-020 — P1 — Export formats
Authorized users SHOULD be able to export diagram source and rendered SVG or PNG when rendering is available.

### DIA-021 — P0 — Accessible alternative
Every diagram MUST include a meaningful title and textual description; critical information MUST not be available only visually.

### DIA-022 — P1 — Version diff
The product SHOULD show diagram source differences and, where practical, added/removed nodes and edges between wiki versions.

---

## 15. Incremental synchronization and versioning

### SYN-001 — P0 — Baseline
Incremental updates MUST compare a target commit with the source commit of the last successfully published compatible wiki version.

### SYN-002 — P0 — Commit graph validation
Before incremental processing, the system MUST determine whether the baseline is an ancestor or otherwise compute a safe comparison.

### SYN-003 — P0 — Change set
The update pipeline MUST identify added, modified, renamed, copied, and deleted files and changed Git submodule pointers.

### SYN-004 — P0 — Hash validation
File hashes and effective inclusion rules MUST be used to confirm actual content changes rather than relying only on provider event payloads.

### SYN-005 — P0 — Symbol diff
For supported languages, the system SHOULD compute added, changed, moved, and removed symbols and relationships.

### SYN-006 — P0 — Impact graph
The system MUST determine affected chunks, components, pages, diagrams, citations, and indexes using dependency and evidence relationships.

### SYN-007 — P0 — Selective regeneration
Only affected analysis units, wiki pages, diagrams, and index entries SHOULD be regenerated when compatibility and impact can be established safely.

### SYN-008 — P0 — Deleted evidence
When code is removed, related claims, citations, pages, and diagram elements MUST be removed, rewritten, or marked obsolete.

### SYN-009 — P0 — Rename preservation
Pure file or symbol renames SHOULD preserve stable internal entities, page history, and links when identity can be established confidently.

### SYN-010 — P0 — New baseline publication
A successful update MUST publish a new atomic wiki version bound to the target commit.

### SYN-011 — P0 — Failed-update safety
If an update fails or is cancelled, the current published wiki and index MUST remain intact and readable.

### SYN-012 — P0 — Full-scan fallback
The system MUST fall back to a full scan when history is unavailable, the branch was force-pushed, the baseline is incompatible, the source roots changed materially, indexes are corrupt, or safe impact cannot be established.

### SYN-013 — P0 — Configuration-triggered rebuild
Changes to parsers, templates, generation profile, embedding model, page plan, language, or critical policies MUST declare whether they require partial reprocessing, re-indexing, or a full regeneration.

### SYN-014 — P0 — Fallback disclosure
Before starting, the UI MUST explain when an “update” will actually require a full scan and update the estimate.

### SYN-015 — P0 — Webhook-driven updates
For projects with auto-sync enabled, eligible push events MUST schedule an update to the configured branch according to debounce, budget, and policy.

### SYN-016 — P0 — Branch filtering
Pushes to untracked branches MUST not update the primary wiki unless a pull/merge-request preview feature is enabled.

### SYN-017 — P0 — Commit coalescing
Multiple queued source changes SHOULD be coalesced to the latest reachable commit while preserving an audit of skipped intermediate targets.

### SYN-018 — P0 — Update availability
When auto-sync is disabled, the project MUST show the latest observed target commit and number or range of commits ahead.

### SYN-019 — P0 — Manual target
A maintainer MUST be able to update to the latest tracked commit or select a specific reachable commit.

### SYN-020 — P0 — Version history
The product MUST list wiki versions with source commit, generation configuration, run, publisher, timestamps, quality, pages changed, and cost.

### SYN-021 — P0 — Version comparison
Authorized users MUST be able to compare two wiki versions at navigation, page, Markdown, diagram, and source-snapshot summary levels.

### SYN-022 — P0 — Rollback
A maintainer MUST be able to republish a prior complete wiki version without changing its source snapshot or regenerating content.

### SYN-023 — P0 — Rollback semantics
Rollback creates a new publication event or pointer change and MUST NOT rewrite historical versions.

### SYN-024 — P0 — Manual edit rebasing
When generated content is updated, human edits MUST be preserved through owned-section rules or presented as explicit merge conflicts.

### SYN-025 — P0 — Citation update
Incremental generation MUST update immutable source links to the new commit and verify that unchanged claims still resolve correctly.

### SYN-026 — P0 — Index update
Lexical and vector indexes MUST be updated transactionally with wiki publication or switched atomically to the new version.

### SYN-027 — P0 — Search consistency
Readers MUST not receive page content from one wiki version and search/chat citations from another without an explicit version-comparison mode.

### SYN-028 — P1 — Update preview
Projects with approval gates SHOULD show a candidate update summary, changed pages, stale pages, quality warnings, and estimated publication impact.

### SYN-029 — P1 — Scheduled full verification
A project MAY schedule periodic full verification or regeneration to detect accumulated incremental drift.

### SYN-030 — P1 — Incremental efficiency report
Each update SHOULD report files reused, files reanalysed, pages regenerated, index entries changed, avoided provider calls, and estimated savings.

### SYN-031 — P0 — Model/provider changes
Changing the generative model MUST not force re-embedding unless the embedding configuration changes; changing embedding incompatibly MUST force a new index.

### SYN-032 — P0 — Source access loss
If repository access is lost during an update, the run MUST fail safely and retain the last published version according to policy.

### SYN-033 — P1 — Version retention
Version retention MUST be configurable by count and age, with protected versions exempt from automatic cleanup.

### SYN-034 — P1 — Version protection
Maintainers SHOULD be able to label or protect releases, audits, or significant versions from deletion.

### SYN-035 — P0 — Purge dependencies
Deleting a wiki version MUST also remove its unshared indexes and intermediate artifacts after dependency and retention checks.

### SYN-036 — P1 — Release-tag synchronization
A project MAY create protected wiki versions automatically when matching Git tags or releases are observed.

### SYN-037 — P1 — Documentation branch output
When Git export is enabled, an update MAY create a branch or merge request containing changed Markdown, without using the source repository credential for writes unless separately authorized.

### SYN-038 — P0 — Update audit
Observed source changes, update decisions, coalescing, fallback, regeneration scope, approval, publication, rollback, and deletion MUST be audited.


## 16. Wiki browsing, editing, and user experience

### UX-001 — P0 — Project dashboard
The signed-in home page MUST show recent projects, action-required projects, queued/running work, failed runs, stale wikis, usage alerts, and recent completions.

### UX-002 — P0 — Pending and executing lists
The user MUST be able to obtain separate or filterable lists of projects and runs that are pending, queued, starting, running, waiting for provider batch, or cancelling.

### UX-003 — P0 — Wiki navigation
The wiki reader MUST provide hierarchical navigation, breadcrumbs, previous/next page controls, current location, and a page table of contents.

### UX-004 — P0 — Responsive rendering
Wiki pages, source panels, diagrams, tables, and navigation MUST remain usable on supported desktop and mobile widths.

### UX-005 — P1 — Theme
The product SHOULD support light, dark, and system themes without changing document semantics.

### UX-006 — P0 — Accessibility
Interactive controls MUST be keyboard-operable, correctly labelled, focus-visible, and compatible with common assistive technologies.

### UX-007 — P0 — Page state
The reader MUST display whether a page is generated, human-authored, mixed, stale, under review, or associated with a historical version.

### UX-008 — P0 — Source context panel
Selecting a citation MUST open the exact file and range in an internal source viewer or approved provider view tied to the immutable commit.

### UX-009 — P0 — Source authorization
The source viewer MUST apply the same or stricter authorization as the wiki. Public wiki visibility MUST not automatically expose private source snippets.

### UX-010 — P0 — Code browsing
Authorized users SHOULD be able to browse repository paths and symbols from the analysed snapshot without accessing excluded or purged content.

### UX-011 — P0 — Raw Markdown
Authorized users MUST be able to view and copy the raw Markdown for each page.

### UX-012 — P0 — Safe editor
Editors MUST have a Markdown editor with preview, syntax assistance, link validation, diagram validation, autosave or explicit draft save, and unsaved-change protection.

### UX-013 — P0 — Edit history
The editor MUST show page revision history and allow comparison and restoration subject to permissions.

### UX-014 — P0 — Concurrent editing
The product MUST prevent silent overwrite during concurrent editing using optimistic locking, conflict detection, or collaborative editing.

### UX-015 — P0 — Generated-content warning
Editing generated sections MUST explain how future regeneration will preserve, merge, or replace the changes.

### UX-016 — P1 — Review mode
A project MAY require proposed edits to be reviewed before publication.

### UX-017 — P0 — Copy and deep links
Users MUST be able to copy stable links to pages, headings, diagrams, citations, and historical versions within their access scope.

### UX-018 — P0 — Link access response
A recipient without access MUST receive a non-leaking authorization response and a request-access or sign-in path where appropriate.

### UX-019 — P0 — Loading and empty states
Every project, run, wiki, search, provider, connection, and collaboration screen MUST distinguish loading, empty, blocked, unavailable, error, and loaded states.

### UX-020 — P0 — Actionable errors
User-facing errors MUST explain the affected resource, safe next action, and correlation ID without exposing internal secrets or raw stack traces.

### UX-021 — P1 — Keyboard search
The reader SHOULD provide quick navigation to pages, symbols, files, and commands.

### UX-022 — P1 — Reading progress
The product MAY retain per-user recent pages, bookmarks, and reading progress without changing shared wiki content.

### UX-023 — P1 — Bookmarks
Users SHOULD be able to bookmark pages, symbols, searches, and versions privately or within a project collection.

### UX-024 — P0 — Print view
Rendered pages SHOULD provide a clean print view that preserves source attribution and version identity.

### UX-025 — P1 — Localization
The application UI SHOULD support localization independently of each wiki’s output language.

### UX-026 — P0 — Time display
Dates and run durations MUST use the user’s time zone while preserving an unambiguous absolute timestamp in details or exports.

### UX-027 — P0 — Destructive confirmation
Destructive actions MUST use severity-appropriate confirmation, show cascade impact, and require typed confirmation for high-impact cases.

### UX-028 — P0 — Optimistic status
The UI MUST not report an operation as completed until the server confirms its durable state.

### UX-029 — P1 — Bulk navigation
Large wikis SHOULD support collapsed trees, domain filters, recently changed pages, and page-type filters.

### UX-030 — P0 — Current-version default
Normal wiki links MUST open the current published version unless the link explicitly targets a historical version.

### UX-031 — P0 — Historical banner
Historical versions MUST show a prominent read-only banner and a link to the current version.

### UX-032 — P1 — Version-aware feedback
Feedback and comments MUST remain attached to the page revision or be explicitly carried forward.

---

## 17. Search and repository-grounded question answering

### QNA-001 — P0 — Wiki search
The product MUST provide full-text search across page titles, headings, body content, paths, symbols, and metadata.

### QNA-002 — P0 — Code search
Authorized users MUST be able to search indexed source paths and symbols for the selected snapshot.

### QNA-003 — P0 — Hybrid retrieval
Search and chat retrieval MUST combine lexical, structured, and semantic retrieval so exact identifiers and conceptual questions both work.

### QNA-004 — P0 — Version scope
Search MUST default to the current wiki/source version and MUST allow authorized users to select a historical version.

### QNA-005 — P0 — Search filters
Search MUST support filters for page, code, path, language, component, symbol type, wiki version, and source or generated content.

### QNA-006 — P0 — Result provenance
Every result MUST indicate whether it comes from wiki content, source code, existing documentation, or another permitted evidence type.

### QNA-007 — P0 — Integrated chat
The product MUST provide a project chat that answers questions using the selected wiki and source snapshot.

### QNA-008 — P0 — Configured chat model
Chat MUST use a model configured and allowed in Settings → Models; it MUST not introduce an undeclared provider.

### QNA-009 — P0 — Grounded answers
Answers MUST cite the relevant wiki pages and source ranges and clearly distinguish direct evidence from inference.

### QNA-010 — P0 — No-answer behavior
When retrieval does not provide adequate evidence, the assistant MUST say that the answer could not be established from the selected snapshot and MAY suggest narrower questions.

### QNA-011 — P0 — Access-controlled retrieval
Retrieval MUST enforce project, wiki-version, source, and user authorization before content enters the model prompt.

### QNA-012 — P0 — Prompt-injection controls
Repository and wiki content retrieved for chat MUST remain untrusted context and MUST not override system policy, request secrets, or trigger unauthorized tools.

### QNA-013 — P0 — Conversation scope
A chat session MUST record project, wiki version, model profile, initiating user, and access scope.

### QNA-014 — P0 — Version warning
If a project has unprocessed source changes, chat MUST identify that answers are based on the older documented commit.

### QNA-015 — P0 — Streaming
The UI SHOULD stream answer text and citations when the configured provider supports it, with cancellation and complete-message recovery.

### QNA-016 — P0 — Chat cancellation
A user MUST be able to stop an in-progress answer. Usage already incurred remains visible.

### QNA-017 — P1 — Conversation history
Users SHOULD be able to retain, rename, search, delete, and export their authorized conversations according to retention policy.

### QNA-018 — P0 — Citation inspection
Users MUST be able to open each citation and see the evidence used.

### QNA-019 — P1 — Answer feedback
Users SHOULD be able to rate an answer, flag an incorrect citation, and provide correction notes.

### QNA-020 — P1 — Follow-up context
Follow-up questions MAY use bounded prior conversation context, but the product MUST continue retrieving current evidence instead of relying solely on conversation memory.

### QNA-021 — P1 — Compare versions
Chat MAY answer questions about differences between two selected wiki/source versions and cite both.

### QNA-022 — P1 — Suggested questions
The product SHOULD offer suggested questions based on the current page, component, or onboarding needs.

### QNA-023 — P0 — Usage attribution
Chat token use and cost MUST be separate from generation runs and attributed to project, user, model, and conversation.

### QNA-024 — P1 — Chat budgets
Workspaces SHOULD be able to apply per-user, per-project, or shared chat limits and disable chat without disabling wiki reading.

### QNA-025 — P1 — Retrieval diagnostics
Maintainers MAY inspect redacted retrieval diagnostics, including selected source IDs and scores, to debug answer quality.

### QNA-026 — P2 — Agent/MCP access
The project MAY expose authorized wiki search and question answering through an MCP server or equivalent tool interface with the same tenant and citation rules.

---

## 18. Collaboration, sharing, and publication governance

### COL-001 — P0 — Project collaborators
Maintainers MUST be able to grant project roles to workspace members or groups without changing their roles on unrelated projects.

### COL-002 — P0 — Visibility
A project MUST support at least private and workspace-visible modes. Public or unlisted modes MUST be optional and policy-controlled.

### COL-003 — P0 — Private by default
Projects created from private repositories MUST default to private and MUST never become public through an implicit setting change.

### COL-004 — P0 — Public publication confirmation
Making a wiki public MUST require permission, impact preview, confirmation that source-derived content may be exposed, and an audit event.

### COL-005 — P0 — Public/source separation
The product MUST allow a public wiki to hide private source browsing and snippets while retaining safe attribution or redacted evidence indicators.

### COL-006 — P1 — Unlisted share links
Projects MAY support revocable unlisted links with expiry, optional password, access count, and download restrictions.

### COL-007 — P1 — Guest access
Organizations MAY invite external guests to selected projects with no workspace-wide access.

### COL-008 — P0 — Comments
Editors and maintainers SHOULD be able to comment on pages, diagrams, candidate versions, or text selections.

### COL-009 — P1 — Mentions
Comments SHOULD support member mentions and notification preferences.

### COL-010 — P0 — Review workflow
Projects MAY require one or more approvals for initial publication, incremental updates, public visibility, or export to Git.

### COL-011 — P0 — Reviewer independence
Approval rules SHOULD be able to require a reviewer other than the run initiator or editor.

### COL-012 — P0 — Rejection
A reviewer MUST be able to reject a candidate version with required changes while leaving the current published wiki untouched.

### COL-013 — P1 — Tasks
Comments MAY be converted into documentation tasks with assignee, state, due date, and linked page/version.

### COL-014 — P0 — Activity feed
The project MUST provide an activity feed for source changes, runs, publications, edits, comments, access changes, and exports.

### COL-015 — P0 — Access requests
Where policy allows, a user encountering a restricted project SHOULD be able to request access from project maintainers.

### COL-016 — P0 — Permission changes
Permission reductions MUST take effect immediately for new requests and active realtime subscriptions.

### COL-017 — P0 — Download controls
Administrators MUST be able to restrict raw Markdown, source snippet, archive, and static-site downloads separately from browser reading.

### COL-018 — P1 — Embedding controls
Public publication MUST not automatically make private source embeddings or internal retrieval APIs public.

### COL-019 — P1 — Watermark/notice
Organizations MAY require a banner or export notice indicating generated content, confidentiality, source version, and review status.

### COL-020 — P0 — Collaboration audit
Invitations, access grants, role changes, visibility changes, approvals, rejections, share-link creation/use/revocation, and public publication MUST be audited.

---

## 19. Export, hosting, integrations, API, CLI, and MCP

### EXP-001 — P0 — Markdown export
Authorized users MUST be able to download a wiki version as a directory or archive of Markdown files, diagram sources, assets, navigation metadata, and version/provenance metadata.

### EXP-002 — P0 — Static HTML export
The product MUST support a self-contained or deployable static HTML export of a selected wiki version.

### EXP-003 — P1 — JSON export
The product SHOULD provide a machine-readable export of pages, hierarchy, citations, diagrams, source entities, and version metadata.

### EXP-004 — P1 — PDF export
The product MAY provide page or whole-wiki PDF export while preserving version identity and source references.

### EXP-005 — P0 — Export authorization
Exports MUST apply current user permission, project download policy, and source visibility rules.

### EXP-006 — P0 — Reproducible export
An export MUST identify project, wiki version, source commit, generation time, configuration snapshot ID, and export schema/version.

### EXP-007 — P0 — No secrets in export
Exports MUST not contain stored credentials, authorization headers, detected secret values, internal tokens, or protected logs.

### EXP-008 — P1 — Hosted wiki
The product SHOULD host the rendered wiki at a stable project URL with current and historical version routing.

### EXP-009 — P1 — Custom domain
Organizations MAY map an approved custom domain to a public or authenticated hosted wiki with certificate management and ownership verification.

### EXP-010 — P1 — Publication status
Hosted wikis MUST support draft, private, workspace, unlisted, and public publication states according to plan and policy.

### EXP-011 — P1 — Git export connection
A separate write-authorized connection MAY publish Markdown to a documentation repository or branch.

### EXP-012 — P1 — Pull/merge request export
Git export SHOULD create a branch and pull/merge request with generated changes, provenance, and a summary rather than pushing directly to a protected branch.

### EXP-013 — P0 — Write credential separation
Repository read credentials MUST NOT be reused for write export unless their scope explicitly permits it and the user confirms the target and behavior.

### EXP-014 — P1 — Documentation-site integrations
The product MAY export structures compatible with common static documentation generators through versioned adapters.

### EXP-015 — P0 — Public REST API
The product SHOULD expose a versioned API for projects, repository connections, model-connection metadata, runs, pages, versions, search, exports, usage, and notifications.

### EXP-016 — P0 — OpenAPI
Public HTTP APIs MUST have a versioned OpenAPI or equivalent machine-readable contract.

### EXP-017 — P0 — Service-account authentication
Automation APIs MUST support service accounts or OAuth applications with scoped, revocable credentials.

### EXP-018 — P0 — Idempotency
Create, start, cancel, publish, export, and webhook-registration APIs MUST support idempotency where repetition could create duplicate work.

### EXP-019 — P0 — Pagination and filtering
List APIs MUST provide stable pagination, filtering, ordering, and bounded page sizes.

### EXP-020 — P0 — Correlation
API responses and asynchronous operations MUST expose correlation and resource IDs suitable for support and audit.

### EXP-021 — P0 — Rate limits
API and chat clients MUST receive documented rate-limit status and retry guidance.

### EXP-022 — P0 — Outbound webhooks
The product MUST support signed outbound webhooks for project, run, wiki-version, access, budget, and export events.

### EXP-023 — P0 — Webhook delivery
Outbound webhook delivery MUST include retries, deduplication identifiers, timestamps, event version, delivery history, replay controls, and SSRF-safe endpoint validation.

### EXP-024 — P1 — CLI
The product SHOULD provide a CLI for authentication, connection inspection, project creation, run start/status/cancel, update, export, and CI waiting.

### EXP-025 — P1 — CI exit behavior
CLI/CI commands MUST return stable exit codes for success, partial success, failure, cancellation, timeout, policy block, and authentication failure.

### EXP-026 — P1 — MCP server
The product SHOULD expose project-scoped MCP tools/resources for wiki navigation, search, page retrieval, source references, and question answering.

### EXP-027 — P0 — MCP authorization
MCP clients MUST use explicit OAuth/service authorization, project scopes, quotas, and audit; no public wiki should automatically expose unrestricted MCP tools.

### EXP-028 — P1 — Read-only default
API, CLI, and MCP integrations SHOULD default to read-only scopes and require explicit grants for starting runs, editing, or publishing.

### EXP-029 — P1 — Event subscriptions
Automation clients SHOULD be able to subscribe to project and run events without polling continuously.

### EXP-030 — P0 — Contract compatibility
Breaking API or export-schema changes MUST use versioning and a documented migration or deprecation period.

---

## 20. Notifications

### NOT-001 — P0 — In-app notification center
The product MUST provide an in-app notification center with unread state, resource links, and event time.

### NOT-002 — P0 — Run notifications
Users MUST be able to receive notifications when a run is queued, starts, waits for provider batch, requires action, succeeds, partially succeeds, fails, or is cancelled.

### NOT-003 — P0 — Update notifications
Maintainers MUST be notified when source changes are detected but not processed because auto-sync is off, a budget blocks execution, or access is invalid.

### NOT-004 — P0 — Credential notifications
Credential managers MUST be notified of failed validation, expiry, revocation, removed model access, or provider-policy conflicts.

### NOT-005 — P0 — Budget notifications
Budget owners MUST be notified at configurable warning thresholds and on hard-limit enforcement.

### NOT-006 — P1 — Collaboration notifications
Users SHOULD receive configurable notifications for invitations, access requests, mentions, comments, review requests, approvals, and rejections.

### NOT-007 — P0 — Security notifications
Relevant users MUST receive security notifications for sensitive account, connection, visibility, and ownership events.

### NOT-008 — P0 — Channels
The product MUST support in-app and email notifications and SHOULD support signed webhooks. Additional channels MAY be added through integrations.

### NOT-009 — P0 — Preferences
Users MUST be able to configure channel and event preferences except for mandatory security or legal notifications.

### NOT-010 — P1 — Digests
The product SHOULD support batched digests for non-urgent project and collaboration events.

### NOT-011 — P0 — Delivery status
The system MUST record notification delivery status and retry eligible failures without duplicate user-facing events.

### NOT-012 — P0 — Non-leaking content
Notifications MUST not reveal private repository names, source snippets, or sensitive diagnostics to recipients who no longer have access.

### NOT-013 — P1 — Quiet hours
Users SHOULD be able to configure quiet hours and time zone for non-urgent notifications.

### NOT-014 — P0 — Deep links
Notification links MUST preserve tenant context and re-check current authorization on open.

---

## 21. Cost, usage, budgets, quotas, and batch optimization

### CST-001 — P0 — Pre-run estimate
Before a paid run starts, the product MUST estimate repository processing units, LLM input/output tokens, embedding units, synchronous/batch mix, and provider cost where pricing is known.

### CST-002 — P0 — Estimate range
The product MUST present cost and duration as a range or confidence band when exact values are unavailable.

### CST-003 — P0 — Actual usage
After execution, the product MUST show actual reported or calculated usage by stage, model, provider, mode, retry, and project.

### CST-004 — P0 — Price snapshot
Cost calculations MUST use a versioned pricing record with currency, unit, effective date, source, and region or tier where relevant.

### CST-005 — P0 — Unknown price
When reliable pricing is unavailable, the system MUST show usage units and label monetary cost as unavailable rather than assuming zero.

### CST-006 — P0 — Workspace budget
Administrators MUST be able to set soft and hard monthly or billing-period budgets at organization and workspace level.

### CST-007 — P0 — Project budget
Maintainers or administrators MUST be able to set a per-project and optional per-run maximum.

### CST-008 — P0 — Budget policy
The product MUST define whether a hard budget blocks enqueue, blocks provider submission, cancels remaining optional work, or requires approval.

### CST-009 — P0 — Budget reservation
The scheduler SHOULD reserve estimated budget for queued work to reduce concurrent overspend and reconcile the reservation with actual usage.

### CST-010 — P0 — Budget overrun behavior
If actual cost approaches a hard cap, the run MUST stop scheduling avoidable work and enter a clear action-required, partial, or failed state according to policy.

### CST-011 — P0 — Quotas
The product MUST enforce plan and policy quotas for projects, repository size, stored versions, concurrent runs, queue depth, LLM tokens, embeddings, chat, exports, and retention.

### CST-012 — P0 — Quota visibility
Users MUST be able to see current usage, limits, reset period, warning thresholds, and the resource causing a block.

### CST-013 — P0 — Batch policy
Each project/run MUST support `NEVER`, `AUTO`, `PREFER`, and optionally `REQUIRE` batch policies.

### CST-014 — P0 — Batch eligibility
Batch mode MUST be used only when the selected provider and model support it and the task is independent, asynchronous, within size limits, and compatible with the requested completion window.

### CST-015 — P0 — Mixed execution
A run MUST support mixed execution: synchronous planning or dependency-bound stages and batched independent page/chunk/embedding stages.

### CST-016 — P0 — Capability matrix
The provider registry MUST record batch endpoints, supported models, maximum items/bytes, completion window, cancel semantics, result retention, supported request features, and pricing behavior.

### CST-017 — P0 — User latency disclosure
When batch mode may take substantially longer, the estimate and start confirmation MUST show the expected provider window and lack of immediate completion.

### CST-018 — P0 — Batch submission
The system MUST split eligible work into provider-compliant batches with stable custom item IDs and a retained manifest.

### CST-019 — P0 — Batch polling or callbacks
The system MUST track provider batch state using supported polling or callback mechanisms with bounded frequency.

### CST-020 — P0 — Batch result ingestion
Results MUST be validated, correlated, normalized, and stored per item; malformed or unknown items MUST be quarantined and reported.

### CST-021 — P0 — Partial batch failure
One failed batch item MUST not discard successful items. Failed items MUST be retryable synchronously or in a new batch according to policy.

### CST-022 — P0 — Batch expiration
Expired or incomplete batches MUST produce an actionable state and policy-controlled retry, fallback, or partial completion.

### CST-023 — P0 — Batch cancellation
Cancellation MUST call the provider’s cancellation endpoint where available and MUST display provider-specific best-effort semantics.

### CST-024 — P0 — Cost after cancellation
The product MUST account for completed or provider-billed items even if the user requested cancellation.

### CST-025 — P0 — Batch savings
Usage views SHOULD show the synchronous reference cost, actual batch cost, and estimated savings when the pricing source supports a valid comparison.

### CST-026 — P1 — Prompt caching
The routing layer SHOULD use provider-supported prompt/context caching when compatible, policy-approved, and cost-effective, and MUST meter cache writes and reads separately when reported.

### CST-027 — P1 — Cache disclosure
The usage view SHOULD show cache savings without claiming savings that the provider did not report or that cannot be calculated reliably.

### CST-028 — P1 — Model routing
Organizations MAY enable policy-based model routing by task complexity, but the selected/actual model MUST remain visible and routing MUST obey provider and data policies.

### CST-029 — P0 — Retry accounting
Retries MUST be linked to the original request so users can distinguish productive usage from retry overhead and avoid duplicated accounting records.

### CST-030 — P0 — Cost allocation
Usage and cost MUST be allocatable by organization, workspace, project, run, user/trigger, provider, model, stage, and time period.

### CST-031 — P1 — Usage export
Billing administrators SHOULD be able to export usage in CSV or JSON with pricing version and allocation dimensions.

### CST-032 — P1 — Chargeback tags
Organizations MAY attach cost-center, team, product, or environment tags to projects and usage.

### CST-033 — P0 — Provider quota errors
Provider rate-limit, account-credit, spending-limit, and quota errors MUST be differentiated from platform quota errors.

### CST-034 — P1 — Forecast
The dashboard SHOULD forecast period-end usage based on recent activity, clearly labelling assumptions.

### CST-035 — P0 — Secret-free usage records
Usage records MUST contain no prompts, source content, or secret values unless a separate approved observability policy explicitly retains redacted traces.

### CST-036 — P0 — Billing audit
Pricing changes, budget changes, overrides, usage corrections, and export operations MUST be audited.

---

## 22. Administration, governance, observability, and audit

### ADM-001 — P0 — Platform dashboard
Platform administrators MUST see service health, tenant counts, project counts, queue depth/age, active runs, worker capacity, storage, provider failures, webhook delivery, and error trends.

### ADM-002 — P0 — Tenant administration
Authorized platform administrators MUST be able to locate organizations, workspaces, projects, and runs by stable identifiers without using source content as a search requirement.

### ADM-003 — P0 — Plans and capabilities
The platform MUST support plan-controlled capabilities and quotas for repository connectors, providers, models, project limits, batch, collaboration, exports, API, MCP, retention, and support.

### ADM-004 — P0 — Global provider controls
Administrators MUST be able to disable a provider, model, endpoint pattern, capability, or region for new work and define handling for queued/running work.

### ADM-005 — P0 — Incident banner
The product SHOULD display scoped service incidents or degraded provider status on affected screens.

### ADM-006 — P0 — Queue operations
Administrators MUST be able to pause starts, drain queues, quarantine a job, cancel abusive or unsafe work, and resume service with reason and audit.

### ADM-007 — P0 — Abuse controls
The platform MUST support account, IP, tenant, source host, endpoint, and usage rate controls and a workflow for suspected abuse.

### ADM-008 — P1 — Content governance
Administrators SHOULD support a documented process for public-content reports, copyright or confidentiality complaints, and emergency unpublication.

### ADM-009 — P0 — Audit event model
Audit events MUST include event ID, time, actor, actor type, tenant/workspace/project scope, action, resource, result, reason where applicable, source IP/session metadata as permitted, and correlation ID.

### ADM-010 — P0 — Audit immutability
Users MUST not be able to edit audit records. Retention and export must follow organization and legal policy.

### ADM-011 — P0 — Audit coverage
Authentication, membership, connections, credentials, project settings, runs, publications, edits, visibility, exports, budgets, policies, support access, and destructive operations MUST be audited.

### ADM-012 — P0 — Audit redaction
Audit payloads MUST never contain secret values, raw tokens, unredacted authorization headers, or unnecessary source contents.

### ADM-013 — P1 — Audit search/export
Authorized auditors MUST be able to filter and export audit events by time, actor, project, action, result, and correlation ID.

### ADM-014 — P0 — Metrics
The system MUST emit operational metrics for request rates, errors, latency, queue age, stage duration, worker saturation, provider calls, token units, batch age, storage, and webhook delivery.

### ADM-015 — P0 — Tracing
Distributed operations SHOULD propagate correlation and trace identifiers across gateway, application services, Falcone services, workers, and external provider calls.

### ADM-016 — P0 — Health/readiness
Each deployable service MUST expose liveness and dependency-aware readiness suitable for orchestration.

### ADM-017 — P0 — Customer diagnostics
Project maintainers MUST have access to safe run diagnostics and correlation IDs without receiving platform-wide telemetry.

### ADM-018 — P1 — SLO reporting
Operators SHOULD be able to monitor service-level objectives for API availability, queue start delay, run completion, webhook delivery, and data durability.

### ADM-019 — P1 — Feature flags
Administrators MAY enable experimental connectors, providers, parsers, and UI features by tenant or cohort with rollback.

### ADM-020 — P0 — Configuration change audit
Changes to platform capabilities, quotas, provider allow-lists, retention defaults, and security policies MUST be versioned and audited.

### ADM-021 — P1 — Controlled support access
Any support impersonation or data access MUST be disabled by default, require elevated authorization and a ticket/reason, be time-limited, visibly recorded, and optionally require customer approval.

### ADM-022 — P0 — No secret reveal for support
Support operators and platform administrators MUST not gain a UI or API path to reveal write-only repository or provider secrets.

### ADM-023 — P1 — Maintenance announcements
Operators SHOULD be able to schedule maintenance notices and suppress non-actionable failure notifications during known windows.

### ADM-024 — P0 — Resource purge monitoring
Administrators MUST be able to monitor deletion/purge queues, failures, retention holds, and orphaned artifacts.

---

## 23. Data lifecycle, privacy, and security-facing functions

### DAT-001 — P0 — Data inventory
The product MUST maintain an inventory of account data, repository metadata, source snapshots, derived entities, wiki versions, embeddings, conversations, credentials, usage, logs, and audit records.

### DAT-002 — P0 — Classification
Resources MUST be classified at least as public, tenant-confidential, secret, security/audit, or operational metadata, with handling rules.

### DAT-003 — P0 — Encryption
Private source snapshots, wiki content, embeddings, conversations, exports, and credentials MUST use protected storage and encrypted transport.

### DAT-004 — P0 — Tenant isolation
All reads, writes, indexes, storage keys, events, caches, workflows, and background jobs MUST carry and enforce tenant/workspace/project scope.

### DAT-005 — P0 — Secret storage
Repository and provider secrets MUST use a write-only secret system and MUST not be stored in ordinary project tables.

### DAT-006 — P0 — Key rotation
Platform and tenant secret-encryption or access keys MUST support rotation without requiring plaintext export.

### DAT-007 — P0 — Configurable retention
Organizations MUST be able to configure permitted retention for raw source, intermediates, wiki versions, run logs, conversations, exports, and audit within plan and legal minima/maxima.

### DAT-008 — P0 — Raw-source minimization
The product SHOULD delete raw private source workspaces after derivation unless longer retention is required for configured source browsing or reproducibility.

### DAT-009 — P0 — Derived-data deletion
Deleting a project MUST eventually remove source snapshots, wiki pages, diagrams, indexes, embeddings, chats, exports, and unshared intermediates after holds and retention expire.

### DAT-010 — P0 — Credential deletion
Deleting or revoking a connection MUST make the credential unusable immediately, with backend purge according to secret-store guarantees.

### DAT-011 — P0 — User data export
A user MUST be able to request an export of personal account data and memberships, subject to organization ownership and confidentiality constraints.

### DAT-012 — P0 — User deletion/anonymization
User deletion MUST remove or anonymize personal data where legally and operationally permitted while retaining necessary audit attribution under policy.

### DAT-013 — P0 — Legal hold
Authorized organizations or operators MAY place a documented legal hold that suspends deletion of specified resources without restoring ordinary access.

### DAT-014 — P0 — Provider transmission disclosure
Before first use of a provider connection, the product MUST explain which source-derived content may be transmitted and under whose provider account and policy.

### DAT-015 — P0 — Provider minimization
Only the evidence required for an LLM/embedding task SHOULD be sent to the provider, and credentials or unrelated files MUST not be included.

### DAT-016 — P0 — Training policy control
The product MUST allow organizations to restrict connections that do not meet their approved provider data-use or retention requirements.

### DAT-017 — P1 — Data residency
Enterprise deployments SHOULD support storage and processing-region policies and block provider routes that conflict with them.

### DAT-018 — P0 — Public/private boundary
Changing wiki visibility MUST not change source snapshot, index, chat, or credential visibility without separate explicit policies.

### DAT-019 — P0 — Download audit
Exports and private bulk downloads SHOULD be audited with actor, scope, version, and size metadata.

### DAT-020 — P0 — Access revocation
After membership or share-link revocation, subsequent page, source, search, realtime, API, export, and chat access MUST fail immediately or within a documented token-revocation window.

### DAT-021 — P0 — Backup and restore scope
Backups MUST include sufficient project-domain and Falcone metadata to restore a consistent wiki version and its indexes, while secret backups follow the secret backend’s protected process.

### DAT-022 — P0 — Restore authorization
Customer-requested restore MUST require authorization, target preview, version/time selection, and audit.

### DAT-023 — P1 — Purge verification
The system SHOULD produce a purge-completion record listing resource categories removed and any retained categories/reasons, without exposing secret values.

### DAT-024 — P0 — Secure deletion state
While purge is in progress, deleted resources MUST not reappear in normal lists, search, chat, or exports.

### DAT-025 — P0 — Prompt and response retention
Storage of raw LLM prompts/responses MUST be configurable and minimized. If retained for debugging, it MUST be access-controlled, redacted, time-limited, and disclosed.

### DAT-026 — P0 — Analytics minimization
Product analytics MUST not collect private source content, prompts, responses, credentials, or wiki bodies unless explicitly authorized for a defined purpose.

### DAT-027 — P1 — Customer-managed keys
Enterprise plans MAY support customer-managed encryption keys with rotation, suspension, and recovery procedures.

### DAT-028 — P0 — Security event response
Credential leakage suspicion, cross-tenant access attempt, unsafe endpoint, malicious repository content, and public exposure changes MUST create security events and trigger configured response workflows.

---

## 24. Failure handling, recovery, and continuity

### ERR-001 — P0 — Stable error taxonomy
The product MUST define stable error categories for authentication, authorization, source access, source content, policy, quota, budget, parser, provider, batch, workflow, storage, index, rendering, publication, and internal failure.

### ERR-002 — P0 — Clone recovery
Transient clone/provider failures MUST be retryable; invalid credentials, missing repositories, and missing references MUST require user action.

### ERR-003 — P0 — Partial parsing
A parser failure in one bounded file or language MAY allow partial completion when policy permits, but coverage and affected pages MUST disclose it.

### ERR-004 — P0 — Provider outage
Provider outages MUST pause/retry within policy, use an authorized fallback if configured, or fail safely without changing the current wiki.

### ERR-005 — P0 — Rate limiting
Provider and source rate limits MUST cause bounded delay with retry timing and visible status, not tight retry loops.

### ERR-006 — P0 — Credential expiry during run
If a credential expires during execution, the run MUST enter an actionable state or fail the affected stage; it MUST not continue unauthenticated.

### ERR-007 — P0 — Worker crash
A worker crash MUST not lose the durable run record. The orchestrator MUST recover from the last safe checkpoint or mark the attempt failed.

### ERR-008 — P0 — Duplicate completion protection
Recovery or retries MUST not publish the same run twice, duplicate page revisions, or double-record provider usage.

### ERR-009 — P0 — Storage failure
Artifact or index write failures MUST prevent atomic publication and retain the prior version.

### ERR-010 — P0 — Index recovery
A missing or corrupt index MUST be rebuildable from the retained compatible source/wiki version or trigger a clear regeneration requirement.

### ERR-011 — P0 — Batch expiry recovery
Provider batch expiration MUST allow retrying only missing/failed items when safe and MUST reconcile any billed completed work.

### ERR-012 — P0 — Render failure
A page render failure MUST not destroy valid Markdown; raw source remains accessible to authorized users.

### ERR-013 — P0 — Diagram failure
Diagram failure MUST be isolated from unrelated pages and reported with source and validation diagnostics.

### ERR-014 — P0 — Publication rollback
If publication switching fails after candidate creation, the system MUST retain or restore the previous current-version pointer.

### ERR-015 — P0 — Manual recovery actions
Maintainers MUST receive safe actions such as reconnect source, replace credential, choose model, increase budget, retry stage, full regenerate, rebuild index, or contact support.

### ERR-016 — P0 — No raw internal errors
User interfaces and public APIs MUST not expose stack traces, SQL, secret-store paths, internal network details, or raw provider credentials.

### ERR-017 — P0 — Correlation
Every significant failure MUST have a correlation ID present in UI, API, logs, and audit.

### ERR-018 — P1 — Dead-letter handling
Unprocessable events, webhook deliveries, or queue messages SHOULD enter a tenant-safe dead-letter workflow with inspection and replay controls.

### ERR-019 — P1 — Disaster recovery
Operators MUST have a tested workflow to restore Falcone data, project-domain data, object artifacts, indexes or index rebuild inputs, secrets, and workflow state to a consistent recovery point.

### ERR-020 — P0 — Restore validation
Restored data MUST be checked for tenant scope, wiki/index version consistency, credential validity, and orphaned running jobs before reopening service.

### ERR-021 — P1 — Provider reconciliation
After an outage, the system SHOULD reconcile externally submitted batches and requests to avoid duplicate resubmission.

### ERR-022 — P0 — Status honesty
The UI MUST not report success when required pages, publication, or index activation failed; it must use partial or failed status.

### ERR-023 — P1 — Incident communication
Affected users SHOULD receive scoped updates for prolonged queue, provider, source, or publication incidents.

---

## 25. Required domain entities

The application domain SHOULD include at least the following durable entities. Falcone may provide the underlying tables, document collections, storage, workflows, identity, or events, but the semantic ownership remains with the product.

1. **Organization**
2. **Workspace**
3. **User and membership**
4. **Repository connection**
5. **Repository**
6. **Repository credential reference**
7. **Webhook subscription**
8. **Provider connection**
9. **Provider credential reference**
10. **Model catalog entry**
11. **Model capability snapshot**
12. **Generation profile**
13. **Project**
14. **Project configuration version**
15. **Source snapshot**
16. **File manifest entry**
17. **Source entity/symbol**
18. **Source relationship**
19. **Analysis chunk/evidence set**
20. **Run**
21. **Run attempt and stage**
22. **Platform queue entry**
23. **Provider batch and batch item**
24. **Usage ledger entry**
25. **Budget and quota decision**
26. **Wiki version**
27. **Wiki page**
28. **Page revision**
29. **Diagram and diagram revision**
30. **Citation/code reference**
31. **Search/index version**
32. **Chat conversation and message**
33. **Comment/review/approval**
34. **Export/publication**
35. **Notification**
36. **Audit event**
37. **Retention or legal-hold record**

Every entity that contains customer data MUST carry an immutable internal ID and authoritative tenant/workspace scope. Project-derived entities MUST also carry project and source/wiki version where applicable.

---

## 26. Required state models

### 26.1 Project state

A project can be represented by orthogonal dimensions rather than one overloaded status:

- **Lifecycle:** `DRAFT`, `ACTIVE`, `ARCHIVED`, `DELETION_REQUESTED`, `PURGING`, `DELETED`.
- **Readiness:** `READY`, `SOURCE_ACTION_REQUIRED`, `MODEL_ACTION_REQUIRED`, `POLICY_ACTION_REQUIRED`, `BUDGET_ACTION_REQUIRED`.
- **Documentation freshness:** `NO_WIKI`, `CURRENT`, `SOURCE_CHANGES_AVAILABLE`, `CONFIGURATION_CHANGED`, `STALE`, `UPDATE_FAILED`.
- **Current execution:** no active run, queued, running, waiting provider batch, cancelling.

### 26.2 Run state

`CREATED → VALIDATING → QUEUED → STARTING → RUNNING ↔ WAITING_PROVIDER_BATCH → SUCCEEDED | PARTIALLY_SUCCEEDED | FAILED | CANCELLING → CANCELLED | EXPIRED`

Invalid validation may terminate as `FAILED` without entering the queue. Retry creates a related run or attempt; it does not mutate a completed run back to running.

### 26.3 Wiki version state

`CANDIDATE → VALIDATING → AWAITING_APPROVAL → PUBLISHED | REJECTED | INVALID | SUPERSEDED | RETENTION_PROTECTED | PURGED`

A project has at most one current published version pointer, but may retain many complete historical versions.

---

## 27. Core acceptance journeys

### AC-001 — First public repository
A new user registers with username/password, configures an OpenAI-compatible provider key, sees only validated allowed models, creates a public GitHub project, receives an estimate, starts it, sees queue position and stage progress, and opens the final rendered wiki or raw Markdown with source citations and diagrams.

### AC-002 — Social login and private GitHub
A user signs in through an enabled social provider, installs the GitHub App for one private repository, configures a native Anthropic connection, generates a private wiki, and no other repository from the organization is readable by the product.

### AC-003 — GitLab and generic Git
A maintainer can create equivalent projects from GitLab and from a generic SSH Git repository using a pinned host key and dedicated deploy key.

### AC-004 — No configured model
A workspace with no active model connection sees an onboarding/action-required message and no misleading model choices; a run cannot be enqueued.

### AC-005 — Queued cancellation
A maintainer cancels and removes a pending run. The project remains, the previous wiki remains current, no worker starts the cancelled run, and the action is audited.

### AC-006 — Running cancellation
A maintainer requests cancellation during generation. New stages stop, eligible provider work is cancelled, completed usage remains visible, and the current published wiki is unchanged.

### AC-007 — Incremental update
A push changes three files. The product resolves the new commit, computes the diff and impact graph, reuses unaffected analysis, regenerates affected pages/diagrams/index entries, publishes atomically, and reports avoided work and savings.

### AC-008 — Full-scan fallback
A tracked branch is force-pushed so the baseline comparison is unsafe. The product explains that a full scan is required, revises the estimate, and does not pretend the operation is incremental.

### AC-009 — Batch optimization
With `AUTO` selected and a supported model, independent page jobs enter a provider batch while planning remains synchronous. The UI shows both platform queue and provider batch states, correlates every result, and reports actual savings.

### AC-010 — Batch partial failure
Some provider batch items fail. Successful pages are retained, failed items can be retried, usage is reconciled, and publication follows the configured partial-success policy.

### AC-011 — Credential revocation
A repository app installation or provider key is revoked. New runs fail before cost is incurred, affected projects show an actionable status, and the last authorized wiki remains protected according to retention.

### AC-012 — Human edits across update
An editor changes a human-owned section. A later source update regenerates only generated sections, preserves the edit, and surfaces any merge conflict rather than overwriting it.

### AC-013 — Grounded chat
A reader asks how authentication works. The answer uses the selected source/wiki version, links to exact files and pages, states uncertainty where evidence is incomplete, and cannot access another project.

### AC-014 — Public publication
A maintainer explicitly makes a wiki public after impact review. Private source browsing and embeddings remain inaccessible, and the visibility change is audited and reversible.

### AC-015 — Project deletion
A maintainer requests deletion, sees active runs/versions/exports, confirms, active work is cancelled, resources disappear from normal access immediately, and the retention-aware purge completes with a record.

---

## 28. Recommended delivery phases

### Phase 1 — Production-oriented core (P0)

- Local and social authentication, personal/workspace tenancy, fixed roles.
- GitHub App, GitLab integration, public URL, generic HTTPS/SSH Git.
- Project creation and validated configured-model-only selection.
- Self-service API-key provider connections, OpenAI-compatible adapter, native OpenAI and Anthropic adapters, embedding configuration.
- Durable queue, approximate position, progress, cancellation, retry, history.
- Safe repository acquisition, manifests, parsers, repository map, page plan, full generation.
- Markdown/rendered wiki, citations, core Mermaid diagrams, lexical/vector search.
- Incremental commit-based updates with safe full-scan fallback.
- Current/historical versions, atomic publication, page editing boundaries.
- Cost estimate, usage ledger, budgets, quotas, `NEVER/AUTO/PREFER` batch policy for at least one validated provider.
- In-app/email/webhook notifications, audit, export to Markdown/static HTML.
- Required security and deletion behavior.
- A production-readiness program for Falcone before customer code is entrusted to it.

### Phase 2 — Collaboration and provider breadth (P1)

- Enterprise SSO/MFA policy, groups, custom templates, approvals/comments.
- Native Gemini and other provider adapters, cloud identities, richer provider capability discovery.
- Batch support across multiple validated providers, prompt caching, model fallback/routing policies.
- Advanced diagrams, translation variants, hosted sites/custom domains, Git pull-request export.
- CLI, richer APIs, MCP, version comparison, review workflow, usage forecasting.
- Data residency, advanced retention, audit export, support controls.

### Phase 3 — Advanced code intelligence (P2)

- Cross-repository systems, pull/merge-request wiki previews, broader language-server analysis.
- Controlled build/introspection profiles, richer runtime artifact ingestion.
- Cross-version and cross-repository chat, enterprise custom roles, customer-managed keys.
- Automated documentation quality evaluation and organization-wide knowledge portfolios.

---

## 29. Product decisions still requiring owner approval

These decisions do not block the requirements baseline, but they affect packaging and implementation:

1. Whether public and unlisted wiki publication is available in the first commercial release.
2. Whether one project may include multiple repositories before Phase 3.
3. Whether the first release supports cloud-provider identity flows or API keys only.
4. Which native LLM providers receive P0 batch support.
5. Whether users are billed by platform subscription only, by usage, or by a hybrid model.
6. Default and maximum raw-source, prompt/response, wiki-version, and chat retention.
7. Whether optional sandboxed build/introspection commands are permitted at launch.
8. Whether candidate wiki versions require manual approval by default for private/enterprise projects.
9. Which programming languages receive structural parsing in the initial release.
10. Whether public wikis may expose code snippets from public repositories by default.
11. Whether the product creates a dedicated Falcone workspace per customer workspace, per product environment, or another reviewed mapping.
12. Whether static hosting/custom domains are built into the product or delegated to an external deployment target.

---

## 30. Research-derived additions and rationale

The original fourteen requirements were retained but expanded because current code-wiki products and provider APIs establish a higher functional baseline:

- Google’s Code Wiki describes continuously updated documentation, integrated repository-grounded chat, exact links to files/classes/functions, and architecture/class/sequence diagrams. These informed the continuous synchronization, citations, chat, and diagram requirements.
- Devin DeepWiki documents automatic repository indexing, architecture diagrams, source links, grounded questions, and a repository-resident steering file (`.devin/wiki.json`). These informed `.llmwiki.yml`, explicit page plans, repository notes, and large-repository steering.
- GitHub recommends GitHub Apps for automation because installations can be scoped to selected repositories and permissions, receive centralized webhooks, and use short-lived installation tokens for HTTP Git access. This informed the preference for a GitHub App over broad personal tokens.
- OpenAI, Anthropic, and Gemini expose asynchronous batch capabilities with provider-specific constraints and discounted pricing. This informed a capability-driven batch abstraction with mixed synchronous/batch execution, provider state tracking, partial-result handling, cancellation, and pricing snapshots rather than a single boolean.
- Falcone already provides relevant infrastructure primitives, but the product-domain requirements remain explicit so they can be tested independently of the selected backend implementation.

### Reference sources

- [Google Developers Blog — Introducing Code Wiki: Accelerating your code understanding](https://developers.googleblog.com/ko/introducing-code-wiki-accelerating-your-code-understanding/)
- [Devin Docs — DeepWiki](https://docs.devin.ai/work-with-devin/deepwiki)
- [GitHub Docs — Differences between GitHub Apps and OAuth apps](https://docs.github.com/en/enterprise-cloud@latest/apps/oauth-apps/building-oauth-apps/differences-between-github-apps-and-oauth-apps)
- [GitHub Docs — Authenticating as a GitHub App installation](https://docs.github.com/en/enterprise-cloud@latest/apps/creating-github-apps/authenticating-with-a-github-app/authenticating-as-a-github-app-installation)
- [OpenAI API — Batch reference](https://platform.openai.com/docs/api-reference/batch/object)
- [OpenAI Help — Batch API FAQ](https://help.openai.com/en/articles/9197833-batch-api-faq)
- [Anthropic Docs — Pricing / batch processing](https://docs.anthropic.com/en/docs/about-claude/pricing)
- [Google AI for Developers — Gemini Batch API](https://ai.google.dev/gemini-api/docs/batch-api)
- [Falcone repository](https://github.com/gntik-ai/falcone)

---

## 31. Requirement count and traceability

This baseline defines **more than 400 individually identifiable functional requirements and acceptance constraints** across identity, tenancy, repository sources, projects, models, queues, ingestion, analysis, wiki generation, diagrams, synchronization, user experience, search/chat, collaboration, export, notifications, cost, administration, data lifecycle, and recovery.

Implementation epics and user stories SHOULD reference these IDs. Any requirement intentionally deferred or rejected SHOULD retain its ID and a recorded product decision so scope changes remain auditable.

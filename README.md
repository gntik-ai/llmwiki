# LLM Code Wiki portal

The portal is a pnpm workspace preserving the service boundaries from `docs/portal-getting-started.md` §3. Story S0 provides the infrastructure scaffold; Story S1 adds the typed, real-API-only Falcone boundary in `packages/shared` for the M1 surfaces and ERR-001 normalization.

## Prerequisites

- Node.js 22 and pnpm 9.12.3
- Python 3.12
- Docker with Compose support (for later local-only dependencies)

Install the Node and Python development dependencies:

```bash
pnpm install
python -m pip install -e './services/analysis-worker[dev]'
```

## Commands

```bash
pnpm dev                                      # validate local compose + run frontend + wiki-api
pnpm lint                                     # ESLint, Prettier, strict TS checks, and Ruff
pnpm test                                     # all Vitest suites and worker pytest
pnpm run smoke                                # opt-in real Falcone smoke; requires live credentials/config
pnpm run gate:s14                             # S14 unit + env-gated integration/Playwright acceptance
python -m pytest services/analysis-worker     # worker tests only
```

The frontend runs at `http://localhost:5173`; Vite proxies `/api` to the wiki API at `http://localhost:3001`, whose health route is `/healthz`. The compose file intentionally has no services because Falcone and Keycloak are used from their real shared-cluster deployment and are never simulated locally.

## S2 OIDC login

Copy [`.env.example`](.env.example) into your shell or secret manager and replace every example with the real cluster values before `pnpm dev`. The wiki API is a public OIDC client using authorization code + PKCE; it has no client secret and never receives a username or password. Required runtime configuration is:

- `FALCONE_API_BASE_URL`: the real Falcone control-plane origin.
- `FALCONE_ISSUER` (or `FALCONE_REALM`): the absolute tenant Keycloak issuer.
- `PORTAL_OIDC_CLIENT_ID`: the portal client registered in that realm.
- `PORTAL_PUBLIC_ORIGIN`: the externally visible portal origin. The registered callback is `${PORTAL_PUBLIC_ORIGIN}/api/auth/callback`; the registered post-logout redirect is `${PORTAL_PUBLIC_ORIGIN}/sign-in?logged_out=1`.
- `OIDC_IDENTITY_PROVIDERS_JSON`: realm-provisioned metadata for enabled social providers, shaped as `[{"alias":"google","displayName":"Google","enabled":true}]`.

The standard OIDC discovery document does not expose Keycloak broker aliases. To satisfy AUTH-006 without a hard-coded list or a privileged Keycloak admin credential in the portal, realm provisioning must project its enabled identity-provider list into `OIDC_IDENTITY_PROVIDERS_JSON` and update it atomically with realm changes. The BFF validates every requested alias against that list before adding `kc_idp_hint`; an empty list renders no social buttons. Password entry and all social consent happen on Keycloak/that provider, never in the portal.

Falcone must stamp a verified `workspace_id` claim, or exactly one entry in `workspace_ids`, onto the user token. The BFF rejects missing or ambiguous bindings and creates the first-login profile through the real workspace-scoped document API (`llmwiki.user_profiles` by default). Tokens remain only in the server-side session store and are never written to the profile document or sent to the browser. The current M1 store is process-local: restarting the wiki API securely ends its sessions, and deployments must run one BFF replica until a shared server-side session adapter is introduced.

The session cookie is `__Host-llmwiki_session` with `HttpOnly`, `Secure`, `SameSite=Lax`, `Path=/`, and no `Domain`. Mutating `/api` requests require the session CSRF token in `x-csrf-token`. Logout deletes the local session before a one-time continuation redirects the browser to Keycloak's end-session endpoint.

Live S2 acceptance is intentionally excluded from normal CI and has no runtime mock:

```bash
E2E_BASE_URL=https://portal.example.test \
E2E_USERNAME=real-test-user \
E2E_PASSWORD='from-a-secret-manager' \
E2E_EXPECTED_IDPS_JSON='[{"alias":"google","displayName":"Google"}]' \
pnpm test:e2e
```

The Playwright journey verifies real password login, a generic wrong-password error, end-to-end logout, and the exact configured social-button set. Do not put test credentials in `.env.example`, source control, Playwright traces, or CI logs.

## S14 retry acceptance

Story S14 (`FR-RUN-06/10`, `RUN-022/023/024`, `ERR-001`, `PRJ-032/033`) keeps terminal failed runs immutable and creates a new attempt. A retry reads the project’s current `configSnapshotHash`; unchanged configuration may reuse only contiguous completed `acquire`/`analyze` checkpoints whose cache key, SHA-256 object key, and downloaded bytes all verify. A changed configuration starts again at `acquire`. Only normalized provider-outage and rate-limit failures receive bounded exponential backoff with jitter; all action-required failures name the project blocker and preserve a correlation ID and next step without exposing raw upstream details.

The live integration fixture is deliberately external to normal CI and uses only real Falcone Documents, Storage, Flows, and SSE. Provision a run by terminating its generate-stage worker after its acquire/analyze checkpoints have completed, then provide:

```bash
S14_INTEGRATION=1 \
FALCONE_API_BASE_URL=https://falcone.example.test \
FALCONE_ISSUER=https://identity.example.test/realms/tenant-id \
FALCONE_ACCESS_TOKEN='from-a-secret-manager' \
FALCONE_WORKSPACE_ID=workspace-id \
S14_ARTIFACT_BUCKET_ID=ws-scoped-physical-bucket-id \
S14_KILLED_GENERATE_RUN_ID=failed-run-id \
S14_CONFIG_SNAPSHOT_HASH=sha256:... \
pnpm run gate:s14:integration
```

`S14_ARTIFACT_BUCKET_ID` is the physical workspace-scoped resource ID returned by Falcone's bucket-provisioning endpoint, not the requested display name. The test asserts that `generate` starts while `acquire` and `analyze` do not. Do not place the access token in `.env.example`, source control, or test output. The Playwright half of the gate uses an authenticated storage state plus `E2E_BASE_URL`, `E2E_M2_STORAGE_STATE`, `E2E_S14_FAILED_RUN_ID`, `E2E_S14_FAILURE_CATEGORY`, and `E2E_S14_CORRELATION_ID`; without those live values, both acceptance layers report a skip rather than simulating the platform.

## Workspace layout

```text
apps/frontend/                  React, TypeScript, Vite, and the Astryx shell
services/wiki-api/              Fastify OIDC BFF, session/CSRF boundary, profile bootstrap, and GET /healthz
services/repo-connector/        TypeScript package skeleton
services/analysis-orchestrator/ TypeScript package skeleton
services/analysis-worker/       Python package skeleton
services/wiki-renderer/         TypeScript package skeleton
services/search-chat/           TypeScript package skeleton
packages/shared/                ERR-001 types + the single typed Falcone client
infra/                          local Compose definition
```

The smoke command is intentionally not part of CI. See [`packages/shared/README.md`](packages/shared/README.md) for its required environment variables, the live endpoints used, contracts-lock behavior, and the platform-wait list.

## Astryx development tools

The frontend uses React 19, as required by Astryx, and installs `@astryxdesign/core`, `@astryxdesign/theme-neutral`, and `@astryxdesign/cli`. Component APIs can be inspected without guessing props:

```bash
pnpm --filter @llmwiki/frontend astryx manifest --json
pnpm --filter @llmwiki/frontend astryx component AppShell --json
```

The repository-scoped Codex configuration in `.codex/config.toml` registers the Astryx MCP endpoint as `astryx`. Codex reads project-scoped configuration after the project is trusted; see the [official Codex configuration reference](https://developers.openai.com/codex/config-reference). The endpoint is documentation tooling only and is not called by the portal.

## CI

`.github/workflows/ci.yml` runs two jobs on every pull request: Node 22 installs the frozen pnpm lockfile, lints/typechecks, and runs every Vitest package; Python 3.12 installs the worker development extra, runs Ruff, and runs pytest.

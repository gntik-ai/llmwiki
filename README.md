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
python -m pytest services/analysis-worker     # worker tests only
```

The frontend runs at `http://localhost:5173`; the wiki API health route is `http://localhost:3001/healthz`. The compose file intentionally has no services in S0 because Falcone is used from its real shared-cluster deployment and is never simulated locally.

## Workspace layout

```text
apps/frontend/                  React, TypeScript, Vite, and the Astryx shell
services/wiki-api/              Fastify API skeleton with GET /healthz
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

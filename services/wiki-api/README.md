# `@llmwiki/wiki-api`

Fastify backend-for-frontend (BFF) for the portal. It owns the OIDC login flow, the session and CSRF boundary between the browser and the platform, user profile bootstrap, and `GET /healthz`. It reaches the Falcone APIs only through the typed client in [`@llmwiki/shared`](../../packages/shared/README.md); the access token is supplied to that client at runtime and is never written to logs.

## Configuration

Non-secret settings are read from the environment:

- `PORT`: listen port.
- `FALCONE_ISSUER`: absolute realm-bound OIDC issuer URL (see `@llmwiki/shared`).
- `OIDC_IDENTITY_PROVIDERS_JSON`: configured OIDC identity providers.
- `WIKI_PROFILE_DATABASE` / `WIKI_PROFILE_COLLECTION`: where user profiles are stored.
- `WIKI_PROJECT_DATABASE` / `WIKI_PROJECT_COLLECTION`: where projects are stored.
- `WIKI_RUN_DATABASE` / `WIKI_RUN_COLLECTION`: where analysis runs are stored.
- `WIKI_ARTIFACT_BUCKET`: object-storage bucket for run artifacts.

## Commands

```sh
pnpm --filter @llmwiki/wiki-api dev        # run with watch (tsx)
pnpm --filter @llmwiki/wiki-api test
pnpm --filter @llmwiki/wiki-api typecheck
```

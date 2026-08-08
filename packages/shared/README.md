# `@llmwiki/shared`

Story S1 provides the portal's single typed boundary to the real Falcone APIs used by M1. It is groundwork for FR-AUTH-01, FR-PROV-01/06 (read path), FR-RUN-02/03, FR-WIKI storage, and ERR-001. Runtime code does not provide a mock server or simulate a missing platform capability; unit tests inject `fetch` test doubles only.

## Configuration

Create the client with `createFalconeClient`, or resolve its non-secret settings with `falconeConfigFromEnv`:

- `FALCONE_API_BASE_URL`: Falcone gateway base URL.
- `FALCONE_ISSUER`: absolute realm-bound OIDC issuer URL.
- `FALCONE_REALM`: compatibility alias for `FALCONE_ISSUER`; it must also be an absolute issuer URL because a bare realm name does not identify the Keycloak host.
- `FALCONE_WORKSPACE_ID`: active Falcone workspace.

The access token is supplied at runtime through `getAccessToken`. The client does not persist or log access tokens, refresh tokens, client secrets, or provider credentials. The S2 BFF owns session storage, cookie policy, ID-token verification (including the returned nonce), and logout behavior.

Every Falcone call attaches `Authorization: Bearer …`, `X-Correlation-Id`, and the real public-catalog header `X-API-Version: 2026-03-26`; mutating calls also receive a fresh `Idempotency-Key` unless the caller supplied one. The authenticated fetch boundary refuses to attach a token to a URL outside the configured Falcone origin. Non-success responses and transport/SSE failures become `AppError` instances in the stable ERR-001 categories, retaining the platform/provider message, code, retryability, HTTP status, and correlation ID when supplied.

## Real surfaces wired for M1

- OIDC discovery at `{issuer}/.well-known/openid-configuration`, authorization-code + PKCE S256 request creation, mandatory state and redirect-URI callback validation, code exchange, and refresh-token exchange. Token values are returned to the caller and never stored by this package.
- Mongo documents at `/v1/mongo/workspaces/{workspaceId}/data/{database}/collections/{collection}/documents[/{documentId}]`: create, get, patch, replace, delete, and validated JSON filter/sort query through the real GET collection route. The adapter normalizes the executor's current `item`/`items` and `matched`/`modified`/`deleted` results into the package's stable `document`/`documents` and `counts` types.
- Object storage at `/v1/storage/buckets/{bucketId}/objects[/{objectKey}]`: put, get, list, and delete. All caller keys are placed under `{workspaceId}/` and list results outside that prefix are discarded.
- Flows at `/v1/flows/workspaces/{workspaceId}/flows/{flowId}/executions[/{executionId}]`, with monitoring at `/v1/flows/workspaces/{workspaceId}/executions/{executionId}/events`. Monitoring is an async iterator over typed `node-status`, `log-line`, and `stream-end` events.
- Current LLM provider read at `/v1/workspaces/{workspaceId}/llm-provider` and `llm.complete` at `/v1/workspaces/{workspaceId}/llm/completions`, in streaming and non-streaming modes. Provider reads expose only type, endpoint label, allow-list, and default model; `secretRef` is intentionally discarded.

The current Falcone provider record calls its fields `providerType` and `endpoint`; S1 maps those to the requested `type` and `endpointLabel` without deriving or inventing a display label. The storage runtime currently accepts `{content, encoding: "base64", contentType}` and returns synchronous 200/201 results, while Falcone's generated OpenAPI describes a different `{contentBase64, tenantId, workspaceId}` / 202 envelope. The client deliberately follows the wired runtime handler and contains that assumption in one adapter pending contract reconciliation.

## Contracts lock

`pnpm run build`, `pnpm test`, and `pnpm run typecheck` read the repository-root `contracts-lock.txt` through `scripts/generate-contracts-version.mjs`. The generated `PINNED_CONTRACTS_VERSION` constant therefore identifies the exact contracts commit used for the package build. S1 does not consume the v0-DRAFT provider-connection or credential designs as runtime APIs.

## Platform wait list

This package follows [`docs/platform-wait.md`](../../docs/platform-wait.md):

- FAL-001/FAL-002: multi-provider connections, self-service provider keys, and provider credential APIs are not implemented here. The only LLM configuration surface is the existing operator-configured single-provider read path (`falcone-llm-current`).
- FAL-008: queue rank/jobs-ahead has no client surface; callers may show only the unranked `queued` state.
- FAL-005/FAL-006/FAL-007: model capability catalog, provider batch execution, and cost ledger APIs remain absent; batch and cost features stay flagged off.

## Commands

```sh
pnpm --filter @llmwiki/shared test
pnpm --filter @llmwiki/shared typecheck
pnpm --filter @llmwiki/shared build
```

The root `pnpm run smoke` command is intentionally excluded from CI. It performs real OIDC discovery, document CRUD/query, a storage byte roundtrip, and current-provider read when all of these are set:

```sh
FALCONE_API_BASE_URL=https://falcone.example.test \
FALCONE_ISSUER=https://identity.example.test/realms/tenant \
FALCONE_WORKSPACE_ID=wrk_example \
FALCONE_ACCESS_TOKEN='<real short-lived token>' \
FALCONE_SMOKE_DATABASE=wiki \
FALCONE_SMOKE_COLLECTION=pages \
FALCONE_SMOKE_BUCKET_ID=wiki-artifacts \
pnpm run smoke
```

The smoke runner deletes the document and object it creates. It never prints the access token.

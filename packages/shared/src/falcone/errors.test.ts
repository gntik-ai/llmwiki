import { describe, expect, it } from 'vitest';

import { AppError, createFalconeClient, ErrorCategory } from '../index.js';
import { fetchFixture, jsonResponse } from './test-fixtures.js';

const cases = [
  {
    category: ErrorCategory.Authentication,
    code: 'TOKEN_EXPIRED',
    status: 401,
  },
  { category: ErrorCategory.Authorization, code: 'FORBIDDEN', status: 403 },
  { category: ErrorCategory.Validation, code: 'INVALID_DOCUMENT', status: 400 },
  { category: ErrorCategory.NotFound, code: 'DOCUMENT_NOT_FOUND', status: 404 },
  { category: ErrorCategory.Conflict, code: 'DOCUMENT_CONFLICT', status: 409 },
  { category: ErrorCategory.Provider, code: 'LLM_PROVIDER_ERROR', status: 502 },
  {
    category: ErrorCategory.Quota,
    code: 'STORAGE_QUOTA_EXCEEDED',
    status: 409,
  },
  { category: ErrorCategory.Policy, code: 'MODEL_NOT_ALLOWED', status: 422 },
  {
    category: ErrorCategory.Workflow,
    code: 'TEMPORAL_UNAVAILABLE',
    status: 503,
  },
  {
    category: ErrorCategory.Internal,
    code: 'CONTROL_PLANE_ERROR',
    status: 500,
  },
] as const;

describe('Stories S1/S14 FR-RUN-06/10; RUN-023; ERR-001: Falcone error normalization', () => {
  it.each(cases)(
    'maps $code to $category and preserves platform details',
    async (fixtureCase) => {
      const fixture = fetchFixture(
        jsonResponse(
          {
            code: fixtureCase.code,
            correlationId: 'corr-platform-001',
            message: `platform: ${fixtureCase.code}`,
            retryable: false,
          },
          fixtureCase.status,
        ),
      );
      const client = createFalconeClient({
        apiBaseUrl: 'https://falcone.example.test',
        fetch: fixture.fetch,
        getAccessToken: () => 'access-token',
        issuer: 'https://identity.example.test/realms/ten_a',
        workspaceId: 'wrk_a',
      });

      const error = await client.documents
        .get('wiki', 'pages', 'doc-1')
        .then(() => undefined)
        .catch((caught: unknown) => caught);

      expect(error).toBeInstanceOf(AppError);
      expect(error).toMatchObject({
        category: fixtureCase.category,
        code: fixtureCase.code,
        correlationId: 'corr-platform-001',
        message: `platform: ${fixtureCase.code}`,
        retryable: false,
        status: fixtureCase.status,
      });
    },
  );

  it('normalizes transport failures without leaking the bearer token', async () => {
    const failingFetch = (async () => {
      throw new Error('socket closed');
    }) as typeof fetch;
    const client = createFalconeClient({
      apiBaseUrl: 'https://falcone.example.test',
      fetch: failingFetch,
      getAccessToken: () => 'never-log-this-token',
      issuer: 'https://identity.example.test/realms/ten_a',
      workspaceId: 'wrk_a',
    });

    const error = await client.documents
      .get('wiki', 'pages', 'doc-1')
      .then(() => undefined)
      .catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(AppError);
    expect(error).toMatchObject({
      category: ErrorCategory.Internal,
      message: 'Falcone request failed: socket closed',
    });
    expect((error as Error).message).not.toContain('never-log-this-token');
  });

  it('retains bounded provider retry guidance from Retry-After', async () => {
    const fixture = fetchFixture(
      jsonResponse(
        {
          code: 'RATE_LIMITED',
          correlationId: 'corr-rate-limit-001',
          message: 'Too many requests',
          retryable: true,
        },
        429,
        { 'retry-after': '2' },
      ),
    );
    const client = createFalconeClient({
      apiBaseUrl: 'https://falcone.example.test',
      fetch: fixture.fetch,
      getAccessToken: () => 'access-token',
      issuer: 'https://identity.example.test/realms/ten_a',
      workspaceId: 'wrk_a',
    });

    const error = await client.documents
      .get('wiki', 'pages', 'doc-1')
      .then(() => undefined)
      .catch((caught: unknown) => caught);

    expect(error).toMatchObject({
      category: ErrorCategory.Quota,
      retryAfterMs: 2_000,
      retryable: true,
    });
  });

  it('normalizes access-token provider failures before making an HTTP call', async () => {
    const client = createFalconeClient({
      apiBaseUrl: 'https://falcone.example.test',
      getAccessToken: () => {
        throw new Error('session unavailable');
      },
      issuer: 'https://identity.example.test/realms/ten_a',
      workspaceId: 'wrk_a',
    });

    const error = await client.documents
      .get('wiki', 'pages', 'doc-1')
      .then(() => undefined)
      .catch((caught: unknown) => caught);

    expect(error).toMatchObject({
      category: ErrorCategory.Authentication,
      code: 'FALCONE_ACCESS_TOKEN_FAILED',
      message: 'Falcone access token resolution failed: session unavailable',
    });
  });

  it('refuses to attach a bearer token outside the configured Falcone origin', async () => {
    const client = createFalconeClient({
      apiBaseUrl: 'https://falcone.example.test',
      getAccessToken: () => 'access-token',
      issuer: 'https://identity.example.test/realms/ten_a',
      workspaceId: 'wrk_a',
    });

    const error = await client
      .fetch('https://other.example.test/v1/documents')
      .then(() => undefined)
      .catch((caught: unknown) => caught);

    expect(error).toMatchObject({
      category: ErrorCategory.Policy,
      code: 'FALCONE_ORIGIN_MISMATCH',
    });
  });
});

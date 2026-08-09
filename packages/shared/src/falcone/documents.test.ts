import { describe, expect, it } from 'vitest';

import { createFalconeClient } from '../index.js';
import { fetchFixture, headerFrom, jsonResponse } from './test-fixtures.js';

interface PageDocument {
  readonly _id: string;
  readonly slug: string;
  readonly title: string;
}

const page = {
  _id: 'doc-1',
  slug: 'overview',
  title: 'Overview',
} satisfies PageDocument;

describe('Story S1 / FR-WIKI storage: workspace document API', () => {
  it('wires create, get, patch, replace, query, and delete to the scoped Mongo API', async () => {
    const fixture = fetchFixture(
      jsonResponse({ item: page, insertedId: page._id }, 201),
      jsonResponse({ found: true, item: page }),
      jsonResponse({ matched: 1, modified: 1, upsertedId: null }),
      jsonResponse({ matched: 1, modified: 1, upsertedId: null }),
      jsonResponse({ items: [page], page: { returned: 1, size: 1 } }),
      jsonResponse({ deleted: 1 }),
    );
    const client = createFalconeClient({
      apiBaseUrl: 'https://falcone.example.test/',
      fetch: fixture.fetch,
      getAccessToken: async () => 'access-token',
      issuer: 'https://identity.example.test/realms/ten_a',
      workspaceId: 'wrk_a',
    });

    const created = await client.documents.create<PageDocument>(
      'wiki',
      'pages',
      page,
    );
    const fetched = await client.documents.get<PageDocument>(
      'wiki',
      'pages',
      page._id,
    );
    const updated = await client.documents.update<PageDocument>(
      'wiki',
      'pages',
      page._id,
      { title: 'Updated' },
    );
    const replaced = await client.documents.replace<PageDocument>(
      'wiki',
      'pages',
      page._id,
      {
        ...page,
        title: 'Replacement',
      },
    );
    const queried = await client.documents.query<PageDocument>(
      'wiki',
      'pages',
      {
        filter: { slug: 'overview' },
        pageSize: 25,
        sort: { title: 1 },
      },
    );
    const deleted = await client.documents.delete('wiki', 'pages', page._id);

    expect(created.document).toEqual(page);
    expect(fetched.document).toEqual(page);
    expect(updated.counts).toEqual({ matched: 1, modified: 1 });
    expect(replaced.counts).toEqual({ matched: 1, modified: 1 });
    expect(queried.documents).toEqual([page]);
    expect(deleted.counts?.deleted).toBe(1);

    const collectionPath =
      'https://falcone.example.test/v1/mongo/workspaces/wrk_a/data/wiki/collections/pages/documents';
    expect(fixture.calls.map((call) => call.url)).toEqual([
      collectionPath,
      `${collectionPath}/doc-1`,
      `${collectionPath}/doc-1`,
      `${collectionPath}/doc-1`,
      `${collectionPath}?filter=%7B%22slug%22%3A%22overview%22%7D&sort=%7B%22title%22%3A1%7D&page%5Bsize%5D=25`,
      `${collectionPath}/doc-1`,
    ]);
    expect(fixture.calls.map((call) => call.init?.method)).toEqual([
      'POST',
      'GET',
      'PATCH',
      'PUT',
      'GET',
      'DELETE',
    ]);
    const createCall = fixture.calls[0];
    if (!createCall) throw new Error('Expected the document create request');
    expect(headerFrom(createCall, 'authorization')).toBe('Bearer access-token');
    expect(headerFrom(createCall, 'x-correlation-id')).toMatch(/^corr-/);
    expect(headerFrom(createCall, 'x-api-version')).toBe('2026-03-26');
    expect(headerFrom(createCall, 'idempotency-key')).toMatch(/^idem-/);
    expect(JSON.parse(String(fixture.calls[0]?.init?.body))).toEqual({
      document: page,
    });
    expect(JSON.parse(String(fixture.calls[2]?.init?.body))).toEqual({
      update: { $set: { title: 'Updated' } },
    });
  });
});

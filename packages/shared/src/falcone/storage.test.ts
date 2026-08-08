import { describe, expect, it } from 'vitest';

import { createFalconeClient } from '../index.js';
import { fetchFixture, jsonResponse } from './test-fixtures.js';

describe('Story S1 / FR-WIKI storage: workspace-prefixed object API', () => {
  it('puts, gets, lists, and deletes objects without leaving the workspace prefix', async () => {
    const storageKey = 'wrk_a/wiki/overview.md';
    const fixture = fetchFixture(
      jsonResponse(
        {
          bucketName: 'wiki-artifacts',
          contentType: 'text/markdown',
          objectKey: storageKey,
          sizeBytes: 7,
        },
        201,
      ),
      jsonResponse({
        bucketName: 'wiki-artifacts',
        content: '# Hello',
        contentBase64: Buffer.from('# Hello').toString('base64'),
        contentType: 'text/markdown',
        encoding: 'base64',
        objectKey: storageKey,
        sizeBytes: 7,
      }),
      jsonResponse({
        items: [
          { bucketName: 'wiki-artifacts', objectKey: storageKey, sizeBytes: 7 },
          {
            bucketName: 'wiki-artifacts',
            objectKey: 'wrk_other/private.md',
            sizeBytes: 9,
          },
        ],
        page: { size: 2 },
      }),
      jsonResponse({
        bucketName: 'wiki-artifacts',
        deleted: true,
        objectKey: storageKey,
      }),
    );
    const client = createFalconeClient({
      apiBaseUrl: 'https://falcone.example.test',
      fetch: fixture.fetch,
      getAccessToken: () => 'access-token',
      issuer: 'https://identity.example.test/realms/ten_a',
      workspaceId: 'wrk_a',
    });

    const uploaded = await client.storage.put(
      'wiki-artifacts',
      'wiki/overview.md',
      Buffer.from('# Hello'),
      'text/markdown',
    );
    const downloaded = await client.storage.get(
      'wiki-artifacts',
      'wiki/overview.md',
    );
    const listed = await client.storage.list('wiki-artifacts');
    const deleted = await client.storage.delete(
      'wiki-artifacts',
      'wiki/overview.md',
    );

    expect(uploaded.objectKey).toBe(storageKey);
    expect(Buffer.from(downloaded.bytes).toString()).toBe('# Hello');
    expect(listed.items.map((item) => item.objectKey)).toEqual([storageKey]);
    expect(deleted.deleted).toBe(true);
    expect(fixture.calls[0]?.url).toBe(
      'https://falcone.example.test/v1/storage/buckets/wiki-artifacts/objects/wrk_a%2Fwiki%2Foverview.md',
    );
    expect(JSON.parse(String(fixture.calls[0]?.init?.body))).toEqual({
      content: Buffer.from('# Hello').toString('base64'),
      contentType: 'text/markdown',
      encoding: 'base64',
    });
    expect(fixture.calls[2]?.url).toBe(
      'https://falcone.example.test/v1/storage/buckets/wiki-artifacts/objects',
    );
  });
});

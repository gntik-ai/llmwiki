import { describe, expect, it } from 'vitest';

import { falconeConfigFromEnv } from '../index.js';

describe('Story S1: environment configuration', () => {
  it('resolves the API, absolute realm issuer alias, and workspace', () => {
    expect(
      falconeConfigFromEnv({
        FALCONE_API_BASE_URL: 'https://falcone.example.test/',
        FALCONE_REALM: 'https://identity.example.test/realms/ten_a/',
        FALCONE_WORKSPACE_ID: 'wrk_a',
      }),
    ).toEqual({
      apiBaseUrl: 'https://falcone.example.test',
      issuer: 'https://identity.example.test/realms/ten_a',
      workspaceId: 'wrk_a',
    });
  });
});

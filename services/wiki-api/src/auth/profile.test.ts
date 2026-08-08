import { describe, expect, it, vi } from 'vitest';

import { createProfileBootstrapper } from './profile.js';

const identity = {
  displayName: 'Ada Lovelace',
  email: 'ada@example.test',
  subject: 'keycloak-user-1',
  tenantId: 'tenant-1',
  username: 'ada',
  workspaceId: 'workspace-1',
};

describe('Story S2 AUTH-025 and D8: first-login profile bootstrap', () => {
  it('queries and persists the profile through the workspace-scoped document API', async () => {
    const requests: Array<{
      readonly init?: RequestInit;
      readonly url: string;
    }> = [];
    const fetchStub = vi.fn(
      async (input: string | URL | Request, init?: RequestInit) => {
        const url = input.toString();
        requests.push({ ...(init === undefined ? {} : { init }), url });
        if (init?.method === 'GET') {
          return new Response(JSON.stringify({ found: false, item: null }), {
            headers: { 'content-type': 'application/json' },
          });
        }
        return new Response(
          JSON.stringify({ item: JSON.parse(String(init?.body)).document }),
          {
            headers: { 'content-type': 'application/json' },
            status: 201,
          },
        );
      },
    );
    const bootstrapper = createProfileBootstrapper({
      apiBaseUrl: 'https://api.example.test',
      collection: 'user_profiles',
      database: 'llmwiki',
      fetch: fetchStub,
      issuer: 'https://identity.example.test/realms/tenant-1',
    });

    await bootstrapper.bootstrap(identity, {
      accessToken: 'server-only-access-token',
      refreshToken: 'server-only-refresh-token',
      tokenType: 'Bearer',
    });

    expect(requests).toHaveLength(2);
    expect(requests[0]?.url).toMatch(
      /\/v1\/mongo\/workspaces\/workspace-1\/data\/llmwiki\/collections\/user_profiles\/documents\/user_[a-zA-Z0-9_-]+$/,
    );
    expect(new Headers(requests[0]?.init?.headers).get('authorization')).toBe(
      'Bearer server-only-access-token',
    );
    const createBody = String(requests[1]?.init?.body);
    expect(createBody).toContain('keycloak-user-1');
    expect(createBody).toContain('workspace-1');
    expect(createBody).not.toContain('server-only-access-token');
    expect(createBody).not.toContain('server-only-refresh-token');
  });
});

import { ErrorCategory } from '@llmwiki/shared';
import { describe, expect, it, vi } from 'vitest';

import type { PortalAuthConfig } from './config.js';
import { createPortalAuthController } from './controller.js';

const config: PortalAuthConfig = {
  apiBaseUrl: 'https://api.example.test',
  clientId: 'llmwiki-portal',
  issuer: 'https://identity.example.test/realms/tenant-1',
  profileCollection: 'user_profiles',
  profileDatabase: 'llmwiki',
  providers: [{ alias: 'company-gitlab', displayName: 'Company GitLab' }],
  publicOrigin: 'https://wiki.example.test',
  redirectUri: 'https://wiki.example.test/api/auth/callback',
  sessionTtlMs: 60_000,
  transactionTtlMs: 60_000,
};

const fetchDiscovery = vi.fn().mockResolvedValue(
  new Response(
    JSON.stringify({
      authorization_endpoint:
        'https://identity.example.test/realms/tenant-1/protocol/openid-connect/auth',
      code_challenge_methods_supported: ['S256'],
      issuer: config.issuer,
      jwks_uri:
        'https://identity.example.test/realms/tenant-1/protocol/openid-connect/certs',
      token_endpoint:
        'https://identity.example.test/realms/tenant-1/protocol/openid-connect/token',
    }),
    { headers: { 'content-type': 'application/json' } },
  ),
);

describe('Story S2 AUTH-005/AUTH-006/AUTH-024: authorization start', () => {
  it('adds kc_idp_hint only for an enabled provider alias', async () => {
    const controller = createPortalAuthController(config, {
      fetch: fetchDiscovery,
      profile: { bootstrap: vi.fn() },
      verifier: { verify: vi.fn() },
    });

    const result = await controller.createLogin('company-gitlab');
    const authorizationUrl = new URL(result.authorizationUrl);

    expect(authorizationUrl.searchParams.get('kc_idp_hint')).toBe(
      'company-gitlab',
    );
    expect(authorizationUrl.searchParams.get('code_challenge_method')).toBe(
      'S256',
    );
    expect(authorizationUrl.searchParams.get('state')).toBeTruthy();
    expect(authorizationUrl.searchParams.get('nonce')).toBeTruthy();
    await expect(
      controller.createLogin('not-configured'),
    ).rejects.toMatchObject({
      category: ErrorCategory.Authentication,
      code: 'OIDC_PROVIDER_NOT_ENABLED',
    });
  });
});

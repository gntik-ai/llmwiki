import { describe, expect, it } from 'vitest';

import { portalAuthConfigFromEnv } from './config.js';

const baseEnvironment = {
  FALCONE_API_BASE_URL: 'https://api.example.test',
  FALCONE_ISSUER: 'https://identity.example.test/realms/tenant-1',
  PORTAL_OIDC_CLIENT_ID: 'llmwiki-portal',
  PORTAL_PUBLIC_ORIGIN: 'https://wiki.example.test',
};

describe('Story S2 AUTH-005/AUTH-006: realm-projected provider config', () => {
  it('exposes enabled providers from config without a compiled-in provider list', () => {
    const config = portalAuthConfigFromEnv({
      ...baseEnvironment,
      OIDC_IDENTITY_PROVIDERS_JSON: JSON.stringify([
        { alias: 'google', displayName: 'Google', enabled: true },
        { alias: 'github', displayName: 'GitHub', enabled: false },
        { alias: 'gitlab-company', displayName: 'Company GitLab' },
      ]),
    });

    expect(config.providers).toEqual([
      { alias: 'google', displayName: 'Google' },
      { alias: 'gitlab-company', displayName: 'Company GitLab' },
    ]);
  });

  it('fails closed for an unsafe provider alias', () => {
    expect(() =>
      portalAuthConfigFromEnv({
        ...baseEnvironment,
        OIDC_IDENTITY_PROVIDERS_JSON: JSON.stringify([
          { alias: 'google&prompt=none', displayName: 'Google' },
        ]),
      }),
    ).toThrowError(/safe alias/);
  });
});

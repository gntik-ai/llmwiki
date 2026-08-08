import type { FalconeAuthClient } from '@llmwiki/shared';
import { SignJWT, createLocalJWKSet, exportJWK, generateKeyPair } from 'jose';
import { describe, expect, it, vi } from 'vitest';

import { createTokenVerifier } from './token-verifier.js';

const issuer = 'https://identity.example.test/realms/tenant-1';
const clientId = 'llmwiki-portal';
const auth = {
  createAuthorizationRequest: vi.fn(),
  discover: vi.fn(),
  exchangeAuthorizationCode: vi.fn(),
  refreshAccessToken: vi.fn(),
  validateCallback: vi.fn(),
} satisfies FalconeAuthClient;

describe('Story S2 AUTH-024/AUTH-025: signed OIDC token validation', () => {
  it('verifies issuer, audience, subject, nonce, and workspace claims', async () => {
    const { privateKey, publicKey } = await generateKeyPair('RS256');
    const publicJwk = await exportJWK(publicKey);
    publicJwk.kid = 'test-key';
    publicJwk.alg = 'RS256';
    const keySet = createLocalJWKSet({ keys: [publicJwk] });
    const now = Math.floor(Date.now() / 1000);
    const idToken = await new SignJWT({
      name: 'Ada Lovelace',
      nonce: 'nonce-1',
      preferred_username: 'ada',
    })
      .setProtectedHeader({ alg: 'RS256', kid: 'test-key' })
      .setIssuer(issuer)
      .setAudience(clientId)
      .setSubject('keycloak-user-1')
      .setIssuedAt(now)
      .setExpirationTime(now + 300)
      .sign(privateKey);
    const accessToken = await new SignJWT({ workspace_id: 'workspace-1' })
      .setProtectedHeader({ alg: 'RS256', kid: 'test-key' })
      .setIssuer(issuer)
      .setSubject('keycloak-user-1')
      .setIssuedAt(now)
      .setExpirationTime(now + 300)
      .sign(privateKey);
    const verifier = createTokenVerifier({
      auth,
      clientId,
      issuer,
      keySet,
    });

    await expect(
      verifier.verify({ accessToken, idToken, tokenType: 'Bearer' }, 'nonce-1'),
    ).resolves.toMatchObject({
      subject: 'keycloak-user-1',
      tenantId: 'tenant-1',
      workspaceId: 'workspace-1',
    });
    await expect(
      verifier.verify(
        { accessToken, idToken, tokenType: 'Bearer' },
        'attacker-nonce',
      ),
    ).rejects.toMatchObject({ code: 'OIDC_NONCE_MISMATCH' });
  });
});

import { createHash } from 'node:crypto';

import { describe, expect, it } from 'vitest';

import {
  createFalconeClient,
  ErrorCategory,
  isTokenExpired,
} from '../index.js';
import { fetchFixture, headerFrom, jsonResponse } from './test-fixtures.js';

const discovery = {
  authorization_endpoint: 'https://identity.example.test/authorize',
  code_challenge_methods_supported: ['S256'],
  issuer: 'https://identity.example.test/realms/ten_a',
  jwks_uri: 'https://identity.example.test/jwks',
  token_endpoint: 'https://identity.example.test/token',
} as const;

describe('Story S1 / FR-AUTH-01: OIDC code + PKCE groundwork', () => {
  it('discovers the configured issuer and creates an S256 authorization request', async () => {
    const fixture = fetchFixture(jsonResponse(discovery));
    const client = createFalconeClient({
      apiBaseUrl: 'https://falcone.example.test/',
      fetch: fixture.fetch,
      getAccessToken: () => 'access-token',
      issuer: discovery.issuer,
      workspaceId: 'wrk_a',
    });

    const request = await client.auth.createAuthorizationRequest({
      clientId: 'llmwiki-bff',
      redirectUri: 'https://wiki.example.test/auth/callback',
      scopes: ['openid', 'profile', 'email'],
    });
    const url = new URL(request.authorizationUrl);
    const expectedChallenge = createHash('sha256')
      .update(request.codeVerifier)
      .digest('base64url');

    expect(fixture.calls[0]?.url).toBe(
      `${discovery.issuer}/.well-known/openid-configuration`,
    );
    expect(url.origin + url.pathname).toBe(discovery.authorization_endpoint);
    expect(url.searchParams.get('response_type')).toBe('code');
    expect(url.searchParams.get('code_challenge_method')).toBe('S256');
    expect(url.searchParams.get('code_challenge')).toBe(expectedChallenge);
    expect(url.searchParams.get('state')).toBe(request.state);
    expect(url.searchParams.get('nonce')).toBe(request.nonce);
    expect(request.codeVerifier.length).toBeGreaterThanOrEqual(43);
  });

  it('validates callback state and exchanges the code without a client secret', async () => {
    const fixture = fetchFixture(
      jsonResponse(discovery),
      jsonResponse({
        access_token: 'issued-access-token',
        expires_in: 300,
        id_token: 'issued-id-token',
        refresh_token: 'issued-refresh-token',
        scope: 'openid profile',
        token_type: 'Bearer',
      }),
    );
    const client = createFalconeClient({
      apiBaseUrl: 'https://falcone.example.test',
      fetch: fixture.fetch,
      issuer: discovery.issuer,
      workspaceId: 'wrk_a',
    });
    const authRequest = await client.auth.createAuthorizationRequest({
      clientId: 'llmwiki-bff',
      redirectUri: 'https://wiki.example.test/auth/callback',
    });
    const callback = client.auth.validateCallback(
      `https://wiki.example.test/auth/callback?code=code-123&state=${authRequest.state}`,
      authRequest.state,
      'https://wiki.example.test/auth/callback',
    );
    const tokens = await client.auth.exchangeAuthorizationCode({
      clientId: 'llmwiki-bff',
      code: callback.code,
      codeVerifier: authRequest.codeVerifier,
      redirectUri: 'https://wiki.example.test/auth/callback',
    });
    const tokenCall = fixture.calls[1];
    if (!tokenCall) throw new Error('Expected the token endpoint request');
    const form = new URLSearchParams(String(tokenCall?.init?.body));

    expect(tokens).toMatchObject({
      accessToken: 'issued-access-token',
      tokenType: 'Bearer',
    });
    expect(form.get('grant_type')).toBe('authorization_code');
    expect(form.get('code_verifier')).toBe(authRequest.codeVerifier);
    expect(form.has('client_secret')).toBe(false);
    expect(headerFrom(tokenCall, 'content-type')).toBe(
      'application/x-www-form-urlencoded;charset=UTF-8',
    );
  });

  it('rejects a callback with mismatched state before token exchange', () => {
    const client = createFalconeClient({
      apiBaseUrl: 'https://falcone.example.test',
      issuer: discovery.issuer,
      workspaceId: 'wrk_a',
    });

    expect(() =>
      client.auth.validateCallback(
        'https://wiki.example.test/auth/callback?code=code-123&state=wrong',
        'expected',
        'https://wiki.example.test/auth/callback',
      ),
    ).toThrowError(
      expect.objectContaining({
        category: ErrorCategory.Authentication,
        code: 'OIDC_STATE_MISMATCH',
      }),
    );
  });

  it('rejects a callback delivered to a different redirect URI', () => {
    const client = createFalconeClient({
      apiBaseUrl: 'https://falcone.example.test',
      issuer: discovery.issuer,
      workspaceId: 'wrk_a',
    });

    expect(() =>
      client.auth.validateCallback(
        'https://wiki.example.test/other/callback?code=code-123&state=expected',
        'expected',
        'https://wiki.example.test/auth/callback',
      ),
    ).toThrowError(
      expect.objectContaining({
        category: ErrorCategory.Authentication,
        code: 'OIDC_REDIRECT_URI_MISMATCH',
      }),
    );
  });

  it('refreshes a token through the discovered token endpoint', async () => {
    const fixture = fetchFixture(
      jsonResponse(discovery),
      jsonResponse({
        access_token: 'new-access-token',
        expires_in: 300,
        token_type: 'Bearer',
      }),
    );
    const client = createFalconeClient({
      apiBaseUrl: 'https://falcone.example.test',
      fetch: fixture.fetch,
      issuer: discovery.issuer,
      workspaceId: 'wrk_a',
    });

    const tokens = await client.auth.refreshAccessToken({
      clientId: 'llmwiki-bff',
      refreshToken: 'refresh-token',
    });
    const form = new URLSearchParams(String(fixture.calls[1]?.init?.body));

    expect(tokens.accessToken).toBe('new-access-token');
    expect(form.get('grant_type')).toBe('refresh_token');
    expect(form.get('refresh_token')).toBe('refresh-token');
  });

  it('applies clock skew when checking token expiry without storing the token', () => {
    expect(
      isTokenExpired(
        { accessToken: 'short-lived', expiresAt: 31_000, tokenType: 'Bearer' },
        1_000,
        30,
      ),
    ).toBe(true);
    expect(
      isTokenExpired({ accessToken: 'opaque', tokenType: 'Bearer' }, 1_000),
    ).toBe(false);
  });
});

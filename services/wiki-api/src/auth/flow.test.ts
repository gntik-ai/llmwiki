import {
  AppError,
  ErrorCategory,
  type FalconeAuthClient,
} from '@llmwiki/shared';
import { describe, expect, it, vi } from 'vitest';

import { completeAuthorization, type TokenVerifier } from './flow.js';

const transaction = {
  codeVerifier: 'expected-pkce-verifier',
  nonce: 'expected-nonce',
  redirectUri: 'https://portal.example.test/api/auth/callback',
  state: 'expected-state',
};

function authClient(
  exchangeAuthorizationCode: FalconeAuthClient['exchangeAuthorizationCode'],
): FalconeAuthClient {
  return {
    createAuthorizationRequest: vi.fn(),
    discover: vi.fn(),
    exchangeAuthorizationCode,
    refreshAccessToken: vi.fn(),
    validateCallback(callbackUrl, expectedState, expectedRedirectUri) {
      const url = new URL(callbackUrl);
      if (
        url.searchParams.get('state') !== expectedState ||
        `${url.origin}${url.pathname}` !== expectedRedirectUri.toString()
      ) {
        throw new AppError({
          category: ErrorCategory.Authentication,
          code: 'OIDC_CALLBACK_INVALID',
          correlationId: 'corr-bad-state',
          message: 'OIDC callback validation failed',
        });
      }
      return { code: url.searchParams.get('code') ?? '' };
    },
  };
}

const verifier: TokenVerifier = {
  verify: vi.fn().mockResolvedValue({
    displayName: 'Ada Lovelace',
    email: 'ada@example.test',
    subject: 'keycloak-user-1',
    tenantId: 'tenant-1',
    username: 'ada',
    workspaceId: 'workspace-1',
  }),
};

describe('Story S2 AUTH-024: OIDC callback validation', () => {
  it('rejects a callback with the wrong state before exchanging the code', async () => {
    const exchange = vi.fn();

    await expect(
      completeAuthorization({
        auth: authClient(exchange),
        callbackUrl:
          'https://portal.example.test/api/auth/callback?code=code-1&state=attacker-state',
        clientId: 'portal-client',
        transaction,
        verifier,
      }),
    ).rejects.toMatchObject({
      category: ErrorCategory.Authentication,
      code: 'OIDC_CALLBACK_INVALID',
    });
    expect(exchange).not.toHaveBeenCalled();
  });

  it('rejects a bad PKCE verifier as an authentication error', async () => {
    const exchange = vi.fn().mockRejectedValue(
      new AppError({
        category: ErrorCategory.Authentication,
        code: 'OIDC_PKCE_REJECTED',
        correlationId: 'corr-bad-pkce',
        message: 'The authorization code or PKCE verifier was rejected',
      }),
    );

    await expect(
      completeAuthorization({
        auth: authClient(exchange),
        callbackUrl:
          'https://portal.example.test/api/auth/callback?code=code-1&state=expected-state',
        clientId: 'portal-client',
        transaction,
        verifier,
      }),
    ).rejects.toMatchObject({
      category: ErrorCategory.Authentication,
      code: 'OIDC_PKCE_REJECTED',
    });
    expect(exchange).toHaveBeenCalledWith({
      clientId: 'portal-client',
      code: 'code-1',
      codeVerifier: 'expected-pkce-verifier',
      redirectUri: transaction.redirectUri,
    });
  });
});

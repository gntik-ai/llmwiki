import { AppError, ErrorCategory } from '@llmwiki/shared';
import { afterEach, describe, expect, it } from 'vitest';

import { buildApp } from '../app.js';
import { InMemorySessionStore, type AuthSession } from './session-store.js';

const session: AuthSession = {
  csrfToken: 'csrf-token-1',
  expiresAt: Date.now() + 60_000,
  identity: {
    displayName: 'Ada Lovelace',
    email: 'ada@example.test',
    subject: 'keycloak-user-1',
    tenantId: 'tenant-1',
    username: 'ada',
    workspaceId: 'workspace-1',
  },
  tokens: {
    accessToken: 'access-token',
    idToken: 'id-token',
    tokenType: 'Bearer',
  },
};

describe('Story S2 AUTH-009/AUTH-010/AUTH-024: session boundaries', () => {
  const apps: Array<ReturnType<typeof buildApp>> = [];

  afterEach(async () => {
    await Promise.all(apps.splice(0).map((app) => app.close()));
  });

  it('sets the session cookie HttpOnly, Secure, SameSite=Lax, and host-only', async () => {
    const sessions = new InMemorySessionStore<AuthSession>();
    const app = buildApp({
      auth: {
        completeLogin: async () => session,
        createLogin: async () => ({
          authorizationUrl: 'https://identity.example.test/authorize',
          transactionId: 'transaction-1',
        }),
        createLogout: async () => '/api/auth/logout/continue?token=logout-1',
        providers: [],
      },
      sessions,
    });
    apps.push(app);

    const response = await app.inject({
      method: 'GET',
      url: '/api/auth/callback?code=code-1&state=state-1',
      headers: { cookie: '__Host-llmwiki_oidc=transaction-1' },
    });

    expect(response.statusCode).toBe(302);
    const cookies = response.headers['set-cookie'];
    const sessionCookie = (Array.isArray(cookies) ? cookies : [cookies]).find(
      (value) => value?.startsWith('__Host-llmwiki_session='),
    );
    expect(sessionCookie).toMatch(
      /^__Host-llmwiki_session=[^;]+; Path=\/; HttpOnly; Secure; SameSite=Lax$/,
    );
    expect(sessionCookie).not.toContain('Domain=');
  });

  it('rejects logout without the session CSRF token and accepts the exact token', async () => {
    const sessions = new InMemorySessionStore<AuthSession>();
    sessions.set('session-1', session, session.expiresAt);
    const app = buildApp({
      auth: {
        completeLogin: async () => session,
        createLogin: async () => ({
          authorizationUrl: 'https://identity.example.test/authorize',
          transactionId: 'transaction-1',
        }),
        createLogout: async () => '/api/auth/logout/continue?token=logout-1',
        providers: [],
      },
      sessions,
    });
    apps.push(app);

    const withoutToken = await app.inject({
      method: 'POST',
      url: '/api/auth/logout',
      headers: { cookie: '__Host-llmwiki_session=session-1' },
    });
    const wrongToken = await app.inject({
      method: 'POST',
      url: '/api/auth/logout',
      headers: {
        cookie: '__Host-llmwiki_session=session-1',
        'x-csrf-token': 'wrong-token',
      },
    });
    const accepted = await app.inject({
      method: 'POST',
      url: '/api/auth/logout',
      headers: {
        cookie: '__Host-llmwiki_session=session-1',
        'x-csrf-token': session.csrfToken,
      },
    });

    expect(withoutToken.statusCode).toBe(403);
    expect(wrongToken.statusCode).toBe(403);
    expect(accepted.statusCode).toBe(200);
    expect(accepted.json()).toEqual({
      continueUrl: '/api/auth/logout/continue?token=logout-1',
    });
    expect(sessions.get('session-1')).toBeUndefined();
    expect(accepted.headers['set-cookie']).toMatch(
      /^__Host-llmwiki_session=; Max-Age=0; Path=\/; Expires=.*; HttpOnly; Secure; SameSite=Lax$/,
    );
  });

  it('returns an actionable callback error when no personal workspace is bound', async () => {
    const sessions = new InMemorySessionStore<AuthSession>();
    const app = buildApp({
      auth: {
        completeLogin: async () => {
          throw new AppError({
            category: ErrorCategory.Authorization,
            code: 'PERSONAL_WORKSPACE_NOT_FOUND',
            correlationId: 'corr-workspace-missing',
            message: 'No personal workspace is assigned to this identity',
          });
        },
        createLogin: async () => ({
          authorizationUrl: 'https://identity.example.test/authorize',
          transactionId: 'transaction-1',
        }),
        createLogout: async () => '/api/auth/logout/continue?token=logout-1',
        providers: [],
      },
      sessions,
    });
    apps.push(app);

    const response = await app.inject({
      method: 'GET',
      url: '/api/auth/callback?code=code-1&state=state-1',
      headers: { cookie: '__Host-llmwiki_oidc=transaction-1' },
    });

    expect(response.statusCode).toBe(302);
    expect(response.headers.location).toBe(
      '/sign-in?error=workspace&correlationId=corr-workspace-missing',
    );
    expect(sessions.get('transaction-1')).toBeUndefined();
  });
});

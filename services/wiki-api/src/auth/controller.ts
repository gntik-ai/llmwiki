import { randomUUID } from 'node:crypto';

import {
  AppError,
  ErrorCategory,
  createFalconeAuthClient,
} from '@llmwiki/shared';

import type { PortalAuthConfig } from './config.js';
import {
  completeAuthorization,
  type AuthorizationTransaction,
  type TokenVerifier,
} from './flow.js';
import type { ProfileBootstrapper } from './profile.js';
import { createProfileBootstrapper } from './profile.js';
import {
  InMemorySessionStore,
  opaqueToken,
  type AuthSession,
  type SessionStore,
} from './session-store.js';
import { createTokenVerifier } from './token-verifier.js';

export interface SocialIdentityProvider {
  readonly alias: string;
  readonly displayName: string;
}

export interface LoginStart {
  readonly authorizationUrl: string;
  readonly transactionId: string;
}

export interface PortalAuthController {
  readonly providers: readonly SocialIdentityProvider[];
  completeLogin(
    transactionId: string,
    callbackUrl: string,
  ): Promise<AuthSession>;
  continueLogout?(token: string): string | undefined;
  createLogin(providerAlias?: string): Promise<LoginStart>;
  createLogout(session: AuthSession): Promise<string>;
}

interface LogoutTransaction {
  readonly target: string;
}

function authError(code: string, message: string): AppError {
  return new AppError({
    category: ErrorCategory.Authentication,
    code,
    correlationId: `corr-${randomUUID()}`,
    message,
  });
}

export function createPortalAuthController(
  config: PortalAuthConfig,
  dependencies: {
    readonly fetch?: typeof fetch;
    readonly now?: () => number;
    readonly profile?: ProfileBootstrapper;
    readonly transactions?: SessionStore<AuthorizationTransaction>;
    readonly verifier?: TokenVerifier;
  } = {},
): PortalAuthController {
  const fetchImpl = dependencies.fetch ?? globalThis.fetch;
  const now = dependencies.now ?? Date.now;
  const auth = createFalconeAuthClient(config.issuer, fetchImpl);
  const verifier =
    dependencies.verifier ??
    createTokenVerifier({
      auth,
      clientId: config.clientId,
      issuer: config.issuer,
    });
  const profile =
    dependencies.profile ??
    createProfileBootstrapper({
      apiBaseUrl: config.apiBaseUrl,
      collection: config.profileCollection,
      database: config.profileDatabase,
      fetch: fetchImpl,
      issuer: config.issuer,
    });
  const transactions =
    dependencies.transactions ??
    new InMemorySessionStore<AuthorizationTransaction>(now);
  const logouts = new InMemorySessionStore<LogoutTransaction>(now);
  const providerAliases = new Set(config.providers.map(({ alias }) => alias));

  return {
    providers: config.providers,

    async completeLogin(transactionId, callbackUrl) {
      const transaction = transactions.consume(transactionId);
      if (!transaction) {
        throw authError(
          'OIDC_TRANSACTION_INVALID',
          'The OIDC login transaction is missing, expired, or already used',
        );
      }
      const completed = await completeAuthorization({
        auth,
        callbackUrl: new URL(callbackUrl, config.publicOrigin),
        clientId: config.clientId,
        transaction,
        verifier,
      });
      await profile.bootstrap(completed.identity, completed.tokens);
      return {
        csrfToken: opaqueToken(),
        expiresAt: now() + config.sessionTtlMs,
        identity: completed.identity,
        tokens: completed.tokens,
      };
    },

    continueLogout(token) {
      return logouts.consume(token)?.target;
    },

    async createLogin(providerAlias) {
      if (providerAlias && !providerAliases.has(providerAlias)) {
        throw authError(
          'OIDC_PROVIDER_NOT_ENABLED',
          'The requested identity provider is not enabled for this realm',
        );
      }
      const request = await auth.createAuthorizationRequest({
        clientId: config.clientId,
        redirectUri: config.redirectUri,
      });
      const authorizationUrl = new URL(request.authorizationUrl);
      if (providerAlias)
        authorizationUrl.searchParams.set('kc_idp_hint', providerAlias);
      const transactionId = opaqueToken();
      transactions.set(
        transactionId,
        {
          codeVerifier: request.codeVerifier,
          nonce: request.nonce,
          redirectUri: config.redirectUri,
          state: request.state,
        },
        now() + config.transactionTtlMs,
      );
      return {
        authorizationUrl: authorizationUrl.toString(),
        transactionId,
      };
    },

    async createLogout(session) {
      const token = opaqueToken();
      const discovery = await auth.discover();
      let target = `${config.publicOrigin}/sign-in?logged_out=1`;
      if (discovery.end_session_endpoint) {
        const logoutUrl = new URL(discovery.end_session_endpoint);
        logoutUrl.searchParams.set('client_id', config.clientId);
        if (session.tokens.idToken)
          logoutUrl.searchParams.set('id_token_hint', session.tokens.idToken);
        logoutUrl.searchParams.set('post_logout_redirect_uri', target);
        target = logoutUrl.toString();
      }
      logouts.set(
        token,
        { target },
        now() + Math.min(config.transactionTtlMs, 60_000),
      );
      return `/api/auth/logout/continue?token=${encodeURIComponent(token)}`;
    },
  };
}

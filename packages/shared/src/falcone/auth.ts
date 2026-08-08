import { AppError, ErrorCategory } from '../errors.js';
import {
  appErrorFromResponse,
  appErrorFromUnknown,
  createCorrelationId,
} from './errors.js';

export interface OidcDiscoveryDocument {
  readonly authorization_endpoint: string;
  readonly code_challenge_methods_supported?: readonly string[];
  readonly end_session_endpoint?: string;
  readonly issuer: string;
  readonly jwks_uri: string;
  readonly token_endpoint: string;
}

export interface AuthorizationRequestOptions {
  readonly clientId: string;
  readonly redirectUri: string;
  readonly scopes?: readonly string[];
}

export interface AuthorizationRequest {
  readonly authorizationUrl: string;
  readonly codeVerifier: string;
  readonly nonce: string;
  readonly state: string;
}

export interface AuthorizationCallback {
  readonly code: string;
}

export interface AuthorizationCodeExchange {
  readonly clientId: string;
  readonly code: string;
  readonly codeVerifier: string;
  readonly redirectUri: string;
}

export interface RefreshTokenExchange {
  readonly clientId: string;
  readonly refreshToken: string;
}

export interface TokenSet {
  readonly accessToken: string;
  readonly expiresAt?: number;
  readonly expiresIn?: number;
  readonly idToken?: string;
  readonly refreshToken?: string;
  readonly scope?: string;
  readonly tokenType: string;
}

interface RawTokenSet {
  readonly access_token?: unknown;
  readonly error?: unknown;
  readonly error_description?: unknown;
  readonly expires_in?: unknown;
  readonly id_token?: unknown;
  readonly refresh_token?: unknown;
  readonly scope?: unknown;
  readonly token_type?: unknown;
}

export interface FalconeAuthClient {
  createAuthorizationRequest(
    options: AuthorizationRequestOptions,
  ): Promise<AuthorizationRequest>;
  discover(): Promise<OidcDiscoveryDocument>;
  exchangeAuthorizationCode(
    options: AuthorizationCodeExchange,
  ): Promise<TokenSet>;
  refreshAccessToken(options: RefreshTokenExchange): Promise<TokenSet>;
  validateCallback(
    callbackUrl: string | URL,
    expectedState: string,
    expectedRedirectUri: string | URL,
  ): AuthorizationCallback;
}

function base64Url(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString('base64url');
}

function randomValue(size: number): string {
  return base64Url(globalThis.crypto.getRandomValues(new Uint8Array(size)));
}

async function pkce(): Promise<{
  readonly challenge: string;
  readonly verifier: string;
}> {
  const verifier = randomValue(64);
  const digest = await globalThis.crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(verifier),
  );
  return { challenge: base64Url(new Uint8Array(digest)), verifier };
}

function secureEqual(left: string, right: string): boolean {
  const leftBytes = new TextEncoder().encode(left);
  const rightBytes = new TextEncoder().encode(right);
  let difference = leftBytes.length ^ rightBytes.length;
  const length = Math.max(leftBytes.length, rightBytes.length);
  for (let index = 0; index < length; index += 1) {
    difference |= (leftBytes[index] ?? 0) ^ (rightBytes[index] ?? 0);
  }
  return difference === 0;
}

function oidcUrl(value: string, correlationId: string): URL {
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' && url.protocol !== 'http:')
      throw new Error('unsupported protocol');
    return url;
  } catch (error) {
    throw new AppError({
      category: ErrorCategory.Authentication,
      cause: error,
      code: 'OIDC_ENDPOINT_INVALID',
      correlationId,
      message: 'OIDC discovery returned an invalid endpoint URL',
    });
  }
}

function stringField(value: unknown): string | undefined {
  return typeof value === 'string' && value ? value : undefined;
}

function tokenSet(raw: RawTokenSet, correlationId: string): TokenSet {
  const accessToken = stringField(raw.access_token);
  const tokenType = stringField(raw.token_type);
  if (!accessToken || !tokenType) {
    throw new AppError({
      category: ErrorCategory.Authentication,
      code: 'OIDC_TOKEN_RESPONSE_INVALID',
      correlationId,
      message:
        'The OIDC token response did not contain an access token and token type',
    });
  }
  const expiresIn =
    typeof raw.expires_in === 'number' ? raw.expires_in : undefined;
  const idToken = stringField(raw.id_token);
  const refreshToken = stringField(raw.refresh_token);
  const scope = stringField(raw.scope);
  return {
    accessToken,
    tokenType,
    ...(expiresIn === undefined
      ? {}
      : { expiresAt: Date.now() + expiresIn * 1000, expiresIn }),
    ...(idToken === undefined ? {} : { idToken }),
    ...(refreshToken === undefined ? {} : { refreshToken }),
    ...(scope === undefined ? {} : { scope }),
  };
}

export function isTokenExpired(
  tokens: TokenSet,
  now = Date.now(),
  clockSkewSeconds = 30,
): boolean {
  return (
    tokens.expiresAt !== undefined &&
    tokens.expiresAt <= now + clockSkewSeconds * 1000
  );
}

export function createFalconeAuthClient(
  issuerInput: string,
  fetchImpl: typeof fetch,
): FalconeAuthClient {
  const issuer = issuerInput.replace(/\/$/, '');
  let discovered: OidcDiscoveryDocument | undefined;

  async function discover(): Promise<OidcDiscoveryDocument> {
    if (discovered) return discovered;
    const correlationId = createCorrelationId();
    let response: Response;
    try {
      response = await fetchImpl(`${issuer}/.well-known/openid-configuration`, {
        headers: {
          accept: 'application/json',
          'x-correlation-id': correlationId,
        },
      });
    } catch (error) {
      throw appErrorFromUnknown(error, correlationId, {
        category: ErrorCategory.Authentication,
        code: 'OIDC_DISCOVERY_FAILED',
        prefix: 'OIDC discovery failed',
      });
    }
    if (!response.ok)
      throw await appErrorFromResponse(
        response,
        correlationId,
        ErrorCategory.Authentication,
      );

    let document: OidcDiscoveryDocument;
    try {
      document = (await response.json()) as OidcDiscoveryDocument;
    } catch (error) {
      throw appErrorFromUnknown(error, correlationId, {
        category: ErrorCategory.Authentication,
        code: 'OIDC_DISCOVERY_INVALID',
        prefix: 'OIDC discovery returned invalid JSON',
      });
    }
    if (
      document.issuer?.replace(/\/$/, '') !== issuer ||
      !document.authorization_endpoint ||
      !document.token_endpoint ||
      !document.jwks_uri
    ) {
      throw new AppError({
        category: ErrorCategory.Authentication,
        code: 'OIDC_DISCOVERY_INVALID',
        correlationId,
        message:
          'OIDC discovery did not match the configured issuer or omitted required endpoints',
      });
    }
    oidcUrl(document.authorization_endpoint, correlationId);
    oidcUrl(document.token_endpoint, correlationId);
    oidcUrl(document.jwks_uri, correlationId);
    if (!document.code_challenge_methods_supported?.includes('S256')) {
      throw new AppError({
        category: ErrorCategory.Policy,
        code: 'OIDC_PKCE_S256_UNSUPPORTED',
        correlationId,
        message:
          'The configured OIDC issuer does not advertise PKCE S256 support',
      });
    }
    discovered = document;
    return document;
  }

  async function postToken(form: URLSearchParams): Promise<TokenSet> {
    const document = await discover();
    const correlationId = createCorrelationId();
    let response: Response;
    try {
      response = await fetchImpl(document.token_endpoint, {
        body: form,
        headers: {
          accept: 'application/json',
          'content-type': 'application/x-www-form-urlencoded;charset=UTF-8',
          'x-correlation-id': correlationId,
        },
        method: 'POST',
      });
    } catch (error) {
      throw appErrorFromUnknown(error, correlationId, {
        category: ErrorCategory.Authentication,
        code: 'OIDC_TOKEN_REQUEST_FAILED',
        prefix: 'OIDC token request failed',
      });
    }
    if (!response.ok)
      throw await appErrorFromResponse(
        response,
        correlationId,
        ErrorCategory.Authentication,
      );
    let raw: RawTokenSet;
    try {
      raw = (await response.json()) as RawTokenSet;
    } catch (error) {
      throw appErrorFromUnknown(error, correlationId, {
        category: ErrorCategory.Authentication,
        code: 'OIDC_TOKEN_RESPONSE_INVALID',
        prefix: 'OIDC token response was invalid',
      });
    }
    return tokenSet(raw, correlationId);
  }

  return {
    async createAuthorizationRequest(options) {
      const document = await discover();
      const pair = await pkce();
      const state = randomValue(32);
      const nonce = randomValue(32);
      const url = oidcUrl(
        document.authorization_endpoint,
        createCorrelationId(),
      );
      url.searchParams.set('client_id', options.clientId);
      url.searchParams.set('redirect_uri', options.redirectUri);
      url.searchParams.set('response_type', 'code');
      url.searchParams.set(
        'scope',
        (options.scopes ?? ['openid', 'profile', 'email']).join(' '),
      );
      url.searchParams.set('state', state);
      url.searchParams.set('nonce', nonce);
      url.searchParams.set('code_challenge', pair.challenge);
      url.searchParams.set('code_challenge_method', 'S256');
      return {
        authorizationUrl: url.toString(),
        codeVerifier: pair.verifier,
        nonce,
        state,
      };
    },
    discover,
    exchangeAuthorizationCode(options) {
      return postToken(
        new URLSearchParams({
          client_id: options.clientId,
          code: options.code,
          code_verifier: options.codeVerifier,
          grant_type: 'authorization_code',
          redirect_uri: options.redirectUri,
        }),
      );
    },
    refreshAccessToken(options) {
      return postToken(
        new URLSearchParams({
          client_id: options.clientId,
          grant_type: 'refresh_token',
          refresh_token: options.refreshToken,
        }),
      );
    },
    validateCallback(callbackUrl, expectedState, expectedRedirectUri) {
      let url: URL;
      let redirectUrl: URL;
      try {
        url = callbackUrl instanceof URL ? callbackUrl : new URL(callbackUrl);
        redirectUrl =
          expectedRedirectUri instanceof URL
            ? expectedRedirectUri
            : new URL(expectedRedirectUri);
      } catch (error) {
        throw new AppError({
          category: ErrorCategory.Authentication,
          cause: error,
          code: 'OIDC_CALLBACK_INVALID',
          correlationId: createCorrelationId(),
          message: 'OIDC callback URL was invalid',
        });
      }
      if (
        url.origin !== redirectUrl.origin ||
        url.pathname !== redirectUrl.pathname
      ) {
        throw new AppError({
          category: ErrorCategory.Authentication,
          code: 'OIDC_REDIRECT_URI_MISMATCH',
          correlationId: createCorrelationId(),
          message: 'OIDC callback did not use the initiating redirect URI',
        });
      }
      const returnedState = url.searchParams.get('state') ?? '';
      if (!secureEqual(returnedState, expectedState)) {
        throw new AppError({
          category: ErrorCategory.Authentication,
          code: 'OIDC_STATE_MISMATCH',
          correlationId: createCorrelationId(),
          message: 'OIDC callback state did not match the initiating request',
        });
      }
      const oidcError = url.searchParams.get('error');
      if (oidcError) {
        throw new AppError({
          category: ErrorCategory.Authentication,
          code: oidcError,
          correlationId: createCorrelationId(),
          message:
            url.searchParams.get('error_description') ??
            `OIDC authorization failed: ${oidcError}`,
        });
      }
      const code = url.searchParams.get('code');
      if (!code) {
        throw new AppError({
          category: ErrorCategory.Authentication,
          code: 'OIDC_CODE_MISSING',
          correlationId: createCorrelationId(),
          message: 'OIDC callback did not contain an authorization code',
        });
      }
      return { code };
    },
  };
}

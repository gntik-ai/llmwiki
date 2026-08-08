import { randomUUID } from 'node:crypto';

import {
  AppError,
  ErrorCategory,
  type FalconeAuthClient,
  type TokenSet,
} from '@llmwiki/shared';
import {
  createRemoteJWKSet,
  jwtVerify,
  type JWTPayload,
  type JWTVerifyGetKey,
} from 'jose';

import type { TokenVerifier } from './flow.js';
import {
  identityFromClaims,
  secureStringEqual,
  type AuthenticatedIdentity,
} from './identity.js';

function authError(code: string, message: string, cause?: unknown): AppError {
  return new AppError({
    category: ErrorCategory.Authentication,
    ...(cause === undefined ? {} : { cause }),
    code,
    correlationId: `corr-${randomUUID()}`,
    message,
  });
}

function mergeIdentityClaims(
  idToken: JWTPayload,
  accessToken: JWTPayload,
): JWTPayload {
  return {
    ...accessToken,
    ...idToken,
    ...(idToken.workspace_id === undefined &&
    accessToken.workspace_id !== undefined
      ? { workspace_id: accessToken.workspace_id }
      : {}),
    ...(idToken.workspace_ids === undefined &&
    accessToken.workspace_ids !== undefined
      ? { workspace_ids: accessToken.workspace_ids }
      : {}),
  };
}

export function createTokenVerifier(options: {
  readonly auth: FalconeAuthClient;
  readonly clientId: string;
  readonly issuer: string;
  readonly keySet?: JWTVerifyGetKey;
}): TokenVerifier {
  let keySet: JWTVerifyGetKey | undefined = options.keySet;

  async function verify(
    tokens: TokenSet,
    expectedNonce: string,
  ): Promise<AuthenticatedIdentity> {
    if (!tokens.idToken) {
      throw authError(
        'OIDC_ID_TOKEN_MISSING',
        'The OIDC token response did not contain an ID token',
      );
    }

    try {
      if (!keySet) {
        const discovery = await options.auth.discover();
        keySet = createRemoteJWKSet(new URL(discovery.jwks_uri));
      }
      const idResult = await jwtVerify(tokens.idToken, keySet, {
        audience: options.clientId,
        issuer: options.issuer,
      });
      const nonce =
        typeof idResult.payload.nonce === 'string'
          ? idResult.payload.nonce
          : '';
      if (!secureStringEqual(nonce, expectedNonce)) {
        throw authError(
          'OIDC_NONCE_MISMATCH',
          'The ID token nonce did not match the initiating request',
        );
      }

      // Falcone stamps workspace context on access tokens. The access token is therefore
      // independently signature/issuer/expiry verified before its workspace claims are used.
      const accessResult = await jwtVerify(tokens.accessToken, keySet, {
        issuer: options.issuer,
      });
      if (
        idResult.payload.sub !== accessResult.payload.sub ||
        !idResult.payload.sub
      ) {
        throw authError(
          'OIDC_SUBJECT_MISMATCH',
          'The ID and access tokens do not identify the same subject',
        );
      }

      return identityFromClaims(
        mergeIdentityClaims(idResult.payload, accessResult.payload),
        options.issuer,
      );
    } catch (error) {
      if (error instanceof AppError) throw error;
      throw authError(
        'OIDC_TOKEN_VERIFICATION_FAILED',
        'OIDC token signature or claims validation failed',
        error,
      );
    }
  }

  return { verify };
}

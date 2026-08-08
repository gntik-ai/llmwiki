import type { FalconeAuthClient, TokenSet } from '@llmwiki/shared';

import type { AuthenticatedIdentity } from './identity.js';

export interface AuthorizationTransaction {
  readonly codeVerifier: string;
  readonly nonce: string;
  readonly redirectUri: string;
  readonly state: string;
}

export interface TokenVerifier {
  verify(
    tokens: TokenSet,
    expectedNonce: string,
  ): Promise<AuthenticatedIdentity>;
}

interface CompleteAuthorizationOptions {
  readonly auth: FalconeAuthClient;
  readonly callbackUrl: string | URL;
  readonly clientId: string;
  readonly transaction: AuthorizationTransaction;
  readonly verifier: TokenVerifier;
}

export interface CompletedAuthorization {
  readonly identity: AuthenticatedIdentity;
  readonly tokens: TokenSet;
}

export async function completeAuthorization({
  auth,
  callbackUrl,
  clientId,
  transaction,
  verifier,
}: CompleteAuthorizationOptions): Promise<CompletedAuthorization> {
  const { code } = auth.validateCallback(
    callbackUrl,
    transaction.state,
    transaction.redirectUri,
  );
  const tokens = await auth.exchangeAuthorizationCode({
    clientId,
    code,
    codeVerifier: transaction.codeVerifier,
    redirectUri: transaction.redirectUri,
  });
  const identity = await verifier.verify(tokens, transaction.nonce);
  return { identity, tokens };
}

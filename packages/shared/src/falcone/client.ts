import { createFalconeAuthClient, type FalconeAuthClient } from './auth.js';
import { resolveFalconeConfig } from './config.js';
import {
  createDocumentsClient,
  type FalconeDocumentsClient,
} from './documents.js';
import { createFlowsClient, type FalconeFlowsClient } from './flows.js';
import { createLlmClient, type FalconeLlmClient } from './llm.js';
import { createStorageClient, type FalconeStorageClient } from './storage.js';
import {
  createAuthenticatedFetch,
  FalconeTransport,
  type AuthenticatedFetch,
} from './transport.js';
import type { FalconeClientConfig, ResolvedFalconeConfig } from './types.js';

export interface FalconeClient {
  readonly auth: FalconeAuthClient;
  readonly config: ResolvedFalconeConfig;
  readonly documents: FalconeDocumentsClient;
  readonly fetch: AuthenticatedFetch;
  readonly flows: FalconeFlowsClient;
  readonly llm: FalconeLlmClient;
  readonly storage: FalconeStorageClient;
}

export function createFalconeClient(
  config: FalconeClientConfig,
): FalconeClient {
  const fetchImpl = config.fetch ?? globalThis.fetch;
  const resolved = resolveFalconeConfig(config);
  const transportConfig = {
    apiBaseUrl: resolved.apiBaseUrl,
    fetch: fetchImpl,
    ...(config.getAccessToken === undefined
      ? {}
      : { getAccessToken: config.getAccessToken }),
  };
  const transport = new FalconeTransport(transportConfig);

  return {
    auth: createFalconeAuthClient(resolved.issuer, fetchImpl),
    config: resolved,
    documents: createDocumentsClient(transport, resolved.workspaceId),
    fetch: createAuthenticatedFetch(transportConfig),
    flows: createFlowsClient(transport, resolved.workspaceId),
    llm: createLlmClient(transport, resolved.workspaceId),
    storage: createStorageClient(transport, resolved.workspaceId),
  };
}

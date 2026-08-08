export type AccessTokenProvider = () => Promise<string> | string;

export interface FalconeClientConfig {
  readonly apiBaseUrl: string;
  readonly fetch?: typeof fetch;
  readonly getAccessToken?: AccessTokenProvider;
  /** Absolute OIDC issuer URL. FALCONE_REALM is accepted as an environment alias. */
  readonly issuer: string;
  readonly workspaceId: string;
}

export interface FalconeEnvironment {
  readonly FALCONE_API_BASE_URL?: string;
  readonly FALCONE_ISSUER?: string;
  readonly FALCONE_REALM?: string;
  readonly FALCONE_WORKSPACE_ID?: string;
}

export interface ResolvedFalconeConfig {
  readonly apiBaseUrl: string;
  readonly issuer: string;
  readonly workspaceId: string;
}

export type JsonObject = Readonly<Record<string, unknown>>;

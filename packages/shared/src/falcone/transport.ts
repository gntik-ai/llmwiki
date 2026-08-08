import { randomUUID } from 'node:crypto';

import { AppError, ErrorCategory } from '../errors.js';
import {
  appErrorFromResponse,
  appErrorFromUnknown,
  createCorrelationId,
} from './errors.js';
import type { AccessTokenProvider } from './types.js';

export interface RequestOptions {
  readonly defaultErrorCategory?: ErrorCategory;
}

export interface TransportConfig {
  readonly apiBaseUrl: string;
  readonly fetch: typeof fetch;
  readonly getAccessToken?: AccessTokenProvider;
}

export type AuthenticatedFetch = (
  input: string | URL,
  init?: RequestInit,
  options?: RequestOptions,
) => Promise<Response>;

/** Current Falcone public API header version from its published v1 route catalog. */
export const FALCONE_API_VERSION = '2026-03-26';

export class FalconeTransport {
  readonly #apiBaseUrl: URL;
  readonly #fetch: typeof fetch;
  readonly #getAccessToken: AccessTokenProvider | undefined;

  constructor(config: TransportConfig) {
    try {
      this.#apiBaseUrl = new URL(
        config.apiBaseUrl.endsWith('/')
          ? config.apiBaseUrl
          : `${config.apiBaseUrl}/`,
      );
    } catch (error) {
      throw new AppError({
        category: ErrorCategory.Validation,
        cause: error,
        code: 'FALCONE_CONFIG_INVALID_URL',
        correlationId: createCorrelationId(),
        message: 'Falcone API base URL must be an absolute URL',
      });
    }
    this.#fetch = config.fetch;
    this.#getAccessToken = config.getAccessToken;
  }

  #url(input: string | URL): URL {
    const target =
      input instanceof URL
        ? new URL(input)
        : new URL(input.replace(/^\//, ''), this.#apiBaseUrl);
    if (target.origin !== this.#apiBaseUrl.origin) {
      throw new AppError({
        category: ErrorCategory.Policy,
        code: 'FALCONE_ORIGIN_MISMATCH',
        correlationId: createCorrelationId(),
        message:
          'Authenticated Falcone requests must stay on the configured API origin',
      });
    }
    return target;
  }

  async request(
    input: string | URL,
    init: RequestInit = {},
    options: RequestOptions = {},
  ): Promise<Response> {
    const target = this.#url(input);
    const correlationId =
      new Headers(init.headers).get('x-correlation-id') ??
      createCorrelationId();
    if (!this.#getAccessToken) {
      throw new AppError({
        category: ErrorCategory.Authentication,
        code: 'FALCONE_ACCESS_TOKEN_MISSING',
        correlationId,
        message: 'A Falcone access token is required for this request',
      });
    }
    let token: string;
    try {
      token = await this.#getAccessToken();
    } catch (error) {
      throw appErrorFromUnknown(error, correlationId, {
        category: ErrorCategory.Authentication,
        code: 'FALCONE_ACCESS_TOKEN_FAILED',
        prefix: 'Falcone access token resolution failed',
      });
    }
    if (typeof token !== 'string' || !token.trim()) {
      throw new AppError({
        category: ErrorCategory.Authentication,
        code: 'FALCONE_ACCESS_TOKEN_MISSING',
        correlationId,
        message: 'A Falcone access token is required for this request',
      });
    }
    const headers = new Headers(init.headers);
    headers.set('accept', headers.get('accept') ?? 'application/json');
    headers.set('authorization', `Bearer ${token}`);
    headers.set('x-correlation-id', correlationId);
    headers.set(
      'x-api-version',
      headers.get('x-api-version') ?? FALCONE_API_VERSION,
    );
    const method = (init.method ?? 'GET').toUpperCase();
    if (['DELETE', 'PATCH', 'POST', 'PUT'].includes(method)) {
      headers.set(
        'idempotency-key',
        headers.get('idempotency-key') ?? `idem-${randomUUID()}`,
      );
    }

    let response: Response;
    try {
      response = await this.#fetch(target, { ...init, headers });
    } catch (error) {
      throw appErrorFromUnknown(error, correlationId, {
        prefix: 'Falcone request failed',
      });
    }
    if (!response.ok) {
      throw await appErrorFromResponse(
        response,
        correlationId,
        options.defaultErrorCategory,
      );
    }
    return response;
  }

  async json<T>(
    input: string | URL,
    init: RequestInit = {},
    options: RequestOptions = {},
  ): Promise<T> {
    const response = await this.request(input, init, options);
    const correlationId =
      response.headers.get('x-correlation-id') ?? createCorrelationId();
    try {
      return (await response.json()) as T;
    } catch (error) {
      throw appErrorFromUnknown(error, correlationId, {
        code: 'FALCONE_INVALID_JSON',
        prefix: 'Falcone returned invalid JSON',
      });
    }
  }
}

export function createAuthenticatedFetch(
  config: TransportConfig,
): AuthenticatedFetch {
  const transport = new FalconeTransport(config);
  return (input, init, options) => transport.request(input, init, options);
}

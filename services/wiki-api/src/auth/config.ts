import { randomUUID } from 'node:crypto';

import { AppError, ErrorCategory } from '@llmwiki/shared';

import type { SocialIdentityProvider } from './controller.js';

export interface PortalAuthConfig {
  readonly apiBaseUrl: string;
  readonly clientId: string;
  readonly issuer: string;
  readonly profileCollection: string;
  readonly profileDatabase: string;
  readonly providers: readonly SocialIdentityProvider[];
  readonly publicOrigin: string;
  readonly redirectUri: string;
  readonly sessionTtlMs: number;
  readonly transactionTtlMs: number;
}

function configError(message: string): AppError {
  return new AppError({
    category: ErrorCategory.Validation,
    code: 'PORTAL_AUTH_CONFIG_INVALID',
    correlationId: `corr-${randomUUID()}`,
    message,
  });
}

function required(
  env: Readonly<Record<string, string | undefined>>,
  name: string,
): string {
  const value = env[name]?.trim();
  if (!value) throw configError(`${name} is required`);
  return value;
}

function absoluteUrl(name: string, value: string): string {
  try {
    const url = new URL(value);
    const localhost = ['localhost', '127.0.0.1', '::1'].includes(url.hostname);
    if (url.protocol !== 'https:' && !(url.protocol === 'http:' && localhost)) {
      throw new Error('HTTPS is required except on localhost');
    }
    if (url.username || url.password || url.search || url.hash) {
      throw new Error(
        'credentials, query strings, and fragments are not allowed',
      );
    }
    return url.toString().replace(/\/$/, '');
  } catch (error) {
    throw configError(
      `${name} must be an absolute HTTPS URL (HTTP is allowed only on localhost): ${error instanceof Error ? error.message : String(error)}`,
    );
  }
}

function publicOrigin(value: string): string {
  const normalized = absoluteUrl('PORTAL_PUBLIC_ORIGIN', value);
  const url = new URL(normalized);
  if (
    url.username ||
    url.password ||
    (url.pathname !== '' && url.pathname !== '/') ||
    url.search ||
    url.hash
  ) {
    throw configError('PORTAL_PUBLIC_ORIGIN must contain only scheme and host');
  }
  return url.origin;
}

function duration(
  env: Readonly<Record<string, string | undefined>>,
  name: string,
  fallback: number,
): number {
  const value = env[name];
  if (value === undefined) return fallback;
  if (!/^\d+$/.test(value))
    throw configError(`${name} must be a positive integer`);
  const parsed = Number.parseInt(value, 10);
  if (!Number.isSafeInteger(parsed) || parsed <= 0)
    throw configError(`${name} must be a positive integer`);
  return parsed;
}

function providers(
  value: string | undefined,
): readonly SocialIdentityProvider[] {
  if (!value?.trim()) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(value);
  } catch {
    throw configError('OIDC_IDENTITY_PROVIDERS_JSON must be valid JSON');
  }
  if (!Array.isArray(parsed))
    throw configError('OIDC_IDENTITY_PROVIDERS_JSON must be an array');

  const seen = new Set<string>();
  const result: SocialIdentityProvider[] = [];
  for (const entry of parsed) {
    if (!entry || typeof entry !== 'object')
      throw configError('Each identity provider must be an object');
    const record = entry as Readonly<Record<string, unknown>>;
    if (record.enabled !== undefined && typeof record.enabled !== 'boolean')
      throw configError('Identity provider enabled must be a boolean');
    if (record.enabled === false) continue;
    const alias = typeof record.alias === 'string' ? record.alias.trim() : '';
    const displayName =
      typeof record.displayName === 'string' ? record.displayName.trim() : '';
    if (!/^[a-zA-Z0-9._-]+$/.test(alias) || !displayName)
      throw configError(
        'Each enabled identity provider needs a safe alias and displayName',
      );
    if (seen.has(alias))
      throw configError(`Identity provider alias ${alias} is duplicated`);
    seen.add(alias);
    result.push({ alias, displayName });
  }
  return result;
}

export function portalAuthConfigFromEnv(
  env: Readonly<Record<string, string | undefined>> = process.env,
): PortalAuthConfig {
  const resolvedPublicOrigin = publicOrigin(
    required(env, 'PORTAL_PUBLIC_ORIGIN'),
  );
  return {
    apiBaseUrl: absoluteUrl(
      'FALCONE_API_BASE_URL',
      required(env, 'FALCONE_API_BASE_URL'),
    ),
    clientId: required(env, 'PORTAL_OIDC_CLIENT_ID'),
    issuer: absoluteUrl(
      'FALCONE_ISSUER or FALCONE_REALM',
      env.FALCONE_ISSUER ?? required(env, 'FALCONE_REALM'),
    ),
    profileCollection: env.WIKI_PROFILE_COLLECTION?.trim() || 'user_profiles',
    profileDatabase: env.WIKI_PROFILE_DATABASE?.trim() || 'llmwiki',
    // Keycloak's standard discovery document does not enumerate broker aliases. Realm
    // provisioning therefore projects its enabled provider metadata into this env value;
    // the portal renders this data and never carries a compiled-in provider list.
    providers: providers(env.OIDC_IDENTITY_PROVIDERS_JSON),
    publicOrigin: resolvedPublicOrigin,
    redirectUri: `${resolvedPublicOrigin}/api/auth/callback`,
    sessionTtlMs: duration(env, 'PORTAL_SESSION_TTL_MS', 8 * 60 * 60 * 1000),
    transactionTtlMs: duration(
      env,
      'PORTAL_OIDC_TRANSACTION_TTL_MS',
      10 * 60 * 1000,
    ),
  };
}

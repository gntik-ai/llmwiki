import { AppError, ErrorCategory } from '../errors.js';
import { createCorrelationId } from './errors.js';
import type { FalconeEnvironment, ResolvedFalconeConfig } from './types.js';

function required(name: string, value: string | undefined): string {
  const normalized = value?.trim();
  if (!normalized) {
    throw new AppError({
      category: ErrorCategory.Validation,
      code: 'FALCONE_CONFIG_MISSING',
      correlationId: createCorrelationId(),
      message: `${name} is required`,
    });
  }
  return normalized;
}

function absoluteUrl(name: string, value: string): string {
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' && url.protocol !== 'http:')
      throw new Error('unsupported protocol');
    return url.toString().replace(/\/$/, '');
  } catch {
    throw new AppError({
      category: ErrorCategory.Validation,
      code: 'FALCONE_CONFIG_INVALID_URL',
      correlationId: createCorrelationId(),
      message: `${name} must be an absolute HTTP(S) URL`,
    });
  }
}

export function resolveFalconeConfig(config: {
  readonly apiBaseUrl: string;
  readonly issuer: string;
  readonly workspaceId: string;
}): ResolvedFalconeConfig {
  return {
    apiBaseUrl: absoluteUrl(
      'apiBaseUrl',
      required('apiBaseUrl', config.apiBaseUrl),
    ),
    issuer: absoluteUrl('issuer', required('issuer', config.issuer)),
    workspaceId: required('workspaceId', config.workspaceId),
  };
}

export function falconeConfigFromEnv(
  env: FalconeEnvironment = process.env,
): ResolvedFalconeConfig {
  const apiBaseUrl = required('FALCONE_API_BASE_URL', env.FALCONE_API_BASE_URL);
  const issuer = required(
    'FALCONE_ISSUER or FALCONE_REALM',
    env.FALCONE_ISSUER ?? env.FALCONE_REALM,
  );
  const workspaceId = required(
    'FALCONE_WORKSPACE_ID',
    env.FALCONE_WORKSPACE_ID,
  );

  // Falcone exposes realm-bound Keycloak issuers as absolute URLs. A bare realm name is
  // insufficient because the API base URL does not identify the Keycloak host or path.
  return resolveFalconeConfig({ apiBaseUrl, issuer, workspaceId });
}

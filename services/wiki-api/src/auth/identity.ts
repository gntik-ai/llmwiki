import { randomUUID, timingSafeEqual } from 'node:crypto';

import { AppError, ErrorCategory } from '@llmwiki/shared';

export interface AuthenticatedIdentity {
  readonly displayName: string;
  readonly email?: string;
  readonly subject: string;
  readonly tenantId: string;
  readonly username: string;
  readonly workspaceId: string;
}

type Claims = Readonly<Record<string, unknown>>;

function correlationId(): string {
  return `corr-${randomUUID()}`;
}

function claimString(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

function claimStrings(value: unknown): readonly string[] {
  if (!Array.isArray(value)) return [];
  return [
    ...new Set(value.map(claimString).filter((item) => item !== undefined)),
  ];
}

function tenantFromIssuer(issuer: string): string {
  let url: URL;
  try {
    url = new URL(issuer);
  } catch (error) {
    throw new AppError({
      category: ErrorCategory.Authentication,
      cause: error,
      code: 'OIDC_ISSUER_INVALID',
      correlationId: correlationId(),
      message: 'The verified OIDC issuer is invalid',
    });
  }
  const path = url.pathname.replace(/\/$/, '');
  const marker = '/realms/';
  const markerIndex = path.lastIndexOf(marker);
  if (markerIndex < 0 || !path.slice(markerIndex + marker.length)) {
    throw new AppError({
      category: ErrorCategory.Authentication,
      code: 'OIDC_REALM_MISSING',
      correlationId: correlationId(),
      message: 'The verified OIDC issuer does not identify a tenant realm',
    });
  }
  return decodeURIComponent(path.slice(markerIndex + marker.length));
}

function workspaceFromClaims(claims: Claims): string {
  const explicit = claimString(claims.workspace_id);
  const available = claimStrings(claims.workspace_ids);

  if (explicit) {
    if (available.length > 0 && !available.includes(explicit)) {
      throw new AppError({
        category: ErrorCategory.Authorization,
        code: 'WORKSPACE_CLAIMS_CONFLICT',
        correlationId: correlationId(),
        message: 'The verified identity contains conflicting workspace claims',
      });
    }
    return explicit;
  }
  if (available.length === 1) return available[0] as string;
  if (available.length > 1) {
    throw new AppError({
      category: ErrorCategory.Authorization,
      code: 'PERSONAL_WORKSPACE_AMBIGUOUS',
      correlationId: correlationId(),
      message:
        'No personal workspace is selected for this identity; contact an administrator',
    });
  }
  throw new AppError({
    category: ErrorCategory.Authorization,
    code: 'PERSONAL_WORKSPACE_NOT_FOUND',
    correlationId: correlationId(),
    message:
      'No personal workspace is assigned to this identity; contact an administrator',
  });
}

export function identityFromClaims(
  claims: Claims,
  verifiedIssuer: string,
): AuthenticatedIdentity {
  const subject = claimString(claims.sub);
  if (!subject) {
    throw new AppError({
      category: ErrorCategory.Authentication,
      code: 'OIDC_SUBJECT_MISSING',
      correlationId: correlationId(),
      message: 'The verified identity does not contain a stable subject',
    });
  }
  const username =
    claimString(claims.preferred_username) ??
    claimString(claims.email) ??
    subject;
  const displayName = claimString(claims.name) ?? username;
  const email = claimString(claims.email);

  return {
    displayName,
    ...(email === undefined ? {} : { email }),
    subject,
    tenantId: tenantFromIssuer(verifiedIssuer),
    username,
    workspaceId: workspaceFromClaims(claims),
  };
}

export function secureStringEqual(left: string, right: string): boolean {
  const leftBytes = Buffer.from(left);
  const rightBytes = Buffer.from(right);
  return (
    leftBytes.length === rightBytes.length &&
    timingSafeEqual(leftBytes, rightBytes)
  );
}

import { createHash, randomUUID } from 'node:crypto';

import {
  AppError,
  ErrorCategory,
  createFalconeClient,
  type TokenSet,
} from '@llmwiki/shared';

import type { AuthenticatedIdentity } from './identity.js';

interface UserProfileDocument {
  readonly _id: string;
  readonly createdAt: string;
  readonly displayName: string;
  readonly email?: string;
  readonly identitySubject: string;
  readonly profileVersion: 1;
  readonly tenantId: string;
  readonly username: string;
  readonly workspaceId: string;
}

export interface ProfileBootstrapper {
  bootstrap(identity: AuthenticatedIdentity, tokens: TokenSet): Promise<void>;
}

function profileId(identity: AuthenticatedIdentity): string {
  const digest = createHash('sha256')
    .update(`${identity.tenantId}:${identity.workspaceId}:${identity.subject}`)
    .digest('base64url');
  return `user_${digest}`;
}

function validateProfile(
  existing: UserProfileDocument,
  identity: AuthenticatedIdentity,
): void {
  if (
    existing.identitySubject !== identity.subject ||
    existing.workspaceId !== identity.workspaceId ||
    existing.tenantId !== identity.tenantId
  ) {
    throw new AppError({
      category: ErrorCategory.Authorization,
      code: 'USER_PROFILE_BINDING_MISMATCH',
      correlationId: `corr-${randomUUID()}`,
      message: 'The existing profile is not bound to the verified identity',
    });
  }
}

export function createProfileBootstrapper(options: {
  readonly apiBaseUrl: string;
  readonly collection: string;
  readonly database: string;
  readonly fetch?: typeof fetch;
  readonly issuer: string;
}): ProfileBootstrapper {
  return {
    async bootstrap(identity, tokens) {
      const client = createFalconeClient({
        apiBaseUrl: options.apiBaseUrl,
        ...(options.fetch === undefined ? {} : { fetch: options.fetch }),
        getAccessToken: () => tokens.accessToken,
        issuer: options.issuer,
        workspaceId: identity.workspaceId,
      });
      const documentId = profileId(identity);
      try {
        const existing = await client.documents.get<UserProfileDocument>(
          options.database,
          options.collection,
          documentId,
        );
        validateProfile(existing.document, identity);
        return;
      } catch (error) {
        if (
          !(error instanceof AppError) ||
          error.category !== ErrorCategory.NotFound
        ) {
          throw error;
        }
      }

      const now = new Date().toISOString();
      const profile: UserProfileDocument = {
        _id: documentId,
        createdAt: now,
        displayName: identity.displayName,
        ...(identity.email === undefined ? {} : { email: identity.email }),
        identitySubject: identity.subject,
        profileVersion: 1,
        tenantId: identity.tenantId,
        username: identity.username,
        workspaceId: identity.workspaceId,
      };
      try {
        await client.documents.create<UserProfileDocument>(
          options.database,
          options.collection,
          profile,
        );
      } catch (createError) {
        // Concurrent first logins use the same deterministic _id. If the other request won,
        // read and validate its profile; otherwise preserve the original platform error.
        try {
          const existing = await client.documents.get<UserProfileDocument>(
            options.database,
            options.collection,
            documentId,
          );
          validateProfile(existing.document, identity);
        } catch {
          throw createError;
        }
      }
    },
  };
}

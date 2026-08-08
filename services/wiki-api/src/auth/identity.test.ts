import { ErrorCategory } from '@llmwiki/shared';
import { describe, expect, it } from 'vitest';

import { identityFromClaims } from './identity.js';

describe('Story S2 AUTH-025 and D8: verified identity/workspace binding', () => {
  it('resolves the sole personal workspace from verified token claims', () => {
    expect(
      identityFromClaims(
        {
          email: 'ada@example.test',
          name: 'Ada Lovelace',
          preferred_username: 'ada',
          sub: 'keycloak-user-1',
          workspace_ids: ['workspace-1'],
        },
        'https://identity.example.test/realms/tenant-1',
      ),
    ).toEqual({
      displayName: 'Ada Lovelace',
      email: 'ada@example.test',
      subject: 'keycloak-user-1',
      tenantId: 'tenant-1',
      username: 'ada',
      workspaceId: 'workspace-1',
    });
  });

  it('fails clearly when no personal workspace can be resolved', () => {
    expect(() =>
      identityFromClaims(
        { preferred_username: 'ada', sub: 'keycloak-user-1' },
        'https://identity.example.test/realms/tenant-1',
      ),
    ).toThrowError(
      expect.objectContaining({
        category: ErrorCategory.Authorization,
        code: 'PERSONAL_WORKSPACE_NOT_FOUND',
      }),
    );
  });

  it('does not guess when multiple workspaces exist without an explicit binding', () => {
    expect(() =>
      identityFromClaims(
        {
          sub: 'keycloak-user-1',
          workspace_ids: ['workspace-1', 'workspace-2'],
        },
        'https://identity.example.test/realms/tenant-1',
      ),
    ).toThrowError(
      expect.objectContaining({
        category: ErrorCategory.Authorization,
        code: 'PERSONAL_WORKSPACE_AMBIGUOUS',
      }),
    );
  });
});

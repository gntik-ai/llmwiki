import type { RunRecord } from '@llmwiki/analysis-orchestrator';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { buildApp } from '../app.js';
import {
  InMemorySessionStore,
  type AuthSession,
} from '../auth/session-store.js';

const session: AuthSession = {
  csrfToken: 'csrf-token-1',
  expiresAt: Date.now() + 60_000,
  identity: {
    displayName: 'Ada Lovelace',
    subject: 'maintainer-1',
    tenantId: 'tenant-1',
    username: 'ada',
    workspaceId: 'workspace-1',
  },
  tokens: { accessToken: 'access-token', tokenType: 'Bearer' },
};

const queuedRun: RunRecord = {
  audit: [],
  createdAt: '2026-08-08T11:00:00.000Z',
  id: 'run-queued',
  projectId: 'project-1',
  projectName: 'Compiler Wiki',
  publishedWikiVersionId: 'wiki-v7',
  revision: 1,
  state: 'QUEUED',
  updatedAt: '2026-08-08T11:30:00.000Z',
  workspaceId: 'workspace-1',
};

function auth() {
  return {
    completeLogin: async () => session,
    createLogin: async () => ({
      authorizationUrl: 'https://identity.example.test/authorize',
      transactionId: 'transaction-1',
    }),
    createLogout: async () => '/sign-in',
    providers: [],
  };
}

describe('Story S13 FR-RUN-04/05; RUN-017/018/019/021: cancel API', () => {
  const apps: Array<ReturnType<typeof buildApp>> = [];

  afterEach(async () => {
    await Promise.all(apps.splice(0).map((app) => app.close()));
  });

  it('uses only the authenticated actor/workspace and returns immediate queued cancellation', async () => {
    const sessions = new InMemorySessionStore<AuthSession>();
    sessions.set('session-1', session, session.expiresAt);
    const cancelRun = vi.fn().mockResolvedValue({
      ...queuedRun,
      state: 'CANCELLED',
    });
    const app = buildApp({
      auth: auth(),
      runs: {
        forSession: () => ({
          cancelRun,
          discardDraft: vi.fn(),
          getRun: vi.fn(),
          listRuns: vi.fn(),
        }),
      },
      sessions,
    });
    apps.push(app);

    const response = await app.inject({
      headers: {
        cookie: '__Host-llmwiki_session=session-1',
        'x-csrf-token': 'csrf-token-1',
      },
      method: 'POST',
      url: '/api/runs/run-queued/cancellation',
    });

    expect(response.statusCode).toBe(200);
    expect(cancelRun).toHaveBeenCalledWith({
      actorId: 'maintainer-1',
      runId: 'run-queued',
      workspaceId: 'workspace-1',
    });
    expect(response.json()).toMatchObject({
      run: { id: 'run-queued', state: 'CANCELLED' },
    });
  });

  it('returns 202 while graceful running cancellation is still requested', async () => {
    const sessions = new InMemorySessionStore<AuthSession>();
    sessions.set('session-1', session, session.expiresAt);
    const app = buildApp({
      auth: auth(),
      runs: {
        forSession: () => ({
          cancelRun: vi.fn().mockResolvedValue({
            ...queuedRun,
            flowExecutionId: 'execution-1',
            flowId: 'generate-wiki',
            id: 'run-running',
            state: 'CANCELLING',
          }),
          discardDraft: vi.fn(),
          getRun: vi.fn(),
          listRuns: vi.fn(),
        }),
      },
      sessions,
    });
    apps.push(app);

    const response = await app.inject({
      headers: {
        cookie: '__Host-llmwiki_session=session-1',
        'x-csrf-token': 'csrf-token-1',
      },
      method: 'POST',
      url: '/api/runs/run-running/cancellation',
    });

    expect(response.statusCode).toBe(202);
    expect(response.json()).toMatchObject({
      run: { id: 'run-running', state: 'CANCELLING' },
    });
  });

  it('requires an authenticated CSRF-protected request to discard a cancelled run draft', async () => {
    const sessions = new InMemorySessionStore<AuthSession>();
    sessions.set('session-1', session, session.expiresAt);
    const discardDraft = vi.fn().mockResolvedValue({
      ...queuedRun,
      draft: { artifactKeys: [], id: 'draft-1', state: 'DISCARDED' },
      state: 'CANCELLED',
    });
    const app = buildApp({
      auth: auth(),
      runs: {
        forSession: () => ({
          cancelRun: vi.fn(),
          discardDraft,
          getRun: vi.fn(),
          listRuns: vi.fn(),
        }),
      },
      sessions,
    });
    apps.push(app);

    const withoutCsrf = await app.inject({
      headers: { cookie: '__Host-llmwiki_session=session-1' },
      method: 'DELETE',
      url: '/api/runs/run-running/draft',
    });
    const discarded = await app.inject({
      headers: {
        cookie: '__Host-llmwiki_session=session-1',
        'x-csrf-token': 'csrf-token-1',
      },
      method: 'DELETE',
      url: '/api/runs/run-running/draft',
    });

    expect(withoutCsrf.statusCode).toBe(403);
    expect(discarded.statusCode).toBe(200);
    expect(discardDraft).toHaveBeenCalledWith({
      actorId: 'maintainer-1',
      runId: 'run-running',
      workspaceId: 'workspace-1',
    });
  });
});

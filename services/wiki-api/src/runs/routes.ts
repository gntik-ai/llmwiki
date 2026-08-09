import { randomUUID } from 'node:crypto';

import type {
  RunActionContext,
  RunDraft,
  RunRecord,
} from '@llmwiki/analysis-orchestrator';
import { AppError, ErrorCategory } from '@llmwiki/shared';
import type { FastifyInstance, FastifyRequest } from 'fastify';

import { sessionForRequest } from '../auth/routes.js';
import type { AuthSession, SessionStore } from '../auth/session-store.js';

export interface RunDraftView extends Omit<RunDraft, 'artifactKeys'> {
  readonly artifactCount: number;
}

export interface RunCheckpointView {
  readonly completedAt: string;
  readonly stage: string;
}

export interface RunView extends Omit<RunRecord, 'checkpoints' | 'draft'> {
  readonly checkpoints?: readonly RunCheckpointView[];
  readonly draft?: RunDraftView;
}

export interface RunOperations {
  cancelRun(context: RunActionContext): Promise<RunRecord>;
  discardDraft(context: RunActionContext): Promise<RunRecord>;
  getRun(workspaceId: string, runId: string): Promise<RunRecord>;
  listRuns(workspaceId: string): Promise<readonly RunRecord[]>;
  retryRun(context: RunActionContext): Promise<RunRecord>;
}

export interface RunOperationsFactory {
  forSession(session: AuthSession): RunOperations;
}

function requireSession(
  request: FastifyRequest,
  sessions: SessionStore<AuthSession>,
): AuthSession {
  const session = sessionForRequest(request, sessions);
  if (session) return session;
  throw new AppError({
    category: ErrorCategory.Authentication,
    code: 'SESSION_REQUIRED',
    correlationId: `corr-${randomUUID()}`,
    message: 'Authentication is required',
    status: 401,
  });
}

function runView(run: RunRecord): RunView {
  const { checkpoints, draft, ...safeRun } = run;
  return {
    ...safeRun,
    ...(checkpoints === undefined
      ? {}
      : {
          checkpoints: checkpoints.map(({ completedAt, stage }) => ({
            completedAt,
            stage,
          })),
        }),
    ...(draft
      ? {
          draft: {
            artifactCount: draft.artifactKeys.length,
            completedStages: draft.completedStages,
            createdAt: draft.createdAt,
            ...(draft.discardedAt === undefined
              ? {}
              : { discardedAt: draft.discardedAt }),
            id: draft.id,
            state: draft.state,
          },
        }
      : {}),
  };
}

export function registerRunRoutes(
  app: FastifyInstance,
  options: {
    readonly operations: RunOperationsFactory;
    readonly sessions: SessionStore<AuthSession>;
  },
): void {
  const { operations, sessions } = options;

  app.get('/api/runs', async (request) => {
    const session = requireSession(request, sessions);
    const runs = await operations
      .forSession(session)
      .listRuns(session.identity.workspaceId);
    return { runs: runs.map(runView) };
  });

  app.get<{ Params: { runId: string } }>(
    '/api/runs/:runId',
    async (request) => {
      const session = requireSession(request, sessions);
      const run = await operations
        .forSession(session)
        .getRun(session.identity.workspaceId, request.params.runId);
      return { run: runView(run) };
    },
  );

  app.post<{ Params: { runId: string } }>(
    '/api/runs/:runId/cancellation',
    async (request, reply) => {
      const session = requireSession(request, sessions);
      const run = await operations.forSession(session).cancelRun({
        actorId: session.identity.subject,
        runId: request.params.runId,
        workspaceId: session.identity.workspaceId,
      });
      return reply
        .code(run.state === 'CANCELLING' ? 202 : 200)
        .send({ run: runView(run) });
    },
  );

  app.post<{ Params: { runId: string } }>(
    '/api/runs/:runId/retries',
    async (request, reply) => {
      const session = requireSession(request, sessions);
      const run = await operations.forSession(session).retryRun({
        actorId: session.identity.subject,
        runId: request.params.runId,
        workspaceId: session.identity.workspaceId,
      });
      return reply.code(202).send({ run: runView(run) });
    },
  );

  app.delete<{ Params: { runId: string } }>(
    '/api/runs/:runId/draft',
    async (request) => {
      const session = requireSession(request, sessions);
      const run = await operations.forSession(session).discardDraft({
        actorId: session.identity.subject,
        runId: request.params.runId,
        workspaceId: session.identity.workspaceId,
      });
      return { run: runView(run) };
    },
  );
}

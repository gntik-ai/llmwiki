import {
  FalconeRunArtifactStore,
  FalconeRunRepository,
  RunCancellationCoordinator,
  type RunActionContext,
  type RunRecord,
} from '@llmwiki/analysis-orchestrator';
import { createFalconeClient } from '@llmwiki/shared';

import type { AuthSession } from '../auth/session-store.js';
import type { RunOperations, RunOperationsFactory } from './routes.js';

export interface FalconeRunOperationsConfig {
  readonly apiBaseUrl: string;
  readonly artifactBucket?: string;
  readonly collection?: string;
  readonly database?: string;
  readonly gracefulWindowMs?: number;
  readonly issuer: string;
}

export function createFalconeRunOperationsFactory(
  config: FalconeRunOperationsConfig,
): RunOperationsFactory {
  return {
    forSession(session: AuthSession): RunOperations {
      const client = createFalconeClient({
        apiBaseUrl: config.apiBaseUrl,
        getAccessToken: () => session.tokens.accessToken,
        issuer: config.issuer,
        workspaceId: session.identity.workspaceId,
      });
      const repository = new FalconeRunRepository({
        documents: client.documents,
        ...(config.collection === undefined
          ? {}
          : { collection: config.collection }),
        ...(config.database === undefined ? {} : { database: config.database }),
      });
      const coordinator = new RunCancellationCoordinator({
        artifacts: new FalconeRunArtifactStore(
          client.storage,
          config.artifactBucket,
        ),
        flows: client.flows,
        ...(config.gracefulWindowMs === undefined
          ? {}
          : { gracefulWindowMs: config.gracefulWindowMs }),
        repository,
      });

      return {
        cancelRun(context: RunActionContext): Promise<RunRecord> {
          return coordinator.requestCancellation(context);
        },
        discardDraft(context: RunActionContext): Promise<RunRecord> {
          return coordinator.discardIncompleteDraft(context);
        },
        async getRun(workspaceId: string, runId: string): Promise<RunRecord> {
          const run = await repository.get(workspaceId, runId);
          if (run.state !== 'CANCELLING') return run;
          return coordinator
            .reconcileCancellation(workspaceId, runId)
            .catch(() => run);
        },
        async listRuns(workspaceId: string): Promise<readonly RunRecord[]> {
          const runs = await repository.list(workspaceId);
          return Promise.all(
            runs.map((run) =>
              run.state === 'CANCELLING'
                ? coordinator
                    .reconcileCancellation(workspaceId, run.id)
                    .catch(() => run)
                : run,
            ),
          );
        },
      };
    },
  };
}

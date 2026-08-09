import {
  FalconeProjectConfigurationProvider,
  FalconeRunArtifactStore,
  FalconeRunCheckpointStore,
  FalconeRunRepository,
  RunCancellationCoordinator,
  RunRetryCoordinator,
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
  readonly projectCollection?: string;
  readonly projectDatabase?: string;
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
      const retryCoordinator = new RunRetryCoordinator({
        checkpoints: new FalconeRunCheckpointStore(
          client.storage,
          config.artifactBucket,
        ),
        flows: client.flows,
        projectConfigurations: new FalconeProjectConfigurationProvider({
          documents: client.documents,
          ...(config.projectCollection === undefined
            ? {}
            : { collection: config.projectCollection }),
          ...(config.projectDatabase === undefined
            ? {}
            : { database: config.projectDatabase }),
        }),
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
          if (run.state === 'CANCELLING') {
            return coordinator
              .reconcileCancellation(workspaceId, runId)
              .catch(() => run);
          }
          if (
            run.retry &&
            (run.state === 'STARTING' || run.state === 'RUNNING')
          ) {
            return retryCoordinator
              .reconcileRetry(workspaceId, runId)
              .catch(() => run);
          }
          return run;
        },
        async listRuns(workspaceId: string): Promise<readonly RunRecord[]> {
          const runs = await repository.list(workspaceId);
          return Promise.all(
            runs.map((run) => {
              if (run.state === 'CANCELLING') {
                return coordinator
                  .reconcileCancellation(workspaceId, run.id)
                  .catch(() => run);
              }
              if (
                run.retry &&
                (run.state === 'STARTING' || run.state === 'RUNNING')
              ) {
                return retryCoordinator
                  .reconcileRetry(workspaceId, run.id)
                  .catch(() => run);
              }
              return run;
            }),
          );
        },
        retryRun(context: RunActionContext): Promise<RunRecord> {
          return retryCoordinator.retry(context);
        },
      };
    },
  };
}

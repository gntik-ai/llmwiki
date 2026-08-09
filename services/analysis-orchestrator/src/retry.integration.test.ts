import { createFalconeClient } from '@llmwiki/shared';
import { describe, expect, it } from 'vitest';

import {
  FalconeRunCheckpointStore,
  FalconeRunRepository,
  RunRetryCoordinator,
} from './index.js';

const requiredEnvironment = [
  'S14_INTEGRATION',
  'FALCONE_API_BASE_URL',
  'FALCONE_ISSUER',
  'FALCONE_ACCESS_TOKEN',
  'FALCONE_WORKSPACE_ID',
  'S14_ARTIFACT_BUCKET_ID',
  'S14_KILLED_GENERATE_RUN_ID',
  'S14_CONFIG_SNAPSHOT_HASH',
] as const;
const liveEnvironmentAvailable =
  process.env.S14_INTEGRATION === '1' &&
  requiredEnvironment
    .filter((name) => name !== 'S14_INTEGRATION')
    .every((name) => Boolean(process.env[name]));

describe.skipIf(!liveEnvironmentAvailable)(
  'Story S14 FR-RUN-06; RUN-022: live killed-generate checkpoint integration',
  () => {
    it('retries the generate-killed fixture without starting acquire/analyze again', async () => {
      const workspaceId = process.env.FALCONE_WORKSPACE_ID ?? '';
      const failedRunId = process.env.S14_KILLED_GENERATE_RUN_ID ?? '';
      const client = createFalconeClient({
        apiBaseUrl: process.env.FALCONE_API_BASE_URL ?? '',
        getAccessToken: () => process.env.FALCONE_ACCESS_TOKEN ?? '',
        issuer: process.env.FALCONE_ISSUER ?? '',
        workspaceId,
      });
      const repository = new FalconeRunRepository({
        documents: client.documents,
      });
      const failed = await repository.get(workspaceId, failedRunId);
      expect(failed).toMatchObject({
        failedStage: 'generate',
        state: 'FAILED',
      });

      const coordinator = new RunRetryCoordinator({
        checkpoints: new FalconeRunCheckpointStore(
          client.storage,
          process.env.S14_ARTIFACT_BUCKET_ID,
        ),
        flows: client.flows,
        projectConfigurations: {
          getSnapshotHash: () =>
            Promise.resolve(process.env.S14_CONFIG_SNAPSHOT_HASH ?? ''),
        },
        repository,
      });
      const retried = await coordinator.retry({
        actorId: 's14-integration',
        runId: failedRunId,
        workspaceId,
      });

      expect(retried.retry).toMatchObject({
        ofRunId: failedRunId,
        reusedStages: ['acquire', 'analyze'],
        startStage: 'generate',
      });

      const startedNodes: string[] = [];
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 60_000);
      try {
        for await (const event of client.flows.subscribe(
          retried.flowExecutionId ?? '',
          { signal: controller.signal },
        )) {
          if (event.type !== 'node-status' || event.status !== 'started')
            continue;
          startedNodes.push(event.nodeId);
          if (event.nodeId === 'generate') break;
        }
      } finally {
        clearTimeout(timeout);
      }

      expect(startedNodes).toContain('generate');
      expect(startedNodes).not.toContain('acquire');
      expect(startedNodes).not.toContain('analyze');
    }, 90_000);
  },
);

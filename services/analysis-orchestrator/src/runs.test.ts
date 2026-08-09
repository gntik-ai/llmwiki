import { AppError, type FalconeDocumentsClient } from '@llmwiki/shared';
import { describe, expect, it, vi } from 'vitest';

import {
  FalconeRunRepository,
  InMemoryRunRepository,
  RunCancellationCoordinator,
  canScheduleRunStage,
  transitionRun,
  type RunRecord,
} from './runs.js';

const now = () => new Date('2026-08-08T12:00:00.000Z');

function run(
  state: RunRecord['state'],
  overrides: Partial<RunRecord> = {},
): RunRecord {
  return {
    audit: [],
    createdAt: '2026-08-08T11:00:00.000Z',
    id: 'run-1',
    projectId: 'project-1',
    projectName: 'Compiler Wiki',
    publishedWikiVersionId: 'wiki-v7',
    revision: 1,
    state,
    updatedAt: '2026-08-08T11:30:00.000Z',
    workspaceId: 'workspace-1',
    ...overrides,
  };
}

describe('Story S13 FR-RUN-04/05; RUN-017/018/019/020/021: run cancellation', () => {
  it('allows only server-controlled cancellation transitions and never revives a terminal run', () => {
    expect(
      transitionRun(run('QUEUED'), 'CANCELLING', {
        actorId: 'user-1',
        event: 'CANCELLATION_REQUESTED',
        now,
      }).state,
    ).toBe('CANCELLING');
    expect(
      transitionRun(run('CANCELLING'), 'CANCELLED', {
        actorId: 'system',
        event: 'CANCELLATION_COMPLETED',
        now,
      }).state,
    ).toBe('CANCELLED');

    expect(() =>
      transitionRun(run('SUCCEEDED'), 'RUNNING', {
        actorId: 'user-1',
        event: 'STATE_TRANSITIONED',
        now,
      }),
    ).toThrowError(AppError);
    expect(() =>
      transitionRun(run('QUEUED'), 'CANCELLED', {
        actorId: 'user-1',
        event: 'CANCELLATION_COMPLETED',
        now,
      }),
    ).toThrowError(/QUEUED.*CANCELLED/);
  });

  it('cancels a queued run immediately, removes it from eligibility, and audits both transitions', async () => {
    const repository = new InMemoryRunRepository([run('QUEUED')]);
    const flows = {
      cancel: vi.fn(),
      getStatus: vi.fn(),
    };
    const coordinator = new RunCancellationCoordinator({
      flows,
      now,
      repository,
    });

    const cancelled = await coordinator.requestCancellation({
      actorId: 'maintainer-1',
      runId: 'run-1',
      workspaceId: 'workspace-1',
    });

    expect(cancelled.state).toBe('CANCELLED');
    expect(cancelled.removedFromQueueAt).toBe('2026-08-08T12:00:00.000Z');
    expect(cancelled.publishedWikiVersionId).toBe('wiki-v7');
    expect(cancelled.audit.map(({ event }) => event)).toEqual([
      'CANCELLATION_REQUESTED',
      'CANCELLATION_COMPLETED',
    ]);
    expect(cancelled.audit[0]).toMatchObject({
      actorId: 'maintainer-1',
      fromState: 'QUEUED',
      toState: 'CANCELLING',
    });
    expect(flows.cancel).not.toHaveBeenCalled();
    expect(canScheduleRunStage(cancelled, 'acquire')).toBe(false);
  });

  it('gracefully cancels a running Flow, stops new stages, retains an incomplete draft, and leaves publication untouched', async () => {
    const repository = new InMemoryRunRepository([
      run('RUNNING', {
        draft: {
          artifactKeys: [
            'runs/run-1/drafts/draft-1/overview.md',
            'runs/run-1/drafts/draft-1/architecture.md',
          ],
          completedStages: ['inventory', 'plan'],
          createdAt: '2026-08-08T11:10:00.000Z',
          id: 'draft-1',
          state: 'BUILDING',
        },
        flowExecutionId: 'execution-1',
        flowId: 'generate-wiki',
        providerUsage: { inputTokens: 1250, outputTokens: 480 },
      }),
    ]);
    const flows = {
      cancel: vi.fn().mockResolvedValue({
        executionId: 'execution-1',
        status: 'Canceled',
      }),
      getStatus: vi.fn(),
    };
    const coordinator = new RunCancellationCoordinator({
      flows,
      gracefulWindowMs: 2_000,
      now,
      repository,
    });

    const requested = await coordinator.requestCancellation({
      actorId: 'maintainer-1',
      runId: 'run-1',
      workspaceId: 'workspace-1',
    });
    const cancelled = await coordinator.waitForPendingCancellation('run-1');

    expect(requested.state).toBe('CANCELLING');
    expect(canScheduleRunStage(requested, 'generate')).toBe(false);
    expect(canScheduleRunStage(requested, 'publish')).toBe(false);
    expect(flows.cancel).toHaveBeenCalledWith(
      'generate-wiki',
      'execution-1',
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );
    expect(cancelled).toMatchObject({
      draft: {
        completedStages: ['inventory', 'plan'],
        id: 'draft-1',
        state: 'INCOMPLETE',
      },
      providerUsage: { inputTokens: 1250, outputTokens: 480 },
      publishedWikiVersionId: 'wiki-v7',
      state: 'CANCELLED',
    });
    expect(cancelled?.audit.map(({ event }) => event)).toEqual([
      'CANCELLATION_REQUESTED',
      'CANCELLATION_COMPLETED',
    ]);
  });

  it('bounds the graceful Flow cancellation window without falsely reporting cancellation completion', async () => {
    vi.useFakeTimers();
    try {
      const repository = new InMemoryRunRepository([
        run('RUNNING', {
          flowExecutionId: 'execution-1',
          flowId: 'generate-wiki',
        }),
      ]);
      let cancellationSignal: AbortSignal | undefined;
      const flows = {
        cancel: vi.fn(
          (
            _flowId: string,
            _executionId: string,
            options?: { readonly signal?: AbortSignal },
          ) =>
            new Promise<never>((_resolve, reject) => {
              cancellationSignal = options?.signal;
              options?.signal?.addEventListener(
                'abort',
                () => reject(new DOMException('Aborted', 'AbortError')),
                { once: true },
              );
            }),
        ),
        getStatus: vi.fn(),
      };
      const coordinator = new RunCancellationCoordinator({
        flows,
        gracefulWindowMs: 500,
        now,
        repository,
      });

      const requested = await coordinator.requestCancellation({
        actorId: 'maintainer-1',
        runId: 'run-1',
        workspaceId: 'workspace-1',
      });
      const pending = coordinator.waitForPendingCancellation('run-1');
      const rejected = expect(pending).rejects.toMatchObject({
        name: 'AbortError',
      });
      await vi.advanceTimersByTimeAsync(500);

      expect(requested.state).toBe('CANCELLING');
      await rejected;
      expect(cancellationSignal?.aborted).toBe(true);
      expect((await repository.get('workspace-1', 'run-1')).state).toBe(
        'CANCELLING',
      );
    } finally {
      vi.useRealTimers();
    }
  });

  it('discards only run-scoped incomplete draft artifacts and audits the action', async () => {
    const cancelled = run('CANCELLED', {
      draft: {
        artifactKeys: ['runs/run-1/drafts/draft-1/overview.md'],
        completedStages: ['inventory'],
        createdAt: '2026-08-08T11:10:00.000Z',
        id: 'draft-1',
        state: 'INCOMPLETE',
      },
    });
    const repository = new InMemoryRunRepository([cancelled]);
    const artifacts = { delete: vi.fn().mockResolvedValue(undefined) };
    const coordinator = new RunCancellationCoordinator({
      artifacts,
      flows: { cancel: vi.fn(), getStatus: vi.fn() },
      now,
      repository,
    });

    const discarded = await coordinator.discardIncompleteDraft({
      actorId: 'maintainer-1',
      runId: 'run-1',
      workspaceId: 'workspace-1',
    });

    expect(artifacts.delete).toHaveBeenCalledWith(
      'runs/run-1/drafts/draft-1/overview.md',
    );
    expect(discarded.draft).toMatchObject({
      artifactKeys: [],
      discardedAt: '2026-08-08T12:00:00.000Z',
      state: 'DISCARDED',
    });
    expect(discarded.audit.at(-1)?.event).toBe('INCOMPLETE_DRAFT_DISCARDED');
    expect(discarded.publishedWikiVersionId).toBe('wiki-v7');
  });
});

describe('Story S14 FR-RUN-06/10; RUN-022/023: persisted retry lookup', () => {
  it('resolves the domain run ID before reading and replacing a Falcone document', async () => {
    const stored = {
      ...run('FAILED'),
      _id: 'falcone-document-1',
    };
    const documents = {
      create: vi.fn(),
      delete: vi.fn(),
      get: vi.fn(),
      query: vi.fn().mockResolvedValue({
        documents: [stored],
        page: {},
      }),
      replace: vi.fn().mockResolvedValue({ status: 'completed' }),
      update: vi.fn(),
    } satisfies FalconeDocumentsClient;
    const repository = new FalconeRunRepository({ documents });

    const fetched = await repository.get('workspace-1', 'run-1');
    const saved = await repository.save(
      { ...fetched, revision: 2 },
      fetched.revision,
    );

    expect(documents.get).not.toHaveBeenCalled();
    expect(documents.query).toHaveBeenCalledWith('llmwiki', 'runs', {
      filter: { id: 'run-1', workspaceId: 'workspace-1' },
      pageSize: 2,
    });
    expect(documents.replace).toHaveBeenCalledWith(
      'llmwiki',
      'runs',
      'falcone-document-1',
      expect.objectContaining({ id: 'run-1', revision: 2 }),
    );
    expect(saved).toMatchObject({ id: 'run-1', revision: 2 });
  });
});

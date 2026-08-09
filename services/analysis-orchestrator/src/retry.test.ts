import {
  AppError,
  ErrorCategory,
  type FalconeDocumentsClient,
} from '@llmwiki/shared';
import { describe, expect, it, vi } from 'vitest';

import {
  FalconeProjectActionStore,
  FalconeProjectConfigurationProvider,
  FalconeRunCheckpointStore,
  InMemoryRunRepository,
  RunCheckpointRecorder,
  RunFailureRecorder,
  RunRetryCoordinator,
  StageRetryExecutor,
  buildRunCheckpoint,
  classifyRunFailure,
  contentHash,
  selectResumePlan,
  type RunCheckpoint,
  type RunRecord,
} from './index.js';

const now = () => new Date('2026-08-09T12:00:00.000Z');
const encoder = new TextEncoder();
const configSnapshotHash = contentHash('model=wiki-v1;prompt=v4');
const sourceContentHash = contentHash('commit:abc123');

function appError(
  category: ErrorCategory,
  code: string,
  correlationId = `corr-${code.toLowerCase()}`,
): AppError {
  return new AppError({
    category,
    code,
    correlationId,
    message: 'Untrusted upstream detail that must not reach the UI',
  });
}

function failedRun(overrides: Partial<RunRecord> = {}): RunRecord {
  return {
    audit: [],
    checkpoints: [],
    configSnapshotHash,
    createdAt: '2026-08-09T10:00:00.000Z',
    ...(overrides.state === 'RUNNING'
      ? {}
      : {
          failedStage: 'generate' as const,
          failure: classifyRunFailure(
            appError(ErrorCategory.Provider, 'PROVIDER_OUTAGE'),
            'generate',
          ),
        }),
    flowId: 'generate-wiki',
    id: 'run-failed',
    projectId: 'project-1',
    projectName: 'Compiler Wiki',
    revision: 3,
    sourceContentHash,
    stage: 'generate',
    state: 'FAILED',
    updatedAt: '2026-08-09T11:00:00.000Z',
    workspaceId: 'workspace-1',
    ...overrides,
  };
}

function checkpointChain(): {
  readonly artifacts: ReadonlyMap<string, Uint8Array>;
  readonly checkpoints: readonly RunCheckpoint[];
} {
  const acquired = encoder.encode('content-addressed acquired source');
  const analyzed = encoder.encode('content-addressed analysis graph');
  const acquire = buildRunCheckpoint({
    completedAt: '2026-08-09T10:10:00.000Z',
    configSnapshotHash,
    inputContentHash: sourceContentHash,
    output: acquired,
    stage: 'acquire',
  });
  const analyze = buildRunCheckpoint({
    completedAt: '2026-08-09T10:20:00.000Z',
    configSnapshotHash,
    inputContentHash: acquire.output.contentHash,
    output: analyzed,
    stage: 'analyze',
  });
  return {
    artifacts: new Map([
      [acquire.output.key, acquired],
      [analyze.output.key, analyzed],
    ]),
    checkpoints: [acquire, analyze],
  };
}

describe('Story S14 FR-RUN-06; RUN-023/024: bounded retry categories', () => {
  it.each([
    [ErrorCategory.Provider, 'PROVIDER_OUTAGE'],
    [ErrorCategory.Quota, 'RATE_LIMITED'],
  ])('retries transient %s/%s with bounded backoff', async (category, code) => {
    const delays: number[] = [];
    const operation = vi
      .fn<() => Promise<string>>()
      .mockRejectedValueOnce(appError(category, code))
      .mockRejectedValueOnce(appError(category, code))
      .mockResolvedValue('generated');
    const executor = new StageRetryExecutor({
      baseDelayMs: 100,
      delay: (milliseconds) => {
        delays.push(milliseconds);
        return Promise.resolve();
      },
      maxAttempts: 3,
      maxDelayMs: 250,
      random: () => 0.5,
    });

    await expect(executor.execute('generate', operation)).resolves.toBe(
      'generated',
    );
    expect(operation).toHaveBeenCalledTimes(3);
    expect(delays).toEqual([100, 200]);
  });

  it.each([
    [ErrorCategory.Authentication, 'CREDENTIAL_EXPIRED'],
    [ErrorCategory.Validation, 'MODEL_NOT_FOUND'],
    [ErrorCategory.SourceAccess, 'REPOSITORY_UNREACHABLE'],
    [ErrorCategory.Policy, 'POLICY_CONFLICT'],
    [ErrorCategory.Budget, 'BUDGET_EXCEEDED'],
    [ErrorCategory.Parser, 'PARSER_DETERMINISTIC_FAILURE'],
  ])('fails fast without delay for %s/%s', async (category, code) => {
    const delay = vi.fn().mockResolvedValue(undefined);
    const error = appError(category, code);
    const operation = vi.fn().mockRejectedValue(error);
    const executor = new StageRetryExecutor({ delay, maxAttempts: 4 });

    await expect(executor.execute('generate', operation)).rejects.toBe(error);
    expect(operation).toHaveBeenCalledTimes(1);
    expect(delay).not.toHaveBeenCalled();
  });

  it('stops transient retries at the configured bound', async () => {
    const error = appError(ErrorCategory.Provider, 'PROVIDER_OUTAGE');
    const operation = vi.fn().mockRejectedValue(error);
    const executor = new StageRetryExecutor({
      delay: vi.fn().mockResolvedValue(undefined),
      maxAttempts: 3,
    });

    await expect(executor.execute('generate', operation)).rejects.toBe(error);
    expect(operation).toHaveBeenCalledTimes(3);
  });

  it('respects provider retry guidance without exceeding the backoff bound', async () => {
    const delay = vi.fn().mockResolvedValue(undefined);
    const rateLimit = new AppError({
      category: ErrorCategory.Quota,
      code: 'RATE_LIMITED',
      correlationId: 'corr-rate-guidance',
      message: 'Rate limited',
      retryAfterMs: 800,
      retryable: true,
    });
    const operation = vi
      .fn<() => Promise<string>>()
      .mockRejectedValueOnce(rateLimit)
      .mockResolvedValue('generated');
    const executor = new StageRetryExecutor({
      baseDelayMs: 100,
      delay,
      maxAttempts: 2,
      maxDelayMs: 500,
      random: () => 0.5,
    });

    await expect(executor.execute('generate', operation)).resolves.toBe(
      'generated',
    );
    expect(delay).toHaveBeenCalledWith(500);
  });
});

describe('Story S14 FR-RUN-06; RUN-022: content/config keyed checkpoints', () => {
  it('writes stage output under its SHA-256 content address', async () => {
    const put = vi.fn().mockResolvedValue({
      bucketName: 'wiki-artifacts',
      objectKey: 'stored',
    });
    const store = new FalconeRunCheckpointStore(
      { put } as never,
      'wiki-artifacts',
    );
    const output = encoder.encode('acquired source');

    const checkpoint = await store.write({
      completedAt: '2026-08-09T10:10:00.000Z',
      configSnapshotHash,
      inputContentHash: sourceContentHash,
      output,
      stage: 'acquire',
    });

    expect(checkpoint.output.key).toBe(
      `checkpoints/sha256/${checkpoint.output.contentHash.slice('sha256:'.length)}`,
    );
    expect(put).toHaveBeenCalledWith(
      'wiki-artifacts',
      checkpoint.output.key,
      output,
      'application/octet-stream',
    );
  });

  it('persists the completed content-addressed stage checkpoint on the run', async () => {
    const repository = new InMemoryRunRepository([
      failedRun({ stage: 'acquire', state: 'RUNNING' }),
    ]);
    const write = vi.fn((options: Parameters<typeof buildRunCheckpoint>[0]) =>
      Promise.resolve(buildRunCheckpoint(options)),
    );
    const recorder = new RunCheckpointRecorder({
      artifacts: { read: vi.fn(), write },
      now,
      repository,
    });
    const output = encoder.encode('acquired repository source');

    const completed = await recorder.complete(
      {
        actorId: 'system',
        runId: 'run-failed',
        workspaceId: 'workspace-1',
      },
      'acquire',
      output,
    );

    expect(write).toHaveBeenCalledWith({
      completedAt: '2026-08-09T12:00:00.000Z',
      configSnapshotHash,
      inputContentHash: sourceContentHash,
      output,
      stage: 'acquire',
    });
    expect(completed.checkpoints).toHaveLength(1);
    expect(completed.checkpoints?.[0]).toMatchObject({
      configSnapshotHash,
      inputContentHash: sourceContentHash,
      stage: 'acquire',
    });
    expect(completed.revision).toBe(4);
  });

  it('resumes generate from verified acquire/analyze artifacts without reacquiring', async () => {
    const chain = checkpointChain();
    const read = vi.fn((key: string) => {
      const artifact = chain.artifacts.get(key);
      if (!artifact) throw new Error(`Missing artifact ${key}`);
      return Promise.resolve(artifact);
    });

    const plan = await selectResumePlan({
      checkpoints: chain.checkpoints,
      configSnapshotHash,
      failedStage: 'generate',
      readArtifact: read,
      sourceContentHash,
    });

    expect(plan).toMatchObject({
      invalidatedByConfigChange: false,
      reusedStages: ['acquire', 'analyze'],
      startStage: 'generate',
    });
    expect(read).toHaveBeenCalledTimes(2);
  });

  it('invalidates all reuse when the effective configuration snapshot changes', async () => {
    const chain = checkpointChain();
    const read = vi.fn();

    const plan = await selectResumePlan({
      checkpoints: chain.checkpoints,
      configSnapshotHash: contentHash('model=wiki-v2;prompt=v5'),
      failedStage: 'generate',
      readArtifact: read,
      sourceContentHash,
    });

    expect(plan).toEqual({
      checkpoints: [],
      invalidatedByConfigChange: true,
      reusedStages: [],
      startStage: 'acquire',
    });
    expect(read).not.toHaveBeenCalled();
  });

  it('refuses a checkpoint whose downloaded bytes do not match its content address', async () => {
    const chain = checkpointChain();

    await expect(
      selectResumePlan({
        checkpoints: chain.checkpoints,
        configSnapshotHash,
        failedStage: 'generate',
        readArtifact: () => Promise.resolve(encoder.encode('tampered')),
        sourceContentHash,
      }),
    ).rejects.toMatchObject({
      category: ErrorCategory.Storage,
      code: 'RUN_CHECKPOINT_CONTENT_MISMATCH',
    });
  });
});

describe('Story S14 FR-RUN-06/10; RUN-022; ERR-001: retry coordination', () => {
  it('creates a new running attempt at generate and passes only verified checkpoints to the real Flow boundary', async () => {
    const chain = checkpointChain();
    const repository = new InMemoryRunRepository([
      failedRun({ checkpoints: chain.checkpoints }),
    ]);
    const flows = {
      getStatus: vi.fn(),
      start: vi.fn().mockResolvedValue({
        executionId: 'execution-retry-1',
        status: 'Running',
      }),
    };
    const coordinator = new RunRetryCoordinator({
      checkpoints: {
        read: (key) => Promise.resolve(chain.artifacts.get(key) as Uint8Array),
      },
      flows,
      id: () => 'run-retry-1',
      now,
      projectConfigurations: {
        getSnapshotHash: vi.fn().mockResolvedValue(configSnapshotHash),
      },
      repository,
    });

    const retried = await coordinator.retry({
      actorId: 'maintainer-1',
      runId: 'run-failed',
      workspaceId: 'workspace-1',
    });

    expect(retried).toMatchObject({
      flowExecutionId: 'execution-retry-1',
      id: 'run-retry-1',
      retry: {
        invalidatedByConfigChange: false,
        ofRunId: 'run-failed',
        reusedStages: ['acquire', 'analyze'],
        startStage: 'generate',
      },
      state: 'RUNNING',
    });
    expect(flows.start).toHaveBeenCalledWith('generate-wiki', {
      input: expect.objectContaining({
        configSnapshotHash,
        projectId: 'project-1',
        retryOfRunId: 'run-failed',
        runId: 'run-retry-1',
        startStage: 'generate',
      }),
    });
    const flowInput = flows.start.mock.calls[0]?.[1]?.input;
    expect(flowInput?.checkpointKeys).toEqual(
      chain.checkpoints.map(({ output }) => output.key),
    );
    expect(flowInput?.checkpointManifest).toEqual(
      chain.checkpoints.map((checkpoint) => ({
        cacheKey: checkpoint.cacheKey,
        configSnapshotHash: checkpoint.configSnapshotHash,
        inputContentHash: checkpoint.inputContentHash,
        output: checkpoint.output,
        stage: checkpoint.stage,
      })),
    );
    expect((await repository.get('workspace-1', 'run-failed')).state).toBe(
      'FAILED',
    );
  });

  it('records fail-fast errors as the specific action-required blocker on the project', async () => {
    const repository = new InMemoryRunRepository([
      failedRun({
        stage: 'acquire',
        state: 'RUNNING',
      }),
    ]);
    const projectActions = { markActionRequired: vi.fn() };
    const recorder = new RunFailureRecorder({
      now,
      projectActions,
      repository,
    });

    const failed = await recorder.record(
      {
        actorId: 'system',
        runId: 'run-failed',
        workspaceId: 'workspace-1',
      },
      'acquire',
      appError(ErrorCategory.SourceAccess, 'REPOSITORY_UNREACHABLE'),
    );

    expect(failed.failure).toMatchObject({
      actionRequired: {
        blocker: 'repo_unreachable',
        readiness: 'SOURCE_ACTION_REQUIRED',
      },
      category: ErrorCategory.SourceAccess,
      correlationId: 'corr-repository_unreachable',
      nextStep: expect.stringMatching(/repository/i),
    });
    expect(projectActions.markActionRequired).toHaveBeenCalledWith(
      'workspace-1',
      'project-1',
      expect.objectContaining({
        blocker: 'repo_unreachable',
        correlationId: 'corr-repository_unreachable',
        runId: 'run-failed',
      }),
    );
  });

  it('returns an actionable failed attempt when the retry Flow cannot start', async () => {
    const chain = checkpointChain();
    const repository = new InMemoryRunRepository([
      failedRun({ checkpoints: chain.checkpoints }),
    ]);
    const coordinator = new RunRetryCoordinator({
      checkpoints: {
        read: (key) => Promise.resolve(chain.artifacts.get(key) as Uint8Array),
      },
      flows: {
        getStatus: vi.fn(),
        start: vi
          .fn()
          .mockRejectedValue(
            appError(
              ErrorCategory.Internal,
              'TEMPORAL_UNAVAILABLE',
              'corr-temporal-unavailable',
            ),
          ),
      },
      id: () => 'run-retry-failed-start',
      now,
      projectConfigurations: {
        getSnapshotHash: vi.fn().mockResolvedValue(configSnapshotHash),
      },
      repository,
    });

    const retried = await coordinator.retry({
      actorId: 'maintainer-1',
      runId: 'run-failed',
      workspaceId: 'workspace-1',
    });

    expect(retried).toMatchObject({
      failedStage: 'generate',
      failure: {
        category: ErrorCategory.Internal,
        code: 'TEMPORAL_UNAVAILABLE',
        correlationId: 'corr-temporal-unavailable',
        nextStep: expect.stringContaining('corr-temporal-unavailable'),
      },
      id: 'run-retry-failed-start',
      retry: {
        reusedStages: ['acquire', 'analyze'],
        startStage: 'generate',
      },
      state: 'FAILED',
    });
  });

  it('reconciles a completed retry Flow to a succeeded run for polling clients', async () => {
    const repository = new InMemoryRunRepository([
      failedRun({
        flowExecutionId: 'execution-retry-1',
        id: 'run-retry-1',
        retry: {
          invalidatedByConfigChange: false,
          ofRunId: 'run-failed',
          reusedStages: ['acquire', 'analyze'],
          startStage: 'generate',
        },
        state: 'RUNNING',
      }),
    ]);
    const flows = {
      getStatus: vi.fn().mockResolvedValue({
        executionId: 'execution-retry-1',
        status: 'Completed',
      }),
      start: vi.fn(),
    };
    const coordinator = new RunRetryCoordinator({
      checkpoints: { read: vi.fn() },
      flows,
      now,
      projectConfigurations: { getSnapshotHash: vi.fn() },
      repository,
    });

    const reconciled = await coordinator.reconcileRetry(
      'workspace-1',
      'run-retry-1',
    );

    expect(reconciled).toMatchObject({
      id: 'run-retry-1',
      state: 'SUCCEEDED',
      updatedAt: '2026-08-09T12:00:00.000Z',
    });
    expect(flows.getStatus).toHaveBeenCalledWith(
      'generate-wiki',
      'execution-retry-1',
    );
  });
});

describe('Story S14 PRJ-032/033: persisted project actions', () => {
  it('resolves the domain project ID and mutates the physical Falcone document', async () => {
    const project = {
      _id: 'falcone-project-1',
      configSnapshotHash,
      id: 'project-1',
      workspaceId: 'workspace-1',
    };
    const documents = {
      create: vi.fn(),
      delete: vi.fn(),
      get: vi.fn(),
      query: vi.fn().mockResolvedValue({
        documents: [project],
        page: {},
      }),
      replace: vi.fn(),
      update: vi.fn().mockResolvedValue({ status: 'completed' }),
    } satisfies FalconeDocumentsClient;
    const configurations = new FalconeProjectConfigurationProvider({
      documents,
    });
    const actions = new FalconeProjectActionStore({ documents });

    await expect(
      configurations.getSnapshotHash('workspace-1', 'project-1'),
    ).resolves.toBe(configSnapshotHash);
    await actions.markActionRequired('workspace-1', 'project-1', {
      blocker: 'missing_model',
      category: ErrorCategory.Validation,
      correlationId: 'corr-project-1',
      nextStep: 'Select an available model, save the project, then retry.',
      readiness: 'MODEL_ACTION_REQUIRED',
      runId: 'run-1',
    });

    expect(documents.get).not.toHaveBeenCalled();
    expect(documents.query).toHaveBeenCalledWith('llmwiki', 'projects', {
      filter: { id: 'project-1', workspaceId: 'workspace-1' },
      pageSize: 2,
    });
    expect(documents.update).toHaveBeenCalledWith(
      'llmwiki',
      'projects',
      'falcone-project-1',
      expect.objectContaining({
        readiness: 'MODEL_ACTION_REQUIRED',
      }),
    );
  });
});

describe('Story S14 FR-RUN-10; ERR-001; PRJ-033: actionable taxonomy', () => {
  it.each([
    [
      ErrorCategory.Authentication,
      'CREDENTIAL_EXPIRED',
      'expired_credential',
      'MODEL_ACTION_REQUIRED',
    ],
    [
      ErrorCategory.Authentication,
      'REPOSITORY_CREDENTIAL_EXPIRED',
      'expired_credential',
      'SOURCE_ACTION_REQUIRED',
    ],
    [
      ErrorCategory.Validation,
      'MODEL_NOT_FOUND',
      'missing_model',
      'MODEL_ACTION_REQUIRED',
    ],
    [
      ErrorCategory.SourceAccess,
      'REPOSITORY_UNREACHABLE',
      'repo_unreachable',
      'SOURCE_ACTION_REQUIRED',
    ],
    [
      ErrorCategory.Policy,
      'POLICY_CONFLICT',
      'policy_conflict',
      'POLICY_ACTION_REQUIRED',
    ],
    [
      ErrorCategory.Authorization,
      'PROJECT_ACCESS_REVOKED',
      'policy_conflict',
      'POLICY_ACTION_REQUIRED',
    ],
    [
      ErrorCategory.Budget,
      'BUDGET_EXCEEDED',
      'budget_exceeded',
      'BUDGET_ACTION_REQUIRED',
    ],
  ])('maps %s/%s to blocker %s', (category, code, blocker, readiness) => {
    const failure = classifyRunFailure(appError(category, code), 'generate');

    expect(failure).toMatchObject({
      actionRequired: { blocker, readiness },
      category,
      correlationId: `corr-${code.toLowerCase()}`,
      nextStep: expect.any(String),
      retryable: false,
    });
    expect(failure.message).not.toContain('Untrusted upstream detail');
    if (code === 'REPOSITORY_CREDENTIAL_EXPIRED')
      expect(failure.message).toMatch(/repository credential/i);
  });
});

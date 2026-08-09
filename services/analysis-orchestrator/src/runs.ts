import { randomUUID } from 'node:crypto';

import {
  AppError,
  ErrorCategory,
  type FalconeDocumentsClient,
  type FalconeFlowsClient,
  type FalconeStorageClient,
  type FlowExecutionStatus,
} from '@llmwiki/shared';

import type {
  RunCheckpoint,
  RunFailure,
  RunRetryMetadata,
  RunStage,
} from './retry.js';

export type RunState =
  | 'CREATED'
  | 'VALIDATING'
  | 'QUEUED'
  | 'STARTING'
  | 'RUNNING'
  | 'WAITING_PROVIDER_BATCH'
  | 'CANCELLING'
  | 'CANCELLED'
  | 'SUCCEEDED'
  | 'PARTIALLY_SUCCEEDED'
  | 'FAILED'
  | 'EXPIRED';

export type RunAuditEvent =
  | 'STATE_TRANSITIONED'
  | 'CANCELLATION_REQUESTED'
  | 'CANCELLATION_COMPLETED'
  | 'INCOMPLETE_DRAFT_DISCARDED'
  | 'RETRY_STARTED'
  | 'FAILURE_RECORDED';

export interface RunAuditEntry {
  readonly actorId: string;
  readonly event: RunAuditEvent;
  readonly fromState: RunState;
  readonly id: string;
  readonly occurredAt: string;
  readonly runId: string;
  readonly toState: RunState;
  readonly workspaceId: string;
}

export interface RunDraftArtifact {
  readonly key: string;
  readonly mediaType?: string;
}

export interface RunDraft {
  readonly artifactKeys: readonly string[];
  readonly completedStages: readonly string[];
  readonly createdAt: string;
  readonly discardedAt?: string;
  readonly id: string;
  readonly state: 'BUILDING' | 'INCOMPLETE' | 'DISCARDED';
}

export interface RunProviderUsage {
  readonly inputTokens: number;
  readonly outputTokens: number;
}

export interface RunRecord {
  readonly audit: readonly RunAuditEntry[];
  readonly cancelledAt?: string;
  readonly cancellationRequestedAt?: string;
  readonly checkpoints?: readonly RunCheckpoint[];
  readonly configSnapshotHash?: string;
  readonly createdAt: string;
  readonly draft?: RunDraft;
  readonly failedStage?: RunStage;
  readonly failure?: RunFailure;
  readonly flowExecutionId?: string;
  readonly flowId?: string;
  readonly id: string;
  readonly projectId: string;
  readonly projectName: string;
  readonly providerUsage?: RunProviderUsage;
  readonly publishedWikiVersionId?: string;
  readonly removedFromQueueAt?: string;
  readonly retry?: RunRetryMetadata;
  readonly revision: number;
  readonly sourceContentHash?: string;
  readonly stage?: string;
  readonly state: RunState;
  readonly updatedAt: string;
  readonly workspaceId: string;
}

export interface RunRepository {
  create(run: RunRecord): Promise<RunRecord>;
  get(workspaceId: string, runId: string): Promise<RunRecord>;
  list(workspaceId: string): Promise<readonly RunRecord[]>;
  save(run: RunRecord, expectedRevision: number): Promise<RunRecord>;
}

export interface RunArtifactStore {
  delete(key: string): Promise<void>;
}

interface TransitionMetadata {
  readonly actorId: string;
  readonly event: RunAuditEvent;
  readonly now?: () => Date;
}

export interface RunActionContext {
  readonly actorId: string;
  readonly runId: string;
  readonly workspaceId: string;
}

type CancellationFlows = Pick<FalconeFlowsClient, 'cancel' | 'getStatus'>;

export interface RunCancellationCoordinatorOptions {
  readonly artifacts?: RunArtifactStore;
  readonly clock?: () => number;
  readonly flows: CancellationFlows;
  readonly gracefulWindowMs?: number;
  readonly now?: () => Date;
  readonly pollIntervalMs?: number;
  readonly repository: RunRepository;
}

const VALID_TRANSITIONS: Readonly<Record<RunState, readonly RunState[]>> = {
  CREATED: ['VALIDATING'],
  VALIDATING: ['QUEUED', 'FAILED', 'EXPIRED'],
  QUEUED: ['STARTING', 'CANCELLING', 'EXPIRED'],
  STARTING: ['RUNNING', 'CANCELLING', 'FAILED', 'EXPIRED'],
  RUNNING: [
    'WAITING_PROVIDER_BATCH',
    'CANCELLING',
    'SUCCEEDED',
    'PARTIALLY_SUCCEEDED',
    'FAILED',
    'EXPIRED',
  ],
  WAITING_PROVIDER_BATCH: [
    'RUNNING',
    'CANCELLING',
    'SUCCEEDED',
    'PARTIALLY_SUCCEEDED',
    'FAILED',
    'EXPIRED',
  ],
  CANCELLING: ['CANCELLED'],
  CANCELLED: [],
  SUCCEEDED: [],
  PARTIALLY_SUCCEEDED: [],
  FAILED: [],
  EXPIRED: [],
};

const CANCELLABLE_STATES = new Set<RunState>([
  'QUEUED',
  'STARTING',
  'RUNNING',
  'WAITING_PROVIDER_BATCH',
]);

function runError(
  category: ErrorCategory,
  code: string,
  message: string,
  status: number,
): AppError {
  return new AppError({
    category,
    code,
    correlationId: `corr-${randomUUID()}`,
    message,
    status,
  });
}

function clone<T>(value: T): T {
  return structuredClone(value);
}

function appendAudit(
  run: RunRecord,
  metadata: TransitionMetadata,
  toState: RunState,
): RunRecord {
  const occurredAt = (metadata.now ?? (() => new Date()))().toISOString();
  const entry: RunAuditEntry = {
    actorId: metadata.actorId,
    event: metadata.event,
    fromState: run.state,
    id: `audit-${randomUUID()}`,
    occurredAt,
    runId: run.id,
    toState,
    workspaceId: run.workspaceId,
  };
  return {
    ...run,
    audit: [...run.audit, entry],
    revision: run.revision + 1,
    updatedAt: occurredAt,
  };
}

export function transitionRun(
  run: RunRecord,
  toState: RunState,
  metadata: TransitionMetadata,
): RunRecord {
  if (!VALID_TRANSITIONS[run.state].includes(toState)) {
    throw runError(
      ErrorCategory.Conflict,
      'RUN_TRANSITION_INVALID',
      `Run transition ${run.state} → ${toState} is not allowed`,
      409,
    );
  }
  return {
    ...appendAudit(run, metadata, toState),
    state: toState,
  };
}

export function canScheduleRunStage(run: RunRecord, stage: string): boolean {
  return stage.length > 0 && run.state === 'RUNNING';
}

export class InMemoryRunRepository implements RunRepository {
  readonly #runs = new Map<string, RunRecord>();

  constructor(runs: readonly RunRecord[] = []) {
    for (const run of runs)
      this.#runs.set(this.#key(run.workspaceId, run.id), clone(run));
  }

  #key(workspaceId: string, runId: string): string {
    return `${workspaceId}:${runId}`;
  }

  async create(run: RunRecord): Promise<RunRecord> {
    const key = this.#key(run.workspaceId, run.id);
    if (this.#runs.has(key)) {
      throw runError(
        ErrorCategory.Conflict,
        'RUN_ALREADY_EXISTS',
        'A run with this identifier already exists',
        409,
      );
    }
    this.#runs.set(key, clone(run));
    return clone(run);
  }

  async get(workspaceId: string, runId: string): Promise<RunRecord> {
    const run = this.#runs.get(this.#key(workspaceId, runId));
    if (!run)
      throw runError(
        ErrorCategory.NotFound,
        'RUN_NOT_FOUND',
        'Run not found',
        404,
      );
    return clone(run);
  }

  async list(workspaceId: string): Promise<readonly RunRecord[]> {
    return [...this.#runs.values()]
      .filter((run) => run.workspaceId === workspaceId)
      .sort((left, right) => right.createdAt.localeCompare(left.createdAt))
      .map(clone);
  }

  async save(run: RunRecord, expectedRevision: number): Promise<RunRecord> {
    const key = this.#key(run.workspaceId, run.id);
    const current = this.#runs.get(key);
    if (!current)
      throw runError(
        ErrorCategory.NotFound,
        'RUN_NOT_FOUND',
        'Run not found',
        404,
      );
    if (current.revision !== expectedRevision) {
      throw runError(
        ErrorCategory.Conflict,
        'RUN_REVISION_CONFLICT',
        'The run changed while this action was being applied',
        409,
      );
    }
    this.#runs.set(key, clone(run));
    return clone(run);
  }
}

export class FalconeRunRepository implements RunRepository {
  readonly #collection: string;
  readonly #database: string;
  readonly #documents: FalconeDocumentsClient;

  constructor(options: {
    readonly collection?: string;
    readonly database?: string;
    readonly documents: FalconeDocumentsClient;
  }) {
    this.#collection = options.collection ?? 'runs';
    this.#database = options.database ?? 'llmwiki';
    this.#documents = options.documents;
  }

  async create(run: RunRecord): Promise<RunRecord> {
    const result = await this.#documents.create(
      this.#database,
      this.#collection,
      run,
    );
    return result.document;
  }

  async #find(
    workspaceId: string,
    runId: string,
  ): Promise<RunRecord & { readonly _id?: string }> {
    const result = await this.#documents.query<
      RunRecord & { readonly _id?: string }
    >(this.#database, this.#collection, {
      filter: { id: runId, workspaceId },
      pageSize: 2,
    });
    const matches = result.documents.filter(
      (run) => run.id === runId && run.workspaceId === workspaceId,
    );
    if (matches.length === 0) {
      throw runError(
        ErrorCategory.NotFound,
        'RUN_NOT_FOUND',
        'Run not found',
        404,
      );
    }
    if (matches.length > 1) {
      throw runError(
        ErrorCategory.Internal,
        'RUN_DOCUMENT_ID_AMBIGUOUS',
        'Multiple persisted runs have the same workspace and run identifier',
        500,
      );
    }
    return matches[0] as RunRecord & { readonly _id?: string };
  }

  async get(workspaceId: string, runId: string): Promise<RunRecord> {
    return this.#find(workspaceId, runId);
  }

  async list(workspaceId: string): Promise<readonly RunRecord[]> {
    const result = await this.#documents.query<RunRecord>(
      this.#database,
      this.#collection,
      {
        filter: { workspaceId },
        pageSize: 100,
        sort: { createdAt: -1 },
      },
    );
    return result.documents.filter((run) => run.workspaceId === workspaceId);
  }

  async save(run: RunRecord, expectedRevision: number): Promise<RunRecord> {
    const current = await this.#find(run.workspaceId, run.id);
    if (current.revision !== expectedRevision) {
      throw runError(
        ErrorCategory.Conflict,
        'RUN_REVISION_CONFLICT',
        'The run changed while this action was being applied',
        409,
      );
    }
    if (!current._id) {
      throw runError(
        ErrorCategory.Internal,
        'RUN_DOCUMENT_ID_MISSING',
        'The persisted run is missing its Falcone document identifier',
        500,
      );
    }
    await this.#documents.replace(
      this.#database,
      this.#collection,
      current._id,
      run,
    );
    return run;
  }
}

export class FalconeRunArtifactStore implements RunArtifactStore {
  readonly #bucketId: string;
  readonly #storage: FalconeStorageClient;

  constructor(storage: FalconeStorageClient, bucketId = 'wiki-artifacts') {
    this.#storage = storage;
    this.#bucketId = bucketId;
  }

  async delete(key: string): Promise<void> {
    try {
      await this.#storage.delete(this.#bucketId, key);
    } catch (error) {
      if (
        error instanceof AppError &&
        error.category === ErrorCategory.NotFound
      )
        return;
      throw error;
    }
  }
}

function cancellationCompleted(status: FlowExecutionStatus): boolean {
  return (
    status === 'Canceled' ||
    status === 'Cancelled' ||
    status === 'Terminated' ||
    status === 'Completed' ||
    status === 'Failed' ||
    status === 'TimedOut'
  );
}

function delay(milliseconds: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

export class RunCancellationCoordinator {
  readonly #artifacts: RunArtifactStore | undefined;
  readonly #clock: () => number;
  readonly #flows: CancellationFlows;
  readonly #gracefulWindowMs: number;
  readonly #now: () => Date;
  readonly #pending = new Map<string, Promise<RunRecord>>();
  readonly #pollIntervalMs: number;
  readonly #repository: RunRepository;

  constructor(options: RunCancellationCoordinatorOptions) {
    this.#artifacts = options.artifacts;
    this.#clock = options.clock ?? Date.now;
    this.#flows = options.flows;
    this.#gracefulWindowMs = options.gracefulWindowMs ?? 5_000;
    this.#now = options.now ?? (() => new Date());
    this.#pollIntervalMs = options.pollIntervalMs ?? 250;
    this.#repository = options.repository;
  }

  async requestCancellation(context: RunActionContext): Promise<RunRecord> {
    const current = await this.#repository.get(
      context.workspaceId,
      context.runId,
    );
    if (!CANCELLABLE_STATES.has(current.state)) {
      throw runError(
        ErrorCategory.Conflict,
        'RUN_NOT_CANCELLABLE',
        `Run ${current.id} cannot be cancelled from ${current.state}`,
        409,
      );
    }

    const queued = current.state === 'QUEUED';
    if (!queued && (!current.flowId || !current.flowExecutionId)) {
      throw runError(
        ErrorCategory.Conflict,
        'RUN_FLOW_REFERENCE_MISSING',
        'A started run is missing its Flow execution reference',
        409,
      );
    }
    const requestedAt = this.#now().toISOString();
    const requested = transitionRun(current, 'CANCELLING', {
      actorId: context.actorId,
      event: 'CANCELLATION_REQUESTED',
      now: () => new Date(requestedAt),
    });
    const persisted = await this.#repository.save(
      {
        ...requested,
        cancellationRequestedAt: requestedAt,
        ...(queued ? { removedFromQueueAt: requestedAt } : {}),
      },
      current.revision,
    );

    if (queued) return this.#completeCancellation(persisted);
    const completion = this.#propagateRunningCancellation(persisted);
    this.#pending.set(persisted.id, completion);
    void completion.catch(() => undefined);
    return persisted;
  }

  async waitForPendingCancellation(
    runId: string,
  ): Promise<RunRecord | undefined> {
    return this.#pending.get(runId);
  }

  async reconcileCancellation(
    workspaceId: string,
    runId: string,
  ): Promise<RunRecord> {
    const run = await this.#repository.get(workspaceId, runId);
    if (run.state !== 'CANCELLING' || !run.flowId || !run.flowExecutionId) {
      return run;
    }
    const execution = await this.#flows.getStatus(
      run.flowId,
      run.flowExecutionId,
      {
        signal: AbortSignal.timeout(this.#gracefulWindowMs),
      },
    );
    return cancellationCompleted(execution.status)
      ? this.#completeCancellation(run)
      : run;
  }

  async discardIncompleteDraft(context: RunActionContext): Promise<RunRecord> {
    const run = await this.#repository.get(context.workspaceId, context.runId);
    if (run.state !== 'CANCELLED' || run.draft?.state !== 'INCOMPLETE') {
      throw runError(
        ErrorCategory.Conflict,
        'RUN_DRAFT_NOT_DISCARDABLE',
        'Only an incomplete draft on a cancelled run can be discarded',
        409,
      );
    }
    if (!this.#artifacts) {
      throw runError(
        ErrorCategory.Internal,
        'RUN_ARTIFACT_STORE_UNAVAILABLE',
        'The run artifact store is unavailable',
        500,
      );
    }

    const prefix = `runs/${run.id}/drafts/${run.draft.id}/`;
    for (const key of run.draft.artifactKeys) {
      if (!key.startsWith(prefix) || key.length === prefix.length) {
        throw runError(
          ErrorCategory.Policy,
          'RUN_DRAFT_ARTIFACT_SCOPE_INVALID',
          'An incomplete draft contains an artifact outside its run scope',
          403,
        );
      }
    }
    await Promise.all(
      run.draft.artifactKeys.map((key) => this.#artifacts?.delete(key)),
    );

    const discardedAt = this.#now().toISOString();
    const audited = appendAudit(
      run,
      {
        actorId: context.actorId,
        event: 'INCOMPLETE_DRAFT_DISCARDED',
        now: () => new Date(discardedAt),
      },
      run.state,
    );
    return this.#repository.save(
      {
        ...audited,
        draft: {
          ...run.draft,
          artifactKeys: [],
          discardedAt,
          state: 'DISCARDED',
        },
      },
      run.revision,
    );
  }

  async #completeCancellation(run: RunRecord): Promise<RunRecord> {
    const current = await this.#repository.get(run.workspaceId, run.id);
    if (current.state === 'CANCELLED') return current;
    if (current.state !== 'CANCELLING') {
      throw runError(
        ErrorCategory.Conflict,
        'RUN_CANCELLATION_COMPLETION_INVALID',
        `Run ${current.id} cannot complete cancellation from ${current.state}`,
        409,
      );
    }
    const cancelledAt = this.#now().toISOString();
    const completed = transitionRun(current, 'CANCELLED', {
      actorId: 'system',
      event: 'CANCELLATION_COMPLETED',
      now: () => new Date(cancelledAt),
    });
    try {
      return await this.#repository.save(
        {
          ...completed,
          cancelledAt,
          ...(current.draft
            ? { draft: { ...current.draft, state: 'INCOMPLETE' as const } }
            : {}),
        },
        current.revision,
      );
    } catch (error) {
      if (error instanceof AppError && error.code === 'RUN_REVISION_CONFLICT') {
        const reconciled = await this.#repository.get(run.workspaceId, run.id);
        if (reconciled.state === 'CANCELLED') return reconciled;
      }
      throw error;
    }
  }

  async #propagateRunningCancellation(run: RunRecord): Promise<RunRecord> {
    const controller = new AbortController();
    const timeout = setTimeout(
      () => controller.abort(),
      this.#gracefulWindowMs,
    );
    const deadline = this.#clock() + this.#gracefulWindowMs;
    try {
      const cancellation = await this.#flows.cancel(
        run.flowId as string,
        run.flowExecutionId as string,
        { signal: controller.signal },
      );
      if (cancellationCompleted(cancellation.status)) {
        return this.#completeCancellation(run);
      }
      while (this.#clock() < deadline && !controller.signal.aborted) {
        const execution = await this.#flows.getStatus(
          run.flowId as string,
          run.flowExecutionId as string,
          { signal: controller.signal },
        );
        if (cancellationCompleted(execution.status)) {
          return this.#completeCancellation(run);
        }
        await delay(
          Math.min(this.#pollIntervalMs, Math.max(0, deadline - this.#clock())),
        );
      }
      return this.#repository.get(run.workspaceId, run.id);
    } finally {
      clearTimeout(timeout);
    }
  }
}

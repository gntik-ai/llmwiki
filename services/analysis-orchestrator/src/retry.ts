import { createHash, randomUUID } from 'node:crypto';

import {
  AppError,
  ErrorCategory,
  type FalconeDocumentsClient,
  type FalconeFlowsClient,
  type FalconeStorageClient,
} from '@llmwiki/shared';

import {
  transitionRun,
  type RunActionContext,
  type RunAuditEntry,
  type RunRecord,
  type RunRepository,
} from './runs.js';

export type RunStage = 'acquire' | 'analyze' | 'generate';

export interface RunCheckpointOutput {
  readonly contentHash: string;
  readonly key: string;
}

export interface RunCheckpoint {
  readonly cacheKey: string;
  readonly completedAt: string;
  readonly configSnapshotHash: string;
  readonly inputContentHash: string;
  readonly output: RunCheckpointOutput;
  readonly stage: RunStage;
}

export type ProjectActionBlocker =
  | 'expired_credential'
  | 'missing_model'
  | 'repo_unreachable'
  | 'policy_conflict'
  | 'budget_exceeded'
  | 'invalid_configuration'
  | 'quota_exceeded';

export type ProjectReadiness =
  | 'SOURCE_ACTION_REQUIRED'
  | 'MODEL_ACTION_REQUIRED'
  | 'POLICY_ACTION_REQUIRED'
  | 'BUDGET_ACTION_REQUIRED';

export interface ProjectActionRequired {
  readonly blocker: ProjectActionBlocker;
  readonly category: ErrorCategory;
  readonly correlationId: string;
  readonly nextStep: string;
  readonly readiness: ProjectReadiness;
  readonly runId?: string;
}

export interface RunFailure {
  readonly actionRequired?: Omit<ProjectActionRequired, 'runId'>;
  readonly category: ErrorCategory;
  readonly code: string;
  readonly correlationId: string;
  readonly failedStage: RunStage;
  readonly message: string;
  readonly nextStep: string;
  readonly retryable: boolean;
}

export interface RunRetryMetadata {
  readonly invalidatedByConfigChange: boolean;
  readonly ofRunId: string;
  readonly reusedStages: readonly RunStage[];
  readonly startStage: RunStage;
}

export interface ResumePlan {
  readonly checkpoints: readonly RunCheckpoint[];
  readonly invalidatedByConfigChange: boolean;
  readonly reusedStages: readonly RunStage[];
  readonly startStage: RunStage;
}

export interface RunCheckpointStore {
  read(key: string): Promise<Uint8Array>;
}

export interface RunCheckpointArtifactStore extends RunCheckpointStore {
  write(options: {
    readonly completedAt: string;
    readonly configSnapshotHash: string;
    readonly inputContentHash: string;
    readonly output: string | Uint8Array;
    readonly stage: RunStage;
  }): Promise<RunCheckpoint>;
}

export interface ProjectConfigurationProvider {
  getSnapshotHash(workspaceId: string, projectId: string): Promise<string>;
}

export interface ProjectActionStore {
  markActionRequired(
    workspaceId: string,
    projectId: string,
    action: ProjectActionRequired,
  ): Promise<void>;
}

const STAGES: readonly RunStage[] = ['acquire', 'analyze', 'generate'];
const HASH_PATTERN = /^sha256:[a-f0-9]{64}$/;

function retryError(
  category: ErrorCategory,
  code: string,
  message: string,
  status = 500,
): AppError {
  return new AppError({
    category,
    code,
    correlationId: `corr-${randomUUID()}`,
    message,
    retryable: false,
    status,
  });
}

function bytes(content: string | Uint8Array): Uint8Array {
  return typeof content === 'string'
    ? new TextEncoder().encode(content)
    : content;
}

export function contentHash(content: string | Uint8Array): string {
  return `sha256:${createHash('sha256').update(bytes(content)).digest('hex')}`;
}

function requireHash(value: string, field: string): void {
  if (!HASH_PATTERN.test(value)) {
    throw retryError(
      ErrorCategory.Validation,
      'RUN_CHECKPOINT_HASH_INVALID',
      `${field} must be a SHA-256 content hash`,
      422,
    );
  }
}

export function checkpointCacheKey(options: {
  readonly configSnapshotHash: string;
  readonly inputContentHash: string;
  readonly stage: RunStage;
}): string {
  requireHash(options.configSnapshotHash, 'configSnapshotHash');
  requireHash(options.inputContentHash, 'inputContentHash');
  return contentHash(
    JSON.stringify({
      configSnapshotHash: options.configSnapshotHash,
      inputContentHash: options.inputContentHash,
      stage: options.stage,
    }),
  );
}

function artifactKey(hash: string): string {
  requireHash(hash, 'output.contentHash');
  return `checkpoints/sha256/${hash.slice('sha256:'.length)}`;
}

export function buildRunCheckpoint(options: {
  readonly completedAt: string;
  readonly configSnapshotHash: string;
  readonly inputContentHash: string;
  readonly output: string | Uint8Array;
  readonly stage: RunStage;
}): RunCheckpoint {
  const outputHash = contentHash(options.output);
  return {
    cacheKey: checkpointCacheKey(options),
    completedAt: options.completedAt,
    configSnapshotHash: options.configSnapshotHash,
    inputContentHash: options.inputContentHash,
    output: {
      contentHash: outputHash,
      key: artifactKey(outputHash),
    },
    stage: options.stage,
  };
}

async function verifyCheckpoint(
  checkpoint: RunCheckpoint,
  expectedInputHash: string,
  configSnapshotHash: string,
  readArtifact: (key: string) => Promise<Uint8Array>,
): Promise<void> {
  const expectedCacheKey = checkpointCacheKey({
    configSnapshotHash,
    inputContentHash: expectedInputHash,
    stage: checkpoint.stage,
  });
  if (
    checkpoint.configSnapshotHash !== configSnapshotHash ||
    checkpoint.inputContentHash !== expectedInputHash ||
    checkpoint.cacheKey !== expectedCacheKey
  ) {
    throw retryError(
      ErrorCategory.Validation,
      'RUN_CHECKPOINT_KEY_MISMATCH',
      `The ${checkpoint.stage} checkpoint does not match its input content and configuration snapshot`,
      409,
    );
  }
  if (checkpoint.output.key !== artifactKey(checkpoint.output.contentHash)) {
    throw retryError(
      ErrorCategory.Storage,
      'RUN_CHECKPOINT_ADDRESS_MISMATCH',
      `The ${checkpoint.stage} checkpoint artifact is not stored under its content address`,
      409,
    );
  }
  const artifact = await readArtifact(checkpoint.output.key);
  if (contentHash(artifact) !== checkpoint.output.contentHash) {
    throw retryError(
      ErrorCategory.Storage,
      'RUN_CHECKPOINT_CONTENT_MISMATCH',
      `The ${checkpoint.stage} checkpoint content does not match its content address`,
      409,
    );
  }
}

export async function selectResumePlan(options: {
  readonly checkpoints: readonly RunCheckpoint[];
  readonly configSnapshotHash: string;
  readonly failedStage: RunStage;
  readonly originalConfigSnapshotHash?: string;
  readonly readArtifact: (key: string) => Promise<Uint8Array>;
  readonly sourceContentHash: string;
}): Promise<ResumePlan> {
  requireHash(options.configSnapshotHash, 'configSnapshotHash');
  requireHash(options.sourceContentHash, 'sourceContentHash');
  const configChanged =
    (options.originalConfigSnapshotHash !== undefined &&
      options.originalConfigSnapshotHash !== options.configSnapshotHash) ||
    options.checkpoints.some(
      ({ configSnapshotHash }) =>
        configSnapshotHash !== options.configSnapshotHash,
    );
  if (configChanged) {
    return {
      checkpoints: [],
      invalidatedByConfigChange: true,
      reusedStages: [],
      startStage: 'acquire',
    };
  }

  const failedIndex = STAGES.indexOf(options.failedStage);
  if (failedIndex < 0) {
    throw retryError(
      ErrorCategory.Validation,
      'RUN_FAILED_STAGE_INVALID',
      'The failed run does not identify a resumable stage',
      422,
    );
  }
  const reusable: RunCheckpoint[] = [];
  let expectedInputHash = options.sourceContentHash;
  for (const stage of STAGES.slice(0, failedIndex)) {
    const checkpoint = options.checkpoints.find(
      (candidate) => candidate.stage === stage,
    );
    if (!checkpoint) {
      return {
        checkpoints: reusable,
        invalidatedByConfigChange: false,
        reusedStages: reusable.map(({ stage: reusedStage }) => reusedStage),
        startStage: stage,
      };
    }
    await verifyCheckpoint(
      checkpoint,
      expectedInputHash,
      options.configSnapshotHash,
      options.readArtifact,
    );
    reusable.push(checkpoint);
    expectedInputHash = checkpoint.output.contentHash;
  }
  return {
    checkpoints: reusable,
    invalidatedByConfigChange: false,
    reusedStages: reusable.map(({ stage }) => stage),
    startStage: options.failedStage,
  };
}

function errorCode(error: unknown): string {
  return error instanceof AppError && error.code
    ? error.code.toUpperCase()
    : 'INTERNAL_FAILURE';
}

function transientError(error: unknown): boolean {
  if (!(error instanceof AppError) || error.retryable === false) return false;
  const code = errorCode(error);
  return (
    (error.category === ErrorCategory.Provider &&
      /PROVIDER_(OUTAGE|UNAVAILABLE)|UPSTREAM_(OUTAGE|UNAVAILABLE|TIMEOUT)/.test(
        code,
      )) ||
    (error.category === ErrorCategory.Quota &&
      /RATE_LIMIT|TOO_MANY_REQUESTS/.test(code))
  );
}

function failureIdentity(error: unknown): {
  readonly category: ErrorCategory;
  readonly code: string;
  readonly correlationId: string;
} {
  if (error instanceof AppError) {
    return {
      category: error.category,
      code: errorCode(error),
      correlationId: error.correlationId,
    };
  }
  return {
    category: ErrorCategory.Internal,
    code: 'INTERNAL_FAILURE',
    correlationId: `corr-${randomUUID()}`,
  };
}

function actionForFailure(
  category: ErrorCategory,
  code: string,
  correlationId: string,
): Omit<ProjectActionRequired, 'runId'> | undefined {
  let blocker: ProjectActionBlocker;
  let readiness: ProjectReadiness;
  let nextStep: string;
  if (/CREDENTIAL_(EXPIRED|INVALID)|INVALID_CREDENTIAL/.test(code)) {
    blocker = 'expired_credential';
    const repositoryCredential = /REPOSITORY|REPO_|SOURCE/.test(code);
    readiness = repositoryCredential
      ? 'SOURCE_ACTION_REQUIRED'
      : 'MODEL_ACTION_REQUIRED';
    nextStep = repositoryCredential
      ? 'Reconnect the repository credential, then retry this run.'
      : 'Reconnect the model credential, then retry this run.';
  } else if (
    category === ErrorCategory.SourceAccess ||
    /REPOSITORY|REPO_|BRANCH|REF_NOT_FOUND/.test(code)
  ) {
    blocker = 'repo_unreachable';
    readiness = 'SOURCE_ACTION_REQUIRED';
    nextStep =
      'Verify the repository connection and target reference, then retry this run.';
  } else if (
    /MODEL_(NOT_FOUND|REMOVED|UNSUPPORTED)|UNSUPPORTED_MODEL/.test(code)
  ) {
    blocker = 'missing_model';
    readiness = 'MODEL_ACTION_REQUIRED';
    nextStep =
      'Select an available model, save the project, then retry this run.';
  } else if (category === ErrorCategory.Authentication) {
    blocker = 'expired_credential';
    readiness = 'MODEL_ACTION_REQUIRED';
    nextStep = 'Reconnect the model credential, then retry this run.';
  } else if (
    category === ErrorCategory.Policy ||
    category === ErrorCategory.Authorization
  ) {
    blocker = 'policy_conflict';
    readiness = 'POLICY_ACTION_REQUIRED';
    nextStep = 'Resolve the named policy conflict, then retry this run.';
  } else if (category === ErrorCategory.Budget) {
    blocker = 'budget_exceeded';
    readiness = 'BUDGET_ACTION_REQUIRED';
    nextStep =
      'Increase the project budget or reduce the run scope, then retry.';
  } else if (category === ErrorCategory.Quota) {
    blocker = 'quota_exceeded';
    readiness = 'BUDGET_ACTION_REQUIRED';
    nextStep = 'Reduce active usage or wait for quota to reset, then retry.';
  } else if (category === ErrorCategory.Validation) {
    blocker = 'invalid_configuration';
    readiness = 'POLICY_ACTION_REQUIRED';
    nextStep =
      'Correct the project configuration named by validation, then retry.';
  } else {
    return undefined;
  }
  return { blocker, category, correlationId, nextStep, readiness };
}

function safeFailureMessage(
  category: ErrorCategory,
  code: string,
  retryable: boolean,
): string {
  if (retryable && category === ErrorCategory.Quota)
    return 'The model provider rate limit was reached.';
  if (retryable && category === ErrorCategory.Provider)
    return 'The model provider is temporarily unavailable.';
  if (
    /CREDENTIAL_(EXPIRED|INVALID)|INVALID_CREDENTIAL/.test(code) &&
    /REPOSITORY|REPO_|SOURCE/.test(code)
  )
    return 'The configured repository credential has expired or is invalid.';
  if (/MODEL_(NOT_FOUND|REMOVED|UNSUPPORTED)|UNSUPPORTED_MODEL/.test(code))
    return 'The project model is no longer available.';
  switch (category) {
    case ErrorCategory.Authentication:
      return 'The configured model credential has expired or is invalid.';
    case ErrorCategory.Authorization:
      return 'The run is not authorized to access a required resource.';
    case ErrorCategory.SourceAccess:
      return 'The configured repository or reference cannot be reached.';
    case ErrorCategory.SourceContent:
      return 'Repository content could not be safely processed.';
    case ErrorCategory.Validation:
      return 'The run configuration did not pass validation.';
    case ErrorCategory.NotFound:
      return 'A resource required by this run was not found.';
    case ErrorCategory.Conflict:
      return 'The run could not continue because its state changed.';
    case ErrorCategory.Policy:
      return 'A project or workspace policy blocked this run.';
    case ErrorCategory.Quota:
      return 'A quota blocked this run.';
    case ErrorCategory.Budget:
      return 'The project budget blocked this run.';
    case ErrorCategory.Parser:
      return 'Source analysis failed while parsing repository content.';
    case ErrorCategory.Provider:
      return 'The model provider could not complete this run.';
    case ErrorCategory.Batch:
      return 'The provider batch could not complete this run.';
    case ErrorCategory.Workflow:
      return 'The run workflow could not continue.';
    case ErrorCategory.Storage:
      return 'A required run artifact could not be stored or read.';
    case ErrorCategory.Index:
      return 'The wiki search index could not be completed.';
    case ErrorCategory.Rendering:
      return 'The wiki could not be rendered.';
    case ErrorCategory.Publication:
      return 'The generated wiki could not be published.';
    case ErrorCategory.Internal:
      return 'The run stopped because of an internal failure.';
  }
}

function nextStepForFailure(
  category: ErrorCategory,
  correlationId: string,
  retryable: boolean,
): string {
  if (retryable)
    return 'Retry this run after the provider recovers. If it continues, contact support with the correlation ID.';
  switch (category) {
    case ErrorCategory.Parser:
      return 'Review the affected source format, then contact support with the correlation ID if it is valid.';
    case ErrorCategory.Storage:
    case ErrorCategory.Index:
    case ErrorCategory.Rendering:
    case ErrorCategory.Publication:
    case ErrorCategory.Workflow:
    case ErrorCategory.Internal:
    case ErrorCategory.Batch:
    case ErrorCategory.Provider:
      return `Retry the run. If it fails again, contact support with ${correlationId}.`;
    default:
      return `Correct the affected resource, then retry. Reference ${correlationId} when contacting support.`;
  }
}

export function classifyRunFailure(
  error: unknown,
  failedStage: RunStage,
): RunFailure {
  const identity = failureIdentity(error);
  const retryable = transientError(error);
  const actionRequired = retryable
    ? undefined
    : actionForFailure(
        identity.category,
        identity.code,
        identity.correlationId,
      );
  const nextStep =
    actionRequired?.nextStep ??
    nextStepForFailure(identity.category, identity.correlationId, retryable);
  return {
    category: identity.category,
    code: identity.code,
    correlationId: identity.correlationId,
    failedStage,
    message: safeFailureMessage(identity.category, identity.code, retryable),
    nextStep,
    retryable,
    ...(actionRequired === undefined ? {} : { actionRequired }),
  };
}

export interface StageRetryExecutorOptions {
  readonly baseDelayMs?: number;
  readonly delay?: (milliseconds: number) => Promise<void>;
  readonly maxAttempts?: number;
  readonly maxDelayMs?: number;
  readonly random?: () => number;
}

export class StageRetryExecutor {
  readonly #baseDelayMs: number;
  readonly #delay: (milliseconds: number) => Promise<void>;
  readonly #maxAttempts: number;
  readonly #maxDelayMs: number;
  readonly #random: () => number;

  constructor(options: StageRetryExecutorOptions = {}) {
    this.#baseDelayMs = options.baseDelayMs ?? 500;
    this.#delay =
      options.delay ??
      ((milliseconds) =>
        new Promise((resolve) => setTimeout(resolve, milliseconds)));
    this.#maxAttempts = options.maxAttempts ?? 3;
    this.#maxDelayMs = options.maxDelayMs ?? 5_000;
    this.#random = options.random ?? Math.random;
    if (this.#maxAttempts < 1 || !Number.isInteger(this.#maxAttempts)) {
      throw retryError(
        ErrorCategory.Validation,
        'RUN_RETRY_ATTEMPTS_INVALID',
        'Retry maxAttempts must be a positive integer',
        422,
      );
    }
  }

  async execute<T>(
    _stage: RunStage,
    operation: (attempt: number) => Promise<T>,
  ): Promise<T> {
    for (let attempt = 1; attempt <= this.#maxAttempts; attempt += 1) {
      try {
        return await operation(attempt);
      } catch (error) {
        if (!transientError(error) || attempt === this.#maxAttempts)
          throw error;
        const exponential = this.#baseDelayMs * 2 ** (attempt - 1);
        const jittered = exponential * (0.5 + this.#random());
        const providerGuidance =
          error instanceof AppError ? error.retryAfterMs : undefined;
        await this.#delay(
          Math.min(this.#maxDelayMs, providerGuidance ?? Math.round(jittered)),
        );
      }
    }
    throw retryError(
      ErrorCategory.Internal,
      'RUN_RETRY_STATE_INVALID',
      'Retry execution exited without a result',
    );
  }
}

export interface RunCheckpointRecorderOptions {
  readonly artifacts: RunCheckpointArtifactStore;
  readonly now?: () => Date;
  readonly repository: RunRepository;
}

export class RunCheckpointRecorder {
  readonly #artifacts: RunCheckpointArtifactStore;
  readonly #now: () => Date;
  readonly #repository: RunRepository;

  constructor(options: RunCheckpointRecorderOptions) {
    this.#artifacts = options.artifacts;
    this.#now = options.now ?? (() => new Date());
    this.#repository = options.repository;
  }

  async complete(
    context: RunActionContext,
    stage: RunStage,
    output: string | Uint8Array,
  ): Promise<RunRecord> {
    const run = await this.#repository.get(context.workspaceId, context.runId);
    if (run.state !== 'RUNNING') {
      throw retryError(
        ErrorCategory.Conflict,
        'RUN_CHECKPOINT_STATE_INVALID',
        `A checkpoint cannot complete while the run is ${run.state}`,
        409,
      );
    }
    if (!run.configSnapshotHash || !run.sourceContentHash) {
      throw retryError(
        ErrorCategory.Validation,
        'RUN_CHECKPOINT_METADATA_MISSING',
        'The run is missing checkpoint configuration or source metadata',
        422,
      );
    }
    if (run.checkpoints?.some((checkpoint) => checkpoint.stage === stage)) {
      throw retryError(
        ErrorCategory.Conflict,
        'RUN_CHECKPOINT_ALREADY_COMPLETED',
        `The ${stage} checkpoint is already complete`,
        409,
      );
    }
    const stageIndex = STAGES.indexOf(stage);
    const previousStage = stageIndex > 0 ? STAGES[stageIndex - 1] : undefined;
    const previousCheckpoint = previousStage
      ? run.checkpoints?.find(
          (checkpoint) => checkpoint.stage === previousStage,
        )
      : undefined;
    if (previousStage && !previousCheckpoint) {
      throw retryError(
        ErrorCategory.Conflict,
        'RUN_CHECKPOINT_PREDECESSOR_MISSING',
        `The ${stage} stage cannot complete before ${previousStage}`,
        409,
      );
    }
    const completedAt = this.#now().toISOString();
    const checkpoint = await this.#artifacts.write({
      completedAt,
      configSnapshotHash: run.configSnapshotHash,
      inputContentHash:
        previousCheckpoint?.output.contentHash ?? run.sourceContentHash,
      output,
      stage,
    });
    return this.#repository.save(
      {
        ...run,
        checkpoints: [...(run.checkpoints ?? []), checkpoint],
        revision: run.revision + 1,
        updatedAt: completedAt,
      },
      run.revision,
    );
  }
}

type RetryFlows = Pick<FalconeFlowsClient, 'getStatus' | 'start'>;

export interface RunRetryCoordinatorOptions {
  readonly checkpoints: RunCheckpointStore;
  readonly flows: RetryFlows;
  readonly id?: () => string;
  readonly now?: () => Date;
  readonly projectConfigurations: ProjectConfigurationProvider;
  readonly repository: RunRepository;
}

export class RunRetryCoordinator {
  readonly #checkpoints: RunCheckpointStore;
  readonly #flows: RetryFlows;
  readonly #id: () => string;
  readonly #now: () => Date;
  readonly #projectConfigurations: ProjectConfigurationProvider;
  readonly #repository: RunRepository;

  constructor(options: RunRetryCoordinatorOptions) {
    this.#checkpoints = options.checkpoints;
    this.#flows = options.flows;
    this.#id = options.id ?? (() => `run-${randomUUID()}`);
    this.#now = options.now ?? (() => new Date());
    this.#projectConfigurations = options.projectConfigurations;
    this.#repository = options.repository;
  }

  async reconcileRetry(workspaceId: string, runId: string): Promise<RunRecord> {
    const run = await this.#repository.get(workspaceId, runId);
    if (
      !run.retry ||
      (run.state !== 'STARTING' && run.state !== 'RUNNING') ||
      !run.flowId ||
      !run.flowExecutionId
    ) {
      return run;
    }
    const execution = await this.#flows.getStatus(
      run.flowId,
      run.flowExecutionId,
    );
    if (execution.status === 'Running') return run;
    if (execution.status === 'Completed') {
      const succeeded = transitionRun(run, 'SUCCEEDED', {
        actorId: 'system',
        event: 'STATE_TRANSITIONED',
        now: this.#now,
      });
      return this.#repository.save(succeeded, run.revision);
    }

    const failedStage: RunStage =
      run.stage === 'acquire' ||
      run.stage === 'analyze' ||
      run.stage === 'generate'
        ? run.stage
        : run.retry.startStage;
    const failure = classifyRunFailure(
      new AppError({
        category: ErrorCategory.Workflow,
        code: `FLOW_EXECUTION_${execution.status.toUpperCase()}`,
        correlationId: `corr-${randomUUID()}`,
        message: 'The retry Flow ended before completing the run',
      }),
      failedStage,
    );
    const failed = transitionRun(run, 'FAILED', {
      actorId: 'system',
      event: 'FAILURE_RECORDED',
      now: this.#now,
    });
    return this.#repository.save(
      { ...failed, failedStage, failure },
      run.revision,
    );
  }

  async retry(context: RunActionContext): Promise<RunRecord> {
    const failed = await this.#repository.get(
      context.workspaceId,
      context.runId,
    );
    if (failed.state !== 'FAILED' && failed.state !== 'PARTIALLY_SUCCEEDED') {
      throw retryError(
        ErrorCategory.Conflict,
        'RUN_NOT_RETRYABLE',
        `Run ${failed.id} cannot be retried from ${failed.state}`,
        409,
      );
    }
    if (
      !failed.failedStage ||
      !failed.configSnapshotHash ||
      !failed.sourceContentHash ||
      !failed.flowId
    ) {
      throw retryError(
        ErrorCategory.Validation,
        'RUN_RETRY_METADATA_MISSING',
        'The failed run is missing safe retry metadata',
        422,
      );
    }
    const currentConfigSnapshotHash =
      await this.#projectConfigurations.getSnapshotHash(
        failed.workspaceId,
        failed.projectId,
      );
    const plan = await selectResumePlan({
      checkpoints: failed.checkpoints ?? [],
      configSnapshotHash: currentConfigSnapshotHash,
      failedStage: failed.failedStage,
      originalConfigSnapshotHash: failed.configSnapshotHash,
      readArtifact: (key) => this.#checkpoints.read(key),
      sourceContentHash: failed.sourceContentHash,
    });
    const createdAt = this.#now().toISOString();
    const runId = this.#id();
    const retryAudit: RunAuditEntry = {
      actorId: context.actorId,
      event: 'RETRY_STARTED',
      fromState: failed.state,
      id: `audit-${randomUUID()}`,
      occurredAt: createdAt,
      runId,
      toState: 'STARTING',
      workspaceId: failed.workspaceId,
    };
    const starting: RunRecord = {
      audit: [retryAudit],
      checkpoints: plan.checkpoints,
      configSnapshotHash: currentConfigSnapshotHash,
      createdAt,
      flowId: failed.flowId,
      id: runId,
      projectId: failed.projectId,
      projectName: failed.projectName,
      ...(failed.publishedWikiVersionId === undefined
        ? {}
        : { publishedWikiVersionId: failed.publishedWikiVersionId }),
      retry: {
        invalidatedByConfigChange: plan.invalidatedByConfigChange,
        ofRunId: failed.id,
        reusedStages: plan.reusedStages,
        startStage: plan.startStage,
      },
      revision: 1,
      sourceContentHash: failed.sourceContentHash,
      stage: plan.startStage,
      state: 'STARTING',
      updatedAt: createdAt,
      workspaceId: failed.workspaceId,
    };
    await this.#repository.create(starting);

    try {
      const execution = await this.#flows.start(failed.flowId, {
        input: {
          checkpointManifest: plan.checkpoints.map((checkpoint) => ({
            cacheKey: checkpoint.cacheKey,
            configSnapshotHash: checkpoint.configSnapshotHash,
            inputContentHash: checkpoint.inputContentHash,
            output: checkpoint.output,
            stage: checkpoint.stage,
          })),
          checkpointKeys: plan.checkpoints.map(({ output }) => output.key),
          configSnapshotHash: currentConfigSnapshotHash,
          projectId: failed.projectId,
          retryOfRunId: failed.id,
          runId,
          startStage: plan.startStage,
        },
      });
      const running = transitionRun(starting, 'RUNNING', {
        actorId: 'system',
        event: 'STATE_TRANSITIONED',
        now: this.#now,
      });
      return this.#repository.save(
        { ...running, flowExecutionId: execution.executionId },
        starting.revision,
      );
    } catch (error) {
      const failure = classifyRunFailure(error, plan.startStage);
      const failedStart = transitionRun(starting, 'FAILED', {
        actorId: 'system',
        event: 'FAILURE_RECORDED',
        now: this.#now,
      });
      return this.#repository.save(
        {
          ...failedStart,
          failedStage: plan.startStage,
          failure,
        },
        starting.revision,
      );
    }
  }
}

export interface RunFailureRecorderOptions {
  readonly now?: () => Date;
  readonly projectActions: ProjectActionStore;
  readonly repository: RunRepository;
}

export class RunFailureRecorder {
  readonly #now: () => Date;
  readonly #projectActions: ProjectActionStore;
  readonly #repository: RunRepository;

  constructor(options: RunFailureRecorderOptions) {
    this.#now = options.now ?? (() => new Date());
    this.#projectActions = options.projectActions;
    this.#repository = options.repository;
  }

  async record(
    context: RunActionContext,
    stage: RunStage,
    error: unknown,
  ): Promise<RunRecord> {
    const current = await this.#repository.get(
      context.workspaceId,
      context.runId,
    );
    const failure = classifyRunFailure(error, stage);
    const transitioned = transitionRun(current, 'FAILED', {
      actorId: context.actorId,
      event: 'FAILURE_RECORDED',
      now: this.#now,
    });
    const failed = await this.#repository.save(
      {
        ...transitioned,
        failedStage: stage,
        failure,
        stage,
      },
      current.revision,
    );
    if (failure.actionRequired) {
      await this.#projectActions.markActionRequired(
        failed.workspaceId,
        failed.projectId,
        { ...failure.actionRequired, runId: failed.id },
      );
    }
    return failed;
  }
}

export class FalconeRunCheckpointStore implements RunCheckpointArtifactStore {
  readonly #bucketId: string;
  readonly #storage: FalconeStorageClient;

  constructor(storage: FalconeStorageClient, bucketId = 'wiki-artifacts') {
    this.#storage = storage;
    this.#bucketId = bucketId;
  }

  async read(key: string): Promise<Uint8Array> {
    return (await this.#storage.get(this.#bucketId, key)).bytes;
  }

  async write(options: {
    readonly completedAt: string;
    readonly configSnapshotHash: string;
    readonly inputContentHash: string;
    readonly output: string | Uint8Array;
    readonly stage: RunStage;
  }): Promise<RunCheckpoint> {
    const checkpoint = buildRunCheckpoint(options);
    await this.#storage.put(
      this.#bucketId,
      checkpoint.output.key,
      options.output,
      'application/octet-stream',
    );
    return checkpoint;
  }
}

interface FalconeProjectDocument {
  readonly _id?: unknown;
  readonly configSnapshotHash?: unknown;
  readonly id?: unknown;
  readonly workspaceId?: unknown;
}

async function findProjectDocument(
  documents: FalconeDocumentsClient,
  database: string,
  collection: string,
  workspaceId: string,
  projectId: string,
): Promise<FalconeProjectDocument> {
  const result = await documents.query<FalconeProjectDocument>(
    database,
    collection,
    {
      filter: { id: projectId, workspaceId },
      pageSize: 2,
    },
  );
  const matches = result.documents.filter(
    (project) =>
      project.id === projectId && project.workspaceId === workspaceId,
  );
  if (matches.length === 0) {
    throw retryError(
      ErrorCategory.NotFound,
      'PROJECT_NOT_FOUND',
      'Project not found',
      404,
    );
  }
  if (matches.length > 1) {
    throw retryError(
      ErrorCategory.Internal,
      'PROJECT_DOCUMENT_ID_AMBIGUOUS',
      'Multiple persisted projects have the same workspace and project identifier',
      500,
    );
  }
  return matches[0] as FalconeProjectDocument;
}

export class FalconeProjectConfigurationProvider implements ProjectConfigurationProvider {
  readonly #collection: string;
  readonly #database: string;
  readonly #documents: FalconeDocumentsClient;

  constructor(options: {
    readonly collection?: string;
    readonly database?: string;
    readonly documents: FalconeDocumentsClient;
  }) {
    this.#collection = options.collection ?? 'projects';
    this.#database = options.database ?? 'llmwiki';
    this.#documents = options.documents;
  }

  async getSnapshotHash(
    workspaceId: string,
    projectId: string,
  ): Promise<string> {
    const project = await findProjectDocument(
      this.#documents,
      this.#database,
      this.#collection,
      workspaceId,
      projectId,
    );
    if (
      typeof project.configSnapshotHash !== 'string' ||
      !HASH_PATTERN.test(project.configSnapshotHash)
    ) {
      throw retryError(
        ErrorCategory.Validation,
        'PROJECT_CONFIG_SNAPSHOT_MISSING',
        'The project does not have a valid effective configuration snapshot',
        422,
      );
    }
    return project.configSnapshotHash;
  }
}

export class FalconeProjectActionStore implements ProjectActionStore {
  readonly #collection: string;
  readonly #database: string;
  readonly #documents: FalconeDocumentsClient;

  constructor(options: {
    readonly collection?: string;
    readonly database?: string;
    readonly documents: FalconeDocumentsClient;
  }) {
    this.#collection = options.collection ?? 'projects';
    this.#database = options.database ?? 'llmwiki';
    this.#documents = options.documents;
  }

  async markActionRequired(
    workspaceId: string,
    projectId: string,
    action: ProjectActionRequired,
  ): Promise<void> {
    const current = await findProjectDocument(
      this.#documents,
      this.#database,
      this.#collection,
      workspaceId,
      projectId,
    );
    if (typeof current._id !== 'string') {
      throw retryError(
        ErrorCategory.Internal,
        'PROJECT_DOCUMENT_ID_MISSING',
        'The persisted project is missing its Falcone document identifier',
        500,
      );
    }
    await this.#documents.update(
      this.#database,
      this.#collection,
      current._id,
      {
        actionRequired: action,
        readiness: action.readiness,
      },
    );
  }
}

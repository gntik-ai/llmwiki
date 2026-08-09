import { Badge } from '@astryxdesign/core/Badge';
import { Banner } from '@astryxdesign/core/Banner';
import { Button } from '@astryxdesign/core/Button';
import { AlertDialog } from '@astryxdesign/core/AlertDialog';
import { Heading } from '@astryxdesign/core/Heading';
import {
  HStack,
  Layout,
  LayoutContent,
  LayoutHeader,
  Section,
  StackItem,
  VStack,
} from '@astryxdesign/core/Layout';
import {
  MetadataList,
  MetadataListItem,
} from '@astryxdesign/core/MetadataList';
import { Table, type TableColumn } from '@astryxdesign/core/Table';
import { Text } from '@astryxdesign/core/Text';
import { useCallback, useEffect, useMemo, useState } from 'react';

import type { AuthenticatedSession } from './App';

type RunState =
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

type ProjectActionBlocker =
  | 'expired_credential'
  | 'missing_model'
  | 'repo_unreachable'
  | 'policy_conflict'
  | 'budget_exceeded'
  | 'invalid_configuration'
  | 'quota_exceeded';

interface RunAuditView {
  readonly actorId: string;
  readonly event:
    | 'STATE_TRANSITIONED'
    | 'CANCELLATION_REQUESTED'
    | 'CANCELLATION_COMPLETED'
    | 'INCOMPLETE_DRAFT_DISCARDED'
    | 'RETRY_STARTED'
    | 'FAILURE_RECORDED';
  readonly id: string;
  readonly occurredAt: string;
}

interface RunDraftView {
  readonly artifactCount: number;
  readonly completedStages: readonly string[];
  readonly createdAt: string;
  readonly discardedAt?: string;
  readonly id: string;
  readonly state: 'BUILDING' | 'INCOMPLETE' | 'DISCARDED';
}

interface RunView extends Record<string, unknown> {
  readonly audit: readonly RunAuditView[];
  readonly createdAt: string;
  readonly draft?: RunDraftView;
  readonly failedStage?: 'acquire' | 'analyze' | 'generate';
  readonly failure?: {
    readonly actionRequired?: {
      readonly blocker: ProjectActionBlocker;
      readonly readiness: string;
    };
    readonly category: string;
    readonly code: string;
    readonly correlationId: string;
    readonly failedStage: 'acquire' | 'analyze' | 'generate';
    readonly message: string;
    readonly nextStep: string;
    readonly retryable: boolean;
  };
  readonly id: string;
  readonly projectId: string;
  readonly projectName: string;
  readonly providerUsage?: {
    readonly inputTokens: number;
    readonly outputTokens: number;
  };
  readonly publishedWikiVersionId?: string;
  readonly retry?: {
    readonly invalidatedByConfigChange: boolean;
    readonly ofRunId: string;
    readonly reusedStages: readonly ('acquire' | 'analyze' | 'generate')[];
    readonly startStage: 'acquire' | 'analyze' | 'generate';
  };
  readonly stage?: string;
  readonly state: RunState;
  readonly updatedAt: string;
}

interface RunEnvelope {
  readonly run: RunView;
}

interface RunsEnvelope {
  readonly runs: readonly RunView[];
}

type LoadState<T> =
  | { readonly kind: 'loading' }
  | { readonly kind: 'ready'; readonly value: T }
  | { readonly kind: 'error' };

const POLL_INTERVAL_MS = 750;

function stateLabel(state: RunState): string {
  switch (state) {
    case 'CREATED':
      return 'Created';
    case 'VALIDATING':
      return 'Validating';
    case 'QUEUED':
      return 'Queued';
    case 'STARTING':
      return 'Starting';
    case 'RUNNING':
      return 'Running';
    case 'WAITING_PROVIDER_BATCH':
      return 'Waiting for provider batch';
    case 'CANCELLING':
      return 'Cancellation requested';
    case 'CANCELLED':
      return 'Cancelled';
    case 'SUCCEEDED':
      return 'Succeeded';
    case 'PARTIALLY_SUCCEEDED':
      return 'Partially succeeded';
    case 'FAILED':
      return 'Failed';
    case 'EXPIRED':
      return 'Expired';
  }
}

function stateVariant(
  state: RunState,
): 'neutral' | 'info' | 'success' | 'warning' | 'error' {
  switch (state) {
    case 'SUCCEEDED':
      return 'success';
    case 'RUNNING':
    case 'STARTING':
      return 'info';
    case 'QUEUED':
    case 'VALIDATING':
    case 'WAITING_PROVIDER_BATCH':
    case 'CANCELLING':
      return 'warning';
    case 'FAILED':
    case 'EXPIRED':
      return 'error';
    case 'CANCELLED':
    case 'CREATED':
    case 'PARTIALLY_SUCCEEDED':
      return 'neutral';
  }
}

function isCancellable(run: RunView): boolean {
  return run.state === 'QUEUED' || run.state === 'RUNNING';
}

function categoryLabel(category: string): string {
  const label = category.replaceAll('_', ' ');
  return `${label.charAt(0).toUpperCase()}${label.slice(1)}`;
}

function blockerLabel(blocker: ProjectActionBlocker): string {
  return categoryLabel(blocker);
}

function FailureMetadata(options: { readonly run: RunView }) {
  const failure = options.run.failure;
  if (!failure) return null;
  return (
    <VStack gap={1}>
      {failure.actionRequired && (
        <Text type="body" weight="semibold">
          {blockerLabel(failure.actionRequired.blocker)}
        </Text>
      )}
      <Text type="supporting">Category: {categoryLabel(failure.category)}</Text>
      <Text type="supporting">Correlation ID: {failure.correlationId}</Text>
      <Text type="supporting">Next step: {failure.nextStep}</Text>
    </VStack>
  );
}

async function readJson<T>(response: Response): Promise<T> {
  if (!response.ok) throw new Error(`Run request failed (${response.status})`);
  return (await response.json()) as T;
}

function LoadingRuns() {
  return (
    <Section>
      <Text type="supporting" color="secondary">
        Loading runs…
      </Text>
    </Section>
  );
}

function LoadError() {
  return (
    <Section>
      <Banner
        status="error"
        title="Runs are temporarily unavailable"
        description="Refresh the page or try again shortly."
      />
    </Section>
  );
}

function CancellationDialog(options: {
  readonly isLoading: boolean;
  readonly onClose: () => void;
  readonly onConfirm: () => void;
  readonly run: RunView | undefined;
}) {
  const run = options.run;
  return (
    <AlertDialog
      isOpen={run !== undefined}
      onOpenChange={(open) => {
        if (!open && !options.isLoading) options.onClose();
      }}
      title="Cancel this run?"
      description={
        run?.state === 'RUNNING'
          ? 'New pipeline stages will stop. Provider work already completed may still be billed, and partial output will remain as an incomplete draft.'
          : 'The queued run will be removed before a worker starts. The project and its published wiki will remain unchanged.'
      }
      actionLabel="Confirm cancellation"
      actionVariant="destructive"
      isActionLoading={options.isLoading}
      onAction={options.onConfirm}
    />
  );
}

function RunListPage(options: {
  readonly navigate: (path: string) => void;
  readonly session: AuthenticatedSession;
}) {
  const [state, setState] = useState<LoadState<readonly RunView[]>>({
    kind: 'loading',
  });
  const [selectedRun, setSelectedRun] = useState<RunView>();
  const [isCancelling, setCancelling] = useState(false);

  const load = useCallback(async (signal?: AbortSignal) => {
    const result = await readJson<RunsEnvelope>(
      await fetch('/api/runs', signal ? { signal } : undefined),
    );
    setState({ kind: 'ready', value: result.runs });
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal).catch((error: unknown) => {
      if (!(error instanceof DOMException && error.name === 'AbortError'))
        setState({ kind: 'error' });
    });
    return () => controller.abort();
  }, [load]);

  const hasPendingCancellation =
    state.kind === 'ready' &&
    state.value.some((run) => run.state === 'CANCELLING');
  useEffect(() => {
    if (!hasPendingCancellation) return;
    const interval = window.setInterval(
      () => void load().catch(() => undefined),
      POLL_INTERVAL_MS,
    );
    return () => window.clearInterval(interval);
  }, [hasPendingCancellation, load]);

  const cancelSelected = async () => {
    if (!selectedRun) return;
    setCancelling(true);
    try {
      const result = await readJson<RunEnvelope>(
        await fetch(
          `/api/runs/${encodeURIComponent(selectedRun.id)}/cancellation`,
          {
            headers: { 'x-csrf-token': options.session.csrfToken },
            method: 'POST',
          },
        ),
      );
      setState((current) =>
        current.kind === 'ready'
          ? {
              kind: 'ready',
              value: current.value.map((run) =>
                run.id === result.run.id ? result.run : run,
              ),
            }
          : current,
      );
      setSelectedRun(undefined);
    } finally {
      setCancelling(false);
    }
  };

  const retryRun = async (run: RunView) => {
    const result = await readJson<RunEnvelope>(
      await fetch(`/api/runs/${encodeURIComponent(run.id)}/retries`, {
        headers: { 'x-csrf-token': options.session.csrfToken },
        method: 'POST',
      }),
    );
    options.navigate(`/runs/${encodeURIComponent(result.run.id)}`);
  };

  const columns = useMemo<TableColumn<RunView>[]>(
    () => [
      {
        key: 'projectName',
        header: 'Project',
        renderCell: (run) => (
          <VStack gap={0}>
            <Text type="body" weight="semibold">
              {run.projectName}
            </Text>
            <Text type="supporting" color="secondary">
              {run.id}
            </Text>
            {run.state === 'FAILED' && <FailureMetadata run={run} />}
          </VStack>
        ),
      },
      {
        key: 'state',
        header: 'Status',
        renderCell: (run) => (
          <Badge
            variant={stateVariant(run.state)}
            label={stateLabel(run.state)}
          />
        ),
      },
      {
        key: 'stage',
        header: 'Stage',
        renderCell: (run) => (
          <Text type="body" color="secondary">
            {run.stage ?? '—'}
          </Text>
        ),
      },
      {
        key: 'updatedAt',
        header: 'Updated',
        renderCell: (run) => (
          <Text type="body" color="secondary">
            {new Date(run.updatedAt).toLocaleString()}
          </Text>
        ),
      },
      {
        key: 'actions',
        header: 'Actions',
        renderCell: (run) => (
          <HStack gap={2}>
            <Button
              label={`View run ${run.id}`}
              size="sm"
              variant="secondary"
              onClick={() =>
                options.navigate(`/runs/${encodeURIComponent(run.id)}`)
              }
            >
              View
            </Button>
            {isCancellable(run) && (
              <Button
                label={`Cancel run ${run.id}`}
                size="sm"
                variant="destructive"
                onClick={() => setSelectedRun(run)}
              >
                Cancel
              </Button>
            )}
            {run.state === 'FAILED' && (
              <Button
                label={`Retry run ${run.id}`}
                size="sm"
                variant="primary"
                clickAction={() => retryRun(run)}
              />
            )}
          </HStack>
        ),
      },
    ],
    [options],
  );

  return (
    <>
      <Layout
        height="fill"
        header={
          <LayoutHeader hasDivider>
            <VStack gap={1}>
              <Heading level={1}>Runs</Heading>
              <Text type="body" color="secondary">
                Monitor generation work and cancel queued or running runs.
              </Text>
            </VStack>
          </LayoutHeader>
        }
        content={
          <LayoutContent>
            {state.kind === 'loading' && <LoadingRuns />}
            {state.kind === 'error' && <LoadError />}
            {state.kind === 'ready' && (
              <Section padding={0}>
                <Table<RunView>
                  columns={columns}
                  data={[...state.value]}
                  density="balanced"
                  hasHover
                  idKey="id"
                />
              </Section>
            )}
          </LayoutContent>
        }
      />
      <CancellationDialog
        isLoading={isCancelling}
        onClose={() => setSelectedRun(undefined)}
        onConfirm={() => void cancelSelected()}
        run={selectedRun}
      />
    </>
  );
}

function auditLabel(event: RunAuditView['event']): string {
  switch (event) {
    case 'CANCELLATION_REQUESTED':
      return 'Cancellation requested';
    case 'CANCELLATION_COMPLETED':
      return 'Cancellation completed';
    case 'INCOMPLETE_DRAFT_DISCARDED':
      return 'Incomplete draft discarded';
    case 'RETRY_STARTED':
      return 'Retry started';
    case 'FAILURE_RECORDED':
      return 'Failure recorded';
    case 'STATE_TRANSITIONED':
      return 'State transitioned';
  }
}

function RunDetail(options: {
  readonly navigate: (path: string) => void;
  readonly run: RunView;
  readonly session: AuthenticatedSession;
  readonly updateRun: (run: RunView) => void;
}) {
  const { run } = options;
  const [showCancellation, setShowCancellation] = useState(false);
  const [showDiscard, setShowDiscard] = useState(false);
  const [isCancelling, setCancelling] = useState(false);
  const [isDiscarding, setDiscarding] = useState(false);
  const [isRetrying, setRetrying] = useState(false);

  const cancelRun = async () => {
    setCancelling(true);
    try {
      const result = await readJson<RunEnvelope>(
        await fetch(`/api/runs/${encodeURIComponent(run.id)}/cancellation`, {
          headers: { 'x-csrf-token': options.session.csrfToken },
          method: 'POST',
        }),
      );
      options.updateRun(result.run);
      setShowCancellation(false);
    } finally {
      setCancelling(false);
    }
  };

  const discardDraft = async () => {
    setDiscarding(true);
    try {
      const result = await readJson<RunEnvelope>(
        await fetch(`/api/runs/${encodeURIComponent(run.id)}/draft`, {
          headers: { 'x-csrf-token': options.session.csrfToken },
          method: 'DELETE',
        }),
      );
      options.updateRun(result.run);
      setShowDiscard(false);
    } finally {
      setDiscarding(false);
    }
  };

  const retryRun = async () => {
    setRetrying(true);
    try {
      const result = await readJson<RunEnvelope>(
        await fetch(`/api/runs/${encodeURIComponent(run.id)}/retries`, {
          headers: { 'x-csrf-token': options.session.csrfToken },
          method: 'POST',
        }),
      );
      options.updateRun(result.run);
      options.navigate(`/runs/${encodeURIComponent(result.run.id)}`);
    } finally {
      setRetrying(false);
    }
  };

  return (
    <>
      <Layout
        height="fill"
        header={
          <LayoutHeader hasDivider>
            <VStack gap={3}>
              <Button
                label="Back to runs"
                size="sm"
                variant="ghost"
                onClick={() => options.navigate('/runs')}
              />
              <HStack gap={4} vAlign="center">
                <StackItem size="fill">
                  <VStack gap={1}>
                    <Heading level={1}>Run {run.id}</Heading>
                    <HStack gap={2} vAlign="center">
                      <Badge
                        variant={stateVariant(run.state)}
                        label={stateLabel(run.state)}
                      />
                      <Text type="body" color="secondary">
                        {run.projectName}
                      </Text>
                    </HStack>
                  </VStack>
                </StackItem>
                {isCancellable(run) && (
                  <Button
                    label={`Cancel run ${run.id}`}
                    variant="destructive"
                    onClick={() => setShowCancellation(true)}
                  />
                )}
              </HStack>
            </VStack>
          </LayoutHeader>
        }
        content={
          <LayoutContent>
            <VStack gap={4}>
              {run.state === 'CANCELLING' && (
                <Banner
                  status="warning"
                  title="Cancellation in progress"
                  description="The cancellation request was accepted and new stages have stopped. Provider work already completed may still be billed."
                />
              )}
              {run.state === 'CANCELLED' && (
                <Banner
                  status="info"
                  title="Run cancelled"
                  description="Cancellation completed. Provider work already completed may still be billed; recorded usage remains visible below."
                />
              )}
              {run.state === 'FAILED' && run.failure && (
                <Banner
                  status="error"
                  title="Run failed"
                  description={
                    <VStack gap={2}>
                      <Text type="supporting">{run.failure.message}</Text>
                      <FailureMetadata run={run} />
                    </VStack>
                  }
                  endContent={
                    <Button
                      label={`Retry run ${run.id}`}
                      size="sm"
                      variant="primary"
                      isLoading={isRetrying}
                      onClick={() => void retryRun()}
                    />
                  }
                />
              )}
              {run.retry && (
                <Banner
                  status={
                    run.retry.invalidatedByConfigChange ? 'warning' : 'info'
                  }
                  title="Retry checkpoint plan"
                  description={
                    <VStack gap={1}>
                      <Text type="supporting">
                        Resumed at {run.retry.startStage}
                      </Text>
                      <Text type="supporting">
                        Reused checkpoints:{' '}
                        {run.retry.reusedStages.join(', ') ||
                          'None — configuration changed'}
                      </Text>
                    </VStack>
                  }
                />
              )}
              {run.draft?.state === 'INCOMPLETE' && (
                <Banner
                  status="warning"
                  title="Incomplete draft"
                  description={`${run.draft.artifactCount} retained artifacts`}
                  endContent={
                    <Button
                      label="Discard draft"
                      size="sm"
                      variant="destructive"
                      onClick={() => setShowDiscard(true)}
                    />
                  }
                >
                  <Text type="supporting">
                    Completed stages:{' '}
                    {run.draft.completedStages.join(', ') || 'None'}. This draft
                    is attached only to this run and is not the published wiki.
                  </Text>
                </Banner>
              )}
              <Section>
                <VStack gap={3}>
                  <Heading level={2}>Run details</Heading>
                  <MetadataList>
                    <MetadataListItem label="Project">
                      {run.projectName}
                    </MetadataListItem>
                    <MetadataListItem label="Current stage">
                      {run.stage ?? 'No active stage'}
                    </MetadataListItem>
                    <MetadataListItem label="Published wiki">
                      {run.publishedWikiVersionId ?? 'No published wiki'}
                    </MetadataListItem>
                    <MetadataListItem label="Completed provider usage">
                      {run.providerUsage
                        ? `${run.providerUsage.inputTokens} input · ${run.providerUsage.outputTokens} output tokens`
                        : 'No completed usage recorded'}
                    </MetadataListItem>
                  </MetadataList>
                </VStack>
              </Section>
              <Section>
                <VStack gap={3}>
                  <Heading level={2}>Audit trail</Heading>
                  {run.audit.length === 0 ? (
                    <Text type="supporting" color="secondary">
                      No cancellation events recorded.
                    </Text>
                  ) : (
                    <MetadataList>
                      {run.audit.map((entry) => (
                        <MetadataListItem
                          key={entry.id}
                          label={auditLabel(entry.event)}
                        >
                          {entry.actorId} ·{' '}
                          {new Date(entry.occurredAt).toLocaleString()}
                        </MetadataListItem>
                      ))}
                    </MetadataList>
                  )}
                </VStack>
              </Section>
            </VStack>
          </LayoutContent>
        }
      />
      <CancellationDialog
        isLoading={isCancelling}
        onClose={() => setShowCancellation(false)}
        onConfirm={() => void cancelRun()}
        run={showCancellation ? run : undefined}
      />
      <AlertDialog
        isOpen={showDiscard}
        onOpenChange={(open) => {
          if (!open && !isDiscarding) setShowDiscard(false);
        }}
        title="Discard incomplete draft?"
        description="This permanently deletes the partial artifacts attached to this cancelled run. The published wiki is not affected."
        actionLabel="Confirm draft discard"
        actionVariant="destructive"
        isActionLoading={isDiscarding}
        onAction={() => void discardDraft()}
      />
    </>
  );
}

function RunDetailPage(options: {
  readonly navigate: (path: string) => void;
  readonly runId: string;
  readonly session: AuthenticatedSession;
}) {
  const [state, setState] = useState<LoadState<RunView>>({ kind: 'loading' });
  const load = useCallback(
    async (signal?: AbortSignal) => {
      const result = await readJson<RunEnvelope>(
        await fetch(
          `/api/runs/${encodeURIComponent(options.runId)}`,
          signal ? { signal } : undefined,
        ),
      );
      setState({ kind: 'ready', value: result.run });
    },
    [options.runId],
  );

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal).catch((error: unknown) => {
      if (!(error instanceof DOMException && error.name === 'AbortError'))
        setState({ kind: 'error' });
    });
    return () => controller.abort();
  }, [load]);

  const shouldPoll =
    state.kind === 'ready' &&
    [
      'VALIDATING',
      'QUEUED',
      'STARTING',
      'RUNNING',
      'WAITING_PROVIDER_BATCH',
      'CANCELLING',
    ].includes(state.value.state);
  useEffect(() => {
    if (!shouldPoll) return;
    const interval = window.setInterval(
      () => void load().catch(() => undefined),
      POLL_INTERVAL_MS,
    );
    return () => window.clearInterval(interval);
  }, [shouldPoll, load]);

  if (state.kind === 'loading') return <LoadingRuns />;
  if (state.kind === 'error') return <LoadError />;
  return (
    <RunDetail
      navigate={options.navigate}
      run={state.value}
      session={options.session}
      updateRun={(run) => setState({ kind: 'ready', value: run })}
    />
  );
}

export function RunRoutes(options: {
  readonly navigate: (path: string) => void;
  readonly path: string;
  readonly session: AuthenticatedSession;
}) {
  const match = /^\/runs\/([^/]+)$/.exec(options.path);
  if (match?.[1]) {
    return (
      <RunDetailPage
        navigate={options.navigate}
        runId={decodeURIComponent(match[1])}
        session={options.session}
      />
    );
  }
  return <RunListPage navigate={options.navigate} session={options.session} />;
}

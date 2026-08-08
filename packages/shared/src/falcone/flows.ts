import { AppError, ErrorCategory } from '../errors.js';
import { createCorrelationId } from './errors.js';
import { parseSse, parseSseData } from './sse.js';
import type { FalconeTransport } from './transport.js';
import type { JsonObject } from './types.js';

export type FlowExecutionStatus =
  | 'Running'
  | 'Completed'
  | 'Failed'
  | 'Canceled'
  | 'Cancelled'
  | 'Terminated'
  | 'TimedOut'
  | 'ContinuedAsNew';

export interface FlowStartOptions {
  readonly input?: JsonObject;
  readonly version?: number;
}

export interface FlowCancellationOptions {
  readonly signal?: AbortSignal;
}

export interface FlowStatusOptions {
  readonly signal?: AbortSignal;
}

export interface FlowCancellation {
  readonly executionId: string;
  readonly status: FlowExecutionStatus;
}

export interface FlowExecution {
  readonly closedAt?: string | null;
  readonly events?: readonly Readonly<Record<string, unknown>>[];
  readonly executionId: string;
  readonly runId?: string | null;
  readonly startedAt?: string | null;
  readonly status: FlowExecutionStatus;
  readonly version?: number | null;
  readonly workflowId?: string;
}

export interface FlowNodeStatusEvent {
  readonly attemptNumber?: number;
  readonly completedAt?: string | null;
  readonly error?: Readonly<{ message: string; stack?: string }>;
  readonly id?: string;
  readonly nodeId: string;
  readonly startedAt?: string | null;
  readonly status:
    | 'scheduled'
    | 'started'
    | 'retrying'
    | 'completed'
    | 'failed'
    | 'skipped'
    | string;
  readonly type: 'node-status';
}

export interface FlowLogLineEvent {
  readonly id?: string;
  readonly level: string;
  readonly message: string;
  readonly nodeId?: string;
  readonly timestamp?: string | null;
  readonly type: 'log-line';
}

export interface FlowStreamEndEvent {
  readonly id?: string;
  readonly status: string;
  readonly type: 'stream-end';
}

export type FlowLifecycleEvent =
  FlowLogLineEvent | FlowNodeStatusEvent | FlowStreamEndEvent;

export interface FlowSubscriptionOptions {
  readonly lastEventId?: string;
  readonly signal?: AbortSignal;
}

export interface FalconeFlowsClient {
  cancel(
    flowId: string,
    executionId: string,
    options?: FlowCancellationOptions,
  ): Promise<FlowCancellation>;
  getStatus(
    flowId: string,
    executionId: string,
    options?: FlowStatusOptions,
  ): Promise<FlowExecution>;
  start(flowId: string, options?: FlowStartOptions): Promise<FlowExecution>;
  subscribe(
    executionId: string,
    options?: FlowSubscriptionOptions,
  ): AsyncGenerator<FlowLifecycleEvent>;
}

function optionalString(
  record: Readonly<Record<string, unknown>>,
  key: string,
): string | undefined {
  const value = record[key];
  return typeof value === 'string' ? value : undefined;
}

function optionalNumber(
  record: Readonly<Record<string, unknown>>,
  key: string,
): number | undefined {
  const value = record[key];
  return typeof value === 'number' ? value : undefined;
}

export function createFlowsClient(
  transport: FalconeTransport,
  workspaceId: string,
): FalconeFlowsClient {
  const flowsPath = `/v1/flows/workspaces/${encodeURIComponent(workspaceId)}/flows`;

  return {
    cancel(flowId, executionId, options = {}) {
      return transport.json(
        `${flowsPath}/${encodeURIComponent(flowId)}/executions/${encodeURIComponent(executionId)}/cancellations`,
        {
          method: 'POST',
          ...(options.signal === undefined ? {} : { signal: options.signal }),
        },
      );
    },
    getStatus(flowId, executionId, options = {}) {
      return transport.json(
        `${flowsPath}/${encodeURIComponent(flowId)}/executions/${encodeURIComponent(executionId)}`,
        {
          method: 'GET',
          ...(options.signal === undefined ? {} : { signal: options.signal }),
        },
      );
    },
    start(flowId, options = {}) {
      return transport.json(
        `${flowsPath}/${encodeURIComponent(flowId)}/executions`,
        {
          body: JSON.stringify({
            ...(options.version === undefined
              ? {}
              : { version: options.version }),
            ...(options.input === undefined ? {} : { input: options.input }),
          }),
          headers: { 'content-type': 'application/json' },
          method: 'POST',
        },
      );
    },
    async *subscribe(executionId, options = {}) {
      const headers = new Headers({ accept: 'text/event-stream' });
      if (options.lastEventId !== undefined)
        headers.set('last-event-id', options.lastEventId);
      const response = await transport.request(
        `/v1/flows/workspaces/${encodeURIComponent(workspaceId)}/executions/${encodeURIComponent(executionId)}/events`,
        {
          headers,
          method: 'GET',
          ...(options.signal === undefined ? {} : { signal: options.signal }),
        },
      );
      const correlationId =
        response.headers.get('x-correlation-id') ?? createCorrelationId();
      for await (const frame of parseSse(response)) {
        const data = parseSseData(frame, correlationId);
        const type = optionalString(data, 'type') ?? frame.event;
        const id = frame.id ?? optionalString(data, 'id');
        if (type === 'node-status') {
          const nodeId = optionalString(data, 'nodeId');
          const status = optionalString(data, 'status');
          if (!nodeId || !status) {
            throw new AppError({
              category: ErrorCategory.Internal,
              code: 'FLOW_MONITORING_EVENT_INVALID',
              correlationId,
              message: 'Falcone returned an incomplete node-status event',
            });
          }
          const error =
            data.error && typeof data.error === 'object'
              ? (data.error as Readonly<{ message: string; stack?: string }>)
              : undefined;
          const attemptNumber = optionalNumber(data, 'attemptNumber');
          const startedAt = optionalString(data, 'startedAt');
          const completedAt = optionalString(data, 'completedAt');
          yield {
            type,
            nodeId,
            status,
            ...(id === undefined ? {} : { id }),
            ...(attemptNumber === undefined ? {} : { attemptNumber }),
            ...(startedAt === undefined ? {} : { startedAt }),
            ...(completedAt === undefined ? {} : { completedAt }),
            ...(error === undefined ? {} : { error }),
          };
          continue;
        }
        if (type === 'log-line') {
          const message = optionalString(data, 'message');
          if (message === undefined) {
            throw new AppError({
              category: ErrorCategory.Internal,
              code: 'FLOW_MONITORING_EVENT_INVALID',
              correlationId,
              message: 'Falcone returned an incomplete log-line event',
            });
          }
          const nodeId = optionalString(data, 'nodeId');
          const timestamp = optionalString(data, 'timestamp');
          yield {
            type,
            level: optionalString(data, 'level') ?? 'info',
            message,
            ...(id === undefined ? {} : { id }),
            ...(nodeId === undefined ? {} : { nodeId }),
            ...(timestamp === undefined ? {} : { timestamp }),
          };
          continue;
        }
        if (type === 'stream-end') {
          yield {
            type,
            status: optionalString(data, 'status') ?? 'unknown',
            ...(id === undefined ? {} : { id }),
          };
          return;
        }
        if (type === 'error') {
          throw new AppError({
            category: ErrorCategory.Internal,
            code:
              optionalString(data, 'code') ?? 'FLOW_MONITORING_STREAM_ERROR',
            correlationId:
              optionalString(data, 'correlationId') ?? correlationId,
            message:
              optionalString(data, 'message') ??
              'Falcone flow monitoring stream failed',
          });
        }
        throw new AppError({
          category: ErrorCategory.Internal,
          code: 'FLOW_MONITORING_EVENT_UNKNOWN',
          correlationId,
          message: `Falcone returned an unsupported flow event: ${type}`,
        });
      }
    },
  };
}

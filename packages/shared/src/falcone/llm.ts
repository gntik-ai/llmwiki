import { AppError, ErrorCategory } from '../errors.js';
import { createCorrelationId } from './errors.js';
import { parseSse, parseSseData } from './sse.js';
import type { FalconeTransport } from './transport.js';

export interface CurrentLlmProvider {
  readonly allowedModels: readonly string[];
  readonly defaultModel?: string;
  readonly endpointLabel?: string;
  readonly type: string;
}

interface FalconeProviderRecord {
  readonly allowedModels?: readonly string[];
  readonly defaultModel?: string;
  readonly endpoint?: string;
  readonly providerType?: string;
}

export interface LlmMessage {
  readonly content: string;
  readonly role: 'assistant' | 'system' | 'user';
}

export interface LlmCompleteRequest {
  readonly maxTokens?: number;
  readonly messages?: readonly LlmMessage[];
  readonly model?: string;
  readonly prompt?: string;
  readonly system?: string;
  readonly temperature?: number;
}

export interface LlmUsage {
  readonly completionTokens: number;
  readonly promptTokens: number;
  readonly totalTokens: number;
}

export interface LlmCompletion {
  readonly content: string;
  readonly model: string;
  readonly usage: LlmUsage;
}

export interface LlmDeltaEvent {
  readonly content: string;
  readonly type: 'delta';
}

export interface LlmUsageEvent {
  readonly model?: string;
  readonly type: 'usage';
  readonly usage: LlmUsage;
}

export type LlmStreamEvent = LlmDeltaEvent | LlmUsageEvent;

export interface FalconeLlmClient {
  complete(request: LlmCompleteRequest): Promise<LlmCompletion>;
  completeStream(request: LlmCompleteRequest): AsyncGenerator<LlmStreamEvent>;
  getCurrentProvider(): Promise<CurrentLlmProvider>;
}

function optionalString(
  record: Readonly<Record<string, unknown>>,
  key: string,
): string | undefined {
  const value = record[key];
  return typeof value === 'string' ? value : undefined;
}

function usage(value: unknown, correlationId: string): LlmUsage {
  if (!value || typeof value !== 'object') {
    throw new AppError({
      category: ErrorCategory.Provider,
      code: 'LLM_USAGE_INVALID',
      correlationId,
      message: 'Falcone returned an invalid LLM usage record',
    });
  }
  const record = value as Readonly<Record<string, unknown>>;
  const promptTokens = Number(record.promptTokens);
  const completionTokens = Number(record.completionTokens);
  const totalTokens = Number(record.totalTokens);
  if (![promptTokens, completionTokens, totalTokens].every(Number.isFinite)) {
    throw new AppError({
      category: ErrorCategory.Provider,
      code: 'LLM_USAGE_INVALID',
      correlationId,
      message: 'Falcone returned an invalid LLM usage record',
    });
  }
  return { completionTokens, promptTokens, totalTokens };
}

function completionBody(request: LlmCompleteRequest, stream: boolean): string {
  return JSON.stringify({
    ...(request.model === undefined ? {} : { model: request.model }),
    ...(request.messages === undefined ? {} : { messages: request.messages }),
    ...(request.prompt === undefined ? {} : { prompt: request.prompt }),
    ...(request.system === undefined ? {} : { system: request.system }),
    ...(request.maxTokens === undefined
      ? {}
      : { maxTokens: request.maxTokens }),
    ...(request.temperature === undefined
      ? {}
      : { temperature: request.temperature }),
    ...(stream ? { stream: true } : {}),
  });
}

export function createLlmClient(
  transport: FalconeTransport,
  workspaceId: string,
): FalconeLlmClient {
  const providerPath = `/v1/workspaces/${encodeURIComponent(workspaceId)}/llm-provider`;
  const completionsPath = `/v1/workspaces/${encodeURIComponent(workspaceId)}/llm/completions`;

  return {
    complete(request) {
      return transport.json(completionsPath, {
        body: completionBody(request, false),
        headers: { 'content-type': 'application/json' },
        method: 'POST',
      });
    },
    async *completeStream(request) {
      const response = await transport.request(completionsPath, {
        body: completionBody(request, true),
        headers: {
          accept: 'text/event-stream',
          'content-type': 'application/json',
        },
        method: 'POST',
      });
      const correlationId =
        response.headers.get('x-correlation-id') ?? createCorrelationId();
      for await (const frame of parseSse(response)) {
        const data = parseSseData(frame, correlationId);
        const type = optionalString(data, 'type');
        if (type === 'delta') {
          yield { content: optionalString(data, 'content') ?? '', type };
          continue;
        }
        if (type === 'usage') {
          const model = optionalString(data, 'model');
          yield {
            type,
            usage: usage(data.usage, correlationId),
            ...(model === undefined ? {} : { model }),
          };
          continue;
        }
        if (type === 'error') {
          throw new AppError({
            category: ErrorCategory.Provider,
            code: optionalString(data, 'code') ?? 'LLM_PROVIDER_ERROR',
            correlationId:
              optionalString(data, 'correlationId') ?? correlationId,
            message:
              optionalString(data, 'message') ?? 'Falcone LLM stream failed',
          });
        }
        throw new AppError({
          category: ErrorCategory.Provider,
          code: 'LLM_STREAM_EVENT_INVALID',
          correlationId,
          message: 'Falcone returned an unsupported LLM stream event',
        });
      }
    },
    async getCurrentProvider() {
      const record = await transport.json<FalconeProviderRecord>(providerPath, {
        method: 'GET',
      });
      if (!record.providerType) {
        throw new AppError({
          category: ErrorCategory.Provider,
          code: 'LLM_PROVIDER_RECORD_INVALID',
          correlationId: createCorrelationId(),
          message: 'Falcone returned an invalid current-provider record',
        });
      }
      // The current Falcone read API has `providerType` and `endpoint`, not the future
      // connection `type` / endpoint-label fields. S1 adapts those two live fields without
      // returning secretRef; FAL-001 will replace this adapter when its real contract lands.
      return {
        type: record.providerType,
        allowedModels: record.allowedModels ?? [],
        ...(record.endpoint === undefined
          ? {}
          : { endpointLabel: record.endpoint }),
        ...(record.defaultModel === undefined
          ? {}
          : { defaultModel: record.defaultModel }),
      };
    },
  };
}

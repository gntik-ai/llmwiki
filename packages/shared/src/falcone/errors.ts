import { randomUUID } from 'node:crypto';

import { AppError, ErrorCategory } from '../errors.js';

interface ErrorEnvelope {
  readonly code?: unknown;
  readonly correlationId?: unknown;
  readonly error?: unknown;
  readonly error_description?: unknown;
  readonly message?: unknown;
  readonly retryable?: unknown;
}

export function createCorrelationId(): string {
  return `corr-${randomUUID()}`;
}

function text(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value : undefined;
}

function categoryFor(status: number, code: string): ErrorCategory {
  const upper = code.toUpperCase();

  if (status === 401) return ErrorCategory.Authentication;
  if (status === 403) return ErrorCategory.Authorization;
  if (
    /QUOTA|RATE_LIMIT|TOO_MANY_REQUESTS|LIMIT_EXCEEDED/.test(upper) ||
    status === 429
  ) {
    return ErrorCategory.Quota;
  }
  if (/POLICY|NOT_ALLOWED|DISALLOWED|BLOCKED/.test(upper) || status === 451)
    return ErrorCategory.Policy;
  if (/LLM_PROVIDER|PROVIDER_|UPSTREAM_LLM/.test(upper))
    return ErrorCategory.Provider;
  if (status === 404) return ErrorCategory.NotFound;
  if (status === 409) return ErrorCategory.Conflict;
  if ([400, 405, 406, 411, 413, 414, 415, 416, 422, 431].includes(status)) {
    return ErrorCategory.Validation;
  }
  return ErrorCategory.Internal;
}

function envelopeMessage(envelope: ErrorEnvelope, fallback: string): string {
  const nested =
    envelope.error && typeof envelope.error === 'object'
      ? text((envelope.error as Readonly<Record<string, unknown>>).message)
      : undefined;
  return (
    text(envelope.message) ??
    text(envelope.error_description) ??
    nested ??
    text(envelope.error) ??
    fallback
  );
}

async function readErrorEnvelope(response: Response): Promise<ErrorEnvelope> {
  const body = await response.text();
  if (!body) return {};
  try {
    const parsed: unknown = JSON.parse(body);
    return parsed && typeof parsed === 'object'
      ? (parsed as ErrorEnvelope)
      : { message: body };
  } catch {
    return { message: body };
  }
}

export async function appErrorFromResponse(
  response: Response,
  requestCorrelationId: string,
  defaultCategory?: ErrorCategory,
): Promise<AppError> {
  const envelope = await readErrorEnvelope(response);
  const code =
    text(envelope.code) ?? text(envelope.error) ?? `HTTP_${response.status}`;
  const correlationId =
    text(envelope.correlationId) ??
    response.headers.get('x-correlation-id') ??
    requestCorrelationId;
  const message = envelopeMessage(
    envelope,
    `Falcone returned HTTP ${response.status}`,
  );

  return new AppError({
    category: defaultCategory ?? categoryFor(response.status, code),
    code,
    correlationId,
    message,
    ...(typeof envelope.retryable === 'boolean'
      ? { retryable: envelope.retryable }
      : {}),
    status: response.status,
  });
}

export function appErrorFromUnknown(
  error: unknown,
  correlationId: string,
  options: {
    readonly category?: ErrorCategory;
    readonly code?: string;
    readonly prefix: string;
  },
): AppError {
  if (error instanceof AppError) return error;
  const detail = error instanceof Error ? error.message : String(error);
  return new AppError({
    category: options.category ?? ErrorCategory.Internal,
    cause: error,
    code: options.code ?? 'FALCONE_TRANSPORT_ERROR',
    correlationId,
    message: `${options.prefix}: ${detail}`,
  });
}

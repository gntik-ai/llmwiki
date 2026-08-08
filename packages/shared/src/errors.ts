/** Stable application-facing taxonomy required by ERR-001 for the M1 Falcone boundary. */
export enum ErrorCategory {
  Authentication = 'authentication',
  Authorization = 'authorization',
  Validation = 'validation',
  NotFound = 'not_found',
  Conflict = 'conflict',
  Provider = 'provider',
  Quota = 'quota',
  Policy = 'policy',
  Internal = 'internal',
}

export interface AppErrorOptions {
  category: ErrorCategory;
  cause?: unknown;
  code?: string;
  correlationId: string;
  message: string;
  retryable?: boolean;
  status?: number;
}

export class AppError extends Error {
  readonly category: ErrorCategory;
  readonly code: string | undefined;
  readonly correlationId: string;
  readonly retryable: boolean | undefined;
  readonly status: number | undefined;

  constructor({
    category,
    cause,
    code,
    correlationId,
    message,
    retryable,
    status,
  }: AppErrorOptions) {
    super(message, cause === undefined ? undefined : { cause });
    this.name = 'AppError';
    this.category = category;
    this.code = code;
    this.correlationId = correlationId;
    this.retryable = retryable;
    this.status = status;
  }
}

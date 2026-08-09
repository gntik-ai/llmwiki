/** Stable application-facing taxonomy required by ERR-001 for the M1 Falcone boundary. */
export enum ErrorCategory {
  Authentication = 'authentication',
  Authorization = 'authorization',
  SourceAccess = 'source_access',
  SourceContent = 'source_content',
  Validation = 'validation',
  NotFound = 'not_found',
  Conflict = 'conflict',
  Policy = 'policy',
  Quota = 'quota',
  Budget = 'budget',
  Parser = 'parser',
  Provider = 'provider',
  Batch = 'batch',
  Workflow = 'workflow',
  Storage = 'storage',
  Index = 'index',
  Rendering = 'rendering',
  Publication = 'publication',
  Internal = 'internal',
}

export interface AppErrorOptions {
  category: ErrorCategory;
  cause?: unknown;
  code?: string;
  correlationId: string;
  message: string;
  retryAfterMs?: number;
  retryable?: boolean;
  status?: number;
}

export class AppError extends Error {
  readonly category: ErrorCategory;
  readonly code: string | undefined;
  readonly correlationId: string;
  readonly retryAfterMs: number | undefined;
  readonly retryable: boolean | undefined;
  readonly status: number | undefined;

  constructor({
    category,
    cause,
    code,
    correlationId,
    message,
    retryAfterMs,
    retryable,
    status,
  }: AppErrorOptions) {
    super(message, cause === undefined ? undefined : { cause });
    this.name = 'AppError';
    this.category = category;
    this.code = code;
    this.correlationId = correlationId;
    this.retryAfterMs = retryAfterMs;
    this.retryable = retryable;
    this.status = status;
  }
}

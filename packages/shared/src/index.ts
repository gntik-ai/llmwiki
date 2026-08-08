/** Story S0 stub for the stable error taxonomy required by ERR-001. */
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
  correlationId: string;
  message: string;
}

export class AppError extends Error {
  readonly category: ErrorCategory;
  readonly correlationId: string;

  constructor({ category, correlationId, message }: AppErrorOptions) {
    super(message);
    this.name = 'AppError';
    this.category = category;
    this.correlationId = correlationId;
  }
}

import { describe, expect, it } from 'vitest';

import { AppError, ErrorCategory } from './index.js';

describe('Story S0 / ERR-001: shared error taxonomy stub', () => {
  it('exposes the agreed stable categories', () => {
    expect(Object.values(ErrorCategory)).toEqual([
      'authentication',
      'authorization',
      'validation',
      'not_found',
      'conflict',
      'provider',
      'quota',
      'policy',
      'internal',
    ]);
  });

  it('carries a category and correlation ID on application errors', () => {
    const error = new AppError({
      category: ErrorCategory.Provider,
      correlationId: 'corr-s0-001',
      message: 'Provider unavailable',
    });

    expect(error).toBeInstanceOf(Error);
    expect(error.name).toBe('AppError');
    expect(error.category).toBe(ErrorCategory.Provider);
    expect(error.correlationId).toBe('corr-s0-001');
    expect(error.message).toBe('Provider unavailable');
  });
});

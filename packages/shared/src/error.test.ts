import { describe, expect, it } from 'vitest';

import { AppError, ErrorCategory } from './index.js';

describe('Story S14 FR-RUN-10 / ERR-001: stable shared error taxonomy', () => {
  it('exposes the agreed stable categories', () => {
    expect(Object.values(ErrorCategory)).toEqual([
      'authentication',
      'authorization',
      'source_access',
      'source_content',
      'validation',
      'not_found',
      'conflict',
      'policy',
      'quota',
      'budget',
      'parser',
      'provider',
      'batch',
      'workflow',
      'storage',
      'index',
      'rendering',
      'publication',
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

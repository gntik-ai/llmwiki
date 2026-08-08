import { describe, expect, it } from 'vitest';

import { serviceName } from './index.js';

describe('Story S0: analysis-orchestrator package', () => {
  it('exports its stable service identity', () => {
    expect(serviceName).toBe('analysis-orchestrator');
  });
});

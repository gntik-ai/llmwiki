import { readFile } from 'node:fs/promises';

import { describe, expect, it } from 'vitest';

import { PINNED_CONTRACTS_VERSION } from './index.js';

describe('Story S1 / contracts-lock wiring', () => {
  it('exposes the contracts version pinned at build time', async () => {
    const lock = await readFile(
      new URL('../../../contracts-lock.txt', import.meta.url),
      'utf8',
    );

    expect(PINNED_CONTRACTS_VERSION).toBe(lock.trim());
  });
});

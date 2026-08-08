import { randomBytes } from 'node:crypto';

import type { TokenSet } from '@llmwiki/shared';

import type { AuthenticatedIdentity } from './identity.js';

export interface AuthSession {
  readonly csrfToken: string;
  readonly expiresAt: number;
  readonly identity: AuthenticatedIdentity;
  readonly tokens: TokenSet;
}

interface StoredValue<T> {
  readonly expiresAt: number;
  readonly value: T;
}

export interface SessionStore<T> {
  consume(id: string): T | undefined;
  delete(id: string): boolean;
  get(id: string): T | undefined;
  set(id: string, value: T, expiresAt: number): void;
}

export class InMemorySessionStore<T> implements SessionStore<T> {
  readonly #values = new Map<string, StoredValue<T>>();
  readonly #now: () => number;

  constructor(now: () => number = Date.now) {
    this.#now = now;
  }

  consume(id: string): T | undefined {
    const value = this.get(id);
    this.#values.delete(id);
    return value;
  }

  delete(id: string): boolean {
    return this.#values.delete(id);
  }

  get(id: string): T | undefined {
    const stored = this.#values.get(id);
    if (!stored) return undefined;
    if (stored.expiresAt <= this.#now()) {
      this.#values.delete(id);
      return undefined;
    }
    return stored.value;
  }

  set(id: string, value: T, expiresAt: number): void {
    this.#values.set(id, { expiresAt, value });
  }
}

export function opaqueToken(bytes = 32): string {
  return randomBytes(bytes).toString('base64url');
}

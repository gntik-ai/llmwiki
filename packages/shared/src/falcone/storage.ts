import { AppError, ErrorCategory } from '../errors.js';
import { createCorrelationId } from './errors.js';
import type { FalconeTransport } from './transport.js';

export interface StorageObjectMutation {
  readonly bucketName: string;
  readonly contentType?: string;
  readonly deleted?: boolean;
  readonly objectKey: string;
  readonly sizeBytes?: number;
}

interface FalconeStorageObjectDownload extends StorageObjectMutation {
  readonly content?: string;
  readonly contentBase64: string;
  readonly encoding: 'base64';
}

export interface StorageObjectDownload extends FalconeStorageObjectDownload {
  readonly bytes: Uint8Array;
}

export interface StorageObjectMetadata {
  readonly bucketName: string;
  readonly objectKey: string;
  readonly sizeBytes: number;
}

export interface StorageObjectCollection {
  readonly items: readonly StorageObjectMetadata[];
  readonly page: Readonly<{
    after?: string;
    nextCursor?: string;
    size: number;
  }>;
}

export interface StorageListOptions {
  readonly pageAfter?: string;
  readonly pageSize?: number;
}

export interface FalconeStorageClient {
  delete(bucketId: string, key: string): Promise<StorageObjectMutation>;
  get(bucketId: string, key: string): Promise<StorageObjectDownload>;
  list(
    bucketId: string,
    options?: StorageListOptions,
  ): Promise<StorageObjectCollection>;
  put(
    bucketId: string,
    key: string,
    content: ArrayBuffer | Uint8Array | string,
    contentType?: string,
  ): Promise<StorageObjectMutation>;
}

function bytes(content: ArrayBuffer | Uint8Array | string): Uint8Array {
  if (typeof content === 'string') return new TextEncoder().encode(content);
  return content instanceof Uint8Array ? content : new Uint8Array(content);
}

function relativeKey(key: string): string {
  const normalized = key.replace(/^\/+/, '');
  if (
    !normalized ||
    normalized.includes('\\') ||
    normalized.split('/').some((part) => part === '..' || part === '.') ||
    /[\u0000-\u001f\u007f]/.test(normalized)
  ) {
    throw new AppError({
      category: ErrorCategory.Validation,
      code: 'INVALID_OBJECT_KEY',
      correlationId: createCorrelationId(),
      message:
        'Storage object keys must be non-empty relative paths without traversal or control characters',
    });
  }
  return normalized;
}

export function createStorageClient(
  transport: FalconeTransport,
  workspaceId: string,
): FalconeStorageClient {
  const prefix = `${workspaceId}/`;
  const storageKey = (key: string) => `${prefix}${relativeKey(key)}`;
  const collectionPath = (bucketId: string) =>
    `/v1/storage/buckets/${encodeURIComponent(bucketId)}/objects`;
  const objectPath = (bucketId: string, key: string) =>
    `${collectionPath(bucketId)}/${encodeURIComponent(storageKey(key))}`;

  return {
    delete(bucketId, key) {
      return transport.json(objectPath(bucketId, key), { method: 'DELETE' });
    },
    async get(bucketId, key) {
      const result = await transport.json<FalconeStorageObjectDownload>(
        objectPath(bucketId, key),
        {
          method: 'GET',
        },
      );
      return { ...result, bytes: Buffer.from(result.contentBase64, 'base64') };
    },
    async list(bucketId, options = {}) {
      const params = new URLSearchParams();
      if (options.pageSize !== undefined)
        params.set('page[size]', String(options.pageSize));
      if (options.pageAfter !== undefined)
        params.set('page[after]', options.pageAfter);
      const suffix = params.size > 0 ? `?${params.toString()}` : '';
      const result = await transport.json<StorageObjectCollection>(
        `${collectionPath(bucketId)}${suffix}`,
        {
          method: 'GET',
        },
      );
      const items = result.items.filter((item) =>
        item.objectKey.startsWith(prefix),
      );
      return { ...result, items, page: { ...result.page, size: items.length } };
    },
    put(bucketId, key, content, contentType = 'application/octet-stream') {
      const encoded = Buffer.from(bytes(content)).toString('base64');
      // Falcone's wired control-plane handler accepts {content, encoding:'base64', contentType}
      // and returns 201. Its generated OpenAPI currently describes a different
      // {contentBase64, tenantId, workspaceId} / 202 envelope; S1 follows the live handler and
      // keeps this adapter localized for the eventual contract correction.
      return transport.json(objectPath(bucketId, key), {
        body: JSON.stringify({
          content: encoded,
          contentType,
          encoding: 'base64',
        }),
        headers: { 'content-type': 'application/json' },
        method: 'PUT',
      });
    },
  };
}

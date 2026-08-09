import { randomUUID } from 'node:crypto';

import { AppError, ErrorCategory } from '../errors.js';
import type { JsonObject } from './types.js';
import type { FalconeTransport } from './transport.js';

export interface DocumentCounts {
  readonly deleted?: number;
  readonly inserted?: number;
  readonly matched?: number;
  readonly modified?: number;
  readonly returned?: number;
}

export interface DocumentPage {
  readonly after?: string;
  readonly next?: string;
  readonly size?: number;
}

interface FalconeDocumentItem<TDocument extends object> {
  readonly found?: boolean;
  readonly insertedId?: unknown;
  readonly item?: TDocument;
}

interface FalconeDocumentItems<TDocument extends object> {
  readonly items: readonly TDocument[];
  readonly page?: {
    readonly after?: string;
    readonly returned?: number;
    readonly size?: number;
  };
}

interface FalconeDocumentMutation {
  readonly deleted?: number;
  readonly matched?: number;
  readonly modified?: number;
  readonly upsertedId?: unknown;
}

export interface DocumentEnvelope<TDocument extends object> {
  readonly document: TDocument;
  readonly [metadata: string]: unknown;
}

export interface DocumentCollection<TDocument extends object> {
  readonly counts?: DocumentCounts;
  readonly documents: readonly TDocument[];
  readonly page: DocumentPage;
  readonly [metadata: string]: unknown;
}

export interface DocumentMutation<TDocument extends object = JsonObject> {
  readonly counts?: DocumentCounts;
  readonly document?: TDocument;
  readonly status: 'accepted' | 'completed' | string;
  readonly [metadata: string]: unknown;
}

export interface DocumentQuery {
  readonly filter?: JsonObject;
  readonly pageAfter?: string;
  readonly pageSize?: number;
  readonly sort?: Readonly<Record<string, 1 | -1 | 'asc' | 'desc'>>;
}

export interface FalconeDocumentsClient {
  create<TDocument extends object>(
    database: string,
    collection: string,
    document: TDocument,
  ): Promise<DocumentEnvelope<TDocument>>;
  delete(
    database: string,
    collection: string,
    documentId: string,
  ): Promise<DocumentMutation>;
  get<TDocument extends object>(
    database: string,
    collection: string,
    documentId: string,
  ): Promise<DocumentEnvelope<TDocument>>;
  query<TDocument extends object>(
    database: string,
    collection: string,
    query?: DocumentQuery,
  ): Promise<DocumentCollection<TDocument>>;
  replace<TDocument extends object>(
    database: string,
    collection: string,
    documentId: string,
    document: TDocument,
  ): Promise<DocumentMutation<TDocument>>;
  update<TDocument extends object>(
    database: string,
    collection: string,
    documentId: string,
    update: JsonObject,
  ): Promise<DocumentMutation<TDocument>>;
}

function segment(value: string): string {
  return encodeURIComponent(value);
}

export function createDocumentsClient(
  transport: FalconeTransport,
  workspaceId: string,
): FalconeDocumentsClient {
  const collectionPath = (database: string, collection: string) =>
    `/v1/mongo/workspaces/${segment(workspaceId)}/data/${segment(database)}/collections/${segment(collection)}/documents`;
  const documentPath = (
    database: string,
    collection: string,
    documentId: string,
  ) => `${collectionPath(database, collection)}/${segment(documentId)}`;
  const jsonHeaders = { 'content-type': 'application/json' };

  return {
    async create<TDocument extends object>(
      database: string,
      collection: string,
      document: TDocument,
    ) {
      const result = await transport.json<FalconeDocumentItem<TDocument>>(
        collectionPath(database, collection),
        {
          body: JSON.stringify({ document }),
          headers: jsonHeaders,
          method: 'POST',
        },
      );
      if (!result.item) {
        throw new AppError({
          category: ErrorCategory.Internal,
          code: 'FALCONE_DOCUMENT_RESPONSE_INVALID',
          correlationId: `corr-${randomUUID()}`,
          message: 'Falcone document create omitted the inserted item',
        });
      }
      return { document: result.item, insertedId: result.insertedId };
    },
    async delete(database, collection, documentId) {
      const result = await transport.json<FalconeDocumentMutation>(
        documentPath(database, collection, documentId),
        { method: 'DELETE' },
      );
      return {
        counts: { deleted: result.deleted ?? 0 },
        status: 'completed',
      };
    },
    async get<TDocument extends object>(
      database: string,
      collection: string,
      documentId: string,
    ) {
      const result = await transport.json<FalconeDocumentItem<TDocument>>(
        documentPath(database, collection, documentId),
        { method: 'GET' },
      );
      if (result.found === false || !result.item) {
        throw new AppError({
          category: ErrorCategory.NotFound,
          code: 'FALCONE_DOCUMENT_NOT_FOUND',
          correlationId: `corr-${randomUUID()}`,
          message: `Document ${documentId} was not found`,
          status: 404,
        });
      }
      return { document: result.item, found: true };
    },
    async query<TDocument extends object>(
      database: string,
      collection: string,
      query: DocumentQuery = {},
    ) {
      // Falcone's current scoped Mongo surface implements query through validated JSON-encoded
      // GET filter/sort parameters; there is no scoped POST /query route in the runtime table.
      const params = new URLSearchParams();
      if (query.filter) params.set('filter', JSON.stringify(query.filter));
      if (query.sort) params.set('sort', JSON.stringify(query.sort));
      if (query.pageSize !== undefined)
        params.set('page[size]', String(query.pageSize));
      if (query.pageAfter !== undefined)
        params.set('page[after]', query.pageAfter);
      const suffix = params.size > 0 ? `?${params.toString()}` : '';
      const result = await transport.json<FalconeDocumentItems<TDocument>>(
        `${collectionPath(database, collection)}${suffix}`,
        { method: 'GET' },
      );
      return {
        counts: {
          returned: result.page?.returned ?? result.items.length,
        },
        documents: result.items,
        page: {
          ...(result.page?.after === undefined
            ? {}
            : { after: result.page.after }),
          ...(result.page?.size === undefined
            ? {}
            : { size: result.page.size }),
        },
      };
    },
    async replace(database, collection, documentId, document) {
      const result = await transport.json<FalconeDocumentMutation>(
        documentPath(database, collection, documentId),
        {
          body: JSON.stringify({ document }),
          headers: jsonHeaders,
          method: 'PUT',
        },
      );
      return {
        counts: {
          matched: result.matched ?? 0,
          modified: result.modified ?? 0,
        },
        status: 'completed',
        upsertedId: result.upsertedId,
      };
    },
    async update(database, collection, documentId, update) {
      const result = await transport.json<FalconeDocumentMutation>(
        documentPath(database, collection, documentId),
        {
          body: JSON.stringify({ update: { $set: update } }),
          headers: jsonHeaders,
          method: 'PATCH',
        },
      );
      return {
        counts: {
          matched: result.matched ?? 0,
          modified: result.modified ?? 0,
        },
        status: 'completed',
        upsertedId: result.upsertedId,
      };
    },
  };
}

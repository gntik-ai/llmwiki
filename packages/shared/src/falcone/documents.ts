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
    create(database, collection, document) {
      return transport.json(collectionPath(database, collection), {
        body: JSON.stringify({ document }),
        headers: jsonHeaders,
        method: 'POST',
      });
    },
    delete(database, collection, documentId) {
      return transport.json(documentPath(database, collection, documentId), {
        method: 'DELETE',
      });
    },
    get(database, collection, documentId) {
      return transport.json(documentPath(database, collection, documentId), {
        method: 'GET',
      });
    },
    query(database, collection, query = {}) {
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
      return transport.json(
        `${collectionPath(database, collection)}${suffix}`,
        { method: 'GET' },
      );
    },
    replace(database, collection, documentId, document) {
      return transport.json(documentPath(database, collection, documentId), {
        body: JSON.stringify({ document }),
        headers: jsonHeaders,
        method: 'PUT',
      });
    },
    update(database, collection, documentId, update) {
      return transport.json(documentPath(database, collection, documentId), {
        body: JSON.stringify({ update }),
        headers: jsonHeaders,
        method: 'PATCH',
      });
    },
  };
}

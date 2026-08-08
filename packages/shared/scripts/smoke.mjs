import { randomUUID } from 'node:crypto';

import {
  createFalconeClient,
  falconeConfigFromEnv,
  PINNED_CONTRACTS_VERSION,
} from '../dist/index.js';

function required(name) {
  const value = process.env[name]?.trim();
  if (!value)
    throw new Error(`${name} is required for the live Falcone smoke test`);
  return value;
}

const config = falconeConfigFromEnv(process.env);
const accessToken = required('FALCONE_ACCESS_TOKEN');
const database = required('FALCONE_SMOKE_DATABASE');
const collection = required('FALCONE_SMOKE_COLLECTION');
const bucketId = required('FALCONE_SMOKE_BUCKET_ID');
const client = createFalconeClient({
  ...config,
  getAccessToken: () => accessToken,
});
const smokeId = `smoke-${randomUUID()}`;
const objectKey = `smoke/${smokeId}.txt`;
let documentId;
let objectUploaded = false;

try {
  const oidc = await client.auth.discover();

  const created = await client.documents.create(database, collection, {
    kind: 'llmwiki-s1-smoke',
    smokeId,
    title: 'created',
  });
  documentId = created.document._id ?? created.document.id;
  if (typeof documentId !== 'string' || !documentId) {
    throw new Error(
      'Falcone document create response did not include _id or id',
    );
  }
  await client.documents.get(database, collection, documentId);
  await client.documents.update(database, collection, documentId, {
    title: 'updated',
  });
  const queried = await client.documents.query(database, collection, {
    filter: { smokeId },
    pageSize: 10,
  });
  if (!queried.documents.some((document) => document.smokeId === smokeId)) {
    throw new Error('Falcone document query did not return the smoke document');
  }

  const payload = new TextEncoder().encode(smokeId);
  await client.storage.put(bucketId, objectKey, payload, 'text/plain');
  objectUploaded = true;
  const downloaded = await client.storage.get(bucketId, objectKey);
  if (new TextDecoder().decode(downloaded.bytes) !== smokeId) {
    throw new Error('Falcone storage roundtrip returned different bytes');
  }
  const listed = await client.storage.list(bucketId);
  const expectedStorageKey = `${config.workspaceId}/${objectKey}`;
  if (!listed.items.some((item) => item.objectKey === expectedStorageKey)) {
    throw new Error('Falcone storage listing did not return the smoke object');
  }

  const provider = await client.llm.getCurrentProvider();
  console.log(
    JSON.stringify({
      contractsVersion: PINNED_CONTRACTS_VERSION,
      documentRoundtrip: 'ok',
      issuer: oidc.issuer,
      provider: {
        allowedModels: provider.allowedModels,
        defaultModel: provider.defaultModel,
        type: provider.type,
      },
      storageRoundtrip: 'ok',
      workspaceId: config.workspaceId,
    }),
  );
} finally {
  if (objectUploaded)
    await client.storage.delete(bucketId, objectKey).catch(() => undefined);
  if (documentId)
    await client.documents
      .delete(database, collection, documentId)
      .catch(() => undefined);
}

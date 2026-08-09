import { buildApp } from './app.js';
import { portalAuthConfigFromEnv } from './auth/config.js';
import { createPortalAuthController } from './auth/controller.js';
import {
  InMemorySessionStore,
  type AuthSession,
} from './auth/session-store.js';
import { createFalconeRunOperationsFactory } from './runs/operations.js';

const port = Number.parseInt(process.env.PORT ?? '3001', 10);
const authConfig = portalAuthConfigFromEnv();
const app = buildApp({
  auth: createPortalAuthController(authConfig),
  runs: createFalconeRunOperationsFactory({
    apiBaseUrl: authConfig.apiBaseUrl,
    artifactBucket: process.env.WIKI_ARTIFACT_BUCKET ?? 'wiki-artifacts',
    collection: process.env.WIKI_RUN_COLLECTION ?? 'runs',
    database: process.env.WIKI_RUN_DATABASE ?? 'llmwiki',
    issuer: authConfig.issuer,
    projectCollection: process.env.WIKI_PROJECT_COLLECTION ?? 'projects',
    projectDatabase: process.env.WIKI_PROJECT_DATABASE ?? 'llmwiki',
  }),
  sessions: new InMemorySessionStore<AuthSession>(),
});

try {
  await app.listen({ host: '0.0.0.0', port });
} catch (error) {
  app.log.error(error);
  process.exitCode = 1;
}

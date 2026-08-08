import { buildApp } from './app.js';
import { portalAuthConfigFromEnv } from './auth/config.js';
import { createPortalAuthController } from './auth/controller.js';
import {
  InMemorySessionStore,
  type AuthSession,
} from './auth/session-store.js';

const port = Number.parseInt(process.env.PORT ?? '3001', 10);
const authConfig = portalAuthConfigFromEnv();
const app = buildApp({
  auth: createPortalAuthController(authConfig),
  sessions: new InMemorySessionStore<AuthSession>(),
});

try {
  await app.listen({ host: '0.0.0.0', port });
} catch (error) {
  app.log.error(error);
  process.exitCode = 1;
}

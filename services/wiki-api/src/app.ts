import Fastify, { type FastifyInstance } from 'fastify';

import type { PortalAuthController } from './auth/controller.js';
import { registerAuthRoutes } from './auth/routes.js';
import type { AuthSession, SessionStore } from './auth/session-store.js';

export interface BuildAppOptions {
  readonly auth?: PortalAuthController;
  readonly sessions?: SessionStore<AuthSession>;
}

export function buildApp(options: BuildAppOptions = {}): FastifyInstance {
  const app = Fastify({ logger: false });

  app.get('/healthz', async () => ({ status: 'ok' as const }));

  if (options.auth && options.sessions) {
    registerAuthRoutes(app, {
      auth: options.auth,
      sessions: options.sessions,
    });
  }

  return app;
}

import { randomUUID } from 'node:crypto';

import cookie from '@fastify/cookie';
import { AppError, ErrorCategory } from '@llmwiki/shared';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';

import type { PortalAuthController } from './controller.js';
import { secureStringEqual } from './identity.js';
import {
  opaqueToken,
  type AuthSession,
  type SessionStore,
} from './session-store.js';

export const SESSION_COOKIE_NAME = '__Host-llmwiki_session';
export const TRANSACTION_COOKIE_NAME = '__Host-llmwiki_oidc';

const COOKIE_OPTIONS = {
  httpOnly: true,
  path: '/',
  sameSite: 'lax' as const,
  secure: true,
};

function correlationId(): string {
  return `corr-${randomUUID()}`;
}

function statusFor(error: AppError): number {
  if (error.status) return error.status;
  switch (error.category) {
    case ErrorCategory.Authentication:
      return 401;
    case ErrorCategory.Authorization:
    case ErrorCategory.Policy:
      return 403;
    case ErrorCategory.NotFound:
      return 404;
    case ErrorCategory.Conflict:
      return 409;
    case ErrorCategory.Quota:
    case ErrorCategory.Budget:
      return 429;
    case ErrorCategory.Validation:
      return 400;
    case ErrorCategory.SourceContent:
    case ErrorCategory.Parser:
      return 422;
    case ErrorCategory.SourceAccess:
      return 424;
    case ErrorCategory.Provider:
    case ErrorCategory.Batch:
      return 502;
    case ErrorCategory.Workflow:
    case ErrorCategory.Storage:
    case ErrorCategory.Index:
    case ErrorCategory.Rendering:
    case ErrorCategory.Publication:
    case ErrorCategory.Internal:
      return 500;
  }
}

export function sessionForRequest(
  request: FastifyRequest,
  sessions: SessionStore<AuthSession>,
): AuthSession | undefined {
  const id = request.cookies[SESSION_COOKIE_NAME];
  return id ? sessions.get(id) : undefined;
}

function clearSessionCookie(reply: FastifyReply): void {
  reply.clearCookie(SESSION_COOKIE_NAME, COOKIE_OPTIONS);
}

export function registerAuthRoutes(
  app: FastifyInstance,
  options: {
    readonly auth: PortalAuthController;
    readonly sessions: SessionStore<AuthSession>;
  },
): void {
  const { auth, sessions } = options;
  app.register(cookie);

  app.addHook('preHandler', async (request, reply) => {
    const unsafe = ['DELETE', 'PATCH', 'POST', 'PUT'].includes(request.method);
    if (!unsafe || !request.url.startsWith('/api/')) return;
    const session = sessionForRequest(request, sessions);
    if (!session) {
      const requestCorrelationId = correlationId();
      await reply.code(401).send({
        error: {
          category: ErrorCategory.Authentication,
          code: 'SESSION_REQUIRED',
          correlationId: requestCorrelationId,
          message: 'Authentication is required',
        },
      });
      return;
    }
    const csrfHeader = request.headers['x-csrf-token'];
    const csrf = Array.isArray(csrfHeader) ? csrfHeader[0] : csrfHeader;
    if (!csrf || !secureStringEqual(csrf, session.csrfToken)) {
      const requestCorrelationId = correlationId();
      await reply.code(403).send({
        error: {
          category: ErrorCategory.Authorization,
          code: 'CSRF_TOKEN_INVALID',
          correlationId: requestCorrelationId,
          message: 'The CSRF token is missing or invalid',
        },
      });
    }
  });

  app.get('/api/auth/providers', async () => ({
    password: true,
    providers: auth.providers,
  }));

  app.get<{ Querystring: { provider?: string } }>(
    '/api/auth/login',
    async (request, reply) => {
      const result = await auth.createLogin(request.query.provider);
      reply.setCookie(
        TRANSACTION_COOKIE_NAME,
        result.transactionId,
        COOKIE_OPTIONS,
      );
      return reply
        .code(302)
        .header('cache-control', 'no-store')
        .header('location', result.authorizationUrl)
        .send();
    },
  );

  app.get('/api/auth/callback', async (request, reply) => {
    const transactionId = request.cookies[TRANSACTION_COOKIE_NAME];
    reply.clearCookie(TRANSACTION_COOKIE_NAME, COOKIE_OPTIONS);
    if (!transactionId) {
      const query = new URLSearchParams({
        error: 'authentication',
        correlationId: correlationId(),
      });
      return reply
        .code(302)
        .header('cache-control', 'no-store')
        .header('location', `/sign-in?${query.toString()}`)
        .send();
    }
    try {
      const session = await auth.completeLogin(transactionId, request.url);
      const sessionId = opaqueToken();
      sessions.set(sessionId, session, session.expiresAt);
      reply.setCookie(SESSION_COOKIE_NAME, sessionId, COOKIE_OPTIONS);
      return reply
        .code(302)
        .header('cache-control', 'no-store')
        .header('location', '/')
        .send();
    } catch (error) {
      const normalized =
        error instanceof AppError
          ? error
          : new AppError({
              category: ErrorCategory.Internal,
              cause: error,
              code: 'OIDC_CALLBACK_FAILED',
              correlationId: correlationId(),
              message: 'OIDC callback processing failed',
            });
      const workspaceError = [
        'PERSONAL_WORKSPACE_AMBIGUOUS',
        'PERSONAL_WORKSPACE_NOT_FOUND',
        'WORKSPACE_CLAIMS_CONFLICT',
      ].includes(normalized.code ?? '');
      const query = new URLSearchParams({
        error: workspaceError ? 'workspace' : 'authentication',
        correlationId: normalized.correlationId,
      });
      return reply
        .code(302)
        .header('cache-control', 'no-store')
        .header('location', `/sign-in?${query.toString()}`)
        .send();
    }
  });

  app.get('/api/auth/session', async (request, reply) => {
    const session = sessionForRequest(request, sessions);
    if (!session) {
      clearSessionCookie(reply);
      return reply.code(401).send({ authenticated: false });
    }
    return {
      authenticated: true,
      csrfToken: session.csrfToken,
      user: {
        displayName: session.identity.displayName,
        username: session.identity.username,
      },
      workspace: { id: session.identity.workspaceId },
    };
  });

  app.post('/api/auth/logout', async (request, reply) => {
    const sessionId = request.cookies[SESSION_COOKIE_NAME];
    const session = sessionId ? sessions.get(sessionId) : undefined;
    if (!sessionId || !session) {
      clearSessionCookie(reply);
      const requestCorrelationId = correlationId();
      return reply.code(401).send({
        error: {
          category: ErrorCategory.Authentication,
          code: 'SESSION_REQUIRED',
          correlationId: requestCorrelationId,
          message: 'Authentication is required',
        },
      });
    }
    sessions.delete(sessionId);
    clearSessionCookie(reply);
    let continueUrl = '/sign-in?logged_out=1';
    try {
      continueUrl = await auth.createLogout(session);
    } catch {
      // Local logout must remain effective even if OIDC discovery is temporarily unavailable.
    }
    return { continueUrl };
  });

  app.get<{ Querystring: { token?: string } }>(
    '/api/auth/logout/continue',
    async (request, reply) => {
      const target = request.query.token
        ? auth.continueLogout?.(request.query.token)
        : undefined;
      return reply
        .code(302)
        .header('cache-control', 'no-store')
        .header('location', target ?? '/sign-in?logged_out=1')
        .send();
    },
  );

  app.setErrorHandler((error, _request, reply) => {
    const normalized =
      error instanceof AppError
        ? error
        : new AppError({
            category: ErrorCategory.Internal,
            cause: error,
            code: 'INTERNAL_ERROR',
            correlationId: correlationId(),
            message: 'An internal error occurred',
          });
    void reply.code(statusFor(normalized)).send({
      error: {
        category: normalized.category,
        code: normalized.code ?? 'UNKNOWN_ERROR',
        correlationId: normalized.correlationId,
        message:
          normalized.category === ErrorCategory.Authentication
            ? 'Authentication could not be completed'
            : normalized.message,
      },
    });
  });
}

import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { App } from './App';

function response(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    headers: { 'content-type': 'application/json' },
    status,
  });
}

const session = {
  authenticated: true,
  csrfToken: 'csrf-token-1',
  user: { displayName: 'Ada Lovelace', username: 'ada' },
  workspace: { id: 'workspace-1' },
};

const baseRun = {
  audit: [],
  createdAt: '2026-08-08T11:00:00.000Z',
  id: 'run-1',
  projectId: 'project-1',
  projectName: 'Compiler Wiki',
  publishedWikiVersionId: 'wiki-v7',
  revision: 1,
  updatedAt: '2026-08-08T11:30:00.000Z',
  workspaceId: 'workspace-1',
};

describe('Story S13 FR-RUN-04/05; RUN-017/018/019/021: cancellation UI', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
    window.history.replaceState({}, '', '/');
  });

  it('cancels a QUEUED run immediately from the Astryx run table', async () => {
    window.history.replaceState({}, '', '/runs');
    const fetchMock = vi
      .fn()
      .mockImplementation(
        (input: string | URL | Request, init?: RequestInit) => {
          const url = input.toString();
          if (url.endsWith('/api/auth/session'))
            return Promise.resolve(response(session));
          if (url.endsWith('/api/runs') && !init?.method)
            return Promise.resolve(
              response({ runs: [{ ...baseRun, state: 'QUEUED' }] }),
            );
          if (
            url.endsWith('/api/runs/run-1/cancellation') &&
            init?.method === 'POST'
          )
            return Promise.resolve(
              response({ run: { ...baseRun, state: 'CANCELLED' } }),
            );
          return Promise.reject(new Error(`Unexpected fetch: ${url}`));
        },
      );
    vi.stubGlobal('fetch', fetchMock);
    render(<App />);

    expect(await screen.findByText('Queued')).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel run run-1' }));
    expect(screen.getByRole('alertdialog')).toBeDefined();
    fireEvent.click(
      screen.getByRole('button', { name: 'Confirm cancellation' }),
    );

    expect(await screen.findByText('Cancelled')).toBeDefined();
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/runs/run-1/cancellation',
      expect.objectContaining({
        headers: { 'x-csrf-token': 'csrf-token-1' },
        method: 'POST',
      }),
    );
  });

  it('distinguishes a running cancellation request and explains provider billing', async () => {
    window.history.replaceState({}, '', '/runs/run-1');
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockImplementation(
          (input: string | URL | Request, init?: RequestInit) => {
            const url = input.toString();
            if (url.endsWith('/api/auth/session'))
              return Promise.resolve(response(session));
            if (url.endsWith('/api/runs/run-1') && !init?.method)
              return Promise.resolve(
                response({ run: { ...baseRun, state: 'RUNNING' } }),
              );
            if (
              url.endsWith('/api/runs/run-1/cancellation') &&
              init?.method === 'POST'
            )
              return Promise.resolve(
                response({ run: { ...baseRun, state: 'CANCELLING' } }, 202),
              );
            return Promise.reject(new Error(`Unexpected fetch: ${url}`));
          },
        ),
    );
    render(<App />);

    fireEvent.click(
      await screen.findByRole('button', { name: 'Cancel run run-1' }),
    );
    fireEvent.click(
      screen.getByRole('button', { name: 'Confirm cancellation' }),
    );

    expect(await screen.findByText('Cancellation requested')).toBeDefined();
    expect(
      screen.getByText(/provider work already completed may still be billed/i),
    ).toBeDefined();
  });

  it('shows and confirms discard for a cancelled run incomplete draft', async () => {
    window.history.replaceState({}, '', '/runs/run-1');
    const cancelled = {
      ...baseRun,
      draft: {
        artifactCount: 2,
        completedStages: ['inventory', 'plan'],
        createdAt: '2026-08-08T11:10:00.000Z',
        id: 'draft-1',
        state: 'INCOMPLETE',
      },
      state: 'CANCELLED',
    };
    const fetchMock = vi
      .fn()
      .mockImplementation(
        (input: string | URL | Request, init?: RequestInit) => {
          const url = input.toString();
          if (url.endsWith('/api/auth/session'))
            return Promise.resolve(response(session));
          if (url.endsWith('/api/runs/run-1') && !init?.method)
            return Promise.resolve(response({ run: cancelled }));
          if (
            url.endsWith('/api/runs/run-1/draft') &&
            init?.method === 'DELETE'
          )
            return Promise.resolve(
              response({
                run: {
                  ...cancelled,
                  draft: {
                    ...cancelled.draft,
                    artifactCount: 0,
                    state: 'DISCARDED',
                  },
                },
              }),
            );
          return Promise.reject(new Error(`Unexpected fetch: ${url}`));
        },
      );
    vi.stubGlobal('fetch', fetchMock);
    render(<App />);

    expect(await screen.findByText('Incomplete draft')).toBeDefined();
    expect(screen.getByText('2 retained artifacts')).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Discard draft' }));
    fireEvent.click(
      screen.getByRole('button', { name: 'Confirm draft discard' }),
    );

    await waitFor(() =>
      expect(screen.queryByText('Incomplete draft')).toBeNull(),
    );
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/runs/run-1/draft',
      expect.objectContaining({
        headers: { 'x-csrf-token': 'csrf-token-1' },
        method: 'DELETE',
      }),
    );
  });
});

describe('Story S14 FR-RUN-06/10; RUN-022/024; ERR-001; PRJ-033: failure UI', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
    window.history.replaceState({}, '', '/');
  });

  it('shows category, blocker, correlation ID, next step, and retries the failed run', async () => {
    window.history.replaceState({}, '', '/runs/run-failed');
    const failed = {
      ...baseRun,
      failedStage: 'generate',
      failure: {
        actionRequired: {
          blocker: 'expired_credential',
          readiness: 'MODEL_ACTION_REQUIRED',
        },
        category: 'authentication',
        code: 'CREDENTIAL_EXPIRED',
        correlationId: 'corr-expired-credential',
        failedStage: 'generate',
        message: 'The configured model credential has expired.',
        nextStep: 'Reconnect the model credential, then retry this run.',
        retryable: false,
      },
      id: 'run-failed',
      stage: 'generate',
      state: 'FAILED',
    };
    const succeededRetry = {
      ...baseRun,
      id: 'run-retry-1',
      retry: {
        invalidatedByConfigChange: false,
        ofRunId: 'run-failed',
        reusedStages: ['acquire', 'analyze'],
        startStage: 'generate',
      },
      stage: 'generate',
      state: 'SUCCEEDED',
    };
    const fetchMock = vi
      .fn()
      .mockImplementation(
        (input: string | URL | Request, init?: RequestInit) => {
          const url = input.toString();
          if (url.endsWith('/api/auth/session'))
            return Promise.resolve(response(session));
          if (url.endsWith('/api/runs/run-failed') && !init?.method)
            return Promise.resolve(response({ run: failed }));
          if (url.endsWith('/api/runs/run-retry-1') && !init?.method)
            return Promise.resolve(response({ run: succeededRetry }));
          if (
            url.endsWith('/api/runs/run-failed/retries') &&
            init?.method === 'POST'
          )
            return Promise.resolve(response({ run: succeededRetry }, 202));
          return Promise.reject(new Error(`Unexpected fetch: ${url}`));
        },
      );
    vi.stubGlobal('fetch', fetchMock);
    render(<App />);

    expect(await screen.findByText('Expired credential')).toBeDefined();
    expect(screen.getByText('Category: Authentication')).toBeDefined();
    expect(
      screen.getByText('Correlation ID: corr-expired-credential'),
    ).toBeDefined();
    expect(
      screen.getByText(
        'Next step: Reconnect the model credential, then retry this run.',
      ),
    ).toBeDefined();

    fireEvent.click(
      screen.getByRole('button', { name: 'Retry run run-failed' }),
    );

    expect(await screen.findByText('Succeeded')).toBeDefined();
    expect(await screen.findByText('Run run-retry-1')).toBeDefined();
    expect(window.location.pathname).toBe('/runs/run-retry-1');
    expect(fetchMock).toHaveBeenCalledWith('/api/runs/run-failed/retries', {
      headers: { 'x-csrf-token': 'csrf-token-1' },
      method: 'POST',
    });
  });

  it('shows actionable failure details in the failed-runs table surface', async () => {
    window.history.replaceState({}, '', '/runs');
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation((input: string | URL | Request) => {
        const url = input.toString();
        if (url.endsWith('/api/auth/session'))
          return Promise.resolve(response(session));
        if (url.endsWith('/api/runs'))
          return Promise.resolve(
            response({
              runs: [
                {
                  ...baseRun,
                  failure: {
                    category: 'provider',
                    code: 'PROVIDER_OUTAGE',
                    correlationId: 'corr-provider-outage',
                    failedStage: 'generate',
                    message: 'The model provider is temporarily unavailable.',
                    nextStep: 'Retry this run after the provider recovers.',
                    retryable: true,
                  },
                  state: 'FAILED',
                },
              ],
            }),
          );
        return Promise.reject(new Error(`Unexpected fetch: ${url}`));
      }),
    );
    render(<App />);

    expect(await screen.findByText('Category: Provider')).toBeDefined();
    expect(
      screen.getByText('Correlation ID: corr-provider-outage'),
    ).toBeDefined();
    expect(
      screen.getByText(
        'Next step: Retry this run after the provider recovers.',
      ),
    ).toBeDefined();
  });
});

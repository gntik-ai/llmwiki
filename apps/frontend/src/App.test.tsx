import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { App } from './App';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    headers: { 'content-type': 'application/json' },
    status,
  });
}

describe('Story S2 FR-AUTH-01/03/07/11: portal authentication', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    window.history.replaceState({}, '', '/');
    document.documentElement.removeAttribute('data-theme');
  });

  it('renders password and only the social providers supplied by the realm config', async () => {
    window.history.replaceState({}, '', '/sign-in');
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        jsonResponse({
          password: true,
          providers: [
            { alias: 'google', displayName: 'Google' },
            { alias: 'gitlab', displayName: 'GitLab' },
          ],
        }),
      ),
    );

    render(<App />);

    expect(
      await screen.findByRole('button', {
        name: 'Sign in with username or password',
      }),
    ).toBeDefined();
    expect(
      screen.getByRole('button', { name: 'Continue with Google' }),
    ).toBeDefined();
    expect(
      screen.getByRole('button', { name: 'Continue with GitLab' }),
    ).toBeDefined();
    expect(
      screen.queryByRole('button', { name: 'Continue with GitHub' }),
    ).toBeNull();
  });

  it('guards a protected route when no session exists', async () => {
    window.history.replaceState({}, '', '/projects');
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation((input: string | URL | Request) => {
        const url = input.toString();
        if (url.endsWith('/api/auth/session')) {
          return Promise.resolve(jsonResponse({ authenticated: false }, 401));
        }
        return Promise.resolve(jsonResponse({ password: true, providers: [] }));
      }),
    );

    render(<App />);

    expect(
      await screen.findByRole('button', {
        name: 'Sign in with username or password',
      }),
    ).toBeDefined();
    expect(window.location.pathname).toBe('/sign-in');
  });

  it('shows an actionable error when the verified identity has no workspace', async () => {
    window.history.replaceState(
      {},
      '',
      '/sign-in?error=workspace&correlationId=corr-workspace-missing',
    );
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValue(jsonResponse({ password: true, providers: [] })),
    );

    render(<App />);

    expect(
      await screen.findByText(
        'No personal workspace is assigned to this identity. Contact an administrator.',
      ),
    ).toBeDefined();
    expect(screen.getByText('Reference: corr-workspace-missing')).toBeDefined();
  });

  it('shows the authenticated identity/workspace and sends CSRF on logout', async () => {
    const navigate = vi.fn();
    const fetchMock = vi
      .fn()
      .mockImplementation(
        (input: string | URL | Request, init?: RequestInit) => {
          const url = input.toString();
          if (url.endsWith('/api/auth/session')) {
            return Promise.resolve(
              jsonResponse({
                authenticated: true,
                csrfToken: 'csrf-token-1',
                user: { displayName: 'Ada Lovelace', username: 'ada' },
                workspace: { id: 'workspace-1' },
              }),
            );
          }
          if (url.endsWith('/api/auth/logout') && init?.method === 'POST') {
            return Promise.resolve(
              jsonResponse({
                continueUrl: '/api/auth/logout/continue?token=logout-1',
              }),
            );
          }
          return Promise.reject(new Error(`Unexpected fetch: ${url}`));
        },
      );
    vi.stubGlobal('fetch', fetchMock);

    render(<App navigate={navigate} />);

    expect(await screen.findByText('Ada Lovelace · workspace-1')).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith('/api/auth/logout', {
        headers: { 'x-csrf-token': 'csrf-token-1' },
        method: 'POST',
      });
      expect(navigate).toHaveBeenCalledWith(
        '/api/auth/logout/continue?token=logout-1',
      );
    });
  });

  it('retains the Astryx dark-mode control in the authenticated shell', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        jsonResponse({
          authenticated: true,
          csrfToken: 'csrf-token-1',
          user: { displayName: 'Ada Lovelace', username: 'ada' },
          workspace: { id: 'workspace-1' },
        }),
      ),
    );
    render(<App />);

    fireEvent.click(
      await screen.findByRole('button', { name: 'Use dark mode' }),
    );

    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(
      screen.getByRole('button', { name: 'Use light mode' }),
    ).toBeDefined();
  });
});

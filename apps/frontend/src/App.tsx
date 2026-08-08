import { AppShell } from '@astryxdesign/core/AppShell';
import { Button } from '@astryxdesign/core/Button';
import { Card } from '@astryxdesign/core/Card';
import { Center } from '@astryxdesign/core/Center';
import { Divider } from '@astryxdesign/core/Divider';
import { Heading } from '@astryxdesign/core/Heading';
import { HStack, VStack } from '@astryxdesign/core/Layout';
import { Text } from '@astryxdesign/core/Text';
import { TopNav, TopNavHeading } from '@astryxdesign/core/TopNav';
import { Theme } from '@astryxdesign/core/theme';
import { neutralTheme } from '@astryxdesign/theme-neutral/built';
import { useEffect, useState } from 'react';

import { RunRoutes } from './RunPages';

interface SocialProvider {
  readonly alias: string;
  readonly displayName: string;
}

interface ProviderResponse {
  readonly password: boolean;
  readonly providers: readonly SocialProvider[];
}

export interface AuthenticatedSession {
  readonly authenticated: true;
  readonly csrfToken: string;
  readonly user: {
    readonly displayName: string;
    readonly username: string;
  };
  readonly workspace: { readonly id: string };
}

type SessionState =
  | { readonly kind: 'loading' }
  | { readonly kind: 'authenticated'; readonly session: AuthenticatedSession }
  | { readonly kind: 'guest' };

function browserNavigate(url: string): void {
  window.location.assign(url);
}

function SignInPage(options: { readonly navigate: (url: string) => void }) {
  const [providerState, setProviderState] = useState<
    | { readonly kind: 'loading' }
    | { readonly kind: 'ready'; readonly value: ProviderResponse }
    | { readonly kind: 'error' }
  >({ kind: 'loading' });

  useEffect(() => {
    const controller = new AbortController();
    void fetch('/api/auth/providers', { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error('Provider discovery failed');
        return (await response.json()) as ProviderResponse;
      })
      .then((value) => setProviderState({ kind: 'ready', value }))
      .catch((error: unknown) => {
        if (!(error instanceof DOMException && error.name === 'AbortError'))
          setProviderState({ kind: 'error' });
      });
    return () => controller.abort();
  }, []);

  const query = new URLSearchParams(window.location.search);
  const errorCode = query.get('error');
  const correlationId = query.get('correlationId');

  return (
    <Center axis="both" minHeight="100vh" padding={6}>
      <Card padding={8} width="100%" maxWidth={420} elevation="low">
        <VStack gap={4} hAlign="stretch">
          <VStack gap={1} hAlign="center">
            <Heading level={1}>Welcome to LLM Code Wiki</Heading>
            <Text type="body" color="secondary" size="sm" justify="center">
              Sign in through your workspace&apos;s Keycloak realm. Your
              password is entered only on the identity provider&apos;s page.
            </Text>
          </VStack>

          {errorCode && (
            <div role="alert">
              <VStack gap={1}>
                <Text type="supporting">
                  {errorCode === 'workspace'
                    ? 'No personal workspace is assigned to this identity. Contact an administrator.'
                    : 'Authentication could not be completed. Check your credentials and try again.'}
                </Text>
                {correlationId && (
                  <Text type="supporting" color="secondary">
                    Reference: {correlationId}
                  </Text>
                )}
              </VStack>
            </div>
          )}

          {providerState.kind === 'loading' && (
            <Text type="supporting" color="secondary" justify="center">
              Loading sign-in methods…
            </Text>
          )}
          {providerState.kind === 'error' && (
            <div role="alert">
              <Text type="supporting">
                Sign-in methods are temporarily unavailable. Try again shortly.
              </Text>
            </div>
          )}
          {providerState.kind === 'ready' && (
            <VStack gap={3} hAlign="stretch">
              {providerState.value.password && (
                <Button
                  label="Sign in with username or password"
                  variant="primary"
                  size="lg"
                  width="100%"
                  onClick={() => options.navigate('/api/auth/login')}
                />
              )}
              {providerState.value.providers.length > 0 && (
                <Divider label="Or continue with" />
              )}
              {providerState.value.providers.map((provider) => (
                <Button
                  key={provider.alias}
                  label={`Continue with ${provider.displayName}`}
                  variant="secondary"
                  size="lg"
                  width="100%"
                  onClick={() =>
                    options.navigate(
                      `/api/auth/login?provider=${encodeURIComponent(provider.alias)}`,
                    )
                  }
                />
              ))}
            </VStack>
          )}

          <Text type="supporting" color="secondary" justify="center">
            Access is limited to identities with a personal workspace binding.
          </Text>
        </VStack>
      </Card>
    </Center>
  );
}

function LegalPage() {
  return (
    <Center axis="both" minHeight="100vh" padding={6}>
      <VStack gap={2} hAlign="center">
        <Heading level={1}>Legal</Heading>
        <Text type="body" color="secondary">
          Legal notices will be published here.
        </Text>
      </VStack>
    </Center>
  );
}

function AuthenticatedShell(options: {
  readonly mode: 'dark' | 'light';
  readonly navigate: (url: string) => void;
  readonly navigateWithinApp: (path: string) => void;
  readonly onToggleMode: () => void;
  readonly path: string;
  readonly session: AuthenticatedSession;
}) {
  const { mode, onToggleMode, path, session } = options;

  const signOut = async () => {
    const response = await fetch('/api/auth/logout', {
      headers: { 'x-csrf-token': session.csrfToken },
      method: 'POST',
    });
    if (!response.ok) throw new Error('Sign out failed');
    const result = (await response.json()) as { readonly continueUrl: string };
    options.navigate(result.continueUrl);
  };

  return (
    <AppShell
      children={
        <RunRoutes
          navigate={options.navigateWithinApp}
          path={path}
          session={session}
        />
      }
      height="fill"
      mobileNav={false}
      topNav={
        <TopNav
          label="Primary"
          heading={<TopNavHeading heading="LLM Code Wiki" />}
          endContent={
            <HStack gap={2} vAlign="center">
              <Text type="supporting">
                {session.user.displayName} · {session.workspace.id}
              </Text>
              <Button
                label={mode === 'dark' ? 'Use light mode' : 'Use dark mode'}
                size="sm"
                variant="ghost"
                onClick={onToggleMode}
              />
              <Button
                label="Sign out"
                size="sm"
                variant="ghost"
                clickAction={signOut}
              />
            </HStack>
          }
        />
      }
      variant="section"
    />
  );
}

export function App(
  options: {
    readonly navigate?: (url: string) => void;
  } = {},
) {
  const [mode, setMode] = useState<'light' | 'dark'>('light');
  const [path, setPath] = useState(window.location.pathname);
  const [sessionState, setSessionState] = useState<SessionState>({
    kind: 'loading',
  });
  const isPublic =
    path === '/sign-in' || path === '/legal' || path.startsWith('/legal/');

  useEffect(() => {
    const onPopState = () => setPath(window.location.pathname);
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  useEffect(() => {
    if (isPublic) return;
    const controller = new AbortController();
    void fetch('/api/auth/session', { signal: controller.signal })
      .then(async (response) => {
        if (response.status === 401) return undefined;
        if (!response.ok) throw new Error('Session check failed');
        return (await response.json()) as AuthenticatedSession;
      })
      .then((session) => {
        if (session) {
          setSessionState({ kind: 'authenticated', session });
          return;
        }
        window.history.replaceState({}, '', '/sign-in');
        setPath('/sign-in');
        setSessionState({ kind: 'guest' });
      })
      .catch((error: unknown) => {
        if (!(error instanceof DOMException && error.name === 'AbortError')) {
          window.history.replaceState({}, '', '/sign-in');
          setPath('/sign-in');
          setSessionState({ kind: 'guest' });
        }
      });
    return () => controller.abort();
  }, [isPublic]);

  let content;
  const navigate = options.navigate ?? browserNavigate;
  const navigateWithinApp = (target: string) => {
    window.history.pushState({}, '', target);
    setPath(target);
  };
  if (path === '/sign-in') content = <SignInPage navigate={navigate} />;
  else if (path === '/legal' || path.startsWith('/legal/'))
    content = <LegalPage />;
  else if (sessionState.kind === 'authenticated') {
    content = (
      <AuthenticatedShell
        mode={mode}
        navigate={navigate}
        navigateWithinApp={navigateWithinApp}
        onToggleMode={() => setMode(mode === 'dark' ? 'light' : 'dark')}
        path={path}
        session={sessionState.session}
      />
    );
  } else {
    content = (
      <Center axis="both" minHeight="100vh">
        <Text type="supporting" color="secondary">
          Checking your session…
        </Text>
      </Center>
    );
  }

  return (
    <Theme theme={neutralTheme} mode={mode}>
      {content}
    </Theme>
  );
}

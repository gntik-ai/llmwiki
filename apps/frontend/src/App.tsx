import { AppShell } from '@astryxdesign/core/AppShell';
import { Button } from '@astryxdesign/core/Button';
import { TopNav, TopNavHeading } from '@astryxdesign/core/TopNav';
import { Theme } from '@astryxdesign/core/theme';
import { neutralTheme } from '@astryxdesign/theme-neutral/built';
import { useState } from 'react';

export function App() {
  const [mode, setMode] = useState<'light' | 'dark'>('light');
  const isDark = mode === 'dark';

  return (
    <Theme theme={neutralTheme} mode={mode}>
      <AppShell
        children={null}
        height="fill"
        mobileNav={false}
        topNav={
          <TopNav
            label="Primary"
            heading={<TopNavHeading heading="LLM Code Wiki" />}
            endContent={
              <Button
                label={isDark ? 'Use light mode' : 'Use dark mode'}
                size="sm"
                variant="ghost"
                onClick={() => setMode(isDark ? 'light' : 'dark')}
              />
            }
          />
        }
        variant="section"
      />
    </Theme>
  );
}

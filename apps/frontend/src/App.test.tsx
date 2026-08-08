import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { App } from './App';

describe('Story S0: Astryx application shell', () => {
  afterEach(() => {
    document.documentElement.removeAttribute('data-theme');
  });

  it('renders the portal navigation and an empty content area', () => {
    render(<App />);

    expect(screen.getByRole('navigation', { name: 'Primary' })).toBeDefined();
    expect(screen.getByRole('main').children).toHaveLength(0);
  });

  it('toggles dark mode for the themed document', () => {
    render(<App />);

    fireEvent.click(screen.getByRole('button', { name: 'Use dark mode' }));

    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(
      screen.getByRole('button', { name: 'Use light mode' }),
    ).toBeDefined();
  });
});

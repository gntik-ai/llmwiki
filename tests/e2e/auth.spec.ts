import { expect, test } from '@playwright/test';

interface ExpectedProvider {
  readonly alias: string;
  readonly displayName: string;
}

const requiredEnvironment = [
  'E2E_BASE_URL',
  'E2E_USERNAME',
  'E2E_PASSWORD',
  'E2E_EXPECTED_IDPS_JSON',
] as const;
const liveEnvironmentAvailable = requiredEnvironment.every((name) =>
  Boolean(process.env[name]),
);

function expectedProviders(): readonly ExpectedProvider[] {
  return JSON.parse(
    process.env.E2E_EXPECTED_IDPS_JSON ?? '[]',
  ) as ExpectedProvider[];
}

test.describe('Story S2 live Keycloak acceptance', () => {
  test.skip(
    !liveEnvironmentAvailable,
    `Real-cluster test requires ${requiredEnvironment.join(', ')}`,
  );

  test('AUTH-001: password login succeeds and AUTH-010 logout ends the session', async ({
    page,
  }) => {
    await page.goto('/sign-in');
    await page
      .getByRole('button', { name: 'Sign in with username or password' })
      .click();

    await page.locator('#username').fill(process.env.E2E_USERNAME ?? '');
    await page.locator('#password').fill(process.env.E2E_PASSWORD ?? '');
    await page.locator('#kc-login').click();

    await expect(
      page.getByRole('navigation', { name: 'Primary' }),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible();
    await page.getByRole('button', { name: 'Sign out' }).click();
    await expect(page).toHaveURL(/\/sign-in\?logged_out=1$/);
    await page.goto('/');
    await expect(page).toHaveURL(/\/sign-in$/);
  });

  test('AUTH-001: wrong password returns a generic non-enumerating error', async ({
    page,
  }) => {
    await page.goto('/sign-in');
    await page
      .getByRole('button', { name: 'Sign in with username or password' })
      .click();

    const username = process.env.E2E_USERNAME ?? '';
    await page.locator('#username').fill(username);
    await page.locator('#password').fill(`wrong-${crypto.randomUUID()}`);
    await page.locator('#kc-login').click();

    const feedback = page.locator(
      '#input-error, .kc-feedback-text, [role="alert"]',
    );
    await expect(feedback.first()).toContainText(
      /invalid username or password/i,
    );
    await expect(feedback.first()).not.toContainText(username);
  });

  test('AUTH-005/AUTH-006: every and only configured social IdP renders', async ({
    page,
  }) => {
    await page.goto('/sign-in');
    const expected = expectedProviders();
    for (const provider of expected) {
      await expect(
        page.getByRole('button', {
          name: `Continue with ${provider.displayName}`,
        }),
      ).toBeVisible();
    }
    await expect(
      page.getByRole('button', { name: /^Continue with / }),
    ).toHaveCount(expected.length);
  });
});

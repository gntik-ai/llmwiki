import { expect, test } from '@playwright/test';

const requiredEnvironment = [
  'E2E_BASE_URL',
  'E2E_M2_STORAGE_STATE',
  'E2E_S14_FAILED_RUN_ID',
  'E2E_S14_FAILURE_CATEGORY',
  'E2E_S14_CORRELATION_ID',
] as const;
const liveEnvironmentAvailable = requiredEnvironment.every((name) =>
  Boolean(process.env[name]),
);

test.describe('Story S14 live retry acceptance', () => {
  test.skip(
    !liveEnvironmentAvailable,
    `Real-cluster test requires ${requiredEnvironment.join(', ')}`,
  );
  test.use({ storageState: process.env.E2E_M2_STORAGE_STATE });

  test('FR-RUN-06/10; RUN-022; ERR-001: failed run is actionable and checkpoint retry succeeds', async ({
    page,
  }) => {
    test.setTimeout(150_000);
    const runId = process.env.E2E_S14_FAILED_RUN_ID ?? '';
    await page.goto(`/runs/${encodeURIComponent(runId)}`);

    await expect(page.getByText('Run failed')).toBeVisible();
    await expect(
      page.getByText(
        `Category: ${process.env.E2E_S14_FAILURE_CATEGORY ?? ''}`,
        { exact: true },
      ),
    ).toBeVisible();
    await expect(
      page.getByText(
        `Correlation ID: ${process.env.E2E_S14_CORRELATION_ID ?? ''}`,
        { exact: true },
      ),
    ).toBeVisible();
    await expect(page.getByText(/^Next step:/)).toBeVisible();

    await page.getByRole('button', { name: `Retry run ${runId}` }).click();
    await expect(page).not.toHaveURL(
      new RegExp(`/runs/${encodeURIComponent(runId)}$`),
      { timeout: 30_000 },
    );
    await expect(page.getByText(/^(Succeeded|Run failed)$/)).toBeVisible({
      timeout: 120_000,
    });
    await expect(page.getByText('Succeeded')).toBeVisible();
    await expect(
      page.getByText(/Reused checkpoints: acquire, analyze/i),
    ).toBeVisible();
  });
});

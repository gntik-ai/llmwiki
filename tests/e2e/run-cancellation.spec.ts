import { expect, test } from '@playwright/test';

const requiredEnvironment = [
  'E2E_BASE_URL',
  'E2E_M2_STORAGE_STATE',
  'E2E_M2_QUEUED_RUN_ID',
  'E2E_M2_RUNNING_RUN_ID',
  'E2E_M2_PUBLISHED_VERSION_ID',
] as const;
const liveEnvironmentAvailable = requiredEnvironment.every((name) =>
  Boolean(process.env[name]),
);

test.describe('Story S13 live M2 cancellation acceptance', () => {
  test.skip(
    !liveEnvironmentAvailable,
    `Real-cluster test requires ${requiredEnvironment.join(', ')}`,
  );
  test.use({ storageState: process.env.E2E_M2_STORAGE_STATE });

  test('AC-005 / RUN-017: queued cancellation is immediate and audited', async ({
    page,
  }) => {
    const runId = process.env.E2E_M2_QUEUED_RUN_ID ?? '';
    await page.goto('/runs');
    const row = page.getByRole('row').filter({ hasText: runId });

    await expect(row).toContainText('Queued');
    await row.getByRole('button', { name: `Cancel run ${runId}` }).click();
    await page.getByRole('button', { name: 'Confirm cancellation' }).click();
    await expect(row).toContainText('Cancelled');
    await row.getByRole('button', { name: `View run ${runId}` }).click();

    await expect(
      page.getByText('Cancellation requested').first(),
    ).toBeVisible();
    await expect(
      page.getByText('Cancellation completed', { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByText(process.env.E2E_M2_PUBLISHED_VERSION_ID ?? ''),
    ).toBeVisible();
  });

  test('AC-006 / RUN-018…021: running cancellation is graceful, preserves publication, and retains a discardable draft', async ({
    page,
  }) => {
    const runId = process.env.E2E_M2_RUNNING_RUN_ID ?? '';
    const publishedVersion = process.env.E2E_M2_PUBLISHED_VERSION_ID ?? '';
    await page.goto(`/runs/${encodeURIComponent(runId)}`);
    await expect(page.getByText(publishedVersion)).toBeVisible();

    await page.getByRole('button', { name: `Cancel run ${runId}` }).click();
    await page.getByRole('button', { name: 'Confirm cancellation' }).click();
    await expect(
      page.getByText('Cancellation requested').first(),
    ).toBeVisible();
    await expect(
      page.getByText(/provider work already completed may still be billed/i),
    ).toBeVisible();
    await expect(page.getByText('Cancelled')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText(publishedVersion)).toBeVisible();
    await expect(page.getByText('Incomplete draft')).toBeVisible();

    await page.getByRole('button', { name: 'Discard draft' }).click();
    await page.getByRole('button', { name: 'Confirm draft discard' }).click();
    await expect(page.getByText('Incomplete draft')).toBeHidden();
    await expect(page.getByText(publishedVersion)).toBeVisible();
  });
});

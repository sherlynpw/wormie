import { test, expect } from './fixtures';

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('wb.tour.complete', '1');
    localStorage.setItem('wb.hints.v2', JSON.stringify({ dismissed: [], allOff: true }));
  });
});

test('the Workflow button opens a chart whose steps link to their pages', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto('/');
  await page.getByRole('link', { name: 'Analysis workflow' }).click({ timeout: 120_000 });
  await expect(page).toHaveURL(/\/workflow$/);

  const steps = page.getByTestId('workflow-step');
  await expect(steps).toHaveCount(14);
  await expect(page.locator('svg path[marker-end]')).toHaveCount(19);

  await steps.filter({ hasText: 'Contrast comparison' }).click();
  await expect(page).toHaveURL(/\/de\/diff$/);
});

test('on a phone the arrows give way to Next links', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/workflow');
  await expect(page.getByRole('heading', { name: 'Analysis workflow' })).toBeVisible({
    timeout: 120_000,
  });
  await expect(page.locator('svg path[marker-end]')).toHaveCount(0);
  await expect(page.getByText('Next:').first()).toBeVisible();
});

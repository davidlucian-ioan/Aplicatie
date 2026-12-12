'use strict';

const { test, expect } = require('@playwright/test');

test('language selector switches the complete UI between Romanian and English', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/index-server.html');
  await expect(page.locator('html')).toHaveAttribute('lang', 'ro-RO');
  const language = page.locator('#collectorLanguage');
  await expect(language).toHaveValue('ro');
  await expect(page.locator('#entities .page-intro h2')).toHaveText('Entități');

  await language.selectOption('en');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.locator('#entities .page-intro h2')).toHaveText('Entities');
  await expect(page.locator('#appSidebar nav')).toHaveAttribute('aria-label', 'Collector sections');
  await expect(page.getByRole('button', { name: 'Open menu' })).toBeVisible();

  await page.reload();
  await expect(page.locator('#collectorLanguage')).toHaveValue('en');
  await expect(page.locator('#entities .page-intro h2')).toHaveText('Entities');

  await page.locator('#collectorLanguage').selectOption('ro');
  await expect(page.locator('html')).toHaveAttribute('lang', 'ro-RO');
  await expect(page.locator('#entities .page-intro h2')).toHaveText('Entități');
  await expect(page.locator('#appSidebar nav')).toHaveAttribute('aria-label', 'Secțiuni Collector');
});

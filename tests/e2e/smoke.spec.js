const { test, expect } = require('@playwright/test');

const ORIGIN = 'http://127.0.0.1:4000/';

/**
 * Smoke coverage for the real browser path: the Jekyll site builds, serves, and
 * boots its client-side scripts without errors. The Jest suite runs against jsdom
 * and cannot catch a broken asset path, a Liquid rendering failure, or a script
 * that throws only in a real engine — this can.
 */
test.describe('site smoke', () => {
  test('home page renders and navigates to the character sheet', async ({ page }) => {
    await page.goto('./');

    await expect(page).toHaveTitle(/Tome of Secrets/);
    await expect(page.locator('.hero-title')).toHaveText('Tome of Secrets');

    // The sidebar on desktop, the bottom bar on the phone: whichever is showing.
    const characterLink = page.locator('a[data-nav-section="character"]:visible').first();
    await expect(characterLink).toBeVisible();
    await characterLink.click();
    await expect(page).toHaveURL(/character-sheet\.html#character$/);
    // Only the home page has the hero; other pages title themselves in the content.
    await expect(page.locator('.hero-title')).toHaveCount(0);
    await expect(page.getByRole('heading', { level: 1, name: "Keeper's Character Sheet" })).toBeVisible();
    await expect(page.locator('[data-tab-panel="character"]')).toBeVisible();
  });

  test('home page loads without console errors or failed requests', async ({ page }) => {
    const consoleErrors = [];
    const failedRequests = [];

    page.on('console', (msg) => {
      // The browser's generic "Failed to load resource" line names no URL; HTTP
      // errors are checked per response below, where the URL is known.
      if (msg.type() === 'error' && !msg.text().startsWith('Failed to load resource')) {
        consoleErrors.push(msg.text());
      }
    });
    page.on('pageerror', (err) => consoleErrors.push(`uncaught: ${err.message}`));
    // Only the site's own assets. Third-party CDNs (fonts, the decorative
    // texture in style.scss, the favicon) fail for reasons outside this repo
    // and would make the smoke test a flake detector for other people's hosts.
    page.on('requestfailed', (req) => {
      if (!req.url().startsWith(ORIGIN)) return;
      failedRequests.push(`${req.url()} — ${req.failure()?.errorText}`);
    });
    // Scripts, styles and pages must load. Images are exempt: the art lives in
    // Supabase Storage, not the repo, and this server builds without the CDN config.
    page.on('response', (res) => {
      if (!res.url().startsWith(ORIGIN) || res.status() < 400) return;
      if (res.request().resourceType() === 'image') return;
      failedRequests.push(`${res.url()} — HTTP ${res.status()}`);
    });

    await page.goto('./');
    await page.waitForLoadState('networkidle');

    expect(consoleErrors, `console errors:\n${consoleErrors.join('\n')}`).toEqual([]);
    expect(failedRequests, `failed requests:\n${failedRequests.join('\n')}`).toEqual([]);
  });
});

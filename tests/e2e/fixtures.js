/**
 * Shared Playwright setup for every e2e spec: import `test` and `expect` from here, not from
 * '@playwright/test'.
 *
 * - Off-site requests are aborted, so a slow or dead third-party host cannot hang or flake a
 *   test (a hotlinked favicon whose host stopped answering made `networkidle` wait forever),
 *   and nothing can reach a real Supabase project or Google Books. Google Fonts stay
 *   allowed: the layout specs measure text, and the fallback fonts have other widths.
 * - `waitForAppReady(page)` is the readiness signal: main.js sets <html data-app-ready> once
 *   the character sheet (controllers, rolling tables, info drawers) and the header stats
 *   have booted, and then waits for the web fonts. Background work that boot never awaits
 *   (tidy review, cloud auth) is outside it; with Supabase unconfigured (as on the e2e
 *   server) tidy settles within microtasks, well before boot finishes.
 */
const base = require('@playwright/test');

const ALLOWED_HOSTS = new Set(['127.0.0.1', 'localhost', 'fonts.googleapis.com', 'fonts.gstatic.com']);

/** For a context that a spec opens itself, too. */
const blockOffSite = (context) => context.route(
    (url) => !ALLOWED_HOSTS.has(url.hostname) && /^https?:$/.test(url.protocol),
    (route) => route.abort('blockedbyclient'),
);

const test = base.test.extend({
    context: async ({ context }, use) => {
        await blockOffSite(context);
        await use(context);
    },
});

async function waitForAppReady(page) {
    // Boot reads IndexedDB and dynamically imports the rolling tables; allow for a busy worker.
    await base.expect(page.locator('html[data-app-ready="true"]')).toBeAttached({ timeout: 15_000 });
    // Fonts load with display=swap: measure text in Lora, not the fallback.
    await page.evaluate(() => document.fonts.ready);
}

module.exports = { test, expect: base.expect, blockOffSite, waitForAppReady };

import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { mkdir, writeFile } from 'node:fs/promises';

test('Tab 1 loads cleanly with voice preview, sleep timer, and zero horizontal overflow', async ({
  page,
}) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const response = await page.goto('/');
  expect(response?.ok()).toBeTruthy();
  await expect(page.locator('#greet-title')).toBeVisible();
  await expect(page.locator('#tts-test')).toBeVisible();
  await expect(page.locator('#mp-timer')).toHaveCount(1);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth,
  );
  expect(overflow).toBe(false);
  expect(errors).toEqual([]);
});

test('All 4 tabs lazy-load cleanly, render core tools, and support local 2-way sync API', async ({
  page,
}) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');

  // Tab 2: News search, filters, unread playlist button
  await page.click('#tabbar button[data-tab="news"]');
  await expect(page.locator('#news-search')).toBeVisible();
  await expect(page.locator('#news-play-unread')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)).toBe(
    false,
  );

  // Tab 3: Lazy-loaded Lab Tools (Pinout, Repair E0-E8, DMM/VOM)
  await page.click('#tabbar button[data-tab="tools"]');
  await expect(page.locator('#tool-diag')).toBeVisible();
  await expect(page.locator('#tool-dmm')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)).toBe(
    false,
  );

  // Tab 4: Lazy-loaded Notes & Settings (Cloud Sync + Groq priority)
  await page.click('#tabbar button[data-tab="notes"]');
  await expect(page.locator('#pane-log')).toBeVisible();
  await page.click('#notes-seg button[data-pane="settings"]');
  await expect(page.locator('#set-synccode')).toBeVisible();
  await expect(page.locator('#set-aiprio')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)).toBe(
    false,
  );

  // Verify local /api/sync push + pull roundtrip via X-Sync-Token header
  const syncCode = 'a'.repeat(32);
  const pushRes = await page.request.post('/api/sync', {
    headers: { 'Content-Type': 'application/json', 'X-Sync-Token': syncCode },
    data: {
      payload: {
        v: 2,
        alg: 'AES-256-GCM',
        iv: 'AAAAAAAAAAAAAAAA',
        ct: 'BBBBBBBBBBBBBBBB',
      },
    },
  });
  expect(pushRes.ok()).toBeTruthy();
  const pullRes = await page.request.get('/api/sync', {
    headers: { 'X-Sync-Token': syncCode },
  });
  expect(pullRes.ok()).toBeTruthy();
  const pulled = await pullRes.json();
  expect(pulled.payload.v).toBe(2);

  expect(errors).toEqual([]);
});

test('Accessibility scan across all 4 tabs (Dark Mode)', async ({ page }, info) => {
  await page.goto('/');
  const allViolations = [];
  for (const tab of ['today', 'news', 'tools', 'notes']) {
    await page.click(`#tabbar button[data-tab="${tab}"]`);
    if (tab === 'tools') await expect(page.locator('#tool-diag')).toBeVisible();
    if (tab === 'notes') await expect(page.locator('#pane-log')).toBeVisible();
    await page.waitForTimeout(300);
    const res = await new AxeBuilder({ page }).analyze();
    if (tab === 'today') {
      await mkdir('reports/axe', { recursive: true });
      await writeFile(`reports/axe/${info.project.name}.json`, JSON.stringify(res, null, 2));
    }
    for (const v of res.violations) {
      allViolations.push({ tab, id: v.id, impact: v.impact });
    }
  }
  expect(allViolations).toEqual([]);
});

test('Accessibility scan in Light Mode', async ({ page }) => {
  await page.goto('/');
  await page.click('#tabbar button[data-tab="notes"]');
  await page.click('#notes-seg button[data-pane="settings"]');
  await page.click('#set-theme button[data-th="light"]');
  await page.click('#tabbar button[data-tab="today"]');
  await page.waitForTimeout(300);
  const res = await new AxeBuilder({ page }).analyze();
  expect(res.violations.map(({ id, impact }) => ({ id, impact }))).toEqual([]);
});

// Larva Vibe: end-to-end rondgang voor screenshots (geen testsuite). Verwacht de dev-server op :4320
// (of LARVA_VIBE_URL) en de Frank!-container. Schrijft PNG's naar SHOTS_DIR (standaard ./screenshots).
import { chromium } from '@playwright/test';
import { mkdirSync } from 'node:fs';

const url = process.env.LARVA_VIBE_URL ?? 'http://127.0.0.1:4320/iaf/larva-vibe/';
const dir = process.env.SHOTS_DIR ?? 'screenshots';
mkdirSync(dir, { recursive: true });

const browser = await chromium.launch();

async function tour(theme) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: theme, httpCredentials: { username: 'admin', password: 'admin' } });
  await context.addInitScript((t) => localStorage.setItem('larva-vibe:theme', t), theme);
  const page = await context.newPage();
  const shot = async (name) => {
    await page.waitForTimeout(300);
    await page.screenshot({ path: `${dir}/${theme}-${name}.png`, fullPage: false });
    console.log('saved', `${dir}/${theme}-${name}.png`);
  };

  await page.goto(url);
  await page.getByText('scenario02').first().waitFor();
  // 1. Scenario's in de boom
  await page.locator('lv-scenario-tree .folder-name', { hasText: 'Orders' }).waitFor();
  await shot('01-scenarios');

  // 2. Detail van een scenario (stappen, ignores)
  await page.locator('lv-scenario-tree .scenario-name', { hasText: 'Order with several lines' }).click();
  await page.getByRole('heading', { name: 'Steps', exact: true }).waitFor();
  await shot('02-scenario-detail');

  // 3. Alles draaien: één bewust falend scenario met diff
  await page.locator('.run-btn').click();
  await page.locator('lv-run-view .summary.failed').waitFor({ timeout: 60_000 });
  await page.locator('lv-diff-view').first().waitFor();
  await shot('03-run-all-failed-diff');
  const headline = await page.locator('lv-run-view h1').innerText();
  console.log('run all:', headline);

  // 4. Alleen de gefaalde opnieuw
  await page.getByRole('button', { name: /Rerun failed/ }).click();
  await page.waitForFunction(() => document.querySelector('lv-run-view .meta')?.textContent?.includes('Rerun failed'));
  await page.locator('lv-run-view .summary.failed, lv-run-view .summary.ok').waitFor({ timeout: 60_000 });
  await shot('04-rerun-failed');
  console.log('rerun:', await page.locator('lv-run-view h1').innerText());

  // 5. Advanced: ruwe Larva-uitvoer en logniveau
  await page.keyboard.press('a');
  await page.getByRole('button', { name: /Show raw Larva output/ }).click();
  await page.locator('.raw-text').waitFor();
  await page.locator('.raw-text').scrollIntoViewIfNeeded();
  await shot('05-advanced-raw');
  await page.keyboard.press('a');

  // 6. Geschiedenis
  await page.keyboard.press('h');
  await page.getByRole('heading', { name: 'Run history' }).waitFor();
  await shot('06-history');

  // 7. Sneltoetsen
  await page.keyboard.press('?');
  await shot('07-shortcuts');
  await context.close();
}

await tour('light');
await tour('dark');
await browser.close();

import { test, expect } from './fixtures';
import { resetClientStorage } from './helpers';
import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { strFromU8, unzipSync } from 'fflate';

// Fixes from a scripted run of the user-study protocol (APP-REQUESTS items 67 to 70).

const HEADER = 'ID,Description,GeneRatio,BgRatio,pvalue,p.adjust,Count,ontology';
const enrichTable = (id: string) =>
  [HEADER, `${id},a term,10/100,200/9826,1e-5,0.001,10,BP`].join('\n');

// Includes pairs that BioGRID lists in both directions (ehs-1/itsn-1, max-1/unc-5, tom-1/unc-64).
const SYNAPTIC = [
  'syd-2',
  'unc-13',
  'unc-18',
  'unc-64',
  'snb-1',
  'ric-4',
  'rab-3',
  'unc-10',
  'ehs-1',
  'itsn-1',
  'max-1',
  'unc-5',
  'tom-1',
];

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('wb.tour.complete', '1');
    localStorage.setItem('wb.hints.v2', JSON.stringify({ dismissed: [], allOff: true }));
  });
  await page.goto('/');
  await resetClientStorage(page);
  await page.evaluate(() => {
    localStorage.setItem('wb.tour.complete', '1');
    localStorage.setItem('wb.hints.v2', JSON.stringify({ dismissed: [], allOff: true }));
  });
});

test('plot snapshot holds the Jaccard heatmap and not the header logo', async ({ page }) => {
  await page.goto('/enrichment/overlap');
  await page.locator('textarea').nth(0).fill(enrichTable('GO:0001'));
  await page.locator('textarea').nth(1).fill(enrichTable('GO:0002'));
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: /Snapshot plots/ }).click(),
  ]);
  const files = unzipSync(new Uint8Array(readFileSync(await download.path())));
  expect(Object.keys(files)).toEqual(['Jaccard_heatmap.svg']);
  const svg = strFromU8(files['Jaccard_heatmap.svg']);
  expect(svg).not.toContain('var(--');
  expect(svg.match(/<rect /g)?.length).toBeGreaterThanOrEqual(4);
});

test('Synaptic genes view counts the panel, not the database', async ({ page }) => {
  await page.goto('/?view=synaptogenesis');
  const count = page
    .locator('main')
    .getByText('Showing', { exact: true })
    .locator('xpath=following-sibling::span[1]');
  await expect(count).toHaveText(/^\s*\d{2,3}\s*$/, { timeout: 60_000 });
});

test('panel enrichment names every input gene in the panel', async ({ page }) => {
  await page.goto('/enrichment?ids=WBGene00006364,WBGene00006752,WBGene00006763,WBGene00006798');
  await page
    .getByRole('button', { name: /Synaptic genes/ })
    .first()
    .click({ timeout: 60_000 });
  const members = page.getByTestId('panel-members');
  await expect(members).toContainText('4 of your genes are in this panel');
  await expect(members).toContainText('syd-2');
});

test('ranked-list enrichment points at Resolve & run when rows wait', async ({ page }) => {
  await page.goto('/gsea');
  const rows = ['gene\tscore', ...Array.from({ length: 12 }, (_, i) => `unc-${i + 1}\t${6 - i}`)];
  await page.locator('textarea').first().fill(rows.join('\n'));
  await expect(page.getByText('Ready: 12 genes in the box. Click Resolve & run.')).toBeVisible();
});

test('network connectivity lists each gene pair once', async ({ page }) => {
  await page.goto('/nta');
  await page.locator('textarea').first().fill(SYNAPTIC.join('\n'));
  await page.getByRole('button', { name: /Run NTA/ }).click();
  const table = page.getByText(/^Edges \(\d+\)$/);
  await expect(table).toBeVisible({ timeout: 120_000 });
  const summary = await page
    .getByText('Edges (within input)')
    .locator('xpath=following-sibling::dd[1]')
    .innerText();
  await expect(table).toHaveText(`Edges (${summary.trim()})`);
});

test('gene overlap rows download as a file', async ({ page }) => {
  await page.goto('/compare/lists');
  await page.locator('textarea').nth(0).fill('unc-13\nunc-64\nsnb-1');
  await page.locator('textarea').nth(1).fill('unc-64\nsnb-1\ndaf-2');
  await page.getByRole('button', { name: 'Compare', exact: true }).click();
  const download = page.locator('button[title="Download these genes as a TSV file"]').first();
  await expect(download).toBeVisible({ timeout: 60_000 });
  const [file] = await Promise.all([page.waitForEvent('download'), download.click()]);
  expect(file.suggestedFilename()).toMatch(/\.tsv$/);
});

test('About and the sidebar name the app commit beside the database build', async ({ page }) => {
  const commit = execSync('git rev-parse --short=7 HEAD').toString().trim();
  await page.goto('/about');
  const cell = page
    .getByText('App version', { exact: true })
    .locator('xpath=following-sibling::div[1]');
  await expect(cell).toHaveText(new RegExp(`^\\d+\\.\\d+\\.\\d+ \\(${commit}\\)$`));
  await expect(page.getByRole('complementary').getByText(commit)).toBeVisible();
});

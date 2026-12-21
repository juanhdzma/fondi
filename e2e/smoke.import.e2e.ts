import { expect, test } from '@playwright/test';
import { ensureFund } from './seed';

test('restoring an exported backup keeps the data and reports what was imported', async ({ page }) => {
  await ensureFund(page);
  await page.route('**/api/trm', route => route.fulfill({ json: { trm: 4000, fresca: true } }));
  const exported = await page.request.get('/api/export');
  expect(exported.ok()).toBe(true);
  const before = await (await page.request.get('/api/participantes')).json();
  expect(before.length).toBeGreaterThan(0);

  await page.goto('/');
  await page.locator('#nav-admin').click();
  await page.getByLabel('Clave de acceso').fill('e2e');
  await page.getByRole('button', { name: 'Entrar' }).click();
  await page.locator('input[type="file"]').setInputFiles({
    name: 'fondi-export.xlsx',
    mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    buffer: await exported.body(),
  });
  await page.getByRole('button', { name: 'Importar archivo' }).click();

  await expect(page.getByText(/Importación completada: \d+ valuaci/)).toBeVisible();
  expect(await (await page.request.get('/api/participantes')).json()).toEqual(before);
});

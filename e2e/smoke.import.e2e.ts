import { expect, test } from '@playwright/test';
import { ensureFund, openAdmin } from './seed';

test('restoring an exported backup keeps the data and reports what was imported', async ({ page }) => {
  await ensureFund(page);
  const exported = await page.request.get('/api/export');
  expect(exported.ok()).toBe(true);
  const before = await (await page.request.get('/api/participantes')).json();
  const fundBefore = (await (await page.request.get('/api/all')).json()).fondo.ultima;
  const movementsBefore = await (await page.request.get('/api/movimientos/vista')).json();
  expect(before.length).toBeGreaterThan(0);

  await openAdmin(page);
  await page.locator('input[type="file"]').setInputFiles({
    name: 'fondi-export.xlsx',
    mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    buffer: await exported.body(),
  });
  await page.getByRole('button', { name: 'Importar archivo' }).click();

  await expect(page.getByText(/Importación completada: \d+ valuaci/)).toBeVisible();
  expect(await (await page.request.get('/api/participantes')).json()).toEqual(before);
  expect((await (await page.request.get('/api/all')).json()).fondo.ultima).toEqual(fundBefore);
  expect(await (await page.request.get('/api/movimientos/vista')).json()).toEqual(movementsBefore);
});

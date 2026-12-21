import { expect, test } from '@playwright/test';
import { ensureFund, openAdmin } from './seed';

test('updating the fund value previews the new share price and shows up in Resumen', async ({ page }) => {
  const current = await ensureFund(page);
  const raised = Math.round(current * 1.1);
  await openAdmin(page);
  await page.getByRole('button', { name: 'Actualizar valor' }).click();
  await page.locator('#f-valor').pressSequentially(String(raised));
  await expect(page.getByText(/Nueva cuota → US\$ .* \(\+10,00%\)/)).toBeVisible();
  await page.getByRole('button', { name: 'Guardar valuación' }).click();
  await expect(page.getByText(/Valuación del fondo en US\$ .* guardada/)).toBeVisible();

  await page.locator('#nav-resumen').click();
  await expect(page.locator('#tab-resumen')).toContainText(`US$ ${raised.toLocaleString('es-CO')}`);
});

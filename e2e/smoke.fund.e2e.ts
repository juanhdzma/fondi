import { expect, test, type Page } from '@playwright/test';
import { ensureFund } from './seed';

const openAdmin = async (page: Page) => {
  await page.route('**/api/trm', route => route.fulfill({ json: { trm: 4000, fresca: true } }));
  await page.goto('/');
  await page.locator('#nav-admin').click();
  await page.getByLabel('Clave de acceso').fill('e2e');
  await page.getByRole('button', { name: 'Entrar' }).click();
};

test('updating the fund value previews the new share price and shows up in Resumen', async ({ page }) => {
  const current = await ensureFund(page);
  const raised = current * 1.1;
  await openAdmin(page);
  await page.getByRole('button', { name: 'Actualizar valor' }).click();
  await page.locator('#f-valor').pressSequentially(String(raised));
  await expect(page.getByText(/Nueva cuota → US\$ .* \(\+10,00%\)/)).toBeVisible();
  await page.getByRole('button', { name: 'Guardar valuación' }).click();
  await expect(page.getByText(/Valuación del fondo en US\$ .* guardada/)).toBeVisible();

  await page.locator('#nav-resumen').click();
  await expect(page.locator('#tab-resumen')).toContainText(`US$ ${raised.toLocaleString('es-CO')}`);
});

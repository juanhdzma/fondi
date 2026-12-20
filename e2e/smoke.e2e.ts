import { expect, test } from '@playwright/test';

test('a first contribution recorded in Admin shows up in Resumen and Movimientos', async ({ page }) => {
  await page.route('https://www.datos.gov.co/**', route => route.fulfill({ json: [{ valor: '4000' }] }));
  await page.goto('/');

  await page.locator('#nav-admin').click();
  await page.getByLabel('Clave de acceso').fill('e2e');
  await page.getByRole('button', { name: 'Entrar' }).click();

  await page.getByRole('button', { name: /Participantes/ }).click();
  await page.getByLabel('Nuevo participante').fill('Ana');
  await page.getByRole('button', { name: 'Agregar' }).click();
  await expect(page.getByRole('button', { name: /Participantes/ })).toContainText('1 activo');
  await page.getByLabel('Nuevo participante').fill('ana');
  await page.getByRole('button', { name: 'Agregar' }).click();
  await expect(page.getByText('Ya existe el participante Ana')).toBeVisible();

  await page.getByRole('button', { name: 'Movimiento', exact: true }).click();
  await page.getByRole('button', { name: 'Continuar' }).click();
  await page.locator('#f-monto').pressSequentially('1000');
  await page.locator('#f-monto-cop').pressSequentially('4000000');
  await page.locator('#f-valor-mov').pressSequentially('1000');
  await page.getByRole('button', { name: 'Continuar' }).click();
  await page.getByRole('button', { name: 'Guardar movimiento' }).click();
  await expect(page.getByText(/Aporte de Ana por .* guardado/)).toBeVisible();

  await page.locator('#nav-resumen').click();
  const resumen = page.locator('#tab-resumen');
  await expect(resumen).toContainText('US$ 1.000');
  await expect(resumen).toContainText('100%');
  await expect(resumen).toContainText('Ana');

  await page.locator('#nav-movimientos').click();
  const timeline = page.locator('#tab-movimientos');
  await expect(timeline).toContainText('+US$ 1.000,00');
  await page.getByRole('button', { name: /^Ana/ }).click();
  await expect(timeline).toContainText('100% del fondo');
  await page.getByRole('searchbox', { name: 'Buscar movimientos' }).fill('zzz');
  await expect(timeline).toContainText('Ningún movimiento coincide con los filtros.');
  await page.getByRole('searchbox', { name: 'Buscar movimientos' }).fill('ana');
  await expect(timeline).toContainText('+US$ 1.000,00');

  await page.locator('#nav-admin').click();
  await page.getByRole('button', { name: 'Movimiento', exact: true }).click();
  await page.getByRole('button', { name: 'Retiro' }).click();
  await page.getByRole('button', { name: 'Continuar' }).click();
  await page.getByRole('button', { name: 'Retirar todo' }).click();
  await expect(page.locator('#f-monto')).toHaveValue('1.000,00');
  await page.locator('#f-monto').fill('');
  await page.locator('#f-monto').pressSequentially('1050');
  await page.locator('#f-valor-mov').fill('');
  await page.locator('#f-valor-mov').pressSequentially('0');
  await page.getByRole('button', { name: 'Continuar' }).click();
  await expect(page.getByRole('group', { name: 'Resumen del movimiento' })).toContainText('RETIRO TOTAL');
  await page.getByRole('button', { name: 'Guardar movimiento' }).click();
  await expect(page.getByText(/Retiro total de Ana por US\$ 1\.050,00 guardado/)).toBeVisible();

  const { movimientos } = await (await page.request.get('/api/all')).json();
  expect(movimientos.reduce((total: number, m: { cuotas: number }) => total + m.cuotas, 0)).toBe(0);
});

import { expect, test, type Page } from '@playwright/test';

const openAdmin = async (page: Page, key: string) => {
  await page.route('**/api/trm', route => route.fulfill({ json: { trm: 4000, fresca: true } }));
  await page.goto('/');
  await page.locator('#nav-admin').click();
  await page.getByLabel('Clave de acceso').fill(key);
  await page.getByRole('button', { name: 'Entrar' }).click();
};

const addParticipants = async (page: Page, names: string[]) => {
  await page.getByRole('button', { name: /Participantes/ }).click();
  for (const name of names) {
    await page.getByLabel('Nuevo participante').fill(name);
    await page.getByRole('button', { name: 'Agregar' }).click();
    await expect(page.getByText(`Participante ${name} agregado`)).toBeVisible();
  }
};

const movements = async (page: Page): Promise<{ persona: string; tipo: string }[]> => {
  const view = await (await page.request.get('/api/movimientos/vista')).json();
  return view.grupos.flatMap((group: { items: { persona: string; tipo: string }[] }) => group.items);
};

const pickPerson = async (page: Page, name: string) => {
  await page.getByRole('button', { name: /^Participante / }).click();
  await page.getByRole('radio', { name }).click();
};

const contribute = async (page: Page, name: string, usd: string, fundAfter: string) => {
  await page.getByRole('button', { name: 'Movimiento', exact: true }).click();
  await pickPerson(page, name);
  await page.getByRole('button', { name: 'Continuar' }).click();
  await page.locator('#f-monto').pressSequentially(usd);
  await page.locator('#f-monto-cop').pressSequentially(String(Number(usd) * 4000));
  await page.locator('#f-valor-mov').pressSequentially(fundAfter);
  await page.getByRole('button', { name: 'Continuar' }).click();
  await page.getByRole('button', { name: 'Guardar movimiento' }).click();
  await expect(page.getByText(new RegExp(`Aporte de ${name} por .* guardado`))).toBeVisible();
};

test('a wrong admin key shows an error and keeps Admin locked', async ({ page }) => {
  await openAdmin(page, 'clave-incorrecta');

  await expect(page.getByRole('alert').filter({ hasText: 'Clave incorrecta' })).toBeVisible();
  await expect(page.getByLabel('Clave de acceso')).toBeVisible();
  await expect(page.getByRole('button', { name: /Participantes/ })).toHaveCount(0);
});

test('a withdrawal above the person balance is rejected and records nothing', async ({ page }) => {
  await openAdmin(page, 'e2e');
  await addParticipants(page, ['Berta', 'Carlos']);
  await contribute(page, 'Berta', '100', '100');
  await contribute(page, 'Carlos', '900', '1000');
  const before = (await movements(page)).length;

  await page.getByRole('button', { name: 'Movimiento', exact: true }).click();
  await pickPerson(page, 'Berta');
  await page.getByRole('button', { name: 'Retiro' }).click();
  await page.getByRole('button', { name: 'Continuar' }).click();
  await page.locator('#f-monto').pressSequentially('500');
  await page.locator('#f-valor-mov').pressSequentially('500');
  await page.getByRole('button', { name: 'Continuar' }).click();

  await expect(page.getByText('Berta tiene 100.0000 cuotas y el retiro pide 500.0000')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Guardar movimiento' })).toHaveCount(0);

  const after = await movements(page);
  expect(after).toHaveLength(before);
  expect(after.some((m: { persona: string; tipo: string }) => m.persona === 'Berta' && m.tipo === 'retiro')).toBe(false);

  await page.locator('#nav-movimientos').click();
  await expect(page.locator('#tab-movimientos')).not.toContainText('−US$ 500,00');
});

import type { Page } from '@playwright/test';

export const ADMIN_KEY = 'e2e';

export async function openAdmin(page: Page, key = ADMIN_KEY) {
  await page.route('**/api/trm', route => route.fulfill({ json: { trm: 4000, fresca: true } }));
  await page.goto('/');
  await page.locator('#nav-admin').click();
  await page.getByLabel('Clave de acceso').fill(key);
  await page.getByRole('button', { name: 'Entrar' }).click();
}

export async function ensureFund(page: Page): Promise<number> {
  const all = await (await page.request.get('/api/all')).json();
  const people: { retiro_total: unknown }[] = await (await page.request.get('/api/participantes')).json();
  if (all.fondo.ultima && people.some(person => person.retiro_total)) return all.fondo.ultima.valor_total;

  const headers = { 'X-Admin-Key': ADMIN_KEY };
  await page.request.post('/api/participante', { headers, data: { nombre: 'Fondo', accion: 'agregar' } });
  await page.request.post('/api/movimiento', {
    headers,
    data: { persona: 'Fondo', tipo: 'aporte', monto: 1000, monto_cop: 4_000_000, fondo: { valor_total: 1000, trm: 4000 } },
  });
  return 1000;
}

import type { Page } from '@playwright/test';

export const ADMIN_KEY = 'e2e';

export async function ensureFund(page: Page): Promise<number> {
  const all = await (await page.request.get('/api/all')).json();
  if (all.fondo.ultima) return all.fondo.ultima.valor_total;

  const headers = { 'X-Admin-Key': ADMIN_KEY };
  await page.request.post('/api/participante', { headers, data: { nombre: 'Fondo', accion: 'agregar' } });
  await page.request.post('/api/movimiento', {
    headers,
    data: { persona: 'Fondo', tipo: 'aporte', monto: 1000, monto_cop: 4_000_000, fondo: { valor_total: 1000, trm: 4000 } },
  });
  return 1000;
}

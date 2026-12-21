import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { EMPTY_META, S } from '../../state/state';
import { AdminLock } from './AdminLock';
import { Admin } from './Admin';
import type { AdminActions } from './shared/useAdminActions';

beforeEach(() => {
  S.meta = { ...EMPTY_META, auth_aviso: 'Tras 10 intentos fallidos en 5 minutos, el acceso se bloquea unos minutos.' };
});

const actions = { busy: '', run: vi.fn() } as unknown as AdminActions;

describe('AdminLock', () => {
  it('shows the lock warning exactly as the backend wrote it', () => {
    expect(renderToStaticMarkup(<AdminLock actions={actions} onUnlock={() => {}} />)).toContain('<p class="admin-lock-hint">Tras 10 intentos fallidos en 5 minutos, el acceso se bloquea unos minutos.</p>');
  });

  it('links the password field to the live error region', () => {
    const html = renderToStaticMarkup(<AdminLock actions={actions} onUnlock={() => {}} />);
    expect(html).toContain('aria-describedby="auth-error"');
    expect(html).toContain('id="auth-error" role="alert"');
    expect(html).toContain('aria-invalid="false"');
  });

  it('shows the verifying text and disables the button while busy', () => {
    const html = renderToStaticMarkup(<AdminLock actions={{ ...actions, busy: 'auth' } as AdminActions} onUnlock={() => {}} />);
    expect(html).toMatch(/disabled=""[^>]*>Verificando\.\.\./);
  });
});

describe('Admin', () => {
  it('shows a loading placeholder instead of an empty lock or form before the first load', () => {
    const html = renderToStaticMarkup(<Admin loading onRefresh={async () => {}} />);
    expect(html).toContain('Cargando administración');
    expect(html).not.toContain('Ingresa la clave');
    expect(html).not.toContain('No hay participantes visibles activos');
  });

  it('stays behind the lock until a key is entered', () => {
    const html = renderToStaticMarkup(<Admin loading={false} onRefresh={async () => {}} />);
    expect(html).toContain('Ingresa la clave');
    expect(html).not.toContain('Nuevo movimiento');
  });
});

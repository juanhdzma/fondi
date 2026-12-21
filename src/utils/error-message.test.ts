import { describe, expect, it } from 'vitest';
import { errorMessage } from './error-message';

describe('errorMessage', () => {
  it('uses the message of an Error', () => expect(errorMessage(new Error('Clave incorrecta'))).toBe('Clave incorrecta'));
  it('explains a network failure in Spanish instead of the browser text', () => {
    expect(errorMessage(new TypeError('Failed to fetch'))).toBe('No pude conectar con el servidor; revisa tu conexión.');
    expect(errorMessage(new TypeError('Load failed'))).toBe('No pude conectar con el servidor; revisa tu conexión.');
    expect(errorMessage(new DOMException('signal timed out', 'TimeoutError'))).toBe('El servidor tardó demasiado en responder; intenta de nuevo.');
  });
  it('stringifies anything else', () => {
    expect(errorMessage('falló')).toBe('falló');
    expect(errorMessage(42)).toBe('42');
  });
});

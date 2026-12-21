import { describe, expect, it } from 'vitest';
import { UnknownOutcomeError, errorMessage, writeErrorMessage } from './error-message';

describe('errorMessage', () => {
  it('uses the message of an Error', () => expect(errorMessage(new Error('Clave incorrecta'))).toBe('Clave incorrecta'));
  it('explains a network failure in Spanish instead of the browser text', () => {
    expect(errorMessage(new TypeError('Failed to fetch'))).toBe('No pude conectar con el servidor; revisa tu conexión.');
    expect(errorMessage(new TypeError('Load failed'))).toBe('No pude conectar con el servidor; revisa tu conexión.');
    expect(errorMessage(new DOMException('signal timed out', 'TimeoutError'))).toBe('El servidor tardó demasiado en responder; intenta de nuevo.');
  });
  it('a DOMException that is not a timeout keeps its own message', () => {
    expect(errorMessage(new DOMException('La operación fue abortada', 'AbortError'))).toBe('La operación fue abortada');
  });
  it('stringifies anything else', () => {
    expect(errorMessage('falló')).toBe('falló');
    expect(errorMessage(42)).toBe('42');
  });
});

describe('writeErrorMessage', () => {
  it('an unknown outcome says it may have been saved and that repeating it does not duplicate', () => {
    const message = writeErrorMessage(new UnknownOutcomeError('timed out'));
    expect(message).toContain('No supe si se guardó');
    expect(message).toContain('no se duplica');
    expect(message).not.toContain('Guardar');
  });

  it('a network failure on a write without a key (the import) is just a connection error', () => {
    expect(writeErrorMessage(new TypeError('Failed to fetch'))).toBe('No pude conectar con el servidor; revisa tu conexión.');
    expect(writeErrorMessage(new DOMException('timed out', 'TimeoutError'))).not.toContain('No supe');
  });

  it('any other error keeps its own message', () => {
    expect(writeErrorMessage(new Error('Monto: inválido'))).toBe('Monto: inválido');
  });
});

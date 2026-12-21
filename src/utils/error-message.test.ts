import { describe, expect, it } from 'vitest';
import { errorMessage, writeErrorMessage } from './error-message';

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
  it('a network failure on a write says it may have been saved and that retrying does not duplicate', () => {
    for (const failure of [new TypeError('Failed to fetch'), new DOMException('timed out', 'TimeoutError')]) {
      expect(writeErrorMessage(failure)).toContain('No supe si se guardó');
      expect(writeErrorMessage(failure)).toContain('no se duplica');
    }
  });

  it('any other error keeps its own message', () => {
    expect(writeErrorMessage(new Error('Monto: inválido'))).toBe('Monto: inválido');
  });
});

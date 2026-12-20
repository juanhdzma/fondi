import { describe, expect, it } from 'vitest';
import { errorMessage } from './error-message';

describe('errorMessage', () => {
  it('uses the message of an Error', () => expect(errorMessage(new Error('Clave incorrecta'))).toBe('Clave incorrecta'));
  it('stringifies anything else', () => {
    expect(errorMessage('falló')).toBe('falló');
    expect(errorMessage(42)).toBe('42');
  });
});

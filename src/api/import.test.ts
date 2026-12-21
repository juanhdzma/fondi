import { afterEach, describe, expect, it, vi } from 'vitest';
import { inits, json, stubNetwork } from '../test/network-stub';
import { ImportOutcomeUnknownError, NetworkError } from '../utils/error-message';
import { postImportXlsx } from './backend';

const file = new File(['x'], 'fondi.xlsx');

afterEach(() => vi.unstubAllGlobals());

describe('postImportXlsx', () => {
  it('sends the key and no Idempotency-Key: a multipart import cannot be deduplicated', async () => {
    stubNetwork(() => json({ ok: true, message: 'listo' }));

    await expect(postImportXlsx(file, 'clave')).resolves.toMatchObject({ ok: true });
    expect(inits[0].headers['X-Admin-Key']).toBe('clave');
    expect(inits[0].headers).not.toHaveProperty('Idempotency-Key');
  });

  it.each([[500], [502], [504]])('a %i may come after the backend replaced everything: unknown outcome', async status => {
    stubNetwork(() => json({ detail: 'Bad gateway' }, status));

    await expect(postImportXlsx(file, 'k')).rejects.toBeInstanceOf(ImportOutcomeUnknownError);
  });

  it('a dropped connection or a timeout is an unknown outcome too', async () => {
    stubNetwork(() => { throw new TypeError('Failed to fetch'); });
    await expect(postImportXlsx(file, 'k')).rejects.toBeInstanceOf(ImportOutcomeUnknownError);

    stubNetwork(() => { throw new DOMException('timed out', 'TimeoutError'); });
    await expect(postImportXlsx(file, 'k')).rejects.toBeInstanceOf(ImportOutcomeUnknownError);
  });

  it('a 2xx whose body cannot be read is an unknown outcome', async () => {
    stubNetwork(() => new Response('no json', { status: 200 }));

    await expect(postImportXlsx(file, 'k')).rejects.toBeInstanceOf(ImportOutcomeUnknownError);
  });

  it.each([[400, 'Archivo xlsx inválido'], [401, 'Clave incorrecta'], [413, 'El archivo supera 5 MB'], [429, 'Demasiados intentos']])(
    'a %i refusal means nothing was replaced and keeps its own message',
    async (status, detail) => {
      stubNetwork(() => json({ detail }, status));

      const error = await postImportXlsx(file, 'k').catch(failure => failure);
      expect(error).not.toBeInstanceOf(ImportOutcomeUnknownError);
      expect(error.message).toBe(detail);
    },
  );

  it('keeps the plain network error type for the other requests', () => {
    expect(new NetworkError('x')).toBeInstanceOf(TypeError);
  });
});

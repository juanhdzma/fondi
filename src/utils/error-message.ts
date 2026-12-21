const OFFLINE = 'No pude conectar con el servidor; revisa tu conexión.';
const TOO_SLOW = 'El servidor tardó demasiado en responder; intenta de nuevo.';

const WRITE_UNKNOWN = 'No supe si se guardó: no llegó una respuesta clara. Repite la acción con los mismos datos en los próximos minutos y sin recargar la página; si ya estaba guardada, no se duplica.';

// A write whose answer never arrived (dropped connection, timeout, a 5xx from a proxy, an unreadable 2xx body)
// may have been committed. Only writes sent with an Idempotency-Key raise this: repeating them is safe.
export class UnknownOutcomeError extends Error {}

export const writeErrorMessage = (error: unknown) => (error instanceof UnknownOutcomeError ? WRITE_UNKNOWN : errorMessage(error));

export function errorMessage(error: unknown) {
  if (error instanceof DOMException && error.name === 'TimeoutError') return TOO_SLOW;
  if (error instanceof TypeError) return OFFLINE;
  return error instanceof Error ? error.message : String(error);
}

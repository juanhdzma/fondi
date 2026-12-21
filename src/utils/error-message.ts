const OFFLINE = 'No pude conectar con el servidor; revisa tu conexión.';
const TOO_SLOW = 'El servidor tardó demasiado en responder; intenta de nuevo.';

const WRITE_UNKNOWN = 'No supe si se guardó: falló la conexión. Vuelve a pulsar Guardar con los mismos datos; si ya estaba guardado, no se duplica.';

const isNetworkFailure = (error: unknown) =>
  (error instanceof DOMException && error.name === 'TimeoutError') || error instanceof TypeError;

// A write that fails on the network may still have been committed: the same retry carries the same
// Idempotency-Key, so it is safe, and the message says so instead of just "intenta de nuevo".
export const writeErrorMessage = (error: unknown) => (isNetworkFailure(error) ? WRITE_UNKNOWN : errorMessage(error));

export function errorMessage(error: unknown) {
  if (error instanceof DOMException && error.name === 'TimeoutError') return TOO_SLOW;
  if (error instanceof TypeError) return OFFLINE;
  return error instanceof Error ? error.message : String(error);
}
